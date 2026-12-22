// One row per money movement: {d: day, t: type, a: cents (always >= 0), c: cause, p?: product, q?: units, s?: shop index}.
// Every report is worked out from these rows. TYPES says how each type moves the five balances and which report line it belongs to.
export const TYPES = {
  sale:       { cash: 1, line: 'revenue', sign: 1 },
  refund:     { cash: -1, line: 'revenue', sign: -1 },
  cogs:       { inventory: -1, line: 'cogs' },
  purchase:   { cash: -1, inventory: 1, flow: 'stock' },
  creditbuy:  { payable: 1, inventory: 1 },
  payable:    { cash: -1, payable: -1, flow: 'suppliers' },
  prepay:     { cash: -1, transit: 1, flow: 'stock' },
  arrive:     { transit: -1, inventory: 1 },
  shortfall:  { cash: 1, transit: -1, flow: 'stock' },
  writeoff:   { inventory: -1, line: 'writeoffs' },
  rent:       { cash: -1, line: 'rent', opex: 1 },
  utilities:  { cash: -1, line: 'utilities', opex: 1 },
  upkeep:     { cash: -1, line: 'upkeep', opex: 1 },
  wages:      { cash: -1, line: 'wages', opex: 1 },
  marketing:  { cash: -1, line: 'marketing', opex: 1 },
  cleaning:   { cash: -1, line: 'cleaning', opex: 1 },
  repairs:    { cash: -1, line: 'repairs', opex: 1 },
  delivery:   { cash: -1, line: 'delivery', opex: 1 },
  event:      { cash: -1, line: 'events', opex: 1 },
  eventgain:  { cash: 1, line: 'events', opex: -1 },
  upgrade:    { cash: -1, fixed: 1, flow: 'upgrades' },
  resale:     { cash: 1, fixed: -1, flow: 'upgrades' },
  depreciation: { fixed: -1, line: 'depreciation' },
  disposalgain: { cash: 1, line: 'depreciation', sign: -1 },
  interest:   { cash: -1, line: 'interest' },
  principal:  { cash: -1, loan: -1, flow: 'loan' },
  bill:       { cash: -1, bills: -1, flow: 'bills' },
};
export const BALANCES = ['cash', 'inventory', 'transit', 'fixed', 'payable', 'loan', 'bills'];
const LINES = ['revenue', 'cogs', 'writeoffs', 'rent', 'utilities', 'upkeep', 'wages', 'marketing', 'cleaning', 'repairs', 'delivery', 'events', 'depreciation', 'interest'];

export function post(S, t, a, c, extra) {
  if (!a) return;
  const T = TYPES[t];
  S.ledger.push(extra ? { d: S.day, t, a, c, ...extra } : { d: S.day, t, a, c });
  if (T.cash) S.cash += T.cash * a;
  if (T.loan) S.loan += T.loan * a;
}

export function balances(S, upToDay = Infinity) {
  const b = { ...S.opening };
  for (const e of S.ledger) if (e.d <= upToDay) { const T = TYPES[e.t]; for (const k of BALANCES) if (T[k]) b[k] += T[k] * e.a; }
  b.assets = b.cash + b.inventory + b.transit + b.fixed;
  b.liabilities = b.payable + b.loan + b.bills;
  b.equity = b.assets - b.liabilities;
  return b;
}

