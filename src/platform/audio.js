// Every sound is synthesised. Nothing starts until the first click, tap or key press.
export class Audio {
  constructor(settings) { this.s = settings; this.ctx = null; this.mood = 'morning'; this.weather = 'sunny'; this.beat = 0; this.last = {}; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); return; }
    const A = window.AudioContext ?? window.webkitAudioContext; if (!A) return;
    const c = this.ctx = new A(); this.master = c.createGain(); this.master.connect(c.destination);
    for (const k of ['music', 'effects', 'ambience']) { this[k] = c.createGain(); this[k].connect(this.master); }
    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = b; } this.noise = n;
    this.volumes(this.s); this.setWeather(this.weather); this.timer = setInterval(() => this.play(), 700);
  }
  volumes(s) { this.s = s; if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(s.mute ? 0 : 0.8, t, 0.05); this.music.gain.setTargetAtTime(s.music * 0.35, t, 0.05); this.effects.gain.setTargetAtTime(s.effects, t, 0.05); this.ambience.gain.setTargetAtTime(s.ambience * 0.5, t, 0.05); }
  pause(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
  tone(f, at, len, vol, bus = this.effects, type = 'sine') { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.05); }
  hiss(at, len, vol, freq, bus = this.effects) { const c = this.ctx, b = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), t = c.currentTime + at; b.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); b.connect(f).connect(g).connect(bus); b.start(t); b.stop(t + len); }
  cue(name) {
    if (!this.ctx || this.s.mute || !this.s.effects) return; const now = this.ctx.currentTime; if (now - (this.last[name] ?? -1) < 0.09) return; this.last[name] = now;
    switch (name) {
      case 'bell': this.tone(1318, 0, 0.7, 0.10); this.tone(1976, 0.03, 0.5, 0.05); break;
      case 'till': this.hiss(0, 0.05, 0.25, 2600); this.tone(1760, 0.05, 0.3, 0.09, this.effects, 'triangle'); this.tone(2217, 0.1, 0.4, 0.07, this.effects, 'triangle'); break;
      case 'step': this.hiss(0, 0.06, 0.12, 320); this.hiss(0.2, 0.06, 0.09, 280); break;
      case 'stock': this.hiss(0, 0.09, 0.3, 500); this.tone(150, 0, 0.12, 0.16); this.hiss(0.14, 0.08, 0.22, 620); break;
      case 'bad': this.tone(220, 0, 0.28, 0.1, this.effects, 'triangle'); this.tone(185, 0.13, 0.36, 0.09, this.effects, 'triangle'); break;
      case 'good': [523, 659, 784].forEach((f, i) => this.tone(f, i * 0.08, 0.4, 0.08, this.effects, 'triangle')); break;
      case 'page': this.hiss(0, 0.14, 0.1, 3200); break;
      case 'tick': this.tone(880, 0, 0.05, 0.035, this.effects, 'triangle'); break;
    }
  }
  setWeather(w) {
    this.weather = w; if (!this.ctx) return; this.rainNode?.stop(); this.rainNode = null; const c = this.ctx, level = { rain: 0.5, snow: 0.14, cloudy: 0.06, heat: 0.03, sunny: 0.04 }[w] ?? 0.04;
    const b = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); b.buffer = this.noise; b.loop = true; f.type = 'lowpass'; f.frequency.value = w === 'rain' ? 2400 : 480; g.gain.value = level; b.connect(f).connect(g).connect(this.ambience); b.start(); this.rainNode = b;
  }
  play() { // a slow music box; the scale and pace follow the time of day
    if (!this.ctx || this.ctx.state !== 'running' || this.s.mute || !this.s.music) return;
    const set = { morning: [392, 440, 523, 587, 659], day: [349, 440, 523, 587, 698], evening: [294, 349, 392, 440, 523] }[this.mood], k = this.beat++;
    if (k % 8 === 0) { const r = [set[0], set[2], set[1], set[0]][(k / 8) % 4] / 2; this.tone(r, 0, 4.8, 0.12, this.music); this.tone(r * 1.5, 0.05, 4.6, 0.07, this.music); }
    if (Math.random() < (this.mood === 'evening' ? 0.45 : 0.62)) this.tone(set[Math.floor(Math.random() * 5)] * (Math.random() < 0.3 ? 2 : 1), Math.random() < 0.3 ? 0.35 : 0, 1.7, 0.1, this.music, 'triangle');
  }
}
