/**
 * Built-in 3D Spatial Sound Effects (28 studio-grade Cinema / UI / Motion-Graphics cues).
 * Synthesized 100% offline via True-Stereo Hybrid 48-band OLA-IFFT + 6-peak phase-coherent
 * spectral envelopes fitted from CC0 reference recordings (`sfx-bank.ts`), upgraded with:
 *   1. 3D Binaural Doppler Fly-By Trajectories (`whoosh`, `whoosh-air`, `whoosh-fast`, `swipe`, `swoosh`):
 *      Dynamic time-of-flight ITD (+/- 0.65 ms), head-shadow pinna filtering, aerodynamic Doppler
 *      pitch bend, and 28 cm laptop-speaker transaural crosstalk cancellation.
 *   2. 3D Cascading Stereo Arcs (`gliss-guzheng`, `bell-tree`, `shimmer`, `data-reveal`):
 *      Per-frame holographic horizon sweep with decorrelated stereo shimmer.
 *   3. Cinema Horizon Swells & Sub-Anchored Impacts (`riser`, `downlifter`, `swell`, `cymbal-swell`,
 *      `impact`, `boom`, `hit`, `thud-soft`):
 *      Phase-locked <150 Hz chest slam paired with wide out-of-speaker lateral surround air.
 */
import {
  SFX_BANK,
  SFX_BANK_HOP,
  SFX_BANK_NBANDS,
  SFX_BANK_NFFT,
  SFX_BANK_NPEAKS,
  type SfxSpectralEntry,
} from './sfx-bank.js';

export const SFX_NAMES = [
  // Original 14 (upgraded to 3D spectral OLA-IFFT)
  'whoosh', 'riser', 'downlifter', 'swell', 'impact', 'boom', 'hit',
  'pop', 'click', 'tick', 'type', 'glitch', 'shimmer', 'chime',
  // New 14 Video / Motion-Graphics / UI cues
  'whoosh-air', 'whoosh-fast', 'swipe', 'swoosh', 'cymbal-swell',
  'gliss-guzheng', 'bell-tree', 'plop', 'drop-ui', 'toggle',
  'confirm', 'glass-ding', 'data-reveal', 'thud-soft',
] as const;
export type SfxName = (typeof SFX_NAMES)[number];

export const SFX_DURATION: Record<SfxName, number> = {
  whoosh: 0.60,
  riser: 2.00,
  downlifter: 1.60,
  swell: 1.80,
  impact: 1.10,
  boom: 1.80,
  hit: 0.51,
  pop: 0.21,
  click: 0.04,
  tick: 0.04,
  type: 0.12,
  glitch: 0.20,
  shimmer: 1.80,
  chime: 0.69,
  'whoosh-air': 0.42,
  'whoosh-fast': 0.48,
  swipe: 0.84,
  swoosh: 0.34,
  'cymbal-swell': 2.20,
  'gliss-guzheng': 1.60,
  'bell-tree': 2.20,
  plop: 0.24,
  'drop-ui': 0.20,
  toggle: 0.12,
  confirm: 0.54,
  'glass-ding': 0.28,
  'data-reveal': 1.80,
  'thud-soft': 0.55,
};

/**
 * Where the anchor sits inside the buffer, 0 = first sample, 1 = last.
 * Placement is `start = at - anchor * duration`.
 */
export const SFX_ANCHOR: Record<SfxName, number> = {
  whoosh: 0.50,
  riser: 1.00,
  downlifter: 0.00,
  swell: 0.92,
  impact: 0.00,
  boom: 0.00,
  hit: 0.00,
  pop: 0.00,
  click: 0.00,
  tick: 0.00,
  type: 0.00,
  glitch: 0.00,
  shimmer: 0.00,
  chime: 0.00,
  'whoosh-air': 0.50,
  'whoosh-fast': 0.45,
  swipe: 0.45,
  swoosh: 0.45,
  'cymbal-swell': 0.95,
  'gliss-guzheng': 0.00,
  'bell-tree': 0.00,
  plop: 0.00,
  'drop-ui': 0.00,
  toggle: 0.00,
  confirm: 0.00,
  'glass-ding': 0.00,
  'data-reveal': 0.00,
  'thud-soft': 0.00,
};