export function summarise(entries) {
  const L = Object.fromEntries(LINES.map(k => [k, 0]));
  const flow = { sales: 0, stock: 0, suppliers: 0, running: 0, upgrades: 0, loan: 0, interest: 0, bills: 0 };
  let cashIn = 0, cashOut = 0, purchases = 0, opex = 0;
  const products = {}, causes = {};
  for (const e of entries) {
    const T = TYPES[e.t];
    if (T.line) {
      if (T.opex) { L[T.line] += T.opex * e.a; opex += T.opex * e.a; } else L[T.line] += (T.sign ?? 1) * e.a;
    }
    if (T.cash > 0) cashIn += e.a; else if (T.cash < 0) cashOut += e.a;
    if (T.cash) flow[T.flow ?? (T.line === 'revenue' ? 'sales' : T.line === 'interest' ? 'interest' : T.line === 'depreciation' ? 'upgrades' : 'running')] += T.cash * e.a;
    if (T.inventory > 0) purchases += e.a;
    if (e.p) {
      const p = products[e.p] ??= { units: 0, revenue: 0, cogs: 0, writeoff: 0, lostUnits: 0 };
      if (e.t === 'sale') { p.units += e.q; p.revenue += e.a; } else if (e.t === 'refund') p.revenue -= e.a;
      else if (e.t === 'cogs') p.cogs += e.a; else if (e.t === 'writeoff') { p.writeoff += e.a; p.lostUnits += e.q ?? 0; }
    }
    if (T.opex) causes[e.c] = (causes[e.c] ?? 0) + T.opex * e.a;
  }
  const gross = L.revenue - L.cogs;
  const net = gross - L.writeoffs - opex - L.depreciation - L.interest;
  return { ...L, gross, opex, net, cashIn, cashOut, purchases, flow, products, causes };
}
export const report = (S, from = S.day, to = from, shop = null) => summarise(S.ledger.filter(e => e.d >= from && e.d <= to && (shop === null || (e.s ?? 0) === shop)));

// Merge finished days so a long Endless save stays small: totals by day, type, product and cause never change.
export function compact(S, keepDays = 3, dropProductDays = 45) {
  const cut = S.day - keepDays, coarse = S.day - dropProductDays;
  if (!S.ledger.length || S.ledger[0].d > cut) return;
  const merged = new Map(), rest = [];
  for (const e of S.ledger) {
    if (e.d > cut) { rest.push(e); continue; }
    const old = e.d <= coarse, p = old ? undefined : e.p, c = old ? e.t : e.c;
    const key = `${e.d}|${e.t}|${p ?? ''}|${c}|${e.s ?? 0}`;
    const m = merged.get(key);
    if (m) { m.a += e.a; if (e.q) m.q = (m.q ?? 0) + e.q; }
    else { const n = { d: e.d, t: e.t, a: e.a, c }; if (p) n.p = p; if (e.q) n.q = e.q; if (e.s) n.s = e.s; merged.set(key, n); }
  }
  S.ledger = [...merged.values(), ...rest];
}

// The three accounting equations of section 10. Returns a list of problems; an empty list means the books balance.
export function audit(S) {
  const problems = [], b = balances(S), all = summarise(S.ledger);
  const held = { value: 0 }, fixed = S.assets.reduce((t, a) => t + a.left, 0);
  for (const shop of S.shops) for (const id in shop.stock) { const st = shop.stock[id]; held.value += st.v; if (st.b.some(x => x[0] < 0) || st.v < 0) problems.push(`negative stock of ${id}`); if (!st.b.length && st.v !== 0) problems.push(`value without units: ${id}`); }
  const transit = S.orders.reduce((t, o) => t + (o.credit ? 0 : o.total), 0), payable = S.payables.reduce((t, p) => t + p.amount, 0);
  if (S.opening.cash + all.cashIn - all.cashOut !== S.cash) problems.push(`cash ${S.opening.cash} + ${all.cashIn} - ${all.cashOut} != ${S.cash}`);
  if (S.opening.inventory + all.purchases - all.cogs - all.writeoffs !== held.value) problems.push(`inventory does not reconcile: ${S.opening.inventory + all.purchases - all.cogs - all.writeoffs} != ${held.value}`);
  if (b.assets - b.liabilities !== S.opening.equity + all.net) problems.push(`equity ${b.equity} != ${S.opening.equity} + ${all.net}`);
  if (b.cash !== S.cash || b.inventory !== held.value || b.transit !== transit || b.fixed !== fixed || b.payable !== payable || b.loan !== S.loan) problems.push(`balances differ from holdings ${JSON.stringify({ b, cash: S.cash, held: held.value, transit, fixed, payable, loan: S.loan })}`);
  if (!(S.rep >= 0 && S.rep <= 100)) problems.push(`reputation ${S.rep}`);
  return problems;
}
