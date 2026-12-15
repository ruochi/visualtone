/**
 * Flat Voice Plugin Registry & Built-In Procedural Physical Voices
 * (`visualtone/src/voices.ts`)
 *
 * Unifies musical instruments, pitched liquid/glass voices, natural environments,
 * and transition/UI FX into one flat sibling `instrument` namespace so AI models
 * never have to juggle overlapping `instrument` vs `sfx` schemas.
 *
 * Adding any new custom voice takes a single `registerVoice(name, { info, create })` call.
 */
import type { CompiledNote } from './compile.js';
import { Svf, midiToHz } from './dsp.js';
import type { Instrument, NoteContext, Stereo } from './render.js';
import type { Track } from './schema.js';
import { SFX_ANCHOR, SFX_DURATION, SFX_NAMES, renderSfx, type SfxName } from './sfx.js';

/** 8 mutually-exclusive, non-overlapping flat voice families for AI discovery. */
export type VoiceFamily =
  | 'keys'
  | 'strings'
  | 'plucked'
  | 'winds'
  | 'brass'
  | 'mallets'
  | 'drums'
  | 'fx';

export type VoiceFactory = (track: Track, notes: readonly CompiledNote[]) => Instrument;

export interface VoicePluginInfo {
  kind: 'synth' | 'drums' | 'sampled' | 'procedural';
  family?: VoiceFamily;
  range: [number, number];
  center: number;
  gain: number;
  pan: number;
  space: number;
  vocalDip: number;
  lowCut?: number;
  tail: number;
  unpitched?: boolean;
  roles?: Array<'rhythm' | 'bass' | 'harmony' | 'lead' | 'texture'>;
  genres?: string[];
  tags?: string[];
  description?: string;
}

export interface RegisteredVoice {
  info: VoicePluginInfo;
  create?: VoiceFactory;
}

// ============================================================================
// 1. Minnaert (1933) / Kees van den Doel (2005) Physical Liquid Acoustics Core
//    f0 = 3.0 / r_meters
//    d(f0) = 0.043 * f0 + 0.0014 * f0^1.5   (liquid super-linear thermal+radiation damping)
//    f(t)  = f0 * (1 + xi * d * t + 0.30 * (xi * d * t)^2)  (surface mass-reduction chirp)
// ============================================================================

function addMinnaertBubble(
  dstL: Float32Array,
  dstR: Float32Array,
  startSec: number,
  f0: number,
  amp: number,
  xi: number,
  pan: number,
  sr: number,
  dampScale = 1.0,
): void {
  const d = (0.043 * f0 + 0.0014 * Math.pow(f0, 1.5)) * dampScale;
  const dur = Math.min(0.45, 7.5 / Math.max(12, d));
  const i0 = Math.round(startSec * sr);
  const len = Math.ceil(dur * sr);
  const clampedPan = Math.max(-1, Math.min(1, pan));
  // Binaural ITD (+/- 0.58 ms) + gentle pinna distance balance places each droplet in 3D space around the listener!
  const effAngle = ((clampedPan * 0.78 + 1) * Math.PI) / 4;
  const gL = Math.cos(effAngle) * Math.SQRT2 * amp;
  const gR = Math.sin(effAngle) * Math.SQRT2 * amp;
  const itdSamples = Math.round(Math.abs(clampedPan) * 0.00058 * sr);
  const offL = clampedPan > 0 ? itdSamples : 0;
  const offR = clampedPan < 0 ? itdSamples : 0;
  let phase = 0;
  const atkSamples = Math.max(6, Math.round(0.0014 * sr));
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const u = xi * d * t;
    const ratio = Math.min(1.42, 1 + u + 0.3 * u * u);
    const hz = Math.min(sr * 0.44, f0 * ratio);
    phase += hz / sr;
    const atk = i < atkSamples ? 0.5 * (1 - Math.cos((Math.PI * i) / atkSamples)) : 1;
    const env = atk * Math.exp(-d * t);
    const sig = (Math.sin(2 * Math.PI * phase) + 0.05 * env * Math.sin(4 * Math.PI * phase)) * env;
    const idxL = i0 + i + offL;
    const idxR = i0 + i + offR;
    if (idxL >= 0 && idxL < dstL.length) dstL[idxL] += sig * gL;
    if (idxR >= 0 && idxR < dstR.length) dstR[idxR] += sig * gR;
  }
}

