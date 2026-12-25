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
  t.splice(5,0,['offers','tag','قیمت‌ها و موجودی']);
  if(state.user&&state.user.role==='admin')t.push(['moderation','shield','مدیریت نظرات']);
  t.push(['account','gear','حساب کاربری']);
  return t;
}
const userChip=()=>state.user?`<span class="pill brand hide-sm">${esc(state.user.name||state.user.email)}</span><button class="btn sm ghost" data-act="logout">${ico('x')} خروج</button>`:'';

/* ---------- login ---------- */
function vLogin(){
  return `<div class="login card"><h2>ورود مدیران فروشگاه</h2><p class="muted sm" style="margin:6px 0 16px">برای دیدن پنل فروشگاه خود وارد شوید.</p>
  <form data-submit="login" class="stack"><label class="f">ایمیل<input type="email" id="lgEmail" required dir="ltr" autocomplete="username"></label>
  <label class="f">رمز عبور<input type="password" id="lgPass" required dir="ltr" autocomplete="current-password"></label>
  <div id="lgErr" class="pill bad" style="white-space:normal;border-radius:10px" hidden role="alert"></div><button class="btn pri" type="submit">ورود</button></form></div>`;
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
state.myOffers={};
function offersTableHtml(s){
  const L=state.myOffers[s.id];
  if(!L)return '<div class="empty">در حال بارگذاری…</div>';
  if(!L.length)return '<div class="empty">هنوز کالایی برای این فروشگاه ثبت نشده است.</div>';
  return `<div class="card tbl-card"><div class="scroll-x"><table class="rtable"><thead><tr><th>کالا</th><th>قیمت (تومان)</th><th>روز ارسال</th><th>موجود</th><th>هزینه ارسال</th><th></th></tr></thead><tbody>${L.map(o=>`<tr>
    <td><b>${esc(o.name)}</b></td><td><input type="number" id="op-${o.id}" value="${o.price}" min="1000" step="10000" style="min-width:130px" aria-label="قیمت"></td>
    <td><input type="number" id="od-${o.id}" value="${o.days}" min="0" max="30" style="width:80px" aria-label="روز"></td>
    <td><input type="checkbox" id="oi-${o.id}" ${o.in_stock?'checked':''} style="width:20px;height:20px" aria-label="موجود"></td>
    <td class="muted sm">${o.ship_cost?fa(o.ship_cost):'رایگان'}</td><td><button class="btn sm pri" data-act="osave" data-k="${o.id}">ذخیره</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
function aOffers(s){
  if(!state.myOffers[s.id]&&persist())api('/admin/offers?shopId='+s.id).then(r=>{state.myOffers[s.id]=r.offers;setRegion('#offersBody',offersTableHtml(s))}).catch(e=>toast(e.message));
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
