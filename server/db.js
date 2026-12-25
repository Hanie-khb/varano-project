'use strict';
const fs = require('fs');
const path = require('path');

// Prefer Node's built-in SQLite (Node >= 22.13, no install needed); fall back to better-sqlite3.
let Database;
try { ({ DatabaseSync: Database } = require('node:sqlite')); }
catch {
  try { Database = require('better-sqlite3'); }
  catch { throw new Error('SQLite driver not found: use Node >= 22.13 or run "npm i better-sqlite3".'); }
}

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT)');
  const dir = path.join(__dirname, 'migrations');
  const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version));
  const applied = [];
  for (const f of fs.readdirSync(dir).filter(f => /^\d+_.+\.sql$/.test(f)).sort()) {
    const v = parseInt(f, 10);
    if (done.has(v)) continue;
    tx(db, () => {
      db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
      db.prepare('INSERT INTO schema_migrations (version,name,applied_at) VALUES (?,?,?)').run(v, f, new Date().toISOString());
    });
    applied.push(f);
  }
  return applied;
}

module.exports = { open, tx, migrate };
