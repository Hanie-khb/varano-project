'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { tx } = require('./db');
const { hashPassword, verifyPassword, sha256, newToken } = require('./auth');
const { generatePlan } = require('./ai');

const DAY = 864e5;
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (m = 'درخواست نامعتبر است') => new HttpError(400, m);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function createApp(db, cfg) {
  /* ---------- helpers ---------- */
  let version = 0; const bump = () => { version++; };
  const q = sql => db.prepare(sql);
  const today = () => new Date().toISOString().slice(0, 10);
  const salt = process.env.IP_SALT || 'varano';
  const hashIp = ip => sha256(salt + ip).slice(0, 24);

  const hits = new Map();
  function limit(key, max, ms) {
    const now = Date.now(); let h = hits.get(key);
    if (!h || h.reset < now) h = { n: 0, reset: now + ms };
    h.n++; hits.set(key, h);
    if (h.n > max) throw new HttpError(429, 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.');
  }
  setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (v.reset < n) hits.delete(k); }, 60000).unref();

  const str = (v, min, max, what = 'مقدار') => {
    if (typeof v !== 'string') throw bad(`${what} نامعتبر است`);
    const s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
    if (s.length < min || s.length > max) throw bad(`${what} باید بین ${min} تا ${max} نویسه باشد`);
    return s;
  };
  const int = (v, min, max, what = 'عدد') => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    if (!Number.isInteger(n) || n < min || n > max) throw bad(`${what} نامعتبر است`);
    return n;
  };
  const audit = (user, action, entity, id, meta) => q('INSERT INTO audit_log (user_id,action,entity,entity_id,meta) VALUES (?,?,?,?,?)').run(user ? user.id : null, action, entity || null, id == null ? null : String(id), meta ? JSON.stringify(meta) : null);

  function clientIp(req) {
    if (cfg.trustProxy) { const f = req.headers['x-forwarded-for']; if (f) return String(f).split(',')[0].trim(); }
    return req.socket.remoteAddress || '0.0.0.0';
  }
  const isSecure = req => cfg.production || (cfg.trustProxy && req.headers['x-forwarded-proto'] === 'https');

  function cookies(req) {
    const o = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
    return o;
  }
  function currentUser(req) {
    const t = cookies(req).vsid; if (!t) return null;
    const row = q(`SELECT u.id,u.email,u.name,u.role,u.shop_id AS shopId FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.id=? AND s.expires_at>? AND u.active=1`).get(sha256(t), new Date().toISOString());
    return row || null;
  }
  const needUser = ctx => { if (!ctx.user) throw new HttpError(401, 'ابتدا وارد شوید'); return ctx.user; };
  function shopAccess(ctx, shopId) {
    const u = needUser(ctx);
    if (typeof shopId !== 'string' || !q('SELECT 1 FROM shops WHERE id=?').get(shopId)) throw bad('فروشگاه نامعتبر است');
    if (u.role !== 'admin' && u.shopId !== shopId) throw new HttpError(403, 'دسترسی به این فروشگاه ندارید');
    return shopId;
  }
  const needAdmin = ctx => { const u = needUser(ctx); if (u.role !== 'admin') throw new HttpError(403, 'فقط مدیر ورانو'); return u; };

  /* ---------- data shaping (DB -> client "raw" shape) ---------- */
  const shopOut = s => ({ id: s.id, name: s.name, tag: s.tagline, city: s.city, since: s.since_year, hue: s.hue, size: s.traffic_weight, aov: s.aov, url: s.website_url,
    dims: { quality: s.dim_quality, delivery: s.dim_delivery, packaging: s.dim_packaging, support: s.dim_support, returns: s.dim_returns, price: s.dim_price },
    ship: { cost: s.ship_cost, free: s.free_ship_over, days: s.base_days }, policy: { ret: s.return_days, war: s.warranty || '' },
    verified: s.verified_rate, resp: s.resp_rate, replyH: s.reply_hours });

  function metricsFor(shopId) {
    const rows = q('SELECT impressions imp, clicks clk, orders ord FROM shop_weekly_metrics WHERE shop_id=? ORDER BY week_start DESC LIMIT 12').all(shopId).reverse();
    while (rows.length && rows.length < 12) rows.unshift({ ...rows[0] });
    const heat = [...Array(7)].map(() => Array(12).fill(.1));
    q('SELECT dow,block,intensity FROM shop_hour_heat WHERE shop_id=?').all(shopId).forEach(h => { heat[h.dow][h.block] = h.intensity; });
    return { wk: rows.length ? rows : Array(12).fill({ imp: 0, clk: 0, ord: 0 }).map(x => ({ ...x })), heat };
  }

  function buildBootstrap() {
    const now = Date.now(), since = new Date(now - 90 * DAY).toISOString();
    const categories = q('SELECT id,name,icon FROM categories ORDER BY sort').all();
    const shops = q("SELECT * FROM shops WHERE status='active' ORDER BY id").all().map(shopOut);
    const ok = new Set(shops.map(s => s.id));
    const offersBy = {};
    q("SELECT o.* FROM offers o JOIN shops s ON s.id=o.shop_id WHERE o.in_stock=1 AND s.status='active' ORDER BY o.id").all()
      .forEach(o => (offersBy[o.product_id] = offersBy[o.product_id] || []).push({ id: o.id, shop: o.shop_id, price: o.price, ship: o.ship_cost, days: o.days, stock: o.stock_label, url: o.url }));
    const snaps = {};
    q('SELECT product_id,date,min_total FROM price_snapshots WHERE date>=? ORDER BY date').all(new Date(now - 29 * DAY).toISOString().slice(0, 10))
      .forEach(r => (snaps[r.product_id] = snaps[r.product_id] || {})[r.date] = r.min_total);
    const products = q("SELECT * FROM products WHERE status='active' ORDER BY rowid").all().filter(p => (offersBy[p.id] || []).length).map(p => {
      const offers = offersBy[p.id], cur = Math.min(...offers.map(o => o.price + o.ship)), m = snaps[p.id] || {};
      const vals = []; let last = null;
      for (let i = 0; i < 30; i++) { const d = new Date(now - (29 - i) * DAY).toISOString().slice(0, 10); if (m[d] != null) last = m[d]; vals.push(last); }
      const first = vals.find(v => v != null) ?? cur;
      const hist = vals.map(v => v ?? first); hist[29] = cur;
      return { id: p.id, name: p.name, short: p.short_name, brand: p.brand, cat: p.category_id, base: p.base_price, h: p.hue, icon: p.icon, specs: JSON.parse(p.specs || '[]'), offers, hist };
    });
    const pids = new Set(products.map(p => p.id));
    const topics = {};
    q("SELECT t.review_id,t.topic,t.positive FROM review_topics t JOIN reviews r ON r.id=t.review_id WHERE r.status='published' AND r.created_at>=?").all(since)
      .forEach(t => (topics[t.review_id] = topics[t.review_id] || []).push({ t: t.topic, pos: !!t.positive }));
    const reviews = q(`SELECT r.*, rp.body reply_body, rp.reply_hours FROM reviews r LEFT JOIN review_replies rp ON rp.review_id=r.id
      WHERE r.status='published' AND r.created_at>=? ORDER BY r.created_at DESC`).all(since)
      .filter(r => ok.has(r.shop_id) && pids.has(r.product_id))
      .map(r => ({ id: 'r' + r.id, shop: r.shop_id, prod: r.product_id, days: Math.max(0, Math.floor((now - Date.parse(r.created_at)) / DAY)), author: r.author_name, flag: !!r.flagged, flagWhy: r.flag_reason || '',
        verified: !!r.verified, helpful: r.helpful, topics: topics[r.id] || [], text: r.body, rating: r.rating, reply: r.reply_body || null, replyH: Math.round(r.reply_hours || 0) }));
    const metrics = cfg.demoMode ? Object.fromEntries(shops.map(s => [s.id, metricsFor(s.id)])) : undefined;
    return { meta: { demo: cfg.demoMode, offline: false, siteName: 'ورانو', now }, categories, shops, products, reviews, metrics };
  }
  let cache = { v: -1, raw: null, gz: null, etag: '' };
  function bootstrap() {
    if (cache.v !== version || Date.now() - cache.t > 60000) {
      const raw = Buffer.from(JSON.stringify(buildBootstrap()));
      cache = { v: version, t: Date.now(), raw, gz: zlib.gzipSync(raw), etag: '"' + sha256(raw).slice(0, 20) + '"' };
    }
    return cache;
  }

  function refreshSnapshot(pid) {
    const r = q(`SELECT MIN(o.price+o.ship_cost) m FROM offers o JOIN shops s ON s.id=o.shop_id WHERE o.product_id=? AND o.in_stock=1 AND s.status='active'`).get(pid);
    if (r && r.m) q('INSERT INTO price_snapshots (product_id,date,min_total) VALUES (?,?,?) ON CONFLICT(product_id,date) DO UPDATE SET min_total=excluded.min_total').run(pid, today(), r.m);
  }

  /* ---------- routes ---------- */
  const routes = [];
  const R = (method, re, fn) => routes.push([method, re, fn]);

  R('GET', /^\/api\/health$/, () => ({ ok: true, demo: cfg.demoMode, time: new Date().toISOString() }));

  // ----- auth
  R('GET', /^\/api\/auth\/me$/, ctx => ({ user: ctx.user }));
  R('POST', /^\/api\/auth\/login$/, async ctx => {
    limit('login:' + ctx.ip, 20, 600000);
    const email = str(ctx.body.email, 3, 120, 'ایمیل').toLowerCase(), pw = str(ctx.body.password, 1, 200, 'رمز عبور');
    limit('loginE:' + email, 6, 600000);
    const u = q('SELECT * FROM users WHERE email=? AND active=1').get(email);
    const okPw = u ? await verifyPassword(pw, u.password_hash) : (await verifyPassword(pw, 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64')), false);
    if (!u || !okPw) throw new HttpError(401, 'ایمیل یا رمز عبور نادرست است');
    const token = newToken(), exp = new Date(Date.now() + cfg.sessionDays * DAY).toISOString();
    q('DELETE FROM sessions WHERE expires_at<?').run(new Date().toISOString());
    q('INSERT INTO sessions (id,user_id,expires_at,ip,user_agent) VALUES (?,?,?,?,?)').run(sha256(token), u.id, exp, hashIp(ctx.ip), String(ctx.req.headers['user-agent'] || '').slice(0, 200));
    q('UPDATE users SET last_login_at=? WHERE id=?').run(new Date().toISOString(), u.id);
    audit(u, 'login', 'user', u.id);
    ctx.setCookie = `vsid=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${cfg.sessionDays * 86400}${isSecure(ctx.req) ? '; Secure' : ''}`;
    return { user: { id: u.id, email: u.email, name: u.name, role: u.role, shopId: u.shop_id } };
  });
  R('POST', /^\/api\/auth\/logout$/, ctx => {
    const t = cookies(ctx.req).vsid; if (t) q('DELETE FROM sessions WHERE id=?').run(sha256(t));
    ctx.setCookie = `vsid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecure(ctx.req) ? '; Secure' : ''}`;
    return { ok: true };
  });
  R('POST', /^\/api\/auth\/password$/, async ctx => {
    const u = needUser(ctx); limit('pw:' + u.id, 8, 600000);
    const cur = str(ctx.body.current, 1, 200, 'رمز فعلی'), next = str(ctx.body.next, 10, 200, 'رمز جدید');
    const row = q('SELECT password_hash FROM users WHERE id=?').get(u.id);
    if (!(await verifyPassword(cur, row.password_hash))) throw new HttpError(403, 'رمز فعلی نادرست است');
    q('UPDATE users SET password_hash=? WHERE id=?').run(await hashPassword(next), u.id);
    const keep = sha256(cookies(ctx.req).vsid || '');
    q('DELETE FROM sessions WHERE user_id=? AND id<>?').run(u.id, keep);
    audit(u, 'password_change', 'user', u.id);
    return { ok: true };
  });

  // ----- public data
  R('GET', /^\/api\/bootstrap$/, ctx => { ctx.raw = bootstrap(); return null; });

  R('POST', /^\/api\/alerts$/, ctx => {
    limit('pub:' + ctx.ip, 40, 600000);
    const pid = str(ctx.body.productId, 1, 40), email = str(ctx.body.email, 5, 120, 'ایمیل').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('ایمیل نامعتبر است');
    const target = int(ctx.body.targetTotal, 1000, 1e10, 'قیمت هدف');
    if (!q('SELECT 1 FROM products WHERE id=?').get(pid)) throw bad('کالا پیدا نشد');
    q(`INSERT INTO price_alerts (product_id,email,target_total) VALUES (?,?,?)
       ON CONFLICT(product_id,email) DO UPDATE SET target_total=excluded.target_total, active=1, triggered_at=NULL`).run(pid, email, target);
    return { ok: true };
  });

  R('POST', /^\/api\/click$/, ctx => {
    limit('click:' + ctx.ip, 200, 600000);
    const id = int(ctx.body.offerId, 1, 1e9, 'پیشنهاد');
    const o = q('SELECT o.id,o.shop_id,o.product_id,o.url,s.website_url FROM offers o JOIN shops s ON s.id=o.shop_id WHERE o.id=?').get(id);
    if (!o) throw new HttpError(404, 'پیشنهاد پیدا نشد');
    q('INSERT INTO outbound_clicks (offer_id,shop_id,product_id,ip_hash) VALUES (?,?,?,?)').run(o.id, o.shop_id, o.product_id, hashIp(ctx.ip));
    return { url: o.url || o.website_url || null };
  });

  R('POST', /^\/api\/reviews$/, ctx => {
    limit('rev:' + ctx.ip, 6, 600000);
    const b = ctx.body;
    if (b.website) return { ok: true, status: 'pending' };                       // honeypot
    const shopId = str(b.shopId, 1, 40), pid = str(b.productId, 1, 40);
    if (!q('SELECT 1 FROM offers WHERE shop_id=? AND product_id=?').get(shopId, pid)) throw bad('این فروشگاه این کالا را ندارد');
    const rating = int(b.rating, 1, 5, 'امتیاز'), text = str(b.text, 10, 1200, 'متن نظر'), name = str(b.authorName, 2, 40, 'نام');
    const status = cfg.autoPublishReviews ? 'published' : 'pending';
    const topics = b.topics && typeof b.topics === 'object' ? b.topics : {};
    const id = tx(db, () => {
      const r = q('INSERT INTO reviews (shop_id,product_id,author_name,rating,body,verified,status,ip_hash) VALUES (?,?,?,?,?,0,?,?)').run(shopId, pid, name, rating, text, status, hashIp(ctx.ip));
      for (const t of ['quality', 'delivery', 'packaging', 'support', 'returns', 'price'])
        if (topics[t] === 1 || topics[t] === 0) q('INSERT INTO review_topics (review_id,topic,positive) VALUES (?,?,?)').run(r.lastInsertRowid, t, topics[t]);
      return Number(r.lastInsertRowid);
    });
    if (status === 'published') bump();
    return { ok: true, id, status };
  });

  // ----- shop manager
  R('GET', /^\/api\/admin\/metrics$/, ctx => metricsFor(shopAccess(ctx, ctx.url.searchParams.get('shopId'))));

  R('POST', /^\/api\/admin\/reviews\/(\d+)\/reply$/, ctx => {
    const u = needUser(ctx), rid = +ctx.params[0];
    const r = q("SELECT id,shop_id,created_at FROM reviews WHERE id=? AND status='published'").get(rid);
    if (!r) throw new HttpError(404, 'نظر پیدا نشد');
    shopAccess(ctx, r.shop_id);
    if (q('SELECT 1 FROM review_replies WHERE review_id=?').get(rid)) throw new HttpError(409, 'به این نظر قبلاً پاسخ داده شده است');
    const text = str(ctx.body.text, 2, 1000, 'متن پاسخ'), hours = Math.max(1, Math.round((Date.now() - Date.parse(r.created_at)) / 36e5));
    q('INSERT INTO review_replies (review_id,shop_id,user_id,body,reply_hours) VALUES (?,?,?,?,?)').run(rid, r.shop_id, u.id, text, hours);
    audit(u, 'review_reply', 'review', rid); bump();
    return { ok: true };
  });
  R('POST', /^\/api\/admin\/reviews\/(\d+)\/dispute$/, ctx => {
    const u = needUser(ctx), rid = +ctx.params[0];
    const r = q('SELECT id,shop_id FROM reviews WHERE id=?').get(rid);
    if (!r) throw new HttpError(404, 'نظر پیدا نشد');
    shopAccess(ctx, r.shop_id);
    q('INSERT OR IGNORE INTO review_disputes (review_id,shop_id,user_id,reason) VALUES (?,?,?,?)').run(rid, r.shop_id, u.id, str(ctx.body.reason || 'اعتراض مدیر فروشگاه', 2, 500));
    audit(u, 'review_dispute', 'review', rid);
    return { ok: true };
  });

  R('GET', /^\/api\/admin\/plan\/steps$/, ctx => {
    const sid = shopAccess(ctx, ctx.url.searchParams.get('shopId')), steps = {};
    q('SELECT step_key FROM plan_steps WHERE shop_id=? AND done=1').all(sid).forEach(r => { steps[r.step_key] = true; });
    return { steps };
  });
  R('PUT', /^\/api\/admin\/plan\/steps$/, ctx => {
    const u = needUser(ctx), sid = shopAccess(ctx, ctx.body.shopId), key = str(ctx.body.key, 1, 120);
    if (!/^[\w:\-]+$/.test(key)) throw bad('کلید نامعتبر است');
    q(`INSERT INTO plan_steps (shop_id,step_key,done,user_id,updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(shop_id,step_key) DO UPDATE SET done=excluded.done,user_id=excluded.user_id,updated_at=excluded.updated_at`).run(sid, key, ctx.body.done ? 1 : 0, u.id, new Date().toISOString());
    return { ok: true };
  });
  R('GET', /^\/api\/admin\/plan\/latest$/, ctx => {
    const sid = shopAccess(ctx, ctx.url.searchParams.get('shopId'));
    const r = q('SELECT payload,source,model,created_at FROM ai_plans WHERE shop_id=? ORDER BY id DESC LIMIT 1').get(sid);
    return r ? { items: JSON.parse(r.payload), source: r.source, model: r.model, at: r.created_at } : { items: null };
  });
  R('POST', /^\/api\/admin\/plan\/generate$/, async ctx => {
    const u = needUser(ctx), sid = shopAccess(ctx, ctx.body.shopId);
    limit('ai:' + u.id, 6, 3600000);
    const context = ctx.body.context;
    if (!context || typeof context !== 'object' || JSON.stringify(context).length > 20000) throw bad('داده تحلیل نامعتبر است');
    try {
      const out = await generatePlan(cfg, context);
      q('INSERT INTO ai_plans (shop_id,source,model,payload) VALUES (?,?,?,?)').run(sid, 'claude', out.model, JSON.stringify(out.items));
      audit(u, 'plan_generate', 'shop', sid);
      return { items: out.items, source: 'claude', model: out.model };
    } catch (e) {
      if (e.code === 'no_key') throw new HttpError(503, 'اتصال هوش مصنوعی تنظیم نشده است');
      console.error('[ai]', e.message); throw new HttpError(502, 'تحلیل هوش مصنوعی ناموفق بود؛ دوباره تلاش کنید.');
    }
  });

  R('PUT', /^\/api\/admin\/offers\/(\d+)$/, ctx => {
    const u = needUser(ctx), id = +ctx.params[0];
    const o = q('SELECT o.*, s.ship_cost AS s_ship, s.free_ship_over AS s_free FROM offers o JOIN shops s ON s.id=o.shop_id WHERE o.id=?').get(id);
    if (!o) throw new HttpError(404, 'پیشنهاد پیدا نشد');
    shopAccess(ctx, o.shop_id);
    const price = int(ctx.body.price, 1000, 1e10, 'قیمت'), days = int(ctx.body.days, 0, 30, 'روز ارسال');
    const label = str(ctx.body.stockLabel ?? o.stock_label, 1, 40, 'وضعیت موجودی'), inStock = ctx.body.inStock === false || ctx.body.inStock === 0 ? 0 : 1;
    const ship = price >= o.s_free ? 0 : o.s_ship;
    tx(db, () => {
      q("UPDATE offers SET price=?,ship_cost=?,days=?,stock_label=?,in_stock=?,updated_at=? WHERE id=?").run(price, ship, days, label, inStock, new Date().toISOString(), id);
      if (price !== o.price || ship !== o.ship_cost) q('INSERT INTO offer_price_log (offer_id,price,ship_cost,user_id) VALUES (?,?,?,?)').run(id, price, ship, u.id);
      refreshSnapshot(o.product_id); audit(u, 'offer_update', 'offer', id, { price, days, inStock });
    });
    bump();
    return { ok: true, offer: { id, price, ship, days, stock: label, inStock: !!inStock } };
  });

  R('GET', /^\/api\/admin\/offers$/, ctx => {
    const sid = shopAccess(ctx, ctx.url.searchParams.get('shopId'));
    return { offers: q(`SELECT o.id,o.price,o.ship_cost,o.days,o.in_stock,p.short_name AS name FROM offers o JOIN products p ON p.id=o.product_id WHERE o.shop_id=? ORDER BY o.id`).all(sid) };
  });

  // ----- Varano admin: moderation
  R('GET', /^\/api\/admin\/moderation$/, ctx => {
    needAdmin(ctx);
    const topics = {};
    q("SELECT t.review_id,t.topic,t.positive FROM review_topics t JOIN reviews r ON r.id=t.review_id WHERE r.status='pending'").all()
      .forEach(t => (topics[t.review_id] = topics[t.review_id] || []).push({ t: t.topic, pos: !!t.positive }));
    const pending = q(`SELECT r.id,r.author_name,r.rating,r.body,r.created_at,s.name shop,p.short_name product FROM reviews r JOIN shops s ON s.id=r.shop_id JOIN products p ON p.id=r.product_id
      WHERE r.status='pending' ORDER BY r.created_at LIMIT 100`).all().map(r => ({ ...r, topics: topics[r.id] || [] }));
    const disputes = q(`SELECT d.id,d.reason,d.created_at,r.id review_id,r.body,r.rating,r.author_name,r.flagged,s.name shop FROM review_disputes d JOIN reviews r ON r.id=d.review_id JOIN shops s ON s.id=d.shop_id
      WHERE d.status='open' ORDER BY d.created_at LIMIT 100`).all();
    return { pending, disputes };
  });
  R('POST', /^\/api\/admin\/moderation\/reviews\/(\d+)$/, ctx => {
    const u = needAdmin(ctx), id = +ctx.params[0], a = ctx.body.action;
    if (!['approve', 'reject', 'flag'].includes(a)) throw bad('عملیات نامعتبر است');
    if (!q('SELECT 1 FROM reviews WHERE id=?').get(id)) throw new HttpError(404, 'نظر پیدا نشد');
    if (a === 'approve') q("UPDATE reviews SET status='published' WHERE id=?").run(id);
    if (a === 'reject') q("UPDATE reviews SET status='rejected' WHERE id=?").run(id);
    if (a === 'flag') q("UPDATE reviews SET status='published', flagged=1, flag_reason=? WHERE id=?").run(str(ctx.body.reason || 'نظر مشکوک', 2, 200), id);
    audit(u, 'moderate_' + a, 'review', id); bump();
    return { ok: true };
  });
  R('POST', /^\/api\/admin\/moderation\/disputes\/(\d+)$/, ctx => {
    const u = needAdmin(ctx), id = +ctx.params[0], a = ctx.body.action;
    if (!['accept', 'reject'].includes(a)) throw bad('عملیات نامعتبر است');
    const d = q("SELECT * FROM review_disputes WHERE id=? AND status='open'").get(id);
    if (!d) throw new HttpError(404, 'اعتراض پیدا نشد');
    tx(db, () => {
      q('UPDATE review_disputes SET status=? WHERE id=?').run(a === 'accept' ? 'accepted' : 'rejected', id);
      if (a === 'accept') q('UPDATE reviews SET flagged=1, flag_reason=? WHERE id=?').run('اعتراض فروشگاه پذیرفته شد', d.review_id);
    });
    audit(u, 'dispute_' + a, 'dispute', id); bump();
    return { ok: true };
  });

  /* ---------- static files ---------- */
  const files = new Map();
  function loadStatic(rel) {
    const abs = path.join(cfg.webDir, rel);
    if (!abs.startsWith(cfg.webDir + path.sep) && abs !== cfg.webDir) return null;
    let st; try { st = fs.statSync(abs); } catch { return null; }
    if (!st.isFile()) return null;
    const c = files.get(abs);
    if (c && c.mtime === st.mtimeMs) return c;
    const buf = fs.readFileSync(abs), type = MIME[path.extname(abs)] || 'application/octet-stream';
    const e = { buf, type, mtime: st.mtimeMs, etag: '"' + sha256(buf).slice(0, 20) + '"', gz: /^(text|application\/(json|manifest)|image\/svg)/.test(type) || type.includes('javascript') ? zlib.gzipSync(buf) : null, html: type.startsWith('text/html') };
    files.set(abs, e); return e;
  }

  /* ---------- request handler ---------- */
  function headers(req, extra = {}) {
    const h = {
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      ...extra
    };
    if (isSecure(req)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    return h;
  }
  function send(req, res, status, body, type, extra = {}, gz = null) {
    const h = headers(req, { 'Content-Type': type, ...extra });
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    if (gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { h['Content-Encoding'] = 'gzip'; h['Vary'] = 'Accept-Encoding'; h['Content-Length'] = gz.length; res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : gz); return; }
    h['Content-Length'] = buf.length; res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : buf);
  }
  const sendJson = (req, res, status, obj, extra) => send(req, res, status, JSON.stringify(obj), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store', ...extra });

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > 100 * 1024) { reject(new HttpError(413, 'حجم درخواست زیاد است')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        if (!n) return resolve({});
        try { const j = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(j && typeof j === 'object' && !Array.isArray(j) ? j : {}); }
        catch { reject(bad('JSON نامعتبر است')); }
      });
      req.on('error', reject);
    });
  }

  return async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://x');
      const p = decodeURIComponent(url.pathname);
      if (p.startsWith('/api/')) {
        const route = routes.find(r => r[0] === req.method && r[1].test(p)) || (req.method === 'HEAD' ? routes.find(r => r[0] === 'GET' && r[1].test(p)) : null);
        if (!route) {
          if (routes.some(r => r[1].test(p))) throw new HttpError(405, 'متد مجاز نیست');
          throw new HttpError(404, 'مسیر پیدا نشد');
        }
        const ip = clientIp(req), mutating = !['GET', 'HEAD'].includes(req.method);
        if (mutating) {
          const origin = req.headers.origin;
          if (origin) {
            let ok = false; try { const o = new URL(origin); ok = o.host === req.headers.host || (cfg.siteUrl && o.origin === cfg.siteUrl); } catch {}
            if (!ok) throw new HttpError(403, 'منبع درخواست مجاز نیست');
          }
          if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'فقط JSON پذیرفته می‌شود');
        }
        const ctx = { req, res, url, ip, params: route[1].exec(p).slice(1), body: mutating ? await readBody(req) : {}, user: currentUser(req), setCookie: null, raw: null };
        const demoBlock = cfg.demoMode && mutating && p.startsWith('/api/admin/');
        if (demoBlock) throw new HttpError(403, 'در حالت دمو ذخیره‌سازی غیرفعال است');
        const out = await route[2](ctx);
        const extra = ctx.setCookie ? { 'Set-Cookie': ctx.setCookie } : {};
        if (ctx.raw) {
          if (req.headers['if-none-match'] === ctx.raw.etag) { res.writeHead(304, headers(req, { ETag: ctx.raw.etag, 'Cache-Control': 'no-cache' })); return res.end(); }
          return send(req, res, 200, ctx.raw.raw, 'application/json; charset=utf-8', { ETag: ctx.raw.etag, 'Cache-Control': 'no-cache' }, ctx.raw.gz);
        }
        return sendJson(req, res, 200, out, extra);
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'متد مجاز نیست');
      let rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
      let f = loadStatic(rel);
      if (!f && !path.extname(rel)) f = loadStatic('index.html');
      if (!f) throw new HttpError(404, 'صفحه پیدا نشد');
      const cache = f.html ? 'no-cache' : 'public, max-age=300, must-revalidate';
      if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, headers(req, { ETag: f.etag, 'Cache-Control': cache })); return res.end(); }
      return send(req, res, 200, f.buf, f.type, { ETag: f.etag, 'Cache-Control': cache }, f.gz);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error('[error]', req.method, req.url, e);
      if (res.headersSent) return res.destroy();
      if ((req.url || '').startsWith('/api/')) return sendJson(req, res, status, { error: status === 500 ? 'خطای داخلی سرور' : e.message });
      return send(req, res, status, status === 404 ? 'صفحه پیدا نشد' : 'خطا', 'text/plain; charset=utf-8');
    }
  };
}

module.exports = { createApp };
