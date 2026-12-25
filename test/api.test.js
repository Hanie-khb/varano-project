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
  assert.equal(B.shops.length, 14); assert.equal(B.products.length, 51); assert.equal(B.categories.length, 8); assert.ok(B.reviews.length > 1000); assert.ok(B.shops.every(s => s.cats.length >= 1));
  assert.ok(B.products.every(p => p.hist.length === 90 && p.hist[89] === Math.min(...p.offers.map(o => o.price + o.ship))));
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
  assert.equal(p3.hist[89], Math.min(...p3.offers.map(o => o.price + o.ship))); assert.equal(p3.offers.find(o => o.shop === 's1').price, 3100000); ok('offer update recalculates shipping + price history');
  assert.equal((await call(live, 'PUT', `/api/admin/offers/${off.id}`, { price: -5, days: 1 })).status, 400); ok('offer validation');
  // ----- billing through the sandbox gateway
  async function pay(srv, shopId, planId, card, how = 'pay') {
    const c = await call(srv, 'POST', '/api/admin/billing/checkout', { shopId, planId }); if (c.status !== 200) return { c };
    const page = await fetch(srv.url + c.body.payUrl), html = await page.text();
    const post = await fetch(srv.url + c.body.payUrl, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ card, cvv: '123', exp: '12/09', otp: '1', do: how }) });
    const loc = post.headers.get('location'), cb = await fetch(loc, { redirect: 'manual' });
    return { c, html, pageStatus: page.status, postStatus: post.status, loc, authority: new URL(loc).searchParams.get('Authority'), status: new URL(loc).searchParams.get('Status'), cbStatus: cb.status, cbLoc: cb.headers.get('location') };
  }
  const subOf = async sid => (await call(live, 'GET', `/api/admin/billing?shopId=${sid}`)).body;
  assert.equal((await call(live, 'POST', '/api/admin/plan/generate', { shopId: 's1', context: { x: 1 } })).status, 402); ok('AI growth plan needs the Pro plan (402 on free)');
  for (let k = 0; k < 20; k++) assert.equal((await call(live, 'POST', '/api/admin/invites', { shopId: 's1', productId: 'p3', count: 1 })).status, 200);
  assert.equal((await call(live, 'POST', '/api/admin/invites', { shopId: 's1', productId: 'p3', count: 1 })).status, 402); ok('free plan: 20 invite links per month, then 402');
  assert.equal((await call(live, 'POST', '/api/admin/billing/checkout', { shopId: 's1', planId: 'free' })).status, 400); assert.equal((await call(live, 'POST', '/api/admin/billing/checkout', { shopId: 's1', planId: 'nope' })).status, 400);
  assert.equal((await call(live, 'POST', '/api/admin/billing/checkout', { shopId: 's2', planId: 'pro-month' })).status, 403); ok('checkout validates plan and shop ownership');
  let b = await subOf('s1'); assert.equal(b.subscription.planId, 'free'); assert.equal(b.sandbox, true); assert.equal(b.plans.length, 3);
  let f = await pay(live, 's1', 'pro-month', '6037991700000002'); assert.equal(f.pageStatus, 200); assert.ok(f.html.includes('درگاه آزمایشی') && f.html.includes('هیچ پولی کسر نمی‌شود')); assert.equal(f.status, 'NOK'); assert.ok(f.cbLoc.includes('pay=fail'));
  b = await subOf('s1'); assert.equal(b.subscription.planId, 'free'); assert.equal(b.payments[0].status, 'failed'); assert.match(b.payments[0].message, /موجودی/); ok('declined card: payment failed, no subscription');
  f = await pay(live, 's1', 'pro-month', '', 'cancel'); assert.equal(f.status, 'NOK'); b = await subOf('s1'); assert.equal(b.payments[0].status, 'failed'); ok('cancelled on the gateway page: no subscription');
  f = await pay(live, 's1', 'pro-month', '6037991700000001'); assert.equal(f.status, 'OK'); assert.equal(f.cbStatus, 302); assert.ok(f.cbLoc.includes('pay=ok'));
  b = await subOf('s1'); assert.equal(b.subscription.planId, 'pro-month'); assert.equal(b.subscription.active, true); const exp1 = b.subscription.expiresAt; assert.ok(Math.abs(Date.parse(exp1) - Date.now() - 30 * 864e5) < 5000); assert.equal(b.payments[0].status, 'paid'); assert.ok(/^\d{10}$/.test(b.payments[0].refId)); assert.match(b.payments[0].card, /^603799\*{6}0001$/);
  assert.equal((await call(live, 'GET', '/api/bootstrap')).body.shops.find(x => x.id === 's1').pro, true); ok('successful payment: verified, subscription active 30 days, shop gets the Pro flag');
  await fetch(f.loc, { redirect: 'manual' }); await fetch(f.loc, { redirect: 'manual' }); b = await subOf('s1'); assert.equal(b.subscription.expiresAt, exp1); assert.equal(b.payments.filter(x => x.status === 'paid').length, 1); ok('replayed callback does not extend or double-charge');
  f = await pay(live, 's1', 'pro-month', '6037991700000001'); b = await subOf('s1'); assert.ok(Math.abs(Date.parse(b.subscription.expiresAt) - Date.parse(exp1) - 30 * 864e5) < 5000); ok('renewing while active stacks on the current expiry');
  { const c = await call(live, 'POST', '/api/admin/billing/checkout', { shopId: 's1', planId: 'pro-year' }); const au = c.body.payUrl.split('/').pop(); const before = (await subOf('s1')).subscription.expiresAt;
    let cb = await fetch(`${live.url}/api/payments/callback?Authority=${au}&Status=OK`, { redirect: 'manual' }); assert.ok(cb.headers.get('location').includes('pay=fail')); assert.equal((await subOf('s1')).subscription.expiresAt, before); ok('forged "Status=OK" without paying is rejected by server-side verify');
    const c2 = await call(live, 'POST', '/api/admin/billing/checkout', { shopId: 's1', planId: 'pro-year' }); const au2 = c2.body.payUrl.split('/').pop();
    await fetch(live.url + c2.body.payUrl, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ card: '6037991700000001', do: 'pay' }) });
    db.prepare('UPDATE sandbox_transactions SET amount=1000 WHERE authority=?').run(au2); cb = await fetch(`${live.url}/api/payments/callback?Authority=${au2}&Status=OK`, { redirect: 'manual' }); assert.ok(cb.headers.get('location').includes('pay=fail')); assert.equal((await subOf('s1')).subscription.expiresAt, before); ok('amount mismatch between order and bank is rejected'); }
  assert.equal((await fetch(live.url + '/api/payments/callback?Authority=NOPE&Status=OK', { redirect: 'manual' })).status, 404);
  assert.equal((await fetch(live.url + '/pay/sandbox/SBX000000000000000000000000')).status, 404); assert.equal((await fetch(live.url + '/pay/sandbox/../../etc/passwd')).status < 500, true);
  assert.equal((await fetch(live.url + '/pay/sandbox/' + f.authority, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' }, body: 'do=pay' })).status, 403); ok('pay page rejects cross-origin posts and unknown transactions');
  const inv = await fetch(`${live.url}/api/admin/billing/invoice/${b.payments.find(x => x.status === 'paid').id}`, { headers: { cookie } }); assert.equal(inv.status, 200); const ih = await inv.text(); assert.ok(ih.includes('فاکتور') && ih.includes('Sandbox') && ih.includes('603799')); assert.equal((await fetch(`${live.url}/api/admin/billing/invoice/${b.payments.find(x => x.status === 'paid').id}`)).status, 401); ok('invoice is printable HTML, login required');
  assert.equal((await call(live, 'GET', '/api/admin/payments')).status, 403); ok('payment ledger is admin-only');
  { const ck = cookie; cookie = ''; assert.equal((await call(demo, 'POST', '/api/admin/billing/checkout', { shopId: 's1', planId: 'pro-month' })).status, 403); cookie = ck; ok('demo mode blocks checkout'); }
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
  r = await call(live, 'POST', '/api/reviews', { shopId: 's1', productId: 'p3', rating: 4, text: 'نظر آزمایشی با متن ساده برای بررسی', authorName: 'تست', topics: { delivery: 1, packaging: 0 } });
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

  // ---- shop registration, approval, catalogue + images
  cookie = '';
  const appBody = { shopName: 'فروشگاه آزمون', websiteUrl: 'https://shop.example.ir', city: 'یزد', contactName: 'سارا تست', email: 'new-shop@example.com', categories: ['digital'], description: 'فروشگاه آزمایشی لوازم دیجیتال', shipCost: 50000, freeShipOver: 2000000, baseDays: 3, returnDays: 10 };
  assert.equal((await call(live, 'POST', '/api/shops/apply', { ...appBody, categories: [] })).status, 400);
  assert.equal((await call(live, 'POST', '/api/shops/apply', { ...appBody, websiteUrl: 'javascript:alert(1)' })).status, 400); ok('application validation (bad url, no category)');
  r = await call(live, 'POST', '/api/shops/apply', appBody); assert.equal(r.status, 200); const appId = r.body.id;
  assert.equal((await call(live, 'POST', '/api/shops/apply', appBody)).status, 409); ok('application accepted; duplicate pending e-mail blocked');
  assert.ok(!(await call(live, 'GET', '/api/bootstrap')).body.shops.some(x => x.name === 'فروشگاه آزمون')); ok('pending application is not public');
  assert.equal((await call(live, 'GET', '/api/admin/applications')).status, 401);
  r = await call(live, 'POST', '/api/auth/login', { email: 'manager-s1@example.com', password: 'new-password-98765' }); assert.equal(r.status, 200);
  assert.equal((await call(live, 'GET', '/api/admin/applications')).status, 403);
  assert.equal((await call(live, 'POST', `/api/admin/applications/${appId}`, { action: 'approve' })).status, 403); ok('managers cannot read/approve applications');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 7)]).toString('base64');
  assert.equal((await call(live, 'POST', '/api/admin/products/p3/image', { data: png })).status, 403); ok('managers cannot upload product images');
  cookie = ''; r = await call(live, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin-pass-123456' }); assert.equal(r.status, 200);
  r = await call(live, 'POST', `/api/admin/applications/${appId}`, { action: 'approve' });
  assert.equal(r.status, 200); const newShop = r.body.shopId, newPw = r.body.credentials.password; assert.ok(/^s\d+$/.test(newShop) && newPw.length >= 10);
  assert.equal((await call(live, 'POST', `/api/admin/applications/${appId}`, { action: 'approve' })).status, 404); ok('approve creates shop + manager account (once)');
  const nb = (await call(live, 'GET', '/api/bootstrap')).body, ns = nb.shops.find(x => x.id === newShop);
  assert.ok(ns && ns.ship.cost === 50000 && ns.ship.days === 3 && ns.policy.ret === 10); ok('new shop is public with its own policy');
  r = await call(live, 'POST', '/api/admin/products', { name: 'کالای آزمایشی جدید', short: 'آزمایشی', categoryId: 'digital', basePrice: 500000, specs: ['ویژگی یک'] });
  assert.equal(r.status, 200); const newPid = r.body.id; assert.ok(!(await call(live, 'GET', '/api/bootstrap')).body.products.some(x => x.id === newPid)); ok('admin creates product (hidden until it has an offer)');
  assert.equal((await call(live, 'POST', '/api/admin/products/p3/image', { data: 'ZZZ' })).status, 400);
  assert.equal((await call(live, 'POST', '/api/admin/products/p3/image', { data: Buffer.alloc(400, 1).toString('base64') })).status, 400); ok('image with wrong magic bytes rejected');
  assert.equal((await call(live, 'POST', '/api/admin/products/p3/image', { data: Buffer.concat([Buffer.from('<svg onload=alert(1)>'), Buffer.alloc(300)]).toString('base64') })).status, 400); ok('SVG upload rejected');
  assert.equal((await call(live, 'POST', '/api/admin/products/p3/image', { data: Buffer.alloc(1100 * 1024, 3).toString('base64') })).status, 400); ok('oversize image rejected');
  r = await call(live, 'POST', '/api/admin/products/p3/image', { data: png }); assert.equal(r.status, 200); const imgUrl = r.body.imageUrl; assert.ok(/^\/uploads\/p3-\w+\.png$/.test(imgUrl));
  const got = await fetch(live.url + imgUrl); assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/png'); assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(live.url + '/uploads/..%2f..%2ft.db')).status, 404);
  assert.equal((await call(live, 'GET', '/api/bootstrap')).body.products.find(x => x.id === 'p3').img, imgUrl); ok('valid upload stored, served with correct type, exposed in bootstrap, traversal blocked');
  assert.equal((await call(live, 'DELETE', '/api/admin/products/p3/image', {})).status, 200); assert.equal((await fetch(live.url + imgUrl)).status, 404); ok('image removal deletes the file');
  assert.equal((await call(live, 'GET', '/api/bootstrap')).body.products.find(x => x.id === 'p1').img, '/img/p/p1.svg');
  await call(live, 'POST', '/api/auth/logout', {}); cookie = '';
  r = await call(live, 'POST', '/api/auth/login', { email: 'new-shop@example.com', password: newPw }); assert.equal(r.status, 200); assert.equal(r.body.user.shopId, newShop); ok('new manager logs in with the generated password');
  r = await call(live, 'GET', `/api/admin/offers?shopId=${newShop}`); assert.equal(r.body.offers.length, 0); assert.ok(r.body.available.some(x => x.id === newPid));
  assert.equal((await call(live, 'POST', '/api/admin/offers', { shopId: 's1', productId: newPid, price: 500000, days: 1 })).status, 403);
  assert.equal((await call(live, 'POST', '/api/admin/offers', { shopId: newShop, productId: newPid, price: 5, days: 1 })).status, 400);
  r = await call(live, 'POST', '/api/admin/offers', { shopId: newShop, productId: newPid, price: 450000, days: 2 }); assert.equal(r.status, 200);
  assert.equal((await call(live, 'POST', '/api/admin/offers', { shopId: newShop, productId: newPid, price: 450000, days: 2 })).status, 409); ok('manager lists a catalogue product (own shop only, no duplicates)');
  const fb = (await call(live, 'GET', '/api/bootstrap')).body, np = fb.products.find(x => x.id === newPid);
  assert.ok(np && np.offers.length === 1 && np.offers[0].ship === 50000 && np.hist[89] === 500000); ok('product becomes public with correct shipping + price history');
  // ----- SEO
  { const h = await (await fetch(live.url + '/product/p3')).text(); const jm = /<script type="application\/ld\+json">([^]*?)<\/script>/.exec(h); assert.ok(jm, 'json-ld present');
    const j = JSON.parse(jm[1]); assert.equal(j['@type'], 'Product'); assert.equal(j.offers['@type'], 'AggregateOffer'); assert.equal(j.offers.priceCurrency, 'IRR');
    assert.ok(j.offers.offers.every(o => o.shippingDetails && o.hasMerchantReturnPolicy && Number(o.price) % 10 === 0)); assert.ok(j.aggregateRating.reviewCount > 0);
    assert.ok(/<link rel="canonical" href="[^"]*\/product\/p3">/.test(h) && /<h1>/.test(h) && !/<title>ورانو \|/.test(h)); ok('product page: server-rendered head, canonical, JSON-LD (IRR), static body'); }
  assert.equal((await fetch(live.url + '/product/zzz')).status, 404); assert.equal((await fetch(live.url + '/shop/s1')).status, 200);
  { const x = await (await fetch(live.url + '/sitemap.xml')).text(); assert.ok(x.includes('/product/p3') && x.includes('/shop/s1') && !x.includes('/review/')); const rb = await (await fetch(live.url + '/robots.txt')).text(); assert.ok(/Disallow: \/api\//.test(rb) && /Sitemap:/.test(rb)); ok('sitemap.xml + robots.txt generated; 404 for unknown product'); }
  assert.ok(/noindex/.test(await (await fetch(live.url + '/review/abcdefghijklmnop')).text())); ok('review invite pages are noindex');
  // ----- shop self-service: own product + photo + profile
  { const body = { shopId: newShop, name: 'قهوه‌ساز تست خودکار مدل ۲۰۰۰', short: 'قهوه‌ساز تست ۲۰۰۰', brand: 'تست‌برند', categoryId: 'home', price: 2500000, days: 3, specs: ['۱ لیتر', 'استیل'] };
    const cats = (await call(live, 'GET', '/api/bootstrap')).body.categories; body.categoryId = cats[0].id;
    assert.equal((await call(live, 'POST', '/api/admin/shop-products', { ...body, shopId: 's1' })).status, 403);
    assert.equal((await call(live, 'POST', '/api/admin/shop-products', { ...body, price: 5 })).status, 400);
    assert.equal((await call(live, 'POST', '/api/admin/shop-products', { ...body, categoryId: 'nope' })).status, 400);
    r = await call(live, 'POST', '/api/admin/shop-products', body); assert.equal(r.status, 200); const mine = r.body.id;
    assert.equal((await call(live, 'POST', '/api/admin/shop-products', body)).status, 409);
    let bs = (await call(live, 'GET', '/api/bootstrap')).body, mp = bs.products.find(x => x.id === mine); assert.ok(mp && mp.offers.length === 1 && mp.offers[0].shop === newShop && mp.offers[0].price === 2500000); ok('shop creates its own product (live immediately, one offer); duplicates/foreign shop/bad input rejected');
    r = await call(live, 'POST', `/api/admin/products/${mine}/image`, { data: png }); assert.equal(r.status, 200); assert.ok((await fetch(live.url + r.body.imageUrl)).status === 200);
    assert.equal((await call(live, 'POST', '/api/admin/products/p3/image', { data: png })).status, 403); ok('shop can upload the photo of its own product only');
    r = await call(live, 'PUT', '/api/admin/shop', { shopId: newShop, city: 'شیراز', tagline: 'فروشگاه تست خودکار', websiteUrl: 'https://example.com', shipCost: 70000, freeShipOver: 2000000, baseDays: 4, returnDays: 10, warranty: 'گارانتی ۱ ساله' });
    assert.equal(r.status, 200); bs = (await call(live, 'GET', '/api/bootstrap')).body; mp = bs.products.find(x => x.id === mine); assert.equal(mp.offers[0].ship, 0, 'free shipping applies after the policy change'); assert.equal(bs.shops.find(x => x.id === newShop).city, 'شیراز'); ok('shop edits its profile; shipping of every offer is recomputed');
    assert.equal((await call(live, 'PUT', '/api/admin/shop', { shopId: 's1', city: 'شیراز', tagline: 'فروشگاه تست خودکار', websiteUrl: 'https://example.com', shipCost: 1, freeShipOver: 0, baseDays: 1, returnDays: 1 })).status, 403);
    assert.equal((await call(live, 'PUT', '/api/admin/shop', { shopId: newShop, city: 'شیراز', tagline: 'فروشگاه تست خودکار', websiteUrl: 'javascript:alert(1)', shipCost: 1, freeShipOver: 0, baseDays: 1, returnDays: 1 })).status, 400); }
  // ----- review invitations
    assert.equal((await call(live, 'PUT', '/api/admin/shop', { shopId: newShop, city: 'شیراز', tagline: 'x <img src=x onerror=alert(1)> y', websiteUrl: 'https://example.com', shipCost: 1, freeShipOver: 0, baseDays: 2, returnDays: 7, warranty: 'ندارد' })).status, 400); ok('markup in profile text is rejected');
  assert.equal((await call(live, 'POST', '/api/admin/invites', { shopId: 's1', productId: 'p1', count: 1 })).status, 403);
  assert.equal((await call(live, 'POST', '/api/admin/invites', { shopId: newShop, productId: 'p1', count: 1 })).status, 400);
  r = await call(live, 'POST', '/api/admin/invites', { shopId: newShop, productId: newPid, count: 2, days: 5 }); assert.equal(r.status, 200); const [t1, t2] = r.body.invites.map(x => x.token);
  const invList = (await call(live, 'GET', `/api/admin/invites?shopId=${newShop}`)).body.invites; assert.equal(invList.length, 2); assert.ok(!JSON.stringify(invList).includes(t1)); ok('manager creates invites (own shop only); tokens are not listed back');
  const sv = cookie; cookie = '';
  r = await call(live, 'GET', `/api/invites/${t1}`); assert.equal(r.status, 200); assert.equal(r.body.productId, newPid);
  assert.equal((await call(live, 'GET', '/api/invites/AAAAAAAAAAAAAAAA')).status, 404);
  assert.equal((await call(live, 'POST', '/api/reviews', { shopId: newShop, productId: newPid, rating: 5, text: 'تجربه عالی بود و سریع رسید', authorName: 'خریدار', invite: 'bogus-token-0000' })).status, 410);
  r = await call(live, 'POST', '/api/reviews', { shopId: 's1', productId: 'p1', rating: 5, text: 'تجربه عالی بود و سریع رسید', authorName: 'خریدار', invite: t1 }); assert.equal(r.status, 400);
  r = await call(live, 'POST', '/api/reviews', { shopId: newShop, productId: newPid, rating: 5, text: 'تجربه عالی بود و سریع رسید', authorName: 'خریدار', invite: t1 });
  assert.equal(r.status, 200); assert.equal(r.body.status, 'published');
  const rv = (await call(live, 'GET', '/api/bootstrap')).body.reviews.find(x => x.id === r.body.id || x.text === 'تجربه عالی بود و سریع رسید'); assert.ok(rv && rv.verified, 'invite review is verified');
  assert.equal((await call(live, 'POST', '/api/reviews', { shopId: newShop, productId: newPid, rating: 5, text: 'تلاش دوباره با همان لینک', authorName: 'خریدار', invite: t1 })).status, 410);
  assert.equal((await call(live, 'GET', `/api/invites/${t1}`)).status, 410); ok('invite review is published + verified, link is single-use');
  cookie = sv; assert.equal((await call(live, 'GET', `/api/admin/invites?shopId=${newShop}`)).body.invites.filter(x => x.status === 'used').length, 1); void t2;
  await call(live, 'POST', '/api/auth/logout', {}); cookie = '';

  // ----- hardening + user management
  assert.equal((await fetch(live.url + '/healthz')).status, 200); ok('/healthz');
  assert.equal((await fetch(live.url + '/terms')).status, 200); assert.equal((await fetch(live.url + '/no-such-page')).status, 404);
  r = await call(live, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin-pass-123456' }); assert.equal(r.status, 200);
  const ul = (await call(live, 'GET', '/api/admin/users')).body.users; const mgr = ul.find(x => x.role === 'manager'); assert.ok(mgr);
  r = await call(live, 'POST', `/api/admin/users/${mgr.id}/reset-password`, {}); assert.equal(r.status, 200); const npw = r.body.credentials.password; assert.ok(npw.length >= 10);
  const adm = cookie; cookie = '';
  assert.equal((await call(live, 'POST', '/api/auth/login', { email: mgr.email, password: npw })).status, 200); assert.equal((await call(live, 'GET', '/api/admin/users')).status, 403);
  cookie = adm; assert.equal((await call(live, 'POST', `/api/admin/users/${mgr.id}/active`, { active: false })).status, 200);
  cookie = ''; assert.equal((await call(live, 'POST', '/api/auth/login', { email: mgr.email, password: npw })).status, 401);
  cookie = adm; await call(live, 'POST', `/api/admin/users/${mgr.id}/active`, { active: true });
  assert.equal((await call(live, 'POST', `/api/admin/users/${(ul.find(x => x.role === 'admin')).id}/active`, { active: false })).status, 400); ok('admin resets passwords, deactivates users, not self');
  await call(live, 'POST', '/api/auth/logout', {}); cookie = '';

  [live, noai, demo].forEach(s => s.srv.close()); ai.close();
  console.log('\nAll API tests passed.'); process.exit(0);
})().catch(e => { console.error('\nTEST FAILED:', e); process.exit(1); });
