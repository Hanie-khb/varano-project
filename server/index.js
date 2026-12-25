'use strict';
const http = require('http');
const cfg = require('./config');
const { open, migrate } = require('./db');
const { createApp } = require('./app');

const chk = cfg.check();
chk.warnings.forEach(w => console.warn('[warn]', w));
if (chk.errors.length) { chk.errors.forEach(e => console.error('[config error]', e)); console.error('Refusing to start. Fix .env (see .env.example).'); process.exit(1); }

const db = open(cfg.dbPath);
const applied = migrate(db);
if (applied.length) console.log('Migrations applied:', applied.join(', '));
if (!db.prepare('SELECT COUNT(*) c FROM shops').get().c) console.log('Database has no shops yet: run "npm run seed" for sample data.');

const server = http.createServer(createApp(db, cfg));
server.headersTimeout = 20000; server.requestTimeout = 30000; server.keepAliveTimeout = 5000;
server.listen(cfg.port, cfg.host, () => console.log(`Varano listening on http://${cfg.host}:${cfg.port}  (demo=${cfg.demoMode}, db=${cfg.dbPath})`));

process.on('unhandledRejection', e => console.error('[unhandledRejection]', e));
process.on('uncaughtException', e => { console.error('[uncaughtException]', e); shutdown(); });
function shutdown() { server.close(() => { try { db.close(); } catch {} process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
