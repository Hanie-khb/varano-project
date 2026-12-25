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
