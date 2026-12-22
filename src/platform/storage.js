// LocalStorage with a backup copy, five slots, weekly checkpoints and settings. Every failure is reported, never thrown.
import { pack, unpack } from './save.js';
const K = { auto: 'tls.auto', back: 'tls.auto.backup', slot: n => `tls.slot.${n}`, week: n => `tls.week.${n}`, settings: 'tls.settings', medals: 'tls.medals' };
export const SLOTS = [1, 2, 3, 4, 5], WEEKS = [1, 8, 15, 22];
export const DEFAULTS = { music: 0.5, effects: 0.7, ambience: 0.5, mute: false, animation: 'system', speed: 1, text: 'normal', contrast: false, difficulty: 'normal', waitForChoices: true, tutorial: true };

export class Storage {
  constructor(engine, onProblem) { this.engine = engine; this.onProblem = onProblem; this.failed = false; this.lastPhase = null; }
  read(key) { try { return localStorage.getItem(key); } catch { return null; } }
  write(key, text) {
    try { localStorage.setItem(key, text); if (this.failed) this.failed = false; return true; }
    catch (e) { if (!this.failed) { this.failed = true; this.onProblem(/quota|exceeded/i.test(`${e?.name} ${e?.message}`) ? 'full' : 'blocked'); } return false; }
  }
  remove(key) { try { localStorage.removeItem(key); } catch { /* blocked storage has nothing to remove */ } }
  autosave(S) {
    const mark = `${S.day}.${S.phase}`;
    if (mark !== this.lastPhase) { const old = this.read(K.auto); if (old && this.lastPhase) this.write(K.back, old); this.lastPhase = mark; }
    return this.write(K.auto, pack(S, { savedAt: new Date().toISOString() }));
  }
  loadAuto() {
    for (const key of [K.auto, K.back]) { const text = this.read(key); if (!text) continue; const r = unpack(text, this.engine); if (r.state) return { state: r.state, fromBackup: key === K.back }; }
    return { state: null, damaged: !!this.read(K.auto) };
  }
  save(n, S) { return this.write(K.slot(n), pack(S, { savedAt: new Date().toISOString() })); }
  load(n) { return this.open(this.read(K.slot(n))); }
  open(text) { return text ? unpack(text, this.engine) : { error: 'This slot is empty.' }; }
  info(key) { const t = this.read(key); if (!t) return null; try { const d = JSON.parse(t), s = d.state; return { day: s.day, cash: s.cash, rep: s.rep, mode: s.mode, scenario: s.scenario, seed: s.seedText, savedAt: d.savedAt }; } catch { return { damaged: true }; } }
  slots() { return SLOTS.map(n => ({ n, info: this.info(K.slot(n)) })); }
  autoInfo() { return this.info(K.auto); }
  checkpoint(S) { if (S.mode === 'campaign' && S.phase === 'morning' && WEEKS.includes(S.day)) { if (S.day === 1) for (const w of WEEKS) this.remove(K.week(w)); this.write(K.week(S.day), pack(S, { savedAt: new Date().toISOString() })); } }
  checkpoints() { return WEEKS.map(w => ({ w, info: this.info(K.week(w)) })).filter(x => x.info && !x.info.damaged); }
  loadCheckpoint(w) { return this.open(this.read(K.week(w))); }
  settings() { try { return { ...DEFAULTS, ...JSON.parse(this.read(K.settings) ?? '{}') }; } catch { return { ...DEFAULTS }; } }
  saveSettings(s) { return this.write(K.settings, JSON.stringify(s)); }
  medals() { try { return JSON.parse(this.read(K.medals) ?? '{}'); } catch { return {}; } }
  addMedal(id, medal) { const m = this.medals(), order = ['bronze', 'silver', 'gold']; if (order.indexOf(medal) > order.indexOf(m[id])) { m[id] = medal; this.write(K.medals, JSON.stringify(m)); } }
  reset() { for (const k of [K.auto, K.back, K.settings, K.medals, ...SLOTS.map(K.slot), ...WEEKS.map(K.week)]) this.remove(k); this.lastPhase = null; }
}
