// Browser smoke test: node test/e2e.js  (needs playwright; starts its own server + temp DB)
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const os = require('os'), fs = require('fs'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-e2e-'));
const env = { ...process.env, DB_PATH: path.join(dir, 'e.db'), PORT: '3111', DEMO_MODE: process.env.E2E_DEMO || 'false', NODE_ENV: 'test' };
const out = execFileSync('node', ['--no-warnings', 'server/seed.js'], { env, cwd: path.join(__dirname, '..') }).toString();
const pw = out.match(/manager-s1@example.com\s+(\S+)/)[1], adminPw = out.match(/admin@example.com\s+(\S+)/)[1];
const srv = spawn('node', ['--no-warnings', 'server/index.js'], { env, cwd: path.join(__dirname, '..') });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await sleep(800);
  const b = await chromium.launch(); const errs = [], over = [];
  const demo = env.DEMO_MODE === 'true';
  for (const [label, vp] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: label === 'mobile' }); const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(label + ' PAGEERR ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/fonts\.(g|google)|ERR_(NAME|INTERNET|CONNECTION|TUNNEL|FAILED|PROXY)|Failed to load resource/.test(m.text())) errs.push(label + ' CONSOLE ' + m.text().slice(0, 200)); });
    await p.goto('http://127.0.0.1:3111/'); await p.waitForSelector('.hero', { timeout: 8000 });
    const check = async (name) => {
      await p.waitForTimeout(250);
      const r = await p.evaluate(() => {
        const W = innerWidth, bad = [];
        document.querySelectorAll('body *').forEach(el => {
          if (el.closest('.scroll-x,.nav,.tabs,svg,.chartbox,.side nav,.toast')) return;
          const c = el.getBoundingClientRect(); if (!c.width || !c.height) return;
          if (c.right > W + 1 || c.left < -1) bad.push((el.className && el.className.baseVal === undefined ? el.tagName + '.' + String(el.className).slice(0, 30) : el.tagName) + ' [' + Math.round(c.left) + ',' + Math.round(c.right) + ']');
        });
        return { sw: document.documentElement.scrollWidth, W, bad: bad.slice(0, 4), len: document.getElementById('app').innerText.length };
      });
      if (r.sw > r.W + 1 || r.bad.length) over.push(`${label} ${name}: scrollW=${r.sw}/${r.W} ${r.bad.join(' | ')}`);
      if (r.len < 80) errs.push(`${label} ${name}: page looks empty`);
    };
    const go = async h => { await p.evaluate(x => { location.hash = x }, h); await check(h); };
    for (const h of ['home', 'search', 'shops', 'product-p3', 'product-p9', 'shop-s1', 'shop-s7', 'compare', 'basket']) await go(h);
    if (label === 'desktop') { // interactions
      await p.evaluate(() => { location.hash = 'product-p3' }); await p.waitForTimeout(200);
      await p.fill('#alertVal', '3000000'); await p.fill('#alertEmail', 'a@example.com'); await p.click('[data-act="alert"]'); await p.waitForTimeout(500);
      if (!(await p.textContent('#alertCard')).includes('هشدار فعال')) errs.push('alert not activated');
      await p.fill('#revForm,[data-submit="review"] [name="name"]', 'تست').catch(() => {});
      await p.fill('[data-submit="review"] [name="name"]', 'تست'); await p.fill('[data-submit="review"] [name="text"]', 'نظر آزمایشی کافی برای ارسال'); await p.click('[data-submit="review"] button[type=submit]'); await p.waitForTimeout(500);
    }
    // admin
    await p.evaluate(() => { location.hash = 'admin-overview' }); await p.waitForTimeout(300);
    if (!demo) {
      if (!(await p.$('#lgEmail'))) errs.push(label + ' login form missing');
      await p.fill('#lgEmail', 'manager-s1@example.com'); await p.fill('#lgPass', pw); await p.click('.login button[type=submit]'); await p.waitForSelector('.kpi', { timeout: 6000 });
    }
    for (const h of ['admin-overview', 'admin-reviews', 'admin-topics', 'admin-competitors', 'admin-plan', 'admin-sim', 'admin-offers', 'admin-account']) await go(h);
    if (label === 'desktop' && !demo) {
      await p.evaluate(() => { location.hash = 'admin-reviews' }); await p.waitForTimeout(300);
      const btn = await p.$('[data-act="ropen"]'); if (btn) { await btn.click(); await p.waitForTimeout(150); await p.click('[data-act="rdraft"]'); await p.click('[data-act="rsend"]'); await p.waitForTimeout(600); }
      await p.evaluate(() => { location.hash = 'admin-plan' }); await p.waitForTimeout(300);
      await p.click('input[data-in="task"]'); await p.waitForTimeout(400);
      await p.click('[data-act="aigen"]'); await p.waitForTimeout(3600);
      await p.evaluate(() => { location.hash = 'admin-offers' }); await p.waitForSelector('[data-act="osave"]'); await p.fill('input[id^="op-"]', '3300000'); await p.click('[data-act="osave"]'); await p.waitForTimeout(600);
      await p.screenshot({ path: path.join(__dirname, '..', 'dist', 'shot-offers.png') });
    }
    if (label === 'mobile') { await p.evaluate(() => { location.hash = 'admin-overview' }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, '..', 'dist', 'shot-mobile-admin.png') }); await p.evaluate(() => { location.hash = 'product-p3' }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, '..', 'dist', 'shot-mobile-product.png') }); }
    await ctx.close();
  }
  // persisted checks via API
  const r = await (await fetch('http://127.0.0.1:3111/api/bootstrap')).json();
  console.log('reply persisted:', r.reviews.some(x => x.reply && x.reply.includes('تیم') === false && x.shop === 's1' && x.days <= 90));
  console.log('OVERFLOW:', over.length ? '\n' + over.join('\n') : 'none');
  console.log('ERRORS:', errs.length ? '\n' + errs.join('\n') : 'none');
  await b.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
