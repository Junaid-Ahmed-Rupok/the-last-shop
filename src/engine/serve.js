// The open phase: one call to serveNext() handles exactly one visitor, so watching and skipping are the same simulation.
import { clamp, rnd, between, pickWeighted, pickIndex, hash, step } from './util.js';
import { units, slotCounts, slotCapacity, takeStock, postShop, priceOf, presentation, referencePrice, seasonState, shopEffects, styleOf, zone } from './shop.js';
import { mul, add, forProduct } from './modifiers.js';
import { staffEffects } from './staff.js';

const cumulative = w => { const c = new Array(w.length); let t = 0; for (let i = 0; i < w.length; i++) c[i] = t += w[i]; return c; };
const draw = (c, r) => { const x = r * c[c.length - 1]; let i = 0; while (i < c.length - 1 && x >= c[i]) i++; return i; };

export function demandPool(C, S) { return C.products.filter(p => S.adopted.includes(p.id)); }

// Everything that stays constant while one shop is open.
export function context(C, S, shop) {
  const eco = C.eco, pool = demandPool(C, S), pres = presentation(C, S, shop), fx = shopEffects(C, shop), staff = staffEffects(C, S, shop);
  const w = C.weather[S.weather] ?? { demand: {} }, loc = C.location[shop.loc], style = styleOf(C, shop);
  const base = pool.map(p => {
    let d = p.demandWeight * mul(S, 'demand', forProduct(p)) * (w.demand[p.id] ?? 1);
    if (p.season) d *= seasonState(C, S, p.season) === 'before' ? 1.6 : 0.12;
    return d;
  });
  const types = C.customers.types, cum = {};
  for (const t of types) cum[t.id] = cumulative(pool.map((p, i) => base[i] * (p.demographics[t.id] ?? 1)));
  const price = {}, ref = {}, tol = {}, cats = {};
  let rs = 0, rn = 0;
  pool.forEach((p, i) => {
    price[p.id] = priceOf(C, S, shop, p.id); ref[p.id] = referencePrice(C, S, p.id);
    tol[p.id] = add(S, 'tolerance', forProduct(p)) - (p.category === 'Luxury' ? Math.max(0, 0.22 - style * 0.05) : 0);
    (cats[p.category] ??= []).push(i);
  });
  const counts = slotCounts(shop), till = [];
  for (const sh of shop.shelves) for (const p of sh.slots) if (p) { rs += (price[p] ?? 0) / (ref[p] ?? 1); rn++; if (S.features.placement && zone(shop, sh.pos) === 'checkout' && C.product[p].referencePrice <= eco.shopping.impulseMaxPrice && !till.includes(p)) till.push(p); }
  const mix = cumulative(types.map(t => t.share * (loc.mix[t.id] ?? 1) * (t.id === 'bargain' && Object.keys(shop.promos).length ? 1.35 : 1)));
  const stance = eco.service.stances[shop.stance];
  const clean = clamp((shop.clean - eco.service.cleanNeutral) / eco.service.cleanDivisor, eco.service.cleanMin, eco.service.cleanMax);
  return { pool, types, cum, base, price, ref, tol, pres, fx, staff, style, mix, counts, till, cats, stance, favs: {},
    time: stance.time * fx.time * staff.time * (1 + (shop.open?.orders ?? 0) * eco.online.tillLoad),
    service: S.features.upkeep ? clean + stance.service + fx.service + staff.service + add(S, 'service') + (S.unattended?.includes(S.shops.indexOf(shop)) ? eco.endless.unattendedService : 0) : 0,
    avgRatio: rn ? rs / rn : 1.1 };
}

// Regulars want the same few items on every visit: their favourites come from a fixed hash, not from the day's luck.
function favourites(C, S, ctx, who) {
  if (ctx.favs[who]) return ctx.favs[who];
  let seed = hash(S.seed, 7000 + who), out = [], guard = 0;
  const c = ctx.cum.regular;
  while (out.length < Math.min(4, ctx.pool.length) && guard++ < 60) { const [v, n] = step(seed); seed = n; const i = draw(c, v); if (!out.includes(i)) out.push(i); }
  return ctx.favs[who] = out;
}