export interface SfxRender {
  type: SfxName;
  duration: number;
  size: number;
  /** Semitone offset, already including the per-hit variation. */
  pitch: number;
  brightness: number;
  direction?: 'in' | 'out';
}

const FLYBY_SFX: ReadonlySet<SfxName> = new Set([
  'whoosh', 'whoosh-air', 'whoosh-fast', 'swipe', 'swoosh',
]);
const CASCADE_SFX: ReadonlySet<SfxName> = new Set([
  'gliss-guzheng', 'bell-tree', 'shimmer', 'data-reveal',
]);
const HORIZON_SWELL_SFX: ReadonlySet<SfxName> = new Set([
  'riser', 'downlifter', 'swell', 'cymbal-swell',
]);
const CINEMA_IMPACT_SFX: ReadonlySet<SfxName> = new Set([
  'impact', 'boom', 'hit', 'thud-soft',
]);

const REF_SR = 48000;
const NFFT = SFX_BANK_NFFT;
const HOP = SFX_BANK_HOP;
const HALF = NFFT >> 1;
const NBANDS = SFX_BANK_NBANDS;
const NPEAKS = SFX_BANK_NPEAKS;

const BAND_BINS: Int32Array = (() => {
  const arr = new Int32Array(NBANDS + 1);
  for (let b = 0; b <= NBANDS; b++) {
    const f = 25 * Math.pow(20500 / 25, b / NBANDS);
    arr[b] = Math.max(1, Math.min(HALF, Math.round((f * NFFT) / REF_SR)));
  }
  return arr;
})();

const HANN: Float64Array = (() => {
  const w = new Float64Array(NFFT);
  for (let i = 0; i < NFFT; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT);
  return w;
})();

const DECODED_CACHE = new Map<string, Uint8Array>();

function decodeBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function getBytes(name: string, entry: SfxSpectralEntry): Uint8Array {
  let bytes = DECODED_CACHE.get(name);
  if (!bytes) {
    bytes = decodeBase64(entry.b64);
    DECODED_CACHE.set(name, bytes);
  }
  return bytes;
}

function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wR = Math.cos(ang);
    const wI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uR = re[i + j];
        const uI = im[i + j];
        const vR = re[i + j + half] * cr - im[i + j + half] * ci;
        const vI = re[i + j + half] * ci + im[i + j + half] * cr;
        re[i + j] = uR + vR;
        im[i + j] = uI + vI;
        re[i + j + half] = uR - vR;
        im[i + j + half] = uI - vI;
        const nr = cr * wR - ci * wI;
        ci = cr * wI + ci * wR;
        cr = nr;
      }
    }
  }
}

function ifftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 0; i < n; i++) im[i] = -im[i];
  fftInPlace(re, im);
  const inv = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= inv;
    im[i] = -im[i] * inv;
  }
}

/**
 * Band-limited (220..5600 Hz) Transaural Speaker Crosstalk Canceller for 3D out-of-speaker SFX projection,
 * keeping <160 Hz sub-bass impacts phase-locked in the center and zero-delaying initial transient attacks!
 */
