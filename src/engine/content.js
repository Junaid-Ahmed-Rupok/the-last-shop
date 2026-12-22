// Validates raw JSON and builds lookup tables. An invalid entry throws an error naming file, entry and field.
const num = v => typeof v === 'number' && Number.isFinite(v);
const T = {
  str: v => typeof v === 'string' && v.length > 0,
  num, pos: v => num(v) && v > 0, nonneg: v => num(v) && v >= 0, cents: v => Number.isInteger(v) && v >= 0,
  unit: v => num(v) && v >= 0 && v <= 1, bool: v => typeof v === 'boolean',
  arr: Array.isArray, obj: v => v !== null && typeof v === 'object' && !Array.isArray(v),
  pred: v => Array.isArray(v) || (v !== null && typeof v === 'object'),
};
const opt = f => v => v === null || v === undefined || f(v);

const SCHEMA = {
  products: { id: T.str, name: T.str, category: T.str, wholesaleCost: T.cents, referencePrice: v => Number.isInteger(v) && v > 0, demandWeight: T.pos, size: v => Number.isInteger(v) && v > 0 && v <= 24, shelfLifeDays: opt(v => Number.isInteger(v) && v > 0), demographics: T.obj, supplierIds: T.arr, season: opt(T.str), icon: T.str },
  suppliers: { id: T.str, name: T.str, contact: T.str, products: T.arr, priceMultiplier: T.pos, reliability: T.unit, leadTimeDays: v => Number.isInteger(v) && v >= 0, minimumOrder: T.cents, relationship: T.nonneg, terms: T.obj, personality: T.obj },
  competitors: { id: T.str, name: T.str, owner: T.str, prices: T.obj, reputation: T.nonneg, marketing: T.cents, size: T.pos, profit: T.num, range: T.pos, service: T.nonneg, loyalty: T.nonneg, style: T.str },
  events: { id: T.str, title: T.str, tone: v => ['good', 'bad', 'neutral'].includes(v), conditions: T.pred, weight: T.pos, cooldownDays: T.nonneg, warningDays: T.nonneg, durationDays: T.pos, choices: T.arr, effects: T.arr, text: T.str },
  scenarios: { id: T.str, name: T.str, text: T.str, days: v => Number.isInteger(v) && v > 0, goals: T.obj, goalText: T.arr, setup: T.obj, modifiers: T.arr },
  difficulty: { id: T.str, name: T.str, visitors: T.pos, dailyCosts: T.obj, negativeEvents: T.nonneg },
};
const EFFECTS = new Set(['visitors', 'demand', 'cost', 'reliability', 'stock', 'cash', 'rep', 'clean', 'rel', 'service', 'tolerance', 'rival', 'opcost', 'morale', 'standing', 'flag', 'rent', 'loyalty', 'weather', 'sell']);

export class ContentError extends Error {}
const fail = (file, entry, field, why) => { throw new ContentError(`content/${file}.json: entry "${entry}", field "${field}" ${why}`); };

function checkList(file, list, schema) {
  if (!Array.isArray(list)) fail(file, '(file)', '(root)', 'must be a list');
  const seen = new Set();
  list.forEach((entry, i) => {
    const name = entry?.id ?? `#${i + 1}`;
    if (!T.obj(entry)) fail(file, name, '(entry)', 'must be an object');
    for (const [field, ok] of Object.entries(schema)) if (!ok(entry[field])) fail(file, name, field, `is missing or invalid (got ${JSON.stringify(entry[field])})`);
    if (seen.has(entry.id)) fail(file, name, 'id', 'is used twice');
    seen.add(entry.id);
  });
}
function checkEffects(file, entry, effects, field = 'effects') {
  effects.forEach((x, i) => {
    if (!EFFECTS.has(x?.k)) fail(file, entry, `${field}[${i}].k`, `is not a known effect (got ${JSON.stringify(x?.k)})`);
    if (x.k !== 'sell' && !num(x.v)) fail(file, entry, `${field}[${i}].v`, 'must be a number');
  });
}
const byId = list => Object.fromEntries(list.map(x => [x.id, x]));

