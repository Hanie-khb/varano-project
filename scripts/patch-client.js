'use strict';
// One-time patch of the copied demo sources so they work against the live API. Each replacement must match exactly once.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'client');
function patch(file, pairs) {
  const p = path.join(dir, file); let s = fs.readFileSync(p, 'utf8');
  for (const [a, b] of pairs) {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(`${file}: expected 1 match, got ${n} for: ${a.slice(0, 70)}`);
    s = s.replace(a, () => b);
  }
  fs.writeFileSync(p, s);
}
function patchLine(file, startsWith, replacement) {
  const p = path.join(dir, file); const lines = fs.readFileSync(p, 'utf8').split('\n');
  const i = lines.findIndex(l => l.startsWith(startsWith));
  if (i < 0 || lines.filter(l => l.startsWith(startsWith)).length !== 1) throw new Error(`${file}: line not found/unique: ${startsWith}`);
  lines[i] = replacement; fs.writeFileSync(p, lines.join('\n'));
}

/* ---------------- ui.js ---------------- */
patch('ui.js', [
  ["const fa=(n,o)=>Number(n).toLocaleString('fa-IR',o);", "const fa=(n,o)=>Number.isFinite(Number(n))?Number(n).toLocaleString('fa-IR',o):'—';"],
  ["const bar=(v,cls='',max=100)=>`<div class=\"bar ${cls}\"><i style=\"--v:${clamp(v/max*100,0,100).toFixed(1)}%\"></i></div>`;", "const bar=(v,cls='',max=100)=>`<div class=\"bar ${cls}\"><i style=\"--v:${Number.isFinite(v/max)?clamp(v/max*100,0,100).toFixed(1):0}%\"></i></div>`;"],
  ["  adminShop:'s1',", "  adminShop:'s1',user:null,aiPlan:{},mod:null,"]
]);

