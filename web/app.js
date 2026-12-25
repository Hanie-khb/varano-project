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

;
'use strict';
/* =====================  DATA CORE (shared by demo + live)  =====================
   Containers are filled by initData(raw). `raw` comes from /api/bootstrap (live)
   or from generateRaw() (offline demo). All statistics are derived here. */
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const sum=a=>a.reduce((s,x)=>s+x,0);
const mean=a=>a.length?sum(a)/a.length:0;
const DAY=864e5;
let META={demo:true,offline:true,siteName:'ورانو'};

const CATS=[];
const TOPICS={
  quality:{n:'کیفیت کالا',s:'کیفیت',ico:'shield'},
  delivery:{n:'سرعت ارسال',s:'ارسال',ico:'truck'},
  packaging:{n:'بسته‌بندی',s:'بسته‌بندی',ico:'box'},
  support:{n:'پشتیبانی',s:'پشتیبانی',ico:'headset'},
  returns:{n:'مرجوعی و گارانتی',s:'مرجوعی',ico:'undo'},
  price:{n:'منصفانه‌بودن قیمت',s:'قیمت',ico:'tag'}
};
const TK=Object.keys(TOPICS);
const SHOPS=[],SHOP={},PRODUCTS=[],PROD={},REVIEWS=[],REV_SHOP={},REV_PROD={},ST={},MKT={},MKT_SAT={},VER={};

