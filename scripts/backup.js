'use strict';
// Consistent online backup of the SQLite database:  npm run backup  [target-folder]
const path = require('path');
const fs = require('fs');
const cfg = require('../server/config');
const { open } = require('../server/db');
const dir = path.resolve(process.argv[2] || path.join(path.dirname(cfg.dbPath), 'backups'));
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'varano-' + new Date().toISOString().replace(/[:.]/g, '-') + '.db');
const db = open(cfg.dbPath);
db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
db.close();
// uploaded product photos live next to the database; mirror them too
const up = path.join(path.dirname(cfg.dbPath), 'uploads');
if (fs.existsSync(up)) fs.cpSync(up, path.join(dir, 'uploads'), { recursive: true });
// keep the newest 14 backups
fs.readdirSync(dir).filter(f => /^varano-.*\.db$/.test(f)).sort().reverse().slice(14).forEach(f => fs.unlinkSync(path.join(dir, f)));
console.log('backup written:', file);
