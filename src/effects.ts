/** Master effects: Schroeder/Freeverb-style reverb, ping-pong delay, limiter. */

class Comb {
  private buf: Float32Array;
  private i = 0;
  private store = 0;
  constructor(size: number, private feedback: number, private damp: number) {
    this.buf = new Float32Array(size);
  }
  process(x: number): number {
    const y = this.buf[this.i];
    this.store = y * (1 - this.damp) + this.store * this.damp;
    this.buf[this.i] = x + this.store * this.feedback;
    this.i = (this.i + 1) % this.buf.length;
    return y;
  }
}

class Allpass {
  private buf: Float32Array;
  private i = 0;
  constructor(size: number) {
    this.buf = new Float32Array(size);
  }
  process(x: number): number {
    const b = this.buf[this.i];
    this.buf[this.i] = x + b * 0.5;
    this.i = (this.i + 1) % this.buf.length;
    return b - x;
  }
}

const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASSES = [556, 441, 341, 225];
const STEREO_SPREAD = 23;

/** Freeverb. Writes a wet-only stereo signal into outL/outR. */
export function reverb(inL: Float32Array, inR: Float32Array, size: number, damping: number, sampleRate: number): [Float32Array, Float32Array] {
  const scale = sampleRate / 44100;
  const fb = 0.7 + 0.28 * size;
  const make = (offset: number) => ({
    combs: COMBS.map((n) => new Comb(Math.round((n + offset) * scale), fb, damping)),
    aps: ALLPASSES.map((n) => new Allpass(Math.round((n + offset) * scale))),
  });
  const l = make(0);
  const r = make(STEREO_SPREAD);
  const outL = new Float32Array(inL.length);
  const outR = new Float32Array(inR.length);
  for (let i = 0; i < inL.length; i++) {
    const x = (inL[i] + inR[i]) * 0.015;
    let yl = 0;
    let yr = 0;
    for (const c of l.combs) yl += c.process(x);
    for (const c of r.combs) yr += c.process(x);
    for (const a of l.aps) yl = a.process(yl);
    for (const a of r.aps) yr = a.process(yr);
    outL[i] = yl;
    outR[i] = yr;
  }
  return [outL, outR];
}

/** Ping-pong delay, wet only. */
export function delay(inL: Float32Array, inR: Float32Array, time: number, feedback: number, sampleRate: number): [Float32Array, Float32Array] {
  const n = Math.max(1, Math.round(time * sampleRate));
  const bl = new Float32Array(n);
  const br = new Float32Array(n);
  const outL = new Float32Array(inL.length);
  const outR = new Float32Array(inR.length);
  let lp = 0;
  for (let i = 0; i < inL.length; i++) {
    const j = i % n;
    const dl = bl[j];
    const dr = br[j];
    outL[i] = dl;
    outR[i] = dr;
    // Darken each repeat a little.
    lp += 0.4 * (dr - lp);
    bl[j] = (inL[i] + inR[i]) * 0.5 + lp * feedback;
    br[j] = dl * feedback;
  }
  return [outL, outR];
}

/** Lookahead peak limiter (5 ms) with smooth release. Operates in place. */
export function limit(l: Float32Array, r: Float32Array, ceilingDb: number, sampleRate: number): number {
  const ceiling = Math.pow(10, ceilingDb / 20);
  const look = Math.round(0.005 * sampleRate);
  const release = Math.exp(-1 / (0.08 * sampleRate));
  const n = l.length;
  // Required gain per sample, then a running minimum over the lookahead window.
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(l[i]), Math.abs(r[i]));
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // Sliding-window minimum over [i, i + look) with a monotonic deque: O(n).
  const dq = new Int32Array(n + 1);
  let head = 0;
  let tail = 0;
  let pushed = 0;
  let gain = 1;
  let maxReduction = 0;
  for (let i = 0; i < n; i++) {
    const until = Math.min(n, i + look);
    while (pushed < until) {
      while (tail > head && need[dq[tail - 1]] >= need[pushed]) tail--;
      dq[tail++] = pushed++;
    }
    while (dq[head] < i) head++;
    const target = need[dq[head]];
    gain = target < gain ? target : target - (target - gain) * release;
    l[i] *= gain;
    r[i] *= gain;
    maxReduction = Math.max(maxReduction, -20 * Math.log10(gain));
  }
  return maxReduction;
}

/**
 * Concert-hall reverb: early reflections from a tapped delay, then an 8-line
 * feedback delay network (Householder matrix) with per-line damping and slow
 * delay modulation, so long tails stay smooth on sustained strings.
 * Wet only. `decay` is RT60 in seconds; `predelay` in seconds.
 */
