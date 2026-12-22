import { CONTENT_FILES } from '../engine/content.js';
export async function loadRaw() {
  const pairs = await Promise.all(CONTENT_FILES.map(async f => {
    const res = await fetch(new URL(`../../content/${f}.json`, import.meta.url));
    if (!res.ok) throw new Error(`content/${f}.json could not be loaded (${res.status}).`);
    try { return [f, await res.json()]; } catch (e) { throw new Error(`content/${f}.json is not valid JSON: ${e.message}`); }
  }));
  return Object.fromEntries(pairs);
}
