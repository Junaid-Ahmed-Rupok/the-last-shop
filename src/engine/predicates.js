// Conditions are data: [stat, op, value], a list of them (all must hold), or {all: []} / {any: []}.
import { sum } from './util.js';
import { inventoryValue, slotCounts, festivalNext } from './shop.js';
import { balances } from './ledger.js';

const STATS = {
  day: (C, S) => S.day, rep: (C, S) => S.rep, cash: (C, S) => S.cash, loan: (C, S) => S.loan,
  startLoan: (C, S) => (S.opening.loan > 0 ? 1 : 0), clean: (C, S) => S.shops[S.active].clean, loyalty: (C, S) => S.loyalty,
  employees: (C, S) => sum(S.shops, x => x.staff.length), lighting: (C, S) => (S.shops.some(x => x.owned.includes('lighting')) ? 1 : 0),
  decor: (C, S) => Math.max(...S.shops.map(x => x.owned.filter(i => C.upgrade[i]?.kind === 'decor').length)),
  endless: (C, S) => (S.mode === 'endless' ? 1 : 0), branches: (C, S) => S.shops.length, rank: (C, S) => S.rank,
  filledSlots: (C, S) => Math.max(...S.shops.map(x => sum(Object.values(slotCounts(x))))),
  festivalSoon: (C, S) => { const f = festivalNext(C, S); return f && f.day - S.day <= C.locations.seasonLead ? 1 : 0; },
  netWorth: (C, S) => { const b = balances(S); return b.equity; },
  insolvent: (C, S) => (S.negative >= C.eco.insolvencyClosings ? 1 : 0), sold: (C, S) => S.flags.sold ?? 0,
  rivalFriends: (C, S) => C.competitors.filter(r => (S.standing[{ hutch: 'dale', verrell: 'isolde', okonjo: 'samuel' }[r.id] ?? r.id] ?? 0) >= 1).length * (S.day >= 28 ? 1 : 0),
  weak: (C, S) => (S.cash < 45000 ? 'cash' : inventoryValue(S) > 32000 || S.rep >= 64 ? 'stock' : 'rep'),
};
export function stat(C, S, name) {
  if (name.startsWith('flag:')) return S.flags[name.slice(5)] ?? 0;
  if (name.startsWith('standing:')) return S.standing[name.slice(9)] ?? 0;
  if (name.startsWith('rel:')) return S.rel[name.slice(4)] ?? 0;
  if (STATS[name]) return STATS[name](C, S);
  if (name in S.totals) return S.totals[name];
  throw new Error(`Unknown condition "${name}"`);
}
const OPS = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b, '==': (a, b) => a === b, '!=': (a, b) => a !== b };
export function test(C, S, w) {
  if (Array.isArray(w)) {
    if (typeof w[0] === 'string') { const op = OPS[w[1]]; if (!op) throw new Error(`Unknown operator "${w[1]}"`); return op(stat(C, S, w[0]), w[2]); }
    return w.every(x => test(C, S, x));
  }
  if (w.any && !w.any.some(x => test(C, S, x))) return false;
  return !w.all || w.all.every(x => test(C, S, x));
}
