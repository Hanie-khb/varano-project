/* =====================  APP SHELL + ROUTER  ===================== */
const root=document.getElementById('app');
let READY=false;
document.documentElement.dir='rtl';document.documentElement.lang='fa';
function parseHash(){const h=(location.hash||'#home').slice(1),i=h.indexOf('-');return i<0?[h,'']:[h.slice(0,i),h.slice(i+1)]}
function curRoute(){return parseHash()[0]}
const demoStrip=()=>META.offline||META.demo?`<div class="demo-strip"><b>نسخه نمایشی ورانو</b> · همه فروشگاه‌ها، قیمت‌ها و نظرات ساختگی‌اند${META.offline?' و به هیچ پایگاه داده‌ای وصل نیستیم.':'.'}</div>`:'';
const modeSeg=m=>`<div class="seg"><a href="#home" class="${m==='shop'?'on':''}">${ico('cart')} خرید</a><a href="#admin-overview" class="${m==='admin'?'on':''}">${ico('dash')} پنل مدیر</a></div>`;
const footer=()=>`<footer class="footer"><div class="wrap">${META.offline||META.demo?'ورانو · نمونه اولیه برای ارائه. داده‌ها ساختگی هستند.':'ورانو · مقایسه هوشمند فروشگاه‌های آنلاین'}</div></footer>`;
const loadingHtml=()=>`<div class="boot"><div class="spinner"></div><div class="muted">در حال بارگذاری ورانو…</div></div>`;
function custShell(inner,r){
  const n=sum(state.basket.map(b=>b.q)),nav=[['home','خانه','home'],['shops','فروشگاه‌ها','store'],['compare','مقایسه','scale'],['basket','سبد هوشمند','cart']];
  const active={search:'home',product:'home',shop:'shops'}[r]||r;
  return `${demoStrip()}<header class="top"><div class="top-in">
    <a class="logo" href="#home"><span class="mark">${ico('scale')}</span><span>ورانو</span></a>
    <form class="hsearch" data-submit="search">${ico('search')}<input type="search" data-in="hq" placeholder="جستجوی کالا، برند یا فروشگاه…" value="${esc(state.q)}" aria-label="جستجو"></form>
    <nav class="nav">${nav.map(x=>`<a href="#${x[0]}" class="${active===x[0]?'on':''}">${ico(x[2])}<span>${x[1]}</span>${x[0]==='basket'?`<span class="cnt" id="cartCnt" ${n?'':'hidden'}>${fa(n)}</span>`:''}</a>`).join('')}</nav>
    ${modeSeg('shop')}<button class="iconbtn" data-act="theme" aria-label="تغییر تم">${ico('moon')}</button></div></header>
  <main class="wrap">${inner}</main>${footer()}`;
}
const TITLES={home:'ورانو | مقایسه هوشمند فروشگاه‌های آنلاین',search:'جستجوی کالا | ورانو',shops:'فروشگاه‌ها | ورانو',compare:'مقایسه فروشگاه‌ها | ورانو',basket:'سبد هوشمند | ورانو',admin:'پنل مدیر | ورانو',login:'ورود | ورانو'};
function render(keep){
  if(!READY)return;
  CH=[];const [r,a]=parseHash();let html;
  if(r==='admin'){if(!ensureAdminData())return;html=adminShell(a||'overview')}
  else{
    if(r==='shops')state.tab='shops';
    const v={home:vHome,search:vSearch,shops:vSearch,product:()=>vProduct(a),shop:()=>vShop(a),compare:vCompare,basket:vBasket,login:vLogin}[r]||vHome;
    html=custShell(v(),r);
  }
  const y=scrollY;root.innerHTML=html;drawCharts();setHH();
  document.title=r==='product'&&PROD[a]?PROD[a].short+' | ورانو':r==='shop'&&SHOP[a]?SHOP[a].name+' | ورانو':TITLES[r]||TITLES.home;
  if(keep)scrollTo(0,y);else scrollTo(0,0);
}
function setHH(){const t=$('.top');if(t)document.documentElement.style.setProperty('--hh',t.offsetHeight+'px')}
addEventListener('hashchange',()=>render());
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
  READY=true;render();
}
