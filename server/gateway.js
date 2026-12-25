'use strict';
/* Payment gateway adapter. The app only talks to {request, verify}; the SANDBOX implementation below is a fake bank
   (its own table + a pay page) that behaves like Iranian redirect gateways:
     request()  -> authority + payUrl        (like POST .../request.json)
     user pays on the gateway page, then is redirected to callbackUrl?Authority=..&Status=OK|NOK
     verify()   -> server-to-server check that the money really moved (like POST .../verify.json), idempotent.
   To go live, add an adapter with the same two functions for the real provider and set PAYMENT_MODE. */
const crypto = require('crypto');

const TEST_CARDS = {
  '6037991700000001': { ok: true, label: 'پرداخت موفق' },
  '6037991700000002': { ok: false, message: 'موجودی کافی نیست' },
  '6037991700000003': { ok: false, message: 'خطای شبکهٔ بانک (timeout)' },
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fa = n => Number(n).toLocaleString('fa-IR');
const TTL = 15 * 60 * 1000;

function createGateway(db, cfg) {
  if (cfg.paymentMode !== 'sandbox') throw new Error(`PAYMENT_MODE=${cfg.paymentMode}: no adapter for this provider yet (only "sandbox" exists)`);
  const q = s => db.prepare(s);
  const now = () => new Date().toISOString();

  return {
    mode: 'sandbox',
    request({ amount, description, callbackUrl }) {
      const authority = 'SBX' + crypto.randomBytes(12).toString('hex').toUpperCase();
      q('INSERT INTO sandbox_transactions (authority,amount,description,callback_url) VALUES (?,?,?,?)').run(authority, amount, description || '', callbackUrl);
      return { authority, payUrl: '/pay/sandbox/' + authority };
    },
    /* Server-to-server check. ok only if the bank recorded a successful payment of exactly this amount. */
    verify({ authority, amount }) {
      const t = q('SELECT * FROM sandbox_transactions WHERE authority=?').get(authority);
      if (!t) return { ok: false, message: 'تراکنش پیدا نشد' };
      if (t.status !== 'success') return { ok: false, message: t.message || 'پرداخت انجام نشده است' };
      if (t.amount !== amount) return { ok: false, message: 'مبلغ تراکنش با سفارش یکسان نیست' };
      const already = !!t.verified;
      if (!already) q('UPDATE sandbox_transactions SET verified=1 WHERE authority=?').run(authority);
      return { ok: true, already, refId: t.ref_id, card: t.card_mask };
    },

    /* ----- the fake bank's own web pages ----- */
    page(authority, note) {
      const t = q('SELECT * FROM sandbox_transactions WHERE authority=?').get(authority);
      if (!t) return { status: 404, html: shell('تراکنش پیدا نشد', '<p class="err">این تراکنش وجود ندارد.</p>') };
      if (t.status !== 'created') return { status: 200, html: shell('پایان تراکنش', `<p>این تراکنش قبلاً ${t.status === 'success' ? 'با موفقیت انجام' : 'بسته'} شده است.</p><a class="btn" href="${esc(back(t, t.status === 'success'))}">بازگشت به فروشگاه</a>`) };
      if (Date.now() - Date.parse(t.created_at) > TTL) { q("UPDATE sandbox_transactions SET status='failed',message='مهلت پرداخت تمام شد' WHERE authority=?").run(authority); return { status: 410, html: shell('مهلت تمام شد', `<p class="err">مهلت ۱۵ دقیقه‌ای پرداخت تمام شد.</p><a class="btn" href="${esc(back(t, false))}">بازگشت</a>`) }; }
      const body = `<div class="amt"><span>مبلغ قابل پرداخت</span><b>${fa(t.amount)} تومان</b></div><p class="muted">${esc(t.description)}</p>${note ? `<p class="err">${esc(note)}</p>` : ''}
<form method="post" action="/pay/sandbox/${esc(authority)}" autocomplete="off">
 <label>شمارهٔ کارت<input name="card" inputmode="numeric" dir="ltr" value="6037 9917 0000 0001" required></label>
 <div class="two"><label>CVV2<input name="cvv" inputmode="numeric" dir="ltr" value="123"></label><label>انقضا<input name="exp" dir="ltr" value="12/09"></label></div>
 <label>رمز دوم پویا<input name="otp" inputmode="numeric" dir="ltr" value="12345"></label>
 <div class="row"><button class="btn pri" name="do" value="pay">پرداخت</button><button class="btn" name="do" value="cancel" formnovalidate>انصراف</button></div>
</form>
<details><summary>کارت‌های آزمایشی</summary><ul dir="ltr">
 <li><code>6037 9917 0000 0001</code> — پرداخت موفق</li><li><code>6037 9917 0000 0002</code> — موجودی کافی نیست</li><li><code>6037 9917 0000 0003</code> — خطای شبکه</li><li>هر شمارهٔ دیگر — کارت نامعتبر</li></ul></details>`;
      return { status: 200, html: shell('پرداخت امن (آزمایشی)', body) };
    },
    /* form submit on the gateway page: returns {redirect} or {status, html} to re-show the form */
    submit(authority, form) {
      const t = q('SELECT * FROM sandbox_transactions WHERE authority=?').get(authority);
      if (!t || t.status !== 'created') return { status: 409, html: shell('خطا', '<p class="err">این تراکنش دیگر قابل پرداخت نیست.</p>') };
      if (form.do === 'cancel') { q("UPDATE sandbox_transactions SET status='canceled',message='انصراف کاربر' WHERE authority=?").run(authority); return { redirect: back(t, false) }; }
      const card = String(form.card || '').replace(/\D/g, ''), c = TEST_CARDS[card], mask = card.length >= 10 ? card.slice(0, 6) + '******' + card.slice(-4) : null;
      if (!/^\d{16}$/.test(card)) return this.page(authority, 'شمارهٔ کارت باید ۱۶ رقم باشد.');
      if (c && c.ok) {
        q("UPDATE sandbox_transactions SET status='success',ref_id=?,card_mask=? WHERE authority=?").run(String(Math.floor(1e9 + crypto.randomInt(9e9))), mask, authority);
        return { redirect: back(t, true) };
      }
      q("UPDATE sandbox_transactions SET status='failed',message=?,card_mask=? WHERE authority=?").run(c ? c.message : 'کارت نامعتبر است', mask, authority);
      return { redirect: back(t, false) };
    },
  };
}
const back = (t, ok) => `${t.callback_url}${t.callback_url.includes('?') ? '&' : '?'}Authority=${encodeURIComponent(t.authority)}&Status=${ok ? 'OK' : 'NOK'}`;

function shell(title, body) {
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} | درگاه آزمایشی</title>
<style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;font-family:Vazirmatn,Tahoma,sans-serif;background:#f3f8fd;color:#1c2b3a;display:grid;place-items:start center;min-height:100vh;padding:0 0 40px}
.warn{width:100%;background:#d3ee86;color:#33430c;text-align:center;font-weight:800;padding:10px 12px;font-size:14px;line-height:1.7}
.card{margin:24px 16px 0;width:min(440px,calc(100% - 32px));background:#fff;border:2px solid #d6e4f2;border-radius:20px;padding:24px;box-shadow:0 18px 34px -22px rgba(43,114,189,.3)}
h1{margin:0 0 14px;font-size:20px}.amt{display:flex;justify-content:space-between;align-items:center;background:#f2fad6;border-radius:14px;padding:14px 16px;margin-bottom:10px}.amt b{font-size:22px;color:#1e5a9c}
.muted{color:#475b70;font-size:13px}.err{background:#fde4e2;color:#b3261e;border-radius:10px;padding:10px 12px;font-weight:700}
label{display:block;font-size:13px;font-weight:700;margin:12px 0 0}input{width:100%;margin-top:6px;padding:12px;border:2px solid #bcd0e4;border-radius:12px;font:inherit;font-size:16px;background:#fff}
input:focus{outline:none;border-color:#2b72bd;box-shadow:0 0 0 4px rgba(43,114,189,.2)}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.row{display:flex;gap:10px;margin-top:18px}
.btn{display:inline-block;text-align:center;padding:12px 18px;border:2px solid #bcd0e4;border-radius:12px;background:#fff;font:inherit;font-weight:800;cursor:pointer;color:#1c2b3a;text-decoration:none}.btn.pri{flex:1;background:#2b72bd;border-color:#2b72bd;color:#fff}
details{margin-top:18px;font-size:13px}summary{cursor:pointer;font-weight:700}code{background:#e9f2fb;padding:2px 6px;border-radius:6px}
</style></head><body><div class="warn">⚠ درگاه آزمایشی (Sandbox) — این صفحه بانک واقعی نیست و هیچ پولی کسر نمی‌شود. کارت واقعی وارد نکنید.</div>
<main class="card"><h1>${esc(title)}</h1>${body}</main></body></html>`;
}
module.exports = { createGateway, TEST_CARDS };
