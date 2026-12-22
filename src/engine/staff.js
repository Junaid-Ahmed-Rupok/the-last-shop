// Employees: hiring pool, daily effects, morale.
import { rnd, pickIndex, clamp } from './util.js';

const trait = (C, e, key) => (C.staff.strengths.find(x => x.id === e.strength)?.[key] ?? 0) + (C.staff.weaknesses.find(x => x.id === e.weakness)?.[key] ?? 0);
export const productivity = (C, e) => clamp((e.base + e.days * 0.006) * (0.7 + 0.3 * e.morale / 70), 0.4, 1.6);

export function makeCandidates(C, S) {
  const used = new Set(S.shops.flatMap(s => s.staff.map(e => e.name))), names = C.staff.names.filter(n => !used.has(n));
  S.candidates = C.staff.roles.map((r, k) => {
    const s = C.staff.strengths[pickIndex(S, C.staff.strengths.length)], w = C.staff.weaknesses[pickIndex(S, C.staff.weaknesses.length)];
    const experience = pickIndex(S, 10), base = 0.85 + rnd(S) * 0.2 + experience * 0.015 + (s.productivity ?? 0) + (w.productivity ?? 0);
    const wage = Math.round(r.wage * (0.92 + experience * 0.018) * (1 + (s.wage ?? 0) + (w.wage ?? 0)) / 50) * 50;
    return { id: `d${S.day}r${k}`, name: names.length ? names.splice(pickIndex(S, names.length), 1)[0] : `Agency worker ${k + 1}`, role: r.id, strength: s.id, weakness: w.id, base: Math.round(base * 100) / 100, experience, wage };
  });
}
export function staffEffects(C, S, shop) {
  const o = { time: 1, service: 0, restock: false, spoilage: 0, campaign: 0, clean: 0, lead: 0, supervised: false };
  if (!S.features.staff) return o;
  const boss = shop.staff.filter(e => e.role === 'supervisor');
  if (boss.length) { o.lead = C.role.supervisor.lead * productivity(C, boss[0]); o.supervised = true; }
  let speed = 0;
  for (const e of shop.staff) {
    const p = productivity(C, e) * (e.role === 'supervisor' ? 1 : 1 + o.lead), r = C.role[e.role];
    if (r.serviceTime) speed += r.serviceTime * p * (speed ? 0.6 : 1);
    if (r.restock) { o.restock = true; o.spoilage = Math.min(0.6, o.spoilage + r.spoilage * p); }
    if (r.campaign) o.campaign += r.campaign * p;
    o.service += trait(C, e, 'service'); o.clean += trait(C, e, 'clean');
  }
  o.time = 1 / (1 + speed / (1 - C.role.cashier.serviceTime));
  return o;
}
// Called at closing after wages. Returns people who have resigned.
export function tendMorale(C, S, shop, served, paidInFull, fx) {
  const load = served / (55 * (1 + shop.staff.length));
  for (const e of shop.staff) {
    e.days++;
    e.morale = clamp(e.morale + (load > 1.15 ? -4 * (load - 0.9) : 1.2) + (paidInFull ? 0.3 : -22) + trait(C, e, 'morale') + (e.days > 20 && e.wage < expectedWage(C, e) * 0.94 ? -2 : 0), 0, 100);
    if (e.morale < 25) { e.warned++; if (e.warned === 1) fx.push({ type: 'note', tone: 'bad', text: `${e.name} is thinking of leaving. Lighter days, a raise or paying on time would help.` }); } else e.warned = 0;
  }
  const gone = shop.staff.filter(e => e.warned >= 4);
  shop.staff = shop.staff.filter(e => e.warned < 4);
  for (const e of gone) fx.push({ type: 'note', tone: 'bad', text: `${e.name} has resigned.` });
  return gone;
}
export const expectedWage = (C, e) => Math.round(C.role[e.role].wage * (0.92 + (e.experience + e.days / 12) * 0.018 + 0) / 50) * 50;
