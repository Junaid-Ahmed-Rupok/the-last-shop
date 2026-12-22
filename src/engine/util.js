// Small pure helpers. Nothing here touches the DOM, storage or the clock.
export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const sum = (list, f = x => x) => { let t = 0; for (const x of list) t += f(x); return t; };
export const isInt = Number.isInteger;

// mulberry32: the whole generator is one 32-bit integer, so it can live in the save.
export function step(seed) {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}
export function rnd(S) { const [value, next] = step(S.rng); S.rng = next; return value; }
export const between = (S, lo, hi) => lo + (hi - lo) * rnd(S);
export const pickIndex = (S, n) => Math.floor(rnd(S) * n);

export function pickWeighted(S, weights) {
  let x = rnd(S) * sum(weights);
  for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return i; }
  return weights.length - 1;
}
export function hash(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) | 0;
}
export function seedFrom(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h | 0;
}

function deep(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) { const a = new Array(v.length); for (let i = 0; i < v.length; i++) a[i] = deep(v[i]); return a; }
  const o = {}; for (const k in v) o[k] = deep(v[k]); return o;
}
// Ledger and history rows are never edited after they are written, so the arrays are copied but the rows are shared.
export function cloneState(S) {
  const o = {};
  for (const k in S) o[k] = k === 'ledger' || k === 'history' ? S[k].slice() : deep(S[k]);
  return o;
}
export const cloneDeep = deep;
export const money = c => (c < 0 ? '-$' : '$') + (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
