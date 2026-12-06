/**
 * Synthesised audio. Everything is generated with WebAudio at runtime: there
 * are no sound files, no network requests and no autoplay before a gesture.
 */
export class AudioEngine {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
    this.master = null;
    this.bed = null;
    this.lastAlarm = 0;
  }

  setEnabled(v) {
    this.enabled = !!v;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.16 : 0, this.ctx.currentTime, 0.12);
    }
    if (this.enabled) this.ensure();
  }

  ensure() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.16 : 0;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    this.buildBed();
    return ctx;
  }

  buildBed() {
    const ctx = this.ctx;
    if (!ctx) return;
    // Two detuned sines make a low metabolic hum.
    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = 54;
    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 81;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 240;
    const hum = ctx.createGain();
    hum.gain.value = 0.32;
    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(hum);
    hum.connect(this.master);
    oscA.start();
    oscB.start();

    // Slow breathing on the hum.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.14;
    lfo.connect(lfoGain);
    lfoGain.connect(hum.gain);
    lfo.start();

    // Filtered noise stands in for blood moving through the vessels.
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 20260214;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = ((seed / 4294967296) * 2 - 1) * 0.55;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 430;
    bp.Q.value = 0.75;
    const flow = ctx.createGain();
    flow.gain.value = 0.1;
    noise.connect(bp);
    bp.connect(flow);
    flow.connect(this.master);
    noise.start();
    this.bed = { oscA, oscB, noise, hum };
  }

  tone(freq, dur, { type = 'sine', gain = 0.35, to = null, delay = 0 } = {}) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  click() {
    this.tone(520, 0.05, { type: 'triangle', gain: 0.12 });
  }

  place() {
    this.tone(392, 0.1, { type: 'triangle', gain: 0.22, to: 620 });
  }

  remove() {
    this.tone(240, 0.16, { type: 'sawtooth', gain: 0.16, to: 110 });
  }

  tech() {
    this.tone(523, 0.12, { type: 'sine', gain: 0.2 });
    this.tone(784, 0.16, { type: 'sine', gain: 0.18, delay: 0.1 });
  }

  chime() {
    this.tone(440, 0.2, { type: 'sine', gain: 0.18 });
    this.tone(660, 0.28, { type: 'sine', gain: 0.16, delay: 0.14 });
  }

  error() {
    this.tone(150, 0.18, { type: 'square', gain: 0.09 });
  }

  alarm() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    if (ctx.currentTime - this.lastAlarm < 4) return;
    this.lastAlarm = ctx.currentTime;
    this.tone(330, 0.16, { type: 'sawtooth', gain: 0.12 });
    this.tone(262, 0.22, { type: 'sawtooth', gain: 0.12, delay: 0.2 });
  }

  /** Called from the render loop to pulse an alarm while a crisis is active. */
  crisisPulse(active) {
    if (!active || !this.enabled) return;
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.currentTime - this.lastAlarm > 7) this.alarm();
  }
}
