// Procedural WarioWare-style Web Audio Synthesizer.
// Zero external audio assets -> instant load, razor-sharp arcade punch!

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.65;
    this.noiseBuffer = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = m;
  }

  _buildNoiseBuffer() {
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * 0.6, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  _gain(v) {
    const g = this.ctx.createGain();
    g.gain.value = v * this.volume;
    g.connect(this.ctx.destination);
    return g;
  }

  _tone(type, freqStart, freqEnd, dur, vol = 0.3, delay = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
    }
    g.gain.setValueAtTime(Math.max(0.0001, vol * this.volume), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  _noise(dur, filterFreq = 1800, filterType = 'bandpass', vol = 0.35, delay = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(filterFreq, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, vol * this.volume), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playClick() {
    this._tone('triangle', 640, 920, 0.05, 0.22);
  }

  playBeep(high = false) {
    this._tone('square', high ? 880 : 440, high ? 920 : 440, high ? 0.14 : 0.09, 0.22);
  }

  playGo() {
    this._tone('sawtooth', 523, 1046, 0.18, 0.26, 0);
    this._tone('square', 784, 1568, 0.24, 0.22, 0.04);
  }

  playJingleStart() {
    // Punchy WarioWare 4-note brassy intro stinger
    const notes = [392, 494, 587, 784];
    notes.forEach((n, i) => {
      this._tone('sawtooth', n, n * 1.01, i === 3 ? 0.28 : 0.1, 0.2, i * 0.085);
      this._tone('square', n * 0.5, n * 0.5, i === 3 ? 0.28 : 0.1, 0.14, i * 0.085);
    });
  }

  playWinFanfare() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => {
      this._tone('square', n, n, i === 3 ? 0.42 : 0.11, 0.22, i * 0.09);
      this._tone('triangle', n * 1.5, n * 1.5, i === 3 ? 0.42 : 0.11, 0.14, i * 0.09);
    });
  }

  playSlap(big = false) {
    this._noise(big ? 0.19 : 0.12, big ? 2400 : 3000, 'highpass', big ? 0.65 : 0.48);
    this._tone('triangle', big ? 480 : 380, 75, big ? 0.15 : 0.1, big ? 0.45 : 0.34);
    if (big) this._tone('sawtooth', 240, 55, 0.2, 0.3, 0.02);
  }

  playWhoosh() {
    this._noise(0.11, 900, 'bandpass', 0.24);
    this._tone('sine', 340, 150, 0.09, 0.14);
  }

  playFeint() {
    this._tone('triangle', 480, 680, 0.06, 0.16);
  }

  playClang() {
    this._tone('square', 1420, 1280, 0.14, 0.22);
    this._tone('sawtooth', 2140, 1890, 0.12, 0.18, 0.01);
    this._noise(0.08, 4500, 'highpass', 0.28);
  }

  playStab() {
    this._noise(0.09, 2600, 'bandpass', 0.32);
    this._tone('sawtooth', 520, 110, 0.14, 0.32);
  }

  playPunch() {
    this._noise(0.08, 1200, 'lowpass', 0.4);
    this._tone('triangle', 260, 65, 0.1, 0.36);
  }

  playKick() {
    this._noise(0.12, 950, 'lowpass', 0.5);
    this._tone('sawtooth', 220, 48, 0.16, 0.42);
  }

  playBlock() {
    this._tone('square', 320, 180, 0.07, 0.24);
    this._noise(0.05, 2200, 'bandpass', 0.2);
  }

  playBounce(intensity = 1) {
    const f = 190 + Math.min(260, intensity * 90);
    this._tone('sine', f, f * 1.9, 0.11, 0.32);
    this._tone('triangle', f * 0.6, f * 0.9, 0.09, 0.2);
  }

  playPuckHit(speed = 10) {
    const f = 600 + Math.min(1100, speed * 38);
    this._tone('triangle', f, f * 0.55, 0.055, 0.3);
    this._noise(0.035, 3400, 'highpass', 0.22);
  }

  playGoal() {
    this._tone('sawtooth', 260, 260, 0.45, 0.28, 0);
    this._tone('sawtooth', 390, 390, 0.45, 0.24, 0);
    this._tone('square', 520, 780, 0.35, 0.22, 0.1);
  }

  playGunshot() {
    this._noise(0.24, 1500, 'lowpass', 0.65);
    this._tone('sawtooth', 420, 40, 0.22, 0.45);
  }

  playFakeout() {
    this._tone('triangle', 620, 420, 0.1, 0.22);
    this._tone('triangle', 420, 520, 0.08, 0.18, 0.09);
  }

  playJump() {
    this._tone('sine', 240, 540, 0.1, 0.22);
  }

  playDash() {
    this._noise(0.09, 1800, 'bandpass', 0.26);
    this._tone('sawtooth', 440, 760, 0.08, 0.18);
  }

  playSplash() {
    this._noise(0.32, 950, 'bandpass', 0.48);
    this._tone('sine', 300, 90, 0.22, 0.26);
  }

  playExplosion() {
    this._noise(0.36, 480, 'lowpass', 0.65);
    this._tone('sawtooth', 140, 32, 0.34, 0.45);
  }

  playTick() {
    this._tone('square', 960, 720, 0.04, 0.16);
  }

  playCrownGrab() {
    this._tone('triangle', 660, 990, 0.09, 0.24);
    this._tone('triangle', 990, 1320, 0.12, 0.22, 0.06);
  }

  playEmote() {
    this._tone('square', 520, 780, 0.07, 0.18);
    this._tone('square', 780, 1040, 0.09, 0.16, 0.06);
  }

  handleGameEvents(events) {
    for (const ev of events) {
      switch (ev.type) {
        case 'slap': this.playSlap(false); break;
        case 'bigSlap': this.playSlap(true); break;
        case 'whoosh': this.playWhoosh(); break;
        case 'feint': this.playFeint(); break;
        case 'clang': this.playClang(); break;
        case 'stab': this.playStab(); break;
        case 'punch': this.playPunch(); break;
        case 'kick': this.playKick(); break;
        case 'block': this.playBlock(); break;
        case 'bounce': this.playBounce(ev.power || 1); break;
        case 'puck': this.playPuckHit(ev.speed || 12); break;
        case 'goal': this.playGoal(); break;
        case 'gunshot': this.playGunshot(); break;
        case 'fakeout': this.playFakeout(); break;
        case 'jump': this.playJump(); break;
        case 'dash': this.playDash(); break;
        case 'splash': this.playSplash(); break;
        case 'boom': this.playExplosion(); break;
        case 'tick': this.playTick(); break;
        case 'crown': this.playCrownGrab(); break;
        case 'go': this.playGo(); break;
        case 'win': this.playWinFanfare(); break;
        case 'click': this.playClick(); break;
        default: break;
      }
    }
  }
}

export const sound = new SoundEngine();
