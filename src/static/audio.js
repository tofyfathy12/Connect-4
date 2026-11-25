const CHORDS = [
  [146.83, 220.0, 277.18, 329.63], // Dmaj7 (D3, A3, C#4, E4)
  [123.47, 185.0, 220.0, 293.66],  // Bm7   (B2, F#3, A3, D4)
  [98.0, 146.83, 220.0, 246.94],   // Gmaj9 (G2, D3, A3, B3)
  [110.0, 164.81, 220.0, 277.18],  // A6    (A2, E3, A3, C#4)
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.muted = false;
    this.musicRunning = false;
    this.chordIndex = 0;
    this.chordTimer = null;
    this.activePadNodes = [];
  }

  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.22;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.45;
    this.sfxGain.connect(this.masterGain);

    return true;
  }

  unlockAndStartMusic() {
    if (!this._ensureContext()) return;
    if (!this.musicRunning && !this.muted) {
      this._startAmbientLoop();
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.06);
    }
    if (!this.muted) {
      this.unlockAndStartMusic();
    }
    return this.muted;
  }

  _startAmbientLoop() {
    if (!this.ctx || this.musicRunning) return;
    this.musicRunning = true;

    // Shared lowpass + gentle stereo-like feedback delay for spacey wash
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = "lowpass";
    this.padFilter.frequency.value = 680;
    this.padFilter.Q.value = 0.7;

    const delay = this.ctx.createDelay(1.0);
    delay.delayTime.value = 0.42;
    const feedback = this.ctx.createGain();
    feedback.gain.value = 0.36;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.35;

    this.padFilter.connect(this.musicGain);
    this.padFilter.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(this.musicGain);

    // Slow LFO breathing on filter cutoff
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain);
    lfoGain.connect(this.padFilter.frequency);
    lfo.start();

    this._scheduleNextChord();
  }

  _scheduleNextChord() {
    if (!this.ctx || !this.musicRunning) return;

    const freqs = CHORDS[this.chordIndex % CHORDS.length];
    this.chordIndex += 1;

    const now = this.ctx.currentTime;
    const duration = 7.5;

    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const voiceGain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      sub.type = "triangle";
      sub.frequency.setValueAtTime(freq * 1.003, now);

      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(0.11, now + 2.2);
      voiceGain.gain.setValueAtTime(0.11, now + duration - 2.4);
      voiceGain.gain.linearRampToValueAtTime(0.0001, now + duration);

      osc.connect(voiceGain);
      sub.connect(voiceGain);
      voiceGain.connect(this.padFilter);

      osc.start(now);
      sub.start(now);
      osc.stop(now + duration + 0.1);
      sub.stop(now + duration + 0.1);
    }

    this.chordTimer = setTimeout(() => {
      this._scheduleNextChord();
    }, (duration - 1.8) * 1000);
  }

  playHoverTick() {
    if (this.muted || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.035);

    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playDiscLand({ isBounce = false, isAI = false } = {}) {
    if (this.muted || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const startFreq = isAI ? 240 : 290;
    const endFreq = isAI ? 95 : 115;
    const peak = isBounce ? 0.1 : 0.28;
    const decay = isBounce ? 0.065 : 0.11;

    osc.type = "triangle";
    osc.frequency.setValueAtTime(isBounce ? startFreq * 1.15 : startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + decay);

    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + decay + 0.01);
  }

  playConnectFour() {
    if (this.muted || !this._ensureContext()) return;
    const notes = [587.33, 739.99, 880.0, 1174.66]; // D5, F#5, A5, D6
    const now = this.ctx.currentTime;

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  playNewGame() {
    if (this.muted || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(293.66, now);
    osc.frequency.exponentialRampToValueAtTime(440.0, now + 0.22);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playGameEnd(outcome) {
    if (this.muted || !this._ensureContext()) return;
    const notes =
      outcome === "win"
        ? [440.0, 554.37, 659.25, 880.0] // A major rising
        : outcome === "draw"
        ? [392.0, 493.88, 587.33] // G major calm
        : [392.0, 349.23, 293.66]; // gentle descending resolution
    const now = this.ctx.currentTime;

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }
}
