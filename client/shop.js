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
