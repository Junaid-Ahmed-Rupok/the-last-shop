// The engine's only entry points: newGame() creates a state; dispatch(state, action) -> { state, effects } changes it.
import { cloneState, clamp, isInt, seedFrom, money, rnd } from './util.js';
import { post, audit, report, balances } from './ledger.js';
import * as shopLib from './shop.js';
import * as sup from './suppliers.js';
import { chooseFrom, validChoice } from './events.js';
import { answerAsk, context } from './serve.js';
import { openDay, closeDay, nextDay, runRest, morning, rollWeather, finish, epilogue, visitorFactors, expectedVisitors, costScale, resolvePending } from './day.js';
import { makeCandidates, expectedWage, productivity, staffEffects } from './staff.js';
import { makeRivals, baseScore, standings, rivalPrice, competitionFactor } from './rivals.js';
import { checkProgress } from './progression.js';
import { test, stat } from './predicates.js';
import { planRestock, measure, advice, buyChance } from './insight.js';

export const SCHEMA_VERSION = 3;
export const ALL_FEATURES = { events: true, rivals: true, staff: true, story: true, unlocks: true, achievements: true, market: true, weather: true, placement: true, upkeep: true, queue: true };
export const CORE_FEATURES = { events: false, rivals: false, staff: false, story: false, unlocks: false, achievements: false, market: false, weather: false, placement: true, upkeep: true, queue: true };
const PLAN = sup.PLAN;

