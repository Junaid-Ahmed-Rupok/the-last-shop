// Ordering, deliveries, negotiation and promises.
import { clamp, rnd, sum, isInt, money } from './util.js';
import { post } from './ledger.js';
import { mul, add, forProduct, forId } from './modifiers.js';
import { addStock, autoAssign, postShop } from './shop.js';

export const deal = (S, sid) => (S.deals[sid] && S.deals[sid].until >= S.day ? S.deals[sid] : null);
export function discount(C, S, sid) {
  const rel = S.features.market ? S.rel[sid] : 0, byRel = clamp((rel - 40) / 60, 0, 1) * C.eco.suppliers.relationshipDiscount;
  return Math.min(C.eco.suppliers.maxDiscount, byRel + (deal(S, sid)?.disc ?? 0));
}
export function unitCost(C, S, sid, pid) {
  const p = C.product[pid], s = C.supplier[sid];
  const list = p.wholesaleCost * s.priceMultiplier * (S.drift[p.category] ?? 1) * mul(S, 'cost', forProduct(p)) * (C.diff[S.difficulty].wholesale ?? 1);
  return Math.max(1, Math.round(list * (1 - discount(C, S, sid))));
}
export const reliability = (C, S, sid) => clamp(C.supplier[sid].reliability + add(S, 'reliability', forId(sid)), 0, 1);
export const leadTime = (C, S, sid, express) => Math.max(0, C.supplier[sid].leadTimeDays - (deal(S, sid)?.speed ? 1 : 0) - (express ? 1 : 0));
export const minimumOrder = (C, S, sid) => Math.round(C.supplier[sid].minimumOrder * (deal(S, sid)?.min ?? 1));
export const mayCredit = (C, S, sid) => !!(deal(S, sid)?.credit || (C.supplier[sid].terms.credit && S.rel[sid] >= 45));
export const supplierOpen = (C, S, sid) => (!C.supplier[sid].unlock || S.unlocked.includes(C.supplier[sid].unlock)) && (!S.limit?.suppliers || S.limit.suppliers.includes(sid));
export const productOpen = (C, S, pid) => { const p = C.product[pid]; return !!p && (!p.unlock || S.unlocked.includes(p.unlock)) && (!S.limit?.products || S.limit.products.includes(pid)); };

export function checkOrder(C, S, a) {
  const s = C.supplier[a.supplier];
  if (!s) return 'That supplier does not exist.';
  if (!supplierOpen(C, S, s.id)) return `${s.name} will not trade with you yet.`;
  if (S.phase === 'open' && !s.terms.midday) return `Only a supplier with midday delivery can bring stock while you are open.`;
  if (S.phase !== 'open' && !PLAN.includes(S.phase)) return 'Orders are placed before opening.';
  const entries = Object.entries(a.items ?? {}).filter(x => x[1] !== 0);
  if (!entries.length) return 'Choose at least one product.';
  let total = 0;
  for (const [pid, q] of entries) {
    if (!isInt(q) || q < 0 || q > 480) return 'Quantities must be whole numbers from 0 to 480.';
    if (!s.products.includes(pid) || !productOpen(C, S, pid)) return `${s.name} cannot supply that product now.`;
    if (q % (s.terms.lot ?? 1)) return `${s.name} sells in dozens.`;
    total += q * unitCost(C, S, s.id, pid);
  }
  const min = minimumOrder(C, S, s.id);
  if (total < min) return `The minimum order is ${money(min)}. This order is ${money(total)}.`;
  if (a.express && s.leadTimeDays === 0) return 'This supplier already delivers the same day.';
  if (a.credit && !mayCredit(C, S, s.id)) return `${s.name} has not agreed to payment in 7 days.`;
  const due = (a.credit ? 0 : total) + (a.express ? C.eco.suppliers.expressCost : 0);
  if (due > S.cash) return `This order needs ${money(due)}. You have ${money(Math.max(0, S.cash))}.`;
  return null;
}
export const PLAN = ['morning', 'buy', 'arrange', 'price', 'market'];

export function placeOrder(C, S, a, fx) {
  const s = C.supplier[a.supplier], shop = S.shops[S.active];
  const lines = Object.entries(a.items).filter(x => x[1] > 0).map(([p, q]) => ({ p, q, cost: q * unitCost(C, S, s.id, p) }));
  const total = sum(lines, l => l.cost), lead = leadTime(C, S, s.id, a.express);
  if (a.express) postShop(S, shop, 'delivery', C.eco.suppliers.expressCost, `Express delivery from ${s.name}`);
  const order = { id: S.nextId++, supplier: s.id, lines, total, day: S.day, due: S.day + lead, credit: !!a.credit, shop: S.active, late: false };
  if (!a.credit) post(S, 'prepay', total, `Order from ${s.name}`);
  for (const l of lines) if (!S.adopted.includes(l.p)) { S.adopted.push(l.p); fx.push({ type: 'note', tone: 'info', text: `Customers will now ask for ${C.product[l.p].name.toLowerCase()}.` }); }
  S.orders.push(order);
  if (S.lastOrder && S.lastOrder.day !== S.day) S.prevOrder = S.lastOrder;
  const was = S.lastOrder?.day === S.day ? S.lastOrder : { day: S.day, by: {} };
  const by = was.by[s.id] ??= {}; for (const l of lines) by[l.p] = (by[l.p] ?? 0) + l.q; S.lastOrder = was;
  S.rel[s.id] = clamp(S.rel[s.id] + Math.min(3, 0.4 + total / 12000), 0, 100);
  for (const pr of S.promises) if (pr.supplier === s.id && !pr.kept && (pr.kind !== 'commitment' || S.day > pr.day)) { pr.spent += total; if (pr.spent >= pr.amount) { pr.kept = true; S.rel[s.id] = clamp(S.rel[s.id] + 5, 0, 100); fx.push({ type: 'note', tone: 'good', text: `Promise to ${s.contact} kept.` }); } }
  fx.push({ type: 'order', supplier: s.id, total, due: order.due });
  if (lead === 0) deliver(C, S, order, fx, true);
}

