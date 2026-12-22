// Stock, shelves and prices for one shop. `shop` is always one entry of S.shops.
import { clamp, sum } from './util.js';
import { post } from './ledger.js';

export const shopIndex = (S, shop) => S.shops.indexOf(shop);
const tag = (S, shop, x) => { const i = shopIndex(S, shop); return i > 0 ? { ...x, s: i } : x; };
export const postShop = (S, shop, t, a, c, x = {}) => post(S, t, a, c, tag(S, shop, x));

export const units = (shop, pid) => { const s = shop.stock[pid]; if (!s) return 0; let t = 0; for (const b of s.b) t += b[0]; return t; };
export const slotCapacity = (C, pid) => Math.floor(C.eco.shopping.slotUnits / C.product[pid].size);
export function slotCounts(shop) {
  const n = {};
  for (const sh of shop.shelves) for (const p of sh.slots) if (p) n[p] = (n[p] ?? 0) + 1;
  return n;
}
// Positions: a small shop has 2 window, 4 wall and 2 checkout places; a large one has 3, 10 and 3.
export function zone(shop, pos) {
  const big = shop.maxShelves > 8;
  if (pos < (big ? 3 : 2)) return 'window';
  if (pos >= shop.maxShelves - (big ? 3 : 2) && pos >= 3) return 'checkout';
  return 'wall';
}
export function addStock(C, S, shop, pid, q, value, freshDays = 0) {
  const st = shop.stock[pid] ??= { b: [], v: 0 };
  const life = C.product[pid].shelfLifeDays;
  const exp = life ? S.day + life + freshDays : 0;
  const same = st.b.find(b => b[1] === exp);
  if (same) same[0] += q; else { st.b.push([q, exp]); st.b.sort((a, b) => a[1] - b[1]); }
  st.v += value;
}
// Removes units oldest first and returns their weighted average cost in whole cents; the last unit takes any remainder.
export function takeStock(shop, pid, q) {
  const st = shop.stock[pid], have = units(shop, pid);
  const n = Math.min(q, have);
  if (n <= 0) return { q: 0, cost: 0 };
  const cost = n === have ? st.v : Math.round(st.v * n / have);
  let left = n;
  while (left > 0) { const b = st.b[0], t = Math.min(b[0], left); b[0] -= t; left -= t; if (!b[0]) st.b.shift(); }
  st.v -= cost;
  return { q: n, cost };
}
export function writeOff(C, S, shop, pid, q, cause) {
  const r = takeStock(shop, pid, q);
  if (r.q) postShop(S, shop, 'writeoff', r.cost, cause, { p: pid, q: r.q });
  return r;
}
export function expire(C, S, shop) {
  const lost = [];
  for (const pid of Object.keys(shop.stock)) {
    const q = sum(shop.stock[pid].b, b => (b[1] && b[1] <= S.day ? b[0] : 0));
    if (q) { const r = writeOff(C, S, shop, pid, q, 'Expired'); lost.push({ p: pid, q: r.q, cost: r.cost }); }
  }
  return lost;
}
export const inventoryValue = S => sum(S.shops, shop => sum(Object.values(shop.stock), s => s.v));