function addWaterDroplet(
  dstL: Float32Array,
  dstR: Float32Array,
  atSec: number,
  f0: number,
  amp: number,
  xi: number,
  pan: number,
  rand: () => number,
  sr: number,
): void {
  // Brief 2ms micro-shockwave contact transient
  const iClick = Math.round(atSec * sr);
  const clickLen = Math.round(0.0022 * sr);
  let bp = 0;
  for (let i = 0; i < clickLen; i++) {
    const idx = iClick + i;
    if (idx < 0 || idx >= dstL.length) continue;
    const t = i / sr;
    const n = (rand() * 2 - 1) * Math.exp(-t / 0.00055);
    bp = 0.72 * bp + 0.28 * n;
    const click = (n - bp) * amp * 0.08;
    dstL[idx] += click * (1 - 0.3 * pan);
    dstR[idx] += click * (1 + 0.3 * pan);
  }
  const detachDelay = 0.006 + rand() * 0.003;
  addMinnaertBubble(dstL, dstR, atSec + detachDelay, f0, amp, xi, pan, sr);

  // Secondary Worthington-jet micro-droplets
  const sub1 = detachDelay + 0.028 + rand() * 0.016;
  addMinnaertBubble(
    dstL, dstR, atSec + sub1,
    Math.min(5400, f0 * (1.65 + rand() * 0.35)),
    amp * 0.22, xi * 0.75,
    Math.max(-0.9, Math.min(0.9, pan + (rand() - 0.5) * 0.45)),
    sr,
  );
  if (rand() < 0.65) {
    const sub2 = sub1 + 0.026 + rand() * 0.022;
    addMinnaertBubble(
      dstL, dstR, atSec + sub2,
      Math.min(6800, f0 * (2.4 + rand() * 0.45)),
      amp * 0.1, xi * 0.5,
      Math.max(-0.9, Math.min(0.9, pan - (rand() - 0.5) * 0.5)),
      sr,
    );
  }
}

