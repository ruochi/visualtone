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

/** True-stereo Freeverb. Writes a wet-only stereo signal into outL/outR while preserving L/R stage placement. */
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
  const hpA = Math.exp((-2 * Math.PI * 110) / sampleRate);
  let hpL = 0;
  let hpR = 0;
  for (let i = 0; i < inL.length; i++) {
    const xL = (inL[i] * 0.82 + inR[i] * 0.18) * 0.024;
    const xR = (inR[i] * 0.82 + inL[i] * 0.18) * 0.024;
    let yl = 0;
    let yr = 0;
    for (const c of l.combs) yl += c.process(xL);
    for (const c of r.combs) yr += c.process(xR);
    for (const a of l.aps) yl = a.process(yl);
    for (const a of r.aps) yr = a.process(yr);
    hpL = hpA * hpL + (1 - hpA) * yl;
    hpR = hpA * hpR + (1 - hpA) * yr;
    outL[i] = yl - hpL;
    outR[i] = yr - hpR;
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
 * True-Stereo 3D Shoebox Concert-Hall Reverb:
 * 1. Separate Left/Right geometric sidewall, ceiling & cross-stage early reflections (never collapses L+R to mono!)
 *    with warm wooden wall absorption and optional front-stage vs back-stage depth feeds (`backL`/`backR`).
 * 2. Dual decorrelated 4-stage Moorer/Schroeder input all-pass diffusers.
 * 3. 16-line mutually-prime Householder feedback delay network with frequency-dependent RT60
 *    (silky HF air absorption + controlled LF bass-trap tightness) and ultra-slow quadrature modulation.
 * Wet only. `decay` is midband RT60 in seconds; `predelay` in seconds.
 */
export function hall(
  inL: Float32Array,
  inR: Float32Array,
  sampleRate: number,
  opts: {
    decay?: number;
    predelay?: number;
    damping?: number;
    early?: number;
    backL?: Float32Array;
    backR?: Float32Array;
  } = {},
): [Float32Array, Float32Array] {
  const decay = opts.decay ?? 2.35;
  const preFront = Math.max(1, Math.round((opts.predelay ?? 0.024) * sampleRate));
  const preBack = Math.max(1, Math.round(Math.min(0.011, (opts.predelay ?? 0.024) * 0.45) * sampleRate));
  const dampHz = opts.damping ?? 7200;
  const earlyGain = opts.early ?? 0.48;
  const backL = opts.backL;
  const backR = opts.backR;
  const hasBack = Boolean(backL && backR);

  const n = inL.length;
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);

  // True-stereo geometric shoebox early reflections:
  // [delayMsL, delayMsR, sameSideGain, crossSideGain]
  const erSpec: readonly [number, number, number, number][] = [
    [7.3, 7.9, 0.54, 0.07],
    [13.9, 14.6, 0.43, 0.13],
    [19.1, 18.4, 0.12, 0.40],
    [24.3, 25.1, 0.33, 0.19],
    [31.7, 30.9, 0.17, 0.34],
    [39.4, 40.3, 0.27, 0.21],
    [47.8, 46.9, 0.19, 0.26],
    [57.2, 58.3, 0.21, 0.18],
    [68.4, 67.1, 0.15, 0.17],
  ];
  const erMax = Math.ceil(0.085 * sampleRate) + preFront + 8;
  const tapDL = erSpec.map(([msL]) => Math.round((msL / 1000) * sampleRate));
  const tapDR = erSpec.map(([, msR]) => Math.round((msR / 1000) * sampleRate));
  const tapSame = erSpec.map(([, , gs]) => gs);
  const tapCross = erSpec.map(([, , , gc]) => gc);

  const erBufL = new Float32Array(erMax);
  const erBufR = new Float32Array(erMax);

  // Warm oak/maple wall high-frequency absorption (~6.2 kHz) + back-stage air absorption (~8.5 kHz)
  const wallLpA = 1 - Math.exp((-2 * Math.PI * 6200) / sampleRate);
  const backAirA = 1 - Math.exp((-2 * Math.PI * 8500) / sampleRate);
  let wallL = 0;
  let wallR = 0;
  let bAirL = 0;
  let bAirR = 0;

  // 16 mutually-prime delay lines spanning 29 ms .. 80 ms for rich, ring-free modal density
  const baseLens = [
    1277, 1381, 1493, 1609, 1733, 1871, 2017, 2161,
    2311, 2467, 2633, 2797, 2963, 3137, 3313, 3499,
  ];
  const lens = baseLens.map((x) => Math.max(64, Math.round((x * sampleRate) / 44100)));
  const lines = lens.map((l) => new Float32Array(l + 64));
  const idx = new Int32Array(16);
  const gains = Float64Array.from(lens, (l) => 10 ** ((-3 * l) / (decay * sampleRate)));
  const lp = new Float64Array(16);
  const lfState = new Float64Array(16);
  const dampA = 1 - Math.exp((-2 * Math.PI * dampHz) / sampleRate);
  // Subtle LF damping (< 130 Hz decays ~28% faster than midband so hall never muddies bass)
  const lfA = 1 - Math.exp((-2 * Math.PI * 130) / sampleRate);

  const modPhase = Float64Array.from({ length: 16 }, (_, i) => i * 0.61803398875 * 2 * Math.PI);
  const modRate = (2 * Math.PI * 0.09) / sampleRate;
  const modDepth = 0.42;
  const modOff = Float64Array.from({ length: 16 }, (_, k) => lens[k] - modDepth - 1 + Math.sin(modPhase[k]) * modDepth);

  // Dual decorrelated 4-stage all-pass diffusers for Left and Right feeds
  const apLensL = [139, 211, 347, 463].map((x) => Math.max(16, Math.round((x * sampleRate) / 44100)));
  const apLensR = [151, 229, 367, 487].map((x) => Math.max(16, Math.round((x * sampleRate) / 44100)));
  const apsL = apLensL.map((l) => ({ buf: new Float32Array(l), i: 0 }));
  const apsR = apLensR.map((l) => ({ buf: new Float32Array(l), i: 0 }));

  const hpA = Math.exp((-2 * Math.PI * 125) / sampleRate);
  let hpL = 0;
  let hpR = 0;
  let er = 0;
  const x = new Float64Array(16);

  for (let i = 0; i < n; i++) {
    let fL = inL[i];
    let fR = inR[i];
    let bL = 0;
    let bR = 0;
    if (hasBack) {
      bAirL += backAirA * (backL![i] - bAirL);
      bAirR += backAirA * (backR![i] - bAirR);
      bL = bAirL;
      bR = bAirR;
    }

    // Write staged excitation into circular buffer: front tracks enter at `er`, back tracks effectively sit closer to walls
    erBufL[er] = fL;
    erBufR[er] = fR;
    if (hasBack) {
      let bj = er - (preFront - preBack);
      if (bj < 0) bj += erMax;
      erBufL[bj] += bL * 0.92;
      erBufR[bj] += bR * 0.92;
    }

    // True-stereo geometric early reflections
    let eL = 0;
    let eR = 0;
    for (let t = 0; t < tapDL.length; t++) {
      let jL = er - preFront - tapDL[t];
      if (jL < 0) jL += erMax;
      let jR = er - preFront - tapDR[t];
      if (jR < 0) jR += erMax;
      const sL = erBufL[jL];
      const sR = erBufR[jR];
      eL += sL * tapSame[t] + sR * tapCross[t];
      eR += sR * tapSame[t] + sL * tapCross[t];
    }
    wallL += wallLpA * (eL - wallL);
    wallR += wallLpA * (eR - wallR);

    let pj = er - preFront;
    if (pj < 0) pj += erMax;
    let feedL = erBufL[pj];
    let feedR = erBufR[pj];
    er = er + 1 === erMax ? 0 : er + 1;

    for (const ap of apsL) {
      const b = ap.buf[ap.i];
      const y = -0.58 * feedL + b;
      ap.buf[ap.i] = feedL + 0.58 * y;
      ap.i = ap.i + 1 === ap.buf.length ? 0 : ap.i + 1;
      feedL = y;
    }
    for (const ap of apsR) {
      const b = ap.buf[ap.i];
      const y = -0.58 * feedR + b;
      ap.buf[ap.i] = feedR + 0.58 * y;
      ap.i = ap.i + 1 === ap.buf.length ? 0 : ap.i + 1;
      feedR = y;
    }

    if ((i & 3) === 0) {
      for (let k = 0; k < 16; k++) {
        modPhase[k] += modRate * 4 * (1 + k * 0.055);
        modOff[k] = lens[k] - modDepth - 1 + Math.sin(modPhase[k]) * modDepth;
      }
    }

    let sum = 0;
    for (let k = 0; k < 16; k++) {
      const line = lines[k];
      const len = line.length;
      let pos = idx[k] - modOff[k];
      if (pos < 0) pos += len;
      const j = pos | 0;
      const f = pos - j;
      const a = line[j];
      const b = line[j + 1 === len ? 0 : j + 1];
      let v = a + (b - a) * f;
      // HF air absorption + subtle LF bass-trap tightening
      lp[k] += dampA * (v - lp[k]);
      lfState[k] += lfA * (lp[k] - lfState[k]);
      v = (lp[k] - 0.14 * lfState[k]) * gains[k];
      x[k] = v;
      sum += v;
    }

    // 16x16 orthogonal Householder matrix feedback: H*x = x - (2/16)*sum(x)
    const h = 0.125 * sum;
    let tl = 0;
    let tr = 0;
    const inEven = (feedL * 0.88 - feedR * 0.22) * 0.24;
    const inOdd = (feedR * 0.88 + feedL * 0.22) * 0.24;

    for (let k = 0; k < 16; k++) {
      const len = lines[k].length;
      lines[k][idx[k]] = x[k] - h + ((k & 1) === 0 ? inEven : inOdd);
      idx[k] = idx[k] + 1 === len ? 0 : idx[k] + 1;
      // Orthogonal alternating signs decorrelate L & R tank taps cleanly
      const sgn = (k & 2) === 0 ? 1 : -1;
      if ((k & 1) === 0) tl += x[k] * sgn;
      else tr += x[k] * sgn;
    }

    // Orthogonal dipole lateral-wall expansion in the late concert-hall tank (wraps soundstage around listener)
    const rawTankL = (tl * 0.86 + tr * 0.18) * 0.34;
    const rawTankR = (tr * 0.86 - tl * 0.18) * 0.34;
    const tankMid = 0.5 * (rawTankL + rawTankR);
    const tankSide = 0.5 * (rawTankL - rawTankR);
    let wl = wallL * earlyGain + tankMid * 0.74 + tankSide * 1.62;
    let wr = wallR * earlyGain + tankMid * 0.74 - tankSide * 1.62;

    hpL = hpA * hpL + (1 - hpA) * wl;
    hpR = hpA * hpR + (1 - hpA) * wr;
    outL[i] = wl - hpL;
    outR[i] = wr - hpR;
  }
  return [outL, outR];
}

