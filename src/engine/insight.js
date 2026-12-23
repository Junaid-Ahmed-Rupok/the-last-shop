// Read-only helpers for the interface: restock plans, measured upgrade effects and the closing advice.
import { cloneState, hash, clamp, money } from './util.js';
import { report } from './ledger.js';
import { units, slotCounts, slotCapacity, fillSlots, priceOf, referencePrice, presentation } from './shop.js';
import { unitCost, productOpen, supplierOpen } from './suppliers.js';
import { openShop, runRest } from './day.js';

// Units to aim for: recent sales when there are any, otherwise the product's usual demand.
export function target(C, S, shop, pid) {
  const p = C.product[pid], days = shop.recentSales ?? [], slots = slotCounts(shop)[pid] ?? 0, cover = p.shelfLifeDays && p.shelfLifeDays < 8 ? 1.5 : 2.4;
  const seen = days.map(d => d[pid] ?? 0), best = seen.length ? Math.max(...seen) : 0, usual = p.demandWeight * (p.shelfLifeDays ? 1.6 : 2.6);
  return Math.round(clamp(Math.max(best * cover, usual * (S.rep > 60 ? 1 : 0.9)), 2, Math.max(1, slots) * slotCapacity(C, pid) * (p.shelfLifeDays ? 1 : 1.5)));
}
export function planRestock(C, S, sid) {
  const shop = S.shops[S.active], s = C.supplier[sid], out = {}, counts = slotCounts(shop), lot = s.terms.lot ?? 1;
  let empty = shop.shelves.reduce((t, x) => t + x.slots.filter(p => !p).length, 0);
  const worth = p => p.demandWeight * (p.referencePrice - unitCost(C, S, sid, p.id));
  const list = C.products.filter(p => s.products.includes(p.id) && productOpen(C, S, p.id) && !(p.season && !S.adopted.includes(p.id))).sort((a, b) => worth(b) - worth(a));
  let cash = Math.max(0, S.cash - 12000);
  const buy = (p, need) => { need = Math.ceil(need / lot) * lot; const each = unitCost(C, S, sid, p.id), can = Math.floor(cash / each / lot) * lot, q = Math.min(need, can); if (q > 0) { out[p.id] = q; cash -= q * each; } return q > 0; };
  const coming = pid => S.orders.filter(o => o.shop === S.active).reduce((t, o) => t + o.lines.filter(l => l.p === pid).reduce((n, l) => n + l.q, 0), 0);
  for (const p of list) if (counts[p.id]) { const need = target(C, S, shop, p.id) - units(shop, p.id) - coming(p.id); if (need >= 3) buy(p, need); }
  for (const p of list) if (!counts[p.id] && empty > 0 && units(shop, p.id) + coming(p.id) === 0 && worth(p) > 0) if (buy(p, target(C, S, shop, p.id))) empty--;
  return out;
}

// Runs the same six simulated days with and without the upgrade, on copies of the current shop.
export function measure(C, S, id, install) {
  const u = C.upgrade[id], runs = 6;
  const trial = (withIt, k) => {
    const T = cloneState({ ...S, ledger: [], history: [] }); T.rng = hash(S.seed, 900 + k); T.features.events = false; T.pending = null; T.queue = []; T.cash = 1e7;
    for (const s of T.shops) { s.open = null; s.campaign = null; }
    if (withIt) install(T, id);
    const shop = T.shops[T.active];
    if (u.kind === 'shelf' || u.kind === 'premises') { const extra = C.products.filter(p => productOpen(C, T, p.id) && T.adopted.includes(p.id) && !units(shop, p.id)).sort((a, b) => b.demandWeight * (b.referencePrice - b.wholesaleCost) - a.demandWeight * (a.referencePrice - a.wholesaleCost)).slice(0, 3); for (const p of extra) shop.stock[p.id] = { b: [[12, 0]], v: 12 * p.wholesaleCost }; if (withIt) fillSlots(C, T, shop); }
    for (const p in slotCounts(shop)) { const n = units(shop, p); if (n < 12) shop.stock[p] = { b: [[16, 0]], v: 16 * C.product[p].wholesaleCost }; }
    openShop(C, T, shop); runRest(C, T, shop, []);
    return { sales: T.totals.sales, revenue: T.totals.revenue, left: shop.open.walkouts, sat: shop.open.sat / shop.open.served };
  };
  const sum = { sales: 0, revenue: 0, left: 0, sat: 0 };
  for (let k = 0; k < runs; k++) { const a = trial(false, k), b = trial(true, k); for (const x in sum) sum[x] += (b[x] - a[x]) / runs; }
  return sum;
}