export function hall(
  inL: Float32Array,
  inR: Float32Array,
  sampleRate: number,
  opts: { decay?: number; predelay?: number; damping?: number; early?: number } = {},
): [Float32Array, Float32Array] {
  const decay = opts.decay ?? 2.4;
  const predelay = Math.round((opts.predelay ?? 0.022) * sampleRate);
  const dampHz = opts.damping ?? 8200;
  const earlyGain = opts.early ?? 0.5;
  const n = inL.length;
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);

  // Early reflections: taps (ms, gain, side).
  const taps: [number, number, number][] = [
    [7.1, 0.62, -0.8], [11.3, 0.55, 0.7], [17.9, 0.5, -0.4], [23.4, 0.44, 0.9],
    [29.8, 0.4, -0.95], [37.2, 0.34, 0.3], [43.9, 0.3, -0.2], [52.6, 0.26, 0.6],
    [61.1, 0.22, -0.7], [70.4, 0.18, 0.85],
  ];
  const erMax = Math.ceil((80 / 1000) * sampleRate) + predelay + 2;
  const tapD = taps.map(([ms]) => predelay + Math.round((ms / 1000) * sampleRate));
  const tapL = taps.map(([, g, side]) => g * (1 - side) * 0.5);
  const tapR = taps.map(([, g, side]) => g * (1 + side) * 0.5);
  const erBuf = new Float32Array(erMax);
  // FDN
  const lens = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797].map((x) => Math.round((x * sampleRate) / 44100));
  const lines = lens.map((l) => new Float32Array(l + 64));
  const idx = new Array(8).fill(0);
  const gains = lens.map((l) => 10 ** ((-3 * l) / (decay * sampleRate)));
  const lp = new Float64Array(8);
  const dampA = 1 - Math.exp((-2 * Math.PI * dampHz) / sampleRate);
  const modPhase = lens.map((_, i) => i * 0.77);
  // Sub-sample ultra-slow drift (0.08 Hz, ±0.35 samples, updated every 4 samples) eliminates chorus pitch warble.
  const modRate = (2 * Math.PI * 0.08) / sampleRate;
  const modDepth = 0.35;
  const modOff = Float64Array.from({ length: 8 }, (_, k) => lens[k] - modDepth - 1 + Math.sin(modPhase[k]) * modDepth);
  // Input diffusion: 4 allpasses on the mono feed.
  const apLens = [142, 107, 379, 277].map((x) => Math.round((x * sampleRate) / 44100));
  const aps = apLens.map((l) => ({ buf: new Float32Array(l), i: 0 }));
  const hpState = [0, 0];
  const hpA = Math.exp((-2 * Math.PI * 120) / sampleRate);
  let er = 0;
  const x = new Float64Array(8);
  for (let i = 0; i < n; i++) {
    const mono = (inL[i] + inR[i]) * 0.5;
    erBuf[er] = mono;
    let eL = 0;
    let eR = 0;
    for (let t = 0; t < tapD.length; t++) {
      let j = er - tapD[t];
      if (j < 0) j += erMax;
      const v = erBuf[j];
      eL += v * tapL[t];
      eR += v * tapR[t];
    }
    let pj = er - predelay;
    if (pj < 0) pj += erMax;
    let feed = erBuf[pj];
    er = er + 1 === erMax ? 0 : er + 1;
    for (const ap of aps) {
      const b = ap.buf[ap.i];
      const y = -0.6 * feed + b;
      ap.buf[ap.i] = feed + 0.6 * y;
      ap.i = (ap.i + 1) % ap.buf.length;
      feed = y;
    }
    // Read delayed outputs with ultra-gentle sub-sample fractional delay.
    let sum = 0;
    if ((i & 3) === 0) for (let k = 0; k < 8; k++) {
      modPhase[k] += modRate * 4 * (1 + k * 0.09);
      modOff[k] = lens[k] - modDepth - 1 + Math.sin(modPhase[k]) * modDepth;
    }
    for (let k = 0; k < 8; k++) {
      const line = lines[k];
      const len = line.length;
      let pos = idx[k] - modOff[k];
      if (pos < 0) pos += len;
      const j = pos | 0;
      const f = pos - j;
      const a = line[j];
      const b = line[j + 1 === len ? 0 : j + 1];
      let v = a + (b - a) * f;
      lp[k] += dampA * (v - lp[k]);
      v = lp[k] * gains[k];
      x[k] = v;
      sum += v;
    }
    const h = (2 / 8) * sum;
    let tl = 0;
    let tr = 0;
    for (let k = 0; k < 8; k++) {
      const len = lines[k].length;
      lines[k][idx[k]] = x[k] - h + feed * 0.35;
      idx[k] = idx[k] + 1 === len ? 0 : idx[k] + 1;
      if (k % 2 === 0) tl += x[k];
      else tr += x[k];
    }
    let wl = eL * earlyGain + tl * 0.45;
    let wr = eR * earlyGain + tr * 0.45;
    // Take the boom out of the tail.
    hpState[0] = hpA * hpState[0] + (1 - hpA) * wl;
    hpState[1] = hpA * hpState[1] + (1 - hpA) * wr;
    wl -= hpState[0];
    wr -= hpState[1];
    outL[i] = wl;
    outR[i] = wr;
  }
  return [outL, outR];
}