/**
 * Place a stereo track onto a 54 cm Spaced-AB / ORTF Concert Microphone Stage:
 *   - Exact physical time-of-flight Inter-Channel Time Difference (ITD up to +/- 1.24 ms)
 *   - Subtle 3.5 kHz acoustic baffle high-frequency shadow on the far microphone
 *   - Strict constant-power energy conservation (`gNear^2 + gFar^2 === 2 * gain^2`)
 * When `useSpacedMic` is false or `|pan| < 0.015`, reduces identically to zero-delay constant-power pan.
 */
export function placeOnSpacedAbStage(
  buf: [Float32Array, Float32Array],
  pan: number,
  gain: number,
  lowCutHz: number,
  sampleRate: number,
  useSpacedMic: boolean,
): void {
  const n = buf[0].length;
  if (!n) return;

  if (lowCutHz > 0) {
    const a = Math.exp((-2 * Math.PI * lowCutHz) / sampleRate);
    for (let c = 0; c < 2; c++) {
      const x = buf[c];
      let lp = 0;
      for (let i = 0; i < n; i++) {
        lp = a * lp + (1 - a) * x[i];
        x[i] -= lp;
      }
    }
  }

  if (!useSpacedMic || Math.abs(pan) < 0.015 || sampleRate < 8000) {
    const angle = ((pan + 1) * Math.PI) / 4;
    const gl = Math.cos(angle) * Math.SQRT2 * gain;
    const gr = Math.sin(angle) * Math.SQRT2 * gain;
    const L = buf[0];
    const R = buf[1];
    for (let i = 0; i < n; i++) {
      L[i] *= gl;
      R[i] *= gr;
    }
    return;
  }

  const clampedPan = Math.max(-1, Math.min(1, pan));
  // Spaced-AB combines authentic ILD with physical time-of-flight ITD precedence localization
  const effAngle = ((clampedPan * 0.82 + 1) * Math.PI) / 4;
  const gl = Math.cos(effAngle) * Math.SQRT2 * gain;
  const gr = Math.sin(effAngle) * Math.SQRT2 * gain;

  const rad = clampedPan * ((52 * Math.PI) / 180);
  const micSpacingM = 0.54;
  const delaySamples = Math.abs((micSpacingM * Math.sin(rad)) / 343.0) * sampleRate;
  const shadowMix = 0.24 * Math.abs(Math.sin(rad));
  const shadowLpA = 1 - Math.exp((-2 * Math.PI * 3500) / sampleRate);

  if (clampedPan > 0) {
    // Stage Right -> arrives at Right mic first; Left mic delayed by `delaySamples` with baffle HF shadow
    const R = buf[1];
    for (let i = 0; i < n; i++) R[i] *= gr;

    const origL = buf[0].slice();
    const L = buf[0];
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const p = i - delaySamples;
      let delayed = 0;
      if (p >= 0) {
        const j = p | 0;
        const f = p - j;
        const j1 = j + 1 < n ? j + 1 : j;
        delayed = origL[j] + (origL[j1] - origL[j]) * f;
      }
      lp += shadowLpA * (delayed - lp);
      L[i] = ((1 - shadowMix) * delayed + shadowMix * lp) * gl;
    }
  } else {
    // Stage Left -> arrives at Left mic first; Right mic delayed by `delaySamples` with baffle HF shadow
    const L = buf[0];
    for (let i = 0; i < n; i++) L[i] *= gl;

    const origR = buf[1].slice();
    const R = buf[1];
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const p = i - delaySamples;
      let delayed = 0;
      if (p >= 0) {
        const j = p | 0;
        const f = p - j;
        const j1 = j + 1 < n ? j + 1 : j;
        delayed = origR[j] + (origR[j1] - origR[j]) * f;
      }
      lp += shadowLpA * (delayed - lp);
      R[i] = ((1 - shadowMix) * delayed + shadowMix * lp) * gr;
    }
  }
}

