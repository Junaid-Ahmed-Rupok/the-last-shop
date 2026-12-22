import test from 'node:test';
import assert from 'node:assert/strict';
import { content as C, engine, difference } from '../helpers.js';
import { step } from '../../src/engine/util.js';
import { pack, unpack } from '../../src/platform/save.js';

// A generator of random, mostly valid actions; anything invalid must simply be refused.
function player(seed) { let s = seed * 7717 + 3; const r = () => { const [v, n] = step(s); s = n; return v; }; return { r, i: n => Math.floor(r() * n), of: a => a[Math.floor(r() * a.length)] }; }
function randomAction(S, k) {
  const shop = S.shops[S.active], p = () => k.of(C.products).id, sh = () => k.i(shop.shelves.length + 1);
  if (S.phase === 'open') return k.of([{ type: 'serve' }, { type: 'serve' }, { type: 'serve' }, { type: 'attend' }, { type: 'stance', id: k.of(['brisk', 'steady', 'attentive']) }, { type: 'answer', index: k.i(3) }, { type: 'order', supplier: 'swift', items: { [p()]: k.i(9) } }, { type: 'skip' }, { type: 'close' }]);
  if (S.phase === 'close') return k.of([{ type: 'nextDay' }, { type: 'nextDay' }, { type: 'nextDay' }, { type: 'repay', amount: k.i(40000) }, { type: 'upgrade', id: k.of(C.upgrades.items).id }, { type: 'cleaning', on: k.r() < 0.5 }, { type: 'hire', id: k.of(S.candidates)?.id }, { type: 'branch', loc: k.of(C.locations.neighbourhoods).id }, { type: 'visit', shop: k.i(5) }]);
  const sup = k.of(C.suppliers);
  return k.of([{ type: 'open' }, { type: 'open' }, { type: 'order', supplier: sup.id, items: Object.fromEntries([0, 1, 2, 3].map(() => [k.of(sup.products), k.i(4) * 12])), credit: k.r() < 0.2, express: k.r() < 0.2 }, { type: 'order', supplier: 'marlow', items: engine.planRestock(S, 'marlow') }, { type: 'assign', shelf: sh(), slot: k.i(3), product: k.r() < 0.2 ? null : p() }, { type: 'swapSlots', a: [sh(), k.i(3)], b: [sh(), k.i(3)] }, { type: 'fillSlots' }, { type: 'moveShelf', shelf: sh(), pos: k.i(16) }, { type: 'removeShelf', shelf: sh() }, { type: 'setPrice', product: p(), price: k.i(9000) }, { type: 'setAllPrices', ratio: 0.6 + k.r() }, { type: 'promote', product: p(), off: k.of([0, 10, 20, 30]) }, { type: 'campaign', id: k.of(C.upgrades.campaigns).id }, { type: 'sweep' }, { type: 'upgrade', id: k.of(C.upgrades.items).id }, { type: 'negotiate', supplier: sup.id, ask: k.of(['price', 'minimum', 'speed', 'credit']), offer: k.of(['volume', 'commitment', 'prompt', 'goodwill']), push: 1 + k.i(3) }, { type: 'endNegotiation' }, { type: 'choose', ...(S.queue[0] ?? { id: 'x', kind: 'event' }), index: k.i(3) }, { type: 'hire', id: k.of(S.candidates)?.id }, { type: 'dismiss', id: k.of(shop.staff)?.id }, { type: 'raise', id: k.of(shop.staff)?.id }, { type: 'online', on: k.r() < 0.7 }, { type: 'delivery', on: k.r() < 0.7 }, { type: 'delegate', shop: k.i(3), on: true }, { type: 'cancelOrder', id: S.orders[0]?.id }, { type: 'repay', amount: k.i(20000) }, { type: 'visit', shop: k.i(3) }]);
}
const modes = i => (i % 10 === 9 ? { scenario: k => C.scenarios[k % C.scenarios.length].id } : {});
function noNaN(v, path = '') { if (typeof v === 'number') assert.ok(Number.isFinite(v), path); else if (v && typeof v === 'object') for (const k in v) noNaN(v[k], `${path}.${k}`); }

test('200 random seeds of random actions keep the books balanced', () => {
  let days = 0, done = 0;
  for (let i = 0; i < 200; i++) {
    const k = player(i + 1), rich = i % 3 === 0;
    let S = engine.newGame({ seed: 'prop' + i, difficulty: ['relaxed', 'normal', 'hard'][i % 3], scenario: modes(i).scenario?.(i) });
    if (rich) { S.cash += 1500000; S.opening.cash += 1500000; S.opening.equity += 1500000; S.unlocked = C.progression.unlocks.map(u => u.id); if (S.mode === 'campaign') { S.mode = 'endless'; } }
    for (let a = 0; a < 260 && S.phase !== 'ended'; a++) {
      const was = S.day; const res = engine.dispatch(S, randomAction(S, k)); S = res.state; if (res.effects[0]?.type !== 'refused') done++;
      assert.ok(S.rep >= 0 && S.rep <= 100);
      if (S.day !== was || S.phase === 'close') { days++; const p = engine.audit(S); assert.deepEqual(p, [], `seed ${i} day ${S.day}: ${p[0]}`); }
    }
    noNaN({ ...S, ledger: S.ledger.slice(-200) }); assert.deepEqual(engine.audit(S), []);
  }
  assert.ok(days > 2000 && done > 15000, `${days} days, ${done} actions`);
});
test('replay: saving and reloading at every step gives the same final state', () => {
  for (let i = 0; i < 12; i++) {
    const seed = 'rep' + i, a = player(i + 50), b = player(i + 50); let X = engine.newGame({ seed }), Y = engine.newGame({ seed });
    for (let n = 0; n < 200; n++) { X = engine.dispatch(X, randomAction(X, a)).state; Y = unpack(pack(Y), engine).state; Y = engine.dispatch(Y, randomAction(Y, b)).state; }
    assert.equal(difference(Y, X), null);
  }
});
