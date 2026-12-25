'use strict';
/* Fills the database with the fictional sample data (14 shops, 51 products, ~1500 reviews)
   and creates login accounts. Usage:
     node server/seed.js            # only if the database is empty
     node server/seed.js --force    # wipe sample tables first
     node server/seed.js --no-users # skip creating accounts                                  */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const cfg = require('./config');
const { open, tx, migrate } = require('./db');
const { hashPassword, randomPassword } = require('./auth');

function loadRaw() {
  const dir = path.join(__dirname, '..', 'client');
  const code = ['algo.js', 'data-core.js', 'data-gen.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + '\n;generateRaw()';
  return JSON.parse(JSON.stringify(vm.runInContext(code, vm.createContext({}))));
}

async function seed(db, { force = false, users = true, log = console.log } = {}) {
  migrate(db);
  const has = db.prepare('SELECT COUNT(*) c FROM shops').get().c;
  if (has && !force) { log('Database already has shops; use --force to wipe and re-seed.'); return null; }
  const raw = loadRaw();
  const now = Date.now(), DAY = 864e5, iso = t => new Date(t).toISOString(), day = t => iso(t).slice(0, 10);

  // password hashing is async, so do it before the transaction
  const accounts = [];
  if (users) {
    const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
    const pw = process.env.SEED_ADMIN_PASSWORD || randomPassword();
    accounts.push({ email: adminEmail, name: 'مدیر ورانو', role: 'admin', shop: null, pw, hash: await hashPassword(pw) });
    for (const s of raw.shops) {
      const p = randomPassword();
      accounts.push({ email: `manager-${s.id}@example.com`, name: 'مدیر ' + s.name, role: 'manager', shop: s.id, pw: p, hash: await hashPassword(p) });
    }
  }

  tx(db, () => {
    if (has) for (const t of ['audit_log', 'ai_plans', 'plan_steps', 'shop_hour_heat', 'shop_weekly_metrics', 'outbound_clicks', 'price_alerts',
      'shop_categories', 'review_disputes', 'review_replies', 'review_topics', 'reviews', 'sessions', 'users', 'price_snapshots', 'offer_price_log', 'offers', 'products', 'shops', 'categories'])
      db.exec('DELETE FROM ' + t);

    const iCat = db.prepare('INSERT INTO categories (id,name,icon,sort) VALUES (?,?,?,?)');
    raw.categories.forEach((c, i) => iCat.run(c.id, c.name, c.icon, i));

    const iShop = db.prepare(`INSERT INTO shops (id,name,tagline,city,since_year,hue,traffic_weight,ship_cost,free_ship_over,base_days,return_days,warranty,resp_rate,reply_hours,verified_rate,aov,
      dim_quality,dim_delivery,dim_packaging,dim_support,dim_returns,dim_price) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    raw.shops.forEach(s => iShop.run(s.id, s.name, s.tag, s.city, s.since, s.hue, s.size, s.ship.cost, s.ship.free, s.ship.days, s.policy.ret, s.policy.war, s.resp, s.replyH, s.verified, s.aov || 0,
      s.dims.quality, s.dims.delivery, s.dims.packaging, s.dims.support, s.dims.returns, s.dims.price));

    const iProd = db.prepare('INSERT INTO products (id,name,short_name,brand,category_id,base_price,hue,icon,specs,image_url) VALUES (?,?,?,?,?,?,?,?,?,?)');
    const iOff = db.prepare('INSERT INTO offers (id,shop_id,product_id,price,ship_cost,days,stock_label,in_stock) VALUES (?,?,?,?,?,?,?,1)');
    const iSnap = db.prepare('INSERT INTO price_snapshots (product_id,date,min_total) VALUES (?,?,?)');
    raw.products.forEach(p => {
      iProd.run(p.id, p.name, p.short, p.brand, p.cat, p.base, p.h, p.icon, JSON.stringify(p.specs), '/img/p/' + p.id + '.svg');
      p.offers.forEach(o => iOff.run(o.id, o.shop, p.id, o.price, o.ship, o.days, o.stock));
      p.hist.forEach((v, i) => iSnap.run(p.id, day(now - (89 - i) * DAY), v));
    });
    db.exec('INSERT OR IGNORE INTO shop_categories (shop_id,category_id) SELECT DISTINCT o.shop_id, p.category_id FROM offers o JOIN products p ON p.id=o.product_id');

    const iRev = db.prepare('INSERT INTO reviews (id,shop_id,product_id,author_name,rating,body,verified,status,flagged,flag_reason,helpful,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    const iTop = db.prepare('INSERT INTO review_topics (review_id,topic,positive) VALUES (?,?,?)');
    const iRep = db.prepare('INSERT INTO review_replies (review_id,shop_id,body,reply_hours,created_at) VALUES (?,?,?,?,?)');
    raw.reviews.forEach(r => {
      const id = parseInt(r.id.slice(1), 10), created = now - r.days * DAY - ((id * 7) % 20) * 36e5;
      iRev.run(id, r.shop, r.prod, r.author, r.rating, r.text, r.verified ? 1 : 0, 'published', r.flag ? 1 : 0, r.flag ? r.flagWhy : null, r.helpful, iso(created));
      r.topics.forEach(t => iTop.run(id, t.t, t.pos ? 1 : 0));
      if (r.reply) iRep.run(id, r.shop, r.reply, r.replyH, iso(created + r.replyH * 36e5));
    });

    const iWk = db.prepare('INSERT INTO shop_weekly_metrics (shop_id,week_start,impressions,clicks,orders) VALUES (?,?,?,?,?)');
    const iHeat = db.prepare('INSERT INTO shop_hour_heat (shop_id,dow,block,intensity) VALUES (?,?,?,?)');
    for (const [sid, m] of Object.entries(raw.metrics)) {
      m.wk.forEach((w, i) => iWk.run(sid, day(now - (11 - i) * 7 * DAY), w.imp, w.clk, w.ord));
      m.heat.forEach((row, d) => row.forEach((v, b) => iHeat.run(sid, d, b, v)));
    }

    const iUser = db.prepare('INSERT INTO users (email,password_hash,name,role,shop_id) VALUES (?,?,?,?,?)');
    accounts.forEach(a => iUser.run(a.email, a.hash, a.name, a.role, a.shop));
  });

  const counts = {};
  for (const t of ['categories', 'shops', 'products', 'offers', 'reviews', 'review_topics', 'review_replies', 'price_snapshots', 'shop_weekly_metrics', 'users'])
    counts[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
  log('Seeded:', JSON.stringify(counts));
  return { counts, accounts };
}

module.exports = { seed };

if (require.main === module) {
  const db = open(cfg.dbPath);
  seed(db, { force: process.argv.includes('--force'), users: !process.argv.includes('--no-users') }).then(res => {
    if (res && res.accounts.length) {
      const lines = res.accounts.map(a => `${a.role.padEnd(8)} ${a.email.padEnd(30)} ${a.pw}`);
      console.log('\nInitial accounts (shown once; change them after first login):\n' + lines.join('\n'));
      const f = path.join(path.dirname(cfg.dbPath), 'initial-credentials.txt');
      fs.writeFileSync(f, lines.join('\n') + '\n', { mode: 0o600 });
      console.log('\nSaved to ' + f + ' (delete it after storing the passwords safely).');
    }
  }).catch(e => { console.error(e); process.exit(1); });
}
