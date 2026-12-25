'use strict';
/* Scale check:  node --no-warnings scripts/stress.js [copies=5] [--browser]
   Clones the sample catalogue K times into a TEMP database (84 shops / 306 products / ~9000 reviews for K=5),
   then measures /api/bootstrap size + latency and (optionally) how long the browser takes to start. */
const zlib = require('zlib'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { open, tx } = require('../server/db');
const { seed } = require('../server/seed');
const { createApp } = require('../server/app');
const base = require('../server/config');
const K = +process.argv[2] > 0 ? +process.argv[2] : 5, withBrowser = process.argv.includes('--browser');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'varano-stress-')), file = path.join(dir, 's.db');
  const db = open(file); await seed(db, { users: false, log: () => {} });
  const all = t => db.prepare('SELECT * FROM ' + t).all();
  const ins = (t, row) => { const k = Object.keys(row); return db.prepare(`INSERT INTO ${t} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => row[x])); };
  const shops = all('shops'), prods = all('products'), offers = all('offers'), revs = all('reviews'), topics = all('review_topics'), snaps = all('price_snapshots');
  const t0 = Date.now();
  tx(db, () => {
    for (let c = 1; c <= K; c++) {
      const sm = {}, pm = {}, om = {}, rm = {};
      shops.forEach((s, i) => { const id = 's' + (100 * c + i + 1); sm[s.id] = id; ins('shops', { ...s, id, name: s.name + ' ' + c }); });
      prods.forEach((p, i) => { const id = 'p' + (1000 * c + i + 1); pm[p.id] = id; ins('products', { ...p, id, short_name: p.short_name + ' ' + c, name: p.name + ' (' + c + ')' }); });
      offers.forEach(o => { const { id, ...r } = o; om[id] = Number(ins('offers', { ...r, shop_id: sm[o.shop_id], product_id: pm[o.product_id] }).lastInsertRowid); });
      revs.forEach(r => { const { id, ...x } = r; rm[id] = Number(ins('reviews', { ...x, shop_id: sm[r.shop_id], product_id: pm[r.product_id] }).lastInsertRowid); });
      topics.forEach(t => { const { id, ...x } = t; if (rm[t.review_id]) ins('review_topics', { ...x, review_id: rm[t.review_id] }); });
      snaps.forEach(s => { const { id, ...x } = s; ins('price_snapshots', { ...x, product_id: pm[s.product_id] }); });
    }
  });
  const n = t => db.prepare('SELECT COUNT(*) c FROM ' + t).get().c;
  console.log(`built in ${Date.now() - t0} ms: ${n('shops')} shops, ${n('products')} products, ${n('offers')} offers, ${n('reviews')} reviews`);
  const srv = http.createServer(createApp(db, { ...base, demoMode: true, dbPath: file })); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + srv.address().port;
  for (let i = 0; i < 3; i++) {
    const t = Date.now(), r = await fetch(url + '/api/bootstrap', { headers: { 'accept-encoding': 'gzip' } }), raw = Buffer.from(await r.arrayBuffer());
    console.log(`bootstrap #${i + 1}: ${Date.now() - t} ms, ${(raw.length / 1024).toFixed(0)} KB JSON, ~${(zlib.gzipSync(raw).length / 1024).toFixed(0)} KB gzipped (${r.headers.get('content-encoding') || 'identity'} served)`);
  }
  if (withBrowser) {
    const { chromium } = require('playwright'); const b = await chromium.launch(), p = await b.newPage();
    const t = Date.now(); await p.goto(url + '/'); await p.waitForSelector('.hero'); console.log('browser: first screen after', Date.now() - t, 'ms');
    const hs = ['search', 'shops', 'product-p3']; for (const h of hs) { const t2 = Date.now(); await p.evaluate(x => { location.hash = x }, h); await p.waitForSelector('main.enter'); console.log('  route', h, Date.now() - t2, 'ms'); }
    await b.close();
  }
  srv.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
