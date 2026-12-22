// All sounds are made on the fly with the Web Audio API: no sound files to download.
import { rand, pick } from './util.js';

export class Audio {
  constructor(G) {
    this.G = G;
    this.ctx = null;
    this.muted = false;
    this.lastScream = 0;
    this.loops = new Map();
  }
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brown = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      b[i] = last * 3.5;
    }
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }
  get ok() {
    return this.ctx && !this.muted && this.ctx.state === 'running';
  }
  // stereo pan from world position (left/right on screen)
  _out(x, z, vol = 1) {
    const g = this.ctx.createGain();
    g.gain.value = vol;
    let node = g;
    if (x !== undefined && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, this.G.screenX(x, z) * 0.8));
      g.connect(p);
      p.connect(this.master);
    } else g.connect(this.master);
    return node;
  }
  _noise(dest, t0, dur, brown = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = brown ? this.brown : this.noise;
    s.loop = true;
    s.loopStart = 0;
    s.connect(dest);
    s.start(t0, Math.random() * 1.5);
    s.stop(t0 + dur);
    return s;
  }
  _env(g, t0, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }
  _osc(type, f0, f1, dur, vol, x, z, delay = 0) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    this._env(g, t, 0.005, vol, dur);
    o.connect(g).connect(this._out(x, z));
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // ---------- build sounds ----------
  pop(x, z) {
    this._osc('sine', rand(500, 760), rand(900, 1200), 0.12, 0.18, x, z);
  }
  tap(x, z) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    this._env(g, t, 0.002, 0.12, 0.06);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = rand(1500, 2500);
    this._noise(f, t, 0.08);
    f.connect(g).connect(this._out(x, z));
  }
  chirp() {
    if (!this.ok) return;
    const base = rand(2400, 3600);
    for (let i = 0; i < 3; i++) this._osc('sine', base, base * rand(1.2, 1.5), 0.07, 0.04, rand(-8, 8), rand(-8, 8), i * 0.1);
  }
  cricket() {
    for (let i = 0; i < 4; i++) this._osc('triangle', 4200, 4300, 0.03, 0.02, undefined, undefined, i * 0.06);
  }
  honk(x, z) {
    this._osc('square', 410, 405, 0.18, 0.05, x, z);
    this._osc('square', 520, 515, 0.18, 0.04, x, z);
  }
  animal(sp, x, z) {
    if (sp === 'dog') { this._osc('square', 600, 300, 0.09, 0.08, x, z); this._osc('square', 650, 320, 0.09, 0.07, x, z, 0.16); }
    else if (sp === 'cat') this._osc('triangle', 700, 1100, 0.35, 0.06, x, z);
    else if (sp === 'cow') this._osc('sawtooth', 140, 110, 0.9, 0.08, x, z);
    else if (sp === 'sheep') { for (let i = 0; i < 5; i++) this._osc('sawtooth', 330 + (i % 2) * 20, 320, 0.08, 0.05, x, z, i * 0.08); }
    else if (sp === 'chicken') { for (let i = 0; i < 3; i++) this._osc('square', 900, 700, 0.05, 0.04, x, z, i * 0.09); }
    else if (sp === 'duck') { this._osc('sawtooth', 500, 380, 0.15, 0.06, x, z); }
    else if (sp === 'horse') { for (let i = 0; i < 6; i++) this._osc('sawtooth', 600 - i * 50, 560 - i * 50, 0.07, 0.05, x, z, i * 0.06); }
  }

  // ---------- chaos sounds ----------
  boom(x, z, size = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const dur = 0.6 + size * 1.4;
    const out = this._out(x, z, Math.min(1.4, 0.5 + size * 0.5));
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2500 + size * 1000, t);
    f.frequency.exponentialRampToValueAtTime(120, t + dur);
    const g = this.ctx.createGain();
    this._env(g, t, 0.004, 1, dur);
    this._noise(f, t, dur + 0.1, true);
    const g2 = this.ctx.createGain();
    this._env(g2, t, 0.003, 0.6, 0.25);
    this._noise(g2, t, 0.3);
    g2.connect(out);
    f.connect(g).connect(out);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(28, t + dur * 0.7);
    const og = this.ctx.createGain();
    this._env(og, t, 0.005, 0.9, dur * 0.8);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + dur);
  }
  crumble(x, z, size = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const dur = 1 + size;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600;
    const g = this.ctx.createGain();
    this._env(g, t, 0.05, 0.6 * size, dur);
    this._noise(f, t, dur, true);
    f.connect(g).connect(this._out(x, z));
    for (let i = 0; i < 6; i++) this._osc('triangle', rand(150, 400), rand(60, 120), 0.12, 0.08 * size, x, z, rand(0, dur * 0.7));
  }
  scream(x, z, force = false) {
    if (!this.ok) return;
    const now = this.ctx.currentTime;
    if (!force && now - this.lastScream < 0.22) return;
    this.lastScream = now;
    const t = now;
    const dur = rand(0.4, 0.9);
    const f0 = rand(600, 1300);
    const o = this.ctx.createOscillator();
    o.type = pick(['sawtooth', 'triangle']);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * rand(1.05, 1.25), t + dur * 0.3);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.6, t + dur);
    const vib = this.ctx.createOscillator();
    vib.frequency.value = rand(6, 11);
    const vg = this.ctx.createGain();
    vg.gain.value = f0 * 0.04;
    vib.connect(vg).connect(o.frequency);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f0 * 1.5;
    bp.Q.value = 2;
    const g = this.ctx.createGain();
    this._env(g, t, 0.03, 0.07, dur);
    o.connect(bp).connect(g).connect(this._out(x, z));
    o.start(t);
    vib.start(t);
    o.stop(t + dur);
    vib.stop(t + dur);
  }
  gun(x, z) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 900;
    const g = this.ctx.createGain();
    this._env(g, t, 0.001, 0.25, 0.09);
    this._noise(f, t, 0.1);
    f.connect(g).connect(this._out(x, z));
  }
  laser(x, z) {
    this._osc('square', 1800, 180, 0.35, 0.07, x, z);
    this._osc('sawtooth', 1200, 120, 0.35, 0.05, x, z);
  }
  whistle(x, z, dur = 1) {
    this._osc('sine', 1800, 500, dur, 0.06, x, z);
  }
  thunder(x, z) {
    if (!this.ok) return;
    this.boom(x, z, 1.4);
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    this._env(g, t, 0.001, 0.5, 0.15);
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2000;
    this._noise(f, t, 0.2);
    f.connect(g).connect(this._out(x, z));
  }
  glassBreak(x, z) {
    for (let i = 0; i < 5; i++) this._osc('sine', rand(2500, 5000), rand(2000, 4000), 0.15, 0.04, x, z, i * 0.03);
    this.tap(x, z);
  }
  carAlarm(x, z) {
    for (let i = 0; i < 8; i++) this._osc('square', i % 2 ? 700 : 950, i % 2 ? 700 : 950, 0.18, 0.035, x, z, i * 0.2);
  }
  stomp(x, z) {
    this._osc('sine', 70, 30, 0.5, 0.6, x, z);
    this._osc('square', 300, 120, 0.1, 0.06, x, z);
  }
  splashSnd(x, z, size = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3000, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 0.6 * size);
    const g = this.ctx.createGain();
    this._env(g, t, 0.01, 0.35 * size, 0.7 * size);
    this._noise(f, t, 0.8 * size);
    f.connect(g).connect(this._out(x, z));
  }
  groan(x, z) {
    this._osc('sawtooth', rand(90, 130), rand(60, 80), 0.8, 0.05, x, z);
  }
  roar(x, z) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t);
    o.frequency.linearRampToValueAtTime(95, t + 0.4);
    o.frequency.exponentialRampToValueAtTime(55, t + 1.3);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    const g = this.ctx.createGain();
    this._env(g, t, 0.08, 0.35, 1.4);
    const out = this._out(x, z);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + 1.5);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 400;
    const ng = this.ctx.createGain();
    this._env(ng, t, 0.05, 0.25, 1.2);
    this._noise(nf, t, 1.3, true);
    nf.connect(ng).connect(out);
  }
  zap(x, z) {
    this._osc('sawtooth', 120, 2400, 0.4, 0.06, x, z);
  }

  // ---------- loops ----------
  // start a named looping sound; returns a handle with set(vol) and stop()
  loop(name, kind) {
    if (!this.ctx) return null;
    if (this.loops.has(name)) return this.loops.get(name);
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.connect(this.master);
    const nodes = [];
    const mk = (n) => (nodes.push(n), n);
    if (kind === 'wind' || kind === 'rumble' || kind === 'fire' || kind === 'rain' || kind === 'water' || kind === 'chopper') {
      const s = mk(ctx.createBufferSource());
      s.buffer = kind === 'rumble' ? this.brown : this.noise;
      s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = kind === 'rumble' ? 'lowpass' : kind === 'fire' ? 'highpass' : 'bandpass';
      f.frequency.value = kind === 'rumble' ? 140 : kind === 'fire' ? 1800 : kind === 'rain' ? 4000 : kind === 'water' ? 500 : kind === 'chopper' ? 300 : 420;
      if (kind === 'chopper') f.type = 'lowpass';
      f.Q.value = kind === 'wind' ? 1.5 : 0.7;
      if (kind === 'wind' || kind === 'water') {
        const lfo = mk(ctx.createOscillator());
        lfo.frequency.value = kind === 'wind' ? 0.35 : 0.2;
        const lg = ctx.createGain();
        lg.gain.value = kind === 'wind' ? 260 : 200;
        lfo.connect(lg).connect(f.frequency);
        lfo.start(t);
      }
      if (kind === 'fire' || kind === 'chopper') {
        const am = ctx.createGain();
        const lfo = mk(ctx.createOscillator());
        lfo.type = 'square';
        lfo.frequency.value = kind === 'chopper' ? 18 : 13;
        const lg = ctx.createGain();
        lg.gain.value = 0.4;
        lfo.connect(lg).connect(am.gain);
        lfo.start(t);
        s.connect(f).connect(am).connect(g);
      } else s.connect(f).connect(g);
      s.start(t);
    } else if (kind === 'siren' || kind === 'ufo' || kind === 'engine' || kind === 'police' || kind === 'buzz') {
      const o = mk(ctx.createOscillator());
      o.type = kind === 'engine' || kind === 'buzz' ? 'sawtooth' : kind === 'police' ? 'square' : 'sine';
      o.frequency.value = kind === 'siren' ? 600 : kind === 'ufo' ? 520 : kind === 'police' ? 700 : kind === 'buzz' ? 190 : 55;
      const lfo = mk(ctx.createOscillator());
      lfo.type = kind === 'police' ? 'square' : 'sine';
      lfo.frequency.value = kind === 'siren' ? 0.25 : kind === 'ufo' ? 5 : kind === 'police' ? 1.6 : kind === 'buzz' ? 23 : 7;
      const lg = ctx.createGain();
      lg.gain.value = kind === 'siren' ? 280 : kind === 'ufo' ? 90 : kind === 'police' ? 120 : kind === 'buzz' ? 25 : 8;
      lfo.connect(lg).connect(o.frequency);
      let out = o;
      if (kind === 'engine' || kind === 'police' || kind === 'buzz') {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = kind === 'engine' ? 300 : kind === 'buzz' ? 900 : 1500;
        o.connect(f);
        out = f;
      }
      out.connect(g);
      o.start(t);
      lfo.start(t);
    }
    const h = {
      set: (v) => g.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, 0.15),
      stop: () => {
        g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
        setTimeout(() => {
          nodes.forEach((n) => { try { n.stop(); } catch (e) {} });
          g.disconnect();
        }, 900);
        this.loops.delete(name);
      },
    };
    this.loops.set(name, h);
    return h;
  }
  stopAll() {
    for (const h of [...this.loops.values()]) h.stop();
  }
}