function receive(C, S, order, fraction) {
  const shop = S.shops[order.shop] ?? S.shops[0], s = C.supplier[order.supplier];
  let value = 0;
  for (const l of order.lines) {
    const q = fraction === 1 ? l.q : Math.floor(l.q * fraction), cost = q === l.q ? l.cost : Math.round(l.cost * q / l.q);
    if (q) { addStock(C, S, shop, l.p, q, cost, s.terms.freshDays ?? 0); postShop(S, shop, order.credit ? 'creditbuy' : 'arrive', cost, `Delivery from ${s.name}`, { p: l.p, q }); }
    value += cost;
  }
  if (!order.credit) post(S, 'shortfall', order.total - value, `Short delivery refunded by ${s.name}`);
  else if (value) S.payables.push({ supplier: s.id, amount: value, due: S.day + C.eco.suppliers.creditDays });
  S.orders.splice(S.orders.indexOf(order), 1);
  autoAssign(C, S, shop, order.lines.map(l => l.p));
  if (shop.open) for (const l of order.lines) refreshShelf(C, shop, l.p);
}
function refreshShelf(C, shop, pid) {
  let slots = 0; for (const sh of shop.shelves) for (const p of sh.slots) if (p === pid) slots++;
  let n = 0; for (const b of shop.stock[pid]?.b ?? []) n += b[0];
  shop.open.shelf[pid] = Math.min(n, slots * Math.floor(C.eco.shopping.slotUnits / C.product[pid].size));
}
export function deliver(C, S, order, fx, sameDay) {
  const s = C.supplier[order.supplier], ok = order.late || rnd(S) < reliability(C, S, s.id);
  if (ok) { receive(C, S, order, 1); fx.push({ type: 'delivery', supplier: s.id, text: `${s.name} delivered in full.`, tone: 'good' }); return; }
  if (rnd(S) < 0.5) { order.late = true; order.due = S.day + 1; fx.push({ type: 'delivery', supplier: s.id, tone: 'bad', text: `${s.name} is running late. Your order arrives tomorrow.` }); return; }
  const E = C.eco.suppliers; receive(C, S, order, E.shortLow + rnd(S) * (E.shortHigh - E.shortLow));
  fx.push({ type: 'delivery', supplier: s.id, tone: 'bad', text: `${s.name} delivered short. The missing goods were ${order.credit ? 'not charged' : 'refunded'}.` });
}
export function morningDeliveries(C, S, fx) { for (const o of S.orders.filter(o => o.due <= S.day)) deliver(C, S, o, fx); }

export function settlePayables(C, S, fx) {
  for (const p of S.payables.slice()) {
    if (p.due > S.day) continue;
    const s = C.supplier[p.supplier];
    if (S.cash < p.amount) { S.rel[p.supplier] = clamp(S.rel[p.supplier] - C.eco.suppliers.latePenalty, 0, 100); p.due = S.day + 1; fx.push({ type: 'note', tone: 'bad', text: `You could not pay ${s.name} ${money(p.amount)} today. ${s.contact} is not pleased.` }); continue; }
    post(S, 'payable', p.amount, `Bill from ${s.name}`); S.payables.splice(S.payables.indexOf(p), 1); S.rel[p.supplier] = clamp(S.rel[p.supplier] + 2, 0, 100);
  }
}
export function reviewPromises(C, S, fx) {
  S.promises = S.promises.filter(p => {
    if (p.kept) return false;
    if (S.day < p.due) return true;
    S.rel[p.supplier] = clamp(S.rel[p.supplier] - 9, 0, 100); S.totals.brokenPromises++;
    fx.push({ type: 'note', tone: 'bad', text: `You broke a promise to ${C.supplier[p.supplier].contact}.` });
    return false;
  });
}

