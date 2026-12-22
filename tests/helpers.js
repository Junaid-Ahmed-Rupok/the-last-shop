import { readFileSync } from 'node:fs';
import { buildContent, CONTENT_FILES } from '../src/engine/content.js';
import { createEngine } from '../src/engine/index.js';
export const rawContent = () => Object.fromEntries(CONTENT_FILES.map(f => [f, JSON.parse(readFileSync(new URL(`../content/${f}.json`, import.meta.url)))]));
export const content = buildContent(rawContent());
export const engine = createEngine(content);
export function run(S, ...actions) { for (const a of actions) { const r = engine.dispatch(S, a); const no = r.effects.find(e => e.type === 'refused'); if (no) throw new Error(`${a.type}: ${no.reason}`); S = r.state; } return S; }
export const attempt = (S, a) => engine.dispatch(S, a).state;
export const wholeDay = S => run(S, { type: 'open' }, { type: 'close' });
// First path at which two states differ, or null: keeps failure messages short.
export function difference(a, b, path = '') {
  if (Object.is(a, b)) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = difference(a[k], b[k], `${path}.${k}`); if (d) return d; }
  return null;
}