export function buildContent(raw) {
  for (const f of ['products', 'suppliers', 'competitors', 'events', 'scenarios', 'difficulty']) checkList(f, raw[f], SCHEMA[f]);
  for (const f of ['customers', 'upgrades', 'staff', 'locations', 'story', 'progression', 'economy']) if (!T.obj(raw[f])) fail(f, '(file)', '(root)', 'must be an object');
  const suppliers = byId(raw.suppliers), products = byId(raw.products);
  const categories = [...new Set(raw.products.map(p => p.category))];
  for (const p of raw.products) for (const s of p.supplierIds) if (!suppliers[s]) fail('products', p.id, 'supplierIds', `names an unknown supplier "${s}"`);
  for (const s of raw.suppliers) for (const p of s.products) if (!products[p]) fail('suppliers', s.id, 'products', `names an unknown product "${p}"`);
  checkList('customers', raw.customers.types, { id: T.str, name: T.str, share: T.pos, budget: T.cents, tolerance: T.pos, sensitivity: T.pos, patience: T.pos, look: T.obj });
  checkList('customers', raw.customers.interactions, { id: T.str, types: T.arr, chance: T.unit, text: T.str, choices: T.arr });
  checkList('upgrades', raw.upgrades.items, { id: T.str, name: T.str, cost: T.cents, kind: T.str, effect: T.str });
  checkList('upgrades', raw.upgrades.campaigns, { id: T.str, name: T.str, cost: T.cents, visitors: T.pos, text: T.str });
  checkList('staff', raw.staff.roles, { id: T.str, name: T.str, wage: T.cents, effect: T.str });
  checkList('locations', raw.locations.neighbourhoods, { id: T.str, name: T.str, footfall: T.pos, rent: T.cents, setupCost: T.cents, mix: T.obj, look: T.obj });
  checkList('progression', raw.progression.unlocks, { id: T.str, name: T.str, when: T.pred, hint: T.str });
  checkList('progression', raw.progression.achievements, { id: T.str, name: T.str, text: T.str, when: T.pred });
  checkList('story', raw.story.beats, { id: T.str, when: T.pred, speaker: T.str, title: T.str, text: T.str, choices: T.arr, effects: T.arr });
  checkList('story', raw.story.endings, { id: T.str, name: T.str, text: T.str, when: T.pred });
  const cast = byId(raw.story.cast);
  for (const b of raw.story.beats) {
    if (!cast[b.speaker]) fail('story', b.id, 'speaker', `names an unknown character "${b.speaker}"`);
    if (b.text.split(/\s+/).length > 80) fail('story', b.id, 'text', 'is longer than 80 words');
    if (b.choices.length > 3) fail('story', b.id, 'choices', 'has more than three choices');
  }
  for (const [file, list] of [['events', raw.events], ['story', raw.story.beats]]) for (const x of list) {
    checkEffects(file, x.id, x.effects);
    x.choices.forEach((c, i) => { checkEffects(file, x.id, c.effects || [], `choices[${i}].effects`); checkEffects(file, x.id, c.lose || [], `choices[${i}].lose`); });
  }
  for (const s of raw.scenarios) checkEffects('scenarios', s.id, s.modifiers, 'modifiers');
  return {
    ...raw, eco: raw.economy, categories, product: products, supplier: suppliers, rival: byId(raw.competitors), event: byId(raw.events), scenario: byId(raw.scenarios), diff: byId(raw.difficulty),
    type: byId(raw.customers.types), interaction: byId(raw.customers.interactions), upgrade: byId(raw.upgrades.items), campaign: byId(raw.upgrades.campaigns), role: byId(raw.staff.roles),
    location: byId(raw.locations.neighbourhoods), weather: byId(raw.locations.weather), beat: byId(raw.story.beats), cast, unlock: byId(raw.progression.unlocks), ending: byId(raw.story.endings), achievement: byId(raw.progression.achievements),
  };
}
export const CONTENT_FILES = ['products', 'suppliers', 'customers', 'events', 'story', 'competitors', 'upgrades', 'staff', 'locations', 'scenarios', 'difficulty', 'progression', 'economy'];
