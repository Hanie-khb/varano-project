'use strict';
/* Creates (or resets) the first admin on an EMPTY production database — no sample data.
     ADMIN_EMAIL=you@domain.ir node scripts/init-admin.js
   The password is generated, printed once, and never written to disk.            */
const cfg = require('../server/config');
const { open, migrate } = require('../server/db');
const { hashPassword, randomPassword } = require('../server/auth');
(async () => {
  const email = (process.env.ADMIN_EMAIL || process.argv[2] || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { console.error('Usage: ADMIN_EMAIL=you@domain.ir node scripts/init-admin.js'); process.exit(1); }
  const db = open(cfg.dbPath); migrate(db);
  const pw = randomPassword(), hash = await hashPassword(pw);
  const ex = db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if (ex) { db.prepare("UPDATE users SET password_hash=?, role='admin', shop_id=NULL, active=1 WHERE id=?").run(hash, ex.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(ex.id); }
  else db.prepare("INSERT INTO users (email,password_hash,name,role) VALUES (?,?,?,'admin')").run(email, hash, 'مدیر ورانو');
  console.log(`\nAdmin: ${email}\nPassword (shown once, change it after login): ${pw}\n`);
})().catch(e => { console.error(e); process.exit(1); });