export function autoAssign(C, S, shop, pids) {
  const counts = slotCounts(shop);
  for (const pid of pids) {
    if (counts[pid]) continue;
    const spot = freeSlots(S, C, shop, pid)[0];
    if (!spot) return;
    shop.shelves[spot[0]].slots[spot[1]] = pid; counts[pid] = 1;
  }
}
// Empty slots, most suitable first for this product: cheap treats go by the till, others at eye level.
function freeSlots(S, C, shop, pid) {
  const cheap = C.product[pid].referencePrice <= C.eco.shopping.impulseMaxPrice, out = [];
  shop.shelves.forEach((sh, i) => sh.slots.forEach((p, j) => { if (!p) out.push([i, j, (j === 1 ? 2 : 0) + (zone(shop, sh.pos) === 'checkout' ? (cheap ? 1 : -1) : 0)]); }));
  return out.sort((a, b) => b[2] - a[2]);
}
export function fillSlots(C, S, shop) {
  const counts = slotCounts(shop);
  const waiting = Object.keys(shop.stock).filter(p => units(shop, p) > 0 && !counts[p]).sort((a, b) => worth(C, b) - worth(C, a));
  autoAssign(C, S, shop, waiting);
  // Any slot still empty doubles up the product with the most stock left in storage.
  for (;;) {
    const now = slotCounts(shop);
    const best = Object.keys(now).map(p => [p, units(shop, p) - now[p] * slotCapacity(C, p)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0];
    const spot = best && freeSlots(S, C, shop, best[0])[0];
    if (!spot) return;
    shop.shelves[spot[0]].slots[spot[1]] = best[0];
  }
}
const worth = (C, pid) => C.product[pid].demandWeight * (C.product[pid].referencePrice - C.product[pid].wholesaleCost);

// Reference price after the season has passed: leftovers are worth half.
export function referencePrice(C, S, pid) {
  const p = C.product[pid];
  if (!p.season) return p.referencePrice;
  return seasonState(C, S, p.season) === 'after' ? Math.round(p.referencePrice / 2) : p.referencePrice;
}
export function festivals(C, S) {
  const L = C.locations, cycle = L.festivalCycle, base = Math.floor((S.day - 1) / cycle) * cycle, list = [];
  for (const off of [base - cycle, base, base + cycle]) for (const f of L.festivals) list.push({ ...f, day: f.day + off });
  return list.filter(f => f.day > 0);
}
export const festivalNow = (C, S) => festivals(C, S).find(f => S.day >= f.day && S.day < f.day + f.length) ?? null;
export const festivalNext = (C, S) => festivals(C, S).filter(f => f.day + f.length > S.day).sort((a, b) => a.day - b.day)[0] ?? null;
export function seasonState(C, S, season) {
  const lead = C.locations.seasonLead;
  for (const f of festivals(C, S)) if ((season === 'any' || f.id === season) && S.day >= f.day - lead && S.day < f.day + f.length) return 'before';
  return 'after';
}
export function priceOf(C, S, shop, pid) {
  const base = shop.prices[pid] ?? C.product[pid].referencePrice, off = shop.promos[pid];
  return off ? Math.max(1, Math.round(base * (1 - off / 100))) : base;
}
export function presentation(C, S, shop) {
  const P = C.eco.placement, light = shop.owned.includes('lighting') ? C.upgrade.lighting.presentation : 0, out = {};
  for (const sh of shop.shelves) sh.slots.forEach((p, j) => { if (p) out[p] = Math.max(out[p] ?? 0, j === 1 && S.features.placement ? P.eyeLevel : 0); });
  for (const p in out) out[p] = Math.min(C.eco.shopping.presentationCap, out[p] + light + (shop.promos[p] ? P.promoted : 0));
  return out;
}
export const styleOf = (C, shop) => sum(shop.owned, id => C.upgrade[id]?.style ?? 0) + clamp((shop.clean - 60) / 25, -1.5, 1.2);
export function shopEffects(C, shop) {
  const o = { visitors: 1, affects: {}, patience: 0, impulse: 0, service: 0, time: 1 };
  for (const id of shop.owned) {
    const u = C.upgrade[id]; if (!u) continue;
    if (u.visitors) o.visitors *= u.visitors;
    if (u.patience) o.patience += u.patience;
    if (u.impulse) o.impulse += u.impulse;
    if (u.service) o.service += u.service;
    if (u.serviceTime) o.time = Math.min(o.time, u.serviceTime);
    for (const t in u.affects ?? {}) o.affects[t] = (o.affects[t] ?? 0) + u.affects[t];
  }
  return o;
}
