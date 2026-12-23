// A configurable player for the full game: events, rivals, employees, suppliers and story all on.
import { content as C, engine, run, attempt } from './helpers.js';
import { ALL_FEATURES } from '../src/engine/index.js';
import { units } from '../src/engine/shop.js';

export function playFull(o, seed, difficulty = 'normal', opt = {}) {
  let S = engine.newGame({ seed, difficulty, features: ALL_FEATURES, ...opt });
  const trail = [];
  while (S.phase !== 'ended') {
    const shop = () => S.shops[0];
    if (S.day === 1 && o.price !== 1) S = run(S, { type: 'setAllPrices', ratio: o.price });
    for (const q of S.queue.slice()) { const def = q.kind === 'event' ? C.event[q.id] : C.beat[q.id], pick = o.choose ? o.choose(def, S) : null; if (pick !== null && pick !== undefined) S = attempt(S, { type: 'choose', kind: q.kind, id: q.id, index: pick }); if (S.phase === 'ended') break; }
    if (S.phase === 'ended') break;
    const spare = S.loan > 0 && S.day % 7 >= 5 ? 30000 : 0;
    if (S.day >= 4 && S.cash > 70000 + spare) S = attempt(S, { type: 'upgrade', id: 'lighting' });
    if (S.day >= 6 && S.cash > 80000 + spare && shop().shelves.length < (o.shelves ?? 8)) S = attempt(S, { type: 'upgrade', id: 'shelf' });
    if (o.defer && S.day === 28) S = attempt(S, { type: 'defer', on: true });
    if (o.checkout && S.day >= 9 && S.cash > 90000 + spare) S = attempt(S, { type: 'upgrade', id: 'checkout1' });
    if (o.cashier && S.day >= 10 && S.cash > 70000 && !shop().staff.length) { const c = S.candidates.find(x => x.role === 'cashier'); if (c) S = attempt(S, { type: 'hire', id: c.id }); }
    if (o.clean) S = attempt(S, { type: 'cleaning', on: true }); else S = attempt(S, { type: 'sweep' });
    if (S.day > 1) S = attempt(S, { type: 'campaign', id: 'leaflets' });
    if (o.early && S.loan > 0 && S.cash > 110000) S = attempt(S, { type: 'repay', amount: Math.min(S.loan, 20000) });
    for (const sid of o.suppliers) {
      const items = engine.planRestock(S, sid);
      if (o.only) for (const p of Object.keys(items)) if (!o.only.includes(C.product[p].category)) delete items[p];
      if (Object.keys(items).length) S = attempt(S, { type: 'order', supplier: sid, items });
    }
    S = run(S, { type: 'fillSlots' }, { type: 'open' }, { type: 'close' });
    trail.push(S);
    if (S.phase !== 'ended') S = run(S, { type: 'nextDay' });
  }
  return { S, ending: S.ending, survived: S.negative < 3, worth: engine.balances(S).equity, rank: S.rank, day: S.day, trail };
}
export const BOTS = {
  reference: { price: 1, suppliers: ['marlow'] },
  low: { price: 0.93, suppliers: ['marlow'], checkout: true },
  high: { price: 1.08, suppliers: ['marlow'], clean: true },
  thrifty: { price: 1, suppliers: ['pinchbeck', 'marlow'], checkout: true },
  local: { price: 1.03, suppliers: ['greenhollow', 'marlow'] },
  staffed: { price: 1, suppliers: ['marlow'], cashier: true, clean: true },
  bulk: { price: 0.97, suppliers: ['harbour', 'greenhollow', 'marlow'], checkout: true },
};
// Mixes suppliers and takes the active choice in every story beat and event, but never sells the shop. Kept out of BOTS, which compare passive styles.
export const ENGAGED = { price: 0.95, suppliers: ['harbour', 'pinchbeck', 'greenhollow', 'marlow'], checkout: true, choose: def => (def.id.startsWith('offer') ? 1 : 0) };
