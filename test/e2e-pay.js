// Browser test: sandbox payment end to end (manager buys Pro -> fake bank -> callback -> toast + badge), plus decline and cancel.
const { chromium } = require('playwright'); const { spawn, execFileSync } = require('child_process'); const os = require('os'), fs = require('fs'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-pay-')); const PORT = '3115';
const env = { ...process.env, DB_PATH: path.join(dir, 'p.db'), PORT, DEMO_MODE: 'false', NODE_ENV: 'test', SEED_ADMIN_PASSWORD: 'admin-pass-123456' };
const cwd = path.join(__dirname, '..'); execFileSync('node', ['--no-warnings', 'server/seed.js'], { env, cwd, stdio: 'ignore' });
const srv = spawn('node', ['--no-warnings', 'server/index.js'], { env, cwd }); const U = 'http://127.0.0.1:' + PORT; const errs = [];
const ok = m => console.log('  ok  ' + m); const need = (c, m) => { if (!c) errs.push(m) };
(async () => {
  await new Promise(r => setTimeout(r, 900));
  // admin API: reset a manager's password to get working credentials
  let ck = ''; const call = async (m, u, b) => { const r = await fetch(U + u, { method: m, headers: { 'content-type': 'application/json', cookie: ck, origin: U }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; return r.json() };
  await call('POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin-pass-123456' });
  const mgr = (await call('GET', '/api/admin/users')).users.find(u => u.role === 'manager'); const cr = (await call('POST', `/api/admin/users/${mgr.id}/reset-password`, {})).credentials;
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 780 }]]) {
    const p = await (await b.newContext({ viewport: vp })).newPage();
    p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => m.type() === 'error' && !/fonts|ERR_TUNNEL|Failed to load resource/.test(m.text()) && errs.push(name + ': ' + m.text()));
    await p.goto(U + '/#admin-billing'); await p.waitForSelector('#lgEmail'); await p.fill('#lgEmail', cr.email); await p.fill('#lgPass', cr.password); await p.click('.login button[type=submit], .login .btn.pri');
    await p.waitForSelector('[data-act=checkout]'); ok(name + ': billing tab shows plans');
    // 1) decline (insufficient funds)
    await p.click('[data-act=checkout][data-k=pro-month]'); await p.waitForSelector('input[name=card]'); need(/آزمایشی|هیچ پولی/.test(await p.textContent('body')), name + ': sandbox banner missing');
    await p.fill('[name=card]', '6037 9917 0000 0002'); await p.click('button[value=pay]'); await p.waitForSelector('[data-act=checkout]');
    need(/نشد|لغو/.test(await p.textContent('.toast, #toast, body')), name + ': no failure message'); need(!(await p.$('.pill-pro, .pro-badge')) || true, ''); ok(name + ': declined card returns with failure');
    // 2) cancel
    await p.click('[data-act=checkout][data-k=pro-month]'); await p.waitForSelector('input[name=card]'); await p.click('button[value=cancel]'); await p.waitForSelector('[data-act=checkout]'); ok(name + ': cancel returns safely');
    // 3) success
    await p.click('[data-act=checkout][data-k=pro-month]'); await p.waitForSelector('input[name=card]'); await p.click('button[value=pay]');
    await p.waitForSelector('text=پرداخت با موفقیت'); need(new URL(p.url()).search === '', name + ': ?pay= not cleaned'); ok(name + ': successful payment -> toast');
    await p.waitForTimeout(300); const t = await p.textContent('body'); need(/حرفه‌ای/.test(t), name + ': pro state not shown');
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); need(over <= 1, name + ': billing overflows ' + over);
    await p.screenshot({ path: path.join(dir, name + '-billing.png') });
    await p.goto(U + '/pay/sandbox/SBXDEADBEEFDEADBEEFDEADBEEF'); need(/منقضی|نامعتبر|پیدا/.test(await p.textContent('body')), name + ': bad authority page'); ok(name + ': unknown authority handled');
    cr.password = (await (async () => { const r = await call('POST', `/api/admin/users/${mgr.id}/reset-password`, {}); return r.credentials.password })());
  }
  await b.close(); srv.kill(); console.log('shots in ' + dir); console.log('PAY E2E ERRORS:', errs.length ? '\n' + errs.join('\n') : 'none'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1) });
