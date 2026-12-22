import test from 'node:test';
import assert from 'node:assert/strict';
import { content as C, engine, run, attempt, wholeDay, difference } from '../helpers.js';
import { ALL_FEATURES, CORE_FEATURES } from '../../src/engine/index.js';
import { units } from '../../src/engine/shop.js';
import { applyEffects } from '../../src/engine/events.js';
import { pack, unpack } from '../../src/platform/save.js';
import { playFull, BOTS } from '../fullbot.js';

const quiet = { ...ALL_FEATURES, story: false, events: false };
const game = (o = {}) => engine.newGame({ seed: 'sys', features: quiet, ...o });
// Extra opening cash, entered in the opening balance so the books still agree.
const rich = (S, a = 100000) => { S.cash += a; S.opening.cash += a; S.opening.equity += a; return S; };
const next = S => run(wholeDay(S), { type: 'nextDay' });

test('supplier rules: minimum order, dozens, lead time and express', () => {
  let S = game(); rich(S);
  const no = (a, re) => assert.match(engine.check(S, { type: 'order', ...a }), re);
  no({ supplier: 'pinchbeck', items: { soda: 2 } }, /minimum order/); no({ supplier: 'harbour', items: { coffee: 50 } }, /dozens/); no({ supplier: 'hartwell', items: { perfume: 10 } }, /not trade/); no({ supplier: 'marlow', items: { bread: 1 }, credit: true }, /7 days/); no({ supplier: 'marlow', items: { bread: 1 }, express: true }, /same day/);
  S = run(S, { type: 'order', supplier: 'pinchbeck', items: { soda: 80 } }); assert.equal(units(S.shops[0], 'soda'), 10); assert.equal(S.orders.length, 1); assert.deepEqual(engine.audit(S), []);
  const T = next(S); assert.deepEqual(engine.audit(T), []); assert.ok(T.orders.length === 1 && T.orders[0].late || T.orders.length === 0);
});
test('late and short deliveries happen about as often as the reliability says', () => {
  let full = 0; const n = 300;
  for (let i = 0; i < n; i++) { const S = run(game({ seed: 'rel' + i }), { type: 'order', supplier: 'greenhollow', items: { eggs: 10 } }); if (units(S.shops[0], 'eggs') === 10) full++; assert.deepEqual(engine.audit(S), []); }
  assert.ok(Math.abs(full / n - 0.9) < 0.06, String(full / n));
});
test('credit orders create a payable that is settled after seven days', () => {
  let S = game(); S.rel.harbour = 60; rich(S);
  S = run(S, { type: 'order', supplier: 'harbour', items: { coffee: 48, tissue: 48 }, credit: true }); const cash = S.cash; S = next(S); S = next(S);
  if (S.orders.length) S = next(S);
  assert.equal(S.payables.length, 1); assert.deepEqual(engine.audit(S), []); const due = S.payables[0].due; while (S.day <= due) S = next(S);
  assert.equal(S.payables.length, 0); assert.deepEqual(engine.audit(S), []); assert.ok(cash);
});
test('negotiation: once a day, three rounds, discount never above 18%', () => {
  for (let i = 0; i < 120; i++) {
    let S = game({ seed: 'neg' + i }); S.rel.pinchbeck = 100;
    for (let r = 0; r < 3 && engine.check(S, { type: 'negotiate', supplier: 'pinchbeck', ask: 'price', offer: 'volume', push: 3 }) === null; r++) S = run(S, { type: 'negotiate', supplier: 'pinchbeck', ask: 'price', offer: 'volume', push: 3 });
    if (S.neg) S = run(S, { type: 'endNegotiation' });
    assert.ok(engine.lib.discount(C, S, 'pinchbeck') <= 0.18 + 1e-9);
    assert.match(engine.check(S, { type: 'negotiate', supplier: 'pinchbeck', ask: 'price', offer: 'volume', push: 1 }), /already negotiated/);
  }
});
test('broken promises cost relationship; kept ones earn it', () => {
  let S = null, i = 0; do { S = run(game({ seed: 'pr' + i++ }), { type: 'negotiate', supplier: 'marlow', ask: 'price', offer: 'volume', push: 1 }); } while (!S.neg?.offers.length);
  S = run(S, { type: 'endNegotiation' }); const kept = wholeDay(run(S, { type: 'order', supplier: 'marlow', items: { coffee: 20 } })), broken = wholeDay(S);
  assert.ok(kept.rel.marlow > S.rel.marlow); assert.ok(broken.rel.marlow < S.rel.marlow); assert.equal(broken.totals.brokenPromises, 1);
});
test('effects act for their stated days and then expire', () => {
  let S = game(); applyEffects(C, S, [{ k: 'visitors', v: 3, days: 2 }], 'Test', 1, []);
  const f = S => engine.lib.visitorFactors(S, S.shops[0]).events; assert.equal(f(S), 3); S = next(S); assert.equal(f(S), 3); S = next(S); assert.equal(f(S), 1);
});
test('one event never takes more than a quarter of cash', () => {
  const S = game(), before = S.cash; applyEffects(C, S, [{ k: 'cash', v: -9999999, label: 'Meteor' }], 'Meteor', 1, []); assert.equal(before - S.cash, Math.floor(before * 0.25));
});
test('event calendar: nothing negative before Day 3, major trouble at least three days apart, warnings given', () => {
  for (let s = 0; s < 60; s++) {
    let S = engine.newGame({ seed: 'cal' + s, features: { ...ALL_FEATURES, story: false }, difficulty: s % 2 ? 'hard' : 'normal' }), last = -9; rich(S, 1e7);
    const seen = {};
    for (let d = 0; d < 29; d++) { S = next(S); for (const [id, day] of Object.entries(S.eventLog)) if (day === S.day && !seen[id + day]) { seen[id + day] = 1; const e = C.event[id]; if (e.tone === 'bad') assert.ok(day >= 3); if (e.tone === 'bad' && e.major) { assert.ok(day - last >= 3, `${id} ${day} ${last}`); last = day; } } }
  }
});
test('every major negative event has a warning or a choice', () => { for (const e of C.events) if (e.major && e.tone === 'bad') assert.ok(e.warningDays > 0 || e.choices.length > 1, e.id); });
test('rivals act at most once in three days, stay above cost, and start neutral', () => {
  let S = rich(game(), 1e7); assert.equal(engine.lib.competitionFactor(S), 1); let below = { hutch: 0, verrell: 0, okonjo: 0 }, last = {};
  for (let d = 0; d < 29; d++) { S = next(S); const f = engine.lib.competitionFactor(S); assert.ok(f >= 0.8 && f <= 1.25); for (const r of C.competitors) { const v = S.rivals[r.id], p = (r.prices.Food + r.prices.Household + r.prices.Stationery) / 3 * v.pm; below[r.id] = p < r.costIndex ? below[r.id] + 1 : 0; assert.ok(below[r.id] <= 3); assert.ok(v.budget >= 0); if (v.last && v.last.day !== last[r.id]) { if (last[r.id]) assert.ok(v.last.day - last[r.id] >= 3); last[r.id] = v.last.day; } } }
});
test('the index weighs share, reputation and profit against the best of four', () => {
  const t = engine.lib.standings(next(next(game()))); assert.equal(t.length, 4); assert.ok(Math.abs(t.reduce((a, r) => a + r.share, 0) - 100) < 1e-6);
  for (const r of t) assert.ok(Math.abs(r.index - (0.4 * r.parts.share + 0.3 * r.parts.rep + 0.3 * r.parts.profit)) < 1e-9);
});
test('employees: locked at first, quicker service, wages, and resignation after a warning', () => {
  let S = game(); assert.match(engine.check(S, { type: 'hire', id: 'x' }), /3 profitable days/);
  S.unlocked.push('staff'); S = next(S); S.candidateDay = -9; S = next(S); const c = S.candidates.find(x => x.role === 'cashier'); const before = engine.lib.context(S, S.shops[0]).time;
  S = run(S, { type: 'hire', id: c.id }); assert.ok(engine.lib.context(S, S.shops[0]).time < before * 0.85); S = wholeDay(S); assert.equal(engine.report(S).wages, c.wage);
  S.shops[0].staff[0].morale = 5; let warned = false; for (let i = 0; i < 6 && S.shops[0].staff.length; i++) { S = run(S, { type: 'nextDay' }, { type: 'open' }); const r = engine.dispatch(S, { type: 'close' }); warned ||= r.effects.some(e => /thinking of leaving/.test(e.text ?? '')); S = r.state; if (S.shops[0].staff[0]) S.shops[0].staff[0].morale = 5; }
  assert.ok(warned); assert.equal(S.shops[0].staff.length, 0);
});
test('measured upgrades are positive where they should be and leave the game untouched', () => {
  const S = run(game(), { type: 'order', supplier: 'marlow', items: { bread: 14, milk: 14, chocolate: 18 } }), copy = JSON.stringify(S);
  assert.ok(engine.measure(S, 'shelf').sales > 0); assert.ok(engine.measure(S, 'lighting').sales > 0); assert.ok(JSON.stringify(S) === copy);
});
test('unlock conditions fire and stay', () => {
  let S = game(); assert.ok(!S.unlocked.includes('personalcare')); for (let i = 0; i < 3; i++) S = next(S); assert.ok(S.unlocked.includes('personalcare'));
});
test('save, load and refuse damage', () => {
  let S = run(engine.newGame({ seed: 'sv' }), { type: 'open' }, { type: 'serve' }, { type: 'serve' }); const r = unpack(pack(S), engine); assert.equal(difference(r.state, S), null);
  const bad = f => { const d = JSON.parse(pack(S)); f(d); return unpack(JSON.stringify(d), engine).error; };
  assert.match(unpack('{', engine).error, /JSON/); assert.match(unpack('{"a":1}', engine).error, /not a save/); assert.match(bad(d => { d.state.cash += 500; }), /does not balance/); assert.match(bad(d => { d.state.rep = 400; }), /"rep"/); assert.match(bad(d => { d.schemaVersion = 99; }), /newer/); assert.match(bad(d => { delete d.state.shops[0].stock; }), /shop/); assert.match(bad(d => { d.state.shops[0].shelves[0].slots[0] = 'uranium'; }), /unknown product/);
});
test('old saves migrate', () => {
  const S = engine.newGame({ seed: 'old', features: CORE_FEATURES }), v1 = structuredClone(S), sh = v1.shops[0]; Object.assign(v1, { stock: sh.stock, shelves: sh.shelves, prices: sh.prices }); for (const k of ['shops', 'loyalty', 'active', 'news', 'journal', 'seedText', 'unattended']) delete v1[k];
  const r = unpack(JSON.stringify({ game: 'the-last-shop', schemaVersion: 1, state: v1 }), engine); assert.equal(r.error, undefined); assert.equal(wholeDay(r.state).phase, 'close');
  const v2 = structuredClone(S); delete v2.news; delete v2.seedText; assert.equal(unpack(JSON.stringify({ game: 'the-last-shop', schemaVersion: 2, state: v2 }), engine).error, undefined);
});
test('all five endings are reachable by playing', () => {
  const found = new Set();
  const sell = def => (def.id === 'offer1' ? 0 : null);
  found.add(playFull({ ...BOTS.reference, choose: sell }, 'end1').ending);
  for (let s = 0; s < 30 && !(found.has('finest') && found.has('proud')); s++) found.add(playFull(BOTS.reference, 'e' + s).ending), found.add(playFull(BOTS.low, 'e' + s).ending);
  let S = engine.newGame({ seed: 'broke' }); S = run(S, { type: 'repay', amount: S.loan }); while (S.phase !== 'ended') { S = wholeDay(S); if (S.phase !== 'ended') S = run(S, { type: 'nextDay' }); } found.add(S.ending);
  found.add(playFull({ ...BOTS.reference, defer: true }, 'late').ending);
  assert.ok(['closed', 'sold', 'finest', 'proud', 'standing'].every(x => found.has(x)), [...found].join());
});
test('a deferred instalment costs a fee, keeps the debt, and is allowed twice', () => {
  let S = rich(game()); const at = d => { while (S.day < d) S = next(S); }; at(7); S = wholeDay(run(S, { type: 'defer', on: true })); assert.equal(S.loan, 120000); assert.equal(engine.report(S).interest, 1200 + 1500); assert.deepEqual(engine.audit(S), []);
  S = run(S, { type: 'nextDay' }); assert.match(engine.check(S, { type: 'defer', on: true }), /No instalment/); at(14); S = next(run(S, { type: 'defer', on: true })); at(21); assert.match(engine.check(S, { type: 'defer', on: true }), /patient twice/);
});
test('story: at most two beats a day, and earlier choices return at least five days later', () => {
  const { S } = playFull({ ...BOTS.reference, choose: () => 0 }, 'story-a', 'normal'); const by = {};
  for (const j of S.journal) if (j.kind === 'story') by[j.d] = (by[j.d] ?? 0) + 1;
  assert.ok(Object.values(by).every(n => n <= 2)); assert.ok(S.told.length >= 6);
  const pairs = [['tab', 2, 'tabback'], ['kept_name', 1, 'name1'], ['truce', 8, 'daletruce'], ['helped_tobias', 5, 'tobiasback'], ['mural', 6, 'mural1'], ['helped_walt', 19, 'waltback'], ['helped_samuel', 11, 'samuelback'], ['gentle_dray', 13, 'dray2a']];
  for (const [flag, day, id] of pairs) { const w = JSON.stringify(C.beat[id].when), on = +w.match(/"day","==",(\d+)/)[1]; assert.ok(w.includes(`flag:${flag}`) && on - day >= 5, id); }
});
test('the story meets the 80-word and three-choice limits', () => { for (const b of C.story.beats) { assert.ok(b.text.split(/\s+/).length <= 80, b.id); assert.ok(b.choices.length <= 3); } });
test('endless mode: continues after Day 30, opens branches and keeps the books straight', () => {
  let S = playFull(BOTS.reference, 'endless').S; assert.ok(['finest', 'proud'].includes(S.ending)); S = run(S, { type: 'endless' }); assert.equal(S.day, 31); assert.equal(S.mode, 'endless');
  rich(S, 2000000); S.rep = 80; S = next(S); S = run(S, { type: 'branch', loc: 'millbank' }); assert.equal(S.shops.length, 2);
  S = run(S, { type: 'visit', shop: 1 }, { type: 'order', supplier: 'marlow', items: { bread: 14, milk: 14, coffee: 16 } }, { type: 'visit', shop: 0 });
  for (let i = 0; i < 25; i++) { S = attempt(S, { type: 'order', supplier: 'marlow', items: engine.planRestock(S, 'marlow') }); S = next(S); assert.deepEqual(engine.audit(S), []); }
  assert.ok(S.history.at(-1).visitors > 100); assert.ok(pack(S).length < 1500000, String(pack(S).length)); assert.ok(engine.lib.costScale(S) > 1);
});
test('a supervised branch restocks and runs itself', () => {
  let S = playFull(BOTS.reference, 'endless').S; S = run(S, { type: 'endless' }); rich(S, 3000000); S.rep = 80; S = next(S); S = run(S, { type: 'branch', loc: 'orchard' }, { type: 'visit', shop: 1 }); S.candidates = []; S.candidateDay = -9; S = next(S);
  const boss = S.candidates.find(c => c.role === 'supervisor'); S = run(S, { type: 'visit', shop: 1 }, { type: 'hire', id: boss.id }, { type: 'delegate', shop: 1, on: true }, { type: 'visit', shop: 0 });
  S = wholeDay(S); assert.ok(engine.report(S, S.day, S.day, 1).revenue > 5000); assert.deepEqual(engine.audit(S), []);
});