function applySfxTransauralProjection(
  l: Float32Array,
  r: Float32Array,
  sr: number,
  amount: number,
  preserveDirection = false,
): void {
  const n = l.length;
  if (n < 48 || amount <= 0 || sr < 16000) return;

  const dXt = Math.max(2, Math.round(0.00023 * sr)); // ~11 samples @ 48 kHz
  const ringLen = 2 * dXt + 4;
  const ringL = new Float32Array(ringLen);
  const ringR = new Float32Array(ringLen);
  let wp = 0;

  const hpA = Math.exp((-2 * Math.PI * 220) / sr);
  const lpA = 1 - Math.exp((-2 * Math.PI * 5600) / sr);
  let hpInL = 0, hpOutL = 0, bpL = 0;
  let hpInR = 0, hpOutR = 0, bpR = 0;

  const alpha = 0.52 * amount;
  const beta2 = 0.17 * amount;
  const sideBoost = 1 + 0.36 * amount;
  const midTrim = 1 - 0.14 * amount;

  // Keep <160 Hz bass strictly centered
  const subLpA = 1 - Math.exp((-2 * Math.PI * 160) / sr);
  let subL = 0;
  let subR = 0;

  for (let i = 0; i < n; i++) {
    const xL = l[i];
    const xR = r[i];

    hpOutL = hpA * (hpOutL + xL - hpInL);
    hpInL = xL;
    bpL += lpA * (hpOutL - bpL);

    hpOutR = hpA * (hpOutR + xR - hpInR);
    hpInR = xR;
    bpR += lpA * (hpOutR - bpR);

    ringL[wp] = bpL;
    ringR[wp] = bpR;

    let p1 = wp - dXt;
    if (p1 < 0) p1 += ringLen;
    let p2 = wp - 2 * dXt;
    if (p2 < 0) p2 += ringLen;

    const holoL = xL - alpha * ringR[p1] + beta2 * ringL[p2];
    const holoR = xR - alpha * ringL[p1] + beta2 * ringR[p2];
    wp = wp + 1 === ringLen ? 0 : wp + 1;

    subL += subLpA * (holoL - subL);
    subR += subLpA * (holoR - subR);
    if (preserveDirection) {
      // Pure asymmetric transaural crosstalk cancellation: cancels opposite-speaker bleed at the far ear
      // WITHOUT forcing |L|===|R| at half-wavelength ITD frequencies!
      const subMid = 0.5 * (subL + subR);
      l[i] = subMid + (holoL - subL);
      r[i] = subMid + (holoR - subR);
    } else {
      const hiSide = 0.5 * ((holoL - subL) - (holoR - subR));
      const fullMid = 0.5 * (holoL + holoR);
      l[i] = fullMid * midTrim + hiSide * sideBoost;
      r[i] = fullMid * midTrim - hiSide * sideBoost;
    }
  }
}

function resampleChannel(src: Float32Array, refLen: number, targetLen: number, ratio: number): Float32Array {
  if (ratio === 1) {
    return refLen === targetLen ? src : src.subarray(0, targetLen);
  }
  const out = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    if (i0 + 1 >= refLen) break;
    const f = pos - i0;
    out[i] = src[i0] * (1 - f) + src[i0 + 1] * f;
  }
  return out;
}

