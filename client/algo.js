/* Varano ranking maths. Pure functions, no DOM: loaded in the browser bundle and unit-tested in Node (test/algo.test.js).
   Goals: (1) a few reviews must not swing a score, (2) old reviews count less, (3) unverified and suspicious
   reviews count less, (4) price is judged against the real spread of offers, (5) "buy now or wait" comes from
   the price history, not from a fixed threshold. */
const ALGO=(()=>{
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const HALF_LIFE=120;            // days after which a review counts half
  const UNVERIFIED_W=.7, SUSPECT_W=.25;
  const decay=d=>Math.pow(.5,Math.max(0,d)/HALF_LIFE);

  /* Wilson score lower bound of a proportion (95%): "how good is it, at worst, given how little we know". */
  function wilsonLower(pos,n,z=1.96){
    if(!n)return 0;const p=pos/n,z2=z*z;
    return (p+z2/(2*n)-z*Math.sqrt((p*(1-p)+z2/(4*n))/n))/(1+z2/n);
  }
  /* Review weight: recency x verification x suspicion. */
  const reviewWeight=r=>r.flag?0:decay(r.days)*(r.verified?1:UNVERIFIED_W)*(r.suspect?SUSPECT_W:1);

  /* Burst detector: a rating-1/5 pile-up inside 48h far above the shop's own daily baseline is suspicious.
     Marks r.suspect=true (it is down-weighted, not deleted). Returns number marked. */
  function markBursts(list){
    let marked=0;list.forEach(r=>{r.suspect=false});
    const real=list.filter(r=>!r.flag);if(real.length<20)return 0;
    const span=Math.max(30,Math.max(...real.map(r=>r.days))),base=real.length/span;      // reviews per day
    [1,5].forEach(star=>{
      const L=real.filter(r=>r.rating===star).sort((a,b)=>a.days-b.days);
      for(let i=0;i<L.length;i++){
        let j=i;while(j+1<L.length&&L[j+1].days-L[i].days<=2)j++;
        const cnt=j-i+1,exp=Math.max(1,base*3*(star===5?.5:.12));                         // expected same-star in 3 days
        if(cnt>=6&&cnt>4*exp){for(let k=i;k<=j;k++)if(!L[k].suspect){L[k].suspect=true;marked++}}
      }
    });
    return marked;
  }

  /* Weighted trust statistics of a review list. */
  function trustStats(list,prior={avg:4.1,pos:.78},k=12){
    let sw=0,sw2=0,sr=0,sp=0;
    list.forEach(r=>{const w=reviewWeight(r);if(!w)return;sw+=w;sw2+=w*w;sr+=w*r.rating;sp+=w*(r.rating>=4?1:0)});
    const nEff=sw2?sw*sw/sw2:0;                                  // Kish effective sample size
    const avg=sw?sr/sw:0,pos=sw?sp/sw:0;
    return {nEff,avg,pos,
      bayesAvg:(sr+k*prior.avg)/(sw+k),                           // shrunk toward the platform average
      lower:wilsonLower(pos*nEff,nEff),                           // pessimistic positive share
      confidence:nEff/(nEff+k)};                                  // 0..1
  }

  /* Dimension positivity (topic mentions) with the same weights, shrunk to the platform mean. */
  function shrunkShare(wp,wm,prior,k){return (wp+k*prior)/(wm+k)}

  /* Price: smooth, scale-aware. Spread comes from the offers themselves (robust MAD of log totals). */
  function priceScore(total,totals){
    const mn=Math.min(...totals),lg=totals.map(Math.log),med=[...lg].sort((a,b)=>a-b)[Math.floor(lg.length/2)];
    const mad=[...lg.map(x=>Math.abs(x-med))].sort((a,b)=>a-b)[Math.floor(lg.length/2)]||0;
    const scale=clamp(2.2*mad,.05,.30);                           // 5%..30% price band
    return 100*Math.exp(-Math.log(total/mn)/scale);
  }
  /* Speed: 1 day = 100, each extra day costs less than the previous one. */
  const speedScore=days=>100*Math.exp(-(Math.max(1,days)-1)/3.2);

  /* Buy now or wait? percentile of today's price in its history + short-term slope (least squares, last 21 days). */
  function priceVerdict(hist){
    const n=hist.length,cur=hist[n-1],below=hist.filter(v=>v<cur).length,eq=hist.filter(v=>v===cur).length;
    const pctl=below/n;                                           // share of days that were cheaper: 0 = at the floor
    const w=hist.slice(-21),m=w.length,xm=(m-1)/2,ym=w.reduce((a,b)=>a+b,0)/m;
    let nu=0,de=0;w.forEach((y,i)=>{nu+=(i-xm)*(y-ym);de+=(i-xm)*(i-xm)});
    const slopePct=de&&ym?nu/de/ym:0;                             // fraction of price per day
    const avg=hist.reduce((a,b)=>a+b,0)/n;
    let verdict='normal';
    const spread=(Math.max(...hist)-Math.min(...hist))/avg;
    if(spread<.03)verdict='normal';                               // flat history: nothing to time
    else if(pctl<=.12&&slopePct>-.004)verdict='buy';                   // near the floor and not still falling
    else if(pctl<=.12)verdict='buy-falling';                      // near the floor but still dropping
    else if(pctl>=.8)verdict='wait';
    return {pctl,slopePct,avg,min:Math.min(...hist),max:Math.max(...hist),verdict,belowAvg:1-cur/avg};
  }

  return {clamp,decay,wilsonLower,reviewWeight,markBursts,trustStats,shrunkShare,priceScore,speedScore,priceVerdict,HALF_LIFE};
})();
