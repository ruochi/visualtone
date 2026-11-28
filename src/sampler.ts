/**
 * Plays an SFZ instrument: region selection by key, velocity, round robin and
 * random, pitch by resampling (4-point Hermite), loops, the SFZ amp envelope,
 * velocity crossfades, velocity/key-tracked filters, and release triggers.
 */
import { posix } from 'node:path';
import { dbToGain } from './dsp.js';
import { type SfzInstrument, type SfzRegion, xfadeGain } from './sfz.js';

export interface LoadedSample {
  sampleRate: number;
  channels: Float32Array[];
  loop?: { start: number; end: number };
}

export type SampleLoader = (path: string) => LoadedSample;

export interface PlayOptions {
  midi: number;
  /** 1..127 */
  velocity: number;
  /** Seconds until note-off. */
  duration: number;
  sampleRate: number;
  rand: () => number;
}

export class SfzPlayer {
  private readonly seq = new Map<number, number>();

  /**
   * @param sfzPath path of the .sfz file inside the library, so region samples
   *   (relative to it) resolve to library paths.
   */
  constructor(
    readonly instrument: SfzInstrument,
    private readonly sfzPath: string,
    private readonly load: SampleLoader,
  ) {}

  samplePath(r: SfzRegion): string {
    return posix.normalize(posix.join(posix.dirname(this.sfzPath), r.sample));
  }

  private ccOk(r: SfzRegion): boolean {
    for (const { cc, lo, hi } of r.ccRanges) {
      const v = (this.instrument.cc[cc] ?? 0) * 127;
      if (v < lo || v > hi) return false;
    }
    return true;
  }

  /**
   * Regions that sound for a key and velocity. Keys outside every region use
   * the nearest region within 5 semitones, pitch-shifted.
   * `all` ignores round robin and random choice (to list samples to download).
   */
  regions(midi: number, vel: number, trigger: 'attack' | 'release', opts: { all?: boolean; counter?: number; random?: number } = {}): SfzRegion[] {
    const wanted = (r: SfzRegion) =>
      trigger === 'attack' ? r.trigger === 'attack' || r.trigger === 'first' : r.trigger === 'release' || r.trigger === 'release_key';
    const usable = this.instrument.regions.filter((r) => wanted(r) && vel >= r.lovel && vel <= r.hivel && this.ccOk(r) && xfadeGain(r, vel) > 0);
    let hits = usable.filter((r) => midi >= r.lokey && midi <= r.hikey);
    if (!hits.length) {
      let best = Infinity;
      for (const r of usable) best = Math.min(best, midi < r.lokey ? r.lokey - midi : midi - r.hikey);
      if (best > 5) return [];
      const near = (r: SfzRegion) => (midi < r.lokey ? r.lokey - midi : midi - r.hikey) === best;
      hits = usable.filter(near);
    }
    if (opts.all) return hits;
    const counter = opts.counter ?? 0;
    const random = opts.random ?? 0;
    return hits.filter((r) => (r.seqLength <= 1 || r.seqPosition === (counter % r.seqLength) + 1) && random >= r.lorand && random < r.hirand);
  }

  /** Every sample a note would need, any round robin, attack and release. */
  samplesFor(midi: number, vel: number): string[] {
    return [...this.regions(midi, vel, 'attack', { all: true }), ...this.regions(midi, vel, 'release', { all: true })].map((r) => this.samplePath(r));
  }

  render(o: PlayOptions): [Float32Array, Float32Array] {
    const key = Math.round(o.midi);
    const counter = this.seq.get(key) ?? 0;
    this.seq.set(key, counter + 1);
    const random = o.rand();
    const attack = this.regions(o.midi, o.velocity, 'attack', { counter, random });
    const release = this.regions(o.midi, o.velocity, 'release', { counter, random });
    const parts: { at: number; audio: [Float32Array, Float32Array] }[] = [];
    for (const r of attack) parts.push({ at: Math.round(r.delay * o.sampleRate), audio: this.voice(r, o, false) });
    const off = Math.round(o.duration * o.sampleRate);
    for (const r of release) parts.push({ at: off + Math.round(r.delay * o.sampleRate), audio: this.voice(r, o, true) });
    let len = 1;
    for (const p of parts) len = Math.max(len, p.at + p.audio[0].length);
    const L = new Float32Array(len);
    const R = new Float32Array(len);
    for (const p of parts) {
      const [a, b] = p.audio;
      for (let i = 0; i < a.length; i++) {
        L[p.at + i] += a[i];
        R[p.at + i] += b[i];
      }
    }
    return [L, R];
  }

