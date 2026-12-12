// Fully procedural audio (WebAudio) – works offline, no asset files needed.
type ShotKind = 'pistol' | 'smg' | 'ar' | 'sniper' | 'shotgun' | 'knife';
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode; sfx!: GainNode; music!: GainNode; amb!: GainNode;
  noise!: AudioBuffer;
  musicVol = 0.6; sfxVol = 0.8;
  mode: 'off' | 'menu' | 'game' = 'off';
  timer: number | null = null;
  mstep = 0;
  nextT = 0;
  delay!: DelayNode;
  night = 0;
  cricket: GainNode | null = null;
  windGain: GainNode | null = null;
  birdT = 0;
  tension = 0;

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = this.musicVol * 0.5; this.music.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = this.sfxVol * 0.5; this.amb.connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.delay = ctx.createDelay(1); this.delay.delayTime.value = 0.33;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2400;
    this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay); dl.connect(this.music);
    this.startAmbience();
  }

  setVolumes(music: number, sfx: number) {
    this.musicVol = music; this.sfxVol = sfx;
    if (!this.ctx) return;
    this.music.gain.value = music * 0.5; this.sfx.gain.value = sfx; this.amb.gain.value = sfx * 0.5;
  }

  private nsrc(loop = false) {
    const s = this.ctx!.createBufferSource(); s.buffer = this.noise; s.loop = loop; return s;
  }
  private route(node: AudioNode, pan: number, out: AudioNode) {
    const c = this.ctx!;
    if (c.createStereoPanner && pan !== 0) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(out); }
    else node.connect(out);
  }

  shot(kind: ShotKind, vol = 1, pan = 0, dist = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime;
    const att = 1 / (1 + dist / 25);
    const P: Record<ShotKind, [number, number, number, number]> = {
      pistol: [0.16, 5200, 140, 0.8], smg: [0.12, 4800, 120, 0.7], ar: [0.2, 3800, 90, 1.0],
      sniper: [0.6, 2600, 60, 1.5], shotgun: [0.35, 3000, 70, 1.4], knife: [0.12, 6000, 300, 0.25],
    };
    const [dur, lp, th, v] = P[kind];
    const g = c.createGain();
    const f = c.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.max(300, lp / (1 + dist / 40)), t);
    f.frequency.exponentialRampToValueAtTime(300, t + dur);
    const s = this.nsrc(); s.connect(f); f.connect(g);
    g.gain.setValueAtTime(v * vol * att, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    this.route(g, pan, this.sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
    if (kind !== 'knife') {
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(th * 2, t); o.frequency.exponentialRampToValueAtTime(th * 0.4, t + 0.12);
      og.gain.setValueAtTime(0.9 * v * vol * att, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      o.connect(og); this.route(og, pan, this.sfx); o.start(t); o.stop(t + 0.16);
      if (dist > 40 || kind === 'sniper') {
        const e = c.createGain(); const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 500;
        const es = this.nsrc(); es.connect(ef); ef.connect(e);
        e.gain.setValueAtTime(0, t + 0.12 + dist / 340); e.gain.linearRampToValueAtTime(0.35 * att * vol, t + 0.15 + dist / 340); e.gain.exponentialRampToValueAtTime(0.001, t + 0.9 + dist / 340);
        this.route(e, pan, this.sfx); es.start(t, 0.3); es.stop(t + 1.2 + dist / 340);
      }
    }
  }
  tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, slide = 0, delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.02);
  }
  click(vol = 0.25, f = 1800) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime;
    const s = this.nsrc(), fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = 3;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + 0.06);
  }
  reload(dur: number) {
    this.click(0.3, 900);
    setTimeout(() => this.click(0.35, 2200), dur * 330);
    setTimeout(() => { this.click(0.4, 1400); this.tone(180, 0.08, 'square', 0.08, -60); }, dur * 800);
  }
  hit(head: boolean) { this.tone(head ? 1900 : 1200, 0.08, 'triangle', head ? 0.3 : 0.2); if (head) this.tone(2600, 0.1, 'sine', 0.15, 0, 0.04); }
  hurt() { this.tone(110, 0.25, 'sawtooth', 0.25, -40); this.click(0.4, 300); }
  step(vol = 0.12, rate = 1) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime;
    const s = this.nsrc(), fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.frequency.value = 500 * rate + Math.random() * 200;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + 0.12);
  }
  pickup() { this.tone(660, 0.1, 'triangle', 0.2); this.tone(990, 0.14, 'triangle', 0.2, 0, 0.08); }
  heal() { this.tone(520, 0.2, 'sine', 0.18); this.tone(780, 0.3, 'sine', 0.18, 0, 0.1); }
  zone() { this.tone(300, 0.5, 'sawtooth', 0.12, 80); this.tone(300, 0.5, 'sawtooth', 0.12, 80, 0.6); }
  kill() { this.tone(880, 0.12, 'square', 0.12); this.tone(1320, 0.2, 'square', 0.12, 0, 0.1); }
  win() { [0, 4, 7, 12, 16].forEach((n, i) => this.tone(midi(62 + n), 0.5, 'triangle', 0.25, 0, i * 0.14)); }
  lose() { [0, -3, -7, -12].forEach((n, i) => this.tone(midi(62 + n), 0.6, 'sawtooth', 0.15, 0, i * 0.25)); }
  ui() { this.tone(900, 0.05, 'triangle', 0.12); }
  go() { this.tone(440, 0.15, 'square', 0.15); this.tone(880, 0.3, 'square', 0.15, 0, 0.15); }

  // ---------- ambience ----------
  private startAmbience() {
    const c = this.ctx!;
    const w = this.nsrc(true), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 450; f.Q.value = 0.6; g.gain.value = 0.05;
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 0.12; lg.gain.value = 0.03; lfo.connect(lg); lg.connect(g.gain); lfo.start();
    w.connect(f); f.connect(g); g.connect(this.amb); w.start();
    this.windGain = g;
    const co = c.createOscillator(), cg = c.createGain(), cl = c.createOscillator(), clg = c.createGain();
    co.type = 'square'; co.frequency.value = 4300; cl.frequency.value = 18; clg.gain.value = 0.5; cg.gain.value = 0;
    const cm = c.createGain(); cm.gain.value = 0.5;
    cl.connect(clg); clg.connect(cm.gain);
    co.connect(cm); cm.connect(cg); cg.connect(this.amb); co.start(); cl.start();
    this.cricket = cg;
  }
  setNight(n: number) { this.night = n; if (this.cricket) this.cricket.gain.value = n * 0.012; }
  birds(dt: number) {
    const c = this.ctx; if (!c) return;
    this.birdT -= dt;
    if (this.birdT > 0 || this.night > 0.6) return;
    this.birdT = 2 + Math.random() * 6;
    const base = 2200 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4);
    const pan = Math.random() * 2 - 1;
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.12;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 1.4, t + 0.08);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g); this.route(g, pan, this.amb); o.start(t); o.stop(t + 0.12);
    }
  }
  windLevel(v: number) { if (this.windGain) this.windGain.gain.value = 0.03 + v * 0.06; }

  // ---------- music ----------
  startMusic(mode: 'menu' | 'game') {
    if (!this.ctx) return;
    this.mode = mode; this.mstep = 0; this.nextT = this.ctx.currentTime + 0.1;
    if (this.timer == null) this.timer = window.setInterval(() => this.sched(), 120);
  }
  stopMusic() { this.mode = 'off'; }
  private pluck(freq: number, t: number, vol: number) {
    const c = this.ctx!;
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = freq; o2.frequency.value = freq * 2.003;
    f.type = 'lowpass'; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.music); g.connect(this.delay);
    o.start(t); o2.start(t); o.stop(t + 1.4); o2.stop(t + 1.4);
  }
  private pad(freqs: number[], t: number, dur: number, vol: number) {
    const c = this.ctx!;
    for (const fr of freqs) {
      for (const det of [-6, 6]) {
        const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = det;
        f.type = 'lowpass'; f.frequency.value = 900;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(f); f.connect(g); g.connect(this.music); o.start(t); o.stop(t + dur + 0.1);
      }
    }
  }
  private drum(t: number, kind: 'k' | 's' | 'h', vol: number) {
    const c = this.ctx!;
    if (kind === 'k') {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.25);
    } else {
      const s = this.nsrc(), f = c.createBiquadFilter(), g = c.createGain();
      f.type = kind === 's' ? 'bandpass' : 'highpass'; f.frequency.value = kind === 's' ? 1800 : 7000;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, kind === 's' ? 0.14 + t : 0.04 + t);
      s.connect(f); f.connect(g); g.connect(this.music); s.start(t, Math.random()); s.stop(t + 0.2);
    }
  }
  private sched() {
    const c = this.ctx;
    if (!c || this.mode === 'off') return;
    const bpm = this.mode === 'menu' ? 84 : 98 + this.tension * 20;
    const eighth = 60 / bpm / 2;
    // D major pentatonic (valiha-like): D E F# A B
    const scale = [50, 52, 54, 57, 59, 62, 64, 66, 69, 71, 74];
    const chords = [[50, 57, 62], [47, 54, 59], [43, 50, 55], [45, 52, 57]];
    while (this.nextT < c.currentTime + 0.35) {
      const t = this.nextT, s = this.mstep;
      const bar = Math.floor(s / 16) % 4, pos = s % 16;
      const ch = chords[bar];
      if (pos === 0) this.pad(ch.map(midi), t, eighth * 16, this.mode === 'menu' ? 0.012 : 0.009);
      const pat = [0, 2, 1, 2, 0, 3, 2, 1][pos % 8];
      if (pos % 2 === 0 || Math.random() < 0.25) {
        const base = scale[(bar * 2 + pat + (pos > 7 ? 2 : 0)) % scale.length];
        this.pluck(midi(base + 12 * (Math.random() < 0.3 ? 1 : 0)), t, 0.11);
      }
      if (pos % 8 === 0 && Math.random() < 0.8) this.pluck(midi(ch[0] - 12), t, 0.16);
      if (this.mode === 'game') {
        if (pos % 8 === 0) this.drum(t, 'k', 0.35);
        if (pos % 8 === 4) this.drum(t, 's', 0.1);
        if (this.tension > 0.3 && pos % 2 === 1) this.drum(t, 'h', 0.04);
      } else {
        if (pos % 16 === 0) this.drum(t, 'k', 0.18);
        if (pos % 4 === 2) this.drum(t, 'h', 0.03);
      }
      this.nextT += eighth; this.mstep++;
    }
  }
}
export const audio = new AudioEngine();
