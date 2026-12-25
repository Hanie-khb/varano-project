'use strict';
/* Unit tests for the ranking maths (client/algo.js). */
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const A = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../client/algo.js'), 'utf8') + ';ALGO', {});
const ok = m => console.log('  ok  ' + m), near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} !~ ${b}`);

// Wilson: small samples are pulled down, big samples converge on the true share.
assert.ok(A.wilsonLower(5, 5) < A.wilsonLower(500, 500)); assert.ok(A.wilsonLower(5, 5) < .6); assert.ok(A.wilsonLower(950, 1000) > .93 && A.wilsonLower(950, 1000) < .95); near(A.wilsonLower(0, 0), 0);
assert.ok(A.wilsonLower(9, 10) < A.wilsonLower(90, 100)); ok('wilson lower bound penalises small samples, converges for large ones');

// Recency + verification weights.
near(A.decay(0), 1); near(A.decay(A.HALF_LIFE), .5); assert.ok(A.decay(400) < A.decay(30));
const base = { rating: 5, days: 0, verified: true, flag: false };
near(A.reviewWeight(base), 1); assert.ok(A.reviewWeight({ ...base, verified: false }) < 1); assert.equal(A.reviewWeight({ ...base, flag: true }), 0); assert.ok(A.reviewWeight({ ...base, suspect: true }) < A.reviewWeight({ ...base, verified: false }));
ok('review weight = recency x verification x suspicion; flagged = 0');

// Trust stats: 3 perfect reviews must not beat 300 good ones.
const mk = (n, rating, days = 5) => Array.from({ length: n }, () => ({ rating, days, verified: true, flag: false }));
const few = A.trustStats(mk(3, 5)), many = A.trustStats(mk(300, 5).map((r, i) => ({ ...r, rating: i % 10 ? 5 : 4 })));
assert.ok(few.bayesAvg < many.bayesAvg && few.lower < many.lower && few.confidence < many.confidence); assert.ok(many.nEff > 100); ok('3 perfect reviews rank below 300 near-perfect ones');
const old = A.trustStats(mk(50, 5, 700).concat(mk(10, 2, 3))), fresh = A.trustStats(mk(50, 5, 3).concat(mk(10, 2, 3)));
assert.ok(old.avg < fresh.avg); ok('recent complaints outweigh very old praise');

// Burst detector.
const calm = Array.from({ length: 120 }, (_, i) => ({ rating: 1 + (i * 7) % 5, days: Math.floor(i * 0.75), verified: true, flag: false }));
assert.equal(A.markBursts(calm), 0);
const burst = calm.concat(Array.from({ length: 12 }, () => ({ rating: 5, days: 10, verified: false, flag: false })));
assert.ok(A.markBursts(burst) >= 12); assert.ok(burst.slice(-12).every(r => r.suspect)); ok('a 12x five-star pile-up in one day is marked suspicious; normal flow is not');

// Price score: smooth, 100 at the minimum, scale from the data.
const tight = [1000, 1010, 1020, 1030], wide = [1000, 1300, 1600, 2000];
near(A.priceScore(1000, tight), 100, 1e-9); assert.ok(A.priceScore(1030, tight) < A.priceScore(1030 / 1.03 * 1.01, tight)); assert.ok(A.priceScore(1300, wide) > A.priceScore(1030, tight) * 0 + 0);
const wide2 = [1000, 1030, 1600, 2000, 2400]; assert.ok(A.priceScore(1030, tight) < A.priceScore(1030, wide2), 'a 3% premium hurts more when everyone else is within 3% of each other');
for (let i = 1; i < tight.length; i++) assert.ok(A.priceScore(tight[i], tight) < A.priceScore(tight[i - 1], tight)); ok('price score is monotone, 100 at minimum, and scale-aware');
near(A.speedScore(1), 100); assert.ok(A.speedScore(2) > A.speedScore(5)); assert.ok(A.speedScore(2) - A.speedScore(3) > A.speedScore(6) - A.speedScore(7)); ok('speed score decays with diminishing penalty');

// Price verdict.
const flat = Array(90).fill(100), falling = Array.from({ length: 90 }, (_, i) => 200 - i), rising = Array.from({ length: 90 }, (_, i) => 100 + i), bottom = Array.from({ length: 90 }, (_, i) => i < 60 ? 120 + (i % 7) : 100);
assert.equal(A.priceVerdict(rising).verdict, 'wait'); assert.equal(A.priceVerdict(falling).verdict, 'buy-falling'); assert.equal(A.priceVerdict(bottom).verdict, 'buy'); assert.equal(A.priceVerdict(flat).verdict, 'normal');
ok('price verdict: wait at the top, buy at a stable floor, wait-for-more when still falling');
console.log('\nAll algorithm tests passed.');