/**
 * Mono-Safe Out-of-Speaker 3D Transaural Concert Stage (`185..5200 Hz` Crosstalk Canceller + Blumlein Air):
 *   1. Anchors `< 130 Hz` warm bass foundation phase-coherently in the center (zero bass cancellation).
 *   2. Applies band-limited (`185..5200 Hz`) recursive transaural speaker crosstalk cancellation
 *      (`tau = 0.23 ms` inter-ear delta for ~28 cm laptop/desktop speakers + `2*tau` anti-comb compensation),
 *      physically cancelling opposite-speaker acoustic bleed at the listener's ears so the soundfield
 *      detaches from the physical speaker grilles into a 3D wrap-around concert stage!
 */
export function applyTransauralConcertStage(
  l: Float32Array,
  r: Float32Array,
  sampleRate: number,
  strength = 1.0,
): void {
  const n = l.length;
  if (n < 64 || strength <= 0 || sampleRate < 16000) return;
  const s = Math.max(0, Math.min(1.2, strength));

  // Exact 2nd-order Butterworth Biquad Lowpass & Highpass at 135 Hz so <135 Hz Side energy drops at -24 dB/oct!
  const makeBiquad = (type: 'lp' | 'hp', fc: number, q = Math.SQRT1_2) => {
    const w0 = (2 * Math.PI * fc) / sampleRate;
    const cw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (type === 'lp' ? (1 - cw) * 0.5 : (1 + cw) * 0.5) / a0;
    const b1 = (type === 'lp' ? 1 - cw : -(1 + cw)) / a0;
    const b2 = b0;
    const a1 = (-2 * cw) / a0;
    const a2 = (1 - alpha) / a0;
    let z1 = 0;
    let z2 = 0;
    return (x: number): number => {
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      return y;
    };
  };

  const lpBassL = makeBiquad('lp', 135);
  const lpBassR = makeBiquad('lp', 135);
  const hpStageL = makeBiquad('hp', 135);
  const hpStageR = makeBiquad('hp', 135);
  const hpSideGuard = makeBiquad('hp', 155);

  // Band-limited 195..5200 Hz transaural crosstalk band (leaves >6 kHz air silky and un-combed)
  const hpXtL = makeBiquad('hp', 195);
  const hpXtR = makeBiquad('hp', 195);
  const xtLpA = 1 - Math.exp((-2 * Math.PI * 5200) / sampleRate);
  let xtLpL = 0;
  let xtLpR = 0;

  const dXt = Math.max(2, Math.round(0.00023 * sampleRate)); // ~11 samples @ 48 kHz (0.229 ms)
  const ringLen = 2 * dXt + 4;
  const xtRingL = new Float32Array(ringLen);
  const xtRingR = new Float32Array(ringLen);
  let wp = 0;

  const alpha = 0.58 * s;
  const beta2 = 0.20 * s;
  const midGain = 1 - 0.24 * s;
  const sideGain = 1 + 0.54 * s;

  for (let i = 0; i < n; i++) {
    const xL = l[i];
    const xR = r[i];

    const lowMono = 0.5 * (lpBassL(xL) + lpBassR(xR));
    // Invert 2nd-order Butterworth HP relative to LP so 135 Hz crossover sums flat without a phase dip
    const hiL = -hpStageL(xL);
    const hiR = -hpStageR(xR);

    xtLpL += xtLpA * (hpXtL(hiL) - xtLpL);
    xtLpR += xtLpA * (hpXtR(hiR) - xtLpR);

    xtRingL[wp] = xtLpL;
    xtRingR[wp] = xtLpR;

    let p1 = wp - dXt;
    if (p1 < 0) p1 += ringLen;
    let p2 = wp - 2 * dXt;
    if (p2 < 0) p2 += ringLen;

    const holoL = hiL - alpha * xtRingR[p1] + beta2 * xtRingL[p2];
    const holoR = hiR - alpha * xtRingL[p1] + beta2 * xtRingR[p2];

    wp = wp + 1 === ringLen ? 0 : wp + 1;

    const midH = 0.5 * (holoL + holoR);
    const cleanSideH = hpSideGuard(0.5 * (holoL - holoR));

    l[i] = lowMono * 1.04 + midH * midGain + cleanSideH * sideGain;
    r[i] = lowMono * 1.04 + midH * midGain - cleanSideH * sideGain;
  }
}

