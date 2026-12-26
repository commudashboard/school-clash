// ระบบเสียงเอฟเฟกต์ WebAudio สังเคราะห์ล้วน (พอร์ตจาก js/sfx.js เดิม + เพิ่มเสียงการ์ด/Dash/Cut-in)
// แยกขาดจาก Renderer และมีระบบ Voice Throttling ป้องกันเสียงแตกตอนคอมโบรัว

export type SfxName =
  | 'slash1'
  | 'slash2'
  | 'slash3'
  | 'whiff'
  | 'hitFlesh'
  | 'hitMetal'
  | 'hitHeavy'
  | 'punch'
  | 'dash'
  | 'traceArm'
  | 'traceFire'
  | 'interrupt'
  | 'breaker'
  | 'speakerHit'
  | 'speakerBreak'
  | 'radioChime'
  | 'pickup'
  | 'equip'
  | 'levelUp'
  | 'card'
  | 'lightning'
  | 'cyclone'
  | 'blaze'
  | 'shield'
  | 'cutin'
  | 'overdrive'
  | 'hurt'
  | 'ko'
  | 'heal'
  | 'telegraph'
  | 'bossRail'
  | 'victory'
  | 'defeat'
  | 'click'
  | 'denied'
  | 'relaySwitch'
  | 'relayPulse';

export type BgmMode = 'none' | 'safe' | 'combat' | 'boss' | 'relay';

interface GlideRecipe {
  kind: 'glide' | 'noise';
  wave?: OscillatorType;
  filterType?: BiquadFilterType;
  filterHz?: number;
  q?: number;
  startHz: number;
  endHz: number;
  ms: number;
  gain: number;
  group: 'hit' | 'fx' | 'ui' | 'result';
  cooldownMs: number;
}

interface NotesRecipe {
  kind: 'notes';
  wave: OscillatorType;
  notes: readonly number[];
  ms: number;
  gain: number;
  group: 'hit' | 'fx' | 'ui' | 'result';
  cooldownMs: number;
}

type SfxRecipe = GlideRecipe | NotesRecipe;

const STORAGE_KEY = 'nf_sfx_muted';
const MASTER_GAIN = 0.62;
const MAX_VOICES = 10;

