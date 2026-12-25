'use strict';
const fs = require('fs');
const path = require('path');

// Minimal .env loader (no dependency). Real environment variables win.
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const bool = (v, d) => v == null || v === '' ? d : /^(1|true|yes|on)$/i.test(v);

module.exports = {
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '127.0.0.1',
  production: process.env.NODE_ENV === 'production',
  dbPath: path.resolve(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'varano.db')),
  siteUrl: (process.env.SITE_URL || '').replace(/\/$/, ''),        // e.g. https://varano.ir
  demoMode: bool(process.env.DEMO_MODE, false),                    // true = open admin panel, no login, writes not saved
  trustProxy: bool(process.env.TRUST_PROXY, false),                // true behind nginx / cPanel proxy
  sessionDays: parseInt(process.env.SESSION_DAYS || '14', 10),
  autoPublishReviews: bool(process.env.AUTO_PUBLISH_REVIEWS, false),
  aiKey: process.env.ANTHROPIC_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'claude-sonnet-5-5',
  aiBase: (process.env.AI_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
  webDir: path.join(__dirname, '..', 'web')
};
