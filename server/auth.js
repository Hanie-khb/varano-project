'use strict';
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const N = 16384, R = 8, P = 1;

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(pw, salt, 64, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${h.toString('base64')}`;
}
async function verifyPassword(pw, stored) {
  const [alg, n, r, p, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const h = await scrypt(pw, Buffer.from(salt, 'base64'), 64, { N: +n, r: +r, p: +p });
  const exp = Buffer.from(hash, 'base64');
  return h.length === exp.length && crypto.timingSafeEqual(h, exp);
}
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
function newToken() { return crypto.randomBytes(32).toString('base64url'); }
function randomPassword() { return crypto.randomBytes(9).toString('base64url'); }

module.exports = { hashPassword, verifyPassword, sha256, newToken, randomPassword };