export function serveNext(C, S, shop, ctx, fx, quiet) {
  const eco = C.eco, sh = eco.shopping, sv = eco.service, o = shop.open, t = o.arr[o.i], i = o.i++;
  const type = ctx.types[draw(ctx.mix, rnd(S))];
  let budget = Math.round(type.budget * between(S, sh.budgetLow, sh.budgetHigh));
  const want = Math.min(ctx.pool.length, sh.minItems + pickIndex(S, sh.maxItems - sh.minItems + 1));
  const cum = ctx.cum[type.id], seen = [], items = [];
  const attended = o.attend; o.attend = false;
  const extra = (ctx.fx.affects[type.id] ?? 0) + (attended ? sv.attend.presentation : 0);
  const favs = type.id === 'regular' ? favourites(C, S, ctx, pickIndex(S, sh.regulars)) : null;
  let ratio = 0, found = 0, got = 0;
  const consider = (idx, sub) => {
    const p = ctx.pool[idx].id, promo = shop.promos[p] && type.id === 'bargain' ? eco.placement.promoBargain : 0;
    const r = ctx.price[p] / ctx.ref[p];
    ratio += r; found++;
    if (rnd(S) >= 1 / (1 + Math.exp(type.sensitivity * (r - type.tolerance - Math.min(sh.presentationCap, (ctx.pres[p] ?? 0) + extra) - ctx.tol[p] - promo)))) return { p, res: 'expensive', sub };
    if (ctx.price[p] > budget) return { p, res: 'budget', sub };
    budget -= ctx.price[p]; got++;
    return { p, res: 'buy', price: ctx.price[p], sub };
  };
  const held = {}; // units this visitor is already carrying
  const onShelf = p => (o.shelf[p] ?? 0) - (held[p] ?? 0) > 0;
  for (let k = 0; k < want; k++) {
    let idx = favs && k < favs.length ? favs[k] : draw(cum, rnd(S)), guard = 0;
    while (seen.includes(idx) && guard++ < 40) idx = draw(cum, rnd(S));
    seen.push(idx);
    const p = ctx.pool[idx].id;
    if (onShelf(p)) { items.push(consider(idx)); if (items.at(-1).res === 'buy') held[p] = 1; continue; }
    const reason = ctx.counts[p] ? 'stockout' : 'notstocked';
    if (rnd(S) < (type.substitute ?? 0.5)) {
      const options = ctx.cats[ctx.pool[idx].category].filter(j => !seen.includes(j) && onShelf(ctx.pool[j].id));
      if (options.length) {
        const cheap = type.id === 'budget' ? options.filter(j => ctx.price[ctx.pool[j].id] < ctx.price[p]) : [];
        const j = cheap.length ? cheap.reduce((a, b) => (ctx.price[ctx.pool[a].id] <= ctx.price[ctx.pool[b].id] ? a : b)) : options[pickWeighted(S, options.map(x => ctx.base[x]))];
        seen.push(j); const it = consider(j, p); items.push(it); if (it.res === 'buy') held[it.p] = 1; continue;
      }
    }
    items.push({ p, res: reason });
  }
  const wanted = items.length, bought = got;
  if (ctx.till.length) {
    const chance = (type.id === 'impulse' ? sh.impulseChance : sh.impulseChanceOthers) + ctx.fx.impulse;
    if (rnd(S) < chance) {
      const p = ctx.till[pickIndex(S, ctx.till.length)], idx = ctx.pool.findIndex(x => x.id === p);
      if (idx >= 0 && !seen.includes(idx) && onShelf(p)) { const save = [ratio, found], it = consider(idx); if (it.res === 'buy') items.push({ ...it, impulse: true }); else [ratio, found] = save; }
    }
  }
  // The till is a single queue.
  let wait = 0, start = t, end = t + sv.browse, left = false, minutes = 0;
  if (got) {
    const ready = t + sv.browse;
    start = Math.max(ready, o.till); wait = start - ready;
    minutes = (sv.base + sv.perItem * got) * ctx.time + (attended ? sv.attend.minutes : 0);
    if (S.features.queue && wait > type.patience + ctx.fx.patience) { left = true; end = ready + type.patience; } else { end = start + minutes; o.till = end; }
  }
  let spent = 0, cost = 0, care = 0;
  if (left) for (const it of items) { if (it.res === 'buy') it.res = 'queue'; }
  else for (const it of items) if (it.res === 'buy') {
    const s = takeStock(shop, it.p, 1); o.shelf[it.p]--;
    spent += it.price; cost += s.cost;
    postShop(S, shop, 'sale', it.price, 'Counter sale', { p: it.p, q: 1 });
    postShop(S, shop, 'cogs', s.cost, 'Goods sold', { p: it.p, q: 1 });
    o.sold[it.p] = (o.sold[it.p] ?? 0) + 1;
    S.totals.sales++; S.totals.revenue += it.price;
    const cat = C.product[it.p].category;
    if (cat === 'Luxury') S.totals.luxurySold++;
    if (cat === 'Personal care') care = 1;
    if (ctx.staff.restock && o.shelf[it.p] <= 2) o.shelf[it.p] = Math.min(units(shop, it.p), (ctx.counts[it.p] ?? 0) * slotCapacity(C, it.p));
    if (o.shelf[it.p] === 0) fx.push({ type: 'stockout', p: it.p });
  }
  for (const it of items) if (it.res !== 'buy') { o.lost[it.res] = (o.lost[it.res] ?? 0) + 1; const b = o.lostBy[it.p] ??= {}; b[it.res] = (b[it.res] ?? 0) + 1; }
  let service = ctx.service + (attended ? sv.attend.service : 0);
  if (S.features.queue && got) service += wait <= sv.easyWait ? sv.promptBonus : -Math.min(sv.waitPenaltyMax, (wait - sv.easyWait) * sv.waitPenalty);
  if (left) service -= 10;
  if (type.id === 'luxury' && S.features.upkeep) service += clamp((ctx.style - 1.5) * 1.6, -4, 6);
  const st = eco.satisfaction, avg = found ? ratio / found : ctx.avgRatio;
  let sat = st.base + st.found * ((left ? 0 : bought) / wanted) + st.price * clamp(st.slope * (st.fair - avg), -1, 1) + clamp(service, st.serviceMin, st.serviceMax) + (care ? 3 : 0);
  sat = clamp(sat, 0, 100);
  if (type.id === 'loyal') { if (sat < 45 && shop.grace > 0) { shop.grace--; sat = st.base + 19; } else if (sat > 75) o.praise++; }
  if (care) o.care++;
  o.sat += sat; o.served++; if (spent) o.buyers++; if (left) o.walkouts++;
  if (o.via > 0 && rnd(S) < o.via) { o.viaMarketing++; if (rnd(S) < 0.6) o.newcomers++; }
  const rec = { i, t, type: type.id, items, wait: Math.round(wait), start, end, left, sat: Math.round(sat), spent, look: Math.floor(hash(S.seed, S.day * 1000 + i) >>> 0) % 97 };
  o.recent.push(rec); if (o.recent.length > 8) o.recent.shift();
  if (!quiet) fx.push({ type: 'visitor', rec });
  if (S.features.events && S.shops[S.active] === shop && o.asks < 3 && !left) maybeAsk(C, S, shop, type, items, fx, rec);
}