// ---- negotiation
export const ASKS = { price: 'A lower price', minimum: 'A smaller minimum order', speed: 'Faster delivery', credit: 'Payment in 7 days' };
export const OFFERS = { volume: 'A bigger order today', commitment: 'Another order within four days', prompt: 'Prompt payment, no credit', goodwill: 'Goodwill you have earned' };
export function negotiationChance(C, S, a) {
  const N = C.eco.negotiation, s = C.supplier[a.supplier], round = S.neg?.supplier === a.supplier ? S.neg.round : 0;
  const per = s.personality, taste = per.likes === a.offer ? N.likes : per.dislikes === a.offer ? N.dislikes : 0;
  const push = a.ask === 'price' || a.ask === 'minimum' ? a.push : 1;
  return clamp(N.base + S.rel[s.id] * N.perRelationship + taste - N.perPush * push - N.perRound * round, 0.05, 0.95);
}
export const chanceLabel = p => (p < 0.42 ? 'low' : p < 0.66 ? 'fair' : 'good');
export function checkNegotiate(C, S, a) {
  const s = C.supplier[a.supplier];
  if (!s || !supplierOpen(C, S, s.id)) return 'That supplier is not available.';
  if (!PLAN.includes(S.phase)) return 'Negotiate before opening.';
  if (!ASKS[a.ask] || !OFFERS[a.offer] || ![1, 2, 3].includes(a.push)) return 'Choose what to ask for and what to offer.';
  if (S.neg && S.neg.supplier !== a.supplier) return `Finish talking to ${C.supplier[S.neg.supplier].contact} first.`;
  if (!S.neg && S.negotiated[s.id] === S.day) return `You have already negotiated with ${s.contact} today.`;
  if (a.ask === 'credit' && a.offer === 'prompt') return 'You cannot offer prompt payment and ask to pay later.';
  if (a.ask === 'speed' && s.leadTimeDays === 0) return `${s.name} already delivers the same day.`;
  if (a.ask === 'minimum' && s.minimumOrder === 0) return `${s.name} has no minimum order.`;
  if (S.neg?.asked.includes(a.ask) && a.ask !== 'price') return 'You already asked for that.';
  return null;
}
export function negotiate(C, S, a, fx) {
  const N = C.eco.negotiation, s = C.supplier[a.supplier], p = negotiationChance(C, S, a);
  const neg = S.neg ??= { supplier: s.id, round: 0, asked: [], deal: { disc: 0, min: 1, speed: false, credit: false }, offers: [], log: [] };
  neg.round++; neg.asked.push(a.ask); S.negotiated[s.id] = S.day;
  if (a.offer === 'goodwill') S.rel[s.id] = clamp(S.rel[s.id] - 5, 0, 100);
  const won = rnd(S) < p;
  if (won) {
    if (a.ask === 'price') neg.deal.disc = Math.min(C.eco.suppliers.maxDiscount, neg.deal.disc + N.gains[a.push - 1]);
    if (a.ask === 'minimum') neg.deal.min = N.minimums[a.push - 1];
    if (a.ask === 'speed') neg.deal.speed = true;
    if (a.ask === 'credit') neg.deal.credit = true;
    if (!neg.offers.includes(a.offer)) neg.offers.push(a.offer);
    neg.log.push(`“${['Go on, then.', 'You drive a fair bargain.', 'Only because it’s you.'][neg.round - 1]}”`);
  } else {
    S.rel[s.id] = clamp(S.rel[s.id] - 1.5 * a.push, 0, 100);
    if (rnd(S) < N.withdraw * a.push) { neg.log.push('“No. And forget the rest of it, too.”'); S.neg = null; S.lastNeg = { supplier: s.id, withdrawn: true, log: neg.log }; fx.push({ type: 'negotiation', won: false, withdrawn: true, supplier: s.id }); return; }
    neg.log.push('“I can’t do that one.”');
  }
  fx.push({ type: 'negotiation', won, supplier: s.id });
  if (neg.round >= 3) endNegotiation(C, S, fx);
}
export function endNegotiation(C, S, fx) {
  const neg = S.neg, s = C.supplier[neg.supplier]; S.neg = null; S.lastNeg = { supplier: s.id, withdrawn: false, log: neg.log };
  if (!neg.offers.length) return;
  S.totals.dealsWon++;
  const commit = neg.offers.includes('commitment');
  S.deals[s.id] = { ...neg.deal, until: S.day + (commit ? C.eco.negotiation.commitDays : 0) };
  if (neg.offers.includes('volume')) S.promises.push({ supplier: s.id, kind: 'volume', amount: Math.max(C.eco.negotiation.volumeOrder, minimumOrder(C, S, s.id)), spent: 0, due: S.day, day: S.day, kept: false });
  if (commit) S.promises.push({ supplier: s.id, kind: 'commitment', amount: 1, spent: 0, due: S.day + C.eco.negotiation.commitDays, day: S.day, kept: false });
  if (neg.offers.includes('prompt')) S.deals[s.id].credit = false;
  fx.push({ type: 'note', tone: 'good', text: `Agreement with ${s.contact}: ${describeDeal(S.deals[s.id])}.` });
}
export function describeDeal(d) {
  const a = []; if (d.disc) a.push(`${Math.round(d.disc * 100)}% off`); if (d.min < 1) a.push(`minimum order cut to ${Math.round(d.min * 100)}%`); if (d.speed) a.push('a day faster'); if (d.credit) a.push('7 days to pay');
  return a.join(', ') || 'goodwill only';
}
