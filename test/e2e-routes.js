'use strict';
/* Clean-URL routing in a real browser: deep links, link clicks, back/forward, legacy #hash links, admin hash. Needs a running server: PORT=3111 */
const { chromium } = require('playwright'); const assert = require('assert');
const U = 'http://localhost:' + (process.env.PORT || 3111);
(async () => {
  const b = await chromium.launch(), pg = await b.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && !/fonts\.|Failed to load resource/.test(m.text()) && errs.push(m.text()));
  const ok = m => console.log('  ok  ' + m);
  await pg.goto(U + '/product/p3'); await pg.waitForSelector('#offers .offer'); assert.equal(new URL(pg.url()).pathname, '/product/p3'); ok('deep link /product/p3 renders the product');
  await pg.click('#offers a[href^="#shop-"]'); await pg.waitForSelector('.page-head, h1'); assert.match(new URL(pg.url()).pathname, /^\/shop\/s\d+$/); ok('clicking a shop link pushes /shop/<id>');
  await pg.goBack(); await pg.waitForSelector('#offers .offer'); assert.equal(new URL(pg.url()).pathname, '/product/p3'); ok('back button returns to the product');
  await pg.goForward(); await pg.waitForFunction(() => /^\/shop\//.test(location.pathname)); ok('forward button works');
  await pg.goto(U + '/#product-p9'); await pg.waitForSelector('#offers .offer'); assert.equal(new URL(pg.url()).pathname, '/product/p9'); assert.equal(new URL(pg.url()).hash, ''); ok('legacy #product-p9 link is rewritten to /product/p9');
  await pg.click('a[href="#home"] >> nth=0'); await pg.waitForSelector('.catcard'); assert.equal(new URL(pg.url()).pathname, '/'); ok('logo returns to /');
  await pg.goto(U + '/#admin-overview'); await pg.waitForSelector('nav[aria-label="بخش‌های پنل"]'); assert.equal(new URL(pg.url()).pathname, '/'); ok('admin panel still lives on #admin-…');
  await pg.goto(U + '/product/does-not-exist'); await pg.waitForTimeout(800); assert.ok(await pg.locator('.empty, h2').count() > 0); ok('unknown product shows the not-found view');
  await pg.goto(U + '/search'); await pg.waitForSelector('.pcard'); ok('/search renders');
  assert.deepEqual(errs, []); console.log('ROUTE E2E ERRORS: none'); await b.close(); process.exit(0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
