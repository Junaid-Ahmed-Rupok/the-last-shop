// Controller: holds the state, sends actions to the engine, saves, and redraws.
import { buildContent } from '../engine/content.js';
import { createEngine } from '../engine/index.js';
import { money } from '../engine/util.js';
import { summarise } from '../engine/ledger.js';
import { loadRaw } from '../platform/load.js';
import { Storage } from '../platform/storage.js';
import { pack, unpack } from '../platform/save.js';
import { Audio } from '../platform/audio.js';
import { Scene } from './scene.js';
import { sprite } from './art.js';
import { wireCharts } from './charts.js';
import * as P from './panels.js';
import { Dialogs } from './dialogs.js';

const $ = (q, r = document) => r.querySelector(q);
class Game {
  constructor(engine) {
    this.E = engine; this.C = engine.content; this.S = null; this.raf = 0;
    this.store = new Storage(engine, why => this.storageProblem(why)); this.settings = this.store.settings(); this.audio = new Audio(this.settings);
    this.measured = {}; this.reports = {};
    this.ui = { tab: 'today', supplier: 'marlow', cart: {}, express: false, credit: false, picked: null, moving: null, allPrices: false, neg: { ask: 'price', offer: 'volume', push: 1 }, negOpen: false, speed: this.settings.speed, clock: 0, sheet: true, settings: this.settings, charts: {},
      canReorder: (S, sid) => !!this.yesterday(S)?.by[sid], measure: (S, id) => this.measure(S, id), checkpoints: () => this.store.checkpoints(), dayReport: (S, d, rows) => this.dayReport(S, d, rows) };
    this.dialogs = new Dialogs(this); this.applySettings(); this.listen(); this.title();
  }
  yesterday(S) { const o = S.lastOrder?.day === S.day ? S.prevOrder : S.lastOrder; return o && o.day === S.day - 1 ? o : null; }
  measure(S, id) { const u = this.C.upgrade[id]; if (this.E.check(S, { type: 'upgrade', id }) && !/You need/.test(this.E.check(S, { type: 'upgrade', id }))) return null; const k = `${id}|${S.day}|${S.phase}|${S.active}|${S.shops[S.active].owned.length}|${S.shops[S.active].shelves.length}`; return u ? this.measured[k] ??= this.E.measure(S, id) : null; }
  dayReport(S, d, rows = []) { if (d >= S.day) return summarise(rows); const k = `${S.seedText}|${d}|${rows.length}`; return this.reports[k] ??= summarise(rows); }

