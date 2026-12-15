/**
 * Score -> stereo buffers. Built-in electronic/acoustic synths and 3 drum kits run on the
 * prebuilt Rust `vt-lite-core` engine; Studio instruments require `visualtonestudio`
 * (plugged in via `instruments`, `processTrack`, and `processMaster`).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { compile, type CompiledNote, type CompiledScore, type CompiledTrack, type Issue, type LevelPoint } from './compile.js';
import { dbToGain, gainToDb, OnePole, rng, Svf } from './dsp.js';
import { applyElectronic3DStage, applyTransauralConcertStage, hall, limit, placeOnSpacedAbStage, reverb } from './effects.js';
import { INSTRUMENTS, type InstrumentInfo } from './instruments.js';
import { LITE_STRIP_DEFAULTS, isDrumKitVoice, rustCore, rustLiteInstrument, rustStudioInstrument } from './rust-core.js';
import { renderTrackNotesWithPhysics } from './resonance.js';
import type { Score, Track } from './schema.js';
import { renderSfx } from './sfx.js';
import { getVoiceEngine } from './voices.js';
import { type DecodedWav, decodeWav } from './wav.js';

export type Stereo = [Float32Array, Float32Array];

export interface NoteContext {
  sampleRate: number;
  rand: () => number;
  track: Track;
  brightness: number;
  /** The track's dynamics curve in seconds, empty when it has none. */
  dynamics: LevelPoint[];
}

export interface Instrument {
  /** Mono or stereo buffer starting at note-on, including the release tail. */
  renderNote(note: CompiledTrack['notes'][number], midi: number, ctx: NoteContext): Float32Array | Stereo;
  tail?: number;
}

export type InstrumentResolver = (track: Track) => Instrument | undefined;

export interface ClipBuffer {
  sampleRate: number;
  channels: Float32Array[];
}

export interface RenderOptions {
  instruments?: InstrumentResolver;
  /** Base directory for clip paths. */
  baseDir?: string;
  /** In-memory clips. Keys match `src` in the score, so nothing is read from disk. */
  clips?: Record<string, ClipBuffer>;
  loadClip?: (path: string) => DecodedWav;
  /** Apply built-in Rust channel strip on electronic/drum note tracks (default `true`). */
  trackStrip?: boolean;
  /** Apply built-in Rust electronic glue/saturation master when electronic/drum tracks play (default `true`). */
  masterStrip?: boolean;
  /** Runs on each track after gain and pan, before ducking and the vocal dip. */
  processTrack?: (track: Track, audio: Stereo, sampleRate: number) => void;
  /** Runs on the summed mix, before loudness match and limiting. */
  processMaster?: (mix: Stereo, sampleRate: number) => void;
  /**
   * Per-track level after ducking, one value per sample, same clock as `left`.
   * Omitted, the render does not build them.
   */
  envelopes?: boolean;
}

export interface TrackEnvelope {
  id: string;
  role: 'music' | 'sfx' | 'voice';
  /** Linear amplitude after ducking and the loudness-match gain. Not peak-normalized. */
  level: Float32Array;
}

export interface RenderResult {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  report: {
    /** Length of the returned buffers, seconds. */
    duration: number;
    /** End of the written music, before release tails. */
    contentDuration: number;
    peakDb: number;
    loudnessDb: number;
    /** How many dB the limiter took off the loudest peak. */
    limiterDb: number;
    issues: Issue[];
  };
  /** Present when `envelopes: true`. One entry per track, including silent tracks. */
  envelopes?: TrackEnvelope[];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The built-in Lite instrument for a track (registered procedural/plugin voices + Rust Electronic HN + Studio Drum OLA). */
export function liteInstrument(track: Track, notes: readonly CompiledNote[] = []): Instrument {
  const info: InstrumentInfo | undefined = track.instrument ? INSTRUMENTS[track.instrument] : undefined;
  if (!info) throw new Error(`track ${track.id}: unknown instrument "${track.instrument ?? ''}"`);
  const plugin = track.instrument ? getVoiceEngine(track.instrument, track, notes) : undefined;
  if (plugin) return plugin;
  if (info.kind === 'sampled') {
    const studio = rustStudioInstrument(track);
    if (studio) return studio;
    throw new Error(
      `track ${track.id}: "${track.instrument}" requires the native Rust binary + studio.vtpak (or visualtonestudio); WASM fallback supports the 47 Lite voices only`,
    );
  }
  const inst = rustLiteInstrument(track, notes);
  if (!inst) throw new Error(`track ${track.id}: unsupported instrument "${track.instrument}"`);
  return inst;
}

function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const n = Math.max(0, Math.floor((x.length * to) / from));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i * from) / to;
    const j = Math.floor(p);
    out[i] = x[j] * (1 - (p - j)) + (x[j + 1] ?? 0) * (p - j);
  }
  return out;
}

