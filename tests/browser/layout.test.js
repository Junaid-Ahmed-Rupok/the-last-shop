import test from 'node:test';
import assert from 'node:assert/strict';
import { open, planDay, noOverflow } from './util.js';

// Controls smaller than 44 x 44 px, ignoring hidden ones, text links inside sentences and the picture's duplicate targets.
const small = page => page.evaluate(() => [...document.querySelectorAll('button, select, summary, input:not(.sr-only), .check, .pills label')].filter(e => { if (e.closest('.check, .pills') && e.tagName === 'INPUT') return false; const r = e.getBoundingClientRect(); return r.width && (r.width < 43.5 || r.height < 43.5); }).map(e => `${e.tagName} ${e.dataset.k ?? e.textContent.trim().slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
const unnamed = page => page.evaluate(() => [...document.querySelectorAll('button, select, input, [role=button]')].filter(e => !(e.getAttribute('aria-label') || e.textContent.trim() || e.closest('label') || e.labels?.length)).map(e => e.outerHTML.slice(0, 90)));

for (const [w, h] of [[360, 740], [768, 1024], [1280, 800], [1920, 1080]]) test(`layout at ${w}px`, { timeout: 90000 }, async () => {
  const g = await open({ viewport: { width: w, height: h }, hasTouch: w < 1000 }), { page, press } = g;
  const look = async n => { await noOverflow(page); assert.ok(await page.evaluate(() => { const p = document.querySelector('#panel'); return p.scrollWidth <= p.clientWidth; }), `${n}: panel scrolls sideways`); assert.deepEqual(await small(page), [], `${n}: small targets`); assert.deepEqual(await unnamed(page), [], `${n}: unnamed controls`); assert.ok(await page.evaluate(() => { const r = document.querySelector('#scene').getBoundingClientRect(); return r.height > 120 && r.top >= 0 && r.bottom <= innerHeight; }), `${n}: shop not visible`); await g.shot(`${w}-${n}`); };
  await noOverflow(page); await g.shot(`${w}-title`); await g.start('layout'); await look('morning'); for (const p of ['buy', 'arrange', 'price', 'market']) { await press(`step-${p}`); await look(p); } await press('step-morning'); await planDay(g, { speed: 'sp4' }); await page.waitForTimeout(2500); await look('open'); await press('skip'); await page.waitForSelector('.headline'); await look('close');
  for (const t of ['upgrades', 'people', 'rivals', 'books', 'journal']) { await press(`tab-${t}`); await look(t); }
  if (w < 1000) { await press('sheet'); assert.equal(await page.isVisible('#panel'), false); await g.shot(`${w}-sheet-down`); await press('sheet'); }
  await press('menu'); await page.click('dialog [data-do=settings]'); await noOverflow(page); await page.selectOption('dialog select >> nth=1', 'larger'); await page.keyboard.press('Escape'); await noOverflow(page); await g.shot(`${w}-large-text`); await g.done();
});
test('reduced motion is respected and first load is under 1.5 MB', async () => {
  const g = await open({ reducedMotion: 'reduce' }); assert.equal(await g.page.evaluate(() => document.documentElement.dataset.motion), 'reduced');
  const bytes = await g.page.evaluate(async () => { let t = 0; for (const e of performance.getEntriesByType('resource')) t += (await (await fetch(e.name)).arrayBuffer()).byteLength; return t; }); assert.ok(bytes < 1.5e6, String(bytes)); await g.done();
});
test('actions respond in under 100 ms and frames keep up', async t => {
  const g = await open(), { page } = g; await g.start('fast'); const slow = await page.evaluate(() => { const G = window.lastShop, out = {}; const time = (n, f) => { const t = performance.now(); f(); document.body.offsetHeight; out[n] = performance.now() - t; }; for (const p of ['buy', 'arrange', 'price', 'market']) time(p, () => G.act({ type: 'phase', to: p })); time('upgrades', () => G.command('tab', 'upgrades')); time('books', () => G.command('tab', 'books')); G.command('tab', 'today'); time('open', () => G.act({ type: 'open' })); return out; });
  t.diagnostic(`RESULT response ms: ${JSON.stringify(Object.fromEntries(Object.entries(slow).map(([k, v]) => [k, Math.round(v)])))}`); for (const k in slow) assert.ok(slow[k] < 100, `${k} took ${slow[k]} ms`);
  const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 3000 ? requestAnimationFrame(f) : r(n / 3); }; requestAnimationFrame(f); })); t.diagnostic(`RESULT frames per second in headless Chromium without a GPU: ${fps.toFixed(0)}`); assert.ok(fps >= 30); await g.done();
});
