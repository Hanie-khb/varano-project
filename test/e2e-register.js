// Browser test: shop registration -> admin approval -> new manager adds a product; admin uploads a photo.
const { chromium } = require('playwright'); const { spawn, execFileSync } = require('child_process'); const os = require('os'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-reg-')); const PORT = '3114';
const env = { ...process.env, DB_PATH: path.join(dir, 'r.db'), PORT, DEMO_MODE: 'false', NODE_ENV: 'test', SEED_ADMIN_PASSWORD: 'admin-pass-123456' };
const cwd = path.join(__dirname, '..'); execFileSync('node', ['--no-warnings', 'server/seed.js'], { env, cwd });
const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0 };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) };
const png = (() => { const w = 24, h = 24, raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 10 + y * 3) & 255; raw[o + 1] = (y * 10) & 255; raw[o + 2] = 90 } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]) })();
const pngFile = path.join(dir, 'photo.png'); fs.writeFileSync(pngFile, png);
const errs = []; const srv = spawn('node', ['--no-warnings', 'server/index.js'], { env, cwd });
const U = 'http://127.0.0.1:' + PORT + '/';
(async () => {
  await new Promise(r => setTimeout(r, 900)); const b = await chromium.launch(); const log = m => console.log('  ok  ' + m);
  for (const [name, vp] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 780 }]]) {
    const ctx = await b.newContext({ viewport: vp }); const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(name + ': ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1,4).join(' | '))); p.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts/.test(m.text())) errs.push(name + ' console: ' + m.text()) });
    const email = `shop-${name}@example.com`;
    await p.goto(U); await p.waitForSelector('.hero'); await p.click('.hero a[href="#register"]'); await p.waitForSelector('form[data-submit=register]');
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) errs.push(name + ': register page overflows by ' + over);
    await p.fill('[name=shopName]', 'فروشگاه ' + name); await p.fill('[name=websiteUrl]', 'https://' + name + '.example.ir'); await p.fill('[name=city]', 'رشت'); await p.fill('[name=contactName]', 'مسئول آزمون');
    await p.fill('[name=email]', email); await p.check('[name=cat][value=digital]'); await p.fill('textarea[name=description]', 'فروشگاه آزمایشی برای تست مرورگر'); await p.fill('[name=shipCost]', '40000'); await p.fill('[name=freeShipOver]', '1500000');
    await p.click('form[data-submit=register] button[type=submit]'); await p.waitForSelector('text=درخواست شما ثبت شد'); log(name + ': registration form submitted');
    await p.evaluate(() => { location.hash = 'admin-overview' }); await p.waitForSelector('#lgEmail'); await p.fill('#lgEmail', 'admin@example.com'); await p.fill('#lgPass', 'admin-pass-123456'); await p.click('.login button[type=submit]'); await p.waitForSelector('.kpi');
    await p.evaluate(() => { location.hash = 'admin-applications' }); await p.waitForSelector('[data-act=app-approve]'); await p.click('[data-act=app-approve]'); await p.waitForSelector('.cred');
    const creds = await p.$$eval('.cred', n => n.map(x => x.textContent)); if (creds[0] !== email || creds[1].length < 10) errs.push(name + ': credentials card wrong ' + creds); log(name + ': admin approved, credentials shown once');
    await p.evaluate(() => { location.hash = 'admin-catalog' }); await p.waitForSelector('[data-in=imgfile]',{state:'attached'});
    await p.setInputFiles('[data-in=imgfile][data-k=p3]', pngFile); await p.waitForSelector('text=عکس ذخیره شد');
    await p.evaluate(() => { location.hash = 'product-p3' }); await p.waitForSelector('.phead .tile img'); await p.waitForTimeout(400);
    const w = await p.$eval('.phead .tile img', i => i.naturalWidth); if (w !== 24) errs.push(name + ': uploaded photo did not render (naturalWidth=' + w + ')'); log(name + ': uploaded photo renders on product page');
    await p.evaluate(() => { location.hash = 'home' }); await p.waitForSelector('.pcard .tile'); const imgs = await p.$$eval('.pcard .tile img', n => n.filter(i => i.complete && i.naturalWidth > 0).length); if (imgs < 6) errs.push(name + ': sample images missing on home (' + imgs + ')'); log(name + ': ' + imgs + ' product images on home');
    await p.evaluate(() => { location.hash = 'admin-catalog' }); await p.waitForSelector('[data-in=imgfile]',{state:'attached'}); await p.fill('form[data-submit=product] [name=name]', 'کالای تست مرورگر'); await p.fill('form[data-submit=product] [name=short]', 'تست مرورگر'); await p.fill('form[data-submit=product] [name=basePrice]', '900000'); await p.click('form[data-submit=product] button[type=submit]'); await p.waitForTimeout(700); const tt=await p.evaluate(()=>(document.getElementById('toast')||{}).innerText); if(!/کالا اضافه شد/.test(tt)) errs.push(name+': product toast=['+tt+']');
    await p.click('[data-act=logout]').catch(async () => { await p.evaluate(() => { location.hash = 'admin-account' }); await p.click('[data-act=logout]') });
    await p.waitForFunction(() => location.pathname === '/' && !location.hash.startsWith('#admin')); await p.waitForTimeout(300);
    await p.evaluate(() => { location.hash = 'admin-overview' }); await p.waitForSelector('#lgEmail'); await p.fill('#lgEmail', email); await p.fill('#lgPass', creds[1]); await p.click('.login button[type=submit]'); await p.waitForSelector('.kpi'); log(name + ': new manager logged in (empty shop panel renders)');
    await p.evaluate(() => { location.hash = 'admin-offers' }); await p.waitForSelector('#oa-p'); await p.waitForTimeout(500); await p.selectOption('#oa-p', { label: 'تست مرورگر' }); await p.fill('#oa-price', '850000'); await p.click('[data-act=oadd]'); await p.waitForSelector('text=کالا به فروشگاه شما اضافه شد'); await p.waitForSelector('#op-' + '1', { state: 'attached' }).catch(() => {});
    // the shop creates its OWN product with a photo, then edits its profile
    await p.evaluate(() => { location.hash = 'admin-offers' }); await p.waitForSelector('details summary'); await p.click('details summary');
    await p.fill('form[data-submit=myproduct] [name=name]', 'مانیتور آزمایشی ' + name + ' مدل ۲۷ اینچ'); await p.fill('form[data-submit=myproduct] [name=short]', 'مانیتور آزمون ' + name); await p.fill('form[data-submit=myproduct] [name=brand]', 'آزمون');
    await p.fill('form[data-submit=myproduct] [name=price]', '12500000'); await p.fill('form[data-submit=myproduct] [name=specs]', 'ال‌ای‌دی\nفول‌اچ‌دی');
    await p.setInputFiles('form[data-submit=myproduct] [name=photo]', pngFile); await p.click('form[data-submit=myproduct] button[type=submit]'); await p.waitForSelector('text=کالا ثبت و منتشر شد');
    await p.waitForSelector('table.rtable img'); const own = await p.$$eval('table.rtable img', n => n.map(i => i.getAttribute('src'))); if (!own.some(x => /^\/uploads\//.test(x))) errs.push(name + ': own product photo not in the offers table ' + own);
    await p.evaluate(() => { location.hash = 'admin-profile' }); await p.waitForSelector('form[data-submit=shopprofile]'); await p.waitForSelector('[name=tagline]'); await p.fill('[name=tagline]', 'شعار تازهٔ فروشگاه آزمایشی'); await p.fill('[name=shipCost]', '30000'); await p.click('form[data-submit=shopprofile] button[type=submit]'); await p.waitForSelector('text=پروفایل فروشگاه ذخیره شد');
    log(name + ': shop created its own product with a photo and edited its profile');
    for (const h of ['admin-overview', 'admin-reviews', 'admin-topics', 'admin-competitors', 'admin-plan', 'admin-sim', 'admin-offers', 'admin-profile', 'admin-invites', 'admin-account']) { await p.evaluate(x => { location.hash = x }, h); await p.waitForTimeout(300); const t = await p.evaluate(() => document.getElementById('app').innerText); if (/NaN|undefined|Infinity/.test(t)) errs.push(name + ': ' + h + ' shows NaN/undefined'); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 1) errs.push(name + ': ' + h + ' overflows by ' + o) }
    log(name + ': manager of the new shop can add a product; all panel tabs clean');
    if (name === 'mobile') await p.screenshot({ path: path.join(dir, 'mobile-admin.png') });
    await ctx.close();
  }
  console.log('REGISTER E2E ERRORS:', errs.length ? errs : 'none'); await b.close(); srv.kill(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(String(e).slice(0,300)); console.error('errs so far:', errs); srv.kill(); process.exit(1) });