export function advice(C, S) {
  const r = report(S), h = S.history.at(-1), shop = S.shops[S.active], name = p => C.product[p].name.toLowerCase();
  const list = Object.entries(r.products), out = { headline: '', suggestion: '' }, m = Math.abs(r.net), up = r.net >= 0;
  const opex = Object.entries(r.causes).filter(x => !['Rent', 'Utilities', 'Insurance and upkeep'].includes(x[0])).sort((a, b) => b[1] - a[1])[0];
  const wasted = list.filter(x => x[1].writeoff).sort((a, b) => b[1].writeoff - a[1].writeoff);
  const best = list.map(([p, v]) => [p, v.revenue - v.cogs]).sort((a, b) => b[1] - a[1]);
  const L = h?.lost ?? {}, fixed = r.rent + r.utilities + r.upkeep + r.interest, names = new Set(['Mrs', 'Mr', ...C.story.cast.flatMap(c => c.name.split(' ')), ...C.suppliers.flatMap(x => x.name.split(' ')), ...C.staff.names.flatMap(n => n.split(' '))]), low = t => (names.has(t.split(/[ ,’]/)[0]) ? t : t.charAt(0).toLowerCase() + t.slice(1));
  const start = up ? (m === 0 ? 'You broke even today' : `You made ${money(m)} today`) : `You lost ${money(m)} today`;
  if (!up) {
    const c = [[r.writeoffs, () => `mostly because ${money(r.writeoffs)} of ${wasted.slice(0, 2).map(x => name(x[0])).join(' and ') || 'stock'} was written off`], [opex?.[1] ?? 0, () => `mostly because of ${money(opex[1])} spent on ${low(opex[0])}`], [Math.max(0, fixed - r.gross), () => `because sales earned ${money(r.gross)} and rent, power, insurance${r.interest ? ' and interest' : ''} cost ${money(fixed)}`]];
    out.headline = `${start}, ${c.sort((a, b) => b[0] - a[0])[0][1]()}.`;
  } else out.headline = best.length ? `${start}, mostly thanks to ${name(best[0][0])}, which earned ${money(best[0][1])}${opex && opex[1] > best[0][1] ? `, even after ${money(opex[1])} on ${low(opex[0])}` : ''}.` : `${start}.`;
  const by = h?.lostBy ?? {}, top = k => Object.entries(by).map(([p, v]) => [p, v[k] ?? 0]).sort((a, b) => b[1] - a[1])[0];
  const out1 = top('stockout'), non = top('notstocked'), dear = top('expensive'), ratio = p => (shop.prices[p] ?? C.product[p].referencePrice) / C.product[p].referencePrice;
  const instal = S.loan > 0 && S.day % C.eco.loan.everyDays >= C.eco.loan.everyDays - 2 && S.day % C.eco.loan.everyDays !== 0 ? Math.min(S.loan, C.eco.loan.instalment) : 0;
  const stale = S.ledger.filter(e => e.d === S.day && e.t === 'writeoff' && e.c === 'Expired').sort((a, b) => b.a - a.a)[0];
  if (instal && S.cash < instal + 15000) out.suggestion = `The next instalment of ${money(instal)} is close and you have ${money(S.cash)}. Buy lightly until it has gone.`;
  else if (stale && stale.a > 600) out.suggestion = `Order less ${name(stale.p)}: ${stale.q} went off before anyone bought ${stale.q === 1 ? 'it' : 'them'}.`;
  else if ((L.queue ?? 0) >= 6) out.suggestion = `${L.queue} items were put back because of the queue. A quicker checkout, a cashier or the brisk pace would keep them.`;
  else if (out1 && out1[1] >= 5) out.suggestion = `${C.product[out1[0]].name} ran out and ${out1[1]} people asked for it. Order more or give it a second slot.`;
  else if (non && non[1] >= 8 && shop.shelves.length < shop.maxShelves && S.cash > 60000) out.suggestion = `${non[1]} people asked for ${name(non[0])}, which you do not stock. An extra shelf would give it a home.`;
  else if (non && non[1] >= 8) out.suggestion = `${non[1]} people asked for ${name(non[0])}, which you do not stock. It may deserve the slot of your weakest product.`;
  else if (dear && dear[1] >= 6 && ratio(dear[0]) > 1.02) out.suggestion = `${dear[1]} people put ${name(dear[0])} back because of the price. Try a little lower.`;
  else if (shop.clean < 45) out.suggestion = 'The shop is getting grubby and customers are noticing. Sweep before opening or start a cleaning routine.';
  else if (S.day >= 3 && !shop.owned.includes('lighting') && S.cash > C.upgrade.lighting.cost + 45000) out.suggestion = `Better lighting costs ${money(C.upgrade.lighting.cost)} and makes everything on the shelves a little easier to sell.`;
  else if (non && non[1] >= 5 && shop.shelves.length < shop.maxShelves && S.cash > C.upgrade.shelf.cost + 45000) out.suggestion = `People keep asking for ${name(non[0])} and other things you have no room for. An extra shelf would help.`;
  else if (h && h.sat > 72 && dear && ratio(dear[0]) <= 1) out.suggestion = 'Customers are happy. There may be room to raise a few prices slightly.';
  else out.suggestion = S.loan > 0 && S.cash > 90000 ? 'You have spare cash. Compare paying down the loan with another shelf or better lighting.' : 'Steady day. Watch tomorrow’s forecast before you order.';
  return out;
}

// Share of an average crowd that would buy this product at today's price, if they came for it.
export function buyChance(C, S, pid) {
  const shop = S.shops[S.active], p = C.product[pid], r = priceOf(C, S, shop, pid) / referencePrice(C, S, pid), pres = presentation(C, S, shop)[pid] ?? 0;
  let a = 0, b = 0;
  for (const t of C.customers.types) { const w = t.share * (p.demographics[t.id] ?? 1); b += w; a += w / (1 + Math.exp(t.sensitivity * (r - t.tolerance - pres))); }
  return a / b;
}
