'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { tx } = require('./db');
const { hashPassword, verifyPassword, sha256, newToken, randomPassword } = require('./auth');
const { generatePlan } = require('./ai');
const { createSeo } = require('./seo');
const { createGateway } = require('./gateway');

const DAY = 864e5, FREE_INVITES = 20;
const SPA_ROUTES = new Set(['', 'home', 'product', 'shop', 'search', 'shops', 'compare', 'basket', 'login', 'register', 'review', 'terms', 'privacy', 'about', 'contact', 'index.html']);
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (m = 'درخواست نامعتبر است') => new HttpError(400, m);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function createApp(db, cfg) {
  /* ---------- helpers ---------- */
  let version = 0; const bump = () => { version++; };
  const q = sql => db.prepare(sql);
  const today = () => new Date().toISOString().slice(0, 10);
  const uploadDir = cfg.uploadDir || path.join(path.dirname(cfg.dbPath), 'uploads');
  const salt = cfg.ipSalt || process.env.IP_SALT || 'varano';
  const hashIp = ip => sha256(salt + ip).slice(0, 24);

  const hits = new Map();
  function limit(key, max, ms) {
    const now = Date.now(); let h = hits.get(key);
    if (!h || h.reset < now) h = { n: 0, reset: now + ms };
    h.n++; hits.set(key, h);
    if (h.n > max) throw new HttpError(429, 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.');
  }
  setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (v.reset < n) hits.delete(k); }, 60000).unref();

  /* Text input. By default HTML characters are refused (< >) and straight double quotes become ” so nothing a user types can break out of
     markup on the client; raw:true is for passwords and tokens only. */
  const str = (v, min, max, what = 'مقدار', raw = false) => {
    if (typeof v !== 'string') throw bad(`${what} نامعتبر است`);
    let s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
    if (!raw) { if (/[<>]/.test(s)) throw bad(`${what} نباید شامل نویسه‌های < یا > باشد`); s = s.replace(/"/g, '”'); }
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
    if (cfg.trustProxy) { const f = req.headers['x-forwarded-for']; if (f) { const L = String(f).split(',').map(x => x.trim()).filter(Boolean); const ip = L[Math.max(0, L.length - (cfg.proxyHops || 1))]; if (ip && /^[\w.:]{2,45}$/.test(ip)) return ip; } }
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
  const canEditProduct = (ctx, p) => { const u = needUser(ctx); if (u.role === 'admin' || (p.created_by_shop && p.created_by_shop === u.shopId)) return u; throw new HttpError(403, 'فقط مدیر ورانو یا فروشگاهی که این کالا را ساخته می‌تواند عکس را تغییر دهد'); };
  const needAdmin = ctx => { const u = needUser(ctx); if (u.role !== 'admin') throw new HttpError(403, 'فقط مدیر ورانو'); return u; };

  /* ---------- data shaping (DB -> client "raw" shape) ---------- */
  const isPro = sid => { const r = q('SELECT plan_id,expires_at FROM subscriptions WHERE shop_id=?').get(sid); return !!(r && r.plan_id !== 'free' && r.expires_at > new Date().toISOString()); };
  const shopOut = s => ({ id: s.id, name: s.name, tag: s.tagline, city: s.city, since: s.since_year, hue: s.hue, size: s.traffic_weight, aov: s.aov, url: s.website_url,
    dims: { quality: s.dim_quality, delivery: s.dim_delivery, packaging: s.dim_packaging, support: s.dim_support, returns: s.dim_returns, price: s.dim_price },
    ship: { cost: s.ship_cost, free: s.free_ship_over, days: s.base_days }, policy: { ret: s.return_days, war: s.warranty || '' },
    verified: s.verified_rate, resp: s.resp_rate, replyH: s.reply_hours, pro: isPro(s.id) });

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
    const shops = q("SELECT * FROM shops WHERE status='active' ORDER BY CAST(substr(id,2) AS INTEGER), id").all().map(shopOut);
    const sc = {}; q('SELECT shop_id, category_id FROM shop_categories ORDER BY category_id').all().forEach(r => (sc[r.shop_id] = sc[r.shop_id] || []).push(r.category_id));
    shops.forEach(s => { s.cats = sc[s.id] || []; });
    const ok = new Set(shops.map(s => s.id));
    const offersBy = {};
    q("SELECT o.* FROM offers o JOIN shops s ON s.id=o.shop_id WHERE o.in_stock=1 AND s.status='active' ORDER BY o.id").all()
      .forEach(o => (offersBy[o.product_id] = offersBy[o.product_id] || []).push({ id: o.id, shop: o.shop_id, price: o.price, ship: o.ship_cost, days: o.days, stock: o.stock_label, url: o.url }));
    const snaps = {};
    q('SELECT product_id,date,min_total FROM price_snapshots WHERE date>=? ORDER BY date').all(new Date(now - 89 * DAY).toISOString().slice(0, 10))
      .forEach(r => (snaps[r.product_id] = snaps[r.product_id] || {})[r.date] = r.min_total);
    const products = q("SELECT * FROM products WHERE status='active' ORDER BY rowid").all().filter(p => (offersBy[p.id] || []).length).map(p => {
      const offers = offersBy[p.id], cur = Math.min(...offers.map(o => o.price + o.ship)), m = snaps[p.id] || {};
      const vals = []; let last = null;
      for (let i = 0; i < 90; i++) { const d = new Date(now - (89 - i) * DAY).toISOString().slice(0, 10); if (m[d] != null) last = m[d]; vals.push(last); }
      const first = vals.find(v => v != null) ?? cur;
      const hist = vals.map(v => v ?? first); hist[89] = cur;
      return { id: p.id, name: p.name, short: p.short_name, brand: p.brand, cat: p.category_id, base: p.base_price, h: p.hue, icon: p.icon, specs: JSON.parse(p.specs || '[]'), img: p.image_url || null, offers, hist };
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
    return { meta: { demo: cfg.demoMode, offline: false, siteName: 'ورانو', contactEmail: cfg.contactEmail, now }, categories, shops, products, reviews, metrics };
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
    const email = str(ctx.body.email, 3, 120, 'ایمیل').toLowerCase(), pw = str(ctx.body.password, 1, 200, 'رمز عبور', true);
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
    const cur = str(ctx.body.current, 1, 200, 'رمز فعلی', true), next = str(ctx.body.next, 10, 200, 'رمز جدید', true);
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
    const topics = b.topics && typeof b.topics === 'object' ? b.topics : {};
    let inv = null;
    if (b.invite) {
      inv = q('SELECT * FROM review_invites WHERE token_hash=?').get(sha256(str(b.invite, 10, 200, 'دعوت‌نامه', true)));
      if (!inv || inv.used_at || inv.expires_at < new Date().toISOString()) throw new HttpError(410, 'این دعوت‌نامه نامعتبر یا استفاده‌شده است');
      if (inv.shop_id !== shopId || inv.product_id !== pid) throw bad('دعوت‌نامه مربوط به این کالا نیست');
    }
    const status = inv || cfg.autoPublishReviews ? 'published' : 'pending';
    const id = tx(db, () => {
      if (inv && q("UPDATE review_invites SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND used_at IS NULL").run(inv.id).changes !== 1) throw new HttpError(410, 'این دعوت‌نامه قبلاً استفاده شده است');
      const r = q('INSERT INTO reviews (shop_id,product_id,author_name,rating,body,verified,status,ip_hash) VALUES (?,?,?,?,?,?,?,?)').run(shopId, pid, name, rating, text, inv ? 1 : 0, status, hashIp(ctx.ip));
      if (inv) q('UPDATE review_invites SET review_id=? WHERE id=?').run(r.lastInsertRowid, inv.id);
      for (const t of ['quality', 'delivery', 'packaging', 'support', 'returns', 'price'])
        if (topics[t] === 1 || topics[t] === 0) q('INSERT INTO review_topics (review_id,topic,positive) VALUES (?,?,?)').run(r.lastInsertRowid, t, topics[t]);
      return Number(r.lastInsertRowid);
    });
    if (status === 'published') bump();
    return { ok: true, id, status };
  });

  // ----- review invitations
  R('GET', /^\/api\/invites\/([\w-]{10,200})$/, ctx => {
    limit('inv:' + ctx.ip, 60, 600000);
    const i = q(`SELECT i.shop_id,i.product_id,i.used_at,i.expires_at,s.name shop,p.name product FROM review_invites i
      JOIN shops s ON s.id=i.shop_id JOIN products p ON p.id=i.product_id WHERE i.token_hash=?`).get(sha256(ctx.params[0]));
    if (!i) throw new HttpError(404, 'دعوت‌نامه پیدا نشد');
    if (i.used_at) throw new HttpError(410, 'این دعوت‌نامه قبلاً استفاده شده است');
    if (i.expires_at < new Date().toISOString()) throw new HttpError(410, 'مهلت این دعوت‌نامه تمام شده است');
    return { shopId: i.shop_id, productId: i.product_id, shop: i.shop, product: i.product };
  });
  R('POST', /^\/api\/admin\/invites$/, ctx => {
    const u = needUser(ctx), shopId = shopAccess(ctx, ctx.body.shopId), pid = str(ctx.body.productId, 1, 40, 'کالا');
    if (!q('SELECT 1 FROM offers WHERE shop_id=? AND product_id=?').get(shopId, pid)) throw bad('این فروشگاه این کالا را ندارد');
    const count = int(ctx.body.count || 1, 1, 20, 'تعداد'), days = int(ctx.body.days || 30, 1, 90, 'مهلت');
    if (!isPro(shopId)) { const used = q('SELECT COUNT(*) n FROM review_invites WHERE shop_id=? AND created_at>=?').get(shopId, new Date(Date.now() - 30 * DAY).toISOString()).n; if (used + count > FREE_INVITES) throw new HttpError(402, `پلن رایگان تا ${FREE_INVITES} لینک دعوت در ماه دارد (${used} استفاده شده). برای نامحدود، به پلن حرفه‌ای ارتقا دهید.`); }
    const labels = Array.isArray(ctx.body.labels) ? ctx.body.labels : [];
    const exp = new Date(Date.now() + days * DAY).toISOString();
    const out = [];
    for (let k = 0; k < count; k++) {
      const t = newToken(), label = typeof labels[k] === 'string' ? labels[k].slice(0, 40) : null;
      q('INSERT INTO review_invites (shop_id,product_id,token_hash,label,created_by,expires_at) VALUES (?,?,?,?,?,?)').run(shopId, pid, sha256(t), label, u.id, exp);
      out.push({ token: t, label });
    }
    return { invites: out, expiresAt: exp };
  });
  R('GET', /^\/api\/admin\/invites$/, ctx => {
    const shopId = shopAccess(ctx, ctx.url.searchParams.get('shopId'));
    const rows = q(`SELECT i.id,i.product_id,p.name product,i.label,i.created_at,i.expires_at,i.used_at,i.review_id FROM review_invites i
      JOIN products p ON p.id=i.product_id WHERE i.shop_id=? ORDER BY i.id DESC LIMIT 200`).all(shopId);
    const now = new Date().toISOString();
    return { invites: rows.map(r => ({ id: r.id, productId: r.product_id, product: r.product, label: r.label, createdAt: r.created_at, expiresAt: r.expires_at,
      status: r.used_at ? 'used' : r.expires_at < now ? 'expired' : 'open' })) };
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
    if (u.role !== 'admin' && !isPro(sid)) throw new HttpError(402, 'تحلیل با هوش مصنوعی ویژهٔ پلن حرفه‌ای است. از بخش «اشتراک و پرداخت» ارتقا دهید.');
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
    const ship = o.s_free > 0 && price >= o.s_free ? 0 : o.s_ship;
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
    return {
      offers: q(`SELECT o.id,o.product_id,o.price,o.ship_cost,o.days,o.in_stock,p.short_name AS name,p.image_url AS img,(p.created_by_shop=o.shop_id) AS mine FROM offers o JOIN products p ON p.id=o.product_id WHERE o.shop_id=? ORDER BY o.id`).all(sid),
      available: q(`SELECT id, short_name AS name FROM products WHERE status='active' AND id NOT IN (SELECT product_id FROM offers WHERE shop_id=?) ORDER BY rowid`).all(sid)
    };
  });
  // a shop lists an existing catalogue product with its own price
  R('POST', /^\/api\/admin\/offers$/, ctx => {
    const u = needUser(ctx), sid = shopAccess(ctx, ctx.body.shopId), pid = str(ctx.body.productId, 1, 40, 'کالا');
    if (!q("SELECT 1 FROM products WHERE id=? AND status='active'").get(pid)) throw bad('کالا پیدا نشد');
    if (q('SELECT 1 FROM offers WHERE shop_id=? AND product_id=?').get(sid, pid)) throw new HttpError(409, 'این کالا قبلاً برای فروشگاه شما ثبت شده است');
    const price = int(ctx.body.price, 1000, 1e10, 'قیمت'), days = int(ctx.body.days, 0, 30, 'روز ارسال');
    const sh = q('SELECT ship_cost,free_ship_over FROM shops WHERE id=?').get(sid), ship = price >= sh.free_ship_over && sh.free_ship_over > 0 ? 0 : sh.ship_cost;
    const id = tx(db, () => {
      const r = q('INSERT INTO offers (shop_id,product_id,price,ship_cost,days) VALUES (?,?,?,?,?)').run(sid, pid, price, ship, days);
      q('INSERT INTO offer_price_log (offer_id,price,ship_cost,user_id) VALUES (?,?,?,?)').run(r.lastInsertRowid, price, ship, u.id);
      q('INSERT OR IGNORE INTO shop_categories (shop_id,category_id) SELECT ?, category_id FROM products WHERE id=?').run(sid, pid);
      refreshSnapshot(pid); audit(u, 'offer_create', 'offer', r.lastInsertRowid, { pid, price });
      return Number(r.lastInsertRowid);
    });
    bump();
    return { ok: true, id };
  });

  // a shop creates its OWN new product (goes live with the shop's first offer) and can then upload its photo
  R('POST', /^\/api\/admin\/shop-products$/, ctx => {
    const u = needUser(ctx), sid = shopAccess(ctx, ctx.body.shopId), b = ctx.body;
    limit('newprod:' + sid, 20, 86400000);
    const name = str(b.name, 3, 120, 'نام کالا'), short = str(b.short, 2, 40, 'نام کوتاه'), brand = b.brand ? str(b.brand, 1, 40, 'برند') : null;
    const cat = q('SELECT id,icon FROM categories WHERE id=?').get(typeof b.categoryId === 'string' ? b.categoryId : '');
    if (!cat) throw bad('دسته‌بندی نامعتبر است');
    const price = int(b.price, 1000, 1e10, 'قیمت'), days = int(b.days ?? 2, 0, 30, 'روز ارسال');
    const specs = (Array.isArray(b.specs) ? b.specs : []).slice(0, 5).map(x => str(x, 1, 60, 'ویژگی'));
    const dup = q("SELECT id,short_name FROM products WHERE lower(short_name)=lower(?) AND lower(coalesce(brand,''))=lower(?)").get(short, brand || '');
    if (dup) throw new HttpError(409, `کالایی با این نام و برند از قبل در ورانو هست («${dup.short_name}»). آن را از بخش «افزودن از فهرست» به فروشگاه خود اضافه کنید.`);
    const sh = q('SELECT ship_cost,free_ship_over FROM shops WHERE id=?').get(sid), ship = sh.free_ship_over > 0 && price >= sh.free_ship_over ? 0 : sh.ship_cost;
    const pid = tx(db, () => {
      const n = q("SELECT MAX(CAST(substr(id,2) AS INTEGER)) m FROM products WHERE id GLOB 'p[0-9]*'").get().m || 0, id = 'p' + (n + 1);
      q('INSERT INTO products (id,name,short_name,brand,category_id,base_price,hue,icon,specs,created_by_shop) VALUES (?,?,?,?,?,?,?,?,?,?)').run(id, name, short, brand, cat.id, price, parseInt(sha256(name).slice(0, 4), 16) % 360, cat.icon, JSON.stringify(specs), sid);
      const r = q('INSERT INTO offers (shop_id,product_id,price,ship_cost,days) VALUES (?,?,?,?,?)').run(sid, id, price, ship, days);
      q('INSERT INTO offer_price_log (offer_id,price,ship_cost,user_id) VALUES (?,?,?,?)').run(r.lastInsertRowid, price, ship, u.id);
      q('INSERT OR IGNORE INTO shop_categories (shop_id,category_id) VALUES (?,?)').run(sid, cat.id);
      refreshSnapshot(id); audit(u, 'shop_product_create', 'product', id, { sid, price });
      return id;
    });
    bump();
    return { ok: true, id: pid };
  });

  // a shop reads/edits its own public profile and shipping policy
  const shopProfile = id => { const s = q('SELECT id,name,tagline,city,website_url,ship_cost,free_ship_over,base_days,return_days,warranty FROM shops WHERE id=?').get(id);
    return { id: s.id, name: s.name, tagline: s.tagline || '', city: s.city || '', websiteUrl: s.website_url || '', shipCost: s.ship_cost, freeShipOver: s.free_ship_over, baseDays: s.base_days, returnDays: s.return_days, warranty: s.warranty || '' }; };
  R('GET', /^\/api\/admin\/shop$/, ctx => ({ shop: shopProfile(shopAccess(ctx, ctx.url.searchParams.get('shopId'))) }));
  R('PUT', /^\/api\/admin\/shop$/, ctx => {
    const u = needUser(ctx), sid = shopAccess(ctx, ctx.body.shopId), b = ctx.body;
    const tagline = str(b.tagline, 5, 80, 'شعار فروشگاه'), city = str(b.city, 2, 40, 'شهر');
    const website = str(b.websiteUrl, 8, 200, 'آدرس سایت');
    if (!/^https?:\/\/[^\s<>"']+\.[^\s<>"']+$/i.test(website)) throw bad('آدرس سایت باید با http:// یا https:// شروع شود');
    const shipCost = int(b.shipCost, 0, 5e6, 'هزینه ارسال'), freeOver = int(b.freeShipOver, 0, 1e9, 'حد ارسال رایگان'), baseDays = int(b.baseDays, 0, 30, 'روز ارسال'), returnDays = int(b.returnDays, 0, 90, 'مهلت مرجوعی');
    const warranty = b.warranty ? str(b.warranty, 1, 60, 'گارانتی') : null;
    tx(db, () => {
      q('UPDATE shops SET tagline=?,city=?,website_url=?,ship_cost=?,free_ship_over=?,base_days=?,return_days=?,warranty=? WHERE id=?').run(tagline, city, website, shipCost, freeOver, baseDays, returnDays, warranty, sid);
      // shipping policy changed: recompute every offer's shipping so totals stay correct
      q('UPDATE offers SET ship_cost = CASE WHEN ? > 0 AND price >= ? THEN 0 ELSE ? END, updated_at=? WHERE shop_id=?').run(freeOver, freeOver, shipCost, new Date().toISOString(), sid);
      for (const r of q('SELECT DISTINCT product_id FROM offers WHERE shop_id=?').all(sid)) refreshSnapshot(r.product_id);
      audit(u, 'shop_update', 'shop', sid);
    });
    bump();
    return { ok: true, shop: shopProfile(sid) };
  });

  // ----- billing: plans, checkout through the (sandbox) gateway, verified callback, invoices
  const gateway = createGateway(db, cfg);
  const siteBase = req => cfg.siteUrl || `${isSecure(req) ? 'https' : 'http'}://${String(req.headers.host || 'localhost').replace(/[^\w.:-]/g, '')}`;
  const planOut = p => ({ id: p.id, name: p.name, price: p.price, days: p.days, features: JSON.parse(p.features) });
  const subOut = sid => { const r = q('SELECT s.plan_id,s.expires_at,p.name FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.shop_id=?').get(sid); const active = !!(r && r.expires_at > new Date().toISOString());
    return r && active ? { planId: r.plan_id, name: r.name, expiresAt: r.expires_at, active: true } : { planId: 'free', name: 'رایگان', expiresAt: null, active: false, expired: !!r }; };
  const payOut = p => ({ id: p.id, plan: p.plan_name || p.plan_id, amount: p.amount, status: p.status, refId: p.ref_id, card: p.card_mask, message: p.message, createdAt: p.created_at, paidAt: p.paid_at, shop: p.shop_name });

  R('GET', /^\/api\/plans$/, () => ({ plans: q('SELECT * FROM plans WHERE active=1 ORDER BY sort').all().map(planOut), sandbox: gateway.mode === 'sandbox' }));
  R('GET', /^\/api\/admin\/billing$/, ctx => {
    const sid = shopAccess(ctx, ctx.url.searchParams.get('shopId'));
    const pays = q('SELECT p.*,pl.name plan_name FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.shop_id=? ORDER BY p.id DESC LIMIT 30').all(sid).map(payOut);
    const invites = q('SELECT COUNT(*) n FROM review_invites WHERE shop_id=? AND created_at>=?').get(sid, new Date(Date.now() - 30 * DAY).toISOString()).n;
    return { subscription: subOut(sid), plans: q('SELECT * FROM plans WHERE active=1 ORDER BY sort').all().map(planOut), payments: pays, sandbox: gateway.mode === 'sandbox', invites: { used: invites, cap: isPro(sid) ? null : FREE_INVITES } };
  });
  R('POST', /^\/api\/admin\/billing\/checkout$/, ctx => {
    const u = needUser(ctx), sid = shopAccess(ctx, ctx.body.shopId);
    limit('checkout:' + sid, 10, 3600000);
    const plan = q('SELECT * FROM plans WHERE id=? AND active=1').get(typeof ctx.body.planId === 'string' ? ctx.body.planId : '');
    if (!plan || plan.price <= 0) throw bad('پلن نامعتبر است');
    const pid = q('INSERT INTO payments (shop_id,plan_id,user_id,amount,provider) VALUES (?,?,?,?,?)').run(sid, plan.id, u.id, plan.price, gateway.mode).lastInsertRowid;
    const g = gateway.request({ amount: plan.price, description: `اشتراک ${plan.name} — ${q('SELECT name FROM shops WHERE id=?').get(sid).name}`, callbackUrl: siteBase(ctx.req) + '/api/payments/callback' });
    q('UPDATE payments SET authority=? WHERE id=?').run(g.authority, pid);
    audit(u, 'checkout', 'payment', pid, { sid, plan: plan.id });
    return { payUrl: g.payUrl, paymentId: Number(pid) };
  });
  /* The gateway sends the shopper back here. Never trust the query string: verify with the gateway, check the amount, activate once. */
  R('GET', /^\/api\/payments\/callback$/, ctx => {
    limit('paycb:' + ctx.ip, 60, 600000);
    const authority = String(ctx.url.searchParams.get('Authority') || '').slice(0, 80), status = ctx.url.searchParams.get('Status');
    const pay = q('SELECT * FROM payments WHERE authority=?').get(authority);
    const to = (flag, id) => { ctx.redirect = `${siteBase(ctx.req)}/?pay=${flag}&p=${id || ''}#admin-billing`; return null; };
    if (!pay) throw new HttpError(404, 'پرداخت پیدا نشد');
    if (pay.status === 'paid') return to('ok', pay.id);                       // callback replayed: nothing to do
    if (pay.status !== 'pending') return to('fail', pay.id);
    if (status !== 'OK') { const why = gateway.verify({ authority, amount: pay.amount }); q("UPDATE payments SET status='failed',message=? WHERE id=? AND status='pending'").run((why && !why.ok && why.message) || 'پرداخت انجام نشد یا لغو شد', pay.id); return to('fail', pay.id); }
    const v = gateway.verify({ authority, amount: pay.amount });
    if (!v.ok) { q("UPDATE payments SET status='failed',message=? WHERE id=? AND status='pending'").run(v.message || 'تأیید پرداخت ناموفق بود', pay.id); return to('fail', pay.id); }
    tx(db, () => {
      if (q("UPDATE payments SET status='paid',ref_id=?,card_mask=?,paid_at=? WHERE id=? AND status='pending'").run(v.refId, v.card, new Date().toISOString(), pay.id).changes !== 1) return;
      const plan = q('SELECT * FROM plans WHERE id=?').get(pay.plan_id), sub = q('SELECT expires_at FROM subscriptions WHERE shop_id=?').get(pay.shop_id), n = new Date().toISOString();
      const start = sub && sub.expires_at > n ? sub.expires_at : n, exp = new Date(Date.parse(start) + plan.days * DAY).toISOString();
      q('INSERT INTO subscriptions (shop_id,plan_id,starts_at,expires_at,payment_id) VALUES (?,?,?,?,?) ON CONFLICT(shop_id) DO UPDATE SET plan_id=excluded.plan_id, expires_at=excluded.expires_at, payment_id=excluded.payment_id').run(pay.shop_id, plan.id, start, exp, pay.id);
      audit(null, 'payment_paid', 'payment', pay.id, { shop: pay.shop_id, plan: plan.id, ref: v.refId });
    });
    bump();
    return to('ok', pay.id);
  });
  R('GET', /^\/api\/admin\/billing\/invoice\/(\d+)$/, ctx => {
    needUser(ctx);
    const p = q('SELECT p.*,pl.name plan_name,s.name shop_name FROM payments p JOIN plans pl ON pl.id=p.plan_id JOIN shops s ON s.id=p.shop_id WHERE p.id=?').get(+ctx.params[0]);
    if (!p) throw new HttpError(404, 'فاکتور پیدا نشد');
    shopAccess(ctx, p.shop_id);
    if (p.status !== 'paid') throw bad('فقط پرداخت‌های موفق فاکتور دارند');
    const E = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), F = n => Number(n).toLocaleString('fa-IR');
    ctx.html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>فاکتور ${F(p.id)}</title><style>body{font-family:Vazirmatn,Tahoma,sans-serif;max-width:640px;margin:30px auto;padding:0 16px;color:#1f1b18}h1{font-size:22px}table{width:100%;border-collapse:collapse;margin-top:14px}td{border:1px solid #ddd;padding:10px}td:first-child{background:#f6f4f1;width:35%;font-weight:700}.note{margin-top:18px;background:#fff4d1;padding:10px 14px;border-radius:10px;font-size:13px}@media print{.note{border:1px solid #999}}</style></head><body>
<h1>فاکتور اشتراک ورانو — شمارهٔ ${F(p.id)}</h1><table>
<tr><td>فروشگاه</td><td>${E(p.shop_name)}</td></tr><tr><td>پلن</td><td>${E(p.plan_name)}</td></tr><tr><td>مبلغ</td><td>${F(p.amount)} تومان</td></tr>
<tr><td>تاریخ پرداخت</td><td>${E(new Date(p.paid_at).toLocaleString('fa-IR'))}</td></tr><tr><td>کد پیگیری</td><td dir="ltr">${E(p.ref_id)}</td></tr><tr><td>کارت</td><td dir="ltr">${E(p.card_mask)}</td></tr></table>
${p.provider === 'sandbox' ? '<div class="note">این فاکتور از درگاه آزمایشی (Sandbox) صادر شده و ارزش مالی یا حقوقی ندارد.</div>' : ''}</body></html>`;
    return null;
  });
  R('GET', /^\/api\/admin\/payments$/, ctx => {
    needAdmin(ctx);
    const rows = q('SELECT p.*,pl.name plan_name,s.name shop_name FROM payments p JOIN plans pl ON pl.id=p.plan_id JOIN shops s ON s.id=p.shop_id ORDER BY p.id DESC LIMIT 200').all().map(payOut);
    const t = q("SELECT COALESCE(SUM(amount),0) total, COUNT(*) n FROM payments WHERE status='paid'").get();
    return { payments: rows, paidTotal: t.total, paidCount: t.n, activeSubs: q("SELECT COUNT(*) n FROM subscriptions WHERE expires_at>?").get(new Date().toISOString()).n, sandbox: gateway.mode === 'sandbox' };
  });

  // ----- shop self-registration (public) + approval (Varano admin)
  const optInt = (v, d, min, max, w) => (v == null || v === '' ? d : int(v, min, max, w));
  R('POST', /^\/api\/shops\/apply$/, ctx => {
    limit('apply:' + ctx.ip, 5, 3600000);
    const b = ctx.body;
    if (b.company) return { ok: true };                                          // honeypot
    const shopName = str(b.shopName, 2, 60, 'نام فروشگاه'), city = str(b.city, 2, 40, 'شهر'), contactName = str(b.contactName, 2, 60, 'نام مسئول');
    const websiteUrl = str(b.websiteUrl, 8, 200, 'آدرس سایت');
    if (!/^https?:\/\/[^\s<>"']+\.[^\s<>"']+$/i.test(websiteUrl)) throw bad('آدرس سایت باید با http:// یا https:// شروع شود');
    const email = str(b.email, 5, 120, 'ایمیل').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('ایمیل نامعتبر است');
    const phone = b.phone ? str(b.phone, 7, 20, 'تلفن') : null;
    if (phone && !/^[0-9+\-\s۰-۹]{7,20}$/.test(phone)) throw bad('تلفن نامعتبر است');
    const known = new Set(q('SELECT id FROM categories').all().map(c => c.id));
    const cats = Array.isArray(b.categories) ? [...new Set(b.categories.filter(c => typeof c === 'string' && known.has(c)))] : [];
    if (!cats.length || cats.length > 4) throw bad('حداقل یک دسته‌بندی انتخاب کنید');
    const description = str(b.description, 10, 500, 'توضیح فروشگاه');
    const shipCost = optInt(b.shipCost, 0, 0, 5e6, 'هزینه ارسال'), freeOver = optInt(b.freeShipOver, 0, 0, 1e9, 'حد ارسال رایگان');
    const baseDays = optInt(b.baseDays, 2, 0, 30, 'روز ارسال'), returnDays = optInt(b.returnDays, 7, 0, 90, 'مهلت مرجوعی');
    const warranty = b.warranty ? str(b.warranty, 1, 60, 'گارانتی') : null;
    if (q('SELECT 1 FROM users WHERE email=?').get(email)) throw new HttpError(409, 'این ایمیل قبلاً در ورانو ثبت شده است');
    if (q("SELECT 1 FROM shop_applications WHERE email=? AND status='pending'").get(email)) throw new HttpError(409, 'درخواست قبلی شما در حال بررسی است');
    const r = q(`INSERT INTO shop_applications (shop_name,website_url,city,contact_name,email,phone,categories,description,ship_cost,free_ship_over,base_days,return_days,warranty,ip_hash)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(shopName, websiteUrl, city, contactName, email, phone, JSON.stringify(cats), description, shipCost, freeOver, baseDays, returnDays, warranty, hashIp(ctx.ip));
    return { ok: true, id: Number(r.lastInsertRowid) };
  });

  R('GET', /^\/api\/admin\/applications$/, ctx => {
    needAdmin(ctx);
    const rows = q(`SELECT * FROM shop_applications ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 100`).all();
    return { applications: rows.map(a => ({ id: a.id, shopName: a.shop_name, websiteUrl: a.website_url, city: a.city, contactName: a.contact_name, email: a.email, phone: a.phone,
      categories: JSON.parse(a.categories || '[]'), description: a.description, shipCost: a.ship_cost, freeShipOver: a.free_ship_over, baseDays: a.base_days, returnDays: a.return_days,
      warranty: a.warranty, status: a.status, note: a.review_note, shopId: a.shop_id, createdAt: a.created_at })) };
  });
  R('POST', /^\/api\/admin\/applications\/(\d+)$/, async ctx => {
    const u = needAdmin(ctx), id = +ctx.params[0], action = ctx.body.action;
    if (!['approve', 'reject'].includes(action)) throw bad('عملیات نامعتبر است');
    const note = ctx.body.note ? str(ctx.body.note, 1, 300, 'یادداشت') : null;
    const a = q("SELECT * FROM shop_applications WHERE id=? AND status='pending'").get(id);
    if (!a) throw new HttpError(404, 'درخواست پیدا نشد یا قبلاً بررسی شده است');
    if (action === 'reject') {
      q("UPDATE shop_applications SET status='rejected', review_note=?, decided_at=? WHERE id=?").run(note, new Date().toISOString(), id);
      audit(u, 'application_reject', 'application', id);
      return { ok: true };
    }
    if (q('SELECT 1 FROM users WHERE email=?').get(a.email)) throw new HttpError(409, 'این ایمیل قبلاً حساب دارد');
    const pw = randomPassword(), hash = await hashPassword(pw);
    const year = parseInt(new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric' }).format(new Date()), 10) || null;
    const shopId = tx(db, () => {
      const n = q("SELECT MAX(CAST(substr(id,2) AS INTEGER)) m FROM shops WHERE id GLOB 's[0-9]*'").get().m || 0, sid = 's' + (n + 1);
      q(`INSERT INTO shops (id,name,tagline,city,since_year,hue,website_url,ship_cost,free_ship_over,base_days,return_days,warranty,status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'active')`).run(sid, a.shop_name, a.description.slice(0, 80), a.city, year, parseInt(sha256(a.shop_name).slice(0, 4), 16) % 360, a.website_url, a.ship_cost, a.free_ship_over, a.base_days, a.return_days, a.warranty);
      q("INSERT INTO users (email,password_hash,name,role,shop_id) VALUES (?,?,?,'manager',?)").run(a.email, hash, a.contact_name, sid);
      q("UPDATE shop_applications SET status='approved', shop_id=?, review_note=?, decided_at=? WHERE id=?").run(sid, note, new Date().toISOString(), id);
      for (const c of JSON.parse(a.categories || '[]')) q('INSERT OR IGNORE INTO shop_categories (shop_id,category_id) VALUES (?,?)').run(sid, c);
      return sid;
    });
    audit(u, 'application_approve', 'application', id, { shopId }); bump();
    return { ok: true, shopId, credentials: { email: a.email, password: pw } };
  });

  // ----- user management (admin): list, reset password, activate/deactivate
  R('GET', /^\/api\/admin\/users$/, ctx => {
    needAdmin(ctx);
    return { users: q(`SELECT u.id,u.email,u.name,u.role,u.active,u.last_login_at AS lastLogin,s.name AS shop FROM users u LEFT JOIN shops s ON s.id=u.shop_id ORDER BY u.id`).all() };
  });
  R('POST', /^\/api\/admin\/users\/(\d+)\/reset-password$/, async ctx => {
    const a = needAdmin(ctx), id = +ctx.params[0];
    const t = q('SELECT id,email,role FROM users WHERE id=?').get(id);
    if (!t) throw new HttpError(404, 'کاربر پیدا نشد');
    const pw = randomPassword();
    q('UPDATE users SET password_hash=? WHERE id=?').run(await hashPassword(pw), id);
    q('DELETE FROM sessions WHERE user_id=?').run(id);
    audit(a, 'user_reset_password', 'user', id);
    return { ok: true, credentials: { email: t.email, password: pw } };
  });
  R('POST', /^\/api\/admin\/users\/(\d+)\/active$/, ctx => {
    const a = needAdmin(ctx), id = +ctx.params[0], on = ctx.body.active ? 1 : 0;
    if (id === a.id) throw new HttpError(400, 'نمی‌توانید حساب خودتان را غیرفعال کنید');
    if (!q('SELECT 1 FROM users WHERE id=?').get(id)) throw new HttpError(404, 'کاربر پیدا نشد');
    q('UPDATE users SET active=? WHERE id=?').run(on, id);
    if (!on) q('DELETE FROM sessions WHERE user_id=?').run(id);
    audit(a, on ? 'user_activate' : 'user_deactivate', 'user', id);
    return { ok: true };
  });

  // ----- catalogue (Varano admin): products + images
  R('GET', /^\/api\/admin\/products$/, ctx => {
    needAdmin(ctx);
    return { products: q(`SELECT p.id,p.name,p.short_name AS short,p.brand,p.category_id AS cat,p.image_url AS img,p.status,(SELECT COUNT(*) FROM offers o WHERE o.product_id=p.id) AS offers FROM products p ORDER BY p.rowid`).all() };
  });
  R('POST', /^\/api\/admin\/products$/, ctx => {
    const u = needAdmin(ctx), b = ctx.body;
    const name = str(b.name, 3, 120, 'نام کالا'), short = str(b.short, 2, 40, 'نام کوتاه'), brand = b.brand ? str(b.brand, 1, 40, 'برند') : null;
    const cat = q('SELECT id,icon FROM categories WHERE id=?').get(typeof b.categoryId === 'string' ? b.categoryId : '');
    if (!cat) throw bad('دسته‌بندی نامعتبر است');
    const base = int(b.basePrice, 1000, 1e10, 'قیمت پایه');
    const specs = (Array.isArray(b.specs) ? b.specs : []).slice(0, 5).map(x => str(x, 1, 60, 'ویژگی'));
    const id = tx(db, () => {
      const n = q("SELECT MAX(CAST(substr(id,2) AS INTEGER)) m FROM products WHERE id GLOB 'p[0-9]*'").get().m || 0, pid = 'p' + (n + 1);
      q('INSERT INTO products (id,name,short_name,brand,category_id,base_price,hue,icon,specs) VALUES (?,?,?,?,?,?,?,?,?)').run(pid, name, short, brand, cat.id, base, parseInt(sha256(name).slice(0, 4), 16) % 360, cat.icon, JSON.stringify(specs));
      return pid;
    });
    audit(u, 'product_create', 'product', id); bump();
    return { ok: true, id };
  });
  R('POST', /^\/api\/admin\/products\/([\w-]+)\/image$/, ctx => {
    const pid = ctx.params[0];
    const p = q('SELECT id,image_url,created_by_shop FROM products WHERE id=?').get(pid);
    if (!p) throw new HttpError(404, 'کالا پیدا نشد');
    const u = canEditProduct(ctx, p);
    limit('img:' + u.id, 30, 3600000);
    if (typeof ctx.body.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(ctx.body.data)) throw bad('فایل نامعتبر است');
    const buf = Buffer.from(ctx.body.data, 'base64');
    if (buf.length < 100 || buf.length > 1024 * 1024) throw bad('حجم عکس باید کمتر از ۱ مگابایت باشد');
    let ext = null;                                                              // trust the bytes, never the client's file name or type
    if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') ext = 'png';
    else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ext = 'jpg';
    else if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') ext = 'webp';
    if (!ext) throw bad('فقط JPG، PNG یا WebP پذیرفته می‌شود');
    fs.mkdirSync(uploadDir, { recursive: true });
    const name = `${pid}-${newToken().slice(0, 10).replace(/[^\w]/g, 'x')}.${ext}`;
    fs.writeFileSync(path.join(uploadDir, name), buf);
    if (p.image_url && p.image_url.startsWith('/uploads/')) fs.rm(path.join(uploadDir, path.basename(p.image_url)), () => {});
    q('UPDATE products SET image_url=? WHERE id=?').run('/uploads/' + name, pid);
    audit(u, 'product_image', 'product', pid); bump();
    return { ok: true, imageUrl: '/uploads/' + name };
  });
  R('DELETE', /^\/api\/admin\/products\/([\w-]+)\/image$/, ctx => {
    const pid = ctx.params[0];
    const p = q('SELECT id,image_url,created_by_shop FROM products WHERE id=?').get(pid);
    if (!p) throw new HttpError(404, 'کالا پیدا نشد');
    const u = canEditProduct(ctx, p);
    if (p.image_url && p.image_url.startsWith('/uploads/')) try { fs.rmSync(path.join(uploadDir, path.basename(p.image_url)), { force: true }); } catch {}
    q('UPDATE products SET image_url=NULL WHERE id=?').run(pid);
    audit(u, 'product_image_remove', 'product', pid); bump();
    return { ok: true };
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

  const seo = createSeo({ q, cfg });
  /* ---------- static files ---------- */
  const files = new Map();
  function loadStatic(rel, base = cfg.webDir) {
    const abs = path.join(base, rel);
    if (!abs.startsWith(base + path.sep) && abs !== base) return null;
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
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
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

  const ip0 = req => clientIp(req);
  function readBody(req, max = 100 * 1024, raw = false) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > max) { reject(new HttpError(413, 'حجم درخواست زیاد است')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        if (raw) return resolve(Buffer.concat(chunks).toString('utf8'));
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
      let p; try { p = decodeURIComponent(url.pathname); } catch { throw bad('آدرس نامعتبر است'); }
      if (p === '/healthz') { q('SELECT 1').get(); return sendJson(req, res, 200, { ok: true, uptime: Math.round(process.uptime()) }); }
      if (p.startsWith('/api/')) {
        const route = routes.find(r => r[0] === req.method && r[1].test(p)) || (req.method === 'HEAD' ? routes.find(r => r[0] === 'GET' && r[1].test(p)) : null);
        if (!route) {
          if (routes.some(r => r[1].test(p))) throw new HttpError(405, 'متد مجاز نیست');
          throw new HttpError(404, 'مسیر پیدا نشد');
        }
        const ip = clientIp(req), mutating = !['GET', 'HEAD'].includes(req.method);
        if (mutating) {
          if (req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'منبع درخواست مجاز نیست');
          const origin = req.headers.origin;
          if (origin) {
            let ok = false; try { const o = new URL(origin); ok = o.host === req.headers.host || (cfg.siteUrl && o.origin === cfg.siteUrl); } catch {}
            if (!ok) throw new HttpError(403, 'منبع درخواست مجاز نیست');
          }
          if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'فقط JSON پذیرفته می‌شود');
        }
        const ctx = { req, res, url, ip, params: route[1].exec(p).slice(1), body: mutating ? await readBody(req, /^\/api\/admin\/products\/[\w-]+\/image$/.test(p) ? 1.5 * 1024 * 1024 : undefined) : {}, user: currentUser(req), setCookie: null, raw: null };
        const demoBlock = cfg.demoMode && mutating && p.startsWith('/api/admin/');
        if (demoBlock) throw new HttpError(403, 'در حالت دمو ذخیره‌سازی غیرفعال است');
        const out = await route[2](ctx);
        if (ctx.redirect) { res.writeHead(302, headers(req, { Location: ctx.redirect, 'Cache-Control': 'no-store' })); return res.end(); }
        if (ctx.html) return send(req, res, 200, ctx.html, 'text/html; charset=utf-8', { 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
        const extra = ctx.setCookie ? { 'Set-Cookie': ctx.setCookie } : {};
        if (ctx.raw) {
          if (req.headers['if-none-match'] === ctx.raw.etag) { res.writeHead(304, headers(req, { ETag: ctx.raw.etag, 'Cache-Control': 'no-cache' })); return res.end(); }
          return send(req, res, 200, ctx.raw.raw, 'application/json; charset=utf-8', { ETag: ctx.raw.etag, 'Cache-Control': 'no-cache' }, ctx.raw.gz);
        }
        return sendJson(req, res, 200, out, extra);
      }
      const pm = /^\/pay\/sandbox\/(SBX[0-9A-F]{24})$/.exec(p);
      if (pm) {
        const pageHeaders = { 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
        if (req.method === 'POST') {
          if (req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'منبع درخواست مجاز نیست');
          const o = req.headers.origin; if (o) { let ok = false; try { ok = new URL(o).host === req.headers.host; } catch {} if (!ok) throw new HttpError(403, 'منبع درخواست مجاز نیست'); }
          limit('paypage:' + ip0(req), 60, 600000);
          const raw = await readBody(req, 4096, true), form = Object.fromEntries(new URLSearchParams(raw));
          const r = gateway.submit(pm[1], form);
          if (r.redirect) { res.writeHead(303, headers(req, { Location: r.redirect, 'Cache-Control': 'no-store' })); return res.end(); }
          return send(req, res, r.status, r.html, 'text/html; charset=utf-8', pageHeaders);
        }
        if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'متد مجاز نیست');
        const r = gateway.page(pm[1]); return send(req, res, r.status, r.html, 'text/html; charset=utf-8', pageHeaders);
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'متد مجاز نیست');
      if (p.startsWith('/uploads/')) {
        const u = loadStatic(p.slice(9), uploadDir);
        if (!u) throw new HttpError(404, 'صفحه پیدا نشد');
        if (req.headers['if-none-match'] === u.etag) { res.writeHead(304, headers(req, { ETag: u.etag })); return res.end(); }
        return send(req, res, 200, u.buf, u.type, { ETag: u.etag, 'Cache-Control': 'public, max-age=86400' });
      }
      if (p === '/sitemap.xml') return send(req, res, 200, seo.sitemap(req), 'application/xml; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
      if (p === '/robots.txt') return send(req, res, 200, seo.robots(req), 'text/plain; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
      const shell = loadStatic('index.html'), sp = shell && !path.extname(p) ? seo.page(req, shell.buf.toString('utf8'), p) : null;
      if (sp) return send(req, res, sp.status, sp.html, 'text/html; charset=utf-8', { 'Cache-Control': 'no-cache' });
      let rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
      let f = loadStatic(rel);
      if (!f && !path.extname(rel)) { f = loadStatic('index.html'); if (f && !SPA_ROUTES.has(p.split('/')[1])) { return send(req, res, 404, f.buf.toString('utf8').replace('</head>', '<meta name="robots" content="noindex">\n</head>'), 'text/html; charset=utf-8', { 'Cache-Control': 'no-cache' }); } }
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