export function createEngine(C) {
  const shopOf = S => S.shops[S.active];
  const planning = S => (PLAN.includes(S.phase) ? null : 'This is done before opening.');
  const notOpen = S => (S.phase === 'open' ? 'Wait until the shop is closed.' : S.phase === 'ended' ? 'This run has ended.' : null);
  const hasShelf = (S, i) => (isInt(i) && shopOf(S).shelves[i] ? null : 'There is no such shelf.');
  const hasSlot = (S, i, j) => hasShelf(S, i) ?? (isInt(j) && j >= 0 && j < shopOf(S).shelves[i].slots.length ? null : 'There is no such slot.');

  function newShop(loc, shelves, rent, first) {
    const max = C.eco.start.maxShelves, order = [0, 2, 3, 6, 4, 1, 5, 7];
    return { loc, rent, maxShelves: max, shelves: order.slice(0, shelves).sort((a, b) => a - b).map(pos => ({ pos, slots: Array(C.eco.start.slotsPerShelf).fill(null) })), stock: {}, prices: {}, promos: {}, keepPromos: false, owned: [], cleaning: false, clean: first ? C.eco.start.clean : 85, stance: 'steady', campaign: null, carry: null, staff: [], online: false, delivery: false, delegated: false, grace: 10, open: null, lastSold: {}, recentSales: [] };
  }

  function newGame(opt = {}) {
    const E = C.eco, sc = opt.scenario ? C.scenario[opt.scenario] : null, set = sc?.setup ?? {}, mode = sc ? 'challenge' : opt.mode ?? 'campaign';
    const seedText = String(opt.seed ?? '1'), features = { ...ALL_FEATURES, ...(sc ? { story: false } : {}), ...(opt.features ?? {}) };
    const S = {
      schemaVersion: SCHEMA_VERSION, mode, scenario: sc?.id ?? null, difficulty: C.diff[opt.difficulty] ? opt.difficulty : 'normal', seedText, seed: seedFrom(seedText), rng: seedFrom(seedText), features,
      day: 1, phase: 'morning', cash: set.cash ?? E.start.cash, loan: set.loan ?? E.start.loan, rep: set.rep ?? E.start.rep, loyalty: 10, negative: 0, rentExtra: 0,
      shops: [newShop(C.locations.neighbourhoods[0].id, set.shelves ?? E.start.shelves, null, true)], active: 0,
      ledger: [], history: [], assets: [], orders: [], payables: [], promises: [], deals: {}, neg: null, lastNeg: null, negotiated: {}, lastOrder: null, prevOrder: null,
      effects: [], queue: [], warnings: [], eventLog: {}, lastMajor: null, pending: null, flags: {}, standing: {}, told: [], journal: [], news: [],
      weather: 'sunny', forecast: 'cloudy', drift: {}, rel: Object.fromEntries(C.suppliers.map(s => [s.id, s.relationship])), rivals: makeRivals(C), seen: [], rank: 4, scoreBase: 1,
      unlocked: [...(set.unlocks ?? [])], achieved: [], rankTitle: 0, candidates: [], attention: E.service.attention, adopted: [], limit: set.products || set.suppliers ? { products: set.products ?? null, suppliers: set.suppliers ?? null } : null,
      totals: { sales: 0, totalSales: 0, revenue: 0, totalRevenue: 0, visitors: 0, bestVisitors: 0, profitableDays: 0, bestProfit: 0, bestSoloProfit: 0, cheapProfitDays: 0, dearProfitDays: 0, cleanDay: 0, noWasteStreak: 0, promoDays: 0, campaigns: 0, luxurySold: 0, onlineOrders: 0, dealsWon: 0, brokenPromises: 0, kindness: 0, everHired: 0, gold: 0 },
      ending: null, result: null, nextId: 1, unattended: [], defer: false, deferrals: 0,
    };
    const shop = S.shops[0];
    if (set.maxShelves) { shop.maxShelves = set.maxShelves; if (shop.shelves.some(x => x.pos >= set.maxShelves)) shop.shelves.forEach((x, i) => { x.pos = i; }); }
    S.adopted = C.products.filter(p => (set.products ? set.products.includes(p.id) : !p.unlock)).map(p => p.id);
    for (const [p, q] of Object.entries(set.stock ?? E.start.stock)) { shop.stock[p] = { b: [[q, C.product[p].shelfLifeDays ? 1 + C.product[p].shelfLifeDays : 0]], v: q * C.product[p].wholesaleCost }; }
    if (set.products) for (const id of set.products) { const u = C.product[id].unlock; if (u && !S.unlocked.includes(u)) S.unlocked.push(u); }
    shopLib.autoAssign(C, S, shop, Object.keys(shop.stock));
    const bills = set.bills === 0 ? [] : E.start.bills, owed = bills.reduce((t, b) => t + b.amount, 0), inv = shopLib.inventoryValue(S);
    S.opening = { cash: S.cash, inventory: inv, transit: 0, fixed: 0, payable: 0, loan: S.loan, bills: owed, equity: S.cash + inv - S.loan - owed };
    for (const b of bills) post(S, 'bill', b.amount, b.name);
    for (const m of sc?.modifiers ?? []) S.effects.push({ k: m.k, target: m.target ?? null, v: m.v, left: m.days ?? sc.days, title: sc.name });
    S.scoreBase = baseScore(C, S);
    if (features.weather) { S.weather = rollWeather(C, S, 1); S.forecast = rollWeather(C, S, 2); }
    morning(C, S, []);
    return S;
  }

  // Each action: check() returns the reason it is unavailable, or null; run() changes the draft.
  const actions = {
    phase: { check: (S, a) => planning(S) ?? (PLAN.includes(a.to) ? null : 'Unknown phase.'), run: (S, a) => { S.phase = a.to; } },
    choose: {
      check(S, a) {
        const q = S.queue.find(x => x.id === a.id && x.kind === a.kind); if (!q) return 'That choice has passed.';
        const def = q.kind === 'event' ? C.event[q.id] : C.beat[q.id]; if (!validChoice(def, a.index)) return 'Unknown choice.';
        const cost = (def.choices[a.index].effects ?? []).reduce((t, e) => t + (e.k === 'cash' && e.v < 0 ? -e.v : 0), 0);
        return cost > Math.max(0, S.cash) ? `You need ${money(cost)} for this.` : null;
      },
      run(S, a, fx) { chooseFrom(C, S, S.queue.find(x => x.id === a.id && x.kind === a.kind), a.index, fx); },
    },
    order: { check: (S, a) => sup.checkOrder(C, S, a), run: (S, a, fx) => sup.placeOrder(C, S, a, fx) },
    cancelOrder: {
      check(S, a) { const o = S.orders.find(x => x.id === a.id); return planning(S) ?? (o ? (o.day === S.day ? null : 'It is already on the road.') : 'That order has gone.'); },
      run(S, a, fx) { const o = S.orders.find(x => x.id === a.id); if (!o.credit) post(S, 'shortfall', o.total, 'Order cancelled'); S.orders = S.orders.filter(x => x !== o); S.rel[o.supplier] = clamp(S.rel[o.supplier] - 6, 0, 100); fx.push({ type: 'note', tone: 'bad', text: `Order cancelled. ${C.supplier[o.supplier].contact} sighs.` }); },
    },
    negotiate: { check: (S, a) => sup.checkNegotiate(C, S, a), run: (S, a, fx) => sup.negotiate(C, S, a, fx) },
    endNegotiation: { check: S => (S.neg ? null : 'No negotiation is open.'), run: (S, a, fx) => sup.endNegotiation(C, S, fx) },

    assign: {
      check: (S, a) => planning(S) ?? hasSlot(S, a.shelf, a.slot) ?? (a.product === null || C.product[a.product] ? null : 'Unknown product.') ?? (a.product && !sup.productOpen(C, S, a.product) ? 'You cannot stock that yet.' : null),
      run: (S, a) => { shopOf(S).shelves[a.shelf].slots[a.slot] = a.product; },
    },
    swapSlots: { check: (S, a) => planning(S) ?? hasSlot(S, a.a?.[0], a.a?.[1]) ?? hasSlot(S, a.b?.[0], a.b?.[1]), run: (S, a) => { const s = shopOf(S).shelves, x = s[a.a[0]].slots, y = s[a.b[0]].slots, t = x[a.a[1]]; x[a.a[1]] = y[a.b[1]]; y[a.b[1]] = t; } },
    fillSlots: { check: planning, run: S => shopLib.fillSlots(C, S, shopOf(S)) },
    clearSlots: { check: planning, run: S => { for (const sh of shopOf(S).shelves) sh.slots = sh.slots.map(() => null); } },
    moveShelf: { check: (S, a) => planning(S) ?? hasShelf(S, a.shelf) ?? (isInt(a.pos) && a.pos >= 0 && a.pos < shopOf(S).maxShelves ? null : 'There is no room there.'), run: (S, a) => { const s = shopOf(S), me = s.shelves[a.shelf], other = s.shelves.find(x => x.pos === a.pos); if (other) other.pos = me.pos; me.pos = a.pos; s.shelves.sort((x, y) => x.pos - y.pos); } },
    removeShelf: {
      check: (S, a) => planning(S) ?? hasShelf(S, a.shelf) ?? (shopOf(S).shelves.length > 1 ? null : 'The shop needs at least one shelf.'),
      run(S, a) {
        const s = shopOf(S), i = S.active, back = Math.round(C.upgrade.shelf.cost * C.eco.upgrades.shelfRefund); s.shelves.splice(a.shelf, 1);
        const asset = S.assets.filter(x => x.id === 'shelf' && x.shop === i).pop(), book = asset ? asset.left : 0, part = Math.min(book, back);
        if (asset) S.assets.splice(S.assets.indexOf(asset), 1);
        post(S, 'resale', part, 'Shelf sold'); post(S, 'depreciation', book - part, 'Shelf sold below book value'); post(S, 'disposalgain', back - part, 'Shelf sold');
      },
    },
    setPrice: { check: (S, a) => planning(S) ?? (C.product[a.product] ? null : 'Unknown product.') ?? (isInt(a.price) && a.price >= 5 && a.price <= C.product[a.product].referencePrice * 4 ? null : 'Choose a price between 5 cents and four times the reference price.'), run: (S, a) => { shopOf(S).prices[a.product] = a.price; } },
    setAllPrices: { check: (S, a) => planning(S) ?? (typeof a.ratio === 'number' && a.ratio >= 0.4 && a.ratio <= 2 ? null : 'Choose between 40% and 200% of reference.'), run: (S, a) => { for (const p of C.products) if (!a.category || p.category === a.category) shopOf(S).prices[p.id] = Math.max(5, Math.round(p.referencePrice * a.ratio)); } },
    promote: {
      check(S, a) { if (!C.product[a.product] || ![0, 10, 20, 30].includes(a.off)) return 'Unknown promotion.'; const live = Object.entries(shopOf(S).promos).filter(x => x[1] && x[0] !== a.product).length; return planning(S) ?? (a.off && live >= 3 ? 'Three promotions a day is the most people will read.' : null); },
      run: (S, a) => { if (a.off) shopOf(S).promos[a.product] = a.off; else delete shopOf(S).promos[a.product]; },
    },
    keepPromos: { check: (S, a) => planning(S) ?? (typeof a.on === 'boolean' ? null : 'Choose on or off.'), run: (S, a) => { shopOf(S).keepPromos = a.on; } },
    campaign: { check: (S, a) => planning(S) ?? (a.id === null || C.campaign[a.id] ? null : 'Unknown campaign.') ?? (a.id && C.campaign[a.id].cost > S.cash ? `You need ${money(C.campaign[a.id].cost)}.` : null), run: (S, a) => { shopOf(S).campaign = a.id; } },
    sweep: { check: S => planning(S) ?? (S.attention >= C.eco.service.sweep.attention ? shopOf(S).clean >= 97 ? 'The shop is already spotless.' : null : 'You have no energy left for that today.'), run: S => { S.attention -= C.eco.service.sweep.attention; shopOf(S).clean = clamp(shopOf(S).clean + C.eco.service.sweep.clean, 0, 100); } },

    open: { check: planning, run: (S, a, fx) => openDay(C, S, fx) },
    serve: {
      check: S => (S.phase !== 'open' ? 'The shop is not open.' : shopOf(S).open.i >= shopOf(S).open.n ? 'Everyone has been served.' : null),
      run(S, a, fx) { runRest(C, S, shopOf(S), fx, 1); },
    },
    skip: { check: S => (S.phase === 'open' ? null : 'The shop is not open.'), run: (S, a, fx) => { runRest(C, S, shopOf(S), fx); } },
    answer: { check: (S, a) => (S.pending && validChoice(C.interaction[S.pending.id], a.index) ? null : 'Nobody is waiting for an answer.'), run: (S, a, fx) => answerAsk(C, S, shopOf(S), a.index, fx) },
    stance: { check: (S, a) => (S.phase === 'ended' ? 'This run has ended.' : C.eco.service.stances[a.id] ? null : 'Unknown pace.'), run: (S, a) => { shopOf(S).stance = a.id; } },
    attend: { check: S => (S.phase !== 'open' ? 'The shop is not open.' : shopOf(S).open.i >= shopOf(S).open.n ? 'Nobody else is coming in.' : shopOf(S).open.attend ? 'You are already on your way over.' : S.attention < 1 ? 'You have no energy left for that today.' : null), run: S => { S.attention--; shopOf(S).open.attend = true; } },
    close: { check: S => (S.phase === 'open' ? null : 'The shop is not open.'), run: (S, a, fx) => closeDay(C, S, fx) },
    nextDay: { check: S => (S.phase === 'close' ? null : 'Close the shop first.'), run: (S, a, fx) => nextDay(C, S, fx) },

    defer: { // ask the bank to skip tonight's instalment; the debt and its interest stay
      check: (S, a) => planning(S) ?? (typeof a.on !== 'boolean' ? 'Choose yes or no.' : S.loan <= 0 ? 'There is no loan.' : S.day % C.eco.loan.everyDays ? 'No instalment is due today.' : a.on && S.deferrals >= C.eco.loan.maxDeferrals ? 'The bank has been patient twice already.' : null),
      run: (S, a) => { S.defer = a.on; },
    },
    repay: { check: (S, a) => notOpen(S) ?? (S.loan <= 0 ? 'The loan is already repaid.' : isInt(a.amount) && a.amount > 0 && a.amount <= S.loan ? a.amount > S.cash ? `You have ${money(Math.max(0, S.cash))}.` : null : 'Choose an amount up to the balance.'), run: (S, a, fx) => { post(S, 'principal', a.amount, 'Extra repayment'); if (!S.loan) fx.push({ type: 'debtfree' }); checkProgress(C, S, fx); } },
    upgrade: {
      check(S, a) {
        const u = C.upgrade[a.id], s = shopOf(S); if (!u || u.kind === 'daily') return 'Unknown upgrade.';
        const base = notOpen(S); if (base) return base;
        if (u.unlock && !S.unlocked.includes(u.unlock)) return `Locked: ${C.unlock[u.unlock].hint}.`;
        if (u.kind === 'shelf') { if (s.shelves.length >= s.maxShelves) return `This shop holds ${s.maxShelves} shelves.`; } else if (s.owned.includes(u.id)) return 'You own this.';
        if (u.requires && !s.owned.includes(u.requires)) return `Needs ${C.upgrade[u.requires].name}.`;
        return u.cost > S.cash ? `You need ${money(u.cost)}.` : null;
      },
      run(S, a, fx) { install(S, a.id); post(S, 'upgrade', C.upgrade[a.id].cost, C.upgrade[a.id].name); S.assets.push({ id: a.id, name: C.upgrade[a.id].name, left: C.upgrade[a.id].cost, days: C.eco.upgrades.depreciationDays, shop: S.active }); fx.push({ type: 'upgraded', id: a.id }); checkProgress(C, S, fx); },
    },
    cleaning: { check: (S, a) => notOpen(S) ?? (typeof a.on === 'boolean' ? null : 'Choose on or off.'), run: (S, a) => { shopOf(S).cleaning = a.on; } },

    hire: { check(S, a) { const c = S.candidates.find(x => x.id === a.id); return notOpen(S) ?? (S.features.staff && S.unlocked.includes('staff') ? null : `Locked: ${C.unlock.staff.hint}.`) ?? (c ? shopOf(S).staff.length >= (shopOf(S).maxShelves > 8 ? 6 : 4) ? 'There is no room for another person.' : shopOf(S).staff.some(e => e.role === c.role && c.role !== 'cashier') ? 'You already have someone in that role.' : null : 'That person has found other work.'); },
      run(S, a, fx) { const c = S.candidates.find(x => x.id === a.id); S.candidates = S.candidates.filter(x => x !== c); shopOf(S).staff.push({ ...c, days: 0, morale: 72, warned: 0 }); S.totals.everHired++; fx.push({ type: 'note', tone: 'good', text: `${c.name} starts today.` }); checkProgress(C, S, fx); } },
    dismiss: { check: (S, a) => notOpen(S) ?? (shopOf(S).staff.some(e => e.id === a.id) ? null : 'Nobody by that name works here.'), run(S, a, fx) { const s = shopOf(S), e = s.staff.find(x => x.id === a.id); post(S, 'wages', e.wage, `${e.name}, final day`); s.staff = s.staff.filter(x => x !== e); for (const x of s.staff) x.morale = clamp(x.morale - 6, 0, 100); if (!s.staff.length) s.online = s.delivery = false; if (!s.staff.some(x => x.role === 'supervisor')) s.delegated = false; fx.push({ type: 'note', tone: 'info', text: `${e.name} has left.` }); } },
    raise: { check: (S, a) => notOpen(S) ?? (shopOf(S).staff.some(e => e.id === a.id) ? null : 'Nobody by that name works here.'), run(S, a) { const e = shopOf(S).staff.find(x => x.id === a.id); e.wage = Math.round(e.wage * 1.08 / 50) * 50; e.morale = clamp(e.morale + 14, 0, 100); } },
    online: { check: (S, a) => notOpen(S) ?? (S.unlocked.includes('online') ? shopOf(S).staff.length ? null : 'Online orders need an employee to pack them.' : `Locked: ${C.unlock.online.hint}.`), run: (S, a) => { shopOf(S).online = !!a.on; if (!a.on) shopOf(S).delivery = false; } },
    delivery: { check: (S, a) => notOpen(S) ?? (S.unlocked.includes('delivery') ? shopOf(S).online ? null : 'Switch on online orders first.' : `Locked: ${C.unlock.delivery.hint}.`), run: (S, a) => { shopOf(S).delivery = !!a.on; } },

    branch: { check(S, a) { const l = C.location[a.loc]; return notOpen(S) ?? (S.mode === 'endless' && S.unlocked.includes('branches') ? null : `Locked: ${C.unlock.branches.hint}.`) ?? (l && !S.shops.some(s => s.loc === l.id) ? S.shops.length >= C.eco.endless.maxBranches ? 'Five shops is the most one person can hold.' : l.setupCost > S.cash ? `You need ${money(l.setupCost)}.` : null : 'You already trade there.'); },
      run(S, a, fx) { const l = C.location[a.loc]; S.shops.push(newShop(l.id, C.eco.start.shelves, l.rent, false)); post(S, 'upgrade', l.setupCost, `New shop in ${l.name}`); S.assets.push({ id: 'branch', name: `Shop in ${l.name}`, left: l.setupCost, days: C.eco.upgrades.depreciationDays, shop: S.shops.length - 1 }); fx.push({ type: 'note', tone: 'good', text: `The shop in ${l.name} is yours. It needs stock and somebody to run it.` }); checkProgress(C, S, fx); } },
    visit: { check: (S, a) => (notOpen(S) ?? (isInt(a.shop) && S.shops[a.shop] ? null : 'There is no such shop.')), run: (S, a) => { S.active = a.shop; S.neg = null; } },
    delegate: { check: (S, a) => notOpen(S) ?? (isInt(a.shop) && S.shops[a.shop] ? S.shops[a.shop].staff.some(e => e.role === 'supervisor') ? null : 'Needs a store supervisor in that shop.' : 'There is no such shop.'), run: (S, a) => { S.shops[a.shop].delegated = !!a.on; } },
    endless: { check: S => (S.phase === 'ended' && S.mode === 'campaign' && ['finest', 'proud', 'standing'].includes(S.ending) ? null : 'Finish the 30-day campaign first.'), run(S, a, fx) { S.mode = 'endless'; S.features.story = false; S.ending = null; S.phase = 'close'; nextDay(C, S, fx); } },
  };

  function install(S, id) {
    const u = C.upgrade[id], s = shopOf(S);
    if (u.kind === 'shelf') { const used = s.shelves.map(x => x.pos); let pos = 0; while (used.includes(pos)) pos++; s.shelves.push({ pos, slots: Array(C.eco.start.slotsPerShelf).fill(null) }); s.shelves.sort((a, b) => a.pos - b.pos); return; }
    if (u.kind === 'premises') { const old = s.maxShelves; s.maxShelves = u.maxShelves; s.rent = u.rent; for (const x of s.shelves) if (x.pos >= old - 2) x.pos += u.maxShelves - old; s.shelves.sort((a, b) => a.pos - b.pos); }
    s.owned.push(id);
  }

  function check(state, action) {
    const h = Object.hasOwn(actions, action?.type) ? actions[action.type] : null;
    if (!h) return `Unknown action "${action?.type}".`;
    return h.check(state, action) ?? null;
  }
  function dispatch(state, action) {
    const reason = check(state, action);
    if (reason) return { state, effects: [{ type: 'refused', action: action?.type, reason }] };
    const S = cloneState(state), effects = [];
    actions[action.type].run(S, action, effects);
    S.totals.totalSales = S.totals.sales;
    return { state: S, effects };
  }

  const engine = {
    content: C, newGame, dispatch, check, audit, report, balances, actions: Object.keys(actions),
    lib: { ...shopLib, ...sup, standings: S => standings(C, S), context: (S, shop) => context(C, S, shop), rivalPrice: (S, r, c) => rivalPrice(C, S, r, c), competitionFactor: S => competitionFactor(C, S), visitorFactors: (S, shop) => visitorFactors(C, S, shop), expectedVisitors, costScale: S => costScale(C, S), epilogue: S => epilogue(C, S), test: (S, w) => test(C, S, w), stat: (S, k) => stat(C, S, k), expectedWage: e => expectedWage(C, e), productivity: e => productivity(C, e), staffEffects: (S, shop) => staffEffects(C, S, shop) },
  };
  engine.planRestock = (S, sid) => planRestock(C, S, sid);
  engine.measure = (S, id) => measure(C, S, id, install);
  engine.advice = S => advice(C, S);
  engine.buyChance = (S, pid) => buyChance(C, S, pid);
  return engine;
}