const RECIPES: Record<SfxName, SfxRecipe> = {
  slash1: { kind: 'noise', filterType: 'bandpass', q: 1.2, startHz: 2600, endHz: 620, ms: 95, gain: 0.16, group: 'hit', cooldownMs: 55 },
  slash2: { kind: 'noise', filterType: 'bandpass', q: 1.1, startHz: 3100, endHz: 520, ms: 105, gain: 0.18, group: 'hit', cooldownMs: 55 },
  slash3: { kind: 'glide', wave: 'sawtooth', filterType: 'lowpass', filterHz: 1900, startHz: 420, endHz: 65, ms: 165, gain: 0.20, group: 'hit', cooldownMs: 70 },
  whiff: { kind: 'noise', filterType: 'bandpass', q: 1.8, startHz: 1700, endHz: 420, ms: 90, gain: 0.11, group: 'hit', cooldownMs: 55 },
  hitFlesh: { kind: 'glide', wave: 'triangle', filterType: 'lowpass', filterHz: 950, startHz: 210, endHz: 54, ms: 90, gain: 0.22, group: 'hit', cooldownMs: 45 },
  hitMetal: { kind: 'notes', wave: 'square', notes: [1320, 990, 1760], ms: 110, gain: 0.10, group: 'hit', cooldownMs: 50 },
  hitHeavy: { kind: 'glide', wave: 'sawtooth', filterType: 'lowpass', filterHz: 1200, startHz: 260, endHz: 44, ms: 170, gain: 0.25, group: 'hit', cooldownMs: 65 },
  punch: { kind: 'glide', wave: 'sine', startHz: 160, endHz: 48, ms: 85, gain: 0.22, group: 'hit', cooldownMs: 55 },
  dash: { kind: 'noise', filterType: 'highpass', q: 0.7, startHz: 1800, endHz: 320, ms: 120, gain: 0.13, group: 'fx', cooldownMs: 80 },
  traceArm: { kind: 'notes', wave: 'sine', notes: [660, 880, 1320], ms: 160, gain: 0.11, group: 'fx', cooldownMs: 90 },
  traceFire: { kind: 'glide', wave: 'triangle', filterType: 'bandpass', filterHz: 1100, startHz: 920, endHz: 180, ms: 210, gain: 0.22, group: 'fx', cooldownMs: 90 },
  interrupt: { kind: 'notes', wave: 'sawtooth', notes: [880, 1174.66, 659.25], ms: 140, gain: 0.13, group: 'fx', cooldownMs: 80 },
  breaker: { kind: 'notes', wave: 'square', notes: [180, 440, 660], ms: 190, gain: 0.15, group: 'fx', cooldownMs: 150 },
  speakerHit: { kind: 'notes', wave: 'sawtooth', notes: [520, 310], ms: 110, gain: 0.13, group: 'hit', cooldownMs: 60 },
  speakerBreak: { kind: 'glide', wave: 'sawtooth', filterType: 'lowpass', filterHz: 1600, startHz: 780, endHz: 60, ms: 320, gain: 0.20, group: 'fx', cooldownMs: 120 },
  radioChime: { kind: 'notes', wave: 'sine', notes: [523.25, 659.25, 783.99, 659.25], ms: 460, gain: 0.10, group: 'result', cooldownMs: 250 },
  pickup: { kind: 'notes', wave: 'triangle', notes: [587.33, 880], ms: 110, gain: 0.12, group: 'ui', cooldownMs: 45 },
  equip: { kind: 'notes', wave: 'triangle', notes: [440, 554.37, 659.25], ms: 130, gain: 0.12, group: 'ui', cooldownMs: 60 },
  levelUp: { kind: 'notes', wave: 'triangle', notes: [440, 554.37, 659.25, 880, 1108.73], ms: 440, gain: 0.15, group: 'result', cooldownMs: 250 },
  card: { kind: 'notes', wave: 'triangle', notes: [523.25, 783.99], ms: 90, gain: 0.12, group: 'ui', cooldownMs: 55 },
  lightning: { kind: 'notes', wave: 'sawtooth', notes: [1240, 880, 1480, 660], ms: 170, gain: 0.08, group: 'fx', cooldownMs: 85 },
  cyclone: { kind: 'noise', filterType: 'bandpass', q: 0.9, startHz: 1800, endHz: 260, ms: 230, gain: 0.17, group: 'fx', cooldownMs: 100 },
  blaze: { kind: 'glide', wave: 'sawtooth', filterType: 'lowpass', filterHz: 1400, startHz: 320, endHz: 90, ms: 210, gain: 0.14, group: 'fx', cooldownMs: 90 },
  shield: { kind: 'notes', wave: 'sine', notes: [440, 659.25, 880], ms: 170, gain: 0.13, group: 'fx', cooldownMs: 90 },
  cutin: { kind: 'notes', wave: 'sawtooth', notes: [293.66, 440, 587.33, 880, 1174.66], ms: 340, gain: 0.12, group: 'result', cooldownMs: 250 },
  overdrive: { kind: 'glide', wave: 'sawtooth', filterType: 'lowpass', filterHz: 2400, startHz: 680, endHz: 42, ms: 480, gain: 0.24, group: 'result', cooldownMs: 250 },
  hurt: { kind: 'glide', wave: 'square', filterType: 'lowpass', filterHz: 900, startHz: 190, endHz: 64, ms: 130, gain: 0.13, group: 'hit', cooldownMs: 90 },
  ko: { kind: 'glide', wave: 'triangle', startHz: 340, endHz: 68, ms: 220, gain: 0.16, group: 'fx', cooldownMs: 80 },
  heal: { kind: 'notes', wave: 'sine', notes: [523.25, 659.25, 783.99, 1046.5], ms: 220, gain: 0.11, group: 'fx', cooldownMs: 100 },
  telegraph: { kind: 'notes', wave: 'sawtooth', notes: [330, 293.66], ms: 150, gain: 0.09, group: 'fx', cooldownMs: 150 },
  bossRail: { kind: 'glide', wave: 'sawtooth', filterType: 'lowpass', filterHz: 1400, startHz: 180, endHz: 48, ms: 420, gain: 0.24, group: 'result', cooldownMs: 200 },
  victory: { kind: 'notes', wave: 'triangle', notes: [523.25, 659.25, 783.99, 1046.5], ms: 520, gain: 0.14, group: 'result', cooldownMs: 200 },
  defeat: { kind: 'notes', wave: 'triangle', notes: [392, 329.63, 261.63, 196], ms: 540, gain: 0.13, group: 'result', cooldownMs: 200 },
  click: { kind: 'glide', wave: 'sine', startHz: 1050, endHz: 640, ms: 28, gain: 0.08, group: 'ui', cooldownMs: 35 },
  denied: { kind: 'notes', wave: 'triangle', notes: [220, 146.83], ms: 140, gain: 0.12, group: 'ui', cooldownMs: 90 },
  relaySwitch: { kind: 'notes', wave: 'square', notes: [260, 520, 780], ms: 180, gain: 0.14, group: 'fx', cooldownMs: 120 },
  relayPulse: { kind: 'glide', wave: 'triangle', filterType: 'bandpass', filterHz: 950, startHz: 680, endHz: 95, ms: 210, gain: 0.20, group: 'fx', cooldownMs: 90 }
};