/* ---------------- shop.js ---------------- */
patch('shop.js', [
  ['<b>${r.author}</b>', '<b>${esc(r.author)}</b>'],
  ['دلیل: ${r.flagWhy}', 'دلیل: ${esc(r.flagWhy)}'],
  ['<div>${r.reply}</div></div>`:\'\'}', '<div>${esc(r.reply)}</div></div>`:\'\'}'],
  ['data-act="go" data-k="${s.name}">رفتن به فروشگاه', 'data-act="go" data-k="${s.name}" data-o="${o.id}">رفتن به فروشگاه'],
  ['updBasketBadge();toast(`${PROD[b.dataset.k].short} به سبد', 'saveBasket();updBasketBadge();toast(`${PROD[b.dataset.k].short} به سبد'],
  ['it.q=clamp(it.q+ +b.dataset.d,1,9);vBasketRefresh()', 'it.q=clamp(it.q+ +b.dataset.d,1,9);saveBasket();vBasketRefresh()'],
  ['state.basket=state.basket.filter(x=>x.id!==b.dataset.k);render(true)', 'state.basket=state.basket.filter(x=>x.id!==b.dataset.k);saveBasket();render(true)'],
  ["state.basket.push({id:v,q:1});render(true)", "state.basket.push({id:v,q:1});saveBasket();render(true)"],
  ['<button class="btn pri" style="width:100%;margin-top:12px" data-act="alert"', '${LIVE()?`<label class="f" style="margin-top:10px">ایمیل شما<input type="email" id="alertEmail" dir="ltr" placeholder="name@example.com" autocomplete="email"></label>`:\'\'}\n      <button class="btn pri" style="width:100%;margin-top:12px" data-act="alert"'],
  ["<p class=\"xs muted\" style=\"margin:12px 0 0\">${ico('info')} در نسخه نمایشی، اعلان واقعی ارسال نمی‌شود.</p>", "${LIVE()?'':`<p class=\"xs muted\" style=\"margin:12px 0 0\">${ico('info')} در نسخه نمایشی، اعلان واقعی ارسال نمی‌شود.</p>`}"],
  ['<section class="section"><h2 style="margin-bottom:14px">کالاهای مشابه</h2>', '${reviewForm(p)}\n\n  <section class="section"><h2 style="margin-bottom:14px">کالاهای مشابه</h2>'],
  ['<a class="btn ghost" href="#admin-overview" data-act="adminAs" data-k="${s.id}">${ico(\'dash\')} نمایش پنل مدیر این فروشگاه</a>', '${META.demo?`<a class="btn ghost" href="#admin-overview" data-act="adminAs" data-k="${s.id}">${ico(\'dash\')} نمایش پنل مدیر این فروشگاه</a>`:\'\'}'],
  // generalise hard-coded demo ids
  ["const p=PROD.p3,L=p.offers", "const p=heroProduct();if(!p)return '<div class=\"muted\">هنوز کالایی ثبت نشده است.</div>';const L=p.offers"],
  ['<a class="btn sm" href="#product-p3">مشاهده</a>', '<a class="btn sm" href="#product-${p.id}">مشاهده</a>'],
  ["const ids=['p3','p6','p8','p14','p11'];", "const ids=[...PRODUCTS].sort((a,b)=>b.offers.length-a.offers.length).slice(0,5).map(p=>p.id);if(!ids.length)return '';"],
  ["${['هدفون','ساعت هوشمند','قهوه‌ساز','کوله','جاروبرقی'].map(t=>", "${CATS.map(c=>c.name).map(t=>"],
  ['<span class="muted sm" style="align-self:center">پرجستجو:</span>', '<span class="muted sm" style="align-self:center">دسته‌ها:</span>']
]);
patchLine('shop.js', 'ACT.go=', "ACT.go=async b=>{if(!LIVE()||!b.dataset.o){toast(`در نسخه واقعی به وب‌سایت «${b.dataset.k}» منتقل می‌شوید (دمو).`);return}try{const r=await api('/click',{method:'POST',body:{offerId:+b.dataset.o}});if(r.url)window.open(r.url,'_blank','noopener');else toast(`وب‌سایت «${b.dataset.k}» هنوز ثبت نشده است.`)}catch(e){toast(e.message)}};");
patchLine('shop.js', 'ACT.alert=', "ACT.alert=async b=>{const v=+$('#alertVal').value;if(!v){toast('یک قیمت معتبر وارد کنید.');return}if(LIVE()){const em=$('#alertEmail')?.value.trim();if(!em){toast('ایمیل خود را وارد کنید.');return}try{await api('/alerts',{method:'POST',body:{productId:b.dataset.k,email:em,targetTotal:v}})}catch(e){toast(e.message);return}}state.alerts[b.dataset.k]=v;render(true);toast('هشدار قیمت فعال شد.')};");

