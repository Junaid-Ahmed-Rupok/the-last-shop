// The daily cycle: opening, running, closing and the following morning.
import { clamp, rnd, between, sum, pickWeighted } from './util.js';
import { post, compact, report } from './ledger.js';
import { slotCounts, slotCapacity, units, expire, postShop, fillSlots, festivalNow, shopEffects, zone, writeOff } from './shop.js';
import { mul } from './modifiers.js';
import { staffEffects, tendMorale, makeCandidates } from './staff.js';
import { context, serveNext, answerAsk } from './serve.js';
import { morningDeliveries, settlePayables, reviewPromises, unitCost, productOpen } from './suppliers.js';
import { settleQueue, rollEvents, rollStory, defaultChoice } from './events.js';
import { competitionFactor, reviewRivals, standings } from './rivals.js';
import { checkProgress } from './progression.js';
import { test } from './predicates.js';

export const costScale = (C, S) => (S.mode === 'endless' ? 1 + C.eco.endless.costGrowth * Math.floor((S.day - 1) / 30) : 1);

export function visitorFactors(C, S, shop) {
  const L = C.locations, P = C.eco.placement, camp = shop.campaign ? C.campaign[shop.campaign] : null, staff = staffEffects(C, S, shop), fest = S.features.events ? festivalNow(C, S) : null;
  let windows = 0;
  if (S.features.placement) for (const sh of shop.shelves) if (zone(shop, sh.pos) === 'window') for (const p of sh.slots) if (p && units(shop, p) > 0) windows++;
  const marketing = (camp ? 1 + (camp.visitors - 1) * (1 + staff.campaign) : 1) * (shop.carry && shop.carry.until >= S.day ? shop.carry.v : 1);
  return {
    base: C.diff[S.difficulty].visitors * (S.footfall ?? 1), reputation: C.eco.visitors.floor + S.rep / 100, weekday: L.weekdays[(S.day - 1) % 7],
    weather: S.features.weather ? C.weather[S.weather].visitors : 1, marketing, events: mul(S, 'visitors') * (fest ? fest.visitors : 1),
    competition: competitionFactor(C, S), place: C.location[shop.loc].footfall * (1 + windows * P.windowVisitorsPerSlot) * shopEffects(C, shop).visitors, loyalty: 1 + (S.loyalty - 10) / 1000,
  };
}
export const expectedVisitors = f => f.base * f.reputation * f.weekday * f.weather * f.marketing * f.events * f.competition * f.place * f.loyalty;

export function openShop(C, S, shop) {
  const f = visitorFactors(C, S, shop), E = C.eco, sv = E.service;
  const n = Math.max(1, Math.round(expectedVisitors(f) * between(S, E.visitors.randomLow, E.visitors.randomHigh)));
  const camp = shop.campaign ? C.campaign[shop.campaign] : null, minutes = sv.openMinutes + (camp?.minutes ?? 0);
  if (camp) {
    postShop(S, shop, 'marketing', camp.cost, camp.name); S.totals.campaigns++;
    if (camp.demand) S.effects.push({ k: 'demand', target: camp.demand.target, v: camp.demand.v, left: 1, title: camp.name });
    if (camp.tolerance) S.effects.push({ k: 'tolerance', target: 'all', v: camp.tolerance, left: 1, title: camp.name });
    if (camp.service) S.effects.push({ k: 'service', target: null, v: camp.service, left: 1, title: camp.name });
    if (camp.loyalty) S.loyalty = clamp(S.loyalty + camp.loyalty, 0, 100);
    if (camp.cleanliness) shop.clean = clamp(shop.clean + camp.cleanliness, 0, 100);
    if (camp.carry) shop.carry = { v: camp.carry, until: S.day + camp.carryDays };
  }
  // Arrivals bunch gently around late morning and late afternoon.
  const arr = [];
  for (let i = 0; i < n; i++) { const u = rnd(S), bunch = rnd(S); arr.push(Math.round((bunch < 0.6 ? u : bunch < 0.8 ? 0.3 + u * 0.14 : 0.72 + u * 0.16) * minutes * 10) / 10); }
  arr.sort((a, b) => a - b);
  const counts = slotCounts(shop), shelf = {};
  for (const p in counts) shelf[p] = Math.min(units(shop, p), counts[p] * slotCapacity(C, p));
  let orders = 0;
  if (S.features.staff && shop.online && shop.staff.length) orders = Math.max(0, Math.round(E.online.orders * S.rep / 60 * (shop.delivery ? E.online.deliveryMultiplier : 1) * between(S, 0.8, 1.2)));
  shop.open = { n, i: 0, arr, minutes, till: 0, shelf, sold: {}, lost: {}, lostBy: {}, sat: 0, served: 0, buyers: 0, walkouts: 0, praise: 0, care: 0, repShift: 0, via: f.marketing > 1 ? 1 - 1 / f.marketing : 0, viaMarketing: 0, newcomers: 0, asks: 0, asked: [], attend: false, orders, recent: [], factors: f };
  for (const p of Object.values(shop.promos)) if (p) S.totals.promoDays++;
}
export function resolvePending(C, S, fx) { if (S.pending) answerAsk(C, S, S.shops[S.active], defaultChoice(C.interaction[S.pending.id]), fx); }

