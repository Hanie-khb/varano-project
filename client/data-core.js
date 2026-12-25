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
const SHOPS=[],SHOP={},PRODUCTS=[],PROD={},REVIEWS=[],REV_SHOP={},REV_PROD={},ST={},MKT={},MKT_SAT={};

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
  [SHOP,PROD,REV_SHOP,REV_PROD,ST,MKT,MKT_SAT].forEach(o=>{for(const k in o)delete o[k]});
  raw.categories.forEach(c=>CATS.push(c));
  raw.shops.forEach(s=>{SHOPS.push(s);SHOP[s.id]=s});
  raw.products.forEach(p=>{
    p.offers.forEach(o=>{const s=SHOP[o.shop];o.total=o.price+o.ship;o.war=s.policy.war;o.ret=s.policy.ret});
    p.shops=p.offers.map(o=>o.shop);
    p.minTotal=Math.min(...p.offers.map(o=>o.total));p.maxTotal=Math.max(...p.offers.map(o=>o.total));
    PRODUCTS.push(p);PROD[p.id]=p});
  [...raw.reviews].sort((a,b)=>a.days-b.days).forEach(r=>REVIEWS.push(r));
  SHOPS.forEach(s=>REV_SHOP[s.id]=REVIEWS.filter(r=>r.shop===s.id));
  PRODUCTS.forEach(p=>REV_PROD[p.id]=REVIEWS.filter(r=>r.prod===p.id));
  SHOPS.forEach(s=>{
    const st=statsOf(REV_SHOP[s.id]);ST[s.id]=st;s.st=st;s.dimS={};
    TK.forEach(t=>{const base=s.dims[t]/5*100,rv=st.topics[t].sat;s.dimS[t]=Math.round(rv==null?base:.6*base+.4*rv*100)});
  });
  PRODUCTS.forEach(p=>{p.st=statsOf(REV_PROD[p.id])});
  TK.forEach(t=>MKT[t]=Math.round(mean(SHOPS.map(s=>s.dimS[t]))));
  TK.forEach(t=>MKT_SAT[t]=mean(SHOPS.map(s=>ST[s.id].topics[t].sat).filter(v=>v!=null)));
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
  return {price:100*Math.max(0,1-(o.total-p.minTotal)/(p.minTotal*.22)),speed:100*Math.max(0,1-(o.days-1)/5),quality:s.dimS.quality,service:serviceScore(s)};
}
function offerScore(o,p,w){const n=normW(w),x=offerParts(o,p);return Math.round(n.price*x.price+n.speed*x.speed+n.quality*x.quality+n.service*x.service)}
function bestOffer(p,w){let b=null,bs=-1;p.offers.forEach(o=>{const sc=offerScore(o,p,w);if(sc>bs){bs=sc;b=o}});return {o:b,score:bs}}

/* ---------- dates ---------- */
let NOW=Date.now();
const dFmt=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'long'});
function dateStr(daysAgo){return dFmt.format(new Date(NOW-daysAgo*DAY))}
function agoStr(d){return d===0?'امروز':d===1?'دیروز':d<30?fa(d)+' روز پیش':fa(Math.round(d/7))+' هفته پیش'}
