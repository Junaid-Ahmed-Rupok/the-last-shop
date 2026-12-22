// Save format: pure functions for packing, validating and migrating. Storage itself lives in storage.js.
import { SCHEMA_VERSION } from '../engine/index.js';
import { audit } from '../engine/ledger.js';

export const pack = (state, extra = {}) => JSON.stringify({ game: 'the-last-shop', schemaVersion: SCHEMA_VERSION, savedAt: extra.savedAt ?? null, state });

// Each function upgrades a state by one version.
export const MIGRATIONS = {
  1: S => { // version 1 had one shop at the top level and no loyalty
    const { stock, shelves, prices, ...rest } = S;
    return { ...rest, loyalty: 10, active: 0, shops: S.shops ?? [{ loc: 'tanners', rent: null, maxShelves: 8, shelves, stock, prices, promos: {}, keepPromos: false, owned: [], cleaning: false, clean: 70, stance: 'steady', campaign: null, carry: null, staff: [], online: false, delivery: false, delegated: false, grace: 10, open: null, lastSold: {}, recentSales: [] }], schemaVersion: 2 };
  },
  2: S => ({ ...S, news: S.news ?? [], unattended: S.unattended ?? [], journal: S.journal ?? [], seedText: S.seedText ?? String(S.seed), defer: false, deferrals: S.deferrals ?? 0, schemaVersion: 3 }), // version 2 had no news, journal, readable seed or late instalments
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v), num = v => typeof v === 'number' && Number.isFinite(v);
const RULES = [
  ['day', v => Number.isInteger(v) && v >= 1], ['phase', v => ['morning', 'buy', 'arrange', 'price', 'market', 'open', 'close', 'ended'].includes(v)], ['mode', v => ['campaign', 'endless', 'challenge'].includes(v)],
  ['cash', Number.isInteger], ['loan', v => Number.isInteger(v) && v >= 0], ['rep', v => num(v) && v >= 0 && v <= 100], ['rng', Number.isInteger], ['seed', Number.isInteger], ['loyalty', num],
  ['shops', v => Array.isArray(v) && v.length > 0 && v.length <= 5], ['ledger', Array.isArray], ['history', Array.isArray], ['effects', Array.isArray], ['queue', Array.isArray], ['orders', Array.isArray], ['payables', Array.isArray], ['assets', Array.isArray], ['promises', Array.isArray],
  ['warnings', Array.isArray], ['news', Array.isArray], ['journal', Array.isArray], ['told', Array.isArray], ['unlocked', Array.isArray], ['achieved', Array.isArray], ['adopted', Array.isArray], ['candidates', Array.isArray], ['seen', Array.isArray],
  ['flags', isObj], ['standing', isObj], ['rel', isObj], ['rivals', isObj], ['totals', isObj], ['opening', isObj], ['features', isObj], ['drift', isObj], ['deals', isObj], ['eventLog', isObj], ['negotiated', isObj],
];
// Returns { state } or { error }. Nothing is replaced unless every check passes.
export function unpack(text, engine) {
  let data;
  try { data = JSON.parse(text); } catch { return { error: 'This file is not valid JSON. It may be cut short.' }; }
  if (!isObj(data) || data.game !== 'the-last-shop' || !isObj(data.state)) return { error: 'This is not a save from The Last Shop.' };
  if (!Number.isInteger(data.schemaVersion) || data.schemaVersion < 1) return { error: 'This save does not say which version it is.' };
  if (data.schemaVersion > SCHEMA_VERSION) return { error: 'This save comes from a newer version of the game.' };
  let S = data.state;
  try { for (let v = data.schemaVersion; v < SCHEMA_VERSION; v++) S = MIGRATIONS[v](S); } catch { return { error: 'This old save could not be updated.' }; }
  S.schemaVersion = SCHEMA_VERSION;
  for (const [k, ok] of RULES) if (!ok(S[k])) return { error: `The save is damaged: "${k}" is missing or invalid.` };
  const C = engine.content;
  if (!C.diff[S.difficulty]) return { error: 'The save uses an unknown difficulty.' };
  if (S.mode === 'challenge' && !C.scenario[S.scenario]) return { error: 'The save uses an unknown challenge.' };
  if (!Number.isInteger(S.active) || !S.shops[S.active]) return { error: 'The save points to a shop that does not exist.' };
  for (const shop of S.shops) {
    if (!isObj(shop) || !C.location[shop.loc] || !Array.isArray(shop.shelves) || !isObj(shop.stock) || !isObj(shop.prices) || !Array.isArray(shop.owned) || !Array.isArray(shop.staff)) return { error: 'The save is damaged: a shop is incomplete.' };
    if (shop.shelves.some(s => !Array.isArray(s.slots) || !Number.isInteger(s.pos) || s.slots.some(p => p !== null && !C.product[p]))) return { error: 'The save is damaged: a shelf holds an unknown product.' };
    for (const p in shop.stock) if (!C.product[p] || !Array.isArray(shop.stock[p].b) || !Number.isInteger(shop.stock[p].v) || shop.stock[p].b.some(b => !Array.isArray(b) || !Number.isInteger(b[0]) || b[0] < 0)) return { error: `The save is damaged: stock of "${p}" is invalid.` };
    if (S.phase === 'open' && !isObj(shop.open)) return { error: 'The save is damaged: the open shop has no visitors.' };
  }
  if (S.queue.some(q => !(q.kind === 'event' ? C.event : C.beat)[q.id])) return { error: 'The save refers to an unknown event.' };
  let problems; try { problems = audit(S); } catch { return { error: 'The save is damaged: its ledger cannot be read.' }; }
  if (problems.length) return { error: 'The save is damaged: its ledger does not balance.' };
  return { state: S };
}
