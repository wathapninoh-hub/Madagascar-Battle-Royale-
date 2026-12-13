/** Tiny procedural WebAudio engine: no assets needed. */
export class Sfx {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  noise: AudioBuffer | null = null;
  enabled = true;
  private engine: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; filt: BiquadFilterNode } | null = null;
  private planeNode: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private music: { stop: () => void } | null = null;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  setEnabled(v: boolean) {
    this.enabled = v;
    if (this.master) this.master.gain.value = v ? 0.7 : 0;
  }

  private burst(dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = "bandpass", delay = 0) {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = "sine", slide = 0, delay = 0) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  shot(id: string, vol = 1) {
    if (!this.enabled) return;
    vol = Math.min(1, vol);
    if (vol < 0.03) return;
    switch (id) {
      case "pistol":
        this.burst(0.14, 1800, 0.8, 0.5 * vol);
        this.tone(160, 0.12, 0.5 * vol, "sine", -90);
        break;
      case "smg":
        this.burst(0.09, 2400, 0.7, 0.45 * vol);
        this.tone(190, 0.08, 0.4 * vol, "sine", -100);
        break;
      case "shotgun":
        this.burst(0.35, 900, 0.5, 0.9 * vol, "lowpass");
        this.tone(90, 0.3, 0.8 * vol, "sine", -50);
        break;
      case "sniper":
        this.burst(0.6, 700, 0.5, 1.0 * vol, "lowpass");
        this.tone(70, 0.5, 0.9 * vol, "sine", -40);
        break;
      default:
        this.burst(0.16, 1500, 0.6, 0.6 * vol);
        this.tone(130, 0.14, 0.6 * vol, "sine", -70);
    }
  }
  hit() {
    if (!this.enabled) return;
    this.tone(1400, 0.06, 0.25, "square", -600);
  }
  headshot() {
    if (!this.enabled) return;
    this.tone(1900, 0.1, 0.3, "square", -900);
    this.tone(1200, 0.1, 0.2, "square", -300, 0.05);
  }
  hurt() {
    if (!this.enabled) return;
    this.tone(120, 0.18, 0.5, "sawtooth", -60);
  }
  pickup() {
    if (!this.enabled) return;
    this.tone(660, 0.08, 0.25, "triangle");
    this.tone(990, 0.12, 0.25, "triangle", 0, 0.07);
  }
  reload() {
    if (!this.enabled) return;
    this.burst(0.05, 3000, 2, 0.3);
    this.burst(0.06, 2500, 2, 0.3, "bandpass", 0.5);
  }
  whoosh(vol = 0.6, dur = 1.6) {
    if (!this.enabled) return;
    this.burst(dur, 500, 0.7, vol, "bandpass");
  }
  boom() {
    if (!this.enabled) return;
    this.burst(0.9, 300, 0.4, 1, "lowpass");
    this.tone(60, 0.8, 0.9, "sine", -30);
  }
  horn() {
    if (!this.enabled) return;
    this.tone(330, 0.35, 0.3, "square");
    this.tone(415, 0.35, 0.25, "square");
  }
  booyah() {
    if (!this.enabled) return;
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 0.3, "triangle", 0, i * 0.12));
  }

  setEngine(on: boolean, ratio = 0) {
    if (!this.ctx || !this.master) return;
    if (!on) {
      if (this.engine) {
        const e = this.engine;
        e.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
        e.osc.stop(this.ctx.currentTime + 0.4);
        e.osc2.stop(this.ctx.currentTime + 0.4);
        this.engine = null;
      }
      return;
    }
    if (!this.engine) {
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc2.type = "square";
      const filt = this.ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 400;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filt);
      osc2.connect(filt);
      filt.connect(gain);
      gain.connect(this.master);
      osc.start();
      osc2.start();
      this.engine = { osc, osc2, gain, filt };
    }
    const e = this.engine;
    const t = this.ctx.currentTime;
    const f = 38 + ratio * 90;
    e.osc.frequency.setTargetAtTime(f, t, 0.08);
    e.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    e.filt.frequency.setTargetAtTime(300 + ratio * 900, t, 0.1);
    e.gain.gain.setTargetAtTime(this.enabled ? 0.18 + ratio * 0.12 : 0, t, 0.1);
  }

  setPlane(on: boolean, vol = 0.5) {
    if (!this.ctx || !this.master || !this.noise) return;
    if (!on) {
      if (this.planeNode) {
        this.planeNode.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
        this.planeNode.src.stop(this.ctx.currentTime + 1);
        this.planeNode = null;
      }
      return;
    }
    if (!this.planeNode) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 380;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(f);
      f.connect(g);
      g.connect(this.master);
      src.start();
      this.planeNode = { src, gain: g };
    }
    this.planeNode.gain.gain.setTargetAtTime(this.enabled ? vol : 0, this.ctx.currentTime, 0.3);
  }

  startMusic(seconds = 30) {
    this.stopMusic();
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = this.enabled ? 0.5 : 0;
    out.connect(this.master);
    const t0 = ctx.currentTime + 0.05;
    const nodes: AudioScheduledSourceNode[] = [];
    const chords = [
      [220, 261.6, 329.6],
      [174.6, 220, 261.6],
      [261.6, 329.6, 392],
      [196, 246.9, 293.7],
    ];
    const beat = 0.5;
    const total = Math.floor(seconds / (beat * 8));
    for (let bar = 0; bar < total + 1; bar++) {
      const ch = chords[bar % 4];
      const t = t0 + bar * beat * 8;
      for (const f of ch) {
        for (const det of [-4, 4]) {
          const o = ctx.createOscillator();
          o.type = "sawtooth";
          o.frequency.value = f * 0.5;
          o.detune.value = det;
          const fl = ctx.createBiquadFilter();
          fl.type = "lowpass";
          fl.frequency.setValueAtTime(300, t);
          fl.frequency.linearRampToValueAtTime(1400, t + beat * 4);
          fl.frequency.linearRampToValueAtTime(400, t + beat * 8);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.06, t + 1.2);
          g.gain.linearRampToValueAtTime(0.0001, t + beat * 8);
          o.connect(fl);
          fl.connect(g);
          g.connect(out);
          o.start(t);
          o.stop(t + beat * 8 + 0.1);
          nodes.push(o);
        }
      }
      // bass pulse
      for (let i = 0; i < 16; i++) {
        const tt = t + i * beat * 0.5;
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = ch[0] * 0.25;
        const g = ctx.createGain();
        g.gain.setValueAtTime(bar < 1 ? 0.0 : 0.22, tt);
        g.gain.exponentialRampToValueAtTime(0.001, tt + beat * 0.45);
        o.connect(g);
        g.connect(out);
        o.start(tt);
        o.stop(tt + beat * 0.5);
        nodes.push(o);
      }
      // drums from bar 1
      if (bar >= 1) {
        for (let i = 0; i < 8; i++) {
          const tt = t + i * beat;
          if (i % 2 === 0) {
            const o = ctx.createOscillator();
            o.frequency.setValueAtTime(140, tt);
            o.frequency.exponentialRampToValueAtTime(40, tt + 0.18);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.7, tt);
            g.gain.exponentialRampToValueAtTime(0.001, tt + 0.25);
            o.connect(g);
            g.connect(out);
            o.start(tt);
            o.stop(tt + 0.3);
            nodes.push(o);
          }
        }
      }
    }
    // riser
    if (this.noise) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 1.5;
      f.frequency.setValueAtTime(300, t0 + seconds - 6);
      f.frequency.exponentialRampToValueAtTime(5000, t0 + seconds - 0.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0 + seconds - 6);
      g.gain.linearRampToValueAtTime(0.35, t0 + seconds - 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t0 + seconds + 0.6);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(t0 + seconds - 6);
      src.stop(t0 + seconds + 0.7);
      nodes.push(src);
    }
    this.music = {
      stop: () => {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        setTimeout(() => {
          nodes.forEach((n) => {
            try {
              n.stop();
            } catch {
              /* already stopped */
            }
          });
          out.disconnect();
        }, 900);
      },
    };
  }

  stopMusic() {
    this.music?.stop();
    this.music = null;
  }
}