export function runRest(C, S, shop, fx, limit = Infinity) {
  const main = S.shops[S.active] === shop;
  let ctx = context(C, S, shop), n = 0;
  while (shop.open.i < shop.open.n && n++ < limit) { if (main && S.pending) resolvePending(C, S, fx); serveNext(C, S, shop, ctx, fx, limit === Infinity); }
  if (main && S.pending && limit === Infinity) resolvePending(C, S, fx);
}

export function openDay(C, S, fx) {
  settleQueue(C, S, fx);
  if (S.phase === 'ended') return;
  if (S.neg) S.neg = null;
  S.unattended = [];
  S.shops.forEach((shop, i) => {
    if (i === S.active) return;
    const boss = staffEffects(C, S, shop).supervised;
    if (shop.delegated && boss) autoRestock(C, S, shop); else S.unattended.push(i);
  });
  for (const shop of S.shops) openShop(C, S, shop);
  S.phase = 'open'; S.effects.forEach(e => { e.used = 1; });
  fx.push({ type: 'opened', n: S.shops[S.active].open.n });
}
// A supervisor restocks a delegated branch from the dependable basic supplier.
export function autoRestock(C, S, shop) {
  const basic = C.suppliers.find(s => s.leadTimeDays === 0 && s.minimumOrder === 0 && s.reliability === 1) ?? C.suppliers[0], keep = 40000;
  const i = S.shops.indexOf(shop);
  const list = C.products.filter(p => basic.products.includes(p.id) && productOpen(C, S, p.id)).sort((a, b) => b.demandWeight * (b.referencePrice - b.wholesaleCost) - a.demandWeight * (a.referencePrice - a.wholesaleCost)).slice(0, shop.shelves.length * C.eco.start.slotsPerShelf);
  for (const p of list) {
    const need = Math.min(24, Math.round(p.demandWeight * (p.shelfLifeDays ? 1.6 : 2.6))) - units(shop, p.id), each = unitCost(C, S, basic.id, p.id);
    if (need < 4 || S.cash - need * each < keep) continue;
    postShop(S, shop, 'purchase', need * each, `Order from ${basic.name}`, { p: p.id, q: need });
    const st = shop.stock[p.id] ??= { b: [], v: 0 }; st.b.push([need, p.shelfLifeDays ? S.day + p.shelfLifeDays : 0]); st.v += need * each;
  }
  fillSlots(C, S, shop);
}