function renderPoissonBubbleCloud(
  durSec: number,
  ratePerSec: number,
  rMinMm: number,
  rMaxMm: number,
  gamma: number,
  xi: number,
  gain: number,
  rand: () => number,
  sr: number,
  addSoftMist = 0,
): Stereo {
  const tailSec = 0.35;
  const totalSec = Math.max(0.15, durSec) + tailSec;
  const n = Math.ceil(totalSec * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);

  const N = 48;
  const radii: number[] = [];
  const weights: number[] = [];
  let wSum = 0;
  for (let k = 0; k < N; k++) {
    const rMm = rMinMm * Math.pow(rMaxMm / rMinMm, k / (N - 1));
    const w = Math.pow(rMm, -gamma);
    radii.push(rMm);
    weights.push(w);
    wSum += w;
  }

  const count = Math.max(3, Math.min(24000, Math.floor(durSec * ratePerSec)));
  const fadeIn = Math.min(0.35, durSec * 0.2);
  const fadeOut = Math.min(0.45, durSec * 0.25);

  for (let e = 0; e < count; e++) {
    const tRel = rand() * durSec;
    const gIn = fadeIn > 1e-4 ? Math.sin((Math.PI * 0.5) * Math.min(1, tRel / fadeIn)) : 1;
    const gOut = fadeOut > 1e-4 ? Math.sin((Math.PI * 0.5) * Math.min(1, (durSec - tRel) / fadeOut)) : 1;
    let pick = rand() * wSum;
    let idx = 0;
    while (idx < N - 1 && pick > weights[idx]) {
      pick -= weights[idx];
      idx++;
    }
    const f0 = 3.0 / (radii[idx] * 1e-3);
    if (f0 < 150 || f0 > 12500) continue;
    const D = Math.pow(rand(), 3.0);
    const sizeGain = Math.pow(radii[idx] / rMaxMm, 1.15);
    const bXi = D > 0.55 ? xi * (0.6 + 0.8 * rand()) : xi * 0.12;
    const amp = gain * gIn * gOut * (0.16 + 0.84 * D) * sizeGain;
    const pan = (rand() * 2 - 1) * 0.96;
    addMinnaertBubble(L, R, tRel, f0, amp, bXi, pan, sr);
  }

  if (addSoftMist > 0) {
    const fL = new Svf(sr);
    const fR = new Svf(sr);
    const mistLen = Math.min(n, Math.ceil((durSec + 0.15) * sr));
    for (let i = 0; i < mistLen; i++) {
      const t = i / sr;
      const gIn = fadeIn > 1e-4 ? Math.min(1, t / fadeIn) : 1;
      const gOut = fadeOut > 1e-4 ? Math.max(0, Math.min(1, (durSec + 0.15 - t) / (fadeOut + 0.15))) : 1;
      const env = gIn * gOut * addSoftMist;
      L[i] += fL.process(rand() * 2 - 1, 2600, 0.7)[1] * env;
      R[i] += fR.process(rand() * 2 - 1, 2900, 0.7)[1] * env;
    }
  }

  // Wrap rain/stream/ripple cloud in 360-degree transaural surround air outside laptop speakers!
  if (sr >= 16000 && n >= 64) {
    const dXt = Math.max(2, Math.round(0.00023 * sr));
    const ringLen = 2 * dXt + 4;
    const rL = new Float32Array(ringLen);
    const rR = new Float32Array(ringLen);
    let wp = 0;
    const lpA = 1 - Math.exp((-2 * Math.PI * 5400) / sr);
    let bL = 0, bR = 0;
    for (let i = 0; i < n; i++) {
      const xL = L[i], xR = R[i];
      bL += lpA * (xL - bL);
      bR += lpA * (xR - bR);
      rL[wp] = bL;
      rR[wp] = bR;
      let p1 = wp - dXt; if (p1 < 0) p1 += ringLen;
      let p2 = wp - 2 * dXt; if (p2 < 0) p2 += ringLen;
      const hL = xL - 0.52 * rR[p1] + 0.17 * rL[p2];
      const hR = xR - 0.52 * rL[p1] + 0.17 * rR[p2];
      wp = wp + 1 === ringLen ? 0 : wp + 1;
      const m = 0.5 * (hL + hR), s = 0.5 * (hL - hR);
      L[i] = m * 0.80 + s * 1.38;
      R[i] = m * 0.80 - s * 1.38;
    }
  }
  return [L, R];
}

// ============================================================================
// 2. Built-In Procedural Voice Implementations (Pitched Liquid + Nature + FX)
// ============================================================================

