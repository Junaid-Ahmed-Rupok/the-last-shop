import test from 'node:test';
import assert from 'node:assert/strict';
import { content as C, rawContent, engine, run, attempt, wholeDay, difference } from '../helpers.js';
import { buildContent } from '../../src/engine/content.js';
import { CORE_FEATURES, ALL_FEATURES } from '../../src/engine/index.js';
import { units, takeStock, addStock, expire, referencePrice } from '../../src/engine/shop.js';
import { compact } from '../../src/engine/ledger.js';

const core = (o = {}) => engine.newGame({ seed: 'unit', features: CORE_FEATURES, ...o });
const refuse = (S, a, re) => { const r = engine.dispatch(S, a); assert.equal(r.effects[0].type, 'refused'); if (re) assert.match(r.effects[0].reason, re); assert.equal(r.state, S); };

test('starting state matches the specification', () => {
  const S = core();
  assert.equal(S.opening.cash, 250000); assert.equal(S.cash, 125000); assert.equal(S.loan, 120000); assert.equal(S.rep, 35);
  assert.equal(S.shops[0].shelves.length, 4); assert.equal(units(S.shops[0], 'coffee'), 10); assert.deepEqual(engine.audit(S), []);
  assert.equal(engine.report(S, 1).net, 0, 'opening liabilities are not Day 1 expenses');
});
test('content counts meet the minimums', () => {
  const n = c => C.products.filter(p => p.category === c).length;
  assert.deepEqual(['Food', 'Household', 'Stationery', 'Personal care', 'Electronics', 'Seasonal', 'Luxury'].map(n), [10, 6, 5, 5, 5, 5, 4]);
  assert.ok(C.suppliers.length >= 6 && C.events.length >= 30 && C.scenarios.length >= 6 && C.progression.achievements.length >= 25 && C.progression.ranks.length === 8 && C.story.endings.length >= 5);
  assert.ok(C.events.filter(e => e.choices.length >= 2).length >= 20);
  assert.ok(C.upgrades.items.filter(u => u.kind === 'decor').length >= 8);
});
test('invalid content names the file, entry and field', () => {
  const raw = rawContent(); raw.products[3].referencePrice = 'free';
  assert.throws(() => buildContent(raw), /products\.json: entry "coffee", field "referencePrice"/);
  const raw2 = rawContent(); raw2.events[0].effects = [{ k: 'explode', v: 1 }];
  assert.throws(() => buildContent(raw2), /events\.json: entry "heat_soda", field "effects\[0\]\.k"/);
});
test('new product, supplier, event, scenario and location need only JSON', async () => {
  const { createEngine } = await import('../../src/engine/index.js');
  const raw = rawContent();
  raw.products.push({ ...raw.products[0], id: 'crumpets', name: 'Crumpets', supplierIds: ['mill'] });
  raw.suppliers.push({ ...raw.suppliers[0], id: 'mill', name: 'The Mill', products: ['crumpets'] });
  raw.events.push({ ...raw.events[0], id: 'crumpet_day', effects: [{ k: 'demand', target: 'crumpets', v: 5, days: 1 }] });
  raw.scenarios.push({ ...raw.scenarios[0], id: 'crumpets_only', setup: { cash: 50000, bills: 0, loan: 0, products: ['crumpets'], stock: {} } });
  raw.locations.neighbourhoods.push({ ...raw.locations.neighbourhoods[1], id: 'moor', name: 'The Moor' });
  const e = createEngine(buildContent(raw)); let S = e.newGame({ seed: 1, scenario: 'crumpets_only' });
  S = e.dispatch(S, { type: 'order', supplier: 'mill', items: { crumpets: 20 } }).state;
  S = e.dispatch(S, { type: 'open' }).state; S = e.dispatch(S, { type: 'close' }).state;
  assert.equal(S.phase, 'close'); assert.ok(e.report(S).revenue > 0); assert.deepEqual(e.audit(S), []);
});
test('batches sell oldest first at weighted average cost, and value always reaches zero', () => {
  const S = core(), shop = S.shops[0];
  addStock(C, S, shop, 'bread', 3, 500); S.day = 2; addStock(C, S, shop, 'bread', 4, 601);
  assert.deepEqual(shop.stock.bread.b, [[3, 4], [4, 5]]);
  const a = takeStock(shop, 'bread', 4); assert.equal(a.cost, Math.round(1101 * 4 / 7)); assert.deepEqual(shop.stock.bread.b, [[3, 5]]);
  takeStock(shop, 'bread', 3); assert.equal(shop.stock.bread.v, 0); assert.equal(takeStock(shop, 'bread', 1).q, 0);
});
test('expired stock leaves at opening of its last day and is a write-off', () => {
  let S = run(core(), { type: 'setAllPrices', ratio: 2 }, { type: 'order', supplier: 'marlow', items: { bread: 40 } });
  for (let i = 0; i < 3; i++) S = run(wholeDay(S), { type: 'nextDay' });
  assert.equal(S.day, 4); assert.equal(units(S.shops[0], 'bread'), 0);
  assert.ok(engine.report(S, 4).writeoffs > 0); assert.deepEqual(engine.audit(S), []);
});
test('a slot holds 24 / size units and the shelf limits what can sell', () => {
  const S = core(); assert.equal(engine.lib.slotCapacity(C, 'bread'), 24); assert.equal(engine.lib.slotCapacity(C, 'desklamp'), 8);
  const o = run(S, { type: 'order', supplier: 'marlow', items: { bread: 60 } }, { type: 'open' });
  assert.equal(o.shops[0].open.shelf.bread, 24);
});
test('purchase chance follows price: dearer sells less, promotions sell more', () => {
  const sold = (ratio, promo) => { let n = 0; for (let s = 0; s < 30; s++) { let S = core({ seed: 'p' + s }); S = run(S, { type: 'order', supplier: 'marlow', items: { bread: 24 } }, { type: 'setPrice', product: 'bread', price: Math.round(280 * ratio) }); if (promo) S = run(S, { type: 'promote', product: 'bread', off: 10 }); n += engine.report(wholeDay(S)).products.bread?.units ?? 0; } return n; };
  const a = sold(1), b = sold(1.3), c = sold(0.8); assert.ok(c > a && a > b * 1.5, `${c} ${a} ${b}`); assert.ok(sold(1, true) > a);
});
test('every visitor gives a reason for each lost sale', () => {
  let S = run(core({ features: { ...CORE_FEATURES } }), { type: 'open' }); const seen = new Set();
  while (engine.check(S, { type: 'serve' }) === null) { const r = engine.dispatch(S, { type: 'serve' }); S = r.state; for (const e of r.effects) if (e.type === 'visitor') for (const it of e.rec.items) seen.add(it.res); }
  for (const s of seen) assert.ok(['buy', 'stockout', 'expensive', 'budget', 'queue', 'notstocked'].includes(s), s);
  assert.ok(seen.has('notstocked') && seen.has('expensive'));
});
test('revenue and profit follow the definitions', () => {
  const S = wholeDay(run(core(), { type: 'order', supplier: 'marlow', items: { bread: 14, milk: 14 } })), r = engine.report(S);
  assert.equal(r.gross, r.revenue - r.cogs); assert.equal(r.net, r.gross - r.writeoffs - r.opex - r.depreciation - r.interest);
  assert.equal(r.rent + r.utilities + r.upkeep, 9500); assert.equal(r.interest, 1200);
});
test('refunds reduce revenue, not stock', () => {
  let S, i = 0;
  do { S = run(engine.newGame({ seed: 'r' + i++, features: { ...ALL_FEATURES, story: false } }), { type: 'open' }); while (!S.pending && engine.check(S, { type: 'serve' }) === null) S = run(S, { type: 'serve' }); } while (S.pending?.id !== 'refund');
  const before = engine.report(S), price = S.pending.price, stock = engine.lib.inventoryValue(S); S = run(S, { type: 'answer', index: 0 });
  assert.equal(engine.report(S).revenue, before.revenue - price); assert.equal(engine.lib.inventoryValue(S), stock); assert.deepEqual(engine.audit(S), []);
});
test('upgrades leave cash at once and are charged over 60 days', () => {
  let S = run(core(), { type: 'upgrade', id: 'lighting' }); assert.equal(S.cash, 125000 - 22000); assert.equal(engine.report(S).net, 0);
  S = wholeDay(S); assert.equal(engine.report(S).depreciation, Math.round(22000 / 60)); refuse(S, { type: 'upgrade', id: 'lighting' }, /own/);
});
test('removing a shelf refunds 40% and returns its stock to storage', () => {
  let S = run(core(), { type: 'upgrade', id: 'shelf' }); const cash = S.cash, stock = engine.lib.inventoryValue(S);
  S = run(S, { type: 'removeShelf', shelf: 0 }); assert.equal(S.cash - cash, 10400); assert.equal(engine.lib.inventoryValue(S), stock); assert.deepEqual(engine.audit(S), []);
});
test('loan: 1% a day, instalments every seventh day, free early repayment', () => {
  let S = core(); for (let d = 1; d <= 7; d++) { S = wholeDay(S); if (d < 7) S = run(S, { type: 'nextDay' }); }
  assert.equal(S.loan, 90000); assert.equal(engine.report(S).interest, 1200); assert.equal(engine.report(S).flow.loan, -30000);
  const net = engine.report(S).net; S = run(S, { type: 'repay', amount: 10000 }); assert.equal(S.loan, 80000); assert.equal(engine.report(S).net, net, 'principal never touches profit');
  refuse(S, { type: 'repay', amount: 90000 }); refuse(S, { type: 'repay', amount: -5 }); refuse(S, { type: 'repay', amount: 1.5 });
});
test('insolvency needs three consecutive closings below zero, with warnings', () => {
  let S = run(core(), { type: 'repay', amount: 120000 }), warned = []; S = run(S, { type: 'clearSlots' });
  while (S.phase !== 'ended') { const r = engine.dispatch(run(S, { type: 'open' }), { type: 'close' }); warned.push(...r.effects.filter(e => e.type === 'overdrawn').map(e => e.times)); S = r.state; if (S.phase !== 'ended') S = run(S, { type: 'nextDay' }); }
  assert.deepEqual(warned, [1, 2, 3]); assert.equal(S.ending, 'closed');
});
test('reputation change is capped at three points and gains shrink near the top', () => {
  const S = wholeDay(core()); assert.ok(Math.abs(S.rep - 35) <= 3.0001);
  const T = core(); T.rep = 95; const U = wholeDay(T); assert.ok(U.rep - 95 <= 3 * 5 / 65 + 1e-9);
});
test('dispatch is pure: same input, same output, and the input is untouched', () => {
  const S = run(engine.newGame({ seed: 'pure' }), { type: 'phase', to: 'buy' }), copy = JSON.stringify(S);
  const a = engine.dispatch(S, { type: 'open' }), b = engine.dispatch(S, { type: 'open' });
  assert.equal(difference(a, b), null); assert.ok(JSON.stringify(S) === copy);
});
test('skipping gives the same result as serving one visitor at a time', () => {
  for (let s = 0; s < 12; s++) {
    const S = run(engine.newGame({ seed: 'skip' + s }), { type: 'open' }); let W = S;
    while (engine.check(W, { type: 'serve' }) === null) W = run(W, { type: 'serve' });
    assert.equal(difference(run(W, { type: 'close' }), run(S, { type: 'skip' }, { type: 'close' })), null);
    assert.equal(difference(run(W, { type: 'close' }), run(S, { type: 'close' })), null);
  }
});
test('compacting the ledger changes no report', () => {
  let S = core(); for (let d = 0; d < 4; d++) S = run(wholeDay(attempt(S, { type: 'order', supplier: 'marlow', items: { bread: 12, milk: 12 } })), { type: 'nextDay' });
  const before = [1, 2, 3, 4].map(d => JSON.stringify(engine.report(S, d))), rows = S.ledger.length; compact(S, 0);
  assert.ok(S.ledger.length < rows); assert.deepEqual([1, 2, 3, 4].map(d => JSON.stringify(engine.report(S, d))), before); assert.deepEqual(engine.audit(S), []);
});
test('a full day simulates in under 50 ms', () => {
  const S = run(engine.newGame({ seed: 'speed' }), { type: 'open' }); wholeDay(engine.newGame({ seed: 'warm' }));
  const t = performance.now(); run(S, { type: 'close' }); assert.ok(performance.now() - t < 50);
});
test('seasonal goods lose half their value after their date', () => {
  const S = core(); S.day = 28; assert.equal(referencePrice(C, S, 'lantern'), 720); S.day = 32; assert.equal(referencePrice(C, S, 'lantern'), 360);
});
test('the engine has no DOM, storage, clock or Math.random', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'); const dir = new URL('../../src/engine/', import.meta.url);
  for (const f of readdirSync(dir)) { const t = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, ''); assert.doesNotMatch(t, /document\.|window\.|localStorage|Date\.now|new Date|Math\.random|fetch\(/, f); }
});
test('unused expire on an empty shop does nothing', () => { const S = core(); S.shops[0].stock = {}; assert.deepEqual(expire(C, S, S.shops[0]), []); });
test('invalid actions are refused with a reason and change nothing', () => {
  const S = core();
  for (const a of [{ type: 'nope' }, { type: 'constructor' }, { type: 'serve' }, { type: 'nextDay' }, { type: 'assign', shelf: 99, slot: 0, product: 'bread' }, { type: 'assign', shelf: 0, slot: 0, product: 'perfume' }, { type: 'setPrice', product: 'bread', price: NaN }, { type: 'setPrice', product: 'bread', price: -1 }, { type: 'order', supplier: 'marlow', items: { bread: 1.5 } }, { type: 'order', supplier: 'marlow', items: { bread: 480, coffee: 480 } }, { type: 'hire', id: 'x' }, { type: 'branch', loc: 'quayside' }, { type: 'endless' }]) refuse(S, a);
  assert.ok(attempt(S, { type: 'nope' }) === S);
});