function onlineOrders(C, S, shop, fx) {
  const o = shop.open; if (!o.orders) return;
  const ctx = context(C, S, shop); let sold = 0;
  for (let k = 0; k < o.orders; k++) {
    const t = pickWeighted(S, ctx.types.map(x => x.share)), type = ctx.types[t], want = 1 + Math.floor(rnd(S) * 3); let got = 0;
    for (let j = 0; j < want; j++) {
      const i = pickWeighted(S, ctx.base), p = ctx.pool[i].id, r = ctx.price[p] / ctx.ref[p];
      if (units(shop, p) <= 0) { o.lost.stockout = (o.lost.stockout ?? 0) + 1; continue; }
      if (rnd(S) < 1 / (1 + Math.exp(type.sensitivity * (r - type.tolerance - 0.03))) && ctx.price[p] <= type.budget) {
        const c = units(shop, p), st = shop.stock[p], cost = c === 1 ? st.v : Math.round(st.v / c);
        const b = st.b[0]; b[0]--; if (!b[0]) st.b.shift(); st.v -= cost;
        postShop(S, shop, 'sale', ctx.price[p], 'Online order', { p, q: 1 }); postShop(S, shop, 'cogs', cost, 'Goods sold', { p, q: 1 });
        o.sold[p] = (o.sold[p] ?? 0) + 1; S.totals.revenue += ctx.price[p]; S.totals.sales++; got++;
      }
    }
    if (got) { sold++; if (shop.delivery) postShop(S, shop, 'delivery', C.eco.online.deliveryCost, 'Local deliveries'); }
  }
  S.totals.onlineOrders += sold; o.onlineSold = sold;
}

