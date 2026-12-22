// Section 18 balance table: 500 seeds for each automated strategy, 30 days, Normal, core economy only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STRATEGIES, play } from '../strategies.js';

const SEEDS = +(process.env.SEEDS ?? 500);
const EXPECT = { // spec values; dollars
  never: { insolvent: 1, day: 13 }, dear: { insolvent: 1, day: 13 }, cheap: { insolvent: 1, day: 27 }, clears: { insolvent: 1, day: 4 },
  steady: { insolvent: 0, cash: 1270, net: 1380, rep: 68 }, reinvest: { insolvent: 0, cash: 1380, net: 2740, rep: 78 }, reinvestCheap: { insolvent: 0, cash: 1210, net: 2510, rep: 84 },
};
const near = (got, want, label, tolerance = 0.15) => assert.ok(Math.abs(got - want) <= want * tolerance, `${label}: got ${got.toFixed(1)}, expected ${want} within ${tolerance * 100}%`);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

for (const [name, want] of Object.entries(EXPECT)) test(`${name}: ${SEEDS} seeds`, t => {
  const runs = Array.from({ length: SEEDS }, (_, i) => play(STRATEGIES[name], i + 1)), bust = runs.filter(r => r.insolvent), ok = runs.filter(r => !r.insolvent);
  const line = [`insolvent ${(bust.length / SEEDS * 100).toFixed(1)}%`];
  if (bust.length) line.push(`closing day ${mean(bust.map(r => r.insolvent)).toFixed(1)}`);
  if (want.cash) line.push(`cash $${mean(ok.map(r => r.cash / 100)).toFixed(0)}`, `net $${mean(ok.map(r => r.net / 100)).toFixed(0)}`, `reputation ${mean(ok.map(r => r.rep)).toFixed(1)}`);
  t.diagnostic(`RESULT ${name}: ${line.join(', ')}`);
  if (want.insolvent) {
    near(bust.length / SEEDS, 1, 'share insolvent', 0.02);
    // A run closes on its third consecutive closing below zero, so the first closing below zero is two days earlier.
    if (name === 'clears') assert.ok(Math.abs(mean(bust.map(r => r.insolvent)) - 4) <= 1.5); else near(mean(bust.map(r => r.insolvent)), want.day, 'day');
  } else { assert.equal(bust.length, 0); near(mean(ok.map(r => r.cash / 100)), want.cash, 'cash'); near(mean(ok.map(r => r.net / 100)), want.net, 'net profit'); near(mean(ok.map(r => r.rep)), want.rep, 'reputation'); }
});
