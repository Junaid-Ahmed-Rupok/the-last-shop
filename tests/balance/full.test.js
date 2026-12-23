// Full game: events, rivals, employees, suppliers and story on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { content as C, engine, run, wholeDay } from '../helpers.js';
import { STRATEGIES, play } from '../strategies.js';
import { BOTS, ENGAGED, playFull } from '../fullbot.js';
import { ALL_FEATURES } from '../../src/engine/index.js';

const N = +(process.env.FULL_SEEDS ?? 100);
for (const [difficulty, floor] of [['normal', 0.9], ['hard', 0.7]]) test(`the reinvesting strategy survives at least ${floor * 100}% on ${difficulty}`, t => {
  let alive = 0; for (let s = 1; s <= N; s++) { const r = play(STRATEGIES.reinvest, `full${s}`, { difficulty, features: ALL_FEATURES }); if (!r.insolvent) alive++; assert.deepEqual(engine.audit(r.S), []); }
  t.diagnostic(`RESULT survival on ${difficulty}: ${(alive / N * 100).toFixed(0)}%`); assert.ok(alive / N >= floor);
});
test('no supplier, price level or play style is best in every run', t => {
  const wins = {}, ends = {}; const seeds = Math.min(N, 60);
  for (let s = 1; s <= seeds; s++) { let best = null; for (const k in BOTS) { const r = playFull(BOTS[k], `style${s}`); (ends[k] ??= {})[r.ending] = (ends[k][r.ending] ?? 0) + 1; if (!best || r.worth > best.w) best = { k, w: r.worth }; } wins[best.k] = (wins[best.k] ?? 0) + 1; }
  t.diagnostic(`RESULT best style by run: ${JSON.stringify(wins)}`); for (const k in ends) t.diagnostic(`RESULT endings ${k}: ${JSON.stringify(ends[k])}`);
  assert.ok(Object.keys(wins).length >= 3); assert.ok(Math.max(...Object.values(wins)) / seeds < 0.75);
});
test('Hard punishes weak play, and an engaged player can still finish first', t => {
  const n = 40, runs = bot => Array.from({ length: n }, (_, i) => playFull(bot, `hard${i}`, 'hard')), share = (l, f) => l.filter(f).length / n, high = runs(BOTS.high), passive = runs(BOTS.bulk), engaged = runs(ENGAGED), alive = r => r.survived, first = r => r.ending === 'finest';
  t.diagnostic(`RESULT Hard: dear prices survive ${share(high, alive) * 100}%; passive bulk buyer survives ${share(passive, alive) * 100}%, first ${share(passive, first) * 100}%; engaged player survives ${share(engaged, alive) * 100}%, first ${share(engaged, first) * 100}%`);
  assert.ok(share(high, alive) < 0.9); assert.ok(share(engaged, alive) >= 0.7); assert.ok(share(engaged, first) > 0.1 && share(engaged, first) < 0.8);
});
test('no product is the top earner in every run', t => {
  const top = {}; for (let s = 1; s <= 30; s++) { const { S } = playFull(BOTS.reference, `prod${s}`), p = engine.report(S, 1, 30).products, b = Object.entries(p).sort((a, b) => (b[1].revenue - b[1].cogs) - (a[1].revenue - a[1].cogs))[0][0]; top[b] = (top[b] ?? 0) + 1; }
  t.diagnostic(`RESULT top product by run: ${JSON.stringify(top)}`); assert.ok(Object.keys(top).length > 1);
});
for (const sc of C.scenarios) test(`challenge "${sc.name}" can be won in gold and lost`, t => {
  const seen = {}; for (const k in BOTS) for (let s = 1; s <= 12; s++) { const r = playFull({ ...BOTS[k], shelves: sc.setup.maxShelves ?? 6 }, `ch${s}`, 'normal', { scenario: sc.id }).S.result; seen[r] = (seen[r] ?? 0) + 1; }
  let S = engine.newGame({ seed: 1, scenario: sc.id }); while (S.phase !== 'ended') { S = wholeDay(S); if (S.phase !== 'ended') S = run(S, { type: 'nextDay' }); }
  t.diagnostic(`RESULT ${sc.name}: ${JSON.stringify(seen)}; doing nothing: ${S.result}`); assert.equal(S.result, 'lost'); assert.ok(seen.gold > 0 && (seen.silver ?? 0) + (seen.bronze ?? 0) > 0);
});
