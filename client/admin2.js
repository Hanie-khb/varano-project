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
