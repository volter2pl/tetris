import type { GameEvent } from "@/lib/audio/events";

const midi = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

// A minor pentatonic, for clear arpeggios.
const PENTATONIC = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88];

// Am9 – Fmaj7 – Cadd9 – G6, voiced softly.
const PROGRESSION = [
  [45, 57, 60, 64, 71],
  [41, 57, 60, 64, 69],
  [48, 55, 62, 64, 67],
  [43, 55, 59, 62, 64],
];
const CHORD_SECONDS = 7;

class Soundscape {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private noise: AudioBuffer | null = null;
  private chordIndex = 0;
  private nextChordAt = 0;
  private scheduler: number | null = null;
  private sleepTimer: number | null = null;
  muted = false;

  async arm() {
    if (!this.ctx) {
      const W = window as Window & { webkitAudioContext?: typeof AudioContext };
      const Ctx = window.AudioContext || W.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;
      document.addEventListener("visibilitychange", () => this.sleepOrWake());

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      const master = ctx.createGain();
      master.gain.value = 1.4;
      compressor.connect(master).connect(ctx.destination);

      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this.impulse(3.2, 2.6);
      const wet = ctx.createGain();
      wet.gain.value = 0.55;
      this.reverb.connect(wet).connect(compressor);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.5;
      this.sfxBus.connect(compressor);
      this.sfxBus.connect(this.reverb);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicBus.connect(compressor);
      this.musicBus.connect(this.reverb);

      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (!this.muted && this.ctx.state !== "running") await this.ctx.resume();
    this.setMuted(this.muted);
    if (this.scheduler === null) {
      this.nextChordAt = this.ctx.currentTime + 0.1;
      this.scheduler = window.setInterval(() => this.schedulePad(), 250);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (!this.ctx || !this.musicBus || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(muted ? 0 : 0.6, t, 0.6);
    this.sfxBus.gain.setTargetAtTime(muted ? 0 : 1, t, 0.05);
    this.sleepOrWake();
  }

  /** Muted or in the background nobody hears the sound, yet it would still be computed: suspend it. */
  private sleepOrWake() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.sleepTimer !== null) window.clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    // The browser may refuse either call; the next tap on a button that arms the sound tries again.
    if (document.hidden) void ctx.suspend().catch(() => {});
    else if (!this.muted) void ctx.resume().catch(() => {});
    // Let the music fade out first.
    else this.sleepTimer = window.setTimeout(() => void ctx.suspend().catch(() => {}), 3000);
  }

  handle(event: GameEvent) {
    if (!this.ctx || this.muted) return;
    switch (event.type) {
      case "move":
        this.blip(1400, 900, 0.028, 0.05, "sine");
        break;
      case "rotate":
        this.blip(780, 1180, 0.06, 0.07, "triangle");
        break;
      case "hold":
        this.sweep(300, 2400, 0.22, 0.09);
        break;
      case "lock":
        this.thump(150, 0.12, 0.22);
        break;
      case "hardDrop":
        this.sweep(3000, 300, 0.14, 0.12);
        this.thump(110, 0.22, 0.4);
        break;
      case "clear":
        this.clearChime(event.rows, event.combo);
        break;
      case "levelUp":
        [0, 2, 4, 7].forEach((step, i) => this.bell(PENTATONIC[step + 3], 0.12 + i * 0.09, 0.12));
        break;
      case "windClear":
        this.wind(1.9);
        break;
      case "merge":
        this.mergeChime(event.exp, event.chain);
        break;
      case "coins":
        [88, 93].forEach((note, i) => this.bell(note, 0.1 + i * 0.07, 0.07, 0.6));
        break;
      case "smash":
        this.thump(190, 0.25, 0.5);
        this.sweep(5000, 500, 0.3, 0.16);
        break;
      case "swap":
        this.sweep(400, 2600, 0.24, 0.1);
        break;
      case "undo":
        // The swap's sound backwards.
        this.sweep(2600, 400, 0.24, 0.1);
        break;
      case "denied":
        this.blip(220, 160, 0.12, 0.09, "triangle");
        break;
      case "gameOver":
        [9, 7, 4, 2, 0].forEach((step, i) => this.bell(PENTATONIC[step] - 12, i * 0.18, 0.14, 2.4));
        break;
      default:
        break;
    }
  }

  private impulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
    return buffer;
  }