const waterDropVoice: VoiceFactory = () => ({
  tail: 0.75,
  renderNote(note, midi, ctx: NoteContext): Stereo {
    const sr = ctx.sampleRate;
    const hz = midiToHz(midi);
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const len = Math.max(256, Math.ceil((Math.min(1.2, note.duration) + 0.6) * sr));
    const L = new Float32Array(len);
    const R = new Float32Array(len);

    // Layer 1: Tactile rounded marimba/kalimba pitched core
    const atkS = Math.max(8, Math.round(0.0028 * sr));
    const bright = 0.65 + 0.7 * ctx.brightness;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const atk = i < atkS ? 0.5 * (1 - Math.cos((Math.PI * i) / atkS)) : 1;
      const body =
        Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / 0.30) * 0.44 +
        Math.sin(2 * Math.PI * hz * 2.0 * t) * Math.exp(-t / 0.12) * 0.17 * bright +
        Math.sin(2 * Math.PI * hz * 3.98 * t) * Math.exp(-t / 0.036) * 0.06 * bright;
      L[i] += body * atk * vel;
      R[i] += body * atk * vel;
    }

    // Layer 2: Tuned Minnaert upward-chirp water droplet locked into harmonic sweet spot
    const targetHz = hz < 520 ? hz * 2 : hz;
    const xi = 0.13 + (ctx.rand() - 0.5) * 0.03;
    const pan = (ctx.rand() - 0.5) * 0.34;
    addMinnaertBubble(L, R, 0.0025, targetHz / 1.18, vel * 0.50, xi, pan, sr, 0.55);

    // Layer 3: Delicate secondary capillary droplet on accented notes
    if (vel > 0.64) {
      const d2 = 0.032 + ctx.rand() * 0.016;
      addMinnaertBubble(L, R, d2, Math.min(4800, targetHz * 1.498), vel * 0.15, xi * 0.8, -pan * 1.1, sr, 0.65);
    }
    return [L, R];
  },
});

const liquidGlassVoice: VoiceFactory = () => ({
  tail: 1.5,
  renderNote(note, midi, ctx: NoteContext): Stereo {
    const sr = ctx.sampleRate;
    const hz = midiToHz(midi);
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const dur = Math.max(0.12, note.duration);
    const len = Math.max(256, Math.ceil((dur + 1.35) * sr));
    const L = new Float32Array(len);
    const R = new Float32Array(len);

    // Singing crystal glass partials (pure fundamental + 2.756 glassy ring mode + subtle detuned shimmer)
    const atkS = Math.round(Math.min(0.045, dur * 0.25) * sr);
    const bright = 0.55 + 0.9 * ctx.brightness;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const atk = i < atkS ? 0.5 * (1 - Math.cos((Math.PI * i) / atkS)) : 1;
      const rel = t > dur ? Math.exp(-(t - dur) / 0.42) : 1;
      const env1 = atk * rel * Math.exp(-t / 1.45);
      const env2 = atk * rel * Math.exp(-t / 0.48);
      const env3 = atk * rel * Math.exp(-t / 0.18);
      const sL =
        Math.sin(2 * Math.PI * hz * t) * env1 * 0.48 +
        Math.sin(2 * Math.PI * (hz * 2.002) * t) * env2 * 0.18 * bright +
        Math.sin(2 * Math.PI * (hz * 2.756) * t) * env3 * 0.11 * bright;
      const sR =
        Math.sin(2 * Math.PI * (hz * 1.0012) * t + 0.4) * env1 * 0.48 +
        Math.sin(2 * Math.PI * (hz * 1.998) * t + 0.9) * env2 * 0.18 * bright +
        Math.sin(2 * Math.PI * (hz * 2.761) * t + 1.3) * env3 * 0.11 * bright;
      L[i] += sL * vel;
      R[i] += sR * vel;
    }
    // Delicate water-surface sparkle on onset
    const dropHz = Math.min(3600, hz < 600 ? hz * 2 : hz);
    addMinnaertBubble(L, R, 0.004, dropHz / 1.15, vel * 0.24, 0.12, (ctx.rand() - 0.5) * 0.4, sr, 0.72);
    return [L, R];
  },
});

const dropletFxVoice: VoiceFactory = () => ({
  tail: 0.45,
  renderNote(note, midi, ctx: NoteContext): Stereo {
    const sr = ctx.sampleRate;
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const len = Math.round(0.5 * sr);
    const L = new Float32Array(len);
    const R = new Float32Array(len);
    // Default C4 (60) maps to r ≈ 3.4mm (880 Hz) natural sweet-spot water drop; pitch shifts size cleanly!
    const f0 = Math.max(260, Math.min(4800, 880 * Math.pow(2, (midi - 60) / 12)));
    const xi = 0.10 + 0.12 * ctx.brightness;
    const pan = (ctx.rand() - 0.5) * 0.4;
    addWaterDroplet(L, R, 0, f0, vel * 0.72, xi, pan, ctx.rand, sr);
    return [L, R];
  },
});