interface BgmPattern {
  stepMs: number;
  wave: OscillatorType;
  filterHz: number;
  notes: readonly number[];
  noteDur: number;
  noteGain: number;
  rainGain: number;
  accentEvery: number;
  accentRatio: number;
}

const BGM_PATTERNS: Record<Exclude<BgmMode, 'none'>, BgmPattern> = {
  safe: {
    stepMs: 760,
    wave: 'triangle',
    filterHz: 780,
    notes: [146.83, 220.0, 349.23, 329.63, 261.63, 196.0, 220.0, 174.61],
    noteDur: 0.64,
    noteGain: 0.065,
    rainGain: 0.026,
    accentEvery: 4,
    accentRatio: 1.5
  },
  combat: {
    stepMs: 380,
    wave: 'sawtooth',
    filterHz: 620,
    notes: [73.42, 73.42, 87.31, 98.0, 110.0, 98.0, 87.31, 82.41],
    noteDur: 0.28,
    noteGain: 0.058,
    rainGain: 0.022,
    accentEvery: 4,
    accentRatio: 2.0
  },
  boss: {
    stepMs: 240,
    wave: 'sawtooth',
    filterHz: 860,
    notes: [73.42, 77.78, 73.42, 55.0, 58.27, 55.0, 49.0, 55.0],
    noteDur: 0.19,
    noteGain: 0.072,
    rainGain: 0.014,
    accentEvery: 4,
    accentRatio: 2.0
  },
  relay: {
    stepMs: 220,
    wave: 'triangle',
    filterHz: 1120,
    notes: [82.41, 98.0, 110.0, 123.47, 146.83, 123.47, 110.0, 98.0],
    noteDur: 0.17,
    noteGain: 0.068,
    rainGain: 0.012,
    accentEvery: 2,
    accentRatio: 2.0
  }
};

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(1, Math.floor(sr * 0.3));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  let s = 0x5f3759df;
  for (let i = 0; i < len; i++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    data[i] = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  }
  return buf;
}

