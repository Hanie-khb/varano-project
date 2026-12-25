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
  contactEmail: process.env.CONTACT_EMAIL || 'support@example.com',
  demoMode: bool(process.env.DEMO_MODE, false),                    // true = open admin panel, no login, writes not saved
  trustProxy: bool(process.env.TRUST_PROXY, false),                // true behind nginx / cPanel proxy
  sessionDays: parseInt(process.env.SESSION_DAYS || '14', 10),
  autoPublishReviews: bool(process.env.AUTO_PUBLISH_REVIEWS, false),
  aiKey: process.env.ANTHROPIC_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'claude-sonnet-5-5',
  aiBase: (process.env.AI_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
  webDir: path.join(__dirname, '..', 'web'),
  ipSalt: process.env.IP_SALT || 'varano',
  proxyHops: Math.max(1, parseInt(process.env.PROXY_HOPS || '1', 10)),   // number of trusted proxies in front (nginx = 1, Cloudflare + nginx = 2)
  paymentMode: (process.env.PAYMENT_MODE || 'sandbox').toLowerCase()       // 'sandbox' = fake gateway, no real money
};

/* Refuse to start a public site with unsafe settings. Returns {errors, warnings}. */
module.exports.check = function check(c = module.exports) {
  const errors = [], warnings = [];
  if (c.production) {
    if (!/^https:\/\//.test(c.siteUrl)) errors.push('SITE_URL must be the public https:// address (e.g. https://varano.ir)');
    if (!c.ipSalt || c.ipSalt === 'varano' || /change-me/i.test(c.ipSalt) || c.ipSalt.length < 16) errors.push('IP_SALT must be a random string of at least 16 characters');
    if (c.demoMode && !process.env.ALLOW_DEMO_IN_PRODUCTION) errors.push('DEMO_MODE=true opens the admin panel to everyone: set DEMO_MODE=false (or ALLOW_DEMO_IN_PRODUCTION=1 for a read-only presentation site)');
    if (!c.trustProxy) warnings.push('TRUST_PROXY is false: behind nginx every visitor will look like 127.0.0.1 and rate limits will be shared');
    if (c.paymentMode === 'sandbox') warnings.push('PAYMENT_MODE=sandbox: payments are simulated, no real money moves');
    if (c.autoPublishReviews) warnings.push('AUTO_PUBLISH_REVIEWS=true: reviews are published without moderation');
  }
  return { errors, warnings };
};