const bubbleFxVoice: VoiceFactory = () => ({
  tail: 0.45,
  renderNote(note, midi, ctx: NoteContext): Stereo {
    const sr = ctx.sampleRate;
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const len = Math.round(0.45 * sr);
    const L = new Float32Array(len);
    const R = new Float32Array(len);
    const f0 = Math.max(220, Math.min(2600, 520 * Math.pow(2, (midi - 60) / 12)));
    // High xi produces the classic rising underwater "blooink" bubble sound (van den Doel Sec. 4)
    addMinnaertBubble(L, R, 0, f0, vel * 0.75, 0.45 + 0.35 * ctx.brightness, (ctx.rand() - 0.5) * 0.3, sr, 0.82);
    return [L, R];
  },
});

const rippleFxVoice: VoiceFactory = () => ({
  tail: 0.5,
  renderNote(note, _midi, ctx: NoteContext): Stereo {
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const dur = Math.max(0.6, note.duration);
    return renderPoissonBubbleCloud(dur, 18 + 14 * ctx.brightness, 1.8, 6.8, 1.3, 0.15, vel * 0.34, ctx.rand, ctx.sampleRate, 0);
  },
});

const streamFxVoice: VoiceFactory = () => ({
  tail: 0.5,
  renderNote(note, _midi, ctx: NoteContext): Stereo {
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const dur = Math.max(0.8, note.duration);
    return renderPoissonBubbleCloud(dur, 260 + 180 * ctx.brightness, 0.45, 7.6, 1.6, 0.16, vel * 0.24, ctx.rand, ctx.sampleRate, vel * 0.03);
  },
});

const rainFxVoice: VoiceFactory = () => ({
  tail: 0.5,
  renderNote(note, _midi, ctx: NoteContext): Stereo {
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const dur = Math.max(0.8, note.duration);
    return renderPoissonBubbleCloud(dur, 520 + 280 * ctx.brightness, 0.25, 3.2, 3.8, 0.08, vel * 0.28, ctx.rand, ctx.sampleRate, vel * 0.085);
  },
});

const windFxVoice: VoiceFactory = () => ({
  tail: 0.8,
  renderNote(note, midi, ctx: NoteContext): Stereo {
    const sr = ctx.sampleRate;
    const vel = Math.max(0.05, Math.min(1, note.velocity));
    const dur = Math.max(0.8, note.duration);
    const total = Math.ceil((dur + 0.6) * sr);
    const L = new Float32Array(total);
    const R = new Float32Array(total);
    const f1 = new Svf(sr);
    const f2 = new Svf(sr);
    const baseHz = 320 * Math.pow(2, (midi - 60) / 12) * (0.7 + 0.8 * ctx.brightness);
    const ph0 = ctx.rand() * Math.PI * 2;
    const fadeIn = Math.min(0.6, dur * 0.25);
    const fadeOut = Math.min(0.8, dur * 0.3);
    for (let i = 0; i < total; i++) {
      const t = i / sr;
      const gIn = fadeIn > 1e-4 ? Math.min(1, t / fadeIn) : 1;
      const gOut = t > dur ? Math.exp(-(t - dur) / 0.28) : fadeOut > 1e-4 ? Math.min(1, (dur - t + 0.12) / fadeOut) : 1;
      const env = gIn * gOut * vel * 0.42;
      const lfoL = 1 + 0.42 * Math.sin(2 * Math.PI * 0.28 * t + ph0);
      const lfoR = 1 + 0.42 * Math.sin(2 * Math.PI * 0.23 * t + ph0 + 1.4);
      const nL = ctx.rand() * 2 - 1;
      const nR = ctx.rand() * 2 - 1;
      L[i] = f1.process(nL, Math.min(3600, baseHz * lfoL), 2.8)[1] * env;
      R[i] = f2.process(nR, Math.min(3600, baseHz * 1.12 * lfoR), 2.8)[1] * env;
    }
    if (sr >= 16000 && total >= 64) {
      const dXt = Math.max(2, Math.round(0.00023 * sr));
      const ringLen = 2 * dXt + 4;
      const rL = new Float32Array(ringLen);
      const rR = new Float32Array(ringLen);
      let wp = 0;
      for (let i = 0; i < total; i++) {
        const xL = L[i], xR = R[i];
        rL[wp] = xL; rR[wp] = xR;
        let p1 = wp - dXt; if (p1 < 0) p1 += ringLen;
        let p2 = wp - 2 * dXt; if (p2 < 0) p2 += ringLen;
        const hL = xL - 0.54 * rR[p1] + 0.18 * rL[p2];
        const hR = xR - 0.54 * rL[p1] + 0.18 * rR[p2];
        wp = wp + 1 === ringLen ? 0 : wp + 1;
        const m = 0.5 * (hL + hR), s = 0.5 * (hL - hR);
        L[i] = m * 0.78 + s * 1.42;
        R[i] = m * 0.78 - s * 1.42;
      }
    }
    return [L, R];
  },
});

