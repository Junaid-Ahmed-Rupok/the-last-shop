// Three rivals who watch what any passer-by could see, and the Bellweather Independent Index.
import { clamp, rnd, sum } from './util.js';
import { report } from './ledger.js';
import { mul, forId } from './modifiers.js';
import { slotCounts, priceOf, referencePrice, units } from './shop.js';

export function makeRivals(C) {
  return Object.fromEntries(C.competitors.map(r => [r.id, { pm: 1, rep: r.reputation, service: r.service, range: r.range, budget: r.marketing * 6, lossDays: 0, promo: 0, last: null, sale: 0 }]));
}
const RANGE_FULL = 24;
function priceIndex(C, S, r) { const cats = ['Food', 'Household', 'Stationery']; return sum(cats, c => C.rival[r].prices[c]) / cats.length * S.rivals[r].pm * mul(S, 'rival', forId(r)); }
export function rivalPrice(C, S, r, category) { return (C.rival[r].prices[category] ?? 1) * S.rivals[r].pm * mul(S, 'rival', forId(r)); }
function score(C, W, price, range, quality, loyalty) { return W.price * clamp(50 + (1 - price) * 160, 0, 100) + W.range * clamp(range / RANGE_FULL * 100, 0, 100) + W.quality * quality + W.loyalty * loyalty; }
export function rivalScore(C, S, r) { const v = S.rivals[r]; return score(C, C.eco.competition.weights, priceIndex(C, S, r), v.range, v.rep * 0.6 + v.service * 0.4, C.rival[r].loyalty); }

export function publicView(C, S) { // what a rival can see from the pavement
  const shop = S.shops[0], on = Object.keys(slotCounts(shop)).filter(p => units(shop, p) > 0);
  const ratio = on.length ? sum(on, p => priceOf(C, S, shop, p) / referencePrice(C, S, p)) / on.length : 1;
  return { ratio, range: on.length, rep: S.rep };
}
export function playerScore(C, S) { const v = publicView(C, S); return score(C, C.eco.competition.weights, v.ratio, v.range, S.rep, S.loyalty); }

export function competitionFactor(C, S) {
  if (!S.features.rivals || S.day === 1) return 1;
  const K = C.eco.competition, avg = sum(C.competitors, r => rivalScore(C, S, r.id)) / C.competitors.length;
  return clamp(Math.pow(playerScore(C, S) / avg / S.scoreBase, K.power), K.low, K.high);
}
export const baseScore = (C, S) => playerScore(C, S) / (sum(C.competitors, r => rivalScore(C, S, r.id)) / C.competitors.length);

export function reviewRivals(C, S, fx) {
  const view = publicView(C, S); S.seen.push(view); if (S.seen.length > 3) S.seen.shift();
  for (const r of C.competitors) {
    const v = S.rivals[r.id]; v.budget = Math.min(r.marketing * 10, v.budget + r.marketing);
    if (v.promo) v.promo--;
    if (v.sale && --v.sale === 0) { v.pm = v.before ?? 1; }
    const belowCost = priceIndex(C, S, r.id) < r.costIndex; v.lossDays = belowCost ? v.lossDays + 1 : 0;
    if (v.lossDays >= 3) { v.pm = Math.max(v.pm, r.costIndex / (priceIndex(C, S, r.id) / v.pm)); v.lossDays = 0; }
  }
  if (S.day % C.eco.competition.reviewDays) return;
  const ratio = sum(S.seen, x => x.ratio) / S.seen.length, rep = sum(S.seen, x => x.rep) / S.seen.length;
  const edge = C.diff[S.difficulty].rivalEdge ?? 1, growth = S.mode === 'endless' ? 1 + Math.floor((S.day - 1) / 30) * 0.3 : 1;
  for (const r of C.competitors) {
    const v = S.rivals[r.id];
    if (r.style === 'loyal' && (S.day / C.eco.competition.reviewDays) % 2) { v.last = { day: S.day, text: 'Watching, as usual' }; continue; }
    let text = null;
    const promoCost = r.marketing * 3;
    if (r.style === 'discount' && !S.flags.truce && ratio < priceIndex(C, S, r.id) + 0.08 && !v.sale && v.pm > 0.86) { v.before = v.pm; v.pm = Math.max(0.84, v.pm - 0.06 * edge); v.sale = 4; text = 'Cut prices for a few days'; }
    else if (rep > v.rep - 6 && v.service < 92 && rnd(S) < 0.55) { v.service = clamp(v.service + 3 * edge * growth, 0, 96); v.rep = clamp(v.rep + 1.2 * edge * growth, 0, 95); text = 'Trained the staff and tidied up'; }
    else if (v.budget >= promoCost) { v.budget -= promoCost; v.promo = 3; v.rep = clamp(v.rep + 0.6 * edge, 0, 95); text = 'Paid for a new round of advertising'; }
    else if (v.range < RANGE_FULL) { v.range += 1; text = 'Widened the range'; }
    v.last = { day: S.day, text: text ?? 'Changed nothing' };
    if (text) fx.push({ type: 'rival', id: r.id, text });
  }
}

export function standings(C, S) {
  const K = C.eco.competition, from = Math.max(1, S.day - 6), days = S.day - from + 1;
  const last = S.history.filter(h => h.d >= from), mine = last.length ? sum(last, h => h.visitors) / last.length : 70;
  const avg0 = 52, rows = C.competitors.map(r => {
    const v = S.rivals[r.id], pull = rivalScore(C, S, r.id) / avg0, vis = K.rivalVisitors * r.size * Math.pow(pull, 1.2) * (v.promo ? 1.1 : 1);
    return { id: r.id, name: r.name, visitors: vis, rep: v.rep, profit: r.profit * 7 * Math.pow(pull, 1.5) * (v.sale ? 0.8 : 1) * (S.mode === 'endless' ? 1 + Math.floor((S.day - 1) / 30) * 0.18 : 1) };
  });
  rows.push({ id: 'player', name: 'Your shop', visitors: mine, rep: S.rep, profit: report(S, from, S.day).net * 7 / days });
  const total = sum(rows, r => r.visitors), best = k => Math.max(1, ...rows.map(r => r[k]));
  for (const r of rows) r.share = r.visitors / total * 100;
  const I = C.eco.index, bs = best('share'), br = best('rep'), bp = best('profit');
  for (const r of rows) { r.parts = { share: r.share / bs * 100, rep: r.rep / br * 100, profit: clamp(r.profit / bp * 100, 0, 100) }; r.index = I.share * r.parts.share + I.rep * r.parts.rep + I.profit * r.parts.profit; }
  return rows.sort((a, b) => b.index - a.index || (a.id === 'player' ? -1 : 1));
}