export function closeDay(C, S, fx) {
  const D = C.diff[S.difficulty].dailyCosts, scale = costScale(C, S), E = C.eco, H = { d: S.day, visitors: 0, buyers: 0, served: 0, lost: {}, lostBy: {}, newcomers: 0, via: 0, ads: 0, online: 0, rep0: S.rep, weather: S.weather, walkouts: 0 };
  let sat = 0, praise = 0, care = 0, shift = 0;
  for (const shop of S.shops) {
    runRest(C, S, shop, fx); onlineOrders(C, S, shop, fx);
    const o = shop.open, st = staffEffects(C, S, shop), first = shop === S.shops[0];
    const rent = shop.rent ?? D.rent;
    postShop(S, shop, 'rent', Math.round((rent + (first ? S.rentExtra : 0)) * scale * mul(S, 'opcost', t => t === 'rent')), 'Rent');
    postShop(S, shop, 'utilities', Math.round(D.utilities * scale * mul(S, 'opcost', t => t === 'utilities')), 'Utilities');
    postShop(S, shop, 'upkeep', Math.round(D.upkeep * scale * mul(S, 'opcost', t => t === 'upkeep')), 'Insurance and upkeep');
    if (shop.cleaning) postShop(S, shop, 'cleaning', C.upgrade.cleaning.cost, 'Cleaning routine');
    let paid = true;
    if (S.features.staff && shop.staff.length) {
      paid = S.cash >= sum(shop.staff, e => e.wage);
      for (const e of shop.staff) postShop(S, shop, 'wages', e.wage, e.name);
      tendMorale(C, S, shop, o.served, paid, fx);
      if (!paid) fx.push({ type: 'note', tone: 'bad', text: 'Wages went out late tonight. The staff noticed.' });
    }
    if (S.features.upkeep) {
      const K = E.cleanliness;
      shop.clean = clamp(shop.clean + (shop.cleaning ? (shop.clean < K.routineCap ? K.routineGain : 0) : -(K.dailyLoss + o.served * K.perVisitor)) + st.clean, 0, 100);
    }
    sat += o.sat; praise += o.praise; care += o.care; shift += o.repShift;
    H.visitors += o.n; H.buyers += o.buyers; H.served += o.served; H.newcomers += o.newcomers; H.via += o.viaMarketing; H.online += o.onlineSold ?? 0; H.walkouts += o.walkouts;
    for (const k in o.lost) H.lost[k] = (H.lost[k] ?? 0) + o.lost[k];
    for (const p in o.lostBy) { const b = H.lostBy[p] ??= {}; for (const k in o.lostBy[p]) b[k] = (b[k] ?? 0) + o.lostBy[p][k]; }
    shop.lastSold = o.sold;
    shop.recentSales = [...(shop.recentSales ?? []), o.sold].slice(-3);
  }
  // Depreciation, then the bank.
  for (const a of S.assets) { const c = a.days > 1 ? Math.round(a.left / a.days) : a.left; if (c) post(S, 'depreciation', c, a.name); a.left -= c; a.days--; }
  S.assets = S.assets.filter(a => a.days > 0);
  if (S.loan > 0) {
    post(S, 'interest', Math.round(S.loan * E.loan.dailyInterest), 'Loan interest');
    if (S.day % E.loan.everyDays === 0 && S.defer) { S.deferrals++; post(S, 'interest', E.loan.deferFee, 'Fee for a late instalment'); }
    else if (S.day % E.loan.everyDays === 0) { const a = Math.min(E.loan.instalment, S.loan); post(S, 'principal', a, 'Loan instalment'); fx.push({ type: 'instalment', amount: a }); }
  }
  settlePayables(C, S, fx);
  if (S.features.story || S.features.events || S.promises.length) reviewPromises(C, S, fx);
  // Reputation.
  const R = E.reputation, expect = S.mode === 'endless' ? Math.min(E.endless.expectationMax, Math.floor((S.day - 1) / 30) * E.endless.expectation) : 0;
  H.sat = H.served ? sat / H.served : R.neutral;
  let change = clamp((H.sat - R.neutral - expect) / R.divisor, -R.max, R.max);
  if (change > 0) change *= (100 - S.rep) / R.gainScale;
  S.rep = clamp(S.rep + change + shift, 0, 100); H.rep = S.rep;
  S.loyalty = clamp(S.loyalty * 0.985 + Math.min(1.2, care * 0.06) + (S.features.upkeep ? Math.min(0.8, praise * 0.08) : 0), 0, 100);
  // Insolvency.
  if (S.cash < 0) { S.negative++; fx.push({ type: 'overdrawn', times: S.negative }); } else S.negative = 0;
  if (S.features.rivals) reviewRivals(C, S, fx);
  const rep = report(S, S.day); H.ads = rep.marketing;
  S.history.push(H);
  // Counters used by unlocks, ranks and achievements.
  const T = S.totals; T.visitors += H.visitors; T.bestVisitors = Math.max(T.bestVisitors, H.visitors); T.totalRevenue = T.revenue; T.totalSales = T.sales;
  if (rep.net > 0) { T.profitableDays++; const ratio = S.shops[S.active].open ? context(C, S, S.shops[S.active]).avgRatio : 1; if (ratio <= 0.95) T.cheapProfitDays++; if (ratio >= 1.05) T.dearProfitDays++; }
  T.bestProfit = Math.max(T.bestProfit, rep.net); if (!S.shops.some(x => x.staff.length)) T.bestSoloProfit = Math.max(T.bestSoloProfit, rep.net);
  if (!H.lost.stockout && H.visitors >= 80) T.cleanDay = 1;
  const fresh = Object.keys(rep.products).some(p => rep.products[p].units && C.product[p].shelfLifeDays); T.noWasteStreak = rep.writeoffs || !fresh ? 0 : T.noWasteStreak + 1;
  if (S.features.rivals) { const table = standings(C, S); S.rank = table.findIndex(r => r.id === 'player') + 1; H.rank = S.rank; H.index = table.map(r => [r.id, Math.round(r.index * 10) / 10, Math.round(r.share * 10) / 10]); }
  for (const h of S.history.slice(0, -4)) if (h.lostBy) { S.history[S.history.indexOf(h)] = { ...h, lostBy: undefined }; }
  S.phase = 'close';
  checkProgress(C, S, fx);
  if (S.negative >= E.insolvencyClosings) finish(C, S, fx);
  fx.push({ type: 'closed', net: rep.net });
}

