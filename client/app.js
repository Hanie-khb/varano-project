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