function createAmbientRainBuffer(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(1, Math.floor(sr * 2.0));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  let s = 0x13579bdf;
  let last = 0;
  for (let i = 0; i < len; i++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const white = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
    // กรองเป็นเสียงลม-ฝนตกพรำยามค่ำนุ่มๆ ไม่บาดหู
    last = (last + 0.06 * white) / 1.06;
    data[i] = Math.max(-1, Math.min(1, last * 2.4));
  }
  return buf;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastPlayed = new Map<SfxName, number>();
  private activeCount = 0;
  private bgmMode: BgmMode = 'none';
  private bgmStep = 0;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    try {
      this.muted = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0.0001 : MASTER_GAIN;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = createNoiseBuffer(this.ctx);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.42;
      this.bgmGain.connect(this.masterGain);

      // เสียงบรรยากาศลานวิทยุหลังฝนตก (ลูปเบาๆ ผ่านฟิลเตอร์ Lowpass)
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.value = 440;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0001;
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = createAmbientRainBuffer(this.ctx);
      rainSrc.loop = true;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.bgmGain);
      rainSrc.start();
      this.rainSource = rainSrc;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncBgmLoop();
  }

  public getBgmMode(): BgmMode {
    return this.bgmMode;
  }

  public setBgmMode(mode: BgmMode): void {
    if (mode === this.bgmMode) return;
    this.bgmMode = mode;
    this.bgmStep = 0;
    this.syncBgmLoop();
  }

  private syncBgmLoop(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (!this.ctx || !this.bgmGain) return;

    if (this.bgmMode === 'none') {
      if (this.rainGain) {
        this.rainGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
      }
      return;
    }

    const pat = BGM_PATTERNS[this.bgmMode];
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(pat.rainGain, this.ctx.currentTime, 0.35);
    }

    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx || !this.bgmGain || this.ctx.state !== 'running') return;
      if (this.bgmMode === 'none') return;
      const p = BGM_PATTERNS[this.bgmMode];
      const hz = p.notes[this.bgmStep % p.notes.length];
      const isAccent = this.bgmStep % p.accentEvery === 0;
      this.bgmStep = (this.bgmStep + 1) % 64;

      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const flt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = p.wave;
      osc.frequency.setValueAtTime(hz, t0);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(p.filterHz, t0);

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(p.noteGain, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.noteDur);

      osc.connect(flt);
      flt.connect(g);
      g.connect(this.bgmGain);
      osc.start(t0);
      osc.stop(t0 + p.noteDur + 0.02);

      if (isAccent) {
        const chime = this.ctx.createOscillator();
        const cg = this.ctx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(hz * p.accentRatio, t0);
        cg.gain.setValueAtTime(0.0001, t0);
        cg.gain.exponentialRampToValueAtTime(p.noteGain * 0.45, t0 + 0.015);
        cg.gain.exponentialRampToValueAtTime(0.0001, t0 + p.noteDur * 0.9);
        chime.connect(cg);
        cg.connect(this.bgmGain);
        chime.start(t0);
        chime.stop(t0 + p.noteDur + 0.02);
      }
    }, pat.stepMs);
  }

  public dispose(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    try {
      this.rainSource?.stop();
    } catch {
      // ignore
    }
    this.rainSource = null;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // ข้ามหากเบราว์เซอร์บล็อก localStorage
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : MASTER_GAIN, this.ctx.currentTime, 0.01);
    }
    return this.muted;
  }

  public play(name: SfxName): boolean {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return false;
    const recipe = RECIPES[name];
    if (!recipe) return false;

    const now = performance.now();
    const prev = this.lastPlayed.get(name) ?? -9999;
    if (now - prev < recipe.cooldownMs) return false;
    if (this.activeCount >= MAX_VOICES && recipe.group !== 'result') return false;

    this.lastPlayed.set(name, now);
    this.activeCount += 1;

    const t0 = this.ctx.currentTime;
    const dur = recipe.ms / 1000;

    if (recipe.kind === 'notes') {
      const step = dur / recipe.notes.length;
      recipe.notes.forEach((hz, i) => {
        if (!this.ctx || !this.masterGain) return;
        const nt = t0 + i * step;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = recipe.wave;
        osc.frequency.setValueAtTime(hz, nt);
        g.gain.setValueAtTime(0.0001, nt);
        g.gain.exponentialRampToValueAtTime(recipe.gain, nt + Math.min(0.004, step * 0.3));
        g.gain.exponentialRampToValueAtTime(0.0001, nt + step);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(nt);
        osc.stop(nt + step + 0.01);
        if (i === recipe.notes.length - 1) {
          osc.onended = () => { this.activeCount = Math.max(0, this.activeCount - 1); };
        }
      });
    } else {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(recipe.gain, t0 + Math.min(0.004, dur * 0.35));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      g.connect(this.masterGain);

      let src: AudioScheduledSourceNode;
      if (recipe.kind === 'noise' && this.noiseBuffer) {
        const bsrc = this.ctx.createBufferSource();
        bsrc.buffer = this.noiseBuffer;
        const flt = this.ctx.createBiquadFilter();
        flt.type = recipe.filterType ?? 'bandpass';
        flt.Q.value = recipe.q ?? 1.0;
        flt.frequency.setValueAtTime(recipe.startHz, t0);
        flt.frequency.exponentialRampToValueAtTime(Math.max(20, recipe.endHz), t0 + dur);
        bsrc.connect(flt);
        flt.connect(g);
        src = bsrc;
      } else {
        const osc = this.ctx.createOscillator();
        osc.type = recipe.wave ?? 'sine';
        osc.frequency.setValueAtTime(recipe.startHz, t0);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, recipe.endHz), t0 + dur);
        if (recipe.filterType) {
          const flt = this.ctx.createBiquadFilter();
          flt.type = recipe.filterType;
          flt.frequency.setValueAtTime(recipe.filterHz ?? 1600, t0);
          osc.connect(flt);
          flt.connect(g);
        } else {
          osc.connect(g);
        }
        src = osc;
      }
      src.start(t0);
      src.stop(t0 + dur + 0.01);
      src.onended = () => { this.activeCount = Math.max(0, this.activeCount - 1); };
    }

    return true;
  }
}

export const sfx = new SoundEngine();
