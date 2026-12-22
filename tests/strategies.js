// Automated strategies from the balance table in the specification.
import { content as C, engine, run, attempt } from './helpers.js';
import { units } from '../src/engine/shop.js';
import { CORE_FEATURES } from '../src/engine/index.js';

const rank = C.products.filter(p => !p.unlock).sort((a, b) => b.demandWeight * (b.referencePrice - b.wholesaleCost) - a.demandWeight * (a.referencePrice - a.wholesaleCost)).map(p => p.id);
export const STRATEGIES = {
  never: { price: 1, restock: false }, dear: { price: 1.5 }, cheap: { price: 0.75 }, clears: { price: 1.05, clear: true },
  steady: { price: 1 }, reinvest: { price: 1, invest: true }, reinvestCheap: { price: 0.9, invest: true },
};
export function plan(S, st) {
  if (S.day === 1 && st.price !== 1) S = run(S, { type: 'setAllPrices', ratio: st.price });
  if (S.day === 1 && st.clear) S = run(S, { type: 'repay', amount: S.loan });
  if (st.invest) {
    if (S.day >= 4 && S.cash > 70000 && !S.shops[0].owned.includes('lighting')) S = run(S, { type: 'upgrade', id: 'lighting' });
    if (S.day >= 6 && S.cash > 80000 && S.shops[0].shelves.length < 8) S = run(S, { type: 'upgrade', id: 'shelf' });
    S = attempt(S, { type: 'campaign', id: 'leaflets' });
  }
  if (st.restock === false) return S;
  const shop = S.shops[0], range = rank.slice(0, shop.shelves.length * 3), items = {}; let cash = S.cash - (shop.campaign ? 1200 : 0);
  for (const id of range) {
    const p = C.product[id], need = Math.min(24, Math.round(p.demandWeight * (p.shelfLifeDays ? 1.6 : 2.6))) - units(shop, id), cost = need * engine.lib.unitCost(C, S, 'marlow', id);
    if (need >= 4 && cash - cost >= 6000) { items[id] = need; cash -= cost; }
  }
  if (Object.keys(items).length) S = run(S, { type: 'order', supplier: 'marlow', items });
  // One slot for each product in range, and nothing else on display.
  let i = 0;
  S.shops[0].shelves.forEach((sh, a) => sh.slots.forEach((have, b) => { const want = range[i++] ?? null; if (have !== want) S = run(S, { type: 'assign', shelf: a, slot: b, product: want }); }));
  return S;
}
export function play(st, seed, opt = {}) {
  let S = engine.newGame({ seed, features: CORE_FEATURES, ...opt }), net = 0, dep = 0;
  while (S.phase !== 'ended') {
    S = plan(S, st); S = run(S, { type: 'open' }, { type: 'close' });
    const r = engine.report(S); net += r.net; dep += r.depreciation;
    if (S.phase === 'ended') return { insolvent: S.day, cash: S.cash, net: net + dep, rep: S.rep, S };
    S = run(S, { type: 'nextDay' });
  }
  return { insolvent: 0, cash: S.cash, net: net + dep, rep: S.rep, shelves: S.shops[0].shelves.length, rank: S.rank, S };
}
