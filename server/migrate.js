'use strict';
const cfg = require('./config');
const { open, migrate } = require('./db');
const db = open(cfg.dbPath);
const applied = migrate(db);
console.log(applied.length ? 'Applied: ' + applied.join(', ') : 'Database is up to date.', '(' + cfg.dbPath + ')');
