// Effects, events and story beats. All of them are data; this file only knows how to apply the effect kinds.
import { clamp, rnd, pickWeighted, isInt } from './util.js';
import { post } from './ledger.js';
import { units, writeOff, postShop } from './shop.js';
import { test } from './predicates.js';

export function applyEffects(C, S, list, title, days, fx, capCash = true) {
  const shop = S.shops[S.active];
  for (const e of list) {
    if (['visitors', 'demand', 'cost', 'reliability', 'service', 'tolerance', 'rival', 'opcost'].includes(e.k)) { S.effects.push({ k: e.k, target: e.target ?? null, v: e.v, left: e.days ?? days ?? 1, title }); continue; }
    switch (e.k) {
      case 'cash':
        if (e.v > 0) post(S, 'eventgain', e.v, e.label ?? title);
        else { const cap = capCash ? Math.max(0, Math.floor(S.cash * C.eco.events.maxCashShare)) : Infinity; const a = Math.min(-e.v, cap); post(S, /repair|patch|plumber/i.test(e.label ?? '') ? 'repairs' : 'event', a, e.label ?? title); }
        break;
      case 'rep': S.rep = clamp(S.rep + e.v, 0, 100); break;
      case 'clean': shop.clean = clamp(shop.clean + e.v, 0, 100); break;
      case 'rel': S.rel[e.target] = clamp((S.rel[e.target] ?? 0) + e.v, 0, 100); break;
      case 'morale': for (const p of shop.staff) p.morale = clamp(p.morale + e.v, 0, 100); break;
      case 'standing': S.standing[e.target] = (S.standing[e.target] ?? 0) + e.v; break;
      case 'flag': S.flags[e.target] = e.v; if (/^kind_/.test(e.target) && e.v) S.totals.kindness++; break;
      case 'weather': if (e.v === 2) S.forecast = e.target; else S.weather = e.target; break; // 1 = today, 2 = tomorrow
      case 'rent': S.rentExtra += e.v; break;
      case 'loyalty': S.loyalty = clamp(S.loyalty + e.v, 0, 100); break;
      case 'stock':
        for (const pid of Object.keys(shop.stock)) { const p = C.product[pid]; if (e.target === 'all' || e.target === pid || e.target === p.category) { const q = Math.ceil(units(shop, pid) * e.v); if (q) { const r = writeOff(C, S, shop, pid, q, title); fx.push({ type: 'spoil', p: pid, q: r.q }); } } }
        break;
      case 'sell': {
        const price = e.v ?? 200000;
        post(S, 'eventgain', price + S.loan, 'Sale of the business'); post(S, 'principal', S.loan, 'Loan cleared by the buyer');
        S.flags.sold = 1; S.phase = 'ended'; S.ending = 'sold'; S.queue = []; break;
      }
    }
  }
}

export function chooseFrom(C, S, item, index, fx) {
  const def = item.kind === 'event' ? C.event[item.id] : C.beat[item.id], c = def.choices[index];
  let ok = true;
  if (c.need) ok = test(C, S, [c.need]);
  if (ok && c.chance !== undefined) ok = rnd(S) < c.chance;
  applyEffects(C, S, c.effects ?? [], def.title, def.durationDays, fx);
  if (S.phase !== 'ended' && !ok) applyEffects(C, S, c.lose ?? [], def.title, def.durationDays, fx);
  S.journal.push({ d: S.day, kind: item.kind, id: item.id, choice: index, ok });
  S.queue = S.queue.filter(q => q !== item);
  fx.push({ type: 'chose', kind: item.kind, id: item.id, ok, text: ok ? null : c.loseText ?? null });
}
export function defaultChoice(def) { const i = def.choices.findIndex(c => c.default); return i >= 0 ? i : def.choices.length - 1; }
export function settleQueue(C, S, fx) { while (S.queue.length && S.phase !== 'ended') { const q = S.queue[0], def = q.kind === 'event' ? C.event[q.id] : C.beat[q.id]; chooseFrom(C, S, q, defaultChoice(def), fx); } }

function begin(C, S, ev, fx) {
  S.eventLog[ev.id] = S.day; if (ev.major && ev.tone === 'bad') S.lastMajor = S.day;
  applyEffects(C, S, ev.effects, ev.title, ev.durationDays, fx);
  if (ev.choices.length) S.queue.push({ kind: 'event', id: ev.id }); else S.journal.push({ d: S.day, kind: 'event', id: ev.id, choice: null, ok: true });
  fx.push({ type: 'event', id: ev.id });
}
const eligible = (C, S, ev) => (S.eventLog[ev.id] === undefined || S.day - S.eventLog[ev.id] >= ev.cooldownDays) && !S.warnings.some(w => w.id === ev.id) && test(C, S, ev.conditions);

export function rollEvents(C, S, fx) {
  for (const w of S.warnings.filter(w => w.day <= S.day)) { S.warnings.splice(S.warnings.indexOf(w), 1); begin(C, S, C.event[w.id], fx); }
  const E = C.eco.events, diff = C.diff[S.difficulty], started = S.queue.some(q => q.kind === 'event');
  if (started || S.day < 2 || rnd(S) >= E.dailyChance * (0.7 + 0.3 * diff.negativeEvents)) return;
  const majorDays = S.warnings.filter(w => C.event[w.id].major && C.event[w.id].tone === 'bad').map(w => w.day);
  const list = C.events.filter(ev => {
    if (!eligible(C, S, ev)) return false;
    const warn = warning(ev, diff), when = S.day + warn;
    if (ev.tone === 'bad' && when < E.firstNegativeDay) return false;
    if (S.mode === 'campaign' && when > C.eco.campaignDays) return false;
    if (ev.major && ev.tone === 'bad') {
      if (when - (S.lastMajor ?? -99) < E.majorGapDays || majorDays.some(d => Math.abs(d - when) < E.majorGapDays)) return false;
      if (S.mode === 'campaign' && Math.abs(when - 17) < E.majorGapDays) return false; // the story's own storm falls on Day 17
    }
    return true;
  });
  if (!list.length) return;
  const ev = list[pickWeighted(S, list.map(e => e.weight * (e.tone === 'bad' ? diff.negativeEvents : 1)))], warn = warning(ev, diff);
  if (warn > 0) { S.warnings.push({ id: ev.id, day: S.day + warn }); fx.push({ type: 'warning', id: ev.id }); } else begin(C, S, ev, fx);
}
const warning = (ev, diff) => (ev.warningDays ? Math.max(1, ev.warningDays + (diff.warning ?? 0)) : 0);

export function rollStory(C, S, fx) {
  if (!S.features.story) return;
  let n = 0;
  for (const b of C.story.beats) {
    if (n >= 2) break;
    if (S.told.includes(b.id) || !test(C, S, b.when)) continue;
    S.told.push(b.id); n++;
    applyEffects(C, S, b.effects, b.title, 1, fx);
    if (b.choices.length) S.queue.push({ kind: 'story', id: b.id }); else S.journal.push({ d: S.day, kind: 'story', id: b.id, choice: null, ok: true });
    fx.push({ type: 'story', id: b.id });
  }
}
export const validChoice = (def, i) => isInt(i) && i >= 0 && i < def.choices.length;
