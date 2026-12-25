'use strict';
/* Screenshot helper: node test/shots.js <outdir> [port]  (server must be running) */
const { chromium } = require('playwright'); const fs = require('fs');
const out = process.argv[2] || '/tmp/shots', port = process.argv[3] || 3111; fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['d', { width: 1360, height: 900 }], ['m', { width: 390, height: 844 }]]) {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
    for (const [k, u] of [['home', '/'], ['product', '/product/p3'], ['search', '/search'], ['shop', '/shop/s1'], ['compare', '/compare']]) {
      await p.goto(`http://localhost:${port}${u}`); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${name}-${k}.png`, fullPage: false });
    }
    await p.goto(`http://localhost:${port}/#admin-overview`); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${name}-admin.png` });
    await p.close();
  }
  await b.close();
})();
