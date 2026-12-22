import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { open, planDay, noOverflow, OUT } from './util.js';
import { difference } from '../helpers.js';

test('a full 30-day campaign through the interface, then Endless Mode', { timeout: 300000 }, async () => {
  const g = await open(), { page, press } = g; await g.start('browser-run');
  for (let d = 1; d <= 30; d++) {
    assert.match(await page.textContent('#panel-title'), new RegExp(`Day ${d}$`)); await planDay(g); await press('skip'); await page.waitForSelector('.headline');
    if (d % 6 === 4) { await press('tab-upgrades'); const buy = page.locator('#panel [data-act*=upgrade]:not([aria-disabled])').first(); if (await buy.count()) await buy.click(); await press('tab-people'); const hire = page.locator('#panel [data-act*=hire]:not([aria-disabled])').first(); if (d === 16 && await hire.count()) await hire.click(); for (const t of ['rivals', 'books', 'journal', 'today']) await press(`tab-${t}`); }
    await press('next');
  }
  const S = JSON.parse(await g.state()); assert.equal(S.phase, 'ended'); assert.ok(['finest', 'proud', 'standing'].includes(S.ending)); await g.shot('ending');
  await page.click('[data-act*=endless]'); assert.match(await page.textContent('#panel-title'), /Day 31/); await press('tab-branches'); await noOverflow(page); await g.done();
});
test('refreshing in the middle of a day restores exactly the same state', { timeout: 90000 }, async () => {
  const g = await open(), { page, press } = g; await g.start('refresh'); await planDay(g, { speed: 'sp4' }); 
  for (let k = 0; k < 4; k++) { await page.waitForTimeout(1200); if (await page.locator('.ask').count() && k === 3) await page.locator('.ask .answer').first().click(); await press('sp0'); const before = await g.state(); await page.reload(); await page.waitForSelector('.title'); await page.click('[data-k=continue]'); await page.evaluate(() => { window.lastShop.ui.speed = 0; }); const after = await g.state(); const a = JSON.parse(before), b = JSON.parse(after); if (a.shops[0].open?.i === b.shops[0].open?.i) assert.equal(difference(b, a), null); else assert.fail('visitor count moved'); await press('sp4'); }
  await g.done();
});
test('watching to the end of the day gives the same books as skipping', { timeout: 120000 }, async () => {
  const run = async watch => { const g = await open(), { page, press } = g; await page.evaluate(() => window.lastShop.setSetting('waitForChoices', false)); await g.start('watch'); await planDay(g, { speed: 'sp4' }); if (watch) await page.waitForSelector('.headline', { timeout: 60000 }); else { await press('skip'); await page.waitForSelector('.headline'); } const s = await g.state(); await g.done(); return JSON.parse(s); };
  assert.equal(difference(await run(true), await run(false)), null);
});
test('export, import, refusal of a damaged file, slots and reset', { timeout: 60000 }, async () => {
  const g = await open(), { page, press } = g; await g.start('files'); await press('next'); const before = await g.state();
  await press('menu'); await page.click('dialog [data-do=saves]'); await page.click('dialog [data-do=saveSlot] >> nth=1'); const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog [data-do=export]')]); const text = await readFile(await dl.path(), 'utf8'), path = new URL('save.json', OUT).pathname, bad = new URL('bad.json', OUT).pathname;
  await writeFile(path, text); const d = JSON.parse(text); d.state.cash += 100000; await writeFile(bad, JSON.stringify(d));
  await page.setInputFiles('#import-file', bad); await page.waitForFunction(() => /does not balance/.test(document.querySelector('dialog').textContent)); assert.equal(await g.state(), before); await page.keyboard.press('Escape');
  await press('step-price'); assert.notEqual(await g.state(), before); await press('menu'); await page.click('dialog [data-do=saves]'); await page.setInputFiles('#import-file', path); await page.waitForFunction(() => window.lastShop.S.phase === 'buy'); assert.equal(difference(JSON.parse(await g.state()), JSON.parse(before)), null);
  await press('menu'); await page.click('dialog [data-do=settings]'); await page.click('dialog [data-do=resetAsk]'); await page.click('dialog [data-do=reset]'); assert.ok(await page.evaluate(() => !!localStorage.getItem('tls.auto'))); await page.fill('#reset-word', 'RESET'); await page.click('dialog [data-do=reset]'); await page.waitForSelector('.title'); assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('tls.') && k !== 'tls.settings').length), 0); await g.done();
});
test('a corrupt autosave falls back to the backup', async () => {
  const g = await open(), { page, press } = g; await g.start('backup'); await press('next'); await press('step-price'); await page.evaluate(() => localStorage.setItem('tls.auto', '{broken')); await page.reload(); await page.waitForSelector('[data-k=continue]'); assert.match(await page.textContent('.title-card'), /damaged/); await press('continue'); assert.equal(JSON.parse(await g.state()).day, 1); await g.done();
});
test('blocked and full storage: the game says so, keeps running and offers a file', async () => {
  for (const [name, word] of [['SecurityError', 'blocking'], ['QuotaExceededError', 'no storage space']]) {
    const g = await open({ init: `Storage.prototype.setItem = () => { throw new DOMException('no', '${name}'); };` }); await g.start('blocked'); assert.match(await g.page.textContent('#banner'), new RegExp(word)); await planDay(g); await g.press('skip'); await g.page.waitForSelector('.headline'); assert.ok(await g.page.locator('#banner [data-do=export]').count()); await g.done();
  }
});
test('keyboard only: start, place stock, play and close a day', { timeout: 90000 }, async () => {
  const g = await open(), { page } = g; const k = x => page.keyboard.press(x);
  const reach = async sel => { for (let i = 0; i < 160; i++) { if (await page.evaluate(s => document.activeElement?.matches(s), sel)) { const ring = await page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e), n = e.nextElementSibling && getComputedStyle(e.nextElementSibling); return s.outlineStyle !== 'none' || (n && n.outlineStyle !== 'none'); }); assert.ok(ring, `no visible focus on ${sel}`); return; } await k('Tab'); } assert.fail(`${sel} cannot be reached with Tab`); };
  await reach('[data-k=newForm]'); await k('Enter'); await reach('dialog [name=seed]'); await reach('dialog footer .primary'); await k('Enter'); await page.waitForSelector('.game');
  await reach('.answer'); await k('Enter'); await reach('[data-k=next]'); await k('Enter'); await reach('[data-do=restock]'); await k('Space'); await reach('[data-k=place]'); await k('Enter'); await reach('[data-k=next]'); await k('Enter');
  const from = await page.evaluate(() => window.lastShop.S.shops[0].shelves[0].slots.slice()); await reach('.chip'); const pid = await page.evaluate(() => document.activeElement.dataset.k.slice(5)); await k('Enter'); await page.evaluate(() => document.querySelector('#panel-title').focus()); await reach('.slot'); await k('Enter'); const to = await page.evaluate(() => window.lastShop.S.shops[0].shelves[0].slots); assert.equal(to[0], pid); assert.ok(from);
  await reach('[data-k=next]'); await k('Enter'); await reach('[data-k^="pr-"]'); await k('Control+A'); await page.keyboard.type('3.10'); await k('Tab'); await reach('[data-k=next]'); await k('Enter'); await reach('[data-k=next]'); await k('Enter'); assert.equal(await page.evaluate(() => window.lastShop.S.phase), 'open'); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('#panel-title')?.focus()); await reach('[data-k=skip]'); await k('Enter'); await page.waitForSelector('.headline'); await reach('[data-k=next]'); await k('Enter'); assert.equal(await page.evaluate(() => window.lastShop.S.day), 2); await g.done();
});
test('drag and drop with a mouse moves stock, and pressing the picture opens the shelves', async () => {
  const g = await open(), { page, press } = g; await g.start('drag'); await press('step-arrange'); const chip = page.locator('.chip').first(), slot = page.locator('.slot.free').first(), id = (await chip.getAttribute('data-k')).slice(5); await slot.scrollIntoViewIfNeeded(); const key = await slot.getAttribute('data-k');
  await chip.scrollIntoViewIfNeeded(); const a = await chip.boundingBox(); await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down(); const target = page.locator('.shop-svg [data-slot="0.0"]'), b = await target.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 }); await page.mouse.up(); assert.equal(await page.evaluate(() => window.lastShop.S.shops[0].shelves[0].slots[0]), id); assert.ok(key);
  await press('step-price'); const c = await page.locator('.shop-svg [data-slot="1.1"]').boundingBox(); await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2); assert.equal(await page.evaluate(() => window.lastShop.S.phase), 'arrange'); await g.done();
});
test('every challenge opens and can be played for a day', { timeout: 90000 }, async () => {
  const g = await open(), { page, press } = g; const n = await page.evaluate(() => window.lastShop.C.scenarios.length);
  for (let i = 0; i < n; i++) { await press('challenges'); await page.click(`dialog [data-do=challenge] >> nth=${i}`); await page.waitForSelector('.game'); await planDay(g); await press('skip'); await page.waitForSelector('.headline'); await press('menu'); await page.click('dialog [data-do=title]'); await page.waitForSelector('.title'); } await g.done();
});