function addPanned(dst: Stereo, src: Float32Array | Stereo, at: number, pan: number, gain = 1): void {
  const a = ((pan + 1) * Math.PI) / 4;
  const gl = Math.cos(a) * Math.SQRT2 * gain;
  const gr = Math.sin(a) * Math.SQRT2 * gain;
  const [l, r] = Array.isArray(src) ? src : [src, src];
  const end = Math.min(dst[0].length - at, l.length);
  for (let i = Math.max(0, -at); i < end; i++) {
    dst[0][at + i] += l[i] * gl;
    dst[1][at + i] += r[i] * gr;
  }
}

function addPannedSfx3D(dst: Stereo, src: Stereo, at: number, pan: number, sampleRate: number): void {
  const clampedPan = Math.max(-1, Math.min(1, pan));
  if (Math.abs(clampedPan) < 0.04 || sampleRate < 16000) {
    addPanned(dst, src, at, clampedPan);
    return;
  }
  const effAngle = ((clampedPan * 0.78 + 1) * Math.PI) / 4;
  const gl = Math.cos(effAngle) * Math.SQRT2;
  const gr = Math.sin(effAngle) * Math.SQRT2;
  const itdSamples = Math.round(Math.abs(clampedPan) * 0.00052 * sampleRate);
  const offL = clampedPan > 0 ? itdSamples : 0;
  const offR = clampedPan < 0 ? itdSamples : 0;
  const [l, r] = src;
  for (let i = 0; i < l.length; i++) {
    const iL = at + i + offL;
    const iR = at + i + offR;
    if (iL >= 0 && iL < dst[0].length) dst[0][iL] += l[i] * gl;
    if (iR >= 0 && iR < dst[1].length) dst[1][iR] += r[i] * gr;
  }
}
function dipVocal(x: Float32Array, sampleRate: number, amount: number, env: Float32Array): void {
  if (amount <= 0) return;
  const f = new Svf(sampleRate);
  for (let i = 0; i < x.length; i++) {
    const band = f.process(x[i], 2500, 0.9)[1];
    const depth = env[i];
    if (depth > 0) x[i] -= amount * depth * band;
  }
}

function envelope(x: Stereo, sampleRate: number, releaseSec: number): Float32Array {
  const atk = Math.exp(-1 / (0.005 * sampleRate));
  const rel = Math.exp(-1 / (releaseSec * sampleRate));
  const env = new Float32Array(x[0].length);
  let e = 0;
  let peak = 1e-9;
  for (let i = 0; i < env.length; i++) {
    const v = Math.max(Math.abs(x[0][i]), Math.abs(x[1][i]));
    e = v > e ? atk * e + (1 - atk) * v : rel * e + (1 - rel) * v;
    env[i] = e;
    if (e > peak) peak = e;
  }
  for (let i = 0; i < env.length; i++) env[i] = Math.min(1, env[i] / (peak * 0.5));
  return env;
}