  // ---- settings
  get motion() { const a = this.settings.animation; return a === 'system' ? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full') : a; }
  applySettings() { const s = this.settings, r = document.documentElement; r.dataset.motion = this.motion; r.dataset.text = s.text; r.dataset.contrast = s.contrast ? 'high' : 'normal'; this.audio.volumes(s); this.ui.settings = s; }
  setSetting(k, v) { this.settings = { ...this.settings, [k]: v }; if (k === 'speed') this.ui.speed = v; this.store.saveSettings(this.settings); this.applySettings(); }

  // ---- title and starting
  title() {
    this.stop(); this.S = null; const auto = this.store.autoInfo(), r = this.store.loadAuto(), C = this.C;
    const demo = this.E.newGame({ seed: 'title', features: { story: false, events: false } });
    $('#app').innerHTML = `${sprite(C.products)}<main class="title"><div class="title-scene" id="scene"></div><div class="title-card"><h1>The Last Shop</h1><p>Great-aunt Odile has left you a shop, a loan and a bell that sticks. You have thirty days.</p>${r.state ? `<button type="button" class="btn primary big" data-do="continue" data-k="continue">Continue: Day ${r.state.day}, ${money(r.state.cash)}</button>` : ''}${r.fromBackup ? '<p class="note">The latest autosave was damaged, so this is the one before it.</p>' : ''}${!r.state && auto?.damaged ? '<p class="alarm-box">Your autosave is damaged and has no usable backup. Check your saved games.</p>' : ''}<button type="button" class="btn ${r.state ? '' : 'primary big'}" data-do="newForm" data-k="newForm">New campaign</button><button type="button" class="btn" data-do="challenges" data-k="challenges">Challenges</button><button type="button" class="btn" data-do="endlessForm" data-k="endlessForm" ${this.store.medals().endless ? '' : 'aria-disabled="true" data-why="Reach the end of a 30-day campaign to unlock Endless Mode."'}>Endless Mode${this.store.medals().endless ? '' : '<span class="why">Finish a 30-day campaign first</span>'}</button><div class="tools"><button type="button" class="btn" data-do="saves" data-k="saves">Saved games</button><button type="button" class="btn" data-do="settings" data-k="settings">Settings</button><button type="button" class="btn" data-do="help" data-k="help">How to play</button></div></div></main>`;
    this.scene = new Scene($('#scene'), C); demo.shops[0].clean = 30; this.scene.render(demo); this.found = r;
  }
  start(state, msg) {
    this.S = state; this.ui.cart = {}; this.ui.picked = null; this.ui.moving = null; this.ui.tab = 'today'; this.ui.sheet = true; this.measured = {}; this.reports = {}; this.view = null; this.dialogs.close();
    $('#app').innerHTML = `${sprite(this.C.products)}<div class="game"><header class="top" id="hud"></header><main class="stage"><h1 class="sr-only">The Last Shop</h1><div class="scene" id="scene"></div><div id="banner"></div></main><section class="sheet" id="sheet" aria-label="Shop ledger"><button type="button" class="grab" data-do="sheet" data-k="sheet" aria-expanded="true">Hide</button><div id="tabs"></div><div class="panel" id="panel"></div></section></div>`;
    this.scene = new Scene($('#scene'), this.C); if (state.phase === 'open') this.resumeClock();
    this.store.autosave(state); this.store.checkpoint(state); this.audio.setWeather(state.weather); this.render(); this.loop(); if (msg) this.toast(msg);
  }
  newGame(o) { this.start(this.E.newGame(o)); }
  resumeClock() { const o = this.S.shops[this.S.active].open; this.ui.clock = o.i ? o.arr[o.i - 1] : 0; this.scene.clock = this.ui.clock / o.minutes; }

  // ---- actions
  dispatch(action) {
    const { state, effects } = this.E.dispatch(this.S, action), no = effects.find(e => e.type === 'refused');
    if (no) { this.toast(no.reason, 'bad'); return false; }
    this.S = state; this.store.autosave(state); if (action.type === 'nextDay') this.store.checkpoint(state); this.react(effects, action); return true;
  }
  act(action) { if (this.dispatch(action)) { if (action.type === 'order') this.ui.cart[action.supplier] = {}; if (action.type === 'open') { this.ui.clock = 0; this.ui.tab = 'today'; } if (['assign', 'swapSlots', 'fillSlots', 'clearSlots', 'phase', 'upgrade'].includes(action.type)) this.ui.picked = null; if (action.type === 'upgrade') this.ui.moving = null; this.render(); } }
  react(effects, action) {
    const C = this.C, cue = n => this.audio.cue(n), name = p => C.product[p].name; let spoiled = [];
    for (const e of effects) switch (e.type) {
      case 'visitor': { const S = this.S, o = S.shops[S.active].open, line = o.recent.filter(x => x.start > e.rec.t && x.i !== e.rec.i && !x.left).length; if (this.motion !== 'off') this.scene.visitor(S, e.rec, line, this.motion === 'reduced'); cue('bell'); cue('step'); if (e.rec.spent) setTimeout(() => cue('till'), 260); break; }
      case 'note': this.toast(e.text, e.tone); break;
      case 'order': cue('stock'); if (action.supplier && this.C.supplier[action.supplier].leadTimeDays) this.toast(`Ordered from ${C.supplier[e.supplier].name}: ${money(e.total)}.`); break;
      case 'delivery': if (e.tone === 'bad' || action.type !== 'order') this.toast(e.text, e.tone); break;
      case 'spoil': if (e.q) spoiled.push([e.q, name(e.p).toLowerCase()]); break;
      case 'negotiation': cue(e.won ? 'good' : 'bad'); this.toast(e.won ? 'They agreed.' : e.withdrawn ? 'They withdrew the whole offer.' : 'They said no.', e.won ? 'good' : 'bad'); break;
      case 'unlock': cue('good'); this.toast(`Unlocked: ${C.unlock[e.id].name}. ${C.unlock[e.id].tradeoff}.`, 'good'); break;
      case 'achievement': cue('good'); this.toast(`Achievement: ${C.achievement[e.id].name}.`, 'good'); break;
      case 'rank': this.toast(`New rank: ${e.name}.`, 'good'); break;
      case 'chose': if (e.text) { cue('bad'); this.toast(e.text, 'bad'); } else cue('page'); break;
      case 'answered': cue(e.service >= 0 ? 'good' : 'bad'); break;
      case 'ask': cue('page'); break;
      case 'rival': this.toast(`${C.rival[e.id].name}: ${e.text.charAt(0).toLowerCase()}${e.text.slice(1)}.`); break;
      case 'instalment': this.toast(`The bank took ${money(e.amount)}.`); break;
      case 'debtfree': cue('good'); this.toast('The loan is gone. All of it.', 'good'); break;
      case 'overdrawn': cue('bad'); break;
      case 'upgraded': cue('good'); this.toast(`${C.upgrade[e.id].name} fitted.`, 'good'); break;
      case 'opened': cue('bell'); break;
      case 'ended': this.finished(e); break;
    }
    if (spoiled.length) this.toast(`${effects.some(e => e.expired) ? 'Gone off' : 'Lost'} and written off: ${spoiled.length > 4 ? `${spoiled.reduce((t, x) => t + x[0], 0)} items across the shop` : spoiled.map(x => x.join(' ')).join(', ')}.`, 'bad');
    if (['assign', 'swapSlots', 'fillSlots', 'moveShelf'].includes(action.type)) cue('stock'); if (['setPrice', 'setAllPrices', 'promote'].includes(action.type)) cue('tick'); if (action.type === 'nextDay') { cue('page'); this.audio.setWeather(this.S.weather); }
  }
  finished(e) { if (this.S.mode === 'challenge' && e.result !== 'lost') this.store.addMedal(this.S.scenario, e.result); if (this.S.mode === 'campaign' && !['closed', 'sold'].includes(e.ending)) this.store.addMedal('endless', 'bronze'); }

  // ---- drawing
  render() {
    const S = this.S, ui = this.ui; if (!S) return; const active = document.activeElement, key = active?.dataset?.k, panel = $('#panel'), view = `${ui.tab}|${ui.tab === 'today' ? `${S.phase}|${S.day}` : ''}`, same = view === this.view, top = same ? panel.scrollTop : 0, sel = active?.tagName === 'INPUT' && active.type === 'text' ? active.selectionStart : null;
    $('#hud').innerHTML = P.hud(this.E, S, ui); $('#tabs').innerHTML = P.tabs(ui, S);
    panel.innerHTML = (ui.tab === 'today' ? (S.phase === 'ended' ? '' : this.steps(S)) + P.PHASES[S.phase](this.E, S, ui) : P.OFFICE[ui.tab](this.E, S, ui) + `<footer class="foot">${P.go(S.phase === 'open' ? 'Back to the counter' : 'Back to today', 'tab', 'today', 'primary')}</footer>`);
    panel.className = 'panel'; panel.scrollTop = top; this.view = view; if (ui.tab === 'books') wireCharts(panel, ui.charts);
    this.scene.render(S); this.banner(); document.body.dataset.phase = S.phase; this.sheetState();
    const next = key && document.querySelector(`#app [data-k="${CSS.escape(key)}"]`);
    if (next && (same || key.startsWith('tab-'))) { next.focus({ preventScroll: true }); if (sel !== null && next.setSelectionRange) next.setSelectionRange(sel, sel); } else if (!same && this.moved) $('#panel-title')?.focus({ preventScroll: true });
    this.moved = true;
  }
  steps(S) { const names = { morning: 'Morning', buy: 'Buy', arrange: 'Arrange', price: 'Price', market: 'Market', open: 'Open', close: 'Close' }, list = Object.keys(names), at = list.indexOf(S.phase); return `<ol class="steps" aria-label="Today’s steps">${list.map((id, i) => `<li class="${i === at ? 'on' : i < at ? 'done' : ''}">${i < 5 && at < 5 ? `<button type="button" data-act="${P.esc(JSON.stringify({ type: 'phase', to: id }))}" data-k="step-${id}" ${i === at ? 'aria-current="step"' : ''}>${names[id]}</button>` : `<span ${i === at ? 'aria-current="step"' : ''}>${names[id]}</span>`}</li>`).join('')}</ol>`; }
  sheetState() { const s = $('#sheet'); if (!s) return; s.classList.toggle('down', !this.ui.sheet); const g = $('.grab', s); g.textContent = this.ui.sheet ? 'Hide' : 'Show'; g.setAttribute('aria-label', `${this.ui.sheet ? 'Hide' : 'Show'} the ledger`); g.setAttribute('aria-expanded', String(this.ui.sheet)); }
  banner() { const b = $('#banner'); if (!b) return; b.innerHTML = this.store.failed ? `<p class="alarm-box">This browser ${this.why === 'full' ? 'has no storage space left' : 'is blocking storage'}, so the game cannot save here. ${P.go('Download a save file', 'export')}</p>` : ''; }
  storageProblem(why) { this.why = why; if (this.S) this.banner(); }
  toast(text, tone = 'info') { const t = document.createElement('p'); t.className = `toast ${tone}`; t.textContent = text; const box = $('#toasts'); box.append(t); while (box.children.length > (innerWidth < 1024 ? 1 : 4)) box.firstChild.remove(); setTimeout(() => t.remove(), 2400 + text.length * 45); }
  live() { // cheap updates while the shop is open
    const S = this.S, o = S.shops[S.active].open; if (this.ui.tab === 'today' && $('#live-stats')) { $('#live-stats').innerHTML = P.openStats(this.E, S, this.ui); const f = $('#feed'); if (f) f.innerHTML = o.recent.slice().reverse().map(r => P.feedItem(this.C, r)).join(''); }
    $('#hud .cash dd').textContent = P.whole(S.cash); this.scene.render(S);
  }

  // ---- the open phase
  loop() { cancelAnimationFrame(this.raf); let last = performance.now(); const frame = now => { const dt = Math.min(0.1, (now - last) / 1000); last = now; this.frame(dt); this.raf = requestAnimationFrame(frame); }; this.raf = requestAnimationFrame(frame); }
  stop() { cancelAnimationFrame(this.raf); }
  get paused() { return document.hidden || $('#dialog').open || this.ui.speed === 0 || (this.S.pending && this.settings.waitForChoices); }
  frame(dt) {
    const S = this.S; if (!S || document.hidden) return; const speed = this.ui.speed || 0;
    if (S.phase !== 'open') return;
    if (this.paused) return;
    const o = S.shops[S.active].open; this.ui.clock += dt * 8 * speed; this.scene.tick(dt * Math.min(speed, 2.5), this.motion === 'full'); const p = this.ui.clock / o.minutes; this.scene.light(S, Math.min(1, p)); this.audio.mood = p < 0.3 ? 'morning' : p < 0.7 ? 'day' : 'evening';
    if (o.i < o.n && o.arr[o.i] <= this.ui.clock) {
      const had = S.pending, outs = Object.values(o.shelf).filter(x => !x).length; this.dispatch({ type: 'serve' }); const n = this.S, sold = Object.values(n.shops[n.active].open.shelf).filter(x => !x).length;
      if (n.pending !== had || sold !== outs) this.render(); else this.live(); this.ticked = 0; return;
    }
    if (o.i >= o.n && this.ui.clock >= o.minutes && !S.pending) { this.closeUp(); return; }
    this.ticked = (this.ticked ?? 0) + dt; if (this.ticked > 0.25) { this.ticked = 0; const c = $('#live-stats'); if (c && this.ui.tab === 'today') c.innerHTML = P.openStats(this.E, S, this.ui); }
  }
  closeUp() { if (this.dispatch({ type: 'close' })) { this.ui.tab = 'today'; this.ui.sheet = true; this.render(); const net = this.E.report(this.S).net; this.audio.cue(net >= 0 ? 'good' : 'bad'); } }

  // ---- input
  listen() {
    const go = e => {
      const el = e.target.closest('[data-act],[data-do]'); if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
      if (this.dragged) { this.dragged = false; return; }
      if (el.getAttribute('aria-disabled') === 'true') { this.toast(el.dataset.why ?? 'Not available yet.', 'bad'); return; }
      if (el.dataset.act) this.act(JSON.parse(el.dataset.act)); else this.command(el.dataset.do, el.dataset.arg !== undefined ? JSON.parse(el.dataset.arg) : undefined, el);
    };
    document.addEventListener('click', go);
    document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el) this.change(el.dataset.change, el, el.dataset.arg !== undefined ? JSON.parse(el.dataset.arg) : undefined); });
    document.addEventListener('toggle', e => { if (e.target.dataset?.toggle) this.ui[e.target.dataset.toggle] = e.target.open; }, true);
    for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, () => this.audio.start(), { passive: true });
    document.addEventListener('visibilitychange', () => this.audio.pause(document.hidden));
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => this.applySettings());
    this.drag();
  }
  drag() { // mouse and pen; touch uses tap-to-pick, so scrolling keeps working
    let from = null, ghost = null, sx = 0, sy = 0;
    const src = e => { if (!this.S || !['morning', 'buy', 'arrange', 'price', 'market'].includes(this.S.phase)) return null; const d = e.target.closest('[data-drag]'); if (d) return d.dataset.drag; const s = e.target.closest('.shop-svg [data-slot]'); return s ? s.dataset.slot : null; };
    document.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.button) return; from = src(e); sx = e.clientX; sy = e.clientY; });
    document.addEventListener('pointermove', e => {
      if (!from) return; if (!ghost) { if (Math.hypot(e.clientX - sx, e.clientY - sy) < 6) return; const p = this.dragProduct(from); if (!p) { from = null; return; } ghost = document.createElement('div'); ghost.className = 'ghost-drag'; ghost.innerHTML = `<svg viewBox="0 0 32 32"><use href="#i-${p}"/></svg>`; document.body.append(ghost); }
      ghost.style.transform = `translate(${e.clientX - 24}px,${e.clientY - 24}px)`; e.preventDefault();
    });
    document.addEventListener('pointerup', e => {
      if (ghost) { ghost.remove(); ghost = null; const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]'); if (to) this.drop(from, to.dataset.slot.split('.').map(Number)); this.dragged = true; setTimeout(() => { this.dragged = false; }, 0); }
      else if (from && e.target.closest('.shop-svg') && this.S.phase !== 'open') { if (this.ui.tab !== 'today' || this.S.phase !== 'arrange') { this.ui.tab = 'today'; this.act({ type: 'phase', to: 'arrange' }); } this.command('slot', from.split('.').map(Number)); }
      from = null;
    });
    document.addEventListener('pointercancel', () => { ghost?.remove(); ghost = null; from = null; });
  }
  dragProduct(k) { if (k.startsWith('p:')) return k.slice(2); const [a, b] = k.split('.').map(Number); return this.S.shops[this.S.active].shelves[a]?.slots[b] ?? null; }
  drop(from, to) { if (from.startsWith('p:')) this.act({ type: 'assign', shelf: to[0], slot: to[1], product: from.slice(2) }); else { const a = from.split('.').map(Number); if (a[0] !== to[0] || a[1] !== to[1]) this.act({ type: 'swapSlots', a, b: to }); } }

  change(what, el, arg) {
    const ui = this.ui, S = this.S;
    switch (what) {
      case 'supplier': ui.supplier = el.value; ui.express = ui.credit = false; return this.render();
      case 'express': case 'credit': case 'allPrices': ui[what] = el.checked; return this.render();
      case 'qty': { const [sid, p] = arg, lot = this.C.supplier[sid].terms.lot ?? 1, n = Math.round(Number(el.value) / lot) * lot; (ui.cart[sid] ??= {})[p] = Number.isFinite(n) ? Math.max(0, Math.min(480, n)) : 0; return this.render(); }
      case 'price': { const c = Math.round(Number(el.value.replace(/[$,\s]/g, '')) * 100); if (!Number.isFinite(c)) { this.toast('Type a price such as 2.80.', 'bad'); return this.render(); } this.act({ type: 'setPrice', product: arg, price: c }); return this.render(); }
      case 'promo': this.act({ type: 'promote', product: arg, off: Number(el.value) }); return this.render();
      case 'keepPromos': return this.act({ type: 'keepPromos', on: el.checked });
      case 'stance': return this.act({ type: 'stance', id: el.value });
      case 'visit': return this.act({ type: 'visit', shop: Number(el.value) });
      case 'negAsk': ui.neg.ask = el.value; ui.negOpen = true; return this.render();
      case 'negOffer': ui.neg.offer = el.value; ui.negOpen = true; return this.render();
      case 'negPush': ui.neg.push = Number(el.value); ui.negOpen = true; return this.render();
      default: this.dialogs.change(what, el, arg);
    }
  }
  command(name, arg, el) {
    const ui = this.ui, S = this.S, C = this.C; this.audio.cue('tick');
    switch (name) {
      case 'tab': ui.tab = arg; ui.sheet = true; ui.moving = null; return this.render();
      case 'sheet': ui.sheet = !ui.sheet; return this.sheetState();
      case 'qty': { const [sid, p, d] = arg, c = ui.cart[sid] ??= {}; c[p] = Math.max(0, Math.min(480, (c[p] ?? 0) + d)); return this.render(); }
      case 'restock': ui.cart[arg] = this.E.planRestock(S, arg); if (!Object.keys(ui.cart[arg]).length) this.toast('Nothing to add: the shelves are stocked, or cash is too short to order safely.'); return this.render();
      case 'reorder': { const s = C.supplier[arg]; ui.cart[arg] = Object.fromEntries(Object.entries(this.yesterday(S).by[arg]).filter(x => s.products.includes(x[0]))); return this.render(); }
      case 'clearCart': ui.cart[arg] = {}; return this.render();
      case 'pick': ui.picked = ui.picked?.product === arg ? null : { product: arg }; ui.moving = null; return this.render();
      case 'slot': { const p = ui.picked; if (p?.product) return this.act({ type: 'assign', shelf: arg[0], slot: arg[1], product: p.product }); if (p?.slot) { if (p.slot[0] === arg[0] && p.slot[1] === arg[1]) { ui.picked = null; return this.render(); } return this.act({ type: 'swapSlots', a: p.slot, b: arg }); } if (this.S.shops[this.S.active].shelves[arg[0]]?.slots[arg[1]]) ui.picked = { slot: arg }; else this.toast('Pick a product first, then this slot.'); return this.render(); }
      case 'moveShelf': ui.moving = ui.moving === arg ? null : arg; ui.picked = null; return this.render();
      case 'dropShelf': { const m = ui.moving; ui.moving = null; return this.act({ type: 'moveShelf', shelf: m, pos: arg }); }
      case 'speed': ui.speed = arg; return this.render();
      case 'skipDay': if (this.dispatch({ type: 'skip' })) this.closeUp(); return;
      case 'skipTutorial': this.setSetting('tutorial', false); return this.render();
      case 'continue': return this.start(this.found.state, 'Welcome back.');
      case 'title': this.dialogs.close(); return this.title();
      case 'checkpoint': { const r = this.store.loadCheckpoint(arg); return r.state ? this.start(r.state, `Back to Day ${arg}.`) : this.toast(r.error, 'bad'); }
      case 'challenge': return this.newGame({ scenario: arg, seed: Math.random().toString(36).slice(2, 8), difficulty: this.settings.difficulty });
      default: return this.dialogs.command(name, arg, el);
    }
  }
  exportSave() { const S = this.S ?? this.found?.state; if (!S) return this.toast('There is no game to save yet.', 'bad'); const a = document.createElement('a'), url = URL.createObjectURL(new Blob([pack(S, { savedAt: new Date().toISOString() })], { type: 'application/json' })); a.href = url; a.download = `the-last-shop-day-${S.day}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); this.toast('Save file downloaded.', 'good'); }
  async importSave(file) { const r = unpack(await file.text(), this.E); if (r.error) { this.dialogs.message(`${r.error} Your current game has not changed.`); return; } this.start(r.state, 'Save file opened.'); }
}

try {
  const engine = createEngine(buildContent(await loadRaw())); window.lastShop = new Game(engine);
} catch (e) {
  const p = document.createElement('p'); p.className = 'boot'; p.textContent = location.protocol === 'file:' ? 'Open this game through a local web server; see the README.' : `The shop could not open. ${e.message}`; document.getElementById('app').replaceChildren(p); throw e;
}