function maybeAsk(C, S, shop, type, items, fx, rec) {
  const o = shop.open, bought = items.find(x => x.res === 'buy');
  for (const q of C.customers.interactions) {
    if (!q.types.includes(type.id) || o.asked.includes(q.id) || (q.needsPurchase && !bought)) continue;
    if (rnd(S) < q.chance) { o.asks++; o.asked.push(q.id); S.pending = { id: q.id, type: type.id, look: rec.look, p: bought?.p ?? null, price: bought?.price ?? 0 }; fx.push({ type: 'ask', id: q.id }); return; }
  }
}

export function answerAsk(C, S, shop, index, fx) {
  const q = C.interaction[S.pending.id], c = q.choices[index], o = shop.open, P = S.pending;
  let service = c.service ?? 0, ok = true;
  if (c.chance !== undefined) { ok = rnd(S) < c.chance; if (!ok) service = c.fail; }
  if (c.minutes) o.till = Math.max(o.till, o.i ? o.arr[o.i - 1] : 0) + c.minutes;
  if (c.refund && P.price) { const a = Math.min(P.price, Math.max(0, S.cash)); postShop(S, shop, 'refund', a, 'Refund', { p: P.p }); S.totals.revenue -= a; }
  if (c.cost) postShop(S, shop, 'event', Math.min(c.cost, Math.max(0, S.cash)), 'Goodwill at the counter');
  if (c.income) postShop(S, shop, 'eventgain', c.income, 'Hamper made to order');
  if (c.rep) o.repShift += c.rep;
  o.sat += clamp(service, -20, 12);
  S.pending = null;
  fx.push({ type: 'answered', id: q.id, ok, label: c.label, service });
}