/* ---------------- admin1.js ---------------- */
patch('admin1.js', [
  ['const NOTICE=`<div class="banner"', 'const NOTICE_OFFLINE=`<div class="banner"'],
  ['<div id="adminBody" style="min-width:0">${NOTICE}${inner}</div>', '<div id="adminBody" style="min-width:0">${notice()}${inner}</div>'],
  ['function adminShell(tab){\n', "function adminShell(tab){\n  if(needLogin()){if(!state.user)return custShell(vLogin(),'login');if(state.user.role==='manager')state.adminShop=state.user.shopId}\n"],
  ['const views={overview:aOverview,reviews:aReviews,topics:aTopics,competitors:aCompetitors,plan:aPlan,sim:aSim,about:aAbout};', 'const views={overview:aOverview,reviews:aReviews,topics:aTopics,competitors:aCompetitors,plan:aPlan,sim:aSim,about:aAbout,offers:aOffers,moderation:aModeration,account:aAccount};'],
  ['${ADMIN_TABS.map(t=>', '${adminTabs().map(t=>'],
  ['<select id="ashop" data-in="ashop" style="width:190px;height:40px">', '<select id="ashop" data-in="ashop" style="width:190px;height:40px" ${canSwitch()?\'\':\'disabled\'}>'],
  ["${modeSeg('admin')}<button class=\"iconbtn\" data-act=\"theme\"", "${modeSeg('admin')}${userChip()}<button class=\"iconbtn\" data-act=\"theme\""],
  ['<div class="card tight xs muted" style="line-height:1.8">${ico(\'dboff\')} بدون پایگاه داده · داده‌ها ساختگی</div>', '${modeBadge()}'],
  ["${fa(clkC/impC*100,{maximumFractionDigits:1})}٪", "${fa(impC?clkC/impC*100:0,{maximumFractionDigits:1})}٪"],
  ["${fa(ordC/clkC*100,{maximumFractionDigits:1})}٪", "${fa(clkC?ordC/clkC*100:0,{maximumFractionDigits:1})}٪"],
  ['bar(s.st.dist[k]/s.st.n*100,', 'bar(s.st.n?s.st.dist[k]/s.st.n*100:0,']
]);
patchLine('admin1.js', 'INP.ashop=', "INP.ashop=el=>selectShop(el.value);");
patchLine('admin1.js', 'ACT.rsend=', "ACT.rsend=async b=>{const id=b.dataset.k,v=$('#rt-'+id).value.trim();if(!v){toast('متن پاسخ خالی است.');return}if(persist()){try{await api(`/admin/reviews/${id.slice(1)}/reply`,{method:'POST',body:{text:v}})}catch(e){toast(e.message);return}}state.replied[id]=v;state.open[id]=false;render(true);toast(persist()?'پاسخ شما ثبت شد.':'پاسخ ثبت شد (فقط در حافظه مرورگر).')};");
patchLine('admin1.js', "ACT['rep-flag']=", "ACT['rep-flag']=async b=>{if(!persist()){toast('اعتراض شما ثبت شد (نمایشی).');return}try{await api(`/admin/reviews/${b.dataset.k.slice(1)}/dispute`,{method:'POST',body:{reason:'اعتراض مدیر فروشگاه'}});toast('اعتراض شما برای بررسی ثبت شد.')}catch(e){toast(e.message)}};");

/* ---------------- admin2.js ---------------- */
patch('admin2.js', [
  ['const items=genPlan(s);\n  if(state.ai.busy)', 'const items=state.aiPlan[s.id]||genPlan(s);\n  if(state.ai.busy)'],
  ['ACT.aigen=()=>{', 'ACT.aigenLocal=()=>{'],
  ['function aAbout(){', 'function aAboutDemo(){'],
  ["${ico('info')} این بخش در نسخه نمایشی با قالب‌های از پیش‌نوشته و عددهای واقعیِ همین داده‌ی ساختگی ساخته می‌شود. محل اتصال API هوش مصنوعی در پرامپت پروژه مشخص شده است.", '${planNote()}'],
  ["PRODUCTS.find(p=>p.shops.includes(s.id)).cat", "PRODUCTS.find(p=>p.shops.includes(s.id))?.cat"],
  ['  const rows=pricePos(s),won=', "  if(!pricePos(s).length)return '<div class=\"empty\">این فروشگاه هنوز پیشنهادی ثبت نکرده است.</div>';\n  const rows=pricePos(s),won="]
]);
patchLine('admin2.js', 'INP.task=', "INP.task=async el=>{const k=el.dataset.k,v=el.checked;state.tasks[k]=v;setRegion('#planBody',planHtml(SHOP[state.adminShop]));if(persist()){try{await api('/admin/plan/steps',{method:'PUT',body:{shopId:state.adminShop,key:k,done:v}})}catch(e){state.tasks[k]=!v;setRegion('#planBody',planHtml(SHOP[state.adminShop]));toast(e.message)}}};");
console.log('client patched');