class Biquad {
  private z1 = 0;
  private z2 = 0;
  constructor(
    private readonly b0: number,
    private readonly b1: number,
    private readonly b2: number,
    private readonly a1: number,
    private readonly a2: number,
  ) {}
  process(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

function kWeightCoeffs(sampleRate: number): { shelf: [number, number, number, number, number]; hp: [number, number, number, number, number] } {
  const fShelf = 1681.974450955533;
  const gainDb = 3.999843853973347;
  const qShelf = 0.7071752369554196;
  const kShelf = Math.tan((Math.PI * fShelf) / sampleRate);
  const vh = 10 ** (gainDb / 20);
  const vb = vh ** 0.4996667741545416;
  const aShelf = 1 + kShelf / qShelf + kShelf * kShelf;
  const shelf: [number, number, number, number, number] = [
    (vh + (vb * kShelf) / qShelf + kShelf * kShelf) / aShelf,
    (2 * (kShelf * kShelf - vh)) / aShelf,
    (vh - (vb * kShelf) / qShelf + kShelf * kShelf) / aShelf,
    (2 * (kShelf * kShelf - 1)) / aShelf,
    (1 - kShelf / qShelf + kShelf * kShelf) / aShelf,
  ];
  const fHp = 38.13547087602444;
  const qHp = 0.5003270373238773;
  const kHp = Math.tan((Math.PI * fHp) / sampleRate);
  const aHp = 1 + kHp / qHp + kHp * kHp;
  const hp: [number, number, number, number, number] = [
    1, -2, 1,
    (2 * (kHp * kHp - 1)) / aHp,
    (1 - kHp / qHp + kHp * kHp) / aHp,
  ];
  return { shelf, hp };
}

function kWeight(x: Float32Array, sampleRate: number): Float32Array {
  const { shelf, hp } = kWeightCoeffs(sampleRate);
  const pre = new Biquad(...shelf);
  const rlb = new Biquad(...hp);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = rlb.process(pre.process(x[i]));
  return out;
}

const LUFS_OFFSET = -0.691;

function powerToLufs(power: number): number {
  return power > 0 ? LUFS_OFFSET + 10 * Math.log10(power) : -120;
}

function loudness(l: Float32Array, r: Float32Array, sampleRate: number): number {
  const wl = kWeight(l, sampleRate);
  const wr = kWeight(r, sampleRate);
  const block = Math.max(1, Math.round(0.4 * sampleRate));
  const hop = Math.max(1, Math.round(0.1 * sampleRate));
  const powers: number[] = [];
  const measure = (from: number, to: number) => {
    let e = 0;
    for (let i = from; i < to; i++) e += wl[i] * wl[i] + wr[i] * wr[i];
    powers.push(e / Math.max(1, to - from));
  };
  if (wl.length < block) measure(0, wl.length);
  else for (let s = 0; s + block <= wl.length; s += hop) measure(s, s + block);
  const absolute = powers.filter((p) => powerToLufs(p) > -70);
  if (!absolute.length) return -120;
  const ungated = absolute.reduce((a, b) => a + b, 0) / absolute.length;
  const relativeGate = powerToLufs(ungated) - 10;
  const relative = absolute.filter((p) => powerToLufs(p) >= relativeGate);
  const used = relative.length ? relative : absolute;
  return powerToLufs(used.reduce((a, b) => a + b, 0) / used.length);
}

function levelFollower(x: Stereo, sampleRate: number): Float32Array {
  const atk = Math.exp(-1 / (0.005 * sampleRate));
  const rel = Math.exp(-1 / (0.08 * sampleRate));
  const env = new Float32Array(x[0].length);
  let e = 0;
  for (let i = 0; i < env.length; i++) {
    const v = Math.max(Math.abs(x[0][i]), Math.abs(x[1][i]));
    e = v > e ? atk * e + (1 - atk) * v : rel * e + (1 - rel) * v;
    env[i] = e;
  }
  return env;
}

function bandEnergy(x: Float32Array, sampleRate: number, hz: number, gate: Float32Array): number {
  const f = new Svf(sampleRate);
  let e = 0;
  let n = 0;
  for (let i = 0; i < x.length; i++) {
    const b = f.process(x[i], hz, 0.8)[1];
    if (gate[i] > 0.2) {
      e += b * b;
      n++;
    }
  }
  return n > sampleRate * 0.15 ? e / n : 0;
}

function takeClip(src: Stereo, clip: CompiledTrack['clips'][number], sampleRate: number): Stereo {
  const offset = Math.round(clip.offset * sampleRate);
  const available = Math.max(0, src[0].length - offset);
  const want = clip.duration !== undefined ? Math.max(0, Math.round(clip.duration * sampleRate)) : available;
  const out: Stereo = [new Float32Array(want), new Float32Array(want)];
  if (!want || !available) return out;
  for (let i = 0; i < want; i++) {
    let j = offset + i;
    if (j >= src[0].length) {
      if (!clip.loop) break;
      j = offset + ((i % available) + available) % available;
    }
    const left = want - i;
    const gIn = clip.fadeIn > 0 ? Math.min(1, i / (clip.fadeIn * sampleRate)) : 1;
    const gOut = clip.fadeOut > 0 ? Math.min(1, left / (clip.fadeOut * sampleRate)) : 1;
    const g = Math.min(gIn, gOut);
    out[0][i] = src[0][j] * g;
    out[1][i] = src[1][j] * g;
  }
  return out;
}

function loadScoreClips(score: Score, opts: RenderOptions): { buffers: Map<string, Stereo>; lengths: Record<string, number> } {
  const sr = score.sampleRate;
  const baseDir = opts.baseDir ?? process.cwd();
  const buffers = new Map<string, Stereo>();
  const lengths: Record<string, number> = {};
  const srcs = [...new Set(score.tracks.flatMap((t) => t.clips.map((c) => c.src)))];
  for (const src of srcs) {
    const given = opts.clips?.[src];
    let wav: ClipBuffer | DecodedWav;
    if (given) wav = given;
    else {
      const path = resolve(baseDir, src);
      try {
        wav = (opts.loadClip ?? ((p: string) => decodeWav(readFileSync(p))))(path);
      } catch (e) {
        const err = e as NodeJS.ErrnoException;
        if (err.code === 'ENOENT') {
          throw new Error(`clip "${src}" was not in render({ clips }) and was not found at ${path}`);
        }
        throw new Error(`clip "${src}": ${(e as Error).message}`);
      }
    }
    const l = resample(wav.channels[0] ?? new Float32Array(), wav.sampleRate, sr);
    const r = wav.channels[1] ? resample(wav.channels[1], wav.sampleRate, sr) : l;
    buffers.set(src, [l, r]);
    lengths[src] = l.length / sr;
  }
  return { buffers, lengths };
}

export function render(score: Score, opts: RenderOptions = {}): RenderResult {
  const { buffers: clipBuffers, lengths } = loadScoreClips(score, opts);
  const compiled: CompiledScore = compile(score, { clipLengths: lengths });
  const sr = compiled.sampleRate;
  const ACOUSTIC_LITE = new Set(['piano', 'felt-piano', 'epiano', 'organ', 'acoustic-guitar', 'upright-bass', 'marimba', 'bell']);
  const orchestral = compiled.tracks.some((t) => t.instrument && INSTRUMENTS[t.instrument]?.kind === 'sampled' && t.notes.length);
  const acousticLite = !orchestral && compiled.tracks.some((t) => t.instrument && ACOUSTIC_LITE.has(t.instrument) && t.notes.length > 0);
  const electronicPlayed = compiled.tracks.some(
    (t) => t.instrument !== undefined && Object.hasOwn(LITE_STRIP_DEFAULTS, t.instrument) && t.notes.length > 0,
  );
  const tail = compiled.fixedDuration !== undefined
    ? 0
    : Math.max(0.05, ...compiled.tracks.map((t) => t.tail), compiled.tracks.some((t) => t.space > 0.01) ? (orchestral ? 2.6 : 1.1) : 0);
  const duration = (compiled.fixedDuration ?? compiled.contentEnd) + tail;
  const n = Math.max(1, Math.ceil(duration * sr));
  const issues: Issue[] = [...compiled.issues];
  const useBuiltInStrip = opts.trackStrip !== false;
  const useBuiltInMaster = opts.masterStrip !== false;

  const musicTracksWithNotes = compiled.tracks.filter((t) => t.role === 'music' && t.notes.length > 0).length;
  const maxMusicSpace = compiled.tracks.reduce((m, t) => (t.role === 'music' ? Math.max(m, t.space) : m), 0);
  const useConcert3DStage = (orchestral || acousticLite) && musicTracksWithNotes >= 2 && maxMusicSpace >= 0.12;
  const useElectronic3DStage = !orchestral && !acousticLite && electronicPlayed && musicTracksWithNotes >= 2;
  const MONO_PUNCH_BASS = new Set(['bass', 'synth-bass', 'sub', 'acid-bass']);

  const buses = compiled.tracks.map((track): Stereo => {
    const buf: Stereo = [new Float32Array(n), new Float32Array(n)];
    const trackSeed = (compiled.seed ^ hash(track.id)) >>> 0;
    const rand = rng(trackSeed);
    const plays = track.notes.length > 0;
    const inst = plays ? (opts.instruments?.(track.source) ?? liteInstrument(track.source, track.notes)) : undefined;
    const ctx: NoteContext = { sampleRate: sr, rand, track: track.source, brightness: track.brightness, dynamics: track.dynamics };
    if (plays && inst) {
      renderTrackNotesWithPhysics(buf, track.instrument, inst, track.notes, ctx, trackSeed);
    }
    for (const e of track.sfx) {
      addPannedSfx3D(buf, renderSfx(e, sr, rand), Math.round(e.start * sr), e.pan, sr);
    }
    for (const clip of track.clips) {
      const src = clipBuffers.get(clip.src);
      if (!src) throw new Error(`track ${track.id}: missing clip "${clip.src}"`);
      const slice = takeClip(src, clip, sr);
      addPanned(buf, slice, Math.round(clip.at * sr), 0, dbToGain(clip.gain) / Math.SQRT2);
    }
    const g = dbToGain(track.gain);
    const useSpacedTrack =
      track.role === 'music'
      && plays
      && !isDrumKitVoice(track.instrument)
      && (useConcert3DStage || (useElectronic3DStage && !MONO_PUNCH_BASS.has(track.instrument ?? '')));
    if (useSpacedTrack) {
      placeOnSpacedAbStage(buf, track.pan, g, track.lowCut ?? 0, sr, true);
    } else {
      const angle = ((track.pan + 1) * Math.PI) / 4;
      const gains = [Math.cos(angle) * Math.SQRT2 * g, Math.sin(angle) * Math.SQRT2 * g];
      for (let c = 0; c < 2; c++) {
        const hp = new OnePole(sr);
        const x = buf[c];
        for (let i = 0; i < n; i++) x[i] = (track.lowCut ? hp.high(x[i], track.lowCut) : x[i]) * gains[c];
      }
    }
    if (plays && isDrumKitVoice(track.instrument) && Math.abs(track.brightness - 0.5) > 0.01) {
      const gainDb = track.brightness < 0.5
        ? (track.brightness - 0.5) * 10
        : (track.brightness - 0.5) * 3;
      const a = 10 ** (gainDb / 40);
      const w0 = (2 * Math.PI * 3800) / sr;
      const cw = Math.cos(w0);
      const sw = Math.sin(w0);
      const alpha = (sw / 2) * Math.SQRT2;
      const twoSqrtAAlpha = 2 * Math.sqrt(a) * alpha;
      const a0 = a + 1 - (a - 1) * cw + twoSqrtAAlpha;
      const coeffs: [number, number, number, number, number] = [
        (a * (a + 1 + (a - 1) * cw + twoSqrtAAlpha)) / a0,
        (-2 * a * (a - 1 + (a + 1) * cw)) / a0,
        (a * (a + 1 + (a - 1) * cw - twoSqrtAAlpha)) / a0,
        (2 * (a - 1 - (a + 1) * cw)) / a0,
        (a + 1 - (a - 1) * cw - twoSqrtAAlpha) / a0,
      ];
      for (let c = 0; c < 2; c++) {
        const shelf = new Biquad(...coeffs);
        const x = buf[c];
        for (let i = 0; i < n; i++) x[i] = shelf.process(x[i]);
      }
    }
    if (useBuiltInStrip && plays && track.instrument && Object.hasOwn(LITE_STRIP_DEFAULTS, track.instrument)) {
      const p = LITE_STRIP_DEFAULTS[track.instrument];
      rustCore.runTrackStrip(
        buf[0],
        buf[1],
        isDrumKitVoice(track.instrument),
        p.drive ?? 0,
        p.comp ?? 0,
        p.width ?? 1,
        sr,
      );
    }
    opts.processTrack?.(track.source, buf, sr);
    return buf;
  });

  const voiceMix: Stereo = [new Float32Array(n), new Float32Array(n)];
  compiled.tracks.forEach((track, ti) => {
    if (track.role !== 'voice') return;
    for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) voiceMix[c][i] += buses[ti][c][i];
  });
  const voiceEnv = compiled.tracks.some((t) => t.duck?.auto) ? envelope(voiceMix, sr, 0.28) : undefined;
  const envs = new Map<string, Float32Array>();
  compiled.tracks.forEach((track, ti) => {
    const duck = track.duck;
    if (!duck) return;
    let env: Float32Array | undefined;
    if (duck.auto) env = voiceEnv;
    else {
      const key = `${duck.by}:${duck.release}`;
      env = envs.get(key);
      if (!env) {
        const src = compiled.tracks.findIndex((t) => t.id === duck.by);
        if (src < 0) return;
        env = envelope(buses[src], sr, duck.release);
        envs.set(key, env);
      }
    }
    if (!env) return;
    if (track.vocalDip) {
      dipVocal(buses[ti][0], sr, track.vocalDip, env);
      dipVocal(buses[ti][1], sr, track.vocalDip, env);
    }
    for (let i = 0; i < n; i++) {
      const g = 1 - duck.amount * env[i];
      buses[ti][0][i] *= g;
      buses[ti][1][i] *= g;
    }
  });

  // Gentle automatic transient ducking (~2.6 dB) on music tracks when punchy foreground FX hit
  const FOREGROUND_FX = new Set([
    'boom', 'impact', 'hit', 'cymbal-swell', 'riser', 'whoosh-air', 'whoosh', 'gliss-guzheng', 'data-reveal', 'bell-tree',
  ]);
  const fxIndices: number[] = [];
  compiled.tracks.forEach((track, ti) => {
    if (track.instrument && FOREGROUND_FX.has(track.instrument) && track.notes.length > 0) {
      fxIndices.push(ti);
    }
  });
  if (fxIndices.length > 0) {
    const fxMix: Stereo = [new Float32Array(n), new Float32Array(n)];
    for (const ti of fxIndices) {
      for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) fxMix[c][i] += buses[ti][c][i];
    }
    const fxEnv = envelope(fxMix, sr, 0.16);
    compiled.tracks.forEach((track, ti) => {
      if (track.role !== 'music') return;
      if (track.instrument && INSTRUMENTS[track.instrument]?.unpitched) return;
      for (let i = 0; i < n; i++) {
        const g = 1 - 0.26 * fxEnv[i];
        buses[ti][0][i] *= g;
        buses[ti][1][i] *= g;
      }
    });
  }