function makeSfxBridgeVoice(sfxType: SfxName): VoiceFactory {
  return () => ({
    tail: 0.4,
    renderNote(note, midi, ctx: NoteContext): Stereo {
      const dur = note.duration > 0 ? note.duration : SFX_DURATION[sfxType];
      const pitchOffset = midi - 60;
      return renderSfx(
        {
          type: sfxType,
          duration: dur,
          size: Math.max(0.05, Math.min(1, note.velocity)),
          pitch: Math.max(-24, Math.min(24, pitchOffset)),
          brightness: ctx.brightness,
          direction: sfxType === 'whoosh' ? 'in' : undefined,
        },
        ctx.sampleRate,
        ctx.rand,
      );
    },
  });
}

// ============================================================================
// 3. Built-In Procedural Voice Table + Open Plugin Registration API
// ============================================================================

const SFX_DESCRIPTIONS: Record<SfxName, string> = {
  whoosh: 'Organic sweeping air/motion transition whoosh',
  riser: 'Ascending cinematic tension riser into section drops',
  downlifter: 'Descending energy release downlifter',
  swell: 'Real suspended cymbal crescendo swell',
  impact: 'Deep cinematic impact hit',
  boom: 'Low sub-bass dramatic boom',
  hit: 'Crisp soft-heavy percussive accent hit',
  pop: 'Tactile UI bubble pop-in accent',
  click: 'Crisp tactile UI click (gain-calibrated)',
  tick: 'Subtle clock/scroll UI tick',
  type: 'Crisp mechanical keystroke tap',
  glitch: 'Digital stutter/glitch burst',
  shimmer: 'Airy bell-tree sparkle transition',
  chime: 'Soft crystalline notification chime',
  'whoosh-air': 'Light silky air-broomstick transition whoosh',
  'whoosh-fast': 'Snappy fast-cut whip/chop whoosh',
  swipe: 'Clean UI/card swipe transition',
  swoosh: 'Smooth short motion-arc swoosh',
  'cymbal-swell': '2-second orchestral suspended cymbal crescendo swell',
  'gliss-guzheng': 'Organic East-Asian guzheng descending glissando sweep',
  'bell-tree': 'Shimmering metallic bell-tree reveal stroke',
  plop: 'Organic liquid/bubble plop accent',
  'drop-ui': 'Soft liquid UI droplet pop',
  toggle: 'Crisp mechanical UI toggle switch',
  confirm: 'Warm two-tone UI confirmation chime',
  'glass-ding': 'Delicate struck crystal glass ding',
  'data-reveal': 'Cascading digital data/grid reveal sequence',
  'thud-soft': 'Soft weighted card/element landing thud',
};