export function renderSfx(e: SfxRender, sampleRate: number, rand: () => number): [Float32Array, Float32Array] {
  const entry = SFX_BANK[e.type];
  const dur = Math.max(0.02, e.duration);
  const targetLen = Math.max(1, Math.ceil(dur * sampleRate));
  if (!entry) return [new Float32Array(targetLen), new Float32Array(targetLen)];

  const isFlyby = FLYBY_SFX.has(e.type);
  const isCascade = CASCADE_SFX.has(e.type);
  const isSwell = HORIZON_SWELL_SFX.has(e.type);
  const isImpact = CINEMA_IMPACT_SFX.has(e.type);
  const isGlitch = e.type === 'glitch';

  const bytes = getBytes(e.type, entry);
  const stride = entry.tonal ? NBANDS + NPEAKS * 2 : NBANDS;
  const refLen = Math.max(NFFT, Math.ceil(dur * REF_SR));
  const outL48 = new Float32Array(refLen);
  const outR48 = new Float32Array(refLen);

  const reL = new Float64Array(NFFT);
  const imL = new Float64Array(NFFT);
  const reR = new Float64Array(NFFT);
  const imR = new Float64Array(NFFT);
  const phases = new Float64Array(HALF + 1);
  for (let k = 0; k <= HALF; k++) {
    phases[k] = rand() * Math.PI * 2;
  }
  const flyDir = e.direction === 'out' ? -1 : 1;

  // Keep pitchRatio strictly constant across OLA frames so FFT bins never hop discretely mid-sweep;
  // true continuous aerodynamic Doppler shift is applied in the fractional time-domain trajectory stage below.
  const pitchRatio = Math.pow(2, e.pitch / 12);
  const tiltSlope = (e.brightness - 0.5) * 1.6;
  const reverse = e.direction === 'out' && isFlyby;

  // Sub-185 Hz bin cutoff (`k <= 4` @ 48kHz / 1024 FFT ~= 187.5 Hz) stays phase-coherent in L & R for chest punch!
  const SUB_LOCK_BIN = Math.max(3, Math.round((175 * NFFT) / REF_SR));
  // On flyby cues, gently suppress <260 Hz narrowband OLA bins (`k <= 5`) which otherwise Rayleigh-bubble when stretched;
  // continuous sample-rate Cytomic SVF vortex synthesis below provides silky, bubble-free chest & air turbulence!
  const FLYBY_OLA_HP_BIN = Math.max(5, Math.round((260 * NFFT) / REF_SR));

  // Coherent point-source projectile (`0.03`) on flybys so L->R trajectory + ITD localize sharply; wide surround (`0.80..0.88`) on swells/impacts
  const baseDecor = isFlyby ? 0.03 : isCascade || isSwell ? 0.88 : isImpact || isGlitch ? 0.80 : 0.36;

  const nOutFrames = Math.max(1, Math.floor((refLen - NFFT) / HOP) + 1);
  for (let fi = 0; fi < nOutFrames; fi++) {
    const u = nOutFrames > 1 ? fi / (nOutFrames - 1) : 0;
    const srcU = reverse ? 1 - u : u;
    const srcPos = srcU * Math.max(0, entry.nFrames - 1);
    const f0 = Math.min(entry.nFrames - 1, Math.floor(srcPos));
    const f1 = Math.min(entry.nFrames - 1, f0 + 1);
    const frac = srcPos - f0;
    const off0 = f0 * stride;
    const off1 = f1 * stride;

    // Smooth aerodynamic spectral brightness arc on flybys
    const frameTilt = tiltSlope + (isFlyby ? 0.45 * Math.sin(Math.PI * u) - 0.16 * u : 0);

    // Horizon swell stereo expansion: riser starts focused in center (0.25) and blooms to wide 3D wrap-around (0.96) at arrival!
    const frameDecor = isSwell
      ? (e.type === 'downlifter' ? 0.94 - 0.55 * u : 0.24 + 0.72 * Math.pow(u, 1.3))
      : baseDecor;
    const rho = Math.max(0, Math.min(1, 1 - frameDecor));
    const qRho = Math.sqrt(Math.max(0, 1 - rho * rho));

    reL.fill(0);
    imL.fill(0);
    reR.fill(0);
    imR.fill(0);

    // 1. True-Stereo 48-band organic spectral texture
    for (let b = 0; b < NBANDS; b++) {
      const q = bytes[off0 + b] * (1 - frac) + bytes[off1 + b] * frac;
      if (q <= 1) continue;
      const tilt = Math.pow(2, frameTilt * (b / NBANDS - 0.45));
      const amp = Math.pow(10, ((q / 255) * 72 - 72) / 20) * tilt;
      const k0 = Math.max(1, Math.min(HALF - 1, Math.round(BAND_BINS[b] * pitchRatio)));
      const k1 = Math.max(k0 + 1, Math.min(HALF, Math.round(BAND_BINS[b + 1] * pitchRatio)));
      for (let k = k0; k < k1; k++) {
        const binGain = isFlyby && k <= FLYBY_OLA_HP_BIN ? 0.12 * (k / FLYBY_OLA_HP_BIN) : 1.0;
        const aBin = amp * binGain;
        const phL = rand() * Math.PI * 2;
        const cL = Math.cos(phL);
        const sL = Math.sin(phL);
        reL[k] += aBin * cL;
        imL[k] += aBin * sL;
        if (k <= SUB_LOCK_BIN) {
          reR[k] += aBin * cL;
          imR[k] += aBin * sL;
        } else {
          const ph2 = rand() * Math.PI * 2;
          reR[k] += aBin * (rho * cL + qRho * Math.cos(ph2));
          imR[k] += aBin * (rho * sL + qRho * Math.sin(ph2));
        }
      }
    }

    // 2. Phase-coherent tonal peaks (chimes, guzheng gliss, bell-tree, data-reveal, UI accents)
    if (entry.tonal) {
      for (let p = 0; p < NPEAKS; p++) {
        const rawK = bytes[off0 + NBANDS + p * 2];
        const q = bytes[off0 + NBANDS + p * 2 + 1];
        if (rawK === 0 || q <= 1) continue;
        const k = Math.max(1, Math.min(HALF - 1, Math.round(rawK * pitchRatio)));
        const tilt = Math.pow(2, frameTilt * (k / HALF - 0.3));
        const amp = Math.pow(10, ((q / 255) * 72 - 72) / 20) * tilt;
        phases[k] = (phases[k] + (2 * Math.PI * k * HOP) / NFFT) % (Math.PI * 2);
        // Subtle spatial shimmer phase offset across stereo tonal partials above sub cutoff
        const spatialDphi = k <= SUB_LOCK_BIN ? 0 : (isCascade ? 0.55 * Math.sin(p * 1.7 + u * 4.0) : 0.22 * ((p & 1) ? 1 : -1));
        reL[k] += amp * Math.cos(phases[k]);
        imL[k] += amp * Math.sin(phases[k]);
        reR[k] += amp * Math.cos(phases[k] + spatialDphi);
        imR[k] += amp * Math.sin(phases[k] + spatialDphi);
      }
    }

    for (let k = 1; k < HALF; k++) {
      reL[NFFT - k] = reL[k];
      imL[NFFT - k] = -imL[k];
      reR[NFFT - k] = reR[k];
      imR[NFFT - k] = -imR[k];
    }
    ifftInPlace(reL, imL);
    ifftInPlace(reR, imR);

    const pos = fi * HOP;
    for (let i = 0; i < NFFT && pos + i < refLen; i++) {
      const w = HANN[i];
      outL48[pos + i] += reL[i] * w;
      outR48[pos + i] += reR[i] * w;
    }
  }

  // Continuous sample-rate Dual-Vortex Aerodynamic Turbulence Layer for all 5 Fly-By cues:
  // Eliminates 1024-pt low-bin OLA bubbling while providing full-bandwidth (150..8500 Hz) silky 3D pinna/ITD air cues!
  if (isFlyby) {
    let olaPeak = 0;
    for (let i = 0; i < refLen; i++) {
      const a = Math.max(Math.abs(outL48[i]), Math.abs(outR48[i]));
      if (a > olaPeak) olaPeak = a;
    }
    const olaInv = olaPeak > 1e-6 ? 1 / olaPeak : 0;

    const anchor = SFX_ANCHOR[e.type] ?? 0.5;
    const brightMul = Math.pow(2, (e.brightness - 0.5) * 1.1);
    const fScale = Math.max(0.45, Math.min(2.4, pitchRatio * brightMul));

    let f1Lo = 175, f1Hi = 1650, q1 = 1.25;
    let f2Lo = 680, f2Hi = 5200, q2 = 0.85;
    let olaMix = 0.22, vortexMix = 0.88, airGain = 0.36, bellPow = 2.4;
    if (e.type === 'whoosh-air') {
      f1Lo = 310; f1Hi = 2850; q1 = 0.95;
      f2Lo = 1250; f2Hi = 7800; q2 = 0.75;
      olaMix = 0.24; vortexMix = 0.86; airGain = 0.52; bellPow = 2.2;
    } else if (e.type === 'whoosh-fast') {
      f1Lo = 240; f1Hi = 2450; q1 = 1.45;
      f2Lo = 920; f2Hi = 6400; q2 = 0.95;
      olaMix = 0.45; vortexMix = 0.68; airGain = 0.42; bellPow = 3.1;
    } else if (e.type === 'swipe') {
      f1Lo = 380; f1Hi = 3400; q1 = 1.35;
      f2Lo = 1350; f2Hi = 8200; q2 = 0.90;
      olaMix = 0.68; vortexMix = 0.42; airGain = 0.46; bellPow = 2.9;
    } else if (e.type === 'swoosh') {
      f1Lo = 220; f1Hi = 2050; q1 = 1.15;
      f2Lo = 820; f2Hi = 5600; q2 = 0.85;
      olaMix = 0.60; vortexMix = 0.50; airGain = 0.38; bellPow = 2.5;
    }

    const k1Damp = 1 / q1;
    const k2Damp = 1 / q2;
    let s1a = 0, s1b = 0;
    let s2a = 0, s2b = 0;
    let pink = 0;

    for (let i = 0; i < refLen; i++) {
      const u = i / Math.max(1, refLen - 1);
      const bell = u <= anchor
        ? Math.sin(0.5 * Math.PI * (u / Math.max(0.05, anchor)))
        : Math.sin(0.5 * Math.PI * ((1 - u) / Math.max(0.05, 1 - anchor)));
      const sweep = Math.pow(Math.max(0, bell), bellPow);

      // Triangular-PDF turbulence + gentle pink airflow correlation (zero crackle, silky jet rush)
      const wn = (rand() + rand() - 1);
      pink = 0.82 * pink + 0.18 * wn;
      const airSrc = 0.62 * wn + 0.95 * pink;

      const fc1 = Math.min(14500, Math.max(55, (f1Lo + (f1Hi - f1Lo) * sweep) * fScale));
      const g1 = Math.tan((Math.PI * fc1) / REF_SR);
      const a1 = 1 / (1 + g1 * (g1 + k1Damp));
      const a2 = g1 * a1;
      const v1 = a1 * s1a + a2 * (airSrc - s1b);
      const v2 = s1b + a2 * s1a + g1 * a2 * (airSrc - s1b);
      s1a = 2 * v1 - s1a;
      s1b = 2 * v2 - s1b;
      const bp1 = v1 * k1Damp;

      const fc2 = Math.min(16500, Math.max(140, (f2Lo + (f2Hi - f2Lo) * Math.pow(sweep, 1.25)) * fScale));
      const g2 = Math.tan((Math.PI * fc2) / REF_SR);
      const b1 = 1 / (1 + g2 * (g2 + k2Damp));
      const b2 = g2 * b1;
      const w1 = b1 * s2a + b2 * (wn - s2b);
      const w2 = s2b + b2 * s2a + g2 * b2 * (wn - s2b);
      s2a = 2 * w1 - s2a;
      s2b = 2 * w2 - s2b;
      const bp2 = w1 * k2Damp;

      // Tiny stereo micro-turbulence decorrelation (0.04) so projectile stays pinpoint-coherent for Binaural ITD
      const micro = 0.04 * (rand() - 0.5) * sweep;
      const vortex = (0.85 * bp1 + airGain * bp2) * (0.10 + 0.90 * sweep);
      outL48[i] = outL48[i] * olaInv * olaMix + (vortex + micro) * vortexMix;
      outR48[i] = outR48[i] * olaInv * olaMix + (vortex - micro) * vortexMix;
    }
  }

  // Apply dynamic 3D Binaural ITD + Radial Doppler + Head-Shadow trajectory on Fly-By (`whoosh`, `swipe`) & Cascade (`gliss-guzheng`, `bell-tree`, `data-reveal`)
  if (isFlyby || isCascade) {
    const srcL = outL48.slice();
    const srcR = outR48.slice();
    const maxAngleDeg = isFlyby ? 58 : 44;
    const maxDopplerSamples = isFlyby ? Math.min(420, refLen * 0.026) : 0;
    const headLpA = 1 - Math.exp((-2 * Math.PI * 2600) / REF_SR);
    let lpFarL = 0;
    let lpFarR = 0;

    const readHermite = (arr: Float32Array, d: number): number => {
      const pos = iRef - d;
      if (pos <= 0) return 0;
      const j = pos | 0;
      if (j === 0 || j + 2 >= refLen) {
        if (j + 1 >= refLen) return arr[refLen - 1];
        return arr[j] + (arr[j + 1] - arr[j]) * (pos - j);
      }
      const f = pos - j;
      const ym1 = arr[j - 1];
      const y0 = arr[j];
      const y1 = arr[j + 1];
      const y2 = arr[j + 2];
      const c1 = 0.5 * (y1 - ym1);
      const c2 = ym1 - 2.5 * y0 + 2 * y1 - 0.5 * y2;
      const c3 = 0.5 * (y2 - ym1) + 1.5 * (y0 - y1);
      return ((c3 * f + c2) * f + c1) * f + y0;
    };

    let iRef = 0;
    for (let i = 0; i < refLen; i++) {
      iRef = i;
      const u = i / Math.max(1, refLen - 1);
      // Smooth S-arc from -maxAngle -> 0 (at u=0.5 anchor!) -> +maxAngle
      const panArc = isFlyby
        ? flyDir * Math.sin((u - 0.5) * Math.PI)
        : flyDir * (2 * u - 1) * 0.88;
      const rad = panArc * ((maxAngleDeg * Math.PI) / 180);
      // Continuous physical radial propagation delay: decreases while approaching (+pitch), 0 at u=0.5 closest pass, increases while receding (-pitch)
      const dopplerDelay = maxDopplerSamples > 0
        ? maxDopplerSamples * ((Math.hypot(0.22, u - 0.5) - 0.22) / 0.32622)
        : 0;
      // Binaural Woodworth spherical-head ITD (~0.64 ms max at 58 deg -> ~31 samples @ 48kHz)
      const itdSamples = ((0.21 * (rad + Math.sin(rad))) / 343.0) * REF_SR;
      const dL = dopplerDelay + (itdSamples > 0 ? itdSamples : 0);   // panArc > 0 (right): Left ear arrives later
      const dR = dopplerDelay + (itdSamples < 0 ? -itdSamples : 0);  // panArc < 0 (left): Right ear arrives later

      const rawL = readHermite(srcL, dL);
      const rawR = readHermite(srcR, dR);
      lpFarL += headLpA * (rawL - lpFarL);
      lpFarR += headLpA * (rawR - lpFarR);

      // Pinna head-shadow + full constant-power 3D stage sweep (-75 deg Left -> 0 Center at anchor -> +75 deg Right)
      const shL = panArc > 0 ? 0.46 * panArc : 0;
      const shR = panArc < 0 ? 0.46 * (-panArc) : 0;
      const panAngle = ((panArc * (isFlyby ? 0.86 : 0.62) + 1) * Math.PI) / 4;
      const gL = Math.cos(panAngle) * Math.SQRT2;
      const gR = Math.sin(panAngle) * Math.SQRT2;

      outL48[i] = ((1 - shL) * rawL + shL * lpFarL) * gL;
      outR48[i] = ((1 - shR) * rawR + shR * lpFarR) * gR;
    }
  } else if (isGlitch) {
    // Rapid micro-binaural spatial scatter across 28ms grains
    const grain = Math.max(64, Math.round(0.028 * REF_SR));
    for (let g0 = 0; g0 < refLen; g0 += grain) {
      const side = ((g0 / grain) & 1) === 0 ? 1 : -1;
      const gL = side > 0 ? 1.14 : 0.72;
      const gR = side > 0 ? 0.72 : 1.14;
      const end = Math.min(refLen, g0 + grain);
      for (let i = g0; i < end; i++) {
        outL48[i] *= gL;
        outR48[i] *= gR;
      }
    }
  }

  // Project 3D out-of-speaker transaural field (strongest on cascades/swells/impacts, directional-preserving on flybys)
  const xtAmount = isFlyby ? 0.58 : isCascade || isSwell ? 0.85 : isImpact || isGlitch ? 0.72 : 0.35;
  applySfxTransauralProjection(outL48, outR48, REF_SR, xtAmount, isFlyby);

  // Envelope shaping & inverse-distance closest-pass peak calibration (anchors flyby peak strictly at u=0.50!)
  if (e.type === 'impact') {
    let impactPeak = 0;
    for (let i = 0; i < refLen; i++) {
      const a = Math.max(Math.abs(outL48[i]), Math.abs(outR48[i]));
      if (a > impactPeak) impactPeak = a;
    }
    const transientAmp = (impactPeak > 1e-6 ? impactPeak : 1) * 0.28;
    for (let i = 0; i < refLen; i++) {
      const t = i / REF_SR;
      const punch = 0.48 + 1.45 * Math.exp(-t / 0.022);
      // Coherent sub-kick transient snap in first 25 ms anchors physical attack cleanly at t ~ 8..22 ms
      const snap = transientAmp * Math.sin(2 * Math.PI * (52 + 90 * Math.exp(-t / 0.012)) * t) * Math.exp(-t / 0.020);
      outL48[i] = outL48[i] * punch + snap;
      outR48[i] = outR48[i] * punch + snap;
    }
  } else if (isFlyby) {
    for (let i = 0; i < refLen; i++) {
      const u = i / Math.max(1, refLen - 1);
      const prox = 0.18 + 0.82 * Math.pow(Math.sin(Math.PI * u), 3.0);
      outL48[i] *= prox;
      outR48[i] *= prox;
    }
  } else if (e.type === 'riser') {
    for (let i = 0; i < refLen; i++) {
      const u = i / Math.max(1, refLen - 1);
      const rise = 0.08 + 0.92 * Math.pow(u, 2.4);
      outL48[i] *= rise;
      outR48[i] *= rise;
    }
  }

  let pk = 0;
  for (let i = 0; i < refLen; i++) {
    const a = Math.max(Math.abs(outL48[i]), Math.abs(outR48[i]));
    if (a > pk) pk = a;
  }
  const calGain = Math.pow(10, entry.gainDb / 20) * Math.max(0.1, Math.min(1.8, e.size));
  const scale = pk > 1e-6 ? calGain / pk : 0;

  const isRiser = e.type === 'riser';
  const fiSmp = Math.min(Math.round(0.002 * REF_SR), refLen >> 2);
  const foSmp = Math.min(Math.round((isRiser ? 0.004 : 0.015) * REF_SR), refLen >> (isRiser ? 3 : 2));
  for (let i = 0; i < refLen; i++) {
    let g = scale;
    if (i < fiSmp) g *= i / fiSmp;
    if (i > refLen - foSmp) g *= Math.max(0, (refLen - i) / foSmp);
    outL48[i] *= g;
    outR48[i] *= g;
  }

  const ratio = REF_SR / sampleRate;
  return [
    resampleChannel(outL48, refLen, targetLen, ratio),
    resampleChannel(outR48, refLen, targetLen, ratio),
  ];
}