  const levels = opts.envelopes ? buses.map((bus) => levelFollower(bus, sr)) : undefined;

  if (compiled.tracks.some((t) => t.role === 'voice')) {
    const music: Stereo = [new Float32Array(n), new Float32Array(n)];
    compiled.tracks.forEach((track, ti) => {
      if (track.role !== 'music') return;
      for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) music[c][i] += buses[ti][c][i];
    });
    const gate = envelope(voiceMix, sr, 0.2);
    const voiceBand = bandEnergy(voiceMix[0], sr, 2500, gate);
    const musicBand = bandEnergy(music[0], sr, 2500, gate);
    if (voiceBand > 1e-8 && musicBand > voiceBand * 4) {
      const db = 10 * Math.log10(musicBand / voiceBand);
      issues.push({
        code: 'voice-masked',
        message: `voice is covered: while the voice is speaking, music is ${db.toFixed(1)} dB louder around 2.5 kHz`,
      });
    }
  }

  const mix: Stereo = [new Float32Array(n), new Float32Array(n)];
  const rvFront: Stereo = [new Float32Array(n), new Float32Array(n)];
  const rvBack: Stereo = [new Float32Array(n), new Float32Array(n)];
  const BACK_STAGE = new Set([
    'horns', 'horn', 'trumpets', 'trombones', 'tuba', 'choir', 'timpani', 'percussion',
    'pad', 'sweep-pad', 'strings', 'pipe-organ',
  ]);
  compiled.tracks.forEach((track, ti) => {
    const isBack = (track.instrument !== undefined && BACK_STAGE.has(track.instrument)) || track.space >= 0.38;
    const sendDst = isBack ? rvBack : rvFront;
    for (let c = 0; c < 2; c++) {
      const x = buses[ti][c];
      for (let i = 0; i < n; i++) {
        mix[c][i] += x[i];
        if (track.space) sendDst[c][i] += x[i] * track.space;
      }
    }
  });
  if (compiled.tracks.some((t) => t.space > 0)) {
    const [wl, wr] = orchestral
      ? hall(rvFront[0], rvFront[1], sr, {
          decay: 2.35,
          predelay: 0.026,
          damping: 7200,
          early: 0.5,
          backL: rvBack[0],
          backR: rvBack[1],
        })
      : acousticLite
        ? hall(rvFront[0], rvFront[1], sr, {
            decay: 1.55,
            predelay: 0.018,
            damping: 7400,
            early: 0.46,
            backL: rvBack[0],
            backR: rvBack[1],
          })
        : useElectronic3DStage
          ? hall(rvFront[0], rvFront[1], sr, {
              decay: 1.38,
              predelay: 0.015,
              damping: 9200,
              early: 0.36,
              backL: rvBack[0],
              backR: rvBack[1],
            })
          : reverb(
              Float32Array.from(rvFront[0], (v, i) => v + rvBack[0][i]),
              Float32Array.from(rvFront[1], (v, i) => v + rvBack[1][i]),
              0.55,
              0.48,
              sr,
            );
    for (let i = 0; i < n; i++) {
      mix[0][i] += wl[i];
      mix[1][i] += wr[i];
    }
  }
  const peakCoeffs = (freq: number, q: number, gainDb: number): [number, number, number, number, number] => {
    const a = 10 ** (gainDb / 40);
    const w0 = (2 * Math.PI * freq) / sr;
    const cw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha / a;
    return [(1 + alpha * a) / a0, (-2 * cw) / a0, (1 - alpha * a) / a0, (-2 * cw) / a0, (1 - alpha / a) / a0];
  };
  const shelfCoeffs = (freq: number, q: number, gainDb: number): [number, number, number, number, number] => {
    const a = 10 ** (gainDb / 40);
    const w0 = (2 * Math.PI * freq) / sr;
    const cw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const twoSqrtAAlpha = 2 * Math.sqrt(a) * alpha;
    const a0 = a + 1 - (a - 1) * cw + twoSqrtAAlpha;
    return [
      (a * (a + 1 + (a - 1) * cw + twoSqrtAAlpha)) / a0,
      (-2 * a * (a - 1 + (a + 1) * cw)) / a0,
      (a * (a + 1 + (a - 1) * cw - twoSqrtAAlpha)) / a0,
      (2 * (a - 1 - (a + 1) * cw)) / a0,
      (a + 1 - (a - 1) * cw - twoSqrtAAlpha) / a0,
    ];
  };
  // Project multi-track acoustic/orchestral ensembles into a 3D out-of-speaker concert stage (while anchoring <130 Hz bass)
  if (useConcert3DStage) {
    const stageStrength = Math.min(1.0, 0.55 + maxMusicSpace * 0.95);
    applyTransauralConcertStage(mix[0], mix[1], sr, stageStrength);
  } else if (useElectronic3DStage) {
    applyElectronic3DStage(mix[0], mix[1], sr, 0.92);
  } else if ((orchestral || acousticLite) && compiled.tracks.length > 1) {
    const lfAnchorA = 1 - Math.exp((-2 * Math.PI * 125) / sr);
    let sideLow = 0;
    for (let i = 0; i < n; i++) {
      const mid = 0.5 * (mix[0][i] + mix[1][i]);
      const side = 0.5 * (mix[0][i] - mix[1][i]);
      sideLow += lfAnchorA * (side - sideLow);
      const cleanSide = side - sideLow * 0.78;
      mix[0][i] = mid + cleanSide;
      mix[1][i] = mid - cleanSide;
    }
  }
  if (useBuiltInMaster) {
    if (orchestral) {
      // Pure linear acoustic master EQ (no polynomial intermodulation exciter): clear low-mid boxiness, warm presence, silky air
      const cMud = peakCoeffs(290, 0.85, -1.2);
      const cHarsh = peakCoeffs(3400, 1.4, -0.6);
      const cAir = shelfCoeffs(9200, 0.7, 1.6);
      for (let c = 0; c < 2; c++) {
        const fMud = new Biquad(...cMud);
        const fHarsh = new Biquad(...cHarsh);
        const fAir = new Biquad(...cAir);
        const x = mix[c];
        for (let i = 0; i < n; i++) x[i] = fAir.process(fHarsh.process(fMud.process(x[i])));
      }
    } else if (acousticLite) {
      // Pure linear warm clarity for acoustic Lite keys/guitar/mallets (zero harsh polynomial waveshaping)
      const cMud = peakCoeffs(270, 0.85, -1.0);
      const cAir = shelfCoeffs(9000, 0.7, 1.5);
      for (let c = 0; c < 2; c++) {
        const fMud = new Biquad(...cMud);
        const fAir = new Biquad(...cAir);
        const x = mix[c];
        for (let i = 0; i < n; i++) x[i] = fAir.process(fMud.process(x[i]));
      }
    } else if (electronicPlayed) {
      rustCore.runElectronicMaster(mix[0], mix[1], sr);
    }
  }
  opts.processMaster?.(mix, sr);

  for (let c = 0; c < 2; c++) {
    let xPrev = 0;
    let yPrev = 0;
    const x = mix[c];
    for (let i = 0; i < n; i++) {
      const y = x[i] - xPrev + 0.9995 * yPrev;
      xPrev = x[i];
      yPrev = y;
      x[i] = y;
    }
  }
  const before = loudness(mix[0], mix[1], sr);
  const matched = before > -120 ? dbToGain(compiled.mix.loudness - before) : 1;
  for (let i = 0; i < n; i++) {
    mix[0][i] *= matched;
    mix[1][i] *= matched;
  }
  if (levels) for (const level of levels) for (let i = 0; i < n; i++) level[i] *= matched;
  const limiterDb = limit(mix[0], mix[1], compiled.mix.ceiling, sr);
  if (limiterDb > 8) {
    issues.push({
      code: 'deep-limiting',
      message: `limiter reduced the mix by ${limiterDb.toFixed(1)} dB. Lower a track gain, or the loud notes will pump`,
    });
  }
  const fade = Math.min(n, Math.round(0.012 * sr));
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    mix[0][n - 1 - i] *= g;
    mix[1][n - 1 - i] *= g;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mix[0][i]), Math.abs(mix[1][i]));

  return {
    left: mix[0],
    right: mix[1],
    sampleRate: sr,
    envelopes: levels?.map((level, i) => ({
      id: compiled.tracks[i].id,
      role: compiled.tracks[i].role,
      level,
    })),
    report: {
      duration: n / sr,
      contentDuration: compiled.contentEnd,
      peakDb: gainToDb(peak),
      loudnessDb: loudness(mix[0], mix[1], sr),
      limiterDb,
      issues,
    },
  };
}

export function baseDirOf(scorePath: string): string {
  return dirname(resolve(scorePath));
}