const BUILTIN_PROCEDURAL_ENTRIES: Record<string, RegisteredVoice> = {
  // Pitched Liquid & Glass Melodic Instruments (family: 'mallets')
  'water-drop': {
    info: {
      kind: 'procedural',
      family: 'mallets',
      range: [53, 96],
      center: 72,
      gain: -4.5,
      pan: 0.08,
      space: 0.34,
      vocalDip: 0.14,
      lowCut: 120,
      tail: 0.85,
      roles: ['lead', 'texture', 'harmony'],
      genres: ['ringtone', 'pop', 'lofi', 'cinematic', 'world'],
      tags: ['water', 'droplet', 'aqua', 'ringtone', 'iphone', 'ripples', 'liquid'],
      description: 'Tuned Minnaert upward-chirp water droplet over warm marimba core (iPhone Ripples/Droplet style)',
    },
    create: waterDropVoice,
  },
  'liquid-glass': {
    info: {
      kind: 'procedural',
      family: 'mallets',
      range: [55, 96],
      center: 74,
      gain: -6.0,
      pan: -0.1,
      space: 0.42,
      vocalDip: 0.16,
      lowCut: 140,
      tail: 1.5,
      roles: ['texture', 'harmony', 'lead'],
      genres: ['ringtone', 'cinematic', 'lofi', 'electronic'],
      tags: ['glass', 'water', 'liquid', 'ringtone', 'iphone', 'reflection', 'crystal'],
      description: 'Crystalline singing glass & water-surface overtone bell (iPhone Reflection/Liquid Glass style)',
    },
    create: liquidGlassVoice,
  },

  // Natural Water & Atmosphere FX (family: 'fx', unpitched)
  droplet: {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      range: [36, 96],
      center: 60,
      gain: -2.0,
      pan: 0,
      space: 0.34,
      vocalDip: 0,
      lowCut: 120,
      tail: 0.5,
      roles: ['texture'],
      genres: ['nature', 'ringtone', 'cinematic', 'world', 'lofi'],
      tags: ['water', 'drop', 'droplet', 'sfx', 'ui', 'nature'],
      description: 'Single realistic physical water droplet impact with Minnaert upward pitch chirp',
    },
    create: dropletFxVoice,
  },
  bubble: {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      range: [36, 96],
      center: 60,
      gain: -2.0,
      pan: 0,
      space: 0.3,
      vocalDip: 0,
      lowCut: 100,
      tail: 0.45,
      roles: ['texture'],
      genres: ['nature', 'ringtone', 'electronic'],
      tags: ['water', 'bubble', 'pop', 'liquid', 'sfx', 'ui'],
      description: 'Rising underwater air bubble pop with pronounced upward pitch sweep',
    },
    create: bubbleFxVoice,
  },
  ripple: {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      range: [36, 96],
      center: 60,
      gain: -4.0,
      pan: 0,
      space: 0.42,
      vocalDip: 0,
      lowCut: 120,
      tail: 0.6,
      roles: ['texture'],
      genres: ['nature', 'ringtone', 'lofi', 'world', 'cinematic'],
      tags: ['water', 'ripple', 'pond', 'ambient', 'nature', 'sfx'],
      description: 'Gentle sparse stereo water-surface ripple cluster across note duration',
    },
    create: rippleFxVoice,
  },
  stream: {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      range: [36, 96],
      center: 60,
      gain: -5.5,
      pan: 0,
      space: 0.38,
      vocalDip: 0.1,
      lowCut: 140,
      tail: 0.6,
      roles: ['texture'],
      genres: ['nature', 'world', 'lofi', 'cinematic'],
      tags: ['water', 'stream', 'brook', 'river', 'ambient', 'nature', 'sfx'],
      description: 'Continuous babbling brook / flowing water synthesized via Poisson Minnaert bubble cloud',
    },
    create: streamFxVoice,
  },
  rain: {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      range: [36, 96],
      center: 60,
      gain: -6.0,
      pan: 0,
      space: 0.36,
      vocalDip: 0.15,
      lowCut: 180,
      tail: 0.6,
      roles: ['texture'],
      genres: ['nature', 'lofi', 'cinematic', 'world'],
      tags: ['water', 'rain', 'weather', 'ambient', 'nature', 'lofi', 'sfx'],
      description: 'Continuous gentle rainfall texture combining high-density micro-droplets and soft mist',
    },
    create: rainFxVoice,
  },
  wind: {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      range: [36, 96],
      center: 60,
      gain: -6.0,
      pan: 0,
      space: 0.45,
      vocalDip: 0.12,
      lowCut: 90,
      tail: 0.85,
      roles: ['texture'],
      genres: ['nature', 'cinematic', 'world'],
      tags: ['wind', 'breeze', 'air', 'ambient', 'nature', 'sfx'],
      description: 'Organic stereo mountain breeze & evolving air-current texture',
    },
    create: windFxVoice,
  },
};

