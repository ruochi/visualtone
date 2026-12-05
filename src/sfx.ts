/**
 * Built-in sound effects (28 studio-grade Cinema / UI / Motion-Graphics cues).
 * Synthesized 100% offline via Hybrid 48-band OLA-IFFT + 6-peak phase-coherent
 * spectral envelopes fitted from CC0 reference recordings (`sfx-bank.ts`).
 *
 * `at` in the score is an anchor, not always the start:
 * a whoosh/swipe's anchor is its peak (~0.45–0.5), a riser/cymbal-swell's anchor
 * is the moment it arrives (~0.92–1.0), and impacts/UI clicks anchor at 0.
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
  // Original 14 (upgraded to spectral OLA-IFFT)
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

export function renderSfx(e: SfxRender, sampleRate: number, rand: () => number): Float32Array {
  const entry = SFX_BANK[e.type];
  const dur = Math.max(0.02, e.duration);
  const targetLen = Math.max(1, Math.ceil(dur * sampleRate));
  if (!entry) return new Float32Array(targetLen);

  const bytes = getBytes(e.type, entry);
  const stride = entry.tonal ? NBANDS + NPEAKS * 2 : NBANDS;
  const refLen = Math.max(NFFT, Math.ceil(dur * REF_SR));
  const out48 = new Float32Array(refLen);

  const re = new Float64Array(NFFT);
  const im = new Float64Array(NFFT);
  const phases = new Float64Array(HALF + 1);
  for (let k = 0; k <= HALF; k++) phases[k] = rand() * Math.PI * 2;

  const pitchRatio = Math.pow(2, e.pitch / 12);
  // Brightness tilt: 0.5 neutral, < 0.5 warmer, > 0.5 brighter
  const tiltSlope = (e.brightness - 0.5) * 1.6;
  const reverse = e.direction === 'out' && (e.type === 'whoosh' || e.type === 'whoosh-air' || e.type === 'whoosh-fast' || e.type === 'swipe' || e.type === 'swoosh');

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

    re.fill(0);
    im.fill(0);

    // 1. 48-band organic spectral texture
    for (let b = 0; b < NBANDS; b++) {
      const q = bytes[off0 + b] * (1 - frac) + bytes[off1 + b] * frac;
      if (q <= 1) continue;
      const tilt = Math.pow(2, tiltSlope * (b / NBANDS - 0.45));
      const amp = Math.pow(10, ((q / 255) * 72 - 72) / 20) * tilt;
      const k0 = Math.max(1, Math.min(HALF - 1, Math.round(BAND_BINS[b] * pitchRatio)));
      const k1 = Math.max(k0 + 1, Math.min(HALF, Math.round(BAND_BINS[b + 1] * pitchRatio)));
      for (let k = k0; k < k1; k++) {
        const ph = rand() * Math.PI * 2;
        re[k] += amp * Math.cos(ph);
        im[k] += amp * Math.sin(ph);
      }
    }

    // 2. Phase-coherent tonal peaks (for chimes, pops, clicks, guzheng gliss, bell tree)
    if (entry.tonal) {
      for (let p = 0; p < NPEAKS; p++) {
        const rawK = bytes[off0 + NBANDS + p * 2];
        const q = bytes[off0 + NBANDS + p * 2 + 1];
        if (rawK === 0 || q <= 1) continue;
        const k = Math.max(1, Math.min(HALF - 1, Math.round(rawK * pitchRatio)));
        const tilt = Math.pow(2, tiltSlope * (k / HALF - 0.3));
        const amp = Math.pow(10, ((q / 255) * 72 - 72) / 20) * tilt;
        phases[k] = (phases[k] + (2 * Math.PI * k * HOP) / NFFT) % (Math.PI * 2);
        re[k] += amp * Math.cos(phases[k]);
        im[k] += amp * Math.sin(phases[k]);
      }
    }

    for (let k = 1; k < HALF; k++) {
      re[NFFT - k] = re[k];
      im[NFFT - k] = -im[k];
    }
    ifftInPlace(re, im);

    const pos = fi * HOP;
    for (let i = 0; i < NFFT && pos + i < refLen; i++) {
      out48[pos + i] += re[i] * HANN[i];
    }
  }

  // Normalize peak cleanly and apply calibrated out-of-the-box gain & size
  let pk = 0;
  for (let i = 0; i < refLen; i++) {
    const a = Math.abs(out48[i]);
    if (a > pk) pk = a;
  }
  const calGain = Math.pow(10, entry.gainDb / 20) * Math.max(0.1, Math.min(1.8, e.size));
  let scale = pk > 1e-6 ? calGain / pk : 0;

  // Smooth short edge fades (and rising peak arrival for riser so anchor=1.0 lands cleanly)
  if (e.type === 'impact') {
    for (let i = 0; i < refLen; i++) {
      const t = i / REF_SR;
      out48[i] *= 0.65 + 0.85 * Math.exp(-t / 0.028);
    }
    pk = 0;
    for (let i = 0; i < refLen; i++) { const a = Math.abs(out48[i]); if (a > pk) pk = a; }
    scale = pk > 1e-6 ? calGain / pk : 0;
  }
  if (e.type === 'whoosh') {
    for (let i = 0; i < refLen; i++) {
      const u = i / Math.max(1, refLen - 1);
      out48[i] *= 0.35 + 0.65 * Math.pow(Math.sin(Math.PI * u), 2);
    }
    pk = 0;
    for (let i = 0; i < refLen; i++) { const a = Math.abs(out48[i]); if (a > pk) pk = a; }
    scale = pk > 1e-6 ? calGain / pk : 0;
  }
  const isRiser = e.type === 'riser';
  if (isRiser) {
    let rpk = 0;
    for (let i = 0; i < refLen; i++) {
      const u = i / Math.max(1, refLen - 1);
      out48[i] *= 0.08 + 0.92 * Math.pow(u, 2.4);
      const a = Math.abs(out48[i]);
      if (a > rpk) rpk = a;
    }
    const rScale = rpk > 1e-6 ? calGain / rpk : 0;
    const fiSmp = Math.min(Math.round(0.002 * REF_SR), refLen >> 2);
    const foSmp = Math.min(Math.round(0.004 * REF_SR), refLen >> 3);
    for (let i = 0; i < refLen; i++) {
      let g = rScale;
      if (i < fiSmp) g *= i / fiSmp;
      if (i > refLen - foSmp) g *= Math.max(0, (refLen - i) / foSmp);
      out48[i] *= g;
    }
  } else {
    const fiSmp = Math.min(Math.round(0.002 * REF_SR), refLen >> 2);
    const foSmp = Math.min(Math.round(0.015 * REF_SR), refLen >> 2);
    for (let i = 0; i < refLen; i++) {
      let g = scale;
      if (i < fiSmp) g *= i / fiSmp;
      if (i > refLen - foSmp) g *= Math.max(0, (refLen - i) / foSmp);
      out48[i] *= g;
    }
  }

  if (sampleRate === REF_SR) {
    return refLen === targetLen ? out48 : out48.subarray(0, targetLen);
  }
  // Linear resample if caller uses non-48kHz sample rate
  const resampled = new Float32Array(targetLen);
  const ratio = REF_SR / sampleRate;
  for (let i = 0; i < targetLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    if (i0 + 1 >= refLen) break;
    const f = pos - i0;
    resampled[i] = out48[i0] * (1 - f) + out48[i0 + 1] * f;
  }
  return resampled;
}
