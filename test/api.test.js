'use strict';
// Run: node --no-warnings test/api.test.js   (uses a temporary database)
const assert = require('assert');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { open } = require('../server/db');
const { seed } = require('../server/seed');
const { createApp } = require('../server/app');
const base = require('../server/config');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'varano-'));
  const db = open(path.join(dir, 't.db'));
  process.env.SEED_ADMIN_PASSWORD = 'admin-pass-123456';
  const res0 = await seed(db, { log: () => {} });
  const mgrPw = res0.accounts.find(a => a.email === 'manager-s1@example.com').pw;
  const ai = http.createServer((req, res) => { // fake Anthropic endpoint
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      const items = [1, 2, 3].map(i => ({ title: 'اقدام ' + i, why: 'دلیل ' + i, steps: ['گام یک', 'گام دو'], effort: 'کم', impact: 4, week: i }));
      res.end(JSON.stringify({ model: 'fake', content: [{ type: 'text', text: '```json\n' + JSON.stringify(items) + '\n```' }] }));
    });
  });
  await new Promise(r => ai.listen(0, '127.0.0.1', r));
  const mk = async (over) => {
    const cfg = { ...base, ...over, dbPath: path.join(dir, 't.db') };
    const srv = http.createServer(createApp(db, cfg)); await new Promise(r => srv.listen(0, '127.0.0.1', r));
    return { srv, url: 'http://127.0.0.1:' + srv.address().port };
  };
  const live = await mk({ demoMode: false, aiKey: 'k', aiBase: 'http://127.0.0.1:' + ai.address().port, production: false });
  const noai = await mk({ demoMode: false, aiKey: '' });
  const demo = await mk({ demoMode: true });

  let cookie = '';
  const call = async (srv, method, p, body, extra = {}) => {
    const r = await fetch(srv.url + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let j = null; try { j = await r.json(); } catch {}
    return { status: r.status, body: j, headers: r.headers };
  };
  const ok = (name) => console.log('  ok  ' + name);

  // public data
  let r = await call(live, 'GET', '/api/bootstrap');
  assert.equal(r.status, 200); const B = r.body;
  assert.equal(B.shops.length, 7); assert.equal(B.products.length, 15); assert.ok(B.reviews.length > 300);
  assert.ok(B.products.every(p => p.hist.length === 30 && p.hist[29] === Math.min(...p.offers.map(o => o.price + o.ship))));
  assert.equal(B.metrics, undefined, 'metrics must not be public in live mode');
  assert.ok(B.reviews.every(x => x.topics && typeof x.days === 'number'));
  ok('bootstrap shape, history, no public metrics');
  r = await call(demo, 'GET', '/api/bootstrap'); assert.ok(r.body.metrics.s1.wk.length === 12 && r.body.metrics.s1.heat.length === 7); ok('demo bootstrap carries metrics');
  const etag = (await fetch(live.url + '/api/bootstrap')).headers.get('etag');
  assert.equal((await fetch(live.url + '/api/bootstrap', { headers: { 'if-none-match': etag } })).status, 304); ok('bootstrap ETag 304');

  // security
  assert.equal((await call(live, 'POST', '/api/click', { offerId: 1 }, { origin: 'https://evil.example' })).status, 403); ok('cross-origin POST blocked');
  assert.equal((await fetch(live.url + '/api/click', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })).status, 415); ok('non-JSON POST blocked');
  assert.equal((await call(live, 'GET', '/api/admin/metrics?shopId=s1')).status, 401); ok('admin endpoints need login');
  assert.equal((await call(live, 'POST', '/api/auth/login', { email: 'manager-s1@example.com', password: 'wrong' })).status, 401); ok('bad password rejected');
  const hdr = (await fetch(live.url + '/')).headers; assert.ok(hdr.get('content-security-policy') && hdr.get('x-frame-options') === 'DENY'); ok('security headers');
  { const t = await (await fetch(live.url + '/..%2f..%2fetc%2fpasswd')).text(); assert.ok(!t.includes('root:')); ok('path traversal blocked'); }

  // manager flow
  r = await call(live, 'POST', '/api/auth/login', { email: 'manager-s1@example.com', password: mgrPw });
  assert.equal(r.status, 200); assert.equal(r.body.user.shopId, 's1'); assert.ok(/HttpOnly/i.test(r.headers.get('set-cookie'))); ok('manager login (HttpOnly cookie)');
  assert.equal((await call(live, 'GET', '/api/auth/me')).body.user.role, 'manager');
  assert.equal((await call(live, 'GET', '/api/admin/metrics?shopId=s2')).status, 403); ok('manager cannot read another shop');
  assert.equal((await call(live, 'GET', '/api/admin/metrics?shopId=s1')).body.wk.length, 12);
  assert.ok((await call(live, 'GET', '/api/admin/offers?shopId=s1')).body.offers.length >= 5); assert.equal((await call(live, 'GET', '/api/admin/offers?shopId=s2')).status, 403); ok('own offers list, scoped');
  const unanswered = B.reviews.find(x => x.shop === 's1' && !x.flag && !x.reply);
  r = await call(live, 'POST', `/api/admin/reviews/${unanswered.id.slice(1)}/reply`, { text: 'ممنون از بازخورد شما' }); assert.equal(r.status, 200);
  assert.equal((await call(live, 'POST', `/api/admin/reviews/${unanswered.id.slice(1)}/reply`, { text: 'دوباره' })).status, 409); ok('reply saved once');
  const other = B.reviews.find(x => x.shop === 's2' && !x.reply);
  assert.equal((await call(live, 'POST', `/api/admin/reviews/${other.id.slice(1)}/reply`, { text: 'نفوذ' })).status, 403); ok('cannot reply on another shop');
  const after = (await call(live, 'GET', '/api/bootstrap')).body.reviews.find(x => x.id === unanswered.id); assert.equal(after.reply, 'ممنون از بازخورد شما'); ok('reply visible in bootstrap');
  assert.equal((await call(live, 'PUT', '/api/admin/plan/steps', { shopId: 's1', key: 's1:g-reply:0', done: true })).status, 200);
  assert.equal((await call(live, 'GET', '/api/admin/plan/steps?shopId=s1')).body.steps['s1:g-reply:0'], true); ok('plan step persisted');
  const off = B.products.find(p => p.id === 'p3').offers.find(o => o.shop === 's1');
  r = await call(live, 'PUT', `/api/admin/offers/${off.id}`, { price: 3100000, days: 1, stockLabel: 'موجود', inStock: true });
  assert.equal(r.status, 200); assert.equal(r.body.offer.ship, 0, 'free shipping applies above the threshold'.length ? r.body.offer.ship : 0);
  const p3 = (await call(live, 'GET', '/api/bootstrap')).body.products.find(p => p.id === 'p3');
  assert.equal(p3.hist[29], Math.min(...p3.offers.map(o => o.price + o.ship))); assert.equal(p3.offers.find(o => o.shop === 's1').price, 3100000); ok('offer update recalculates shipping + price history');
  assert.equal((await call(live, 'PUT', `/api/admin/offers/${off.id}`, { price: -5, days: 1 })).status, 400); ok('offer validation');
  r = await call(live, 'POST', '/api/admin/plan/generate', { shopId: 's1', context: { x: 1 } }); assert.equal(r.status, 200); assert.equal(r.body.items.length, 3); assert.equal(r.body.items[0].pri, 'high');
  assert.equal((await call(live, 'GET', '/api/admin/plan/latest?shopId=s1')).body.items.length, 3); ok('AI plan generate + store (mock API)');
  assert.equal((await call(live, 'GET', '/api/admin/moderation')).status, 403); ok('moderation is admin-only');
  assert.equal((await call(live, 'POST', '/api/auth/password', { current: mgrPw, next: 'short' })).status, 400);
  assert.equal((await call(live, 'POST', '/api/auth/password', { current: mgrPw, next: 'new-password-98765' })).status, 200); ok('password change');
  await call(live, 'POST', '/api/auth/logout', {}); assert.equal((await call(live, 'GET', '/api/auth/me')).body.user, null); ok('logout');

  // public writes
  assert.equal((await call(live, 'POST', '/api/alerts', { productId: 'p3', email: 'x@example.com', targetTotal: 3000000 })).status, 200);
  assert.equal((await call(live, 'POST', '/api/alerts', { productId: 'p3', email: 'bad', targetTotal: 3000000 })).status, 400); ok('price alerts');
  r = await call(live, 'POST', '/api/click', { offerId: off.id }); assert.equal(r.status, 200); ok('outbound click logged');
  r = await call(live, 'POST', '/api/reviews', { shopId: 's1', productId: 'p3', rating: 4, text: 'نظر آزمایشی با <b>تگ</b> برای بررسی', authorName: 'تست', topics: { delivery: 1, packaging: 0 } });
  assert.equal(r.status, 200); assert.equal(r.body.status, 'pending'); const newId = r.body.id;
  assert.ok(!(await call(live, 'GET', '/api/bootstrap')).body.reviews.some(x => x.id === 'r' + newId)); ok('public review goes to moderation queue');
  assert.equal((await call(live, 'POST', '/api/reviews', { shopId: 's2', productId: 'p7', rating: 4, text: 'کالایی که فروشگاه ندارد', authorName: 'تست' })).status, 400);

  // admin flow
  r = await call(live, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin-pass-123456' }); assert.equal(r.body.user.role, 'admin');
  r = await call(live, 'GET', '/api/admin/moderation'); assert.ok(r.body.pending.some(x => x.id === newId));
  assert.equal((await call(live, 'POST', `/api/admin/moderation/reviews/${newId}`, { action: 'approve' })).status, 200);
  const pub = (await call(live, 'GET', '/api/bootstrap')).body.reviews.find(x => x.id === 'r' + newId);
  assert.ok(pub && pub.topics.length === 2 && pub.verified === false); ok('moderation approve publishes review'); await call(live, 'POST', '/api/auth/logout', {}); cookie = '';

  // no AI key + demo-mode write block + rate limit
  r = await call(noai, 'POST', '/api/auth/login', { email: 'manager-s1@example.com', password: 'new-password-98765' }); assert.equal(r.status, 200);
  assert.equal((await call(noai, 'POST', '/api/admin/plan/generate', { shopId: 's1', context: { a: 1 } })).status, 503); ok('AI endpoint reports 503 when no key is configured');
  cookie = ''; r = await call(demo, 'POST', '/api/auth/login', { email: 'manager-s1@example.com', password: 'new-password-98765' });
  assert.equal((await call(demo, 'PUT', '/api/admin/plan/steps', { shopId: 's1', key: 'a', done: true })).status, 403); ok('demo mode blocks admin writes');
  cookie = ''; let last; for (let i = 0; i < 8; i++) last = await call(live, 'POST', '/api/auth/login', { email: 'nobody@example.com', password: 'x' });
  assert.equal(last.status, 429); ok('login rate limit');

  [live, noai, demo].forEach(s => s.srv.close()); ai.close();
  console.log('\nAll API tests passed.'); process.exit(0);
})().catch(e => { console.error('\nTEST FAILED:', e); process.exit(1); });