// Auto-register all 14 existing transition/UI SFX as flat sibling `fx` instruments!
for (const sfxName of SFX_NAMES) {
  BUILTIN_PROCEDURAL_ENTRIES[sfxName] = {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      range: [36, 96],
      center: 60,
      gain: 0,
      pan: 0,
      space: SFX_ANCHOR[sfxName] > 0 ? 0.32 : 0.24,
      vocalDip: 0,
      tail: Math.max(0.5, SFX_DURATION[sfxName] * 0.5),
      roles: ['texture'],
      genres: ['electronic', 'cinematic', 'pop', 'ringtone'],
      tags: ['sfx', 'fx', 'transition', 'ui', sfxName],
      description: SFX_DESCRIPTIONS[sfxName],
    },
    create: makeSfxBridgeVoice(sfxName),
  };
}

/** Exported metadata map merged directly into `INSTRUMENTS`. */
export const PROCEDURAL_VOICES: Record<string, VoicePluginInfo> = Object.fromEntries(
  Object.entries(BUILTIN_PROCEDURAL_ENTRIES).map(([k, v]) => [k, v.info]),
);

const VOICE_FACTORIES = new Map<string, VoiceFactory>(
  Object.entries(BUILTIN_PROCEDURAL_ENTRIES)
    .filter((entry): entry is [string, RegisteredVoice & { create: VoiceFactory }] => Boolean(entry[1].create))
    .map(([k, v]) => [k, v.create]),
);

const registryHooks: Array<(name: string, info: VoicePluginInfo) => void> = [];

/** Internal hook so `instruments.ts` stays automatically in sync with `registerVoice()`. */
export function _onVoiceRegistered(fn: (name: string, info: VoicePluginInfo) => void): void {
  registryHooks.push(fn);
}

/**
 * Register a new flat instrument/voice plugin at runtime.
 * Immediately available in `INSTRUMENTS`, `catalog()`, `parseScore()`, `render()`, and `renderStudio()`.
 */
export function registerVoice(name: string, spec: RegisteredVoice): void {
  if (!name || typeof name !== 'string') throw new Error('registerVoice: name must be a non-empty string');
  if (spec.create) VOICE_FACTORIES.set(name, spec.create);
  for (const hook of registryHooks) hook(name, spec.info);
}

/** Resolve a procedural or custom-registered voice engine by instrument name. */
export function getVoiceEngine(
  name: string | undefined,
  track: Track,
  notes: readonly CompiledNote[],
): Instrument | undefined {
  if (!name) return undefined;
  const factory = VOICE_FACTORIES.get(name);
  return factory ? factory(track, notes) : undefined;
}