export function finish(C, S, fx) {
  S.phase = 'ended';
  if (S.mode === 'challenge') {
    const sc = C.scenario[S.scenario], bust = S.negative >= C.eco.insolvencyClosings;
    S.result = bust ? 'lost' : ['gold', 'silver', 'bronze'].find(m => test(C, S, sc.goals[m])) ?? 'lost';
    if (S.result === 'gold') { S.totals.gold = 1; checkProgress(C, S, fx); }
    S.ending = bust ? 'closed' : 'challenge';
  } else S.ending = C.story.endings.find(e => test(C, S, e.when)).id;
  fx.push({ type: 'ended', ending: S.ending, result: S.result ?? null });
}
export function epilogue(C, S) { return C.story.epilogue.filter(e => test(C, S, e.when)).map(e => e.text); }

export function rollWeather(C, S, day) {
  const season = Math.floor((day - 1) / C.locations.seasonLength) % 4;
  return C.locations.weather[pickWeighted(S, C.locations.weather.map(w => w.weights[season]))].id;
}
const CAUSES = { up: ['a poor harvest', 'dearer fuel', 'a port queue', 'a strike at the depot'], down: ['a good harvest', 'cheaper fuel', 'a warehouse clearance', 'a new route'] };

export function morning(C, S, fx) { // runs at the start of every day, including Day 1
  for (const shop of S.shops) { const lost = expire(C, S, shop); for (const l of lost) fx.push({ type: 'spoil', p: l.p, q: l.q, expired: true }); }
  if (S.features.market && S.day > 1) for (const c of C.categories) {
    const s = C.eco.suppliers, move = between(S, -s.drift, s.drift), old = S.drift[c] ?? 1; S.drift[c] = clamp(old + move, s.driftLow, s.driftHigh);
    if (Math.abs(move) > s.drift * 0.8 && C.products.some(p => p.category === c && (S.adopted.includes(p.id) || productOpen(C, S, p.id)))) S.news.push({ text: `${c} costs are ${move > 0 ? 'up' : 'down'} a little after ${CAUSES[move > 0 ? 'up' : 'down'][Math.floor(rnd(S) * 4)]}.`, tone: move > 0 ? 'bad' : 'good' });
  }
  const f = S.features.events ? festivalNow(C, S) : null;
  if (f) S.news.push({ text: `${f.name} is on. The streets are full.`, tone: 'good' });
  if (S.features.story) rollStory(C, S, fx);
  if (S.features.events && S.phase !== 'ended') rollEvents(C, S, fx);
  if (S.features.staff && S.unlocked.includes('staff') && (S.day - (S.candidateDay ?? -9) >= 3)) { makeCandidates(C, S); S.candidateDay = S.day; }
}

export function nextDay(C, S, fx) {
  const last = S.mode === 'campaign' ? C.eco.campaignDays : S.mode === 'challenge' ? C.scenario[S.scenario].days : Infinity;
  if (S.day >= last) { finish(C, S, fx); return; }
  S.day++; S.phase = 'morning'; S.defer = false; S.news = []; S.pending = null; S.attention = C.eco.service.attention; S.unattended = [];
  for (const shop of S.shops) { shop.open = null; shop.campaign = null; shop.promos = shop.keepPromos ? shop.promos : {}; }
  S.effects = S.effects.map(e => ({ ...e, left: e.left - 1 })).filter(e => e.left > 0);
  compact(S);
  if (S.features.weather) { S.weather = rnd(S) < 0.8 ? S.forecast : rollWeather(C, S, S.day); S.forecast = rollWeather(C, S, S.day + 1); }
  morningDeliveries(C, S, fx);
  morning(C, S, fx);
  checkProgress(C, S, fx);
}