  private schedulePad() {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus || ctx.state !== "running") return;
    while (this.nextChordAt < ctx.currentTime + 1) {
      this.padChord(PROGRESSION[this.chordIndex % PROGRESSION.length], this.nextChordAt);
      this.chordIndex += 1;
      this.nextChordAt += CHORD_SECONDS;
    }
  }

  private padChord(notes: number[], start: number) {
    const ctx = this.ctx!;
    const end = start + CHORD_SECONDS + 3;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(500, start);
    filter.frequency.linearRampToValueAtTime(1500, start + CHORD_SECONDS * 0.5);
    filter.frequency.linearRampToValueAtTime(600, end);
    filter.connect(this.musicBus!);
    notes.forEach((note, i) => {
      [-6, 6].forEach((detune) => {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? "sine" : "triangle";
        osc.frequency.value = midi(note);
        osc.detune.value = detune;
        const gain = ctx.createGain();
        const level = (i === 0 ? 0.09 : 0.035) / 2;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(level, start + 2.5);
        gain.gain.setValueAtTime(level, start + CHORD_SECONDS);
        gain.gain.linearRampToValueAtTime(0, end);
        osc.connect(gain).connect(filter);
        osc.start(start);
        osc.stop(end + 0.1);
      });
    });
  }

  private blip(from: number, to: number, duration: number, level: number, type: OscillatorType) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private thump(freq: number, duration: number, level: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private sweep(from: number, to: number, duration: number, level: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + duration * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(this.sfxBus!);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  private bell(note: number, delay: number, level: number, length = 1.4) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    [1, 2.01, 3.98].forEach((ratio, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = midi(note) * ratio;
      const gain = ctx.createGain();
      const amp = level / (1 + i * 2.2);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(amp, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length / (1 + i));
      osc.connect(gain).connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + length + 0.05);
    });
  }

  /**
   * A gust of wind: looped noise through a wide band that swells and wavers, a thin whistle riding
   * on top, both drifting from left to right with the dissolving blocks.
   */
  private wind(duration: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const end = t + duration;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.6, t);
    pan.pan.linearRampToValueAtTime(0.7, end);
    pan.connect(this.sfxBus!);

    const layer = (q: number, freqs: number[], level: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      // Start each layer at a different spot in the buffer, so they do not move in lockstep.
      const offset = Math.random() * 0.9;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = q;
      // Gusts: the band glides through a few random-ish waypoints.
      filter.frequency.setValueAtTime(freqs[0], t);
      freqs.slice(1).forEach((f, i) => filter.frequency.exponentialRampToValueAtTime(f, t + ((i + 1) / (freqs.length - 1)) * duration));
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level, t + duration * 0.25);
      gain.gain.setValueAtTime(level, t + duration * 0.45);
      gain.gain.exponentialRampToValueAtTime(level * 0.6, t + duration * 0.6);
      gain.gain.exponentialRampToValueAtTime(level * 0.9, t + duration * 0.7);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      src.connect(filter).connect(gain).connect(pan);
      src.start(t, offset);
      src.stop(end + 0.05);
    };

    const jitter = () => 0.85 + Math.random() * 0.3;
    layer(0.7, [260, 700 * jitter(), 420 * jitter(), 900 * jitter(), 300], 0.22);
    layer(9, [900, 1600 * jitter(), 1250 * jitter(), 1900 * jitter(), 1100], 0.035);
  }

  /** Bigger numbers ring lower and longer; every step of a chain climbs the scale. */
  private mergeChime(exp: number, chain: number) {
    const step = Math.min(PENTATONIC.length - 3, (exp % 4) + (chain - 1) * 2);
    this.bell(PENTATONIC[step], 0, 0.12, 0.9);
    this.bell(PENTATONIC[step + 2], 0.05, 0.09, 1.1);
    if (exp >= 7) this.bell(PENTATONIC[step] - 12, 0, 0.12, 2);
  }

  private clearChime(rows: number, combo: number) {
    const base = Math.min(4, combo - 1);
    const steps = rows === 4 ? [0, 2, 4, 5, 7, 9] : Array.from({ length: rows + 1 }, (_, i) => i * 2);
    steps.forEach((step, i) => {
      const idx = Math.min(PENTATONIC.length - 1, step + base);
      this.bell(PENTATONIC[idx], i * (rows === 4 ? 0.06 : 0.075), rows === 4 ? 0.16 : 0.12);
    });
    if (rows === 4) {
      this.sweep(400, 6000, 0.9, 0.08);
      this.bell(PENTATONIC[0] - 12, 0, 0.18, 3);
    }
  }
}

let singleton: Soundscape | null = null;

export const getSoundscape = () => {
  if (typeof window === "undefined") return null;
  singleton ??= new Soundscape();
  return singleton;
};
