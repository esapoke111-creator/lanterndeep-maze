// audio.js — every sound in Lanterndeep is synthesised with WebAudio.
// No audio files, nothing fetched: oscillators and filtered noise only.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambient = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, dur, type, gain, slideTo, delay) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain || 0.15, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, gain, filterFreq, delay) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq || 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  // A low cave drone with a slow breathing filter, started on first input.
  startAmbient() {
    if (!this.ctx || this.ambient) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain).connect(filter.frequency);
    for (const freq of [55, 82.4, 110]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    filter.connect(gain).connect(this.master);
    lfo.start();
    this.ambient = gain;
  }

  step() { this.noise(0.05, 0.05, 1400); }
  bump() { this.tone(90, 0.09, 'square', 0.06, 60); this.noise(0.06, 0.08, 500); }
  key() { this.tone(1320, 0.14, 'sine', 0.16); this.tone(1980, 0.22, 'sine', 0.14, null, 0.09); }
  gem() { this.tone(1568, 0.12, 'triangle', 0.14); this.tone(2349, 0.18, 'triangle', 0.1, null, 0.06); }
  door() {
    this.noise(0.45, 0.22, 420);
    this.tone(140, 0.4, 'sawtooth', 0.05, 70);
    this.tone(880, 0.16, 'sine', 0.12, null, 0.34);
  }
  locked() { this.tone(220, 0.1, 'square', 0.08); this.tone(196, 0.14, 'square', 0.08, null, 0.11); }
  trap() {
    this.noise(0.16, 0.3, 2600);
    this.tone(740, 0.2, 'sawtooth', 0.12, 180);
  }
  hammer() { this.noise(0.22, 0.35, 700); this.tone(70, 0.25, 'sine', 0.25, 40); }
  compass() {
    this.tone(1046, 0.3, 'sine', 0.1, 1568);
    this.tone(2093, 0.34, 'sine', 0.06, null, 0.1);
  }
  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.16, null, i * 0.11));
    this.noise(0.6, 0.05, 5000, 0.2);
  }
}