  private voice(r: SfzRegion, o: PlayOptions, isRelease: boolean): [Float32Array, Float32Array] {
    const sample = this.load(this.samplePath(r));
    const sr = o.sampleRate;
    const vel = o.velocity;
    const src = sample.channels;
    const frames = src[0].length;
    const semis = ((o.midi - r.keycenter) * r.keytrack) / 100 + r.tune / 100;
    const step = 2 ** (semis / 12) * (sample.sampleRate / sr);

    const loopStart = r.loopStart ?? sample.loop?.start;
    const loopEnd = r.loopEnd ?? sample.loop?.end;
    const hasLoop = loopStart !== undefined && loopEnd !== undefined && loopEnd > loopStart && loopEnd < frames;
    let mode = r.loopMode ?? (hasLoop ? 'loop_continuous' : 'no_loop');
    if ((mode === 'loop_continuous' || mode === 'loop_sustain') && !hasLoop) mode = 'no_loop';
    const oneShot = mode === 'one_shot' || isRelease;
    const looping = !oneShot && (mode === 'loop_continuous' || mode === 'loop_sustain');

    const a = r.amp;
    const attackSec = Math.max(0, a.attack + (a.vel2attack * vel) / 127);
    const holdSec = Math.max(0, a.hold);
    const decaySec = Math.max(0, a.decay + (a.vel2decay * vel) / 127);
    const sustain = Math.min(1, Math.max(0, a.sustain));
    const releaseSec = Math.max(0.005, a.release);
    const offAt = oneShot ? Infinity : o.duration * sr;

    const start = Math.min(frames - 1, r.offset + Math.floor(o.rand() * r.offsetRandom));
    const naturalLen = looping ? Infinity : (frames - start) / step;
    const len = Math.max(1, Math.ceil(Math.min(naturalLen, oneShot ? Infinity : offAt + releaseSec * sr)));
    if (!Number.isFinite(len)) throw new Error(`sampler: unbounded one-shot loop in ${r.sample}`);

    const velGain = (() => {
      const vt = Math.max(0, Math.min(100, r.ampVeltrack)) / 100;
      return 1 - vt * (1 - (vel / 127) ** 2);
    })();
    const gain = dbToGain(r.volume) * r.amplitude * velGain * xfadeGain(r, vel);

    const out: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)];
    const left = src[0];
    const right = src[1] ?? src[0];
    const stereo = right !== left;
    const ls = loopStart ?? 0;
    const le = loopEnd ?? 0;
    const loopLen = hasLoop ? le - ls + 1 : 0;
    const wrap = looping && hasLoop;
    // Index with loop wrap and zero outside the sample. Only used near edges.
    const idx = (i: number): number => {
      if (wrap && i > le) i = ls + ((i - ls) % loopLen);
      return i;
    };
    const tap = (x: Float32Array, i: number): number => {
      const k = idx(i);
      return k >= 0 && k < frames ? x[k] : 0;
    };

    // Envelope as a per-sample gain curve, computed once.
    const attackN = attackSec * sr;
    const holdEnd = attackN + holdSec * sr;
    const decayN = Math.max(1, decaySec * sr);
    // Exponential segments reach -60 dB (x0.001) over their time, as most SFZ players do.
    const decayK = Math.exp(Math.log(0.001) / decayN);
    const releaseK = Math.exp(Math.log(0.001) / (releaseSec * sr));
    let env = attackN > 0 ? 0 : 1;
    let pos = start;
    let released = false;
    let decayLevel = 1;
    const L = out[0];
    const R = out[1];
    let written = len;

    for (let i = 0; i < len; i++) {
      if (!released && i >= offAt) released = true;
      if (released) env *= releaseK;
      else if (i < attackN) env = i / attackN;
      else if (i < holdEnd) env = 1;
      else if (decaySec > 0 && sustain < 1) {
        decayLevel *= decayK;
        env = sustain + (1 - sustain) * decayLevel;
      } else env = sustain;

      if (wrap) {
        while (pos > le + 1) pos -= loopLen;
      } else if (pos >= frames - 1) {
        written = i;
        break;
      }
      const j = pos | 0;
      const f = pos - j;
      // Fast path: all four taps are inside the sample and before the loop end.
      if (j >= 1 && j + 2 < frames && (!wrap || j + 2 <= le)) {
        L[i] = hermite(left[j - 1], left[j], left[j + 1], left[j + 2], f) * env;
        R[i] = stereo ? hermite(right[j - 1], right[j], right[j + 1], right[j + 2], f) * env : L[i];
      } else {
        L[i] = hermite(tap(left, j - 1), tap(left, j), tap(left, j + 1), tap(left, j + 2), f) * env;
        R[i] = stereo ? hermite(tap(right, j - 1), tap(right, j), tap(right, j + 1), tap(right, j + 2), f) * env : L[i];
      }
      pos += step;
    }
    // 2 ms fade on whatever end we reached, so a cut never clicks.
    const fade = Math.min(written, Math.round(0.002 * sr));
    for (let k = 0; k < fade; k++) {
      const g = k / fade;
      L[written - 1 - k] *= g;
      R[written - 1 - k] *= g;
    }

    for (const flt of r.filters) {
      let cutoff = flt.cutoff * 2 ** ((flt.veltrack * (vel / 127)) / 1200) * 2 ** ((flt.keytrack * (o.midi - flt.keycenter)) / 1200);
      cutoff = Math.min(cutoff, sr * 0.45);
      const lowpass = flt.type.startsWith('lpf');
      if (lowpass && cutoff > 18000) continue;
      if (!lowpass && cutoff < 20) continue;
      const channels = stereo ? out : [L];
      if (flt.type.endsWith('1p')) {
        const a = 1 - Math.exp((-2 * Math.PI * cutoff) / sr);
        for (const ch of channels) {
          let z = 0;
          for (let i = 0; i < written; i++) {
            z += a * (ch[i] - z);
            ch[i] = lowpass ? z : ch[i] - z;
          }
        }
      } else {
        // TPT state-variable filter, Q 0.707, coefficients hoisted.
        const g = Math.tan((Math.PI * cutoff) / sr);
        const k = Math.SQRT2;
        const a1 = 1 / (1 + g * (g + k));
        const a2 = g * a1;
        const a3 = g * a2;
        const mode = flt.type.startsWith('bpf') ? 1 : lowpass ? 0 : 2;
        for (const ch of channels) {
          let ic1 = 0;
          let ic2 = 0;
          for (let i = 0; i < written; i++) {
            const x = ch[i];
            const v3 = x - ic2;
            const v1 = a1 * ic1 + a2 * v3;
            const v2 = ic2 + a2 * ic1 + a3 * v3;
            ic1 = 2 * v1 - ic1;
            ic2 = 2 * v2 - ic2;
            ch[i] = mode === 0 ? v2 : mode === 1 ? v1 : x - k * v1 - v2;
          }
        }
      }
      if (!stereo) R.set(L.subarray(0, written));
    }

    // Pan and width, SFZ style: width scales the side signal, pan is a balance.
    const width = r.width / 100;
    const pan = Math.max(-1, Math.min(1, r.pan / 100));
    const angle = ((pan + 1) * Math.PI) / 4;
    const gl = Math.cos(angle) * Math.SQRT2 * gain;
    const gr = Math.sin(angle) * Math.SQRT2 * gain;
    for (let i = 0; i < len; i++) {
      const mid = (out[0][i] + out[1][i]) / 2;
      const side = ((out[0][i] - out[1][i]) / 2) * width;
      out[0][i] = (mid + side) * gl;
      out[1][i] = (mid - side) * gr;
    }
    return out;
  }
}

function hermite(xm1: number, x0: number, x1: number, x2: number, t: number): number {
  const c = (x1 - xm1) * 0.5;
  const v = x0 - x1;
  const w = c + v;
  const a = w + v + (x2 - x0) * 0.5;
  const b = w + a;
  return ((a * t - b) * t + c) * t + x0;
}
