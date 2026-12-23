import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './server.js';
let playwright; try { playwright = await import('playwright'); } catch { playwright = createRequire('/opt/npm-tools/')('playwright'); }
export const OUT = new URL('./output/', import.meta.url); mkdirSync(OUT, { recursive: true });
export async function open(options = {}) {
  const server = await serve(), browser = await playwright[process.env.BROWSER ?? 'chromium'].launch(), context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options }), page = await context.newPage(), problems = [];
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); }); page.on('pageerror', e => problems.push(e.message));
  page.on('request', r => { if (!r.url().startsWith(server.url) && !/^(data|blob):/.test(r.url())) problems.push(`external request: ${r.url()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  if (options.init) await page.addInitScript(options.init);
  await page.goto(server.url); await page.waitForSelector('.title');
  const press = k => page.click(`#app [data-k="${k}"]`), state = () => page.evaluate(() => JSON.stringify(window.lastShop.S));
  const start = async (seed, difficulty = 'normal') => { await press('newForm'); await page.fill('[name=seed]', seed); await page.check(`[name=difficulty][value=${difficulty}]`, { force: true }); await page.click('dialog footer .primary'); await page.waitForSelector('.game'); };
  return { page, press, state, start, problems, shot: n => page.screenshot({ path: new URL(`${n}.png`, OUT).pathname }), done: async () => { await browser.close(); server.close(); assert.deepEqual(problems, []); } };
}
// Plays one planning phase the way a person would: answer, restock, fill, open, skip.
export async function planDay(g, { speed } = {}) {
  const { page, press } = g;
  for (let i = 0; i < 5; i++) { const b = page.locator('#panel .notice .answer:not([aria-disabled])').last(); if (!(await b.count())) break; await b.click(); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }
  await press('next'); await page.click('[data-do=restock]'); const place = page.locator('[data-k=place]:not([aria-disabled])'); if (await place.count()) await place.click();
  await press('next'); await page.click('[data-act*=fillSlots]'); await press('next'); await press('next'); await press('next');
  if (speed) await press(speed);
}
export const noOverflow = async page => { const [w, v] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(w <= v, `page is ${w}px wide in a ${v}px window`); };
