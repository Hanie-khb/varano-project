'use strict';
/* Image integrity crawler: every product image must exist, load and be shown in the right place on every page,
   on desktop and on a phone. Usage: PORT=3111 ROUNDS=3 node test/e2e-images.js (server must be running) */
const { chromium } = require('playwright'); const assert = require('assert');
const U = 'http://localhost:' + (process.env.PORT || 3111), ROUNDS = +process.env.ROUNDS || 1;
const errs = [];
async function imgsOk(p, label, expect) {
  await p.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach(i => { i.loading = 'eager'; }));
  await p.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 15000 }).catch(() => {});
  const r = await p.evaluate(() => [...document.images].map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.getBoundingClientRect().width, h: i.getBoundingClientRect().height, vis: i.offsetParent !== null })));
  const broken = r.filter(i => !i.ok); if (broken.length) errs.push(`${label}: broken images ${JSON.stringify(broken.slice(0, 3))}`);
  const collapsed = r.filter(i => i.vis && (i.w < 20 || i.h < 20)); if (collapsed.length) errs.push(`${label}: collapsed images ${JSON.stringify(collapsed.slice(0, 3))}`);
  if (expect && r.length < expect) errs.push(`${label}: expected >=${expect} images, found ${r.length}`);
  return r;
}
(async () => {
  const b = await chromium.launch(); let checked = 0;
  for (let round = 1; round <= ROUNDS; round++) for (const [name, vp] of [['desktop', { width: 1360, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const p = await b.newPage({ viewport: vp }); p.on('pageerror', e => errs.push(`js error: ${e.message}`)); p.on('console', m => m.type() === 'error' && !/fonts\.|Failed to load resource: net::ERR/.test(m.text()) && /img|image|404/i.test(m.text()) && errs.push('console: ' + m.text()));
    const reqFail = []; p.on('response', r => { if (/\/(img|uploads)\//.test(r.url()) && r.status() >= 400) reqFail.push(r.status() + ' ' + r.url()); });
    const tag = `[round ${round} ${name}]`;
    const boot = await (await fetch(U + '/api/bootstrap')).json(); const products = boot.products, shops = boot.shops;
    assert.ok(products.length >= 51, 'at least 51 products'); assert.ok(products.every(x => x.img), 'every product has an image url');
    // every image URL answers 200 with an image content-type
    for (const x of products) { const r = await fetch(U + x.img); assert.equal(r.status, 200, x.img); assert.match(r.headers.get('content-type'), /^image\//, x.img); }
    await p.goto(U + '/'); await p.waitForSelector('.pcard'); await imgsOk(p, `${tag} home`, 8);
    await p.goto(U + '/search'); await p.waitForSelector('.pcard'); const n = (await imgsOk(p, `${tag} search`, products.length)).length; checked += n;
    for (const x of products) {
      await p.goto(U + '/product/' + x.id); await p.waitForSelector('#offers .offer'); const r = await imgsOk(p, `${tag} product ${x.id}`, 1);
      if (!r.some(i => i.src === x.img)) errs.push(`${tag} product ${x.id}: main image ${x.img} not on page`); checked++;
    }
    await p.goto(U + '/shop/' + shops[0].id); await p.waitForTimeout(500); await imgsOk(p, `${tag} shop`, 0);
    await p.goto(U + '/compare'); await p.waitForTimeout(500); await imgsOk(p, `${tag} compare`, 0);
    await p.goto(U + '/#admin-overview'); await p.waitForTimeout(600); await imgsOk(p, `${tag} admin`, 0);
    if (reqFail.length) errs.push(`${tag} failed image requests: ${reqFail.slice(0, 3)}`);
    console.log(`  ok  round ${round} ${name}: ${products.length} products, all images load and are visible`); await p.close();
  }
  await b.close();
  if (errs.length) { console.error('IMAGE CHECK FAILED:\n' + [...new Set(errs)].slice(0, 20).join('\n')); process.exit(1); }
  console.log(`IMAGE E2E: ${checked} image checks, errors: none`); process.exit(0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