const MIN_REV=15,SHRINK_K=8;   // K is in weighted mentions (recent+verified count ~1, old ones less)
function statsOf(list){
  const L=list.filter(r=>!r.flag),n=L.length,dist=[0,0,0,0,0,0];
  L.forEach(r=>dist[r.rating]++);
  const avg=n?sum(L.map(r=>r.rating))/n:0;
  const topics={};TK.forEach(t=>{let m=0,p=0;L.forEach(r=>r.topics.forEach(x=>{if(x.t===t){m++;if(x.pos)p++}}));topics[t]={m,p,sat:m?p/m:null}});
  const sat=n?L.filter(r=>r.rating>=4).length/n:0;
  const nps=n?(dist[5]-(dist[1]+dist[2]+dist[3]))/n*100:0;
  return {n,avg,dist,sat,nps,topics,flagged:list.length-n};
}
function windowStats(list,from,to){return statsOf(list.filter(r=>r.days>=from&&r.days<to))}
function trend(list,weeks=12){
  const out=[];let last=null;
  for(let w=weeks-1;w>=0;w--){
    const L=list.filter(r=>!r.flag&&r.days>=w*7&&r.days<w*7+14);
    const v=L.length>=3?mean(L.map(r=>r.rating)):last;out.push(v);if(v!=null)last=v;
  }
  const first=out.find(v=>v!=null)??4;return out.map(v=>v??first);
}
function attachMetrics(m){
  SHOPS.forEach(s=>{const x=m&&m[s.id];if(x){s.wk=x.wk;s.heat=x.heat;s.profileViews=Math.round(sum(x.wk.slice(-4).map(w=>w.imp))*.34)}});
}
function initData(raw){
  CATS.length=0;SHOPS.length=0;PRODUCTS.length=0;REVIEWS.length=0;
  [SHOP,PROD,REV_SHOP,REV_PROD,ST,MKT,MKT_SAT,VER].forEach(o=>{for(const k in o)delete o[k]});
  raw.categories.forEach(c=>CATS.push(c));
  const clean=x=>String(x==null?'':x).replace(/[<>"]/g,'');   // defence in depth: the server already refuses these
  raw.shops.forEach(s=>{['name','tag','city'].forEach(k=>{s[k]=clean(s[k])});if(s.policy)s.policy.war=clean(s.policy.war);if(!/^https?:\/\//i.test(s.url||''))s.url='';SHOPS.push(s);SHOP[s.id]=s});
  raw.products.forEach(p=>{
    ['name','short','brand'].forEach(k=>{p[k]=clean(p[k])});if(Array.isArray(p.specs))p.specs=p.specs.map(clean);
    p.offers.forEach(o=>{const s=SHOP[o.shop];o.total=o.price+o.ship;o.war=s.policy.war;o.ret=s.policy.ret});
    p.shops=p.offers.map(o=>o.shop);
    p.minTotal=Math.min(...p.offers.map(o=>o.total));p.maxTotal=Math.max(...p.offers.map(o=>o.total));
    PRODUCTS.push(p);PROD[p.id]=p});
  SHOPS.forEach(s=>{if(!s.cats)s.cats=[...new Set(PRODUCTS.filter(p=>p.shops.includes(s.id)).map(p=>p.cat))]});
  [...raw.reviews].sort((a,b)=>a.days-b.days).forEach(r=>REVIEWS.push(r));
  SHOPS.forEach(s=>{REV_SHOP[s.id]=REVIEWS.filter(r=>r.shop===s.id);const L=REV_SHOP[s.id].filter(r=>!r.flag);VER[s.id]=L.length?L.filter(r=>r.verified).length/L.length:0});
  PRODUCTS.forEach(p=>REV_PROD[p.id]=REVIEWS.filter(r=>r.prod===p.id));
  SHOPS.forEach(s=>{const st=statsOf(REV_SHOP[s.id]);ST[s.id]=st;s.st=st;s.dimS={};s.lowConf=st.n<MIN_REV});
  /* 1) mark suspicious bursts, 2) weight every review by recency x verification x suspicion */
  SHOPS.forEach(s=>ALGO.markBursts(REV_SHOP[s.id]));
  const allW=REVIEWS.filter(r=>!r.flag),swAll=sum(allW.map(ALGO.reviewWeight))||1;
  const prior={avg:sum(allW.map(r=>ALGO.reviewWeight(r)*r.rating))/swAll,pos:sum(allW.map(r=>ALGO.reviewWeight(r)*(r.rating>=4?1:0)))/swAll};
  const WT={};   // weighted topic mentions per shop: {m,p}
  SHOPS.forEach(s=>{const o={};TK.forEach(t=>o[t]={m:0,p:0});REV_SHOP[s.id].forEach(r=>{const w=ALGO.reviewWeight(r);if(!w)return;r.topics.forEach(x=>{if(o[x.t]){o[x.t].m+=w;if(x.pos)o[x.t].p+=w}})});WT[s.id]=o});
  /* platform mean per topic (pooled, weighted): the prior small shops are pulled toward */
  TK.forEach(t=>{const m=sum(SHOPS.map(s=>WT[s.id][t].m)),p=sum(SHOPS.map(s=>WT[s.id][t].p));MKT_SAT[t]=m?p/m:null});
  SHOPS.forEach(s=>{
    s.trust=ALGO.trustStats(REV_SHOP[s.id],prior);
    TK.forEach(t=>{
      const base=s.dims[t]/5*100,x=WT[s.id][t],pri=MKT_SAT[t]==null?.8:MKT_SAT[t];
      s.dimS[t]=Math.round(.6*base+.4*ALGO.shrunkShare(x.p,x.m,pri,SHRINK_K)*100);
    });
  });
  PRODUCTS.forEach(p=>{p.st=statsOf(REV_PROD[p.id])});
  TK.forEach(t=>MKT[t]=Math.round(mean(SHOPS.map(s=>s.dimS[t]))));
  attachMetrics(raw.metrics);
}

/* ---------- Varano score ---------- */
const PRESETS={
  balanced:{n:'متعادل',w:{price:35,speed:20,quality:25,service:20}},
  cheap:{n:'ارزان‌ترین',w:{price:70,speed:10,quality:10,service:10}},
  fast:{n:'سریع‌ترین',w:{price:20,speed:60,quality:10,service:10}},
  trusted:{n:'مطمئن‌ترین',w:{price:10,speed:10,quality:40,service:40}}
};
const WLABEL={price:'قیمت',speed:'سرعت ارسال',quality:'کیفیت کالا',service:'خدمات پس از خرید'};
function normW(w){const t=sum(Object.values(w))||1;return {price:w.price/t,speed:w.speed/t,quality:w.quality/t,service:w.service/t}}
function serviceScore(s){return mean([s.dimS.support,s.dimS.returns,s.dimS.packaging])}
function shopScore(s,w){const n=normW(w);return Math.round(n.price*s.dimS.price+n.speed*s.dimS.delivery+n.quality*s.dimS.quality+n.service*serviceScore(s))}
function offerParts(o,p){
  const s=SHOP[o.shop];
  return {price:ALGO.priceScore(o.total,p.offers.map(x=>x.total)),speed:ALGO.speedScore(o.days),quality:s.dimS.quality,service:serviceScore(s)};
}
function offerScore(o,p,w){const n=normW(w),x=offerParts(o,p);return Math.round(n.price*x.price+n.speed*x.speed+n.quality*x.quality+n.service*x.service)}
function bestOffer(p,w){
  /* shops with too few reviews are never the headline recommendation unless nobody else sells the product */
  const sure=p.offers.filter(o=>!SHOP[o.shop].lowConf),pool=sure.length?sure:p.offers;
  let b=null,bs=-1;pool.forEach(o=>{const sc=offerScore(o,p,w);if(sc>bs){bs=sc;b=o}});return {o:b,score:bs}
}

/* ---------- dates ---------- */
let NOW=Date.now();
const dFmt=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'long'});
function dateStr(daysAgo){return dFmt.format(new Date(NOW-daysAgo*DAY))}
function agoStr(d){return d===0?'امروز':d===1?'دیروز':d<30?fa(d)+' روز پیش':fa(Math.round(d/7))+' هفته پیش'}

;
/* =====================  UI helpers, icons, charts, shell  ===================== */
const fa=(n,o)=>Number.isFinite(Number(n))?Number(n).toLocaleString('fa-IR',o):'—';
const rt=n=>fa(n,{minimumFractionDigits:1,maximumFractionDigits:1});
const pct=x=>fa(Math.round(x*100))+'٪';
const money=n=>'<span class="num">'+fa(Math.round(n))+'</span> <small class="muted">تومان</small>';
const fmtM=n=>fa(n/1e6,{maximumFractionDigits:2})+' م';
const nz=s=>String(s).replace(/[‌\s]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک').toLowerCase();
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];

const IC={
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
 cart:'<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 11.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 7H6"/>',
 store:'<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/>',
 scale:'<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 7a3 3 0 0 0 6 0z"/><path d="M19 7l-3 7a3 3 0 0 0 6 0z"/>',
 bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
 truck:'<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
 shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
 star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
 check:'<path d="m5 12 4.5 4.5L19 7"/>',
 home:'<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
 alert:'<path d="M12 3 2 20h20z"/><path d="M12 10v4"/><path d="M12 17.5v.01"/>',
 chart:'<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5M13 16V7M18 16v-8"/>',
 message:'<path d="M4 5h16v11H9l-5 4z"/>',
 users:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14c2.8.3 4.5 2.4 4.5 5"/>',
 bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
 sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
 dash:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
 tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 box:'<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
 undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
 headset:'<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
 up:'<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
 down:'<path d="m3 7 6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
 filter:'<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
 x:'<path d="M6 6l12 12M18 6 6 18"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 minus:'<path d="M5 12h14"/>',
 back:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
 dboff:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/><path d="M3 3l18 18"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
 moon:'<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
 flag:'<path d="M5 21V4h11l-2 4 2 4H5"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
 list:'<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
 swap:'<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
 verified:'<path d="M12 3l2.3 1.8 2.9-.1 1 2.7 2.4 1.7-.9 2.8.9 2.8-2.4 1.7-1 2.7-2.9-.1L12 21l-2.3-1.8-2.9.1-1-2.7-2.4-1.7.9-2.8-.9-2.8 2.4-1.7 1-2.7 2.9.1z"/><path d="m9 12 2 2 4-4"/>',
 phone:'<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
 headphones:'<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="7" rx="2"/><rect x="16.5" y="14" width="4.5" height="7" rx="2"/>',
 speaker:'<rect x="6" y="2.5" width="12" height="19" rx="3"/><circle cx="12" cy="14.5" r="3.5"/><circle cx="12" cy="7" r="1"/>',
 laptop:'<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 20h20l-1.5-4h-17z"/>',
 watch:'<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l.7-3h4.6l.7 3M9 18l.7 3h4.6l.7-3"/><path d="M12 10v2.5l1.5 1"/>',
 coffee:'<path d="M5 9h12v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z"/><path d="M17 10h2a2 2 0 0 1 0 4h-2"/><path d="M8 3v3M12 3v3"/>',
 fryer:'<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="4"/><path d="M12 8v4l2 1"/>',
 vacuum:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v2"/>',
 pot:'<path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M2 10h20M9 7h6"/>',
 shoe:'<path d="M2 17v-4l4-1 3 3 4 1c3 0 7 1 7 4v1H2z"/>',
 shirt:'<path d="M8 3l-5 3 2.5 4L8 9v12h8V9l2.5 1L21 6l-5-3a4 4 0 0 1-8 0z"/>',
 bag:'<path d="M5 8h14l1 13H4z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
 backpack:'<path d="M8 6a4 4 0 0 1 8 0"/><rect x="5" y="6" width="14" height="15" rx="4"/><path d="M9 14h6M9 11h6"/>',
 mat:'<rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7 8v8M11 8v8"/>',
 book:'<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 7h6"/>',
 pen:'<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
 cream:'<rect x="6" y="10" width="12" height="11" rx="2"/><path d="M8 10V7h8v3"/><path d="M10 7V4h4v3"/>',
 perfume:'<rect x="6" y="11" width="12" height="10" rx="3"/><path d="M10 11V8h4v3"/><path d="M9 8V5h6v3"/><path d="M12 15v2"/>',
 toy:'<rect x="3" y="12" width="8" height="8" rx="1.5"/><rect x="13" y="12" width="8" height="8" rx="1.5"/><rect x="8" y="4" width="8" height="8" rx="1.5"/>',
 drill:'<path d="M3 8h12a3 3 0 0 1 3 3v2H3z"/><path d="M18 10h3M18 12h3"/><path d="M7 13v7h4v-7"/>',
 car:'<path d="M4 16v-4l2-5h12l2 5v4z"/><circle cx="8" cy="17" r="1.8"/><circle cx="16" cy="17" r="1.8"/><path d="M4 12h16"/>',
 camera:'<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="3.5"/>',
 tv:'<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
 gamepad:'<rect x="2" y="8" width="20" height="10" rx="5"/><path d="M7 11v4M5 13h4"/><circle cx="16" cy="12" r=".8"/><circle cx="18" cy="14" r=".8"/>',
 keyboard:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
 lamp:'<path d="M7 3h10l3 9H4z"/><path d="M12 12v8M8 21h8"/>',
 dumbbell:'<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>',
 bottle:'<path d="M10 3h4v3l2 3v12H8V9l2-3z"/><path d="M8 14h8"/>'
};
const ico=(n,c='')=>`<svg class="i ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]||''}</svg>`;
const tile=p=>p.img?`<div class="tile has-img" style="--h:${p.h}"><img src="${esc(p.img)}" alt="" loading="lazy" decoding="async"></div>`:`<div class="tile" style="--h:${p.h}">${ico(p.icon)}</div>`;
const avatar=(s,c='')=>`<div class="avatar ${c}" style="--h:${s.hue}">${s.name[0]}</div>`;
const stars=r=>`<span class="stars" style="--p:${(r/5*100).toFixed(0)}%" role="img" aria-label="${rt(r)} از ۵"><i></i></span>`;
const scoreTone=v=>v>=80?'good':v>=65?'brand':v>=50?'warn':'bad';
const scoreColor=v=>v>=80?'var(--good)':v>=65?'var(--brand)':v>=50?'var(--warn)':'var(--bad)';
const bar=(v,cls='',max=100)=>`<div class="bar ${cls}"><i style="--v:${Number.isFinite(v/max)?clamp(v/max*100,0,100).toFixed(1):0}%"></i></div>`;
const delta=(d,{inv=false,unit='',dec=1}={})=>{if(d==null||!isFinite(d))return '';const up=d>0.0001,dn=d<-0.0001;const good=inv?dn:up,bad=inv?up:dn;return `<span class="delta ${up||dn?(good?'up':bad?'down':'flat'):'flat'}">${up?ico('up'):dn?ico('down'):''}${fa(Math.abs(d),{maximumFractionDigits:dec})}${unit}</span>`};
const ring=(v,{size=84,sw=9,fs=22,color}={})=>{const r=(size-sw)/2,c=2*Math.PI*r;return `<div class="ring" style="--fs:${fs}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${sw}"/><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${color||scoreColor(v)}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c*v/100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size/2} ${size/2})"/></svg><b>${fa(v)}</b></div>`};

/* ---------- charts (drawn after layout so they fit the container) ---------- */
let CH=[];
function cx(fn,h=0){CH.push(fn);return `<div class="chartbox" data-ch="${CH.length-1}" style="min-height:${h}px"></div>`}
function drawCharts(root=document){$$('[data-ch]',root).forEach(el=>{const fn=CH[+el.dataset.ch];if(fn)el.innerHTML=fn(Math.max(260,Math.floor(el.clientWidth||520)))})}
function lineChart(w,{series,h=220,fmt=fa,xl=[],yMin,yMax,ticks=4}){
  const pL=8,pR=50,pT=14,pB=26,iw=w-pL-pR,ih=h-pT-pB;
  const all=series.flatMap(s=>s.v);let lo=yMin??Math.min(...all),hi=yMax??Math.max(...all);if(hi-lo<1e-9){hi+=1;lo-=1}
  const n=series[0].v.length,X=i=>w-pR-(n===1?0:i*iw/(n-1)),Y=v=>pT+ih-(v-lo)/(hi-lo)*ih;
  let g='';
  for(let k=0;k<=ticks;k++){const v=lo+(hi-lo)*k/ticks,y=Y(v);g+=`<line x1="${pL}" x2="${w-pR}" y1="${y}" y2="${y}" stroke="var(--line)" ${k?'stroke-dasharray="3 4"':''}/><text x="${w-pR+8}" y="${y+4}">${fmt(v)}</text>`}
  xl.forEach((t,i)=>{if(t)g+=`<text x="${X(i)}" y="${h-6}" text-anchor="middle">${t}</text>`});
  series.forEach(s=>{
    const pts=s.v.map((v,i)=>[X(i),Y(v)]),d=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
    if(!s.dash&&s.area!==false)g+=`<path d="${d} L${pts[n-1][0].toFixed(1)} ${pT+ih} L${pts[0][0].toFixed(1)} ${pT+ih}Z" fill="${s.c}" opacity=".11"/>`;
    g+=`<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" ${s.dash?'stroke-dasharray="6 5" opacity=".8"':''}/>`;
    if(!s.dash){const e=pts[n-1];g+=`<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="4.5" fill="var(--surface)" stroke="${s.c}" stroke-width="2.5"/>`}
  });
  return `<svg viewBox="0 0 ${w} ${h}" role="img">${g}</svg>`;
}
function radar(w,series,labels=TK.map(t=>TOPICS[t].s)){
  const S=Math.min(w,400),c=S/2,R=S/2-58,n=labels.length,A=i=>-Math.PI/2+i*2*Math.PI/n;
  let g='';
  [.25,.5,.75,1].forEach(f=>{g+=`<polygon points="${labels.map((_,i)=>[c+Math.cos(A(i))*R*f,c+Math.sin(A(i))*R*f].map(x=>x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`});
  labels.forEach((l,i)=>{const x=c+Math.cos(A(i))*R,y=c+Math.sin(A(i))*R,lx=c+Math.cos(A(i))*(R+14),ly=c+Math.sin(A(i))*(R+14),cs=Math.cos(A(i));
    g+=`<line x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)"/><text x="${lx.toFixed(1)}" y="${(ly+4).toFixed(1)}" text-anchor="${Math.abs(cs)<.3?'middle':cs>0?'start':'end'}" style="font-weight:600">${l}</text>`});
  series.forEach(s=>{const pts=s.v.map((v,i)=>[c+Math.cos(A(i))*R*v/100,c+Math.sin(A(i))*R*v/100]);
    g+=`<polygon points="${pts.map(p=>p.map(x=>x.toFixed(1)).join(',')).join(' ')}" fill="${s.c}" fill-opacity=".14" stroke="${s.c}" stroke-width="2.2" stroke-linejoin="round" ${s.dash?'stroke-dasharray="5 4"':''}/>`;
    if(!s.dash)pts.forEach(p=>g+=`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="${s.c}"/>`)});
  return `<svg viewBox="0 0 ${S} ${S}" style="max-width:${S}px;margin-inline:auto" role="img">${g}</svg>`;
}
function spark(vals,color='var(--brand)'){
  const n=vals.length,lo=Math.min(...vals),hi=Math.max(...vals),sp=(hi-lo)||1;
  const pts=vals.map((v,i)=>[100-i*100/(n-1),27-(v-lo)/sp*24]);
  const d=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none"><path d="${d} L${pts[n-1][0]} 30 L${pts[0][0]} 30Z" fill="${color}" opacity=".12"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
function groupBars(w,groups,series,{h=230}={}){ // groups: labels, series:[{name,c,v:[0..100]}]
  const pL=6,pR=36,pT=10,pB=30,iw=w-pL-pR,ih=h-pT-pB,gw=iw/groups.length,bw=Math.min(26,(gw-12)/series.length);
  let g='';[0,25,50,75,100].forEach(v=>{const y=pT+ih-v/100*ih;g+=`<line x1="${pL}" x2="${w-pR}" y1="${y}" y2="${y}" stroke="var(--line)" ${v?'stroke-dasharray="3 4"':''}/><text x="${w-pR+6}" y="${y+4}">${fa(v)}</text>`});
  groups.forEach((l,gi)=>{const cxg=w-pR-gw*(gi+.5),x0=cxg-bw*series.length/2;g+=`<text x="${cxg}" y="${h-8}" text-anchor="middle" style="font-weight:600">${l}</text>`;
    series.forEach((s,si)=>{const v=s.v[gi],bh=v/100*ih;g+=`<rect x="${(x0+si*bw).toFixed(1)}" y="${(pT+ih-bh).toFixed(1)}" width="${(bw-3).toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${s.c}"/>`})});
  return `<svg viewBox="0 0 ${w} ${h}" role="img">${g}</svg>`;
}
const legend=items=>`<div class="row sm muted" style="gap:14px">${items.map(i=>`<span class="row" style="gap:6px"><i style="width:12px;height:12px;border-radius:4px;background:${i.c};${i.dash?'opacity:.6':''}"></i>${i.n}</span>`).join('')}</div>`;

/* ---------- state + toast ---------- */
const state={
  w:{...PRESETS.balanced.w},preset:'balanced',
  basket:[{id:'p3',q:1},{id:'p6',q:1},{id:'p4',q:1}],alerts:{},compare:['s1','s2','s4'],
  q:'',cat:'all',minRating:0,freeShip:false,maxDays:0,sort:'varano',tab:'products',
  sf:{sent:'all',topic:'all',sus:false},pf:{shop:'all'},histR:90,
  adminShop:'s1',user:null,aiPlan:{},mod:null,tasks:{},replied:{},ai:{busy:false,round:0},rf:{f:'all',topic:'all',q:''},sim:{price:0,days:0,reply:0,free:false,neg:0}
};
let toastT;
function toast(msg){let t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';t.className='toast';document.body.appendChild(t)}t.textContent='';const d=document.createElement('div');d.textContent=String(msg);t.appendChild(d);clearTimeout(toastT);toastT=setTimeout(()=>{t.innerHTML=''},2800)}
const ACT={},INP={};
function setRegion(sel,html){const el=$(sel);if(!el)return;const start=CH.length;el.innerHTML=html;drawCharts(el)}

;
/* =====================  SHOPPER SIDE  ===================== */
const catName=id=>CATS.find(c=>c.id===id)?.name||'';
const shopRank=(s,w=state.w)=>[...SHOPS].sort((a,b)=>shopScore(b,w)-shopScore(a,w)).findIndex(x=>x.id===s.id)+1;
let curProd=null;

function reviewCard(r,{shop=true,prod=true}={}){
  const s=SHOP[r.shop],p=PROD[r.prod];
  const tags=r.topics.map(x=>`<span class="tag ${x.pos?'p':'n'}">${TOPICS[x.t].s}: ${x.pos?'خوب':'ضعیف'}</span>`).join('');
  return `<article class="review ${r.flag?'flag':''}">
    <div class="spread"><div class="row"><b>${esc(r.author)}</b>${r.verified?`<span class="pill good">${ico('verified')} خرید تأییدشده</span>`:''}${r.flag?`<span class="pill warn">${ico('flag')} مشکوک؛ از امتیاز حذف شد</span>`:''}</div>
      <div class="row">${stars(r.rating)}<span class="xs muted">${dateStr(r.days)}</span></div></div>
    <div>${esc(r.text)}</div>
    ${tags?`<div class="row" style="gap:6px">${tags}</div>`:''}
    ${r.flag?`<div class="xs muted">دلیل: ${esc(r.flagWhy)}</div>`:''}
    <div class="meta">${shop?`<a class="row" style="gap:6px" href="#shop-${s.id}">${avatar(s,'sm')}${s.name}</a>`:''}${prod?`<a href="#product-${p.id}" class="muted">${p.short}</a>`:''}<span>${ico('check')} ${fa(r.helpful)} نفر این نظر را مفید دانستند</span></div>
    ${r.reply?`<div class="reply"><b class="sm">پاسخ ${s.name}</b> <span class="xs muted">· ${fa(r.replyH)} ساعت بعد</span><div>${esc(r.reply)}</div></div>`:''}
  </article>`;
}

function presetChips(){return Object.entries(PRESETS).map(([k,v])=>`<button class="chip ${state.preset===k?'on':''}" data-act="preset" data-k="${k}">${v.n}</button>`).join('')+(state.preset==='custom'?'<span class="chip on">سفارشی</span>':'')}
function prefsPanel(){
  return `<div class="card prefs"><div class="card-h"><h3>${ico('target')} چه چیزی برای شما مهم‌تر است؟</h3><div class="chips presetChips">${presetChips()}</div></div>
  <p class="muted sm" style="margin:-6px 0 14px">امتیاز ورانو برای هر پیشنهاد با همین وزن‌ها محاسبه می‌شود؛ لغزنده‌ها را تغییر بدهید و نتیجه را زنده ببینید.</p>
  <div class="grid g2" style="gap:12px 32px">${['price','speed','quality','service'].map(k=>`<label class="slider"><span>${WLABEL[k]}</span><input type="range" min="0" max="100" step="5" value="${state.w[k]}" data-in="w" data-k="${k}" aria-label="${WLABEL[k]}"><output id="wo-${k}">${fa(state.w[k])}</output></label>`).join('')}</div></div>`;
}
function refreshPrefs(){
  $$('.presetChips').forEach(e=>e.innerHTML=presetChips());
  $$('input[data-in="w"]').forEach(i=>{i.value=state.w[i.dataset.k];const o=$('#wo-'+i.dataset.k);if(o)o.textContent=fa(state.w[i.dataset.k])});
  if($('#heroCard'))setRegion('#heroCard',heroCardHtml());
  if($('#prefPreview'))setRegion('#prefPreview',prefPreviewHtml());
  if($('#offers'))setRegion('#offers',offersHtml(curProd));
  if($('#res'))renderResults();
  if($('#basketRes'))renderBasket(true);
  if($('#shScore'))setRegion('#shScore',shopScoreHtml(SHOP[$('#shScore').dataset.s]));
}
ACT.preset=b=>{state.preset=b.dataset.k;state.w={...PRESETS[b.dataset.k].w};refreshPrefs()};
INP.w=el=>{state.w[el.dataset.k]=+el.value;state.preset='custom';refreshPrefs()};

function pcard(p){
  const b=bestOffer(p,state.w),s=SHOP[b.o.shop],low=ALGO.priceVerdict(p.hist).pctl<=.04;
  return `<a class="pcard" href="#product-${p.id}">${tile(p)}
    <div class="row xs muted" style="min-height:24px"><span>${catName(p.cat)}</span>${low?'<span class="pill good">کمترین قیمت ۹۰ روز</span>':''}</div>
    <h4>${p.name}</h4>
    <div class="spread"><div class="price"><small>از</small>${fa(Math.min(...p.offers.map(o=>o.price)))}<small>تومان</small></div></div>
    <div class="row sm muted">${stars(p.st.avg)}<span>${rt(p.st.avg)}</span><span>· ${fa(p.offers.length)} فروشگاه</span></div>
    <div class="row sm" style="gap:6px;padding-top:8px;border-top:1px solid var(--line)">${ico('verified')}<span class="muted">پیشنهاد ورانو:</span><b>${s.name}</b><span class="pill ${scoreTone(b.score)}" style="margin-inline-start:auto">${fa(b.score)}</span></div></a>`;
}
function scard(s){
  const sc=shopScore(s,state.w);
  return `<a class="scard" href="#shop-${s.id}"><div class="row" style="flex-wrap:nowrap">${avatar(s)}<div class="grow"><h4>${s.name} ${s.pro?'<span class="pill acc" title="فروشگاه حرفه‌ای ورانو">حرفه‌ای</span>':''}</h4><div class="xs muted">${s.tag} · ${s.city}</div></div>${ring(sc,{size:52,sw:6,fs:15})}</div>
    <div class="row sm muted">${stars(s.st.avg)}<b style="color:var(--fg)">${rt(s.st.avg)}</b><span>(${fa(s.st.n)} نظر)</span>${s.lowConf?'<span class="pill warn">نظر کافی نیست</span>':''}</div>
    <div class="row" style="gap:6px"><span class="pill good">${ico('verified')} ${pct(VER[s.id])} تأییدشده</span><span class="pill">${ico('truck')} ${fa(s.ship.days)} روزه</span>${s.ship.free<=3000000?`<span class="pill brand">ارسال رایگان از ${fa(s.ship.free/1e6,{maximumFractionDigits:1})} م</span>`:''}${(s.cats||[]).slice(0,2).map(c=>`<span class="pill">${esc(catName(c))}</span>`).join('')}</div></a>`;
}
function miniOffer(o,p,i){
  const s=SHOP[o.shop],sc=offerScore(o,p,state.w);
  return `<div class="mini-offer ${i===0?'best':''}">${avatar(s,'sm')}<div><b>${s.name}</b><div class="xs muted">${fa(o.total)} تومان با ارسال · ${fa(o.days)} روز</div></div><span class="pill ${scoreTone(sc)}">${fa(sc)}</span></div>`;
}
function heroCardHtml(){
  const p=heroProduct();if(!p)return '<div class="muted">هنوز کالایی ثبت نشده است.</div>';const L=p.offers.map(o=>({o,sc:offerScore(o,p,state.w)})).sort((a,b)=>b.sc-a.sc);
  return `<div class="row" style="flex-wrap:nowrap;margin-bottom:12px"><div style="width:52px">${tile(p)}</div><div class="grow"><div class="xs muted">نمونه‌ی مقایسه زنده</div><b>${p.short}</b></div><a class="btn sm" href="#product-${p.id}">مشاهده</a></div>
  <div class="stack">${L.map((x,i)=>miniOffer(x.o,p,i)).join('')}</div>
  <p class="xs muted" style="margin:12px 0 0">${ico('info')} ارزان‌ترین همیشه بهترین نیست؛ ورانو قیمت، ارسال، کیفیت و خدمات را با وزن شما می‌سنجد.</p>`;
}
function prefPreviewHtml(){
  const ids=[...PRODUCTS].sort((a,b)=>b.offers.length-a.offers.length).slice(0,5).map(p=>p.id);if(!ids.length)return '';
  return `<div class="card tbl-card flat"><div class="scroll-x"><table class="rtable"><thead><tr><th>کالا</th><th>برنده با اولویت شما</th><th>امتیاز</th><th class="hide-sm">قیمت نهایی</th><th class="hide-sm">ارزان‌ترین جمع</th></tr></thead><tbody>${ids.map(id=>{
    const p=PROD[id],b=bestOffer(p,state.w),s=SHOP[b.o.shop],cheap=p.offers.find(o=>o.total===p.minTotal),cs=SHOP[cheap.shop];
    return `<tr><td><a href="#product-${p.id}" style="font-weight:700">${p.short}</a></td><td><a class="row" style="gap:8px;flex-wrap:nowrap" href="#shop-${s.id}">${avatar(s,'sm')}${s.name}</a></td><td><span class="pill ${scoreTone(b.score)}">${fa(b.score)}</span></td><td class="hide-sm">${money(b.o.total)}</td><td class="hide-sm">${cs.id===s.id?'<span class="pill good">همان فروشگاه</span>':`<span class="muted">${cs.name}</span>`}</td></tr>`}).join('')}</tbody></table></div></div>`;
}

/* ---------- HOME ---------- */
function vHome(){
  const pop=[...PRODUCTS].sort((a,b)=>b.offers.length-a.offers.length||b.st.n-a.st.n).slice(0,8);
  const topShops=[...SHOPS].sort((a,b)=>shopScore(b,state.w)-shopScore(a,state.w)).slice(0,4);
  const drops=PRODUCTS.filter(p=>['buy'].includes(ALGO.priceVerdict(p.hist).verdict)).slice(0,4);
  const fresh=REVIEWS.filter(r=>!r.flag&&r.verified&&r.text.length>45).slice(0,3);
  return `
  <section class="hero"><div>
    <span class="pill acc" style="margin-bottom:12px">${ico('sparkle')} مقایسه‌ی هوشمند خرید آنلاین</span>
    <h1>قبل از خرید، <em>مقایسه</em> کن؛ ورانو بهترین فروشگاه را نشان می‌دهد</h1>
    <p>قیمت، هزینه ارسال، سرعت تحویل و رضایت واقعی خریداران را کنار هم ببین. نتیجه فقط «ارزان‌ترین» نیست؛ بهترین انتخاب برای اولویت‌های خودت است.</p>
    <form class="bigsearch" data-submit="search"><input id="heroq" type="search" placeholder="مثلاً: هدفون بی‌سیم، قهوه‌ساز، کوله‌پشتی…" value="${esc(state.q)}" aria-label="جستجو"><button class="btn pri" type="submit">${ico('search')} جستجو</button></form>
    <div class="chips" style="margin-top:14px"><span class="muted sm" style="align-self:center">دسته‌ها:</span>${CATS.slice(0,6).map(c=>`<button class="chip" data-act="catgo" data-k="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>
    <div class="sm muted" style="margin-top:14px">فروشگاه دارید؟ <a href="#register"><b>فروشگاه خود را در ورانو ثبت کنید</b></a></div>
  </div>
  <div class="card hero-card" id="heroCard">${heroCardHtml()}</div></section>

  <section class="section"><div class="spread"><h2>دسته‌بندی‌ها</h2></div><div class="cats">${catCards()}</div></section>

  <section class="section">${prefsPanel()}<div id="prefPreview" style="margin-top:14px">${prefPreviewHtml()}</div></section>

  <section class="section"><div class="spread"><h2>کالاهای پرمقایسه</h2><a class="btn sm" href="#search">همه کالاها ${ico('back')}</a></div><div class="hgrid">${pop.map(pcard).join('')}</div></section>

  <section class="section grid g-main"><div><div class="spread"><h2>فروشگاه‌های برتر با اولویت شما</h2><a class="btn sm" href="#shops">همه فروشگاه‌ها ${ico('back')}</a></div><div class="grid g2" style="margin-top:14px">${topShops.map(scard).join('')}</div></div>
    <div><h2 style="margin-bottom:14px">همین حالا بخرید یا صبر کنید؟</h2><div class="stack">${drops.map(p=>`<a class="card tight row" style="flex-wrap:nowrap" href="#product-${p.id}"><div style="width:54px">${tile(p)}</div><div class="grow"><b class="sm">${p.short}</b><div class="xs muted">قیمت ${fa(Math.round((1-p.hist[29]/mean(p.hist))*100)||1)}٪ زیر میانگین ۳۰ روز</div></div><span class="pill good">فرصت خرید</span></a>`).join('')}</div></div></section>

  <section class="section"><h2 style="margin-bottom:14px">چرا ورانو؟</h2><div class="grid g3">${[
   ['scale','قیمت واقعی، نه قیمت ظاهری','هزینه ارسال، رایگان‌شدن ارسال و زمان تحویل را در «جمع نهایی» حساب می‌کنیم.'],
   ['verified','نظرات قابل‌اعتماد','نظرات خرید تأییدشده نشان داده می‌شود و نظرات مشکوک (تکراری، بدون خرید) از امتیاز حذف می‌شوند.'],
   ['target','امتیاز شخصی‌سازی‌شده','وزن قیمت، سرعت، کیفیت و خدمات را خودتان تعیین می‌کنید و رتبه‌بندی همان لحظه عوض می‌شود.'],
   ['chart','تاریخچه قیمت و هشدار','ببینید قیمت در ۹۰ روز گذشته چه کرده و برای قیمت دلخواه هشدار بگیرید.'],
   ['cart','سبد هوشمند','چند کالا را با هم بسنجید؛ ورانو ارزان‌ترین ترکیب فروشگاه‌ها را با احتساب ارسال پیدا می‌کند.'],
   ['store','پنل مدیر فروشگاه','فروشگاه‌ها نظرات و رضایت مشتریان را تحلیل می‌کنند و برنامه رشد هوشمند می‌گیرند.']
  ].map(f=>`<div class="feat"><div class="ico">${ico(f[0])}</div><h3>${f[1]}</h3><p class="muted sm" style="margin:0">${f[2]}</p></div>`).join('')}</div></section>

  <section class="section"><h2 style="margin-bottom:14px">تازه‌ترین نظرات خرید تأییدشده</h2><div class="grid g3">${fresh.map(r=>reviewCard(r)).join('')}</div></section>`;
}

/* ---------- SEARCH / SHOPS ---------- */
function filterProducts(){
  const q=nz(state.q);
  let L=PRODUCTS.filter(p=>{
    if(state.cat!=='all'&&p.cat!==state.cat)return false;
    if(q&&!nz(p.name+p.brand+catName(p.cat)+p.offers.map(o=>SHOP[o.shop].name).join('')).includes(q))return false;
    return p.offers.some(o=>(!state.freeShip||o.ship===0)&&(!state.maxDays||o.days<=state.maxDays)&&SHOP[o.shop].st.avg>=state.minRating);
  });
  const key={varano:p=>-bestOffer(p,state.w).score,cheap:p=>p.minTotal,fast:p=>Math.min(...p.offers.map(o=>o.days)),reviews:p=>-p.st.n}[state.sort];
  return L.sort((a,b)=>key(a)-key(b));
}
function filterShops(){
  const q=nz(state.q);
  return SHOPS.filter(s=>(state.cat==='all'||PRODUCTS.some(p=>p.cat===state.cat&&p.shops.includes(s.id)))&&(!q||nz(s.name+s.tag+s.city).includes(q))&&s.st.avg>=state.minRating&&(!state.freeShip||s.ship.free<=3000000)&&(!state.maxDays||s.ship.days<=state.maxDays))
    .sort((a,b)=>shopScore(b,state.w)-shopScore(a,state.w));
}
function resultsHtml(){
  if(state.tab==='shops'){const L=filterShops();return `<div class="muted sm" style="margin-bottom:12px">${fa(L.length)} فروشگاه${state.q?` برای «${esc(state.q)}»`:''}، مرتب‌شده با امتیاز ورانو شما</div>${L.length?`<div class="sgrid">${L.map(scard).join('')}</div>`:'<div class="empty">فروشگاهی با این فیلترها پیدا نشد.</div>'}`}
  const L=filterProducts();
  return `<div class="muted sm" style="margin-bottom:12px">${fa(L.length)} کالا${state.q?` برای «${esc(state.q)}»`:''}</div>${L.length?`<div class="sgrid">${L.map(pcard).join('')}</div>`:'<div class="empty">کالایی با این فیلترها پیدا نشد. فیلترها را کم‌تر کنید یا عبارت دیگری بنویسید.</div>'}`;
}
function renderResults(){setRegion('#res',resultsHtml())}
function vSearch(){
  const sel=(k,opts,v)=>`<select data-in="f" data-k="${k}" aria-label="${k}">${opts.map(o=>`<option value="${o[0]}" ${String(v)===String(o[0])?'selected':''}>${o[1]}</option>`).join('')}</select>`;
  return `<div class="page-head"><div><div class="crumbs"><a href="#home">ورانو</a>›<span>${state.tab==='shops'?'فروشگاه‌ها':'جستجو'}</span></div><h2>${state.tab==='shops'?'فروشگاه‌های ورانو':'جستجو و مقایسه کالا'}</h2></div>
    <div class="seg"><button class="${state.tab==='products'?'on':''}" data-act="stab" data-k="products">${ico('box')} کالاها</button><button class="${state.tab==='shops'?'on':''}" data-act="stab" data-k="shops">${ico('store')} فروشگاه‌ها</button></div></div>
  <div class="grid g-filter"><aside class="filters card"><div class="stack" style="gap:16px">
    <div><h4 style="margin-bottom:8px">دسته‌بندی</h4><div class="chips" id="catChips">${catChips()}</div></div>
    <label class="f">مرتب‌سازی${sel('sort',[['varano','امتیاز ورانو من'],['cheap','ارزان‌ترین'],['fast','سریع‌ترین ارسال'],['reviews','بیشترین نظر']],state.sort)}</label>
    <label class="f">حداقل امتیاز فروشگاه${sel('minRating',[[0,'همه'],[4,'۴ به بالا'],[4.2,'۴٫۲ به بالا'],[4.4,'۴٫۴ به بالا']],state.minRating)}</label>
    <label class="f">حداکثر زمان ارسال${sel('maxDays',[[0,'مهم نیست'],[1,'۱ روز'],[2,'تا ۲ روز'],[3,'تا ۳ روز']],state.maxDays)}</label>
    <label class="check"><input type="checkbox" data-in="f" data-k="freeShip" ${state.freeShip?'checked':''}> فقط ارسال رایگان</label>
    <div><h4 style="margin-bottom:8px">اولویت من</h4><div class="chips presetChips">${presetChips()}</div></div>
  </div></aside><section id="res">${resultsHtml()}</section></div>`;
}
const catChips=()=>[{id:'all',name:'همه'},...CATS].map(c=>`<button class="chip ${state.cat===c.id?'on':''}" data-act="cat" data-k="${c.id}">${c.name}</button>`).join('');
ACT.cat=b=>{state.cat=b.dataset.k;$('#catChips').innerHTML=catChips();renderResults()};
ACT.stab=b=>{state.tab=b.dataset.k;render(true)};
const CAT_HUE={digital:215,home:30,fashion:330,sport:140,beauty:345,books:45,kids:95,auto:20};
function catCards(){return CATS.map(c=>{const n=PRODUCTS.filter(p=>p.cat===c.id).length,m=SHOPS.filter(s=>(s.cats||[]).includes(c.id)).length;return `<button class="catcard" style="--h:${CAT_HUE[c.id]??170}" data-act="catgo" data-k="${esc(c.id)}"><span class="ci">${ico(c.icon)}</span><b>${esc(c.name)}</b><span class="cs"><span>${fa(n)} کالا</span><span>${fa(m)} فروشگاه</span></span></button>`}).join('')}
ACT.catgo=b=>{state.cat=b.dataset.k;state.q='';state.tab='products';if(curRoute()==='search')render(true);else location.hash='#search'};
ACT.quick=b=>{state.q=b.dataset.k;state.tab='products';location.hash='#search'};
INP.f=el=>{const k=el.dataset.k;state[k]=el.type==='checkbox'?el.checked:(k==='sort'?el.value:+el.value);renderResults()};
INP.hq=el=>{state.q=el.value;if(['search','shops'].includes(curRoute()))renderResults()};

/* ---------- PRODUCT ---------- */
function offersHtml(p){
  const BEST=bestOffer(p,state.w),L=p.offers.map(o=>({o,sc:offerScore(o,p,state.w)})).sort((a,b)=>(b.o.id===BEST.o.id)-(a.o.id===BEST.o.id)||b.sc-a.sc),fast=Math.min(...p.offers.map(o=>o.days));
  return L.map((x,i)=>{
    const o=x.o,s=SHOP[o.shop],diff=(o.total-p.minTotal)/p.minTotal;
    const tg=(o.id===BEST.o.id?`<span class="pill brand">${ico('verified')} پیشنهاد ورانو</span>`:'')+(o.total===p.minTotal?'<span class="pill good">ارزان‌ترین جمع</span>':'')+(o.days===fast?'<span class="pill info">سریع‌ترین</span>':'');
    return `<div class="offer ${o.id===BEST.o.id?'top1':''}">
      <div class="row" style="flex-wrap:nowrap">${avatar(s)}<div class="grow"><div class="row" style="gap:6px"><a href="#shop-${s.id}" style="font-weight:800">${s.name}</a>${tg}</div>
        <div class="row sm muted" style="gap:6px">${stars(s.st.avg)}<span>${rt(s.st.avg)} · ${fa(s.st.n)} نظر</span>${s.lowConf?'<span class="pill warn">نظر کافی نیست</span>':''}<span class="hide-sm">· ${pct(VER[s.id])} خرید تأییدشده</span></div></div></div>
      <div class="kv"><span>قیمت نهایی (با ارسال)</span><b style="font-size:17px">${money(o.total)}</b><span>کالا ${fa(o.price)} + ارسال ${o.ship?fa(o.ship):'رایگان'}${diff>.001?` · <b style="color:var(--bad)">+${pct(diff)}</b>`:''}</span></div>
      <div class="kv"><span>تحویل</span><b>${fa(o.days)} روز کاری</b><span>${o.ret} روز مرجوعی · ${o.war} · ${o.stock}</span></div>
      <div style="display:grid;justify-items:center;gap:2px">${ring(x.sc,{size:62,sw:7,fs:18})}<span class="xs muted">امتیاز ورانو</span></div>
      <div class="acts"><button class="btn pri sm" data-act="go" data-k="${s.name}" data-o="${o.id}">رفتن به فروشگاه</button><button class="btn sm" data-act="addb" data-k="${p.id}">${ico('plus')} سبد هوشمند</button></div></div>`}).join('');
}
function histInfo(p){
  const R=state.histR===30?30:90,h=p.hist.slice(-R),v=ALGO.priceVerdict(h),nd=fa(R);
  const lowPct=Math.round(v.pctl*100);
  if(v.verdict==='buy')return {cls:'good',t:`قیمت امروز در ${fa(Math.max(1,Math.round(100-lowPct)))}٪ روزهای ${nd} روز اخیر گران‌تر بوده؛ یعنی نزدیک کف قیمت است و روند هم نزولی نیست. زمان مناسبی برای خرید است.`};
  if(v.verdict==='buy-falling')return {cls:'info',t:`قیمت نزدیک کف ${nd} روز اخیر است ولی هنوز در حال کاهش است (حدود ${pct(Math.abs(v.slopePct))} در روز). اگر عجله ندارید، چند روز صبر کنید یا هشدار قیمت بگذارید.`};
  if(v.verdict==='wait')return {cls:'warn',t:`قیمت امروز از ${fa(lowPct)}٪ روزهای ${nd} روز اخیر بالاتر است (${pct(Math.max(0,-v.belowAvg))} بالاتر از میانگین). بهتر است هشدار قیمت فعال کنید.`};
  return {cls:'info',t:`قیمت در میانهٔ بازهٔ ${nd} روز اخیر است (از ${fa(lowPct)}٪ روزها بالاتر)؛ نوسان خاصی دیده نمی‌شود.`};
}
ACT.histr=b=>{state.histR=+b.dataset.k;render(true)};
function prodReviewsHtml(p){
  let L=REV_PROD[p.id].filter(r=>!r.flag);if(state.pf.shop!=='all')L=L.filter(r=>r.shop===state.pf.shop);
  return `<div class="muted sm" style="margin-bottom:10px">${fa(L.length)} نظر</div><div class="stack">${L.slice(0,8).map(r=>reviewCard(r,{prod:false})).join('')||'<div class="empty">نظری ثبت نشده است.</div>'}</div>`;
}
function vProduct(id){
  const p=PROD[id];if(!p)return vNotFound();
  curProd=p;state.pf.shop='all';
  const st=p.st,hi=histInfo(p),cheapO=p.offers.find(o=>o.total===p.minTotal),inB=state.basket.some(b=>b.id===p.id);
  const HR=state.histR===30?30:90,hh=p.hist.slice(-HR),xl=Array(HR).fill('');xl[0]=dateStr(HR-1);xl[Math.round(HR/3)]=dateStr(HR-1-Math.round(HR/3));xl[Math.round(2*HR/3)]=dateStr(HR-1-Math.round(2*HR/3));xl[HR-1]='امروز';
  const al=state.alerts[p.id];
  return `<div class="crumbs"><a href="#home">ورانو</a>›<a href="#search">${catName(p.cat)}</a>›<span>${p.short}</span></div>
  <div class="card"><div class="phead">${tile(p)}<div class="stack" style="gap:14px">
    <div><span class="pill brand">${p.brand}</span><h1 style="font-size:24px;margin-top:8px">${p.name}</h1></div>
    <div class="chips">${p.specs.map(x=>`<span class="tag">${x}</span>`).join('')}</div>
    <div class="row">${stars(st.avg)}<b>${rt(st.avg)}</b><span class="muted sm">از ${fa(st.n)} نظر معتبر · ${pct(st.sat)} راضی</span></div>
    <div class="row" style="gap:28px"><div class="kv"><span>کمترین قیمت کالا</span><b style="font-size:22px">${money(Math.min(...p.offers.map(o=>o.price)))}</b></div><div class="kv"><span>کمترین جمع با ارسال</span><b style="font-size:22px">${money(p.minTotal)}</b><span>${SHOP[cheapO.shop].name}</span></div></div>
    <div class="row"><button class="btn pri" data-act="addb" data-k="${p.id}">${ico('cart')} ${inB?'افزودن یک عدد دیگر':'افزودن به سبد هوشمند'}</button><a class="btn" href="#alert-anchor" data-act="scrollto" data-k="alertCard">${ico('bell')} هشدار قیمت</a></div>
  </div></div></div>

  <section class="section"><div class="spread"><div><h2>مقایسه ${fa(p.offers.length)} فروشگاه</h2><div class="muted sm">مرتب‌شده بر اساس امتیاز ورانو شما</div></div><div class="chips presetChips">${presetChips()}</div></div>
    <div class="stack" id="offers" style="margin-top:14px">${offersHtml(p)}</div></section>

  <section class="section grid g-main"><div class="card"><div class="card-h"><h3>${ico('chart')} تاریخچه قیمت ${fa(HR)} روز اخیر</h3><span class="seg2" role="group" aria-label="بازه">${[30,90].map(k=>`<button class="btn sm ${HR===k?'pri':'ghost'}" data-act="histr" data-k="${k}">${fa(k)} روز</button>`).join('')}</span><span class="pill ${hi.cls}">${hi.cls==='good'?'زمان مناسب خرید':hi.cls==='warn'?'کمی گران':'عادی'}</span></div>
      ${cx(w=>lineChart(w,{series:[{v:hh,c:'var(--c1)'}],h:230,fmt:fmtM,xl}),230)}
      <div class="row sm" style="margin-top:10px;gap:20px"><span class="muted">کمترین: <b style="color:var(--fg)">${fa(Math.min(...hh))}</b></span><span class="muted">بیشترین: <b style="color:var(--fg)">${fa(Math.max(...hh))}</b></span><span class="muted">میانگین: <b style="color:var(--fg)">${fa(Math.round(mean(hh)))}</b></span></div>
      <div class="pill ${hi.cls}" style="margin-top:12px;white-space:normal;border-radius:12px;padding:8px 14px;line-height:1.8">${ico(hi.cls==='good'?'check':'info')} ${hi.t}</div></div>
    <div class="card" id="alertCard"><div class="card-h"><h3>${ico('bell')} هشدار قیمت</h3></div>
      <p class="muted sm" style="margin-top:-6px">وقتی جمع نهایی به قیمت دلخواه شما رسید خبر می‌دهیم.</p>
      <label class="f">قیمت هدف (تومان)<input type="number" id="alertVal" step="10000" value="${al||Math.round(p.minTotal*.95/10000)*10000}"></label>
      ${LIVE()?`<label class="f" style="margin-top:10px">ایمیل شما<input type="email" id="alertEmail" dir="ltr" placeholder="name@example.com" autocomplete="email"></label>`:''}
      <button class="btn pri" style="width:100%;margin-top:12px" data-act="alert" data-k="${p.id}">${al?'به‌روزرسانی هشدار':'فعال‌سازی هشدار'}</button>
      ${al?`<div class="pill good" style="margin-top:10px">${ico('check')} هشدار فعال: ${fa(al)} تومان</div>`:''}
      ${LIVE()?'':`<p class="xs muted" style="margin:12px 0 0">${ico('info')} در نسخه نمایشی، اعلان واقعی ارسال نمی‌شود.</p>`}</div></section>

  <section class="section"><h2 style="margin-bottom:14px">نظرات خریداران درباره این کالا</h2>
    <div class="grid g-side" style="grid-template-columns:minmax(0,1fr) 320px"><div><div class="row" style="margin-bottom:12px"><label class="f" style="min-width:220px">فیلتر فروشگاه<select data-in="pf"><option value="all">همه فروشگاه‌ها</option>${p.shops.map(s=>`<option value="${s}">${SHOP[s].name}</option>`).join('')}</select></label></div><div id="pRev">${prodReviewsHtml(p)}</div></div>
    <div class="card" style="align-self:start"><div class="row" style="flex-wrap:nowrap;gap:16px"><div class="big">${rt(st.avg)}</div><div>${stars(st.avg)}<div class="xs muted">${fa(st.n)} نظر معتبر</div></div></div><hr class="sep">
      <div class="stack" style="gap:8px">${[5,4,3,2,1].map(k=>`<div class="dist"><span>${fa(k)}★</span>${bar(st.n?st.dist[k]/st.n*100:0,k>=4?'good':k===3?'acc':'bad')}<span class="muted">${fa(st.dist[k])}</span></div>`).join('')}</div><hr class="sep">
      <h4 style="margin-bottom:10px">نکات پرتکرار</h4><div class="stack" style="gap:8px">${TK.filter(t=>st.topics[t].m>2).map(t=>`<div class="dimrow" style="grid-template-columns:90px 1fr 40px"><span class="sm">${TOPICS[t].s}</span>${bar(st.topics[t].sat*100,st.topics[t].sat>=.7?'good':st.topics[t].sat>=.5?'acc':'bad')}<span class="sm muted">${pct(st.topics[t].sat)}</span></div>`).join('')}</div></div></div></section>

  ${reviewForm(p)}

  <section class="section"><h2 style="margin-bottom:14px">کالاهای مشابه</h2><div class="hgrid">${PRODUCTS.filter(x=>x.cat===p.cat&&x.id!==p.id).slice(0,4).map(pcard).join('')}</div></section>`;
}
INP.pf=el=>{state.pf.shop=el.value;setRegion('#pRev',prodReviewsHtml(curProd))};
ACT.go=async b=>{if(!LIVE()||!b.dataset.o){toast(`در نسخه واقعی به وب‌سایت «${b.dataset.k}» منتقل می‌شوید (دمو).`);return}try{const r=await api('/click',{method:'POST',body:{offerId:+b.dataset.o}});if(r.url)window.open(r.url,'_blank','noopener');else toast(`وب‌سایت «${b.dataset.k}» هنوز ثبت نشده است.`)}catch(e){toast(e.message)}};
ACT.addb=b=>{const it=state.basket.find(x=>x.id===b.dataset.k);if(it)it.q++;else state.basket.push({id:b.dataset.k,q:1});saveBasket();updBasketBadge();toast(`${PROD[b.dataset.k].short} به سبد هوشمند اضافه شد.`);if(curRoute()==='basket')renderBasket()};
ACT.alert=async b=>{const v=+$('#alertVal').value;if(!v){toast('یک قیمت معتبر وارد کنید.');return}if(LIVE()){const em=$('#alertEmail')?.value.trim();if(!em){toast('ایمیل خود را وارد کنید.');return}try{await api('/alerts',{method:'POST',body:{productId:b.dataset.k,email:em,targetTotal:v}})}catch(e){toast(e.message);return}}state.alerts[b.dataset.k]=v;render(true);toast('هشدار قیمت فعال شد.')};
ACT.scrollto=(b,e)=>{e.preventDefault();$('#'+b.dataset.k)?.scrollIntoView({behavior:'smooth',block:'center'})};

/* ---------- SHOP ---------- */
function shopScoreHtml(s){const sc=shopScore(s,state.w);return `<div style="display:grid;justify-items:center;gap:4px">${ring(sc,{size:92,sw:10,fs:27})}<b class="sm">امتیاز ورانو</b><span class="xs muted">رتبه ${fa(shopRank(s))} از ${fa(SHOPS.length)}</span></div>`}
function shopRevHtml(s){
  let L=REV_SHOP[s.id].filter(r=>state.sf.sus||!r.flag);
  if(state.sf.sent==='pos')L=L.filter(r=>r.rating>=4);if(state.sf.sent==='neg')L=L.filter(r=>r.rating<=2);
  if(state.sf.topic!=='all')L=L.filter(r=>r.topics.some(x=>x.t===state.sf.topic));
  return `<div class="muted sm" style="margin-bottom:10px">${fa(L.length)} نظر</div><div class="stack">${L.slice(0,10).map(r=>reviewCard(r,{shop:false})).join('')||'<div class="empty">نظری با این فیلتر وجود ندارد.</div>'}</div>`;
}
function vShop(id){
  const s=SHOP[id];if(!s)return vNotFound();
  state.sf={sent:'all',topic:'all',sus:false};
  const st=s.st,mine=PRODUCTS.filter(p=>p.shops.includes(s.id));
  return `<div class="crumbs"><a href="#home">ورانو</a>›<a href="#shops">فروشگاه‌ها</a>›<span>${s.name}</span></div>
  <div class="card"><div class="shead">${avatar(s,'lg')}<div class="stack" style="gap:8px"><h1 style="font-size:26px">${s.name} ${s.pro?'<span class="pill acc" style="font-size:13px;vertical-align:middle" title="این فروشگاه اشتراک حرفه‌ای ورانو دارد">فروشگاه حرفه‌ای</span>':''}</h1><div class="muted">${s.tag} · ${s.city} · فعال از ${fa(s.since)}</div>
    <div class="row">${stars(st.avg)}<b>${rt(st.avg)}</b><span class="muted sm">${fa(st.n)} نظر معتبر · ${pct(st.sat)} راضی</span>${s.lowConf?`<span class="pill warn" title="امتیاز این فروشگاه با تعداد نظر کم، به میانگین بازار نزدیک‌تر می‌شود">نظر کافی نیست (کمتر از ${fa(MIN_REV)} نظر)</span>`:''}</div>
    <div class="row" style="gap:6px"><span class="pill good">${ico('verified')} ${pct(VER[s.id])} خرید تأییدشده</span>${st.flagged?`<span class="pill warn">${ico('flag')} ${fa(st.flagged)} نظر مشکوک حذف شد</span>`:''}<span class="pill info">پاسخ‌دهی ${pct(s.resp)}</span></div></div>
    <div id="shScore" data-s="${s.id}">${shopScoreHtml(s)}</div></div>
    <div class="row" style="margin-top:16px"><button class="btn" data-act="cmp" data-k="${s.id}">${ico('scale')} افزودن به مقایسه</button>${META.demo?`<a class="btn ghost" href="#admin-overview" data-act="adminAs" data-k="${s.id}">${ico('dash')} نمایش پنل مدیر این فروشگاه</a>`:''}</div></div>

  <section class="section grid g-main"><div class="card"><div class="card-h"><h3>${ico('chart')} کیفیت خدمات در ۶ بُعد</h3><span class="xs muted">خط مشکی = میانگین بازار</span></div>
    <div class="stack" style="gap:14px">${TK.map(t=>`<div class="dimrow"><span>${TOPICS[t].n}</span><div class="mkbar bar thick ${s.dimS[t]>=MKT[t]?'good':'warn'}" style="--m:${MKT[t]}%"><i style="--v:${s.dimS[t]}%"></i><b style="--m:${MKT[t]}%"></b></div><b>${fa(s.dimS[t])}</b></div>`).join('')}</div></div>
    <div class="card"><div class="card-h"><h3>${ico('truck')} ارسال و سیاست‌ها</h3></div><div class="stack" style="gap:10px">
      <div class="spread"><span class="muted">هزینه ارسال</span><b>${fa(s.ship.cost)} تومان</b></div><div class="spread"><span class="muted">ارسال رایگان از</span><b>${fa(s.ship.free)} تومان</b></div>
      <div class="spread"><span class="muted">زمان معمول تحویل</span><b>${fa(s.ship.days)} روز کاری</b></div><div class="spread"><span class="muted">مهلت مرجوعی</span><b>${fa(s.policy.ret)} روز</b></div>
      <div class="spread"><span class="muted">گارانتی</span><b>${s.policy.war}</b></div><div class="spread"><span class="muted">زمان پاسخ به نظرات</span><b>${fa(s.replyH)} ساعت</b></div></div></div></section>

  <section class="section"><h2 style="margin-bottom:14px">کالاهای این فروشگاه</h2><div class="card tbl-card"><div class="scroll-x"><table class="rtable"><thead><tr><th>کالا</th><th>قیمت</th><th>جمع با ارسال</th><th>رتبه قیمت</th><th>امتیاز ورانو</th></tr></thead><tbody>${mine.map(p=>{
    const o=p.offers.find(x=>x.shop===s.id),rank=[...p.offers].sort((a,b)=>a.total-b.total).findIndex(x=>x.shop===s.id)+1,sc=offerScore(o,p,state.w);
    return `<tr><td><a href="#product-${p.id}" style="font-weight:700">${p.short}</a></td><td>${money(o.price)}</td><td>${money(o.total)}</td><td><span class="pill ${rank===1?'good':rank===p.offers.length?'bad':''}">${fa(rank)} از ${fa(p.offers.length)}</span></td><td><span class="pill ${scoreTone(sc)}">${fa(sc)}</span></td></tr>`}).join('')}</tbody></table></div></div></section>

  <section class="section"><div class="spread"><h2>نظرات خریداران</h2></div>
    <div class="row" style="margin:14px 0"><label class="f" style="min-width:170px">نوع نظر<select data-in="sf" data-k="sent"><option value="all">همه</option><option value="pos">راضی (۴ و ۵ ستاره)</option><option value="neg">ناراضی (۱ و ۲ ستاره)</option></select></label>
    <label class="f" style="min-width:170px">موضوع<select data-in="sf" data-k="topic"><option value="all">همه</option>${TK.map(t=>`<option value="${t}">${TOPICS[t].n}</option>`).join('')}</select></label>
    <label class="check" style="margin-top:22px"><input type="checkbox" data-in="sf" data-k="sus"> نمایش نظرات مشکوک (حذف‌شده از امتیاز)</label></div>
    <div id="shRev" data-s="${s.id}">${shopRevHtml(s)}</div></section>`;
}
INP.sf=el=>{state.sf[el.dataset.k]=el.type==='checkbox'?el.checked:el.value;setRegion('#shRev',shopRevHtml(SHOP[$('#shRev').dataset.s]))};
ACT.adminAs=b=>{state.adminShop=b.dataset.k};

/* ---------- COMPARE ---------- */
function cmpHtml(){
  const L=state.compare.map(id=>SHOP[id]);if(L.length<2)return '<div class="empty">حداقل دو فروشگاه را برای مقایسه انتخاب کنید.</div>';
  const cs=['var(--c1)','var(--c2)','var(--c3)'];
  const rows=[
   ['امتیاز ورانو (با اولویت شما)',s=>shopScore(s,state.w),v=>fa(v),1],['میانگین ستاره',s=>s.st.avg,rt,1],['تعداد نظر معتبر',s=>s.st.n,fa,1],['رضایت خریداران',s=>s.st.sat,pct,1],
   ...TK.map(t=>[TOPICS[t].n,s=>s.dimS[t],fa,1]),
   ['هزینه ارسال',s=>s.ship.cost,v=>fa(v)+' تومان',-1],['ارسال رایگان از',s=>s.ship.free,v=>fa(v/1e6,{maximumFractionDigits:1})+' میلیون',-1],['زمان تحویل',s=>s.ship.days,v=>fa(v)+' روز',-1],['مهلت مرجوعی',s=>s.policy.ret,v=>fa(v)+' روز',1],
   ['نرخ پاسخ‌دهی',s=>s.resp,pct,1],['زمان پاسخ',s=>s.replyH,v=>fa(v)+' ساعت',-1],['نظرات خرید تأییدشده',s=>VER[s.id],pct,1]];
  return `<div class="grid g-main"><div class="card"><div class="card-h"><h3>${ico('scale')} نمودار راداری</h3>${legend(L.map((s,i)=>({n:s.name,c:cs[i]})))}</div>${cx(w=>radar(w,L.map((s,i)=>({v:TK.map(t=>s.dimS[t]),c:cs[i]}))),300)}</div>
  <div class="card tbl-card"><div class="scroll-x"><table class="rtable cmp"><thead><tr><th></th>${L.map(s=>`<th><a href="#shop-${s.id}" class="row" style="justify-content:center;gap:6px">${avatar(s,'sm')}${s.name}</a></th>`).join('')}</tr></thead><tbody>${rows.map(r=>{
    const vals=L.map(s=>r[1](s)),best=r[3]>0?Math.max(...vals):Math.min(...vals);
    return `<tr><td>${r[0]}</td>${vals.map(v=>`<td class="${v===best&&new Set(vals).size>1?'best':''}">${r[2](v)}</td>`).join('')}</tr>`}).join('')}</tbody></table></div></div></div>`;
}
function vCompare(){
  return `<div class="page-head"><div><div class="crumbs"><a href="#home">ورانو</a>›<span>مقایسه فروشگاه‌ها</span></div><h2>مقایسه فروشگاه‌ها</h2><div class="muted sm">تا ۳ فروشگاه را انتخاب کنید؛ سبزها بهترین مقدار هر ردیف‌اند.</div></div></div>
  <div class="chips" id="cmpChips" style="margin-bottom:16px">${cmpChips()}</div><div id="cmpRes">${cmpHtml()}</div>`;
}
const cmpChips=()=>SHOPS.map(s=>`<button class="chip ${state.compare.includes(s.id)?'on':''}" data-act="cmp" data-k="${s.id}">${s.name}</button>`).join('');
ACT.cmp=b=>{const id=b.dataset.k,i=state.compare.indexOf(id);if(i>=0)state.compare.splice(i,1);else{if(state.compare.length>=3)state.compare.shift();state.compare.push(id)}
  if(curRoute()==='compare'){$('#cmpChips').innerHTML=cmpChips();setRegion('#cmpRes',cmpHtml())}else{toast(`${SHOP[id].name} به مقایسه اضافه شد.`);location.hash='#compare'}};

/* ---------- SMART BASKET ---------- */
function analyzeBasket(){
  const items=state.basket.map(b=>({p:PROD[b.id],q:b.q}));if(!items.length)return null;
  const opts=[];
  for(let m=1;m<(1<<SHOPS.length);m++){
    const set=SHOPS.filter((_,i)=>m&(1<<i));if(!items.every(it=>it.p.offers.some(o=>set.some(s=>s.id===o.shop))))continue;
    const g={};items.forEach(it=>{let best=null;it.p.offers.forEach(o=>{if(!set.some(s=>s.id===o.shop))return;if(!best||o.price<best.price)best=o});(g[best.shop]=g[best.shop]||[]).push({...it,o:best})});
    let total=0,ship=0,days=0;const parts=Object.entries(g).map(([sid,L])=>{const s=SHOP[sid],sub=sum(L.map(x=>x.o.price*x.q)),sh=sub>=s.ship.free?0:s.ship.cost;total+=sub+sh;ship+=sh;days=Math.max(days,...L.map(x=>x.o.days));return {s,L,sub,sh}});
    opts.push({parts,total,ship,days,n:parts.length});
  }
  if(!opts.length)return {items,none:true};
  const singles=opts.filter(o=>o.n===1),cheapest=[...opts].sort((a,b)=>a.total-b.total||a.n-b.n)[0],fastest=[...opts].sort((a,b)=>a.days-b.days||a.total-b.total)[0];
  const trusted=singles.length?[...singles].sort((a,b)=>shopScore(b.parts[0].s,state.w)-shopScore(a.parts[0].s,state.w))[0]:null;
  const ref=singles.length?Math.max(...singles.map(o=>o.total)):null;
  return {items,cheapest,fastest,trusted,ref,singles};
}
function optCard(title,desc,o,ref,best){
  return `<div class="plan-opt ${best?'best':''}"><div class="spread"><div><h3>${title}</h3><div class="muted sm">${desc}</div></div>${ref&&ref>o.total?`<span class="pill good">${fa(Math.round((1-o.total/ref)*100))}٪ صرفه‌جویی</span>`:''}</div>
   ${o.parts.map(x=>`<div class="card tight flat"><div class="spread"><a class="row" style="gap:8px" href="#shop-${x.s.id}">${avatar(x.s,'sm')}<b>${x.s.name}</b></a><span class="sm muted">${x.sh?'ارسال '+fa(x.sh)+' تومان':'ارسال رایگان'} · ${fa(Math.max(...x.L.map(i=>i.o.days)))} روز</span></div>
    <div class="stack" style="gap:4px;margin-top:8px">${x.L.map(i=>`<div class="spread sm"><span>${i.p.short} ${i.q>1?'× '+fa(i.q):''}</span><span class="muted">${fa(i.o.price*i.q)}</span></div>`).join('')}</div></div>`).join('')}
   <div class="spread"><div><div class="xs muted">جمع نهایی</div><b style="font-size:20px">${money(o.total)}</b></div><div class="xs muted" style="text-align:end">${fa(o.n)} فروشگاه · تحویل تا ${fa(o.days)} روز</div></div>
   <button class="btn ${best?'pri':''}" data-act="go" data-k="${o.parts.map(x=>x.s.name).join(' و ')}">ادامه خرید</button></div>`;
}
function basketResHtml(){
  const a=analyzeBasket();
  if(!a)return '<div class="empty">سبد شما خالی است. از صفحه هر کالا «سبد هوشمند» را بزنید تا ورانو ارزان‌ترین ترکیب فروشگاه‌ها را پیدا کند.</div>';
  if(a.none)return '<div class="empty">هیچ ترکیبی از فروشگاه‌ها همه کالاهای سبد را ندارد.</div>';
  const same=(x,y)=>x&&y&&x.parts.map(p=>p.s.id).sort().join()===y.parts.map(p=>p.s.id).sort().join();
  const cards=[optCard('ارزان‌ترین ترکیب',a.cheapest.n>1?'کالاها از چند فروشگاه خریداری می‌شوند':'همه چیز از یک فروشگاه',a.cheapest,a.ref,true)];
  if(a.trusted&&!same(a.trusted,a.cheapest))cards.push(optCard('مطمئن‌ترین فروشگاه واحد','بهترین امتیاز ورانو با اولویت‌های شما',a.trusted,a.ref,false));
  if(!same(a.fastest,a.cheapest)&&!same(a.fastest,a.trusted))cards.push(optCard('سریع‌ترین تحویل','کمترین زمان رسیدن کل سفارش',a.fastest,a.ref,false));
  return `<div class="grid g3" style="align-items:start">${cards.join('')}</div><p class="xs muted" style="margin-top:12px">${ico('info')} هزینه ارسال هر فروشگاه جدا حساب می‌شود و ارسال رایگان (بالای سقف هر فروشگاه) در محاسبه اعمال شده است.</p>`;
}
function basketItemsHtml(){
  return state.basket.length?state.basket.map(b=>{const p=PROD[b.id];return `<div class="bitem"><div style="width:64px">${tile(p)}</div><div><a href="#product-${p.id}" style="font-weight:700">${p.name}</a><div class="xs muted">${fa(p.offers.length)} فروشگاه · از ${fa(p.minTotal)} تومان</div></div>
    <div class="qty"><button data-act="qty" data-k="${p.id}" data-d="-1" aria-label="کم">${ico('minus')}</button><span>${fa(b.q)}</span><button data-act="qty" data-k="${p.id}" data-d="1" aria-label="زیاد">${ico('plus')}</button></div><button class="btn ghost sm" data-act="rmb" data-k="${p.id}">${ico('x')} حذف</button></div>`}).join(''):'';
}
function renderBasket(onlyRes){if(!onlyRes)setRegion('#basketItems',basketItemsHtml());setRegion('#basketRes',basketResHtml());updBasketBadge()}
function vBasket(){
  const free=PRODUCTS.filter(p=>!state.basket.some(b=>b.id===p.id));
  return `<div class="page-head"><div><div class="crumbs"><a href="#home">ورانو</a>›<span>سبد هوشمند</span></div><h2>سبد هوشمند</h2><div class="muted sm">چند کالا را کنار هم بگذارید تا ورانو بهترین ترکیب فروشگاه‌ها را پیدا کند.</div></div></div>
  <div class="grid g-side" style="grid-template-columns:minmax(0,1fr) 340px;align-items:start"><div class="stack" id="basketItems">${basketItemsHtml()}</div>
    <div class="card"><h4 style="margin-bottom:10px">افزودن کالا</h4><div class="row" style="flex-wrap:nowrap"><select id="addSel" aria-label="کالا">${free.map(p=>`<option value="${p.id}">${p.short}</option>`).join('')}</select><button class="btn pri" data-act="addsel">${ico('plus')}</button></div><hr class="sep"><h4 style="margin-bottom:10px">اولویت من</h4><div class="chips presetChips">${presetChips()}</div></div></div>
  <section class="section"><h2 style="margin-bottom:14px">بهترین راه خرید این سبد</h2><div id="basketRes">${basketResHtml()}</div></section>`;
}
ACT.qty=b=>{const it=state.basket.find(x=>x.id===b.dataset.k);it.q=clamp(it.q+ +b.dataset.d,1,9);saveBasket();vBasketRefresh()};
ACT.rmb=b=>{state.basket=state.basket.filter(x=>x.id!==b.dataset.k);saveBasket();render(true)};
ACT.addsel=()=>{const v=$('#addSel')?.value;if(!v)return;state.basket.push({id:v,q:1});saveBasket();render(true)};
function vBasketRefresh(){renderBasket()}
function updBasketBadge(){const n=sum(state.basket.map(b=>b.q));document.querySelectorAll('.cartCnt').forEach(el=>{el.textContent=fa(n);el.hidden=!n})}
function vNotFound(){return '<div class="empty">این صفحه پیدا نشد. <a href="#home" style="color:var(--brand);font-weight:700">بازگشت به خانه</a></div>'}

;
/* =====================  ADMIN PANEL (shop owner)  ===================== */
state.open={};
const DAYS=['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
const NOTICE_OFFLINE=`<div class="banner" role="note">${ico('dboff')}<div><b>نسخه نمایشی؛ این وب‌اپ به هیچ پایگاه داده‌ای متصل نیست.</b>
  <div class="sm">همه فروشگاه‌ها، قیمت‌ها و نظرات ساختگی‌اند و در مرورگر ساخته می‌شوند. هیچ داده‌ای ذخیره نمی‌شود؛ پاسخ‌ها و تیک وظایف با بستن صفحه از بین می‌رود. بخش «برنامه رشد هوشمند» هم فعلاً با الگوهای از پیش‌نوشته کار می‌کند و به API هوش مصنوعی وصل نیست.</div></div></div>`;
const pts=x=>fa(Math.round(x*100));
const unansweredOf=s=>REV_SHOP[s.id].filter(r=>!r.flag&&r.rating<=3&&!r.reply&&!state.replied[r.id]);

function pricePos(s){
  return PRODUCTS.filter(p=>p.shops.includes(s.id)).map(p=>{
    const sorted=[...p.offers].sort((a,b)=>a.total-b.total),o=p.offers.find(x=>x.shop===s.id),rank=sorted.findIndex(x=>x.shop===s.id)+1,cheap=sorted[0];
    const other=sorted.filter(x=>x.shop!==s.id),second=other[0];
    const vs=p.offers.map(x=>({x,sc:offerScore(x,p,PRESETS.balanced.w)})).sort((a,b)=>b.sc-a.sc),vrank=vs.findIndex(v=>v.x.shop===s.id)+1;
    return {p,o,rank,n:p.offers.length,cheap,gap:(o.total-cheap.total)/cheap.total,headroom:rank===1&&second?(second.total-o.total)/o.total:0,vrank,vscore:vs[vrank-1].sc};
  });
}
function alertsFor(s){
  const A=[],L=REV_SHOP[s.id],cur=windowStats(L,0,30),un=unansweredOf(s);
  if(un.length)A.push({k:'bad',ic:'message',t:`${fa(un.length)} نظر منفی بدون پاسخ`,d:'پاسخ سریع و محترمانه به نظرات منفی اعتماد خریداران بعدی را بالا می‌برد.',to:'reviews',lab:'پاسخ دادن'});
  TK.forEach(t=>{const a=cur.topics[t].sat,m=MKT_SAT[t];if(a!=null&&cur.topics[t].m>=4&&m-a>.1)A.push({k:'warn',ic:TOPICS[t].ico,t:`رضایت از «${TOPICS[t].n}» ${pts(m-a)}٪ کمتر از میانگین بازار`,d:`در ۳۰ روز اخیر ${fa(cur.topics[t].m-cur.topics[t].p)} نظر منفی در این موضوع ثبت شده است.`,to:'topics',lab:'بررسی'})});
  const bad=pricePos(s).filter(r=>r.rank===r.n&&r.gap>.06);
  if(bad.length)A.push({k:'warn',ic:'tag',t:`${fa(bad.length)} کالا گران‌ترین پیشنهاد بازار است`,d:`${bad.map(r=>r.p.short).slice(0,2).join('، ')}${bad.length>2?' و …':''} بیش از ۶٪ از ارزان‌ترین گران‌تر است.`,to:'competitors',lab:'مشاهده قیمت‌ها'});
  if(cur.flagged)A.push({k:'info',ic:'flag',t:`${fa(cur.flagged)} نظر مشکوک شناسایی و از امتیاز حذف شد`,d:'نظرهای تکراری یا بدون خرید روی امتیاز شما اثر نمی‌گذارند.',to:'reviews',lab:'مشاهده'});
  const best=TK.filter(t=>cur.topics[t].m>=4).sort((a,b)=>(cur.topics[b].sat-MKT_SAT[b])-(cur.topics[a].sat-MKT_SAT[a]))[0];
  if(best&&cur.topics[best].sat>MKT_SAT[best])A.push({k:'good',ic:'check',t:`نقطه قوت: ${TOPICS[best].n}`,d:`رضایت ${pct(cur.topics[best].sat)} است، ${pts(cur.topics[best].sat-MKT_SAT[best])}٪ بالاتر از بازار. در تبلیغات روی آن تکیه کنید.`,to:'topics',lab:'جزئیات'});
  return A.sort((a,b)=>['bad','warn','info','good'].indexOf(a.k)-['bad','warn','info','good'].indexOf(b.k)).slice(0,6);
}

/* ---------- shell ---------- */
const ADMIN_TABS=[['overview','dash','نمای کلی'],['reviews','message','نظرات مشتریان'],['topics','chart','تحلیل رضایت'],['competitors','users','رقبا و قیمت'],['plan','sparkle','برنامه رشد هوشمند'],['sim','bolt','شبیه‌ساز فروش'],['about','dboff','درباره این دمو']];
function adminShell(tab){
  if(needLogin()){if(!state.user)return custShell(vLogin(),'login');if(state.user.role==='manager')state.adminShop=state.user.shopId}
  const s=SHOP[state.adminShop],un=unansweredOf(s).length;
  const views={overview:aOverview,reviews:aReviews,topics:aTopics,competitors:aCompetitors,plan:aPlan,sim:aSim,about:aAbout,offers:aOffers,moderation:aModeration,account:aAccount,applications:aApplications,catalog:aCatalog,invites:aInvites,profile:aProfile,billing:aBilling,payments:aPayments,users:aUsers};
  const inner=(views[tab]||aOverview)(s);
  return `${demoStrip()}<header class="top"><div class="top-in">
    <a class="logo" href="#home"><span class="mark">${ico('scale')}</span><span>ورانو<small>پنل مدیر فروشگاه</small></span></a>
    <div class="grow"></div>
    <label class="row sm" style="gap:8px"><span class="muted hide-sm">فروشگاه نمایشی:</span><select id="ashop" data-in="ashop" style="width:190px;height:40px" ${canSwitch()?'':'disabled'}>${SHOPS.map(x=>`<option value="${x.id}" ${x.id===s.id?'selected':''}>${x.name}</option>`).join('')}</select></label>
    ${modeSeg('admin')}${userChip()}<button class="iconbtn" data-act="theme" aria-label="تغییر تم">${ico('moon')}</button></div></header>
  <main class="wrap"><div class="admin"><aside class="side"><div class="card tight"><div class="row" style="flex-wrap:nowrap">${avatar(s)}<div class="grow"><b>${s.name}</b><div class="xs muted">${s.tag}</div></div></div>
      <div class="row" style="margin-top:10px;gap:6px"><span class="pill brand">رتبه ${fa(shopRank(s,PRESETS.balanced.w))} از ${fa(SHOPS.length)}</span><span class="pill acc">${ico('star')} ${rt(s.st.avg)}</span></div></div>
    <nav aria-label="بخش‌های پنل">${adminTabs().map(t=>`<a href="#admin-${t[0]}" class="${tab===t[0]?'on':''}">${ico(t[1])}${t[2]}${t[0]==='reviews'&&un?`<span class="cnt">${fa(un)}</span>`:''}</a>`).join('')}</nav>
    ${modeBadge()}</aside>
    <div id="adminBody" style="min-width:0">${notice()}${inner}</div></div></main>${footer()}`;
}
INP.ashop=el=>selectShop(el.value);

/* ---------- overview ---------- */
function kpi(label,val,d,sp,tone){return `<div class="kpi"><div class="l"><span>${label}</span>${d||''}</div><div class="v">${val}</div>${sp?spark(sp,tone):''}</div>`}
function aOverview(s){
  const L=REV_SHOP[s.id],cur=windowStats(L,0,30),prev=windowStats(L,30,60),tr=trend(L,12),wk=s.wk;
  const clkC=sum(wk.slice(-4).map(x=>x.clk)),clkP=sum(wk.slice(-8,-4).map(x=>x.clk)),ordC=sum(wk.slice(-4).map(x=>x.ord)),impC=sum(wk.slice(-4).map(x=>x.imp));
  const mk=[...Array(12)].map((_,i)=>mean(SHOPS.map(x=>trend(REV_SHOP[x.id],12)[i])));
  const xl=Array(12).fill('');[0,3,6,9,11].forEach(i=>xl[i]=dateStr((11-i)*7));xl[11]='این هفته';
  const sc=shopScore(s,PRESETS.balanced.w),rank=shopRank(s,PRESETS.balanced.w),al=alertsFor(s),un=unansweredOf(s);
  const maxF=impC,fun=[['نمایش در نتایج ورانو',impC],['بازدید صفحه کالا/فروشگاه',s.profileViews],['کلیک به فروشگاه',clkC],['سفارش (تخمینی)',ordC]];
  const heatMax=s.heat.flat().indexOf(Math.max(...s.heat.flat())),pd=Math.floor(heatMax/12),ph=(heatMax%12)*2;
  const ranked=[...SHOPS].sort((a,b)=>shopScore(b,PRESETS.balanced.w)-shopScore(a,PRESETS.balanced.w));
  return `<div class="page-head"><div><h2>سلام، مدیر ${s.name}</h2><div class="muted sm">خلاصه عملکرد ۳۰ روز اخیر در مقایسه با ۳۰ روز قبل از آن</div></div></div>
  <div class="grid g3">
   ${kpi('میانگین امتیاز',rt(cur.avg),delta(cur.avg-prev.avg,{dec:2}),tr.slice(-8),'var(--c1)')}
   ${kpi('رضایت خریداران',pct(cur.sat),delta((cur.sat-prev.sat)*100,{unit:' امتیاز',dec:0}),null)}
   ${kpi('شاخص توصیه (NPS)',fa(Math.round(cur.nps)),delta(cur.nps-prev.nps,{unit:' امتیاز',dec:0}),null)}
   ${kpi('نظرات معتبر جدید',fa(cur.n),delta(prev.n?(cur.n-prev.n)/prev.n*100:0,{unit:'٪',dec:0}),null)}
   ${kpi('نرخ پاسخ‌دهی',pct(s.resp),`<span class="xs muted">میانگین ${fa(s.replyH)} ساعت</span>`,null)}
   ${kpi('کلیک به فروشگاه (تخمینی)',fa(clkC),delta(clkP?(clkC-clkP)/clkP*100:0,{unit:'٪',dec:0}),wk.map(x=>x.clk).slice(-8),'var(--c2)')}
  </div>
  <div class="grid g-main" style="margin-top:16px">
   <div class="card"><div class="card-h"><h3>${ico('up')} روند امتیاز در ۱۲ هفته</h3>${legend([{n:s.name,c:'var(--c1)'},{n:'میانگین بازار',c:'var(--c3)',dash:1}])}</div>${cx(w=>lineChart(w,{series:[{v:mk,c:'var(--c3)',dash:1},{v:tr,c:'var(--c1)'}],h:240,fmt:v=>rt(v),xl,yMin:Math.floor(Math.min(...tr,...mk)*10-1)/10,yMax:5}),240)}</div>
   <div class="card"><div class="card-h"><h3>${ico('target')} جایگاه در بازار</h3></div><div class="row" style="gap:18px;flex-wrap:nowrap;margin-bottom:14px">${ring(sc,{size:96,sw:10,fs:28})}<div><div class="big" style="font-size:30px">رتبه ${fa(rank)}</div><div class="muted sm">از ${fa(SHOPS.length)} فروشگاه با وزن‌های متعادل</div></div></div>
    <div class="stack" style="gap:7px">${ranked.map((x,i)=>`<div class="dimrow" style="grid-template-columns:20px 90px 1fr 32px;${x.id===s.id?'font-weight:800;color:var(--brand-strong)':''}"><span class="muted xs">${fa(i+1)}</span><span class="sm">${x.name}</span>${bar(shopScore(x,PRESETS.balanced.w),x.id===s.id?'':'acc')}<span class="sm">${fa(shopScore(x,PRESETS.balanced.w))}</span></div>`).join('')}</div></div></div>
  <div class="grid g-main" style="margin-top:16px">
   <div class="card"><div class="card-h"><h3>${ico('chart')} رضایت به تفکیک موضوع (۳۰ روز اخیر)</h3><span class="xs muted">خط مشکی = میانگین بازار</span></div><div class="stack" style="gap:14px">${TK.map(t=>{const a=cur.topics[t].sat,b=prev.topics[t].sat,m=MKT_SAT[t];if(a==null)return `<div class="dimrow"><span>${TOPICS[t].n}</span><span class="muted xs">داده کافی نیست</span><span></span></div>`;
      return `<div class="dimrow" style="grid-template-columns:130px minmax(0,1fr) 92px"><span>${TOPICS[t].n}</span><div class="mkbar bar thick ${a>=m?'good':a>=m-.1?'acc':'bad'}" style="--m:${m*100}%"><i style="--v:${a*100}%"></i><b></b></div><span class="row" style="gap:6px;justify-content:flex-end"><b>${pct(a)}</b>${b!=null?delta((a-b)*100,{dec:0}):''}</span></div>`}).join('')}</div></div>
   <div class="card"><div class="card-h"><h3>${ico('bell')} هشدارهای امروز</h3></div><div class="stack" style="gap:10px">${al.map(a=>`<div class="alert ${a.k}"><div class="dot">${ico(a.ic)}</div><div><b class="sm">${a.t}</b><div class="xs muted">${a.d}</div></div><a class="btn sm" href="#admin-${a.to}">${a.lab}</a></div>`).join('')||'<div class="empty">هشداری نیست.</div>'}</div></div></div>
  <div class="grid g2" style="margin-top:16px">
   <div class="card"><div class="card-h"><h3>${ico('filter')} قیف ورانو (۳۰ روز، تخمینی)</h3></div><div class="funnel">${fun.map((f,i)=>`<div class="st"><span>${f[0]}</span>${bar(Math.max(4,f[1]/maxF*100),i===3?'good':'')}<b class="num">${fa(f[1])}</b></div>`).join('')}</div>
     <div class="row sm muted" style="margin-top:12px;gap:16px"><span>نرخ کلیک: <b style="color:var(--fg)">${fa(impC?clkC/impC*100:0,{maximumFractionDigits:1})}٪</b></span><span>تبدیل کلیک به سفارش: <b style="color:var(--fg)">${fa(clkC?ordC/clkC*100:0,{maximumFractionDigits:1})}٪</b></span></div></div>
   <div class="card"><div class="card-h"><h3>${ico('clock')} بهترین زمان برای کمپین</h3><span class="pill acc">اوج: ${DAYS[pd]} ${fa(ph)}–${fa(ph+2)}</span></div>
     <div class="heat">${s.heat.map((row,d)=>`<span class="l">${DAYS[d]}</span>${row.map(v=>`<span class="c" style="--a:${v.toFixed(2)}" title="${DAYS[d]}"></span>`).join('')}`).join('')}<span></span>${[...Array(12)].map((_,h)=>`<span class="xs muted" style="text-align:center">${h%2===0?fa(h*2):''}</span>`).join('')}</div></div></div>
  <div class="grid g2" style="margin-top:16px">
   <div class="card"><div class="card-h"><h3>${ico('star')} توزیع امتیازها (۹۰ روز)</h3><span class="xs muted">${fa(s.st.n)} نظر معتبر</span></div><div class="stack" style="gap:8px">${[5,4,3,2,1].map(k=>`<div class="dist"><span>${fa(k)}★</span>${bar(s.st.n?s.st.dist[k]/s.st.n*100:0,k>=4?'good':k===3?'acc':'bad')}<span class="muted">${fa(s.st.dist[k])}</span></div>`).join('')}</div></div>
   <div class="card"><div class="card-h"><h3>${ico('message')} نظرات منفی منتظر پاسخ</h3><a class="btn sm" href="#admin-reviews">همه</a></div><div class="stack" style="gap:10px">${un.slice(0,3).map(r=>`<div class="quote"><div class="row" style="gap:8px">${stars(r.rating)}<span class="xs">${dateStr(r.days)}</span></div>${esc(r.text)}</div>`).join('')||'<div class="empty">همه نظرات منفی پاسخ داده شده‌اند.</div>'}</div></div></div>`;
}

/* ---------- reviews ---------- */
const DRAFTS={delivery:'بابت تأخیر در ارسال سفارش‌تان صمیمانه عذرخواهی می‌کنیم. موضوع را با واحد لجستیک بررسی کردیم و برای جبران، کد تخفیف ۱۰٪ خرید بعدی برایتان فعال شد.',
 packaging:'متأسفیم که بسته‌بندی سفارش‌تان مناسب نبوده است. روند بسته‌بندی را اصلاح می‌کنیم و در صورت هرگونه آسیب به کالا، تعویض رایگان انجام می‌شود.',
 quality:'از اینکه کیفیت کالا انتظارتان را برآورده نکرده متأسفیم. لطفاً شماره سفارش را برای ما بفرستید تا کالا را بدون هزینه بررسی یا تعویض کنیم.',
 support:'بابت دیر پاسخ دادن پشتیبانی عذرخواهی می‌کنیم. سرپرست تیم پشتیبانی همین امروز با شما تماس می‌گیرد تا مشکل را به‌طور کامل حل کند.',
 returns:'متأسفیم که فرآیند مرجوعی برایتان زمان‌بر بوده است. درخواست شما در اولویت قرار گرفت و مبلغ ظرف ۴۸ ساعت کاری بازگردانده می‌شود.',
 price:'ممنون که بازخورد قیمت را با ما در میان گذاشتید. سیاست قیمت‌گذاری و هزینه ارسال را بازبینی می‌کنیم تا تجربه شفاف‌تری داشته باشید.'};
function draftFor(r){const first=r.author.split(' ')[0],neg=r.topics.find(x=>!x.pos);return `${first} عزیز، سلام. ${neg?DRAFTS[neg.t]:'از اعتماد و نظر خوب شما سپاسگزاریم. خوشحالیم که تجربه‌ی خوبی داشتید و منتظر خرید بعدی شما هستیم.'}`}
function adminReview(r,s){
  const rep=state.replied[r.id];
  let acts='';
  if(r.flag)acts=`<button class="btn sm" data-act="rep-flag" data-k="${r.id}">${ico('flag')} گزارش اعتراض به ورانو</button>`;
  else if(!r.reply&&!rep)acts=`<button class="btn sm pri" data-act="ropen" data-k="${r.id}">${ico('message')} پاسخ</button>`;
  const open=state.open[r.id]&&!r.reply&&!rep;
  return `<div>${reviewCard(r,{shop:false})}${rep?`<div class="reply" style="margin:-8px 14px 0;border-radius:0 0 10px 10px"><b class="sm">پاسخ شما</b><div>${esc(rep)}</div></div>`:''}
    ${acts?`<div class="row" style="margin-top:8px">${acts}</div>`:''}
    ${open?`<div class="compose card tight flat"><textarea id="rt-${r.id}" rows="3" placeholder="پاسخ خود را بنویسید…" aria-label="پاسخ"></textarea><div class="row"><button class="btn sm" data-act="rdraft" data-k="${r.id}">${ico('sparkle')} پیش‌نویس هوشمند (نمایشی)</button><button class="btn sm pri" data-act="rsend" data-k="${r.id}">ارسال پاسخ</button><button class="btn sm ghost" data-act="ropen" data-k="${r.id}">انصراف</button></div></div>`:''}</div>`;
}
function reviewListHtml(s){
  const f=state.rf,q=nz(f.q);
  let L=REV_SHOP[s.id].filter(r=>{
    if(f.f==='neg'&&!(r.rating<=2&&!r.flag))return false;if(f.f==='pos'&&!(r.rating>=4&&!r.flag))return false;
    if(f.f==='unans'&&!(!r.flag&&r.rating<=3&&!r.reply&&!state.replied[r.id]))return false;if(f.f==='flag'&&!r.flag)return false;
    if(f.f==='all'&&r.flag&&false)return false;
    if(f.topic!=='all'&&!r.topics.some(x=>x.t===f.topic))return false;
    if(q&&!nz(r.text+PROD[r.prod].short+r.author).includes(q))return false;return true});
  return `<div class="muted sm" style="margin-bottom:10px">${fa(L.length)} نظر</div><div class="stack" style="gap:16px">${L.slice(0,14).map(r=>adminReview(r,s)).join('')||'<div class="empty">نظری با این فیلتر پیدا نشد.</div>'}</div>${L.length>14?`<p class="muted sm" style="margin-top:12px">۱۴ نظر اول نمایش داده شد؛ برای محدودتر کردن از فیلترها استفاده کنید.</p>`:''}`;
}
function aReviews(s){
  const L=REV_SHOP[s.id],un=unansweredOf(s).length,neg=L.filter(r=>!r.flag&&r.rating<=2).length,fl=L.filter(r=>r.flag).length;
  const sel=(k,o)=>`<select data-in="rf" data-k="${k}" aria-label="${k}">${o.map(x=>`<option value="${x[0]}" ${state.rf[k]===x[0]?'selected':''}>${x[1]}</option>`).join('')}</select>`;
  return `<div class="page-head"><div><h2>نظرات مشتریان</h2><div class="muted sm">به نظرات پاسخ بدهید؛ نظرهای مشکوک جدا علامت‌گذاری شده‌اند.</div></div><div class="row"><span class="pill bad">${fa(un)} بی‌پاسخ</span><span class="pill">${fa(neg)} منفی</span><span class="pill warn">${fa(fl)} مشکوک</span></div></div>
  <div class="card flat" style="margin-bottom:16px"><div class="grid g3"><label class="f">وضعیت${sel('f',[['all','همه'],['unans','منفی بدون پاسخ'],['neg','فقط منفی (۱ و ۲ ستاره)'],['pos','فقط مثبت'],['flag','مشکوک']])}</label>
    <label class="f">موضوع${sel('topic',[['all','همه'],...TK.map(t=>[t,TOPICS[t].n])])}</label>
    <label class="f">جستجو در متن<input type="search" data-in="rf" data-k="q" placeholder="نام کالا یا کلمه…" value="${esc(state.rf.q)}"></label></div></div>
  <div id="revList">${reviewListHtml(s)}</div>`;
}
INP.rf=el=>{state.rf[el.dataset.k]=el.value;setRegion('#revList',reviewListHtml(SHOP[state.adminShop]))};
ACT.ropen=b=>{state.open[b.dataset.k]=!state.open[b.dataset.k];setRegion('#revList',reviewListHtml(SHOP[state.adminShop]))};
ACT.rdraft=b=>{const r=REVIEWS.find(x=>x.id===b.dataset.k);$('#rt-'+r.id).value=draftFor(r);toast('پیش‌نویس نمونه ساخته شد؛ در نسخه واقعی توسط هوش مصنوعی نوشته می‌شود.')};
ACT.rsend=async b=>{const id=b.dataset.k,v=$('#rt-'+id).value.trim();if(!v){toast('متن پاسخ خالی است.');return}if(persist()){try{await api(`/admin/reviews/${id.slice(1)}/reply`,{method:'POST',body:{text:v}})}catch(e){toast(e.message);return}}state.replied[id]=v;state.open[id]=false;render(true);toast(persist()?'پاسخ شما ثبت شد.':'پاسخ ثبت شد (فقط در حافظه مرورگر).')};
ACT['rep-flag']=async b=>{if(!persist()){toast('اعتراض شما ثبت شد (نمایشی).');return}try{await api(`/admin/reviews/${b.dataset.k.slice(1)}/dispute`,{method:'POST',body:{reason:'اعتراض مدیر فروشگاه'}});toast('اعتراض شما برای بررسی ثبت شد.')}catch(e){toast(e.message)}};

;
/* ---------- topics / satisfaction analysis ---------- */
const KW={pos:['سریع','محکم','اصل','مطابق','عالی','به‌صرفه','محترمانه','راحت','منصفانه'],neg:['دیر','له‌شده','مشکوک','معطل','بی‌حوصله','بالاتر','ایراد','تأخیر','ضعیف']};
function topicQuote(s,t,pos){const r=REV_SHOP[s.id].find(r=>!r.flag&&r.topics.some(x=>x.t===t&&x.pos===pos));return r?`<div class="quote">«${esc(r.text.split('.')[0])}.» <span class="xs">· ${dateStr(r.days)}</span></div>`:''}
function aTopics(s){
  const L=REV_SHOP[s.id],cur=windowStats(L,0,30),prev=windowStats(L,30,60),prods=PRODUCTS.filter(p=>p.shops.includes(s.id));
  const kw=[];['pos','neg'].forEach(k=>KW[k].forEach(w=>{const c=L.filter(r=>!r.flag&&r.text.includes(w)).length;if(c)kw.push({w,c,k})}));kw.sort((a,b)=>b.c-a.c);
  const cell=(p,t)=>{let m=0,g=0;L.forEach(r=>{if(r.flag||r.prod!==p.id)return;r.topics.forEach(x=>{if(x.t===t){m++;if(x.pos)g++}})});if(m<2)return `<span class="c" style="--a:0;--cc:var(--muted)">—</span>`;const v=g/m,band=v>=.75?['var(--good)',(v-.75)/.25]:v>=.5?['var(--warn)',.4]:['var(--bad)',(.5-v)/.5];return `<span class="c" style="--a:${clamp(band[1],0,1).toFixed(2)};--cc:${band[0]}" title="${fa(m)} اشاره">${pts(v)}٪</span>`};
  return `<div class="page-head"><div><h2>تحلیل رضایت مشتریان</h2><div class="muted sm">استخراج موضوع و احساس از متن نظرات (در نسخه واقعی با مدل زبانی)</div></div></div>
  <div class="grid g3">${TK.map(t=>{const a=cur.topics[t],b=prev.topics[t],m=MKT_SAT[t];return `<div class="card"><div class="card-h" style="margin-bottom:8px"><h3>${ico(TOPICS[t].ico)} ${TOPICS[t].n}</h3>${a.sat!=null&&b.sat!=null?delta((a.sat-b.sat)*100,{dec:0}):''}</div>
    ${a.sat==null?'<div class="muted sm">داده کافی نیست.</div>':`<div class="row" style="align-items:flex-end;gap:10px"><div class="big" style="font-size:34px">${pct(a.sat)}</div><div class="xs muted" style="padding-bottom:6px">رضایت · ${fa(a.m)} اشاره</div></div>
    <div class="mkbar bar thick ${a.sat>=m?'good':a.sat>=m-.1?'acc':'bad'}" style="--m:${m*100}%;margin-block:10px"><i style="--v:${a.sat*100}%"></i><b></b></div><div class="xs muted">میانگین بازار ${pct(m)}</div>
    <div class="stack" style="gap:8px;margin-top:10px">${topicQuote(s,t,false)}${topicQuote(s,t,true)}</div>`}</div>`}).join('')}</div>
  <div class="card" style="margin-top:16px"><div class="card-h"><h3>${ico('list')} نقشه حرارتی: کالا × موضوع</h3><span class="xs muted">درصد اشارات مثبت · «—» یعنی داده کم</span></div><div class="scroll-x"><div class="hm" style="min-width:560px"><div class="r"><span></span>${TK.map(t=>`<span class="xs muted" style="text-align:center">${TOPICS[t].s}</span>`).join('')}</div>${prods.map(p=>`<div class="r"><a href="#product-${p.id}" class="sm" style="font-weight:600">${p.short}</a>${TK.map(t=>cell(p,t)).join('')}</div>`).join('')}</div></div></div>
  <div class="card" style="margin-top:16px"><div class="card-h"><h3>${ico('message')} کلمات پرتکرار در نظرات</h3></div><div class="chips">${kw.map(x=>`<span class="pill ${x.k==='pos'?'good':'bad'}" style="font-size:13px;padding:3px 14px">${x.w} <b>${fa(x.c)}</b></span>`).join('')||'<span class="muted">کلمه‌ای یافت نشد.</span>'}</div></div>`;
}

/* ---------- competitors & pricing ---------- */
function aCompetitors(s){
  if(!pricePos(s).length)return '<div class="empty">این فروشگاه هنوز پیشنهادی ثبت نکرده است.</div>';
  const rows=pricePos(s),won=rows.filter(r=>r.vrank===1).length,cheapN=rows.filter(r=>r.rank===1).length;
  const overlap={};rows.forEach(r=>r.p.shops.forEach(x=>{if(x!==s.id)overlap[x]=(overlap[x]||0)+1}));
  const comps=Object.entries(overlap).sort((a,b)=>b[1]-a[1]||shopScore(SHOP[b[0]],PRESETS.balanced.w)-shopScore(SHOP[a[0]],PRESETS.balanced.w)).slice(0,4).map(([id,n])=>({s:SHOP[id],n}));
  if(!comps.length)return '<div class="page-head"><div><h2>رقبا و جایگاه قیمت</h2></div></div><div class="empty">هنوز فروشگاه دیگری کالاهای مشترک با شما نمی‌فروشد؛ فعلاً رقیب مستقیمی ندارید.</div>';
  const avgC=TK.map(t=>Math.round(mean(comps.map(c=>c.s.dimS[t])))),best=comps.reduce((a,b)=>shopScore(b.s,PRESETS.balanced.w)>shopScore(a.s,PRESETS.balanced.w)?b:a,comps[0]);
  const sc=shopScore(s,PRESETS.balanced.w);
  return `<div class="page-head"><div><h2>رقبا و جایگاه قیمت</h2><div class="muted sm">رقبای مستقیم شما، فروشگاه‌هایی هستند که کالاهای مشترک می‌فروشند.</div></div></div>
  <div class="grid g3"><div class="kpi"><div class="l">کالاهایی که «پیشنهاد ورانو» شما هستند</div><div class="v">${fa(won)} از ${fa(rows.length)}</div>${bar(won/rows.length*100,'good')}</div>
    <div class="kpi"><div class="l">کالاهایی با ارزان‌ترین جمع نهایی</div><div class="v">${fa(cheapN)} از ${fa(rows.length)}</div>${bar(cheapN/rows.length*100)}</div>
    <div class="kpi"><div class="l">فاصله امتیاز با بهترین رقیب</div><div class="v">${sc-shopScore(best.s,PRESETS.balanced.w)>=0?'+':''}${fa(sc-shopScore(best.s,PRESETS.balanced.w))}</div><div class="xs muted">${best.s.name}</div></div></div>
  <div class="grid g-main" style="margin-top:16px"><div class="card"><div class="card-h"><h3>${ico('users')} مقایسه ۶ بُعد</h3>${legend([{n:s.name,c:'var(--c1)'},{n:'میانگین رقبا',c:'var(--c3)',dash:1},{n:best.s.name,c:'var(--c2)'}])}</div>${cx(w=>radar(w,[{v:avgC,c:'var(--c3)',dash:1},{v:TK.map(t=>best.s.dimS[t]),c:'var(--c2)'},{v:TK.map(t=>s.dimS[t]),c:'var(--c1)'}]),300)}</div>
   <div class="card"><div class="card-h"><h3>رقبای مستقیم</h3></div><div class="stack">${comps.map(c=>`<a class="alert info" href="#shop-${c.s.id}" style="grid-template-columns:auto 1fr auto">${avatar(c.s,'sm')}<div><b class="sm">${c.s.name}</b><div class="xs muted">${fa(c.n)} کالای مشترک · ${rt(c.s.st.avg)} ستاره</div></div><span class="pill ${shopScore(c.s,PRESETS.balanced.w)>sc?'bad':'good'}">${fa(shopScore(c.s,PRESETS.balanced.w))}</span></a>`).join('')}</div></div></div>
  <div class="card tbl-card" style="margin-top:16px"><div class="card-h" style="padding:16px 16px 0"><h3>${ico('tag')} قیمت شما در برابر بازار</h3></div><div class="scroll-x"><table class="rtable"><thead><tr><th>کالا</th><th>جمع نهایی شما</th><th>ارزان‌ترین بازار</th><th>رتبه قیمت</th><th>رتبه ورانو</th><th>پیشنهاد</th></tr></thead><tbody>${rows.map(r=>{
    let tip;if(r.rank===1)tip=r.headroom>=.02?`<span class="pill good">می‌توانید تا ${pts(r.headroom-.005)}٪ گران‌تر کنید</span>`:'<span class="pill good">جایگاه خوب؛ حفظ کنید</span>';
    else tip=`<span class="pill ${r.gap>.06?'bad':'warn'}">کاهش ${pts(r.gap)}٪ ← ${fa(Math.round(r.cheap.total/10000)*10000)} تومان</span>`;
    return `<tr><td><a href="#product-${r.p.id}" style="font-weight:700">${r.p.short}</a></td><td>${money(r.o.total)}</td><td>${money(r.cheap.total)} <span class="xs muted">${SHOP[r.cheap.shop].id===s.id?'(شما)':SHOP[r.cheap.shop].name}</span></td><td><span class="pill ${r.rank===1?'good':r.rank===r.n?'bad':''}">${fa(r.rank)} از ${fa(r.n)}</span></td><td><span class="pill ${r.vrank===1?'good':r.vrank===r.n?'bad':''}">${fa(r.vrank)} از ${fa(r.n)}</span></td><td>${tip}</td></tr>`}).join('')}</tbody></table></div></div>`;
}

/* ---------- AI growth plan (templates in the demo) ---------- */
const PLAYS={
 delivery:{ico:'truck',title:'کاهش زمان آماده‌سازی و ارسال سفارش‌ها',effort:'متوسط',steps:['زمان خروج سفارش از انبار را به کمتر از ۲۴ ساعت برسانید','برای ۵ کالای پرفروش موجودی اطمینان تعریف کنید','کد رهگیری را همان روز با پیامک به مشتری بفرستید','با یک شرکت پیک جایگزین برای روزهای شلوغ قرارداد ببندید']},
 packaging:{ico:'box',title:'استانداردسازی بسته‌بندی کالاهای حساس',effort:'کم',steps:['برای کالاهای شکستنی و دیجیتال کارتن دوجداره و فوم مشخص کنید','قبل از ارسال یک عکس از بسته ثبت کنید','نظرات مربوط به بسته‌بندی را هفتگی مرور کنید']},
 quality:{ico:'shield',title:'کنترل اصالت و کیفیت قبل از ارسال',effort:'متوسط',steps:['چک‌لیست بازرسی کالا را در انبار اجرا کنید','پلمب و کارت گارانتی هر کالا را قبل از ارسال بررسی کنید','کالاهای پرشکایت را موقتاً از تأمین‌کننده دیگری تهیه کنید']},
 support:{ico:'headset',title:'پاسخ‌گویی کمتر از ۲ ساعت در ساعات کاری',effort:'متوسط',steps:['یک شیفت پشتیبانی اختصاصی برای ساعت‌های اوج تعریف کنید','پاسخ‌های آماده برای ۱۰ سؤال پرتکرار بنویسید','زمان اولین پاسخ را هفتگی اندازه بگیرید']},
 returns:{ico:'undo',title:'ساده‌سازی مرجوعی و شفاف‌سازی گارانتی',effort:'کم',steps:['فرآیند مرجوعی را در ۳ مرحله و با فرم آنلاین ارائه کنید','مهلت و شرایط مرجوعی را روی صفحه هر کالا بنویسید','بازگشت وجه را حداکثر ظرف ۴۸ ساعت انجام دهید']},
 price:{ico:'tag',title:'هم‌سطح‌سازی قیمت کالاهای پرفروش با بازار',effort:'کم',steps:['قیمت کالاهایی که گران‌ترین پیشنهاد بازارند را بازبینی کنید','به‌جای کاهش قیمت، سقف ارسال رایگان را پایین بیاورید','قیمت را هفتگی با ورانو مقایسه کنید']}
};
const EF={'کم':1,'متوسط':2,'زیاد':3};
function genPlan(s){
  const L=REV_SHOP[s.id],cur=windowStats(L,0,30),prev=windowStats(L,30,60),items=[],un=unansweredOf(s),pp=pricePos(s),heatMax=s.heat.flat().indexOf(Math.max(...s.heat.flat()));
  const gaps=TK.map(t=>({t,a:cur.topics[t],b:prev.topics[t],gap:MKT_SAT[t]-(cur.topics[t].sat??MKT_SAT[t])})).filter(g=>g.a.m>=3).sort((a,b)=>b.gap-a.gap);
  gaps.slice(0,3).forEach(g=>{
    if(g.gap<-0.04)return;
    const P=PLAYS[g.t],drop=g.b.sat!=null?g.b.sat-g.a.sat:0,impact=clamp(Math.round(2+g.gap*9+drop*6),2,5),neg=g.a.m-g.a.p;
    const nq=L.find(r=>!r.flag&&r.topics.some(x=>x.t===g.t&&!x.pos));
    items.push({id:'t-'+g.t,ico:P.ico,title:P.title,effort:P.effort,impact,steps:P.steps,
      why:`رضایت از «${TOPICS[g.t].n}» در ۳۰ روز اخیر ${pct(g.a.sat)} است${g.gap>0?`، یعنی ${pts(g.gap)}٪ کمتر از میانگین بازار`:''}${drop>.05?` و ${pts(drop)} امتیاز نسبت به ماه قبل افت کرده`:''}. ${fa(neg)} نظر منفی در این موضوع ثبت شده است.`,
      quote:nq?esc(nq.text.split('.')[0])+'.':'',gain:`+${fa(impact*2.4,{maximumFractionDigits:0})}٪ کلیک`});
  });
  const bad=pp.filter(r=>r.rank>1&&r.gap>.05).sort((a,b)=>b.gap-a.gap);
  if(bad.length)items.push({id:'g-price',ico:'tag',title:'اصلاح قیمت '+fa(Math.min(bad.length,3))+' کالای کم‌رقابت',effort:'کم',impact:4,steps:bad.slice(0,3).map(r=>`${r.p.short}: ${pts(r.gap)}٪ گران‌تر از ارزان‌ترین؛ قیمت هدف حدود ${fa(Math.round(r.cheap.total/10000)*10000)} تومان`).concat(['پس از اصلاح، رتبه ورانو را بعد از ۷ روز بررسی کنید']),why:`این کالاها بیش از ۵٪ از ارزان‌ترین پیشنهاد گران‌ترند و در نتایج مرتب‌شده با «ارزان‌ترین» دیده نمی‌شوند.`,quote:'',gain:'+۹٪ کلیک'});
  if(un.length)items.push({id:'g-reply',ico:'message',title:'پاسخ به همه نظرات منفی تا ۲۴ ساعت',effort:'کم',impact:3,steps:[`${fa(un.length)} نظر منفی بی‌پاسخ را از بخش «نظرات» جواب بدهید`,'برای هر شکایت یک راه‌حل مشخص (تعویض، بازگشت وجه، تخفیف) پیشنهاد کنید','قالب پاسخ‌های آماده بسازید'],why:`نرخ پاسخ‌دهی شما ${pct(s.resp)} و میانگین زمان پاسخ ${fa(s.replyH)} ساعت است. خریداران بعدی پاسخ به نظرات منفی را هم می‌خوانند.`,quote:'',gain:'+۴٪ تبدیل'});
  const medFree=[...SHOPS].map(x=>x.ship.free).sort((a,b)=>a-b)[3];
  if(s.ship.free>medFree)items.push({id:'g-free',ico:'truck',title:'پایین‌آوردن سقف ارسال رایگان',effort:'کم',impact:3,steps:[`سقف فعلی ${fa(s.ship.free)} تومان است؛ میانه بازار ${fa(medFree)} تومان`,`سقف را روی ${fa(Math.round((s.ship.free+medFree)/2/100000)*100000)} تومان تنظیم کنید`,'اثر آن را بر میانگین سبد خرید دو هفته دنبال کنید'],why:'ورانو ارسال رایگان را در «جمع نهایی» حساب می‌کند؛ سقف بالا باعث می‌شود پیشنهاد شما در جمع نهایی گران‌تر دیده شود.',quote:'',gain:'+۶٪ سفارش'});
  items.push({id:'g-peak',ico:'clock',title:'کمپین تخفیف در ساعت اوج خرید',effort:'کم',impact:3,steps:[`پنجره هدف: ${DAYS[Math.floor(heatMax/12)]} ساعت ${fa((heatMax%12)*2)} تا ${fa((heatMax%12)*2+2)}`,'یک تخفیف محدود روی ۲ کالای پرمشاهده تعریف کنید','نتیجه را با قیف ورانو مقایسه کنید'],why:'بیشترین کلیک خریداران به فروشگاه شما در همین بازه ثبت می‌شود.',quote:'',gain:'+۵٪ کلیک'});
  if(VER[s.id]<.9||s.st.n<60)items.push({id:'g-invite',ico:'verified',title:'دعوت خودکار از خریداران برای ثبت نظر',effort:'متوسط',impact:2,steps:['۷ روز پس از تحویل، پیامک دعوت به ثبت نظر ارسال کنید','لینک مستقیم به صفحه ثبت نظر ورانو را بگذارید','سهم نظرات «خرید تأییدشده» را هدف‌گذاری کنید (بالای ۹۵٪)'],why:`سهم نظرات تأییدشده ${pct(VER[s.id])} و تعداد نظرات معتبر ${fa(s.st.n)} است. نظرات بیشتر و معتبرتر امتیاز را پایدارتر می‌کند.`,quote:'',gain:'+۳٪ اعتماد'});
  if(['digital','home'].includes(PRODUCTS.find(p=>p.shops.includes(s.id))?.cat))items.push({id:'g-bundle',ico:'box',title:'ساخت بسته‌های پیشنهادی (باندل)',effort:'متوسط',impact:2,steps:['برای هر کالای پرفروش یک کالای مکمل انتخاب کنید','تخفیف ۳ تا ۵ درصدی برای خرید با هم تعریف کنید','باندل‌ها را در «سبد هوشمند» ورانو معرفی کنید'],why:'سبد هوشمند ورانو مشتری را به ترکیب چند کالا تشویق می‌کند؛ باندل میانگین ارزش سفارش را بالا می‌برد.',quote:'',gain:'+۸٪ ارزش سفارش'});
  items.forEach(i=>{i.score=i.impact*10-EF[i.effort]*2;i.pri=i.impact>=4?'high':i.impact===3?'mid':'low'});
  items.sort((a,b)=>b.score-a.score);items.forEach((i,k)=>i.week=k<2?1:k<4?2:k<6?3:4);
  return items;
}
const PRI={high:['بالا','var(--bad)','bad'],mid:['متوسط','var(--warn)','warn'],low:['پایین','var(--info)','info']};
const stepKey=(s,i,k)=>s.id+':'+i.id+':'+k;
function planHtml(s){
  const items=state.aiPlan[s.id]||genPlan(s);
  if(state.ai.busy)return `<div class="card thinking"><div class="spinner"></div><b id="aiMsg">در حال خواندن نظرات…</b><div class="muted sm">این یک شبیه‌سازی است؛ در نسخه واقعی نظرات به API هوش مصنوعی ارسال می‌شود.</div></div>`;
  const top=items.slice(0,5),gain=sum(top.map(i=>i.impact))*2.4,rg=Math.min(5-s.st.avg,sum(top.map(i=>i.impact))*.04);
  const tot=sum(items.map(i=>i.steps.length)),done=sum(items.map(i=>i.steps.filter((_,k)=>state.tasks[stepKey(s,i,k)]).length));
  return `<div class="grid g3" style="margin-bottom:16px"><div class="kpi"><div class="l"><span>برآورد اجرای ۵ اقدام اول</span></div><div class="v" style="color:var(--good)">+${fa(gain,{maximumFractionDigits:0})}٪ کلیک</div><div class="xs muted">برآورد نمایشی بر پایه الگوی ساده</div></div>
    <div class="kpi"><div class="l"><span>امتیاز پیش‌بینی‌شده</span></div><div class="v">${rt(s.st.avg)} ← ${rt(s.st.avg+rg)}</div><div class="xs muted">طی ۶۰ تا ۹۰ روز</div></div>
    <div class="kpi"><div class="l"><span>پیشرفت اجرا</span><b>${fa(done)} از ${fa(tot)} گام</b></div>${bar(done/tot*100,'good thick')}</div></div>
  <div class="stack" style="gap:14px">${items.map(i=>{const pr=PRI[i.pri],d=i.steps.filter((_,k)=>state.tasks[stepKey(s,i,k)]).length;return `<div class="plan ${d===i.steps.length?'done':''}" style="--pc:${pr[1]}">
    <div class="spread"><div class="row" style="flex-wrap:nowrap;gap:12px"><div class="feat" style="padding:0;border:0;background:none"><div class="ico" style="background:color-mix(in srgb,${pr[1]} 14%,var(--surface));color:${pr[1]}">${ico(i.ico)}</div></div><h3>${i.title}</h3></div><div class="row" style="gap:6px"><span class="pill ${pr[2]}">اولویت ${pr[0]}</span><span class="pill">تلاش: ${i.effort}</span><span class="pill good">${i.gain}</span></div></div>
    <div class="muted sm">${i.why}</div>${i.quote?`<div class="quote">«${i.quote}»</div>`:''}
    <ul class="steps">${i.steps.map((st,k)=>`<li><label class="check sm"><input type="checkbox" data-in="task" data-k="${stepKey(s,i,k)}" ${state.tasks[stepKey(s,i,k)]?'checked':''}><span>${st}</span></label></li>`).join('')}</ul>
    <div class="spread xs muted"><span class="row" style="gap:8px">اثر مورد انتظار <span class="impact">${[1,2,3,4,5].map(n=>`<i class="${n<=i.impact?'on':''}"></i>`).join('')}</span></span><span>هفته ${fa(i.week)} · ${fa(d)} از ${fa(i.steps.length)} گام</span></div></div>`}).join('')}</div>
  <div class="card" style="margin-top:16px"><div class="card-h"><h3>${ico('clock')} نقشه ۳۰ روزه</h3></div><div class="grid g4">${[1,2,3,4].map(w=>`<div class="card tight flat"><b>هفته ${fa(w)}</b><div class="stack sm" style="gap:6px;margin-top:8px">${items.filter(i=>i.week===w).map(i=>`<div class="row" style="flex-wrap:nowrap;gap:6px"><span style="color:${PRI[i.pri][1]}">${ico(i.ico)}</span><span>${i.title}</span></div>`).join('')||'<span class="muted xs">—</span>'}</div></div>`).join('')}</div></div>`;
}
function aPlan(s){
  return `<div class="page-head"><div><h2>برنامه رشد هوشمند</h2><div class="muted sm">اقدام‌های اولویت‌دار برای افزایش فروش بر پایه نظرات، قیمت رقبا و رفتار خریداران</div></div>
   <button class="btn pri" data-act="aigen" ${state.ai.busy?'disabled':''}>${ico('sparkle')} تحلیل دوباره با هوش مصنوعی</button></div>
   <div class="pill acc" style="margin-bottom:14px;white-space:normal;border-radius:12px;padding:8px 14px;line-height:1.8">${planNote()}</div>
   <div id="planBody">${planHtml(s)}</div>`;
}
INP.task=async el=>{const k=el.dataset.k,v=el.checked;state.tasks[k]=v;setRegion('#planBody',planHtml(SHOP[state.adminShop]));if(persist()){try{await api('/admin/plan/steps',{method:'PUT',body:{shopId:state.adminShop,key:k,done:v}})}catch(e){state.tasks[k]=!v;setRegion('#planBody',planHtml(SHOP[state.adminShop]));toast(e.message)}}};
ACT.aigenLocal=()=>{
  if(state.ai.busy)return;state.ai.busy=true;const s=SHOP[state.adminShop];setRegion('#planBody',planHtml(s));
  const msgs=[`در حال خواندن ${fa(s.st.n)} نظر…`,'شناسایی موضوعات و احساس نظرات…','مقایسه با قیمت و کیفیت رقبا…','اولویت‌بندی اقدام‌ها…'];let i=0;
  const t=setInterval(()=>{i++;const m=$('#aiMsg');if(m&&i<msgs.length)m.textContent=msgs[i];if(i>=msgs.length){clearInterval(t);state.ai.busy=false;state.ai.round++;setRegion('#planBody',planHtml(s));toast('تحلیل نمایشی به‌روز شد.')}},700);
};

/* ---------- what-if simulator ---------- */
function simCalc(s){
  const m=state.sim,wk=s.wk.slice(-4),O=sum(wk.map(x=>x.ord)),C=sum(wk.map(x=>x.clk)),aov=s.aov,margin=.18,cost=aov*(1-margin);
  const baseNeg=Math.round((1-s.resp)*100),hs=Math.max(0,s.replyH-m.reply),pp=(m.neg-baseNeg)/100;
  let f=1;f*=1+(-m.price)/100*1.7;f*=1+m.days*.045;f*=1+hs*.004;if(m.free)f*=1.06;f*=1+Math.max(0,pp)*.12;
  const aov2=aov*(1+m.price/100)*(m.free?.985:1),O2=O*f,R=O*aov,R2=O2*aov2,P=O*(aov-cost),P2=O2*(aov2-cost);
  const s2={...s,dimS:{...s.dimS,price:clamp(s.dimS.price+(-m.price)*2.2,0,100),delivery:clamp(s.dimS.delivery+m.days*7,0,100),support:clamp(s.dimS.support+hs*.35,0,100)}};
  const sc=shopScore(s,PRESETS.balanced.w),sc2=shopScore(s2,PRESETS.balanced.w);
  const rk=1+SHOPS.filter(x=>x.id!==s.id&&shopScore(x,PRESETS.balanced.w)>sc).length,rk2=1+SHOPS.filter(x=>x.id!==s.id&&shopScore(x,PRESETS.balanced.w)>sc2).length;
  return {O,O2,R,R2,P,P2,sc,sc2,rk,rk2,C,baseNeg};
}
function simRes(s){
  const c=simCalc(s),row=(l,a,b,fm)=>`<div class="stack" style="gap:6px"><div class="spread"><b>${l}</b>${delta(a?((b-a)/Math.abs(a))*100:0,{unit:'٪',dec:1})}</div>
    <div class="dimrow" style="grid-template-columns:54px 1fr 110px"><span class="xs muted">فعلی</span>${bar(a/Math.max(a,b)*100)}<span class="sm num">${fm(a)}</span></div>
    <div class="dimrow" style="grid-template-columns:54px 1fr 110px"><span class="xs muted">سناریو</span>${bar(Math.max(0,b)/Math.max(a,b)*100,b>=a?'good':'bad')}<b class="sm num">${fm(b)}</b></div></div>`;
  return `<div class="stack" style="gap:18px">${row('سفارش ماهانه',c.O,c.O2,v=>fa(Math.round(v)))}${row('درآمد ماهانه',c.R,c.R2,v=>fa(v/1e6,{maximumFractionDigits:0})+' م')}${row('سود تخمینی (حاشیه ۱۸٪)',c.P,c.P2,v=>fa(v/1e6,{maximumFractionDigits:0})+' م')}</div>
  <hr class="sep"><div class="grid g2"><div class="kpi"><div class="l">امتیاز ورانو</div><div class="v">${fa(c.sc)} ← ${fa(c.sc2)}</div></div><div class="kpi"><div class="l">رتبه در بازار</div><div class="v">${fa(c.rk)} ← ${fa(c.rk2)}</div></div></div>
  ${c.P2<c.P?`<div class="pill warn" style="margin-top:12px;white-space:normal;border-radius:12px;padding:8px 14px;line-height:1.8">${ico('alert')} این سناریو سود را کم می‌کند؛ افزایش سفارش، کاهش حاشیه را جبران نمی‌کند.</div>`:''}`;
}
function aSim(s){
  const m=state.sim,hMax=Math.max(1,s.replyH);if(m.reply===0||m.reply>hMax)m.reply=hMax;if(!m.neg)m.neg=Math.round((1-s.resp)*100)||0;
  const sl=(k,l,min,max,step,unit)=>`<label class="slider" style="grid-template-columns:150px 1fr 70px"><span>${l}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${m[k]}" data-in="sim" data-k="${k}"><output id="so-${k}">${fa(m[k])}${unit}</output></label>`;
  return `<div class="page-head"><div><h2>شبیه‌ساز فروش</h2><div class="muted sm">تغییرها را امتحان کنید و اثر تقریبی روی سفارش، سود و رتبه را ببینید.</div></div></div>
  <div class="pill acc" style="margin-bottom:14px;white-space:normal;border-radius:12px;padding:8px 14px;line-height:1.8">${ico('info')} مدل نمایشی و ساده است؛ ضریب‌ها فرضی‌اند و فقط برای نشان‌دادن ایده استفاده می‌شوند.</div>
  <div class="grid g2" style="align-items:start"><div class="card"><div class="card-h"><h3>${ico('gear')} تغییرها</h3><button class="btn sm ghost" data-act="simreset">بازنشانی</button></div><div class="stack" style="gap:18px">
    ${sl('price','تغییر قیمت',-15,10,1,'٪')}${sl('days','کاهش زمان ارسال',0,3,1,' روز')}${sl('reply','زمان پاسخ به نظرات',1,hMax,1,' ساعت')}${sl('neg','پاسخ به منفی‌ها',0,100,5,'٪')}
    <label class="check"><input type="checkbox" data-in="sim" data-k="free" ${m.free?'checked':''}> کاهش ۲۰٪ی سقف ارسال رایگان</label></div></div>
   <div class="card"><div class="card-h"><h3>${ico('chart')} نتیجه تخمینی (ماهانه)</h3></div><div id="simRes">${simRes(s)}</div></div></div>`;
}
INP.sim=el=>{const k=el.dataset.k;state.sim[k]=el.type==='checkbox'?el.checked:+el.value;if(el.type==='range'){const o=$('#so-'+k);const u={price:'٪',days:' روز',reply:' ساعت',neg:'٪'}[k]||'';o.textContent=fa(+el.value)+u}setRegion('#simRes',simRes(SHOP[state.adminShop]))};
ACT.simreset=()=>{state.sim={price:0,days:0,reply:0,free:false,neg:0};render(true)};

/* ---------- about this demo ---------- */
function aAboutDemo(){
  const rows=[['فروشگاه‌ها و کالاها','ساختگی','آرایه‌های JavaScript داخل همین صفحه','warn'],['قیمت‌ها و تاریخچه قیمت','ساختگی','تولید با عدد تصادفی ثابت (seed)؛ با هر بار باز کردن یکسان است','warn'],['نظرات مشتریان','ساختگی','ساخته‌شده از جمله‌های الگو؛ برخی عمداً «مشکوک» هستند','warn'],['امتیاز ورانو و رتبه‌بندی','الگوریتم واقعی','محاسبه زنده با وزن‌های کاربر؛ روی داده ساختگی اجرا می‌شود','good'],['تحلیل رضایت و موضوعات','محاسبه واقعی','از برچسب موضوع هر نظر شمارش می‌شود (در نسخه واقعی: مدل زبانی)','good'],['برنامه رشد هوشمند','قالب از پیش‌نوشته','قاعده‌ها + عددهای داده‌ی ساختگی؛ جای اتصال API هوش مصنوعی','info'],['پاسخ به نظرات / تیک وظایف / هشدار قیمت','فقط حافظه مرورگر','با بستن صفحه پاک می‌شود','warn'],['ورود، پرداخت و اعلان','وجود ندارد','در این دمو پیاده‌سازی نشده','bad']];
  return `<div class="page-head"><div><h2>درباره این دمو</h2><div class="muted sm">چه چیزی واقعی است و چه چیزی نمایشی</div></div></div>
  <div class="card" style="border-color:var(--warn)"><div class="row" style="flex-wrap:nowrap;gap:14px"><div style="color:var(--warn)">${ico('dboff','')}</div><div><h3>این وب‌اپ به هیچ پایگاه داده‌ای متصل نیست</h3><p class="muted" style="margin:6px 0 0">هیچ درخواست شبکه‌ای، سرور یا پایگاه‌داده‌ای در کار نیست. همه چیز در مرورگر ساخته می‌شود و با بستن یا بازخوانی صفحه به حالت اول برمی‌گردد.</p></div></div></div>
  <div class="card tbl-card" style="margin-top:16px"><div class="scroll-x"><table class="rtable"><thead><tr><th>بخش</th><th>وضعیت</th><th>توضیح</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${r[0]}</b></td><td><span class="pill ${r[3]}">${r[1]}</span></td><td class="muted sm">${r[2]}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card" style="margin-top:16px"><div class="card-h"><h3>معماری نسخه واقعی (پیشنهادی)</h3></div><div class="arch"><div class="live"><b>رابط کاربری</b><div class="muted">همین دمو · فعال</div></div><div class="off"><b>API</b><div class="muted">احراز هویت، جستجو، امتیازدهی · غیرفعال</div></div><div class="off"><b>پایگاه داده</b><div class="muted">فروشگاه، کالا، قیمت، نظر · غیرفعال</div></div><div class="off"><b>هوش مصنوعی</b><div class="muted">تحلیل نظرات و برنامه رشد · غیرفعال</div></div></div></div>
  <div class="card" style="margin-top:16px"><div class="card-h"><h3>الهام‌گرفته از</h3></div><div class="grid g2 sm">
   <div class="stack" style="gap:6px"><b>سایت‌های مقایسه قیمت (PriceRunner، Idealo)</b><span class="muted">مقایسه قیمت میان فروشگاه‌های مختلف، تاریخچه قیمت، هشدار کاهش قیمت، و نمایش هزینه ارسال کنار قیمت.</span></div>
   <div class="stack" style="gap:6px"><b>پنل کسب‌وکار Trustpilot</b><span class="muted">داشبورد روند امتیاز و توزیع ستاره‌ها، تفکیک رضایت بر اساس برچسب نظرات، پیش‌بینی امتیاز، و داده دیده‌شدن پروفایل.</span></div>
   <div class="stack" style="gap:6px"><b>ابزارهای ردیابی قیمت (Keepa و مشابه)</b><span class="muted">نمودار قیمت و نمایش «پایین‌ترین قیمت اخیر» برای تصمیم زمان خرید.</span></div>
   <div class="stack" style="gap:6px"><b>ایده‌های اختصاصی ورانو</b><span class="muted">امتیاز شخصی‌سازی‌شده، سبد هوشمند چندفروشگاهی، حذف نظرات مشکوک از امتیاز، شبیه‌ساز فروش و برنامه ۳۰ روزه.</span></div></div></div>`;
}

;
/* =====================  LIVE MODE: API client, login, persistence, extra admin tabs  =====================
   META.offline  -> single-file demo, no server (everything in memory)
   META.demo     -> server + database, but the admin panel is open and writes are not saved
   (neither)     -> real site: manager login required, writes go to the database               */
const LIVE=()=>!META.offline;
const needLogin=()=>!META.offline&&!META.demo;
const persist=()=>!META.offline&&!META.demo;
const canSwitch=()=>META.offline||META.demo||(!!state.user&&state.user.role==='admin');

async function api(path,opt={}){
  let r;
  try{r=await fetch('/api'+path,{method:opt.method||'GET',headers:opt.body?{'content-type':'application/json'}:{},body:opt.body?JSON.stringify(opt.body):undefined,credentials:'same-origin'})}
  catch{throw Object.assign(new Error('ارتباط با سرور برقرار نشد'),{status:0})}
  let j=null;try{j=await r.json()}catch{}
  if(!r.ok)throw Object.assign(new Error((j&&j.error)||'خطا در ارتباط با سرور'),{status:r.status});
  return j;
}
const FORMS={};
const bannerHtml=(title,text)=>`<div class="banner" role="note">${ico('info')}<div><b>${title}</b><div class="sm">${text}</div></div></div>`;
function notice(){
  if(META.offline)return NOTICE_OFFLINE;
  if(META.demo)return bannerHtml('نسخه نمایشی','داده‌ها (فروشگاه‌ها، قیمت‌ها و نظرات) نمونه و ساختگی‌اند و از پایگاه داده خوانده می‌شوند. در حالت دمو تغییرات (پاسخ‌ها، تیک وظایف) ذخیره نمی‌شود.');
  return '';
}
const modeBadge=()=>`<div class="card tight xs muted" style="line-height:1.8">${ico(META.offline?'dboff':'check')} ${META.offline?'بدون پایگاه داده · داده‌ها ساختگی':META.demo?'پایگاه داده متصل · حالت دمو':'پایگاه داده متصل'}</div>`;
function adminTabs(){
  if(!needLogin())return ADMIN_TABS;
  const t=ADMIN_TABS.filter(x=>x[0]!=='about');
  t.splice(5,0,['offers','tag','قیمت‌ها و موجودی'],['profile','store','پروفایل فروشگاه'],['invites','verified','دعوت از خریداران'],['billing','tag','اشتراک و پرداخت']);
  if(state.user&&state.user.role==='admin')t.push(['moderation','shield','مدیریت نظرات'],['applications','store','ثبت‌نام فروشگاه‌ها'],['catalog','box','کالاها و عکس‌ها'],['payments','tag','پرداخت‌ها'],['users','shield','کاربران']);
  t.push(['account','gear','حساب کاربری']);
  return t;
}
const userChip=()=>state.user?`<span class="pill brand hide-sm">${esc(state.user.name||state.user.email)}</span><button class="btn sm ghost" data-act="logout">${ico('x')} خروج</button>`:'';

/* ---------- login ---------- */
function vLogin(){
  return `<div class="login card"><h2>ورود مدیران فروشگاه</h2><p class="muted sm" style="margin:6px 0 16px">برای دیدن پنل فروشگاه خود وارد شوید.</p>
  <form data-submit="login" class="stack"><label class="f">ایمیل<input type="email" id="lgEmail" required dir="ltr" autocomplete="username"></label>
  <label class="f">رمز عبور<input type="password" id="lgPass" required dir="ltr" autocomplete="current-password"></label>
  <div id="lgErr" class="pill bad" style="white-space:normal;border-radius:10px" hidden role="alert"></div><button class="btn pri" type="submit">ورود</button></form><p class="xs muted" style="margin-top:14px">فروشگاه شما هنوز در ورانو نیست؟ <a href="#register"><b>ثبت‌نام فروشگاه</b></a></p></div>`;
}
FORMS.login=async()=>{
  const err=$('#lgErr');err.hidden=true;
  try{
    const r=await api('/auth/login',{method:'POST',body:{email:$('#lgEmail').value,password:$('#lgPass').value}});
    state.user=r.user;state.adminShop=r.user.role==='manager'?r.user.shopId:(SHOPS[0]&&SHOPS[0].id);await loadShopState(state.adminShop);
    if(curRoute()==='admin')render(true);else location.hash='#admin-overview';
  }catch(e){err.textContent=e.message;err.hidden=false}
};
ACT.logout=async()=>{try{await api('/auth/logout',{method:'POST',body:{}})}catch{}state.user=null;state.tasks={};state.aiPlan={};state.mod=null;state.myOffers={};SHOPS.forEach(s=>{delete s.wk;delete s.heat});location.hash='#home';render()};

/* ---------- per-shop admin data ---------- */
const METRICS_CACHE={};
async function loadShopState(sid){
  if(!persist()||!sid)return;
  try{const [st,pl]=await Promise.all([api('/admin/plan/steps?shopId='+sid),api('/admin/plan/latest?shopId='+sid)]);Object.assign(state.tasks,st.steps);if(pl.items)state.aiPlan[sid]=pl.items}catch{}
}
function selectShop(id){state.adminShop=id;state.mod=null;if(persist())loadShopState(id).then(()=>render(true));else render(true)}
const pendingAdmin={};
function ensureAdminData(){
  if(needLogin()&&!state.user)return true;
  const sid=needLogin()&&state.user.role==='manager'?state.user.shopId:state.adminShop,s=SHOP[sid];
  if(!s){root.innerHTML=custShell('<div class="empty">فروشگاهی برای نمایش وجود ندارد: فروشگاه شما هنوز فعال نشده یا ثبت نشده است.</div>','login');return false}
  if(s.wk||META.offline||META.demo)return true;
  if(!pendingAdmin[sid]){
    pendingAdmin[sid]=api('/admin/metrics?shopId='+sid).then(m=>{METRICS_CACHE[sid]=m}).catch(e=>{toast(e.message);METRICS_CACHE[sid]={wk:Array(12).fill(0).map(()=>({imp:0,clk:0,ord:0})),heat:[...Array(7)].map(()=>Array(12).fill(.1))}})
      .finally(()=>{attachMetrics({[sid]:METRICS_CACHE[sid]});delete pendingAdmin[sid];render(true)});
  }
  root.innerHTML=custShell(`<div class="empty">در حال بارگذاری پنل…</div>`,'login');return false;
}
async function reloadData(){const raw=await api('/bootstrap');initData(raw);attachMetrics(METRICS_CACHE)}

/* ---------- basket persistence ---------- */
function saveBasket(){if(META.offline)return;try{localStorage.setItem('varano.basket',JSON.stringify(state.basket))}catch{}}
function loadBasket(){try{const b=JSON.parse(localStorage.getItem('varano.basket')||'[]');return b.filter(x=>x&&PROD[x.id]&&x.q>=1&&x.q<=9)}catch{return[]}}
const heroProduct=()=>PROD.p3||[...PRODUCTS].sort((a,b)=>b.offers.length-a.offers.length)[0];

/* ---------- review form (public) ---------- */
function reviewForm(p){
  const sel=(n,l)=>`<label class="f">${l}<select name="t-${n}"><option value="">بدون نظر</option><option value="1">خوب</option><option value="0">ضعیف</option></select></label>`;
  return `<section class="section"><div class="card"><div class="card-h"><h3>${ico('message')} تجربه خرید خود را ثبت کنید</h3></div>
  <form data-submit="review" data-p="${p.id}" class="stack"><div class="grid g3"><label class="f">نام شما<input type="text" name="name" required minlength="2" maxlength="40" autocomplete="nickname"></label>
    <label class="f">فروشگاه<select name="shop">${p.shops.map(s=>`<option value="${s}">${esc(SHOP[s].name)}</option>`).join('')}</select></label>
    <label class="f">امتیاز<select name="rating"><option value="5">۵ ستاره</option><option value="4">۴ ستاره</option><option value="3">۳ ستاره</option><option value="2">۲ ستاره</option><option value="1">۱ ستاره</option></select></label></div>
  <div class="grid g3">${TK.map(t=>sel(t,TOPICS[t].n)).join('')}</div>
  <label class="f">متن نظر<textarea name="text" rows="3" required minlength="10" maxlength="1200" placeholder="تجربه خود را بنویسید…"></textarea></label>
  <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;inset-inline-start:-9999px;width:1px;height:1px;opacity:0">
  <div class="row"><button class="btn pri" type="submit">ارسال نظر</button><span class="xs muted">${META.offline?'در نسخه نمایشی ذخیره نمی‌شود.':'نظر شما پس از بررسی منتشر می‌شود.'}</span></div></form></div></section>`;
}
FORMS.review=async f=>{
  if(!LIVE()){toast('در نسخه نمایشی ثبت نظر ذخیره نمی‌شود.');return}
  const d=new FormData(f),topics={};TK.forEach(t=>{const v=d.get('t-'+t);if(v==='1'||v==='0')topics[t]=+v});
  try{await api('/reviews',{method:'POST',body:{shopId:d.get('shop'),productId:f.dataset.p,rating:+d.get('rating'),text:d.get('text'),authorName:d.get('name'),topics,website:d.get('website')}});f.reset();toast('نظر شما ثبت شد و پس از بررسی منتشر می‌شود.')}
  catch(e){toast(e.message)}
};

/* ---------- AI plan ---------- */
function planNote(){
  if(META.offline||META.demo)return 'این بخش در نسخه نمایشی با قالب‌های از پیش‌نوشته و عددهای واقعیِ همین داده‌ی ساختگی ساخته می‌شود. محل اتصال API هوش مصنوعی روی سرور آماده است.';
  return state.aiPlan[state.adminShop]?'این برنامه با هوش مصنوعی از روی آمار فروشگاه شما ساخته شده است.':'برنامه فعلی از قاعده‌های داخلی ساخته شده است. با «تحلیل دوباره» از هوش مصنوعی کمک بگیرید (نیازمند تنظیم کلید API روی سرور).';
}
function planContext(s){
  const L=REV_SHOP[s.id],cur=windowStats(L,0,30),prev=windowStats(L,30,60),topics={};
  TK.forEach(t=>{topics[t]={satisfaction30:cur.topics[t].sat,satisfactionPrev30:prev.topics[t].sat,market:MKT_SAT[t],mentions30:cur.topics[t].m}});
  return {shop:{name:s.name,city:s.city,shippingCost:s.ship.cost,freeShippingOver:s.ship.free,baseDays:s.ship.days,returnDays:s.policy.ret,responseRate:s.resp,replyHours:s.replyH},
    rating:{avg30:cur.avg,avgPrev30:prev.avg,satisfaction30:cur.sat,nps30:cur.nps,reviews30:cur.n},topics,
    pricePosition:pricePos(s).map(r=>({product:r.p.short,yourTotal:r.o.total,cheapest:r.cheap.total,rank:r.rank,of:r.n})),
    unansweredNegatives:unansweredOf(s).length,
    negativeSamples:L.filter(r=>!r.flag&&r.rating<=2).slice(0,8).map(r=>r.text.slice(0,150))};
}
ACT.aigen=async()=>{
  if(!persist()){ACT.aigenLocal();return}
  if(state.ai.busy)return;const s=SHOP[state.adminShop];state.ai.busy=true;setRegion('#planBody',planHtml(s));
  try{const r=await api('/admin/plan/generate',{method:'POST',body:{shopId:s.id,context:planContext(s)}});state.aiPlan[s.id]=r.items;toast('برنامه با هوش مصنوعی به‌روز شد.')}
  catch(e){if(e.status===503){state.ai.busy=false;toast('اتصال هوش مصنوعی روی سرور تنظیم نشده؛ برنامه داخلی نمایش داده می‌شود.');ACT.aigenLocal();return}toast(e.message)}
  state.ai.busy=false;setRegion('#planBody',planHtml(s));
};

/* ---------- admin tab: prices & stock ---------- */
state.myOffers={};state.myAvail={};state.apps=null;state.newCred=null;state.catalog=null;
function offersTable0(s){
  const L=state.myOffers[s.id];
  if(!L)return '<div class="empty">در حال بارگذاری…</div>';
  if(!L.length)return '<div class="empty">هنوز کالایی برای این فروشگاه ثبت نشده است.</div>';
  return `<div class="card tbl-card"><div class="scroll-x"><table class="rtable"><thead><tr><th>کالا</th><th>قیمت (تومان)</th><th>روز ارسال</th><th>موجود</th><th>هزینه ارسال</th><th></th></tr></thead><tbody>${L.map(o=>`<tr>
    <td><div class="row" style="flex-wrap:nowrap;gap:10px"><div class="thumb" style="width:44px">${o.img?`<div class="tile has-img"><img src="${esc(o.img)}" alt="" loading="lazy"></div>`:''}</div><div><b>${esc(o.name)}</b>${o.mine?`<div><label class="btn sm ghost" style="height:28px;padding-inline:8px">${ico('plus')} عکس<input type="file" accept="image/png,image/jpeg,image/webp" data-in="myimg" data-k="${esc(o.product_id)}" hidden></label></div>`:''}</div></div></td><td><input type="number" id="op-${o.id}" value="${o.price}" min="1000" step="10000" style="min-width:130px" aria-label="قیمت"></td>
    <td><input type="number" id="od-${o.id}" value="${o.days}" min="0" max="30" style="width:80px" aria-label="روز"></td>
    <td><input type="checkbox" id="oi-${o.id}" ${o.in_stock?'checked':''} style="width:20px;height:20px" aria-label="موجود"></td>
    <td class="muted sm">${o.ship_cost?fa(o.ship_cost):'رایگان'}</td><td><button class="btn sm pri" data-act="osave" data-k="${o.id}">ذخیره</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
function aOffers(s){
  if(!state.myOffers[s.id]&&persist())api('/admin/offers?shopId='+s.id).then(r=>{state.myOffers[s.id]=r.offers;state.myAvail[s.id]=r.available||[];setRegion('#offersBody',offersTableHtml(s))}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>قیمت‌ها و موجودی</h2><div class="muted sm">با ذخیره، قیمت همان لحظه در ورانو به‌روز و در تاریخچه ثبت می‌شود. هزینه ارسال طبق سیاست فروشگاه محاسبه می‌شود.</div></div></div><div id="offersBody">${offersTableHtml(s)}</div>`;
}
ACT.osave=async b=>{
  const id=+b.dataset.k,s=SHOP[state.adminShop];
  try{const r=await api('/admin/offers/'+id,{method:'PUT',body:{price:+$('#op-'+id).value,days:+$('#od-'+id).value,stockLabel:'موجود',inStock:$('#oi-'+id).checked}});
    const row=state.myOffers[s.id].find(o=>o.id===id);Object.assign(row,{price:r.offer.price,ship_cost:r.offer.ship,days:r.offer.days,in_stock:r.offer.inStock?1:0});
    await reloadData();setRegion('#offersBody',offersTableHtml(s));toast('قیمت و موجودی ذخیره شد.')}
  catch(e){toast(e.message)}
};

/* ---------- admin tab: moderation (Varano admin) ---------- */
function modHtml(m){
  const btn=(a,id,l,c='')=>`<button class="btn sm ${c}" data-act="mod-${a}" data-k="${id}">${l}</button>`;
  return `<div class="grid g-main" style="align-items:start"><div class="card"><div class="card-h"><h3>${ico('message')} نظرات در انتظار تأیید (${fa(m.pending.length)})</h3></div><div class="stack">${m.pending.map(r=>`<div class="review"><div class="spread"><b>${esc(r.author_name)}</b>${stars(r.rating)}</div><div>${esc(r.body)}</div>
    <div class="meta"><span>${esc(r.shop)}</span><span>${esc(r.product)}</span><span>${(r.topics||[]).map(t=>TOPICS[t.t].s+(t.pos?' ✓':' ✕')).join('، ')}</span></div>
    <div class="row">${btn('approve',r.id,'تأیید','pri')}${btn('reject',r.id,'رد')}${btn('flag',r.id,'تأیید و علامت مشکوک')}</div></div>`).join('')||'<div class="empty">صف خالی است.</div>'}</div></div>
  <div class="card"><div class="card-h"><h3>${ico('flag')} اعتراض فروشگاه‌ها (${fa(m.disputes.length)})</h3></div><div class="stack">${m.disputes.map(d=>`<div class="review"><div class="xs muted">${esc(d.shop)} · ${esc(d.reason||'')}</div><div>${esc(d.body)}</div><div class="row">${btn('dacc',d.id,'پذیرش (مشکوک شود)','pri')}${btn('drej',d.id,'رد اعتراض')}</div></div>`).join('')||'<div class="empty">اعتراضی نیست.</div>'}</div></div></div>`;
}
function aModeration(){
  if(!state.user||state.user.role!=='admin')return '<div class="empty">فقط مدیر ورانو به این بخش دسترسی دارد.</div>';
  if(!state.mod)api('/admin/moderation').then(r=>{state.mod=r;setRegion('#modBody',modHtml(r))}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>مدیریت نظرات</h2><div class="muted sm">نظرهای ثبت‌شده توسط کاربران پیش از انتشار اینجا بررسی می‌شوند.</div></div></div><div id="modBody">${state.mod?modHtml(state.mod):'<div class="empty">در حال بارگذاری…</div>'}</div>`;
}
async function modDo(url,body){try{await api(url,{method:'POST',body});state.mod=null;await reloadData();render(true);toast('انجام شد.')}catch(e){toast(e.message)}}
ACT['mod-approve']=b=>modDo('/admin/moderation/reviews/'+b.dataset.k,{action:'approve'});
ACT['mod-reject']=b=>modDo('/admin/moderation/reviews/'+b.dataset.k,{action:'reject'});
ACT['mod-flag']=b=>modDo('/admin/moderation/reviews/'+b.dataset.k,{action:'flag'});
ACT['mod-dacc']=b=>modDo('/admin/moderation/disputes/'+b.dataset.k,{action:'accept'});
ACT['mod-drej']=b=>modDo('/admin/moderation/disputes/'+b.dataset.k,{action:'reject'});

/* ---------- admin tab: account ---------- */
function aAccount(){
  const u=state.user;if(!u)return '';
  return `<div class="page-head"><div><h2>حساب کاربری</h2></div></div><div class="grid g2" style="align-items:start"><div class="card"><div class="stack"><div class="spread"><span class="muted">ایمیل</span><b dir="ltr">${esc(u.email)}</b></div><div class="spread"><span class="muted">نقش</span><b>${u.role==='admin'?'مدیر ورانو':'مدیر فروشگاه'}</b></div><button class="btn" data-act="logout">${ico('x')} خروج از حساب</button></div></div>
  <div class="card"><h3 style="margin-bottom:12px">تغییر رمز عبور</h3><form data-submit="password" class="stack"><label class="f">رمز فعلی<input type="password" id="pwCur" required dir="ltr" autocomplete="current-password"></label>
  <label class="f">رمز جدید (حداقل ۱۰ نویسه)<input type="password" id="pwNew" required minlength="10" dir="ltr" autocomplete="new-password"></label><button class="btn pri" type="submit">ذخیره رمز جدید</button></form></div></div>`;
}
FORMS.password=async f=>{try{await api('/auth/password',{method:'POST',body:{current:$('#pwCur').value,next:$('#pwNew').value}});f.reset();toast('رمز عبور تغییر کرد.')}catch(e){toast(e.message)}};
function aAbout(){return META.offline||META.demo?aAboutDemo():aAccount()}

/* ---------- admin tab: prices — add a catalogue product to my shop ---------- */
function offersTableHtml(s){
  if(!state.myOffers[s.id])return offersTable0(s);
  const av=state.myAvail[s.id]||[];
  const add=(av.length?`<div class="card" style="margin-bottom:14px"><h3 style="margin-bottom:10px">افزودن از فهرست ورانو</h3><div class="grid g3" style="align-items:end">
    <label class="f">کالا<select id="oa-p">${av.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>
    <label class="f">قیمت (تومان)<input type="number" id="oa-price" min="1000" step="1000" required></label>
    <label class="f">روز ارسال<input type="number" id="oa-days" min="0" max="30" value="${s.ship.days}"></label></div>
    <div class="row" style="margin-top:12px"><button class="btn pri" data-act="oadd">افزودن</button><span class="xs muted">برای کالاهایی که فروشگاه‌های دیگر هم در ورانو ثبت کرده‌اند.</span></div></div>`:'')+newProductCard(s);
  return add+offersTable0(s);
}
ACT.oadd=async()=>{
  const s=SHOP[state.adminShop];
  try{await api('/admin/offers',{method:'POST',body:{shopId:s.id,productId:$('#oa-p').value,price:+$('#oa-price').value,days:+$('#oa-days').value}});
    state.myOffers[s.id]=null;await reloadData();render(true);toast('کالا به فروشگاه شما اضافه شد.')}
  catch(e){toast(e.message)}
};

/* ---------- public: shop registration ---------- */
function vRegister(){
  const num=(id,l,v,ph)=>`<label class="f">${l}<input type="number" name="${id}" min="0" value="${v}" placeholder="${ph||''}"></label>`;
  return `<section class="section"><div class="card regcard"><h2>ثبت‌نام فروشگاه در ورانو</h2>
  <p class="muted sm" style="margin:6px 0 16px">فرم را پر کنید. پس از بررسی توسط تیم ورانو، حساب مدیریت فروشگاه شما ساخته می‌شود و می‌توانید قیمت‌ها، نظرات و برنامه رشد را ببینید. ${META.offline?'در نسخه نمایشی این فرم ذخیره نمی‌شود.':''}</p>
  <form data-submit="register" class="stack">
  <div class="grid g2"><label class="f">نام فروشگاه<input name="shopName" required minlength="2" maxlength="60"></label>
    <label class="f">آدرس سایت (با https://)<input name="websiteUrl" type="url" required dir="ltr" placeholder="https://example.ir"></label>
    <label class="f">شهر<input name="city" required minlength="2" maxlength="40"></label>
    <label class="f">نام مسئول<input name="contactName" required minlength="2" maxlength="60"></label>
    <label class="f">ایمیل (نام کاربری ورود)<input name="email" type="email" required dir="ltr" autocomplete="email"></label>
    <label class="f">تلفن (اختیاری)<input name="phone" type="tel" dir="ltr" maxlength="20"></label></div>
  <div class="f" style="display:grid;gap:6px"><span class="sm muted" style="font-weight:600">دسته‌بندی کالاها</span><div class="checks">${CATS.map(c=>`<label><input type="checkbox" name="cat" value="${esc(c.id)}">${esc(c.name)}</label>`).join('')}</div></div>
  <label class="f">معرفی کوتاه فروشگاه<textarea name="description" rows="3" required minlength="10" maxlength="500"></textarea></label>
  <h3 style="margin-top:6px">سیاست ارسال و مرجوعی</h3>
  <div class="grid g3">${num('shipCost','هزینه ارسال (تومان)',0)}${num('freeShipOver','ارسال رایگان از (تومان، ۰ = ندارد)',0)}${num('baseDays','روز ارسال',2)}${num('returnDays','مهلت مرجوعی (روز)',7)}
    <label class="f">گارانتی (اختیاری)<input name="warranty" maxlength="60" placeholder="مثلاً گارانتی ۱۸ ماهه"></label></div>
  <input type="text" name="company" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;inset-inline-start:-9999px;width:1px;height:1px;opacity:0">
  <div class="row"><button class="btn pri" type="submit">ارسال درخواست</button><span class="xs muted">اطلاعات شما فقط برای بررسی درخواست استفاده می‌شود.</span></div></form></div></section>`;
}
FORMS.register=async f=>{
  if(!LIVE()){toast('در نسخه نمایشی ثبت‌نام ذخیره نمی‌شود.');return}
  const d=new FormData(f),n=k=>d.get(k)===''?undefined:+d.get(k);
  try{
    await api('/shops/apply',{method:'POST',body:{shopName:d.get('shopName'),websiteUrl:d.get('websiteUrl'),city:d.get('city'),contactName:d.get('contactName'),email:d.get('email'),phone:d.get('phone')||undefined,
      categories:d.getAll('cat'),description:d.get('description'),shipCost:n('shipCost'),freeShipOver:n('freeShipOver'),baseDays:n('baseDays'),returnDays:n('returnDays'),warranty:d.get('warranty')||undefined,company:d.get('company')}});
    f.closest('.card').innerHTML=`<div class="empty">${ico('check')}<h3 style="margin:10px 0">درخواست شما ثبت شد</h3><p class="muted">پس از بررسی، اطلاعات ورود به پنل برای شما ارسال می‌شود. معمولاً ظرف چند روز کاری.</p><a class="btn" href="#home">بازگشت به ورانو</a></div>`;
  }catch(e){toast(e.message)}
};

/* ---------- admin tab: shop applications ---------- */
const APP_ST={pending:['در انتظار','warn'],approved:['تأیید شده','good'],rejected:['رد شده','bad']};
function appsHtml(){
  const L=state.apps;if(!L)return '<div class="empty">در حال بارگذاری…</div>';
  const cred=state.newCred?`<div class="card" style="margin-bottom:14px;border-color:var(--good)"><h3>${ico('check')} فروشگاه «${esc(state.newCred.shop)}» ساخته شد</h3>
    <p class="sm muted" style="margin:6px 0 10px">این اطلاعات ورود را همین حالا برای فروشنده بفرستید. رمز فقط یک بار نمایش داده می‌شود و فروشنده باید از «حساب کاربری» آن را عوض کند.</p>
    <div class="stack"><div class="cred">${esc(state.newCred.email)}</div><div class="cred">${esc(state.newCred.password)}</div></div></div>`:'';
  return cred+(L.length?`<div class="stack">${L.map(a=>`<div class="card"><div class="spread"><b>${esc(a.shopName)}</b><span class="pill ${APP_ST[a.status][1]}">${APP_ST[a.status][0]}</span></div>
    <div class="sm" style="margin:8px 0">${esc(a.description)}</div>
    <div class="meta"><span>${esc(a.city)}</span><span>${esc(a.contactName)}</span><span dir="ltr">${esc(a.email)}</span>${a.phone?`<span dir="ltr">${esc(a.phone)}</span>`:''}<span>${a.categories.map(c=>esc((CATS.find(x=>x.id===c)||{name:c}).name)).join('، ')}</span></div>
    <div class="xs muted" style="margin:6px 0"><a href="${esc(a.websiteUrl)}" target="_blank" rel="noopener noreferrer nofollow" dir="ltr">${esc(a.websiteUrl)}</a> · ارسال ${fa(a.shipCost)} تومان، رایگان از ${a.freeShipOver?fa(a.freeShipOver):'—'} · ${fa(a.baseDays)} روز · مرجوعی ${fa(a.returnDays)} روز</div>
    ${a.status==='pending'?`<div class="row"><button class="btn sm pri" data-act="app-approve" data-k="${a.id}">تأیید و ساخت حساب</button><button class="btn sm" data-act="app-reject" data-k="${a.id}">رد</button></div>`:(a.note?`<div class="xs muted">${esc(a.note)}</div>`:'')}</div>`).join('')}</div>`:'<div class="empty">درخواستی ثبت نشده است.</div>');
}
function aApplications(){
  if(!state.user||state.user.role!=='admin')return '<div class="empty">فقط مدیر ورانو به این بخش دسترسی دارد.</div>';
  if(!state.apps)api('/admin/applications').then(r=>{state.apps=r.applications;setRegion('#appsBody',appsHtml())}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>ثبت‌نام فروشگاه‌ها</h2><div class="muted sm">درخواست‌های ثبت‌نام را بررسی کنید. با تأیید، فروشگاه و حساب مدیر آن ساخته می‌شود.</div></div></div><div id="appsBody">${appsHtml()}</div>`;
}
ACT['app-approve']=async b=>{
  const a=state.apps.find(x=>x.id===+b.dataset.k);
  try{const r=await api('/admin/applications/'+b.dataset.k,{method:'POST',body:{action:'approve'}});state.newCred={...r.credentials,shop:a.shopName};state.apps=null;await reloadData();render(true);toast('فروشگاه ساخته شد.')}
  catch(e){toast(e.message)}
};
ACT['app-reject']=async b=>{
  const note=prompt('دلیل رد (اختیاری):');if(note===null)return;
  try{await api('/admin/applications/'+b.dataset.k,{method:'POST',body:{action:'reject',note:note.trim()||undefined}});state.apps=null;render(true);toast('درخواست رد شد.')}
  catch(e){toast(e.message)}
};

/* ---------- admin tab: catalogue (products + photos) ---------- */
function catalogHtml(){
  const L=state.catalog;if(!L)return '<div class="empty">در حال بارگذاری…</div>';
  return `<div class="card"><h3 style="margin-bottom:10px">افزودن کالای جدید</h3><form data-submit="product" class="stack"><div class="grid g2">
    <label class="f">نام کامل<input name="name" required minlength="3" maxlength="120"></label><label class="f">نام کوتاه<input name="short" required minlength="2" maxlength="40"></label>
    <label class="f">برند<input name="brand" maxlength="40"></label><label class="f">دسته<select name="categoryId">${CATS.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
    <label class="f">قیمت پایه (تومان)<input type="number" name="basePrice" required min="1000" step="1000"></label>
    <label class="f">ویژگی‌ها (هر خط یک مورد، حداکثر ۵)<textarea name="specs" rows="3"></textarea></label></div><div class="row"><button class="btn pri" type="submit">افزودن کالا</button><span class="xs muted">کالا پس از ثبت اولین قیمت توسط یک فروشگاه در سایت دیده می‌شود.</span></div></form></div>
  <div class="stack" style="margin-top:14px">${L.map(p=>`<div class="card tight row" style="flex-wrap:nowrap;gap:12px"><div class="thumb">${p.img?`<div class="tile has-img"><img src="${esc(p.img)}" alt=""></div>`:`<div class="tile">${ico('box')}</div>`}</div>
    <div class="grow"><b class="sm">${esc(p.short)}</b><div class="xs muted">${esc(p.name)} · ${fa(p.offers)} فروشگاه${p.img&&p.img.startsWith('/img/')?' · تصویر نمونه':''}</div></div>
    <label class="btn sm">عکس<input type="file" accept="image/png,image/jpeg,image/webp" data-in="imgfile" data-k="${esc(p.id)}" hidden></label>
    ${p.img?`<button class="btn sm ghost" data-act="img-del" data-k="${esc(p.id)}" aria-label="حذف عکس">${ico('x')}</button>`:''}</div>`).join('')}</div>`;
}
function aCatalog(){
  if(!state.user||state.user.role!=='admin')return '<div class="empty">فقط مدیر ورانو به این بخش دسترسی دارد.</div>';
  if(!state.catalog)api('/admin/products').then(r=>{state.catalog=r.products;setRegion('#catBody',catalogHtml())}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>کالاها و عکس‌ها</h2><div class="muted sm">عکس JPG، PNG یا WebP تا ۱ مگابایت. عکس‌های نمونه، تصویرسازی هستند و جای عکس واقعی کالا را نمی‌گیرند.</div></div></div><div id="catBody">${catalogHtml()}</div>`;
}
INP.imgfile=async el=>{
  const f=el.files&&el.files[0];if(!f)return;
  if(!/^image\/(png|jpeg|webp)$/.test(f.type)){toast('فقط JPG، PNG یا WebP');return}
  if(f.size>1024*1024){toast('حجم عکس باید کمتر از ۱ مگابایت باشد.');return}
  const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(f)});
  try{await api('/admin/products/'+el.dataset.k+'/image',{method:'POST',body:{data}});state.catalog=null;await reloadData();render(true);toast('عکس ذخیره شد.')}
  catch(e){toast(e.message)}
};
ACT['img-del']=async b=>{try{await api('/admin/products/'+b.dataset.k+'/image',{method:'DELETE',body:{}});state.catalog=null;await reloadData();render(true);toast('عکس حذف شد.')}catch(e){toast(e.message)}};
FORMS.product=async f=>{
  const d=new FormData(f);
  try{await api('/admin/products',{method:'POST',body:{name:d.get('name'),short:d.get('short'),brand:d.get('brand')||undefined,categoryId:d.get('categoryId'),basePrice:+d.get('basePrice'),specs:String(d.get('specs')||'').split('\n').map(x=>x.trim()).filter(Boolean)}});
    state.catalog=null;render(true);toast('کالا اضافه شد.')}
  catch(e){toast(e.message)}
};

/* ---------- review invitations ---------- */
const reviewLink=t=>CLEAN()?location.origin+'/review/'+t:location.origin+location.pathname.replace(/[^/]*$/,'')+'#review-'+t;
function invitesHtml(){
  const sid=state.adminShop,L=state.invites;
  const prods=PRODUCTS.filter(p=>p.shops.includes(sid));
  const fresh=state.newInvites?`<div class="card cred" role="status"><b>لینک‌های ساخته‌شده (فقط همین یک‌بار نمایش داده می‌شود)</b><div class="xs muted" style="margin:4px 0 8px">هر لینک یک‌بار مصرف است. آن را برای خریدار بفرستید.</div>${state.newInvites.map(i=>`<div class="row" style="gap:8px;margin:4px 0"><input readonly dir="ltr" value="${esc(reviewLink(i.token))}" style="flex:1" onfocus="this.select()" aria-label="لینک دعوت"></div>`).join('')}</div>`:'';
  const st={open:['باز','brand'],used:['استفاده‌شده','good'],expired:['منقضی','']};
  return `${fresh}<div class="card"><h3 style="margin-bottom:6px">ساخت لینک دعوت</h3><p class="xs muted" style="margin-bottom:10px">نظری که با این لینک ثبت شود «خرید تأییدشده» علامت می‌خورد و بلافاصله منتشر می‌شود. این برچسب، گواهی خود فروشگاه است، نه مدرک خرید؛ به همین دلیل مسئولیت درستی آن با فروشگاه است.</p>
  <form data-submit="invite" class="grid g3"><label class="f">کالا<select name="productId" required>${prods.map(p=>`<option value="${esc(p.id)}">${esc(p.short)}</option>`).join('')}</select></label>
  <label class="f">تعداد لینک (۱ تا ۲۰)<input type="number" name="count" min="1" max="20" value="1" required></label>
  <label class="f">مهلت (روز)<input type="number" name="days" min="1" max="90" value="30" required></label>
  <div><button class="btn pri" type="submit">ساخت لینک‌ها</button></div></form></div>
  <div class="card" style="margin-top:14px"><h3 style="margin-bottom:8px">دعوت‌های اخیر</h3>${!L?'<div class="empty">در حال بارگذاری…</div>':!L.length?'<div class="empty">هنوز دعوتی نساخته‌اید.</div>':`<div class="tscroll"><table class="tbl"><thead><tr><th>کالا</th><th>وضعیت</th><th>ساخته‌شده</th></tr></thead><tbody>${L.map(i=>`<tr><td>${esc(i.product)}</td><td><span class="pill ${st[i.status][1]}">${st[i.status][0]}</span></td><td class="xs muted">${esc(new Date(i.createdAt).toLocaleDateString('fa-IR'))}</td></tr>`).join('')}</tbody></table></div>`}</div>`;
}
function aInvites(){
  if(!LIVE())return '<div class="empty">دعوت از خریداران فقط در نسخهٔ واقعی (با ورود) کار می‌کند.</div>';
  const sid=state.adminShop;
  if(state.invitesShop!==sid||!state.invites){state.invitesShop=sid;state.invites=null;api('/admin/invites?shopId='+encodeURIComponent(sid)).then(r=>{state.invites=r.invites;setRegion('#invBody',invitesHtml())}).catch(e=>toast(e.message))}
  return `<div class="page-head"><div><h2>دعوت از خریداران</h2><div class="muted sm">برای هر خرید، یک لینک یک‌بار مصرف بسازید تا خریدار نظر تأییدشده ثبت کند.</div></div></div><div id="invBody">${invitesHtml()}</div>`;
}
FORMS.invite=async f=>{
  const d=new FormData(f);
  try{const r=await api('/admin/invites',{method:'POST',body:{shopId:state.adminShop,productId:d.get('productId'),count:+d.get('count'),days:+d.get('days')}});state.newInvites=r.invites;state.invites=null;render(true);toast('لینک‌ها ساخته شد.')}
  catch(e){toast(e.message)}
};
state.invites=null;state.newInvites=null;state.invitesShop='';

/* ---------- public invite page ---------- */
function vInvite(tok){
  if(!LIVE())return `<div class="empty">ثبت نظر با دعوت‌نامه فقط در نسخهٔ واقعی کار می‌کند.</div>`;
  if(state.inv&&state.inv.tok===tok)return invitePageHtml();
  api('/invites/'+encodeURIComponent(tok)).then(r=>{state.inv={tok,...r};render(true)}).catch(e=>{state.inv={tok,err:e.message};render(true)});
  return '<div class="empty">در حال بررسی دعوت‌نامه…</div>';
}
function invitePageHtml(){
  const v=state.inv;
  if(v.err)return `<div class="card login"><h2>دعوت‌نامه معتبر نیست</h2><p class="muted sm" style="margin-top:8px">${esc(v.err)}</p><a class="btn" href="#home" style="margin-top:12px">بازگشت به ورانو</a></div>`;
  if(v.done)return `<div class="card login"><h2>سپاس از شما</h2><p class="muted sm" style="margin:8px 0 12px">نظر شما با برچسب «خرید تأییدشده» منتشر شد.</p><a class="btn pri" href="#product-${esc(v.productId)}">دیدن صفحهٔ کالا</a></div>`;
  const sel=(n,l)=>`<label class="f">${l}<select name="t-${n}"><option value="">بدون نظر</option><option value="1">خوب</option><option value="0">ضعیف</option></select></label>`;
  return `<div class="card login" style="max-width:640px"><h2>تجربهٔ خرید شما</h2><p class="muted sm" style="margin:6px 0 14px">${esc(v.product)} · از ${esc(v.shop)}</p>
  <form data-submit="invreview" class="stack"><label class="f">نام شما<input name="name" required minlength="2" maxlength="40" autocomplete="nickname"></label>
  <label class="f">امتیاز<select name="rating"><option value="5">۵ ستاره</option><option value="4">۴ ستاره</option><option value="3">۳ ستاره</option><option value="2">۲ ستاره</option><option value="1">۱ ستاره</option></select></label>
  <div class="grid g3">${TK.map(t=>sel(t,TOPICS[t].n)).join('')}</div>
  <label class="f">متن نظر<textarea name="text" rows="4" required minlength="10" maxlength="1200"></textarea></label>
  <div class="row"><button class="btn pri" type="submit">ثبت نظر</button></div></form></div>`;
}
FORMS.invreview=async f=>{
  const v=state.inv,d=new FormData(f),topics={};TK.forEach(t=>{const x=d.get('t-'+t);if(x==='1'||x==='0')topics[t]=+x});
  try{await api('/reviews',{method:'POST',body:{shopId:v.shopId,productId:v.productId,rating:+d.get('rating'),text:d.get('text'),authorName:d.get('name'),topics,invite:v.tok}});state.inv={...v,done:true};await reloadData();render(true)}
  catch(e){toast(e.message)}
};

/* ---------- a shop adds its OWN product (+photo) ---------- */
function newProductCard(s){
  return `<details class="card" style="margin-bottom:14px" ${state.openNewProd?'open':''}><summary style="cursor:pointer;font-weight:800;font-size:16px">${ico('plus')} ثبت کالای جدید فروشگاه من</summary>
  <p class="xs muted" style="margin:8px 0 12px">کالایی که در فهرست ورانو نیست را خودتان بسازید. کالا همان لحظه با قیمت شما منتشر می‌شود و فروشگاه‌های دیگر هم می‌توانند برایش قیمت بدهند. کالای تکراری (هم‌نام و هم‌برند) پذیرفته نمی‌شود.</p>
  <form data-submit="myproduct" class="stack"><div class="grid g2">
    <label class="f">نام کامل کالا<input name="name" required minlength="3" maxlength="120"></label><label class="f">نام کوتاه<input name="short" required minlength="2" maxlength="40"></label>
    <label class="f">برند<input name="brand" maxlength="40"></label><label class="f">دسته<select name="categoryId">${CATS.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
    <label class="f">قیمت (تومان)<input type="number" name="price" required min="1000" step="1000"></label><label class="f">روز ارسال<input type="number" name="days" min="0" max="30" value="${s.ship.days}"></label></div>
  <label class="f">ویژگی‌ها (هر خط یک مورد، حداکثر ۵)<textarea name="specs" rows="3"></textarea></label>
  <label class="f">عکس کالا (JPG، PNG یا WebP تا ۱ مگابایت)<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>
  <div class="row"><button class="btn pri" type="submit">ثبت کالا و قیمت</button></div></form></details>`;
}
const readB64=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(f)});
function okImg(f){if(!f)return true;if(!/^image\/(png|jpeg|webp)$/.test(f.type)){toast('فقط JPG، PNG یا WebP');return false}if(f.size>1024*1024){toast('حجم عکس باید کمتر از ۱ مگابایت باشد.');return false}return true}
FORMS.myproduct=async f=>{
  const d=new FormData(f),s=SHOP[state.adminShop],file=d.get('photo');
  if(file&&file.size&&!okImg(file))return;
  try{
    const r=await api('/admin/shop-products',{method:'POST',body:{shopId:s.id,name:d.get('name'),short:d.get('short'),brand:d.get('brand')||undefined,categoryId:d.get('categoryId'),price:+d.get('price'),days:+d.get('days'),specs:String(d.get('specs')||'').split('\n').map(x=>x.trim()).filter(Boolean)}});
    if(file&&file.size){try{await api('/admin/products/'+r.id+'/image',{method:'POST',body:{data:await readB64(file)}})}catch(e){toast('کالا ثبت شد ولی عکس ذخیره نشد: '+e.message)}}
    state.myOffers[s.id]=null;await reloadData();render(true);toast('کالا ثبت و منتشر شد.')}
  catch(e){toast(e.message)}
};
INP.myimg=async el=>{
  const f=el.files&&el.files[0];if(!f||!okImg(f))return;
  try{await api('/admin/products/'+el.dataset.k+'/image',{method:'POST',body:{data:await readB64(f)}});state.myOffers[state.adminShop]=null;await reloadData();render(true);toast('عکس ذخیره شد.')}
  catch(e){toast(e.message)}
};

/* ---------- shop profile (self-service) ---------- */
state.shopProf={};
function aProfile(s){
  if(!LIVE())return '<div class="empty">ویرایش پروفایل فقط در نسخهٔ واقعی (با ورود) کار می‌کند.</div>';
  if(!state.shopProf[s.id])api('/admin/shop?shopId='+encodeURIComponent(s.id)).then(r=>{state.shopProf[s.id]=r.shop;setRegion('#profBody',profileHtml(s))}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>پروفایل فروشگاه</h2><div class="muted sm">اطلاعاتی که خریداران در صفحهٔ فروشگاه شما می‌بینند. با تغییر سیاست ارسال، هزینهٔ ارسال همهٔ کالاهای شما دوباره محاسبه می‌شود.</div></div></div><div id="profBody">${profileHtml(s)}</div>`;
}
function profileHtml(s){
  const p=state.shopProf[s.id];if(!p)return '<div class="empty">در حال بارگذاری…</div>';
  return `<div class="card"><form data-submit="shopprofile" class="stack"><div class="grid g2">
    <label class="f">نام فروشگاه<input value="${esc(p.name)}" disabled></label><label class="f">شهر<input name="city" required minlength="2" maxlength="40" value="${esc(p.city)}"></label>
    <label class="f">شعار کوتاه<input name="tagline" required minlength="5" maxlength="80" value="${esc(p.tagline)}"></label><label class="f">آدرس وب‌سایت<input name="websiteUrl" type="url" required dir="ltr" value="${esc(p.websiteUrl)}"></label>
    <label class="f">هزینه ارسال (تومان)<input name="shipCost" type="number" min="0" max="5000000" step="1000" value="${p.shipCost}"></label><label class="f">ارسال رایگان از (تومان، ۰ = ندارد)<input name="freeShipOver" type="number" min="0" step="1000" value="${p.freeShipOver}"></label>
    <label class="f">روز ارسال معمول<input name="baseDays" type="number" min="0" max="30" value="${p.baseDays}"></label><label class="f">مهلت مرجوعی (روز)<input name="returnDays" type="number" min="0" max="90" value="${p.returnDays}"></label>
    <label class="f">گارانتی<input name="warranty" maxlength="60" value="${esc(p.warranty)}"></label></div>
  <div class="row"><button class="btn pri" type="submit">ذخیره پروفایل</button></div></form></div>`;
}
FORMS.shopprofile=async f=>{
  const d=new FormData(f),s=SHOP[state.adminShop],n=k=>+d.get(k);
  try{const r=await api('/admin/shop',{method:'PUT',body:{shopId:s.id,city:d.get('city'),tagline:d.get('tagline'),websiteUrl:d.get('websiteUrl'),shipCost:n('shipCost'),freeShipOver:n('freeShipOver'),baseDays:n('baseDays'),returnDays:n('returnDays'),warranty:d.get('warranty')||undefined}});
    state.shopProf[s.id]=r.shop;state.myOffers[s.id]=null;await reloadData();render(true);toast('پروفایل فروشگاه ذخیره شد.')}
  catch(e){toast(e.message)}
};

/* ---------- billing: plans + sandbox payment ---------- */
state.bill={};
const PAYST={paid:['موفق','good'],failed:['ناموفق','bad'],pending:['در انتظار',''],canceled:['لغوشده','']};
function aBilling(s){
  if(!LIVE())return '<div class="empty">اشتراک و پرداخت فقط در نسخهٔ واقعی (با ورود) کار می‌کند.</div>';
  if(!state.bill[s.id])api('/admin/billing?shopId='+encodeURIComponent(s.id)).then(r=>{state.bill[s.id]=r;setRegion('#billBody',billingHtml(s))}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>اشتراک و پرداخت</h2><div class="muted sm">پلن حرفه‌ای نشان «فروشگاه حرفه‌ای»، تحلیل با هوش مصنوعی و لینک دعوت نامحدود می‌دهد.</div></div></div><div id="billBody">${billingHtml(s)}</div>`;
}
function billingHtml(s){
  const b=state.bill[s.id];if(!b)return '<div class="empty">در حال بارگذاری…</div>';
  const sub=b.subscription,left=sub.active?Math.max(0,Math.ceil((Date.parse(sub.expiresAt)-Date.now())/864e5)):0;
  const sbx=b.sandbox?`<div class="card" style="border-color:var(--accent);background:var(--accent-soft);margin-bottom:14px" role="note"><b>درگاه آزمایشی (Sandbox)</b><div class="sm" style="margin-top:4px">پرداخت‌ها شبیه‌سازی می‌شوند و هیچ پولی کسر نمی‌شود. در صفحهٔ درگاه کارت <span dir="ltr">6037 9917 0000 0001</span> را برای پرداخت موفق بزنید.</div></div>`:'';
  const cur=`<div class="card" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;gap:10px"><div><div class="muted xs">پلن فعلی</div><h3 style="margin:2px 0">${esc(sub.name)} ${sub.active?'<span class="pill acc">فعال</span>':''}</h3>${sub.active?`<div class="sm muted">تا ${esc(new Date(sub.expiresAt).toLocaleDateString('fa-IR'))} (${fa(left)} روز مانده)</div>`:sub.expired?'<div class="sm" style="color:var(--bad)">اشتراک شما منقضی شده است.</div>':'<div class="sm muted">امکانات پایه</div>'}</div>
  <div class="sm muted">لینک دعوت این ماه: ${fa(b.invites.used)}${b.invites.cap?` از ${fa(b.invites.cap)}`:' (نامحدود)'}</div></div></div>`;
  const plans=`<div class="grid g3" style="margin-bottom:14px">${b.plans.map(p=>`<div class="card tight" style="display:flex;flex-direction:column;gap:8px;${p.id==='pro-year'?'border-color:var(--brand)':''}"><h3>${esc(p.name)}</h3><div style="font-size:22px;font-weight:900">${p.price?fa(p.price)+' <small style="font-size:12px;font-weight:700">تومان</small>':'رایگان'}</div>
    <ul class="sm muted" style="padding-inline-start:18px;margin:0;display:grid;gap:4px">${p.features.map(f=>`<li>${esc(f)}</li>`).join('')}</ul>
    <div style="margin-top:auto">${p.price?`<button class="btn pri" data-act="checkout" data-k="${esc(p.id)}" style="width:100%">${sub.active&&sub.planId!=='free'?'تمدید':'خرید'} و پرداخت</button>`:`<span class="pill">${sub.active?'':'پلن فعلی'}</span>`}</div></div>`).join('')}</div>`;
  const hist=b.payments.length?`<div class="card tbl-card"><div class="scroll-x"><table class="rtable"><thead><tr><th>تاریخ</th><th>پلن</th><th>مبلغ</th><th>وضعیت</th><th>کد پیگیری</th><th></th></tr></thead><tbody>${b.payments.map(p=>`<tr><td class="xs muted">${esc(new Date(p.createdAt).toLocaleString('fa-IR'))}</td><td>${esc(p.plan)}</td><td>${fa(p.amount)}</td><td><span class="pill ${PAYST[p.status][1]}">${PAYST[p.status][0]}</span>${p.status==='failed'&&p.message?`<div class="xs muted">${esc(p.message)}</div>`:''}</td><td dir="ltr" class="xs">${esc(p.refId||'—')}</td><td>${p.status==='paid'?`<a class="btn sm ghost" href="/api/admin/billing/invoice/${p.id}" target="_blank" rel="noopener">فاکتور</a>`:''}</td></tr>`).join('')}</tbody></table></div></div>`:'<div class="empty">هنوز پرداختی ثبت نشده است.</div>';
  return sbx+cur+plans+'<h3 style="margin:6px 0 10px">تاریخچهٔ پرداخت‌ها</h3>'+hist;
}
ACT.checkout=async b=>{
  b.disabled=true;
  try{const r=await api('/admin/billing/checkout',{method:'POST',body:{shopId:state.adminShop,planId:b.dataset.k}});location.href=r.payUrl}
  catch(e){b.disabled=false;toast(e.message)}
};
function payReturn(){
  const q=new URLSearchParams(location.search),f=q.get('pay');if(!f)return;
  history.replaceState(null,'',location.pathname+location.hash);
  state.bill={};setTimeout(()=>toast(f==='ok'?'پرداخت با موفقیت انجام شد و اشتراک فعال شد.':'پرداخت انجام نشد یا لغو شد.'),400);
}

/* ---------- Varano admin: payment ledger ---------- */
function aPayments(){
  if(!LIVE())return '<div class="empty">فقط در نسخهٔ واقعی.</div>';
  if(!state.payLedger)api('/admin/payments').then(r=>{state.payLedger=r;setRegion('#payBody',paymentsHtml())}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>پرداخت‌ها</h2><div class="muted sm">همهٔ پرداخت‌های اشتراک فروشگاه‌ها</div></div></div><div id="payBody">${paymentsHtml()}</div>`;
}
function paymentsHtml(){
  const r=state.payLedger;if(!r)return '<div class="empty">در حال بارگذاری…</div>';
  return `${r.sandbox?'<div class="card" style="border-color:var(--accent);background:var(--accent-soft);margin-bottom:14px"><b>درگاه آزمایشی</b> — مبالغ زیر شبیه‌سازی‌اند و پول واقعی نیستند.</div>':''}<div class="grid g3" style="margin-bottom:14px"><div class="card tight"><div class="muted xs">جمع پرداخت موفق</div><b style="font-size:22px">${fa(r.paidTotal)} تومان</b></div><div class="card tight"><div class="muted xs">تعداد پرداخت موفق</div><b style="font-size:22px">${fa(r.paidCount)}</b></div><div class="card tight"><div class="muted xs">اشتراک فعال</div><b style="font-size:22px">${fa(r.activeSubs)}</b></div></div>
  ${r.payments.length?`<div class="card tbl-card"><div class="scroll-x"><table class="rtable"><thead><tr><th>تاریخ</th><th>فروشگاه</th><th>پلن</th><th>مبلغ</th><th>وضعیت</th><th>کد پیگیری</th></tr></thead><tbody>${r.payments.map(p=>`<tr><td class="xs muted">${esc(new Date(p.createdAt).toLocaleString('fa-IR'))}</td><td>${esc(p.shop)}</td><td>${esc(p.plan)}</td><td>${fa(p.amount)}</td><td><span class="pill ${PAYST[p.status][1]}">${PAYST[p.status][0]}</span></td><td dir="ltr" class="xs">${esc(p.refId||'—')}</td></tr>`).join('')}</tbody></table></div></div>`:'<div class="empty">هنوز پرداختی نیست.</div>'}`;
}

/* ---------- Varano admin: users, password reset ---------- */
function aUsers(){
  if(!LIVE())return '<div class="empty">فقط در نسخهٔ واقعی.</div>';
  if(!state.users)api('/admin/users').then(r=>{state.users=r.users;setRegion('#usrBody',usersHtml())}).catch(e=>toast(e.message));
  return `<div class="page-head"><div><h2>کاربران</h2><div class="muted sm">بازنشانی رمز و غیرفعال‌سازی حساب‌ها</div></div></div><div id="usrBody">${usersHtml()}</div>`;
}
function usersHtml(){
  const L=state.users;if(!L)return '<div class="empty">در حال بارگذاری…</div>';
  const c=state.resetCred;
  return `${c?`<div class="card" style="border-color:var(--accent);margin-bottom:14px"><b>رمز جدید ${esc(c.email)}</b><div dir="ltr" style="font-family:monospace;font-size:18px;margin:8px 0">${esc(c.password)}</div><div class="muted sm">فقط همین یک بار نمایش داده می‌شود. آن را امن به کاربر بدهید.</div></div>`:''}
  <div class="card tbl-card"><div class="scroll-x"><table class="rtable"><thead><tr><th>ایمیل</th><th>نقش</th><th>فروشگاه</th><th>وضعیت</th><th></th></tr></thead><tbody>${L.map(u=>`<tr><td dir="ltr">${esc(u.email)}</td><td>${u.role==='admin'?'مدیر ورانو':'مدیر فروشگاه'}</td><td>${esc(u.shop||'—')}</td><td>${u.active?'فعال':'غیرفعال'}</td><td><button class="btn sm" data-act="usr-reset" data-k="${u.id}">بازنشانی رمز</button> <button class="btn sm" data-act="usr-toggle" data-k="${u.id}" data-on="${u.active?0:1}">${u.active?'غیرفعال':'فعال‌سازی'}</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
ACT['usr-reset']=async b=>{if(!confirm('رمز جدید ساخته شود؟ نشست‌های فعلی این کاربر بسته می‌شود.'))return;try{const r=await api(`/admin/users/${b.dataset.k}/reset-password`,{method:'POST',body:{}});state.resetCred=r.credentials;setRegion('#usrBody',usersHtml())}catch(e){toast(e.message)}};
ACT['usr-toggle']=async b=>{try{await api(`/admin/users/${b.dataset.k}/active`,{method:'POST',body:{active:b.dataset.on==='1'}});state.users=null;render(true)}catch(e){toast(e.message)}};

;
/* صفحه‌های اطلاعاتی و حقوقی */
function vInfoPage(kind){
  const P={
    about:['درباره ورانو',`<p>ورانو فروشگاه‌های آنلاین را بر پایه سه چیز مقایسه می‌کند: <b>قیمت</b>، <b>کیفیت</b> و <b>خدمات</b>. امتیازها از نظرهای واقعی خریداران، سابقه قیمت ۹۰ روزه و سرعت ارسال ساخته می‌شود؛ نه از تبلیغ.</p><p>نظرهای تازه‌تر و نظرهای خریدار تأییدشده وزن بیشتری دارند و موج ناگهانی نظرها کم‌اثر می‌شود. اگر نظر کافی وجود نداشته باشد، به‌جای عدد گمراه‌کننده برچسب «نظر کافی نیست» می‌بینید.</p><p>ورانو خودش کالا نمی‌فروشد و پرداخت خرید شما را انجام نمی‌دهد؛ شما را به فروشگاه می‌فرستد.</p>`],
    terms:['قوانین و شرایط استفاده',`<p>با استفاده از ورانو این شرایط را می‌پذیرید.</p><ul><li>ورانو فقط اطلاعات مقایسه‌ای ارائه می‌کند و مسئول کیفیت کالا یا رفتار فروشگاه‌ها نیست.</li><li>نظر ثبت‌شده باید بر پایه تجربه واقعی باشد. نظر جعلی، توهین‌آمیز یا تبلیغاتی حذف می‌شود.</li><li>فروشگاه‌ها پس از بررسی و تأیید مدیر سایت منتشر می‌شوند و مسئول درستی اطلاعات و قیمت‌های خود هستند.</li><li>اشتراک «حرفه‌ای» ویژگی‌های پنل فروشگاه را باز می‌کند و رتبه یا امتیاز را تغییر نمی‌دهد.</li><li>ورانو می‌تواند حساب‌هایی را که قوانین را نقض کنند محدود کند.</li></ul><p>این متن نمونه است و پیش از راه‌اندازی عمومی باید توسط مشاور حقوقی بازبینی شود.</p>`],
    privacy:['حریم خصوصی',`<p>ورانو کمترین داده لازم را نگه می‌دارد.</p><ul><li><b>خریداران:</b> برای دیدن و مقایسه نیاز به حساب نیست. آدرس IP فقط به‌صورت هش نمک‌دار برای جلوگیری از سوءاستفاده نگه داشته می‌شود.</li><li><b>فروشگاه‌ها:</b> ایمیل، نام فروشگاه و اطلاعاتی که خودشان وارد می‌کنند. رمز عبور فقط به‌صورت هش ذخیره می‌شود.</li><li>از کوکی فقط برای نشست ورود استفاده می‌شود؛ کوکی تبلیغاتی یا ردیاب شخص ثالث نداریم.</li><li>اطلاعات کارت بانکی هرگز در ورانو وارد یا ذخیره نمی‌شود؛ پرداخت در درگاه بانکی انجام می‌شود.</li></ul><p>برای حذف حساب یا داده‌هایتان از صفحه «تماس» با ما در ارتباط باشید. این متن نمونه است و پیش از راه‌اندازی عمومی باید بازبینی حقوقی شود.</p>`],
    contact:['تماس با ما',`<p>پرسش، گزارش نظر نادرست یا درخواست حذف داده دارید؟</p><p>ایمیل: <b dir="ltr">${(window.META&&META.contactEmail)||'support@example.com'}</b></p><p>برای ثبت فروشگاه از <a href="#register">فرم ثبت‌نام</a> استفاده کنید.</p>`]
  }[kind]||['',''];
  return `<section class="wrap" style="max-width:760px;padding:32px 0"><h1>${P[0]}</h1><div class="card" style="padding:20px;line-height:2">${P[1]}</div></section>`;
}

;
/* =====================  APP SHELL + ROUTER  ===================== */
const root=document.getElementById('app');
let READY=false;
document.documentElement.dir='rtl';document.documentElement.lang='fa';
/* Routing: clean URLs (/product/p3) when a server is behind the page; #hash routes in the single-file demo and for the admin panel. */
const CLEAN_R=new Set(['home','search','shops','compare','basket','login','register','product','shop','review','terms','privacy','about','contact']);
const CLEAN=()=>!META.offline&&location.protocol!=='file:';
function parseHash(){
  const h=location.hash;
  if(!CLEAN()||/^#admin/.test(h)||(h.length>1&&location.pathname==='/')){const x=(h||'#home').slice(1),i=x.indexOf('-');return i<0?[x,'']:[x.slice(0,i),x.slice(i+1)]}
  const seg=location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return seg.length?[seg[0],seg.slice(1).join('/')]:['home',''];
}
function toPath(h){
  const x=h.replace(/^#/,''),i=x.indexOf('-'),r=i<0?x:x.slice(0,i),a=i<0?'':x.slice(i+1);
  if(!CLEAN_R.has(r))return null;
  return r==='home'?'/':'/'+r+(a?'/'+encodeURIComponent(a):'');
}
function goTo(h,replace){const p=toPath(h);if(!CLEAN()||p==null){location.hash=h;return}history[replace?'replaceState':'pushState'](null,'',p);render()}
function curRoute(){return parseHash()[0]}
const demoStrip=()=>META.offline||META.demo?`<div class="demo-strip"><b>نسخه نمایشی ورانو</b> · همه فروشگاه‌ها، قیمت‌ها و نظرات ساختگی‌اند${META.offline?' و به هیچ پایگاه داده‌ای وصل نیستیم.':'.'}</div>`:'';
const modeSeg=m=>`<div class="seg"><a href="#home" class="${m==='shop'?'on':''}">${ico('cart')} خرید</a><a href="#admin-overview" class="${m==='admin'?'on':''}">${ico('dash')} پنل مدیر</a></div>`;
const footer=()=>`<footer class="footer"><div class="wrap">${META.offline||META.demo?'ورانو · نمونه اولیه برای ارائه. داده‌ها ساختگی هستند.':'ورانو · مقایسه هوشمند فروشگاه‌های آنلاین'} · <a href="#register">ثبت‌نام فروشگاه</a> · <a href="#about">درباره</a> · <a href="#terms">قوانین</a> · <a href="#privacy">حریم خصوصی</a> · <a href="#contact">تماس</a></div></footer>`;
const loadingHtml=()=>`<div class="wrap" style="padding-top:22px" role="status" aria-label="در حال بارگذاری ورانو"><div class="sk" style="height:56px;border-radius:999px;margin-bottom:34px"></div><div class="sk" style="height:210px;border-radius:28px;margin-bottom:30px"></div><div class="hgrid">${'<div class="sk" style="height:300px;border-radius:22px"></div>'.repeat(8)}</div></div>`;
function custShell(inner,r){
  const n=sum(state.basket.map(b=>b.q)),nav=[['home','خانه','home'],['shops','فروشگاه‌ها','store'],['compare','مقایسه','scale'],['basket','سبد هوشمند','cart']];
  const active={search:'home',product:'home',shop:'shops'}[r]||r;
  return `${demoStrip()}<div class="promo"><span>مقایسهٔ شفاف <b>قیمت + هزینه ارسال</b></span><span>نظرات <b>تأییدشده</b> خریداران</span><span>امتیاز ورانو با <b>الگوریتم شفاف</b></span></div><header class="top"><div class="top-in">
    <a class="logo" href="#home"><span class="mark">${ico('scale')}</span><span>ورانو</span></a>
    <form class="hsearch" data-submit="search">${ico('search')}<input type="search" data-in="hq" placeholder="جستجوی کالا، برند یا فروشگاه…" value="${esc(state.q)}" aria-label="جستجو"></form>
    <nav class="nav">${nav.map(x=>`<a href="#${x[0]}" class="${active===x[0]?'on':''}">${ico(x[2])}<span>${x[1]}</span>${x[0]==='basket'?`<span class="cnt cartCnt" ${n?'':'hidden'}>${fa(n)}</span>`:''}</a>`).join('')}</nav>
    ${modeSeg('shop')}<button class="iconbtn" data-act="theme" aria-label="تغییر تم">${ico('moon')}</button></div></header>
  <main class="wrap">${inner}</main>${footer()}
  <nav class="tabbar" aria-label="ناوبری اصلی">${nav.map(x=>`<a href="#${x[0]}" class="${active===x[0]?'on':''}">${ico(x[2])}<span>${x[0]==='basket'?'سبد':x[1]}</span>${x[0]==='basket'?`<span class="cnt cartCnt" ${n?'':'hidden'}>${fa(n)}</span>`:''}</a>`).join('')}</nav>`;
}
const TITLES={home:'ورانو | مقایسه هوشمند فروشگاه‌های آنلاین',search:'جستجوی کالا | ورانو',shops:'فروشگاه‌ها | ورانو',compare:'مقایسه فروشگاه‌ها | ورانو',basket:'سبد هوشمند | ورانو',admin:'پنل مدیر | ورانو',login:'ورود | ورانو',register:'ثبت‌نام فروشگاه | ورانو',terms:'قوانین و شرایط | ورانو',privacy:'حریم خصوصی | ورانو',about:'درباره ورانو | ورانو',contact:'تماس با ما | ورانو'};
function render(keep){
  if(!READY)return;
  CH=[];const [r,a]=parseHash();let html;
  if(r==='admin'){if(!ensureAdminData())return;html=adminShell(a||'overview')}
  else{
    if(r==='shops')state.tab='shops';
    const v={home:vHome,search:vSearch,shops:vSearch,product:()=>vProduct(a),shop:()=>vShop(a),compare:vCompare,basket:vBasket,login:vLogin,register:vRegister,review:()=>vInvite(a),terms:()=>vInfoPage('terms'),privacy:()=>vInfoPage('privacy'),about:()=>vInfoPage('about'),contact:()=>vInfoPage('contact')}[r]||vHome;
    html=custShell(v(),r);
  }
  const y=scrollY;root.innerHTML=html;drawCharts();setHH();
  if(!keep){const m=$('main');if(m)m.classList.add('enter')}
  document.title=r==='product'&&PROD[a]?PROD[a].short+' | ورانو':r==='shop'&&SHOP[a]?SHOP[a].name+' | ورانو':TITLES[r]||TITLES.home;
  if(keep)scrollTo(0,y);else scrollTo(0,0);
}
function setHH(){const t=$('.top');if(t)document.documentElement.style.setProperty('--hh',t.offsetHeight+'px')}
addEventListener('hashchange',()=>{const h=location.hash;if(CLEAN()&&h.length>1){const p=toPath(h);if(p!=null){history.replaceState(null,'',p);render();return}}render()});
addEventListener('popstate',()=>render());
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||a.target==='_blank')return;
  const h=a.getAttribute('href');if(!CLEAN()||toPath(h)==null)return;
  e.preventDefault();goTo(h);
});
let rz;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(READY){drawCharts();setHH()}},150)});
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&ACT[b.dataset.act])ACT[b.dataset.act](b,e)});
['input','change'].forEach(ev=>document.addEventListener(ev,e=>{const el=e.target.closest('[data-in]');if(el&&INP[el.dataset.in])INP[el.dataset.in](el)}));
document.addEventListener('submit',e=>{
  const f=e.target.closest('[data-submit]');if(!f)return;e.preventDefault();
  const k=f.dataset.submit;if(FORMS[k]){FORMS[k](f);return}
  state.q=f.querySelector('input').value;state.tab='products';if(curRoute()==='search')render(true);else location.hash='#search';
});
ACT.theme=()=>{const d=document.documentElement,dark=d.dataset.theme==='dark'||(!d.dataset.theme&&matchMedia('(prefers-color-scheme:dark)').matches);d.dataset.theme=dark?'light':'dark'};
ACT.reload=()=>location.reload();
function start(){
  state.compare=state.compare.filter(id=>SHOP[id]);
  if(state.compare.length<2)state.compare=[...SHOPS].sort((a,b)=>b.st.n-a.st.n).slice(0,3).map(s=>s.id);
  if(!SHOP[state.adminShop])state.adminShop=SHOPS[0]?SHOPS[0].id:'';
  if(typeof payReturn==='function')payReturn();
  READY=true;
  if(CLEAN()&&location.hash.length>1&&!/^#admin/.test(location.hash)){const p=toPath(location.hash);if(p!=null)history.replaceState(null,'',p)}
  render();
}

;
/* live: data comes from the API / database */
(async function(){
  root.innerHTML=loadingHtml();
  try{
    const raw=await api('/bootstrap');
    META=raw.meta;if(raw.meta.now)NOW=raw.meta.now;
    initData(raw);
    state.basket=loadBasket();state.compare=[];
    try{const me=await api('/auth/me');state.user=me.user}catch{}
    if(state.user){state.adminShop=state.user.role==='manager'?state.user.shopId:(SHOPS[0]&&SHOPS[0].id);await loadShopState(state.adminShop)}
    start();
  }catch(e){
    root.innerHTML=`<div class="wrap" style="padding:60px 0"><div class="empty">ارتباط با سرور برقرار نشد.<br><br><button class="btn pri" data-act="reload">تلاش دوباره</button></div></div>`;
  }
})();
