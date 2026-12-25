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
