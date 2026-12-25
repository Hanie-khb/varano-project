/* offline demo: data is generated in the browser, nothing is saved */
(function(){META={demo:true,offline:true,siteName:'ورانو'};const raw=generateRaw();raw.products.forEach(p=>{p.img=(window.__IMGS||{})[p.id]||null});initData(raw);start()})();
