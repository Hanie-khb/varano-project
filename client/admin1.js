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