/**
 * Punch-Preserving Out-of-Speaker 3D Electronic Stage (`applyElectronic3DStage`):
 *   1. Hard-locks `< 155 Hz` kick & sub-bass energy phase-coherently in dead center (`-24 dB/oct` Side cut)
 *      for maximum chest slam.
 *   2. Real-time Fast-Crest Transient Guard (`1.8 ms` attack / `40 ms` release): detects sharp kick/snare/clap
 *      transients and momentarily ducks cross-ear cancellation during drum impacts so transients crack
 *      right in front of the listener with zero phase smearing, then blooms open between hits so
 *      pads, supersaws, leads, arps, and stereo fx float 1-2 meters outside laptop/desktop speakers!
 */
export function applyElectronic3DStage(
  l: Float32Array,
  r: Float32Array,
  sampleRate: number,
  strength = 0.92,
): void {
  const n = l.length;
  if (n < 64 || strength <= 0 || sampleRate < 16000) return;
  const s = Math.max(0, Math.min(1.15, strength));

  const makeBiquad = (type: 'lp' | 'hp', fc: number, q = Math.SQRT1_2) => {
    const w0 = (2 * Math.PI * fc) / sampleRate;
    const cw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (type === 'lp' ? (1 - cw) * 0.5 : (1 + cw) * 0.5) / a0;
    const b1 = (type === 'lp' ? 1 - cw : -(1 + cw)) / a0;
    const b2 = b0;
    const a1 = (-2 * cw) / a0;
    const a2 = (1 - alpha) / a0;
    let z1 = 0;
    let z2 = 0;
    return (x: number): number => {
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      return y;
    };
  };

  // Tight 155 Hz club sub-bass mono crossover
  const lpSubL = makeBiquad('lp', 155);
  const lpSubR = makeBiquad('lp', 155);
  const hpTopL = makeBiquad('hp', 155);
  const hpTopR = makeBiquad('hp', 155);
  const hpSideGuard = makeBiquad('hp', 180);

  // 220..5400 Hz transaural laptop speaker crosstalk cancellation band
  const hpXtL = makeBiquad('hp', 220);
  const hpXtR = makeBiquad('hp', 220);
  const xtLpA = 1 - Math.exp((-2 * Math.PI * 5400) / sampleRate);
  let xtLpL = 0;
  let xtLpR = 0;

  // Fast transient detector on mid channel to protect drum cracks from phase softening
  const fastAtk = Math.exp(-1 / (0.0018 * sampleRate));
  const fastRel = Math.exp(-1 / (0.040 * sampleRate));
  const slowA = Math.exp(-1 / (0.095 * sampleRate));
  let envFast = 0;
  let envSlow = 1e-6;

  const dXt = Math.max(2, Math.round(0.00023 * sampleRate));
  const ringLen = 2 * dXt + 4;
  const xtRingL = new Float32Array(ringLen);
  const xtRingR = new Float32Array(ringLen);
  let wp = 0;

  const baseAlpha = 0.52 * s;
  const baseBeta2 = 0.17 * s;

  for (let i = 0; i < n; i++) {
    const xL = l[i];
    const xR = r[i];

    // Detect sharp drum/percussion transient spikes
    const absMid = 0.5 * Math.abs(xL + xR);
    envFast = absMid > envFast ? fastAtk * envFast + (1 - fastAtk) * absMid : fastRel * envFast + (1 - fastRel) * absMid;
    envSlow = slowA * envSlow + (1 - slowA) * absMid;
    const crest = envFast / (envSlow + 1e-6);
    // When crest > 1.75 (kick/snare hit!), smoothly duck crosstalk canceller down to 0.35x so transient cracks dead-center!
    const transKeep = crest > 1.75 ? Math.max(0.35, 1 - (crest - 1.75) * 0.32) : 1.0;

    const lowMono = 0.5 * (lpSubL(xL) + lpSubR(xR));
    const hiL = -hpTopL(xL);
    const hiR = -hpTopR(xR);

    xtLpL += xtLpA * (hpXtL(hiL) - xtLpL);
    xtLpR += xtLpA * (hpXtR(hiR) - xtLpR);

    xtRingL[wp] = xtLpL;
    xtRingR[wp] = xtLpR;

    let p1 = wp - dXt;
    if (p1 < 0) p1 += ringLen;
    let p2 = wp - 2 * dXt;
    if (p2 < 0) p2 += ringLen;

    const alpha = baseAlpha * transKeep;
    const beta2 = baseBeta2 * transKeep;
    const holoL = hiL - alpha * xtRingR[p1] + beta2 * xtRingL[p2];
    const holoR = hiR - alpha * xtRingL[p1] + beta2 * xtRingR[p2];
    wp = wp + 1 === ringLen ? 0 : wp + 1;

    const midH = 0.5 * (holoL + holoR);
    const cleanSideH = hpSideGuard(0.5 * (holoL - holoR));
    const midGain = 1 - 0.18 * s * transKeep;
    const sideGain = 1 + 0.46 * s * (0.45 + 0.55 * transKeep);

    l[i] = lowMono * 1.05 + midH * midGain + cleanSideH * sideGain;
    r[i] = lowMono * 1.05 + midH * midGain - cleanSideH * sideGain;
  }
}
