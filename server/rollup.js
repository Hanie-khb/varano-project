'use strict';
/* Run daily from cron:  node server/rollup.js
   1) counts this week's outbound clicks into shop_weekly_metrics.clicks
   2) refreshes today's price snapshot for every product
   3) marks price alerts whose target was reached and appends them to data/outbox.log
      (sending e-mail needs an SMTP provider: read data/outbox.log from your mailer of choice). */
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { open } = require('./db');
const db = open(cfg.dbPath);

const d = new Date(); d.setUTCHours(0, 0, 0, 0);
const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
for (const s of db.prepare("SELECT id FROM shops WHERE status='active'").all()) {
  const c = db.prepare('SELECT COUNT(*) c FROM outbound_clicks WHERE shop_id=? AND at>=?').get(s.id, monday).c;
  db.prepare(`INSERT INTO shop_weekly_metrics (shop_id,week_start,clicks) VALUES (?,?,?)
              ON CONFLICT(shop_id,week_start) DO UPDATE SET clicks=excluded.clicks`).run(s.id, monday, c);
}
const today = new Date().toISOString().slice(0, 10);
for (const p of db.prepare("SELECT id FROM products WHERE status='active'").all()) {
  const r = db.prepare(`SELECT MIN(o.price+o.ship_cost) m FROM offers o JOIN shops s ON s.id=o.shop_id WHERE o.product_id=? AND o.in_stock=1 AND s.status='active'`).get(p.id);
  if (r.m) db.prepare('INSERT INTO price_snapshots (product_id,date,min_total) VALUES (?,?,?) ON CONFLICT(product_id,date) DO UPDATE SET min_total=excluded.min_total').run(p.id, today, r.m);
}
const hit = db.prepare(`SELECT a.id,a.email,a.target_total,p.name,
    (SELECT MIN(o.price+o.ship_cost) FROM offers o WHERE o.product_id=a.product_id AND o.in_stock=1) AS now_total
  FROM price_alerts a JOIN products p ON p.id=a.product_id WHERE a.active=1`).all().filter(a => a.now_total && a.now_total <= a.target_total);
if (hit.length) {
  const out = path.join(path.dirname(cfg.dbPath), 'outbox.log');
  fs.appendFileSync(out, hit.map(a => JSON.stringify({ at: new Date().toISOString(), to: a.email, product: a.name, target: a.target_total, now: a.now_total })).join('\n') + '\n');
  for (const a of hit) db.prepare('UPDATE price_alerts SET active=0, triggered_at=? WHERE id=?').run(new Date().toISOString(), a.id);
}
console.log(`rollup done: week ${monday}, alerts triggered: ${hit.length}`);
