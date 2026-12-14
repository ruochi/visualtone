/**
 * Musical Humanization, Viterbi Functional Harmony & Ensemble Arranger v3.
 *
 * Turns a simple 1-track ABC melody (even WITHOUT chord annotations) into a rich,
 * breathing, multi-voice acoustic/orchestral ensemble:
 *   1. Viterbi Functional Harmony & Cadence Engine: infers musically coherent
 *      progressions (Tonic -> Predominant -> Dominant -> Tonic, half-cadences at
 *      phrase midpoints, ii-V-I / iv-V7-im cadences, harmonic-minor V7 leading tones,
 *      mid-bar cadential splits, and smooth stepwise bass voice-leading).
 *   2. Idiomatic Meter-Aware Multi-Voice Orchestration (`4/4`, `3/4`, `6/8`):
 *      - Flowing broken-chord arpeggios & waltz patterns (piano / harp / guitar)
 *      - True 4-part SATB string divisi (`basses` + `cellos` + `violas` + `violins2` + climax `violins`)
 *      - Lyrical contrary-motion counter-melody & rest-aware Call & Response (`horn` / `flute` / `pan-flute`)
 *      - Pocket acoustic rhythm section for `warm-lofi` (`upright-bass` + Rhodes `epiano` + fingerpicked guitar + brushed drums)
 *   3. Dynamic Macro-Arc Evolution (Cycle 0 intimate chamber -> Cycle 1 flowing ensemble -> Cycle 2+ soaring tutti).
 */
import { parseAbc, type AbcChord, type AbcNote } from './abc.js';
import { levelAt, type CompiledNote, type CompiledTrack, type LevelPoint } from './compile.js';
import { rng } from './dsp.js';
import { DRUM_MIDI, INSTRUMENTS, type DrumName } from './instruments.js';
import { rustCore } from './rust-core.js';
import type { Score, Track } from './schema.js';
import {
  inKey,
  parseChord,
  parseKey,
  parseMeter,
  type ParsedChord,
  type ParsedKey,
  type Tempo,
  voiceChord,
} from './theory.js';

export const ARRANGE_STYLES = [
  'minimal',
  'documentary',
  'east-asian',
  'cinematic',
  'warm-lofi',
  'tech-ambient',
] as const;

export type ArrangeStyle = (typeof ARRANGE_STYLES)[number];

const ROLL_INSTRUMENTS = new Set<string>([
  'piano',
  'grand-piano',
  'upright-piano',
  'felt-piano',
  'epiano',
  'fm-epiano',
  'harp',
  'folk-harp',
  'guzheng',
  'acoustic-guitar',
  'nylon-guitar',
  'jazz-guitar',
  'dulcimer',
  'kalimba',
]);

const PEDAL_INSTRUMENTS = new Set<string>([
  'piano',
  'grand-piano',
  'upright-piano',
  'felt-piano',
  'epiano',
  'harp',
  'folk-harp',
  'guzheng',
  'nylon-guitar',
  'acoustic-guitar',
  'cellos',
  'violins',
  'strings',
]);

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface HumanizeOptions {
  seed: number;
  trackId: string;
  instrument?: string;
  /** 0..1 intensity (default 0.65). */
  amount: number;
  /** Optional clamp window [startSec, endSec]. */
  windowStart?: number;
  windowEnd?: number;
}

/**
 * Apply deterministic human musicality to a sequence of compiled notes:
 * 1. Phrase-level rubato & subtle per-note timing drift (keeps downbeats steadier)
 * 2. Expressive phrase velocity contour (swell toward phrase peaks, taper at endings)
 * 3. Gentle bottom-to-top chord roll on simultaneous notes
 * 4. Subtle pedal/legato overlap so plucked/piano/string notes connect naturally
 */
export function humanizeNotes(notes: CompiledNote[], opts: HumanizeOptions): CompiledNote[] {
  if (!notes.length || opts.amount <= 0) return notes;
  const amt = Math.min(1, Math.max(0, opts.amount));
  const rand = rng((opts.seed ^ hashStr(opts.trackId) ^ 0x51a7b3) >>> 0);
  const inst = opts.instrument ?? '';
  const canRoll = ROLL_INSTRUMENTS.has(inst);
  const canPedal = PEDAL_INSTRUMENTS.has(inst);

  const sorted = notes
    .map((n) => ({ ...n }))
    .sort((a, b) => a.at - b.at || a.midi - b.midi);

  // Group simultaneous notes (within 8ms) into onset clusters
  const clusters: CompiledNote[][] = [];
  for (const n of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && Math.abs(n.at - last[0].at) < 0.008) {
      last.push(n);
    } else {
      clusters.push([n]);
    }
  }

  // Segment clusters into musical phrases (gap > 0.38s or > 12 clusters)
  const phrases: CompiledNote[][][] = [];
  let curPhrase: CompiledNote[][] = [];
  for (let c = 0; c < clusters.length; c++) {
    const cluster = clusters[c];
    if (curPhrase.length > 0) {
      const prev = curPhrase[curPhrase.length - 1];
      const prevEnd = Math.max(...prev.map((n) => n.at + n.duration));
      const gap = cluster[0].at - prevEnd;
      if (gap > 0.38 || curPhrase.length >= 12) {
        phrases.push(curPhrase);
        curPhrase = [];
      }
    }
    curPhrase.push(cluster);
  }
  if (curPhrase.length) phrases.push(curPhrase);

  const minAt = opts.windowStart ?? 0;
  const maxEnd = opts.windowEnd ?? Number.POSITIVE_INFINITY;

  for (const phrase of phrases) {
    const len = phrase.length;
    const phrasePeakPos = 0.58;
    for (let i = 0; i < len; i++) {
      const cluster = phrase[i];
      const pos = len <= 1 ? 0.5 : i / (len - 1);
      const dist = Math.abs(pos - phrasePeakPos);
      const arch = 1.06 - 0.30 * dist * dist - (i === len - 1 && len > 2 ? 0.11 : 0);
      const rubato = Math.sin(pos * Math.PI) * 0.013 * amt;
      const jitter = (rand() - 0.5) * 0.016 * amt * (i === 0 ? 0.35 : 1);
      const rollSpread = canRoll && cluster.length > 1 ? (0.017 + rand() * 0.008) * amt : 0;

      for (let k = 0; k < cluster.length; k++) {
        const n = cluster[k];
        if (n.drum) continue;
        const shifted = Math.max(minAt, n.at + rubato + jitter + k * rollSpread);
        if (shifted < maxEnd - 0.02) {
          n.at = shifted;
        }
        const topBoost = cluster.length > 1 && k === cluster.length - 1 ? 1.05 : cluster.length > 1 ? 0.92 : 1.0;
        const microVel = 1 + (rand() - 0.5) * 0.11 * amt;
        n.velocity = Math.min(0.95, Math.max(0.18, n.velocity * arch * topBoost * microVel));

        if (canPedal) {
          const ext = Math.min(0.22, n.duration * 0.19 * amt);
          n.duration = Math.min(maxEnd - n.at, n.duration + ext);
        }
      }
    }
  }

  return sorted;
}

type HarmonicFunc = 'T' | 'PD' | 'D' | 'M';

interface ChordCandidate {
  sym: string;
  func: HarmonicFunc;
  rootRel: number;
  bassRel: number;
  corePcs: number[];
  colorPcs: number[];
  avoidPcs: number[];
  pentatonicFriendly?: boolean;
}

function buildFunctionalCandidates(key: ParsedKey | undefined, style?: ArrangeStyle): ChordCandidate[] {
  const rootPc = key ? key.root : 0;
  const isMinor = key ? /\b(minor|aeolian|dorian|phrygian|locrian)\b/i.test(key.name) : false;
  const names = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const noteName = (semi: number) => names[((rootPc + semi) % 12 + 12) % 12];
  const deg = (semi: number, suffix: string, slashSemi?: number) =>
    slashSemi !== undefined ? `${noteName(semi)}${suffix}/${noteName(slashSemi)}` : `${noteName(semi)}${suffix}`;

  const isJazz = style === 'warm-lofi';
  const isEast = style === 'east-asian';

  if (isMinor) {
    return [
      { sym: deg(0, isJazz ? 'm9' : 'm'), func: 'T', rootRel: 0, bassRel: 0, corePcs: [0, 3, 7], colorPcs: [10, 2], avoidPcs: [4, 11], pentatonicFriendly: true },
      { sym: deg(0, 'm7'), func: 'T', rootRel: 0, bassRel: 0, corePcs: [0, 3, 7, 10], colorPcs: [2], avoidPcs: [11], pentatonicFriendly: true },
      { sym: deg(8, isEast ? 'add9' : 'maj7'), func: 'PD', rootRel: 8, bassRel: 8, corePcs: [8, 0, 3], colorPcs: [7, 10], avoidPcs: [9], pentatonicFriendly: true },
      { sym: deg(3, isEast ? 'add9' : 'maj7'), func: 'M', rootRel: 3, bassRel: 3, corePcs: [3, 7, 10], colorPcs: [2, 5], avoidPcs: [4], pentatonicFriendly: true },
      { sym: deg(5, 'm7'), func: 'PD', rootRel: 5, bassRel: 5, corePcs: [5, 8, 0, 3], colorPcs: [7], avoidPcs: [6], pentatonicFriendly: true },
      { sym: deg(10, ''), func: 'M', rootRel: 10, bassRel: 10, corePcs: [10, 2, 5], colorPcs: [7], avoidPcs: [11], pentatonicFriendly: true },
      { sym: deg(7, '7'), func: 'D', rootRel: 7, bassRel: 7, corePcs: [7, 11, 2, 5], colorPcs: [], avoidPcs: [10, 8], pentatonicFriendly: false },
      { sym: deg(7, 'm7'), func: 'D', rootRel: 7, bassRel: 7, corePcs: [7, 10, 2, 5], colorPcs: [], avoidPcs: [11], pentatonicFriendly: true },
      { sym: deg(2, 'm7b5'), func: 'PD', rootRel: 2, bassRel: 2, corePcs: [2, 5, 8, 0], colorPcs: [], avoidPcs: [3], pentatonicFriendly: false },
    ];
  }

  return [
    { sym: deg(0, isJazz ? 'maj9' : isEast ? 'add9' : ''), func: 'T', rootRel: 0, bassRel: 0, corePcs: [0, 4, 7], colorPcs: [11, 2], avoidPcs: [5, 1], pentatonicFriendly: true },
    { sym: deg(0, 'maj7'), func: 'T', rootRel: 0, bassRel: 0, corePcs: [0, 4, 7, 11], colorPcs: [2], avoidPcs: [5], pentatonicFriendly: false },
    { sym: deg(0, '', 4), func: 'T', rootRel: 0, bassRel: 4, corePcs: [0, 4, 7], colorPcs: [2], avoidPcs: [5], pentatonicFriendly: true },
    { sym: deg(9, 'm7'), func: 'T', rootRel: 9, bassRel: 9, corePcs: [9, 0, 4, 7], colorPcs: [2], avoidPcs: [10], pentatonicFriendly: true },
    { sym: deg(5, isJazz ? 'maj7' : 'add9'), func: 'PD', rootRel: 5, bassRel: 5, corePcs: [5, 9, 0], colorPcs: [4, 7], avoidPcs: [6], pentatonicFriendly: true },
    { sym: deg(2, 'm7'), func: 'PD', rootRel: 2, bassRel: 2, corePcs: [2, 5, 9, 0], colorPcs: [4], avoidPcs: [3], pentatonicFriendly: true },
    { sym: deg(7, isEast ? 'sus4' : isJazz ? '9' : ''), func: 'D', rootRel: 7, bassRel: 7, corePcs: isEast ? [7, 0, 2] : [7, 11, 2], colorPcs: [5, 9], avoidPcs: isEast ? [11] : [0], pentatonicFriendly: isEast },
    { sym: deg(7, '7'), func: 'D', rootRel: 7, bassRel: 7, corePcs: [7, 11, 2, 5], colorPcs: [9], avoidPcs: [0], pentatonicFriendly: false },
    { sym: deg(4, 'm7'), func: 'M', rootRel: 4, bassRel: 4, corePcs: [4, 7, 11, 2], colorPcs: [], avoidPcs: [5], pentatonicFriendly: false },
  ];
}

function scoreNotesAgainstCandidate(notes: AbcNote[], cand: ChordCandidate, rootPc: number, isEast: boolean): number {
  if (!notes.length) return cand.func === 'T' ? 2.5 : 0;
  let s = 0;
  for (const n of notes) {
    const rel = (((n.midi - rootPc) % 12) + 12) % 12;
    const isStrongBeat = n.beatInBar < 0.12 || Math.abs(n.beatInBar - 2) < 0.12;
    const w = n.durationBeats * (isStrongBeat ? 1.85 : 1.0);
    if (cand.corePcs.includes(rel)) {
      s += w * 2.4;
      // Extra reward when long melody note matches root or 3rd
      if (rel === cand.corePcs[0] || rel === cand.corePcs[1]) s += w * 0.45;
    } else if (cand.colorPcs.includes(rel)) {
      s += w * 1.15;
    } else if (cand.avoidPcs.includes(rel)) {
      s -= w * 2.8;
    } else {
      s -= w * (isStrongBeat ? 0.85 : 0.15);
    }
  }
  if (isEast && cand.pentatonicFriendly) s += 0.9;
  return s;
}

function transitionBonus(prev: ChordCandidate, cur: ChordCandidate): number {
  if (prev.sym === cur.sym) return -1.55;
  let b = 0;
  if (prev.func === 'PD' && cur.func === 'D') b += 2.2;
  else if (prev.func === 'D' && cur.func === 'T') b += 2.5;
  else if (prev.func === 'T' && cur.func === 'PD') b += 1.5;
  else if (prev.func === 'T' && cur.func === 'M') b += 1.3;
  else if (prev.func === 'M' && cur.func === 'PD') b += 1.6;
  else if (prev.func === 'T' && cur.func === 'T' && prev.rootRel !== cur.rootRel) b += 1.35; // e.g. I -> vi
  else if (prev.func === 'D' && cur.func === 'PD') b -= 1.6; // avoid weak retrogression V -> ii

  // Reward smooth stepwise / fifth bass motion
  const bassDiff = Math.min(
    (cur.bassRel - prev.bassRel + 12) % 12,
    (prev.bassRel - cur.bassRel + 12) % 12,
  );
  if (bassDiff === 1 || bassDiff === 2) b += 0.95;
  else if (bassDiff === 5) b += 0.85;
  return b;
}

/**
 * Viterbi Functional Harmony & Cadence Engine:
 * Infers a phrase-coherent progression across all bars of an ABC melody, including
 * half-cadences at bar 4, authentic/plagal cadences at bar 8, and mid-bar pre-cadential splits.
 */
function inferFunctionalChords(
  notes: AbcNote[],
  totalBeats: number,
  beatsPerBar: number,
  key?: ParsedKey,
  style?: ArrangeStyle,
): AbcChord[] {
  const cands = buildFunctionalCandidates(key, style);
  const rootPc = key ? key.root : 0;
  const isEast = style === 'east-asian';
  const numBars = Math.max(1, Math.ceil((totalBeats - 1e-4) / beatsPerBar));

  const barNotes: AbcNote[][] = Array.from({ length: numBars }, () => []);
  for (const n of notes) {
    const bIdx = Math.min(numBars - 1, Math.max(0, Math.floor(n.beat / beatsPerBar)));
    barNotes[bIdx].push(n);
  }

  const K = cands.length;
  const dp: Float64Array[] = Array.from({ length: numBars }, () => new Float64Array(K).fill(-1e9));
  const back: Int32Array[] = Array.from({ length: numBars }, () => new Int32Array(K).fill(0));

  for (let b = 0; b < numBars; b++) {
    const bNotes = barNotes[b];
    const isFirst = b === 0;
    const isHalfCadenceBar = numBars >= 4 && (b + 1) % 4 === 0 && (b + 1) % 8 !== 0 && b !== numBars - 1;
    const isFullCadenceBar = (numBars >= 4 && (b + 1) % 8 === 0) || b === numBars - 1;
    const lastMelNote = bNotes.length ? bNotes[bNotes.length - 1] : undefined;
    const lastRel = lastMelNote ? (((lastMelNote.midi - rootPc) % 12) + 12) % 12 : -1;

    for (let k = 0; k < K; k++) {
      const cand = cands[k];
      let emit = scoreNotesAgainstCandidate(bNotes, cand, rootPc, isEast);

      if (isFirst) {
        if (cand.func === 'T' && cand.rootRel === 0 && cand.bassRel === 0) emit += 2.6;
        else if (cand.func === 'T') emit += 1.1;
      }
      if (isHalfCadenceBar) {
        if (cand.func === 'D') emit += 1.9;
        else if (cand.func === 'PD') emit += 0.9;
      }
      if (isFullCadenceBar) {
        if (cand.rootRel === 0 && cand.bassRel === 0 && (lastRel === 0 || lastRel === -1)) emit += 3.2;
        else if (cand.func === 'T') emit += 1.4;
      }

      if (b === 0) {
        dp[0][k] = emit;
      } else {
        let bestPrev = 0;
        let bestVal = -1e9;
        for (let p = 0; p < K; p++) {
          const val = dp[b - 1][p] + transitionBonus(cands[p], cand) + emit;
          if (val > bestVal) {
            bestVal = val;
            bestPrev = p;
          }
        }
        dp[b][k] = bestVal;
        back[b][k] = bestPrev;
      }
    }
  }

  // Backtrack optimal functional progression
  const chosenIdx = new Int32Array(numBars);
  let bestFinal = 0;
  for (let k = 1; k < K; k++) {
    if (dp[numBars - 1][k] > dp[numBars - 1][bestFinal]) bestFinal = k;
  }
  chosenIdx[numBars - 1] = bestFinal;
  for (let b = numBars - 1; b >= 1; b--) {
    chosenIdx[b - 1] = back[b][chosenIdx[b]];
  }

  const out: AbcChord[] = [];
  for (let b = 0; b < numBars; b++) {
    const bStart = b * beatsPerBar;
    const bDur = Math.max(0.5, Math.min(beatsPerBar, totalBeats - bStart));
    const mainCand = cands[chosenIdx[b]];

    // Check for pre-cadential mid-bar harmonic split in 4/4 (e.g. ii7 -> V7 or iv7 -> V7 in bar 7!)
    const isPreCadence = beatsPerBar >= 4 && bDur >= 3.5 && (b + 1 === numBars - 1 || (b + 2) % 8 === 0);
    if (isPreCadence) {
      const half = beatsPerBar * 0.5;
      const firstHalf = barNotes[b].filter((n) => n.beat - bStart < half);
      const secondHalf = barNotes[b].filter((n) => n.beat - bStart >= half);
      if (firstHalf.length >= 1 && secondHalf.length >= 1) {
        let bestPD = -1;
        let bestPDScore = -1e9;
        let bestD = -1;
        let bestDScore = -1e9;
        for (let k = 0; k < K; k++) {
          if (cands[k].func === 'PD' || cands[k].func === 'M') {
            const sc = scoreNotesAgainstCandidate(firstHalf, cands[k], rootPc, isEast);
            if (sc > bestPDScore) {
              bestPDScore = sc;
              bestPD = k;
            }
          }
          if (cands[k].func === 'D') {
            const sc = scoreNotesAgainstCandidate(secondHalf, cands[k], rootPc, isEast);
            if (sc > bestDScore) {
              bestDScore = sc;
              bestD = k;
            }
          }
        }
        const singleScore = scoreNotesAgainstCandidate(barNotes[b], mainCand, rootPc, isEast);
        if (bestPD >= 0 && bestD >= 0 && bestPDScore + bestDScore > singleScore + 1.8) {
          out.push(
            { beat: bStart, durationBeats: half, symbol: cands[bestPD].sym, bar: b + 1 },
            { beat: bStart + half, durationBeats: bDur - half, symbol: cands[bestD].sym, bar: b + 1 },
          );
          continue;
        }
      }
    }

    out.push({
      beat: bStart,
      durationBeats: bDur,
      symbol: mainCand.sym,
      bar: b + 1,
    });
  }

  return out;
}

interface TimedChord {
  start: number;
  end: number;
  chord: ParsedChord;
  cycle: number;
  barInCycle: number;
}

interface MelodyGap {
  start: number;
  end: number;
  prevMidi: number;
  nextMidi: number;
  cycle: number;
}

export interface ExpandedAbcResult {
  notes: CompiledNote[];
  companionTracks: CompiledTrack[];
  endSec: number;
}

/** Snap a candidate MIDI pitch cleanly to the score key & instrument range so zero compiler issues fire. */
function safeMidi(midi: number, key: ParsedKey | undefined, range: [number, number]): number {
  let m = Math.round(midi);
  while (m < range[0]) m += 12;
  while (m > range[1]) m -= 12;
  m = Math.max(range[0], Math.min(range[1], m));
  if (!key || inKey(m, key)) return m;
  for (const delta of [1, -1, 2, -2]) {
    const cand = m + delta;
    if (cand >= range[0] && cand <= range[1] && inKey(cand, key)) return cand;
  }
  return m;
}

/**
 * Compile a track's `abc` field into humanized, evolving notes fitted to [startSec, endSec],
 * plus rich multi-voice ensemble companion tracks when `track.arrange` is set.
 */
export function compileAbcTrack(params: {
  track: Track;
  score: Score;
  tempo?: Tempo;
  key?: ParsedKey;
  startSec: number;
  endSec?: number;
  contentEnd: number;
  hasVoice: boolean;
}): ExpandedAbcResult {
  const { track, score, tempo, key, startSec, contentEnd, hasVoice } = params;
  const meterStr = score.tempo?.meter ?? '4/4';
  const parsed = parseAbc(track.abc!, {
    key: score.key,
    meter: meterStr,
  });
  const { beatsPerBar, denominator } = parseMeter(parsed.meter || meterStr);
  const beatUnitQuarterRatio = 4 / denominator;
  const barQuarterBeats = beatsPerBar * beatUnitQuarterRatio;

  const bpm = parsed.bpm ?? tempo?.bpm ?? 88;
  const beatSec = 60 / bpm; // quarter-note / beat duration matching ABC parser
  const phraseBeats = Math.max(parsed.totalBeats, 0.5);
  const phraseSec = phraseBeats * beatSec;
  const targetEnd = Math.min(
    contentEnd,
    params.endSec !== undefined ? params.endSec : startSec + phraseSec,
  );
  const effectiveKey = parsed.key ? parseKey(parsed.key) : key;

  // Build chord timeline in beats (either from ABC "Chord" annotations or Viterbi functional harmony)
  let abcChords: AbcChord[] = parsed.chords;
  if (!abcChords.length && parsed.notes.length) {
    abcChords = inferFunctionalChords(parsed.notes, phraseBeats, barQuarterBeats, effectiveKey, track.arrange);
  }

  const rawNotes: CompiledNote[] = [];
  const timedChords: TimedChord[] = [];
  const fadeTailSec = Math.min(2.8, Math.max(0.9, (targetEnd - startSec) * 0.12));

  // Repeat phrase cleanly across [startSec, targetEnd] with expressive A -> A' -> A'' dynamic arc
  const estCycles = Math.max(1, Math.round((targetEnd - startSec) / Math.max(0.5, phraseSec)));
  let cycle = 0;
  while (startSec + cycle * phraseSec < targetEnd - 0.04 && cycle < 200) {
    const origin = startSec + cycle * phraseSec;
    // Dramatic musical narrative when multi-cycle: Cycle 0 intimate exposition -> Cycle 1+ soaring climax!
    const cycleGain = estCycles >= 2
      ? (cycle === 0 ? 0.74 : cycle === 1 ? 1.06 : 1.09)
      : 0.96;
    for (const n of parsed.notes) {
      let at = origin + n.beat * beatSec;
      if (at >= targetEnd - 0.03) continue;
      const rem = targetEnd - at;
      if (params.endSec !== undefined && rem < 2.0 && rem > 0.15) {
        const rit = (1 - rem / 2.0) ** 2 * 0.045;
        if (at + rit < targetEnd - 0.04) at += rit;
      }
      // Slight legato connection on sustained melody leads so phrases sing without gaps
      const rawDur = n.durationBeats * beatSec * (n.slur ? 1.05 : 0.985);
      const duration = Math.min(Math.max(0.05, rawDur), targetEnd - at);
      const isDownbeat = n.beatInBar < 0.05;
      const isMidStrong = beatsPerBar === 4 && Math.abs(n.beatInBar - 2) < 0.05;
      let vel = (isDownbeat ? 0.80 : isMidStrong ? 0.72 : 0.64) * cycleGain;
      if (params.endSec !== undefined && rem < fadeTailSec) {
        vel *= 0.42 + 0.58 * (rem / fadeTailSec);
      }
      rawNotes.push({
        at,
        duration,
        midi: n.midi,
        velocity: Math.min(0.95, vel),
        source: 'pattern',
      });
    }
    for (let ci = 0; ci < abcChords.length; ci++) {
      const c = abcChords[ci];
      const cStart = origin + c.beat * beatSec;
      if (cStart >= targetEnd - 0.05) continue;
      const cEnd = Math.min(targetEnd, cStart + c.durationBeats * beatSec);
      try {
        timedChords.push({
          start: cStart,
          end: cEnd,
          chord: parseChord(c.symbol),
          cycle,
          barInCycle: Math.floor(c.beat / Math.max(1, barQuarterBeats)),
        });
      } catch {
        // Skip unrecognized chord annotations
      }
    }
    cycle++;
  }

  const humanizeAmt =
    track.humanize === false
      ? 0
      : typeof track.humanize === 'number'
        ? track.humanize
        : 0.65;
  const notes = humanizeNotes(rawNotes, {
    seed: score.seed,
    trackId: track.id,
    instrument: track.instrument,
    amount: humanizeAmt,
    windowStart: startSec,
    windowEnd: targetEnd,
  });

  // Detect breathing gaps (rests >= 1.1 beats) in the melody for lyrical Call & Response fills
  const gaps: MelodyGap[] = [];
  if (notes.length >= 2) {
    const sortedM = [...notes].sort((a, b) => a.at - b.at);
    for (let i = 0; i < sortedM.length - 1; i++) {
      const curEnd = sortedM[i].at + sortedM[i].duration;
      const nextAt = sortedM[i + 1].at;
      if (nextAt - curEnd >= beatSec * 1.1) {
        const gapCycle = Math.floor((curEnd - startSec) / Math.max(0.1, phraseSec));
        gaps.push({
          start: curEnd,
          end: nextAt,
          prevMidi: sortedM[i].midi,
          nextMidi: sortedM[i + 1].midi,
          cycle: gapCycle,
        });
      }
    }
  }

  const companionTracks = track.arrange
    ? buildCompanionTracks({
        parent: track,
        style: track.arrange,
        chords: timedChords,
        melodyNotes: notes,
        gaps,
        beatSec,
        beatsPerBar,
        barSec: barQuarterBeats * beatSec,
        key: effectiveKey,
        startSec,
        endSec: targetEnd,
        totalCycles: Math.max(1, cycle),
        seed: score.seed,
        hasVoice,
      })
    : [];

  return { notes, companionTracks, endSec: targetEnd };
}

/**
 * Reference acoustic loudness offset (dB) of lead instruments relative to a solo bowed/plucked standard (0 dB),
 * plus intrinsic trim for hot companion voices (`harp` +5.1dB catalog gain, dense `grand-piano` / `epiano` chords).
 * Ensures the lead melody always leads at ~40-55% of mix energy while every companion voice sits audibly in balance.
 */
const LEAD_LOUDNESS_REF_DB: Readonly<Record<string, number>> = {
  bass: 3.5,
  sub: -1.2,
  'synth-bass': 4.2,
  'upright-bass': -6.5,
  'reese-bass': 4.5,
  'acid-bass': 4.4,
  piano: -4.0,
  'felt-piano': -8.6,
  epiano: -1.6,
  'fm-epiano': -3.5,
  clavinet: -3.0,
  organ: -4.5,
  pad: -8.5,
  'sweep-pad': -6.8,
  strings: -2.8,
  supersaw: -2.0,
  pluck: -4.6,
  'acoustic-guitar': -7.4,
  'arp-pluck': -7.2,
  lead: 3.2,
  bell: -5.6,
  marimba: -8.0,
  violins: -2.2,
  violins2: -2.5,
  violas: -0.2,
  cellos: -0.4,
  basses: 1.0,
  violin: -2.2,
  cello: 0.2,
  piccolo: -3.0,
  flutes: -2.6,
  flute: -1.2,
  oboes: -4.0,
  oboe: -5.6,
  clarinets: -4.2,
  clarinet: -2.0,
  bassoons: -3.4,
  horns: 0.2,
  horn: 0.4,
  trumpets: 1.5,
  trumpet: 1.6,
  trombones: 2.0,
  tuba: -0.5,
  glockenspiel: -3.8,
  xylophone: -4.8,
  chimes: -6.0,
  celesta: -8.5,
  harp: 3.2,
  'grand-piano': 4.8,
  choir: -1.5,
  'nylon-guitar': 0.5,
  'overdrive-guitar': 0.0,
  'jazz-guitar': -3.0,
  'folk-harp': 1.5,
  dulcimer: -9.5,
  'bowed-psaltery': -9.5,
  'tenor-sax': 1.6,
  'alto-sax': 3.0,
  'soprano-sax': -2.2,
  trombone: -6.5,
  bassoon: 0.2,
  'english-horn': -4.5,
  'bass-clarinet': 0.0,
  'muted-trumpet': 0.8,
  harmonica: -1.2,
  accordion: -4.8,
  harpsichord: -4.6,
  'pipe-organ': -4.2,
  'renaissance-organ': 2.2,
  'upright-piano': 0.5,
  guzheng: -4.8,
  kalimba: -7.2,
  balafon: -11.0,
  ocarina: -0.5,
  recorder: -2.2,
  'pan-flute': 1.2,
  'tubular-glock': -9.5,
  'water-drop': -7.0,
  'liquid-glass': -3.4,
};

const COMPANION_INTRINSIC_TRIM_DB: Readonly<Record<string, number>> = {
  bass: -4.4,
  harp: -6.2,
  'folk-harp': -3.6,
  'grand-piano': -4.6,
  'upright-piano': -3.4,
  piano: -2.8,
  'felt-piano': 1.2,
  epiano: -4.2,
  'fm-epiano': -3.5,
  'upright-bass': 2.8,
  'acoustic-drums': 1.8,
  'nylon-guitar': 2.2,
  'acoustic-guitar': 3.2,
  violins: 2.2,
  cello: 1.6,
};

function makeCompanionTrack(params: {
  id: string;
  instrument: string;
  parent: Track;
  gainOffset: number;
  pan: number;
  brightness: number;
  space: number;
  notes: CompiledNote[];
  dynamics: LevelPoint[];
  hasVoice: boolean;
  seed: number;
  humanizeAmount?: number;
}): CompiledTrack {
  const info = INSTRUMENTS[params.instrument];
  const leadOffset = LEAD_LOUDNESS_REF_DB[params.parent.instrument ?? ''] ?? 0;
  const compTrim = COMPANION_INTRINSIC_TRIM_DB[params.instrument] ?? 0;
  const autoDuck = params.hasVoice && params.parent.duck !== 'off';
  const duck = autoDuck ? { auto: true, amount: 0.64, release: 0.3 } : undefined;
  // Apply the track's macro dynamic curve directly to note onset velocities so intros breathe softly and climaxes bloom!
  const dynScaled = params.dynamics.length > 0
    ? params.notes.map((n) => {
        const lvl = levelAt(params.dynamics, n.at);
        const scale = Math.max(0.30, Math.min(1.30, lvl / 0.66));
        return { ...n, velocity: Math.min(0.95, Math.max(0.12, n.velocity * scale)) };
      })
    : params.notes;
  const humanized = humanizeNotes(dynScaled, {
    seed: params.seed,
    trackId: params.id,
    instrument: params.instrument,
    amount: params.humanizeAmount ?? 0.45,
  });
  return {
    source: { ...params.parent, id: params.id, instrument: params.instrument },
    id: params.id,
    role: 'music',
    instrument: params.instrument,
    gain: (info?.gain ?? 0) + leadOffset + compTrim + params.gainOffset + params.parent.gain,
    pan: params.pan,
    brightness: params.brightness,
    space: params.space,
    vocalDip: duck?.auto ? (info?.vocalDip ?? 0.38) : 0,
    lowCut: info?.lowCut,
    tail: info?.tail ?? 0.85,
    duck,
    dynamics: params.dynamics,
    notes: humanized,
    sfx: [],
    clips: [],
  };
}

function buildCompanionTracks(params: {
  parent: Track;
  style: ArrangeStyle;
  chords: TimedChord[];
  melodyNotes: CompiledNote[];
  gaps: MelodyGap[];
  beatSec: number;
  beatsPerBar: number;
  barSec: number;
  key?: ParsedKey;
  startSec: number;
  endSec: number;
  totalCycles: number;
  seed: number;
  hasVoice: boolean;
}): CompiledTrack[] {
  const {
    parent, style, chords, melodyNotes, gaps, beatSec, beatsPerBar,
    key, startSec, endSec, totalCycles, seed, hasVoice,
  } = params;
  if (!chords.length || endSec <= startSec + 0.1) return [];

  const studio = Boolean(rustCore.studioLoaded);
  const leadInst = parent.instrument ?? '';
  const leadIsKeys = ['piano', 'grand-piano', 'felt-piano', 'upright-piano', 'epiano', 'fm-epiano'].includes(leadInst);
  const leadIsPluck = ['harp', 'folk-harp', 'guzheng', 'acoustic-guitar', 'nylon-guitar', 'dulcimer'].includes(leadInst);

  const celloSection = studio ? 'cellos' : 'bass';
  const doubleBass = studio ? 'basses' : 'sub';
  const violaSection = studio ? 'violas' : 'pad';
  const violin2Section = studio ? 'violins2' : 'strings';
  const violin1Section = studio ? 'violins' : 'strings';
  const harpVoice = studio ? 'harp' : 'felt-piano';
  const pianoArpVoice = leadIsKeys
    ? harpVoice
    : studio
      ? 'grand-piano'
      : 'felt-piano';
  const counterWindVoice = style === 'east-asian'
    ? (studio ? 'pan-flute' : 'flute' in INSTRUMENTS && studio ? 'flute' : 'bell')
    : leadInst === 'horn' || leadInst === 'horns'
      ? (studio ? 'flute' : 'lead')
      : (studio ? 'horn' : 'pad');
  const docCounterVoice = studio
    ? (leadInst === 'cello' || leadInst === 'cellos' ? 'flute' : 'cello')
    : 'bell';

  const rangeOf = (inst: string): [number, number] => INSTRUMENTS[inst]?.range ?? [36, 84];

  const total = endSec - startSec;
  const fadeOutAt = Math.max(startSec, endSec - Math.min(3.0, total * 0.14));
  const swellIn = startSec + Math.min(3.6, total * 0.18);
  const climaxAt = totalCycles >= 2
    ? startSec + Math.min(total * 0.72, Math.max(total * 0.52, total / totalCycles + 1.5))
    : startSec + total * 0.58;

  // Dynamic narrative arcs with genuine musical contrast (quiet opening -> soaring climax -> warm resolution)
  const narrativeArc: LevelPoint[] = [
    { at: startSec, level: 0.30 },
    { at: swellIn, level: 0.50 },
    { at: climaxAt, level: 0.82 },
    { at: fadeOutAt, level: 0.56 },
    { at: endSec, level: 0.18 },
  ];

  const climaxLiftArc: LevelPoint[] = [
    { at: startSec, level: 0.16 },
    { at: swellIn, level: 0.34 },
    { at: climaxAt, level: 0.86 },
    { at: fadeOutAt, level: 0.54 },
    { at: endSec, level: 0.15 },
  ];

  const steadyPocketArc: LevelPoint[] = [
    { at: startSec, level: 0.46 },
    { at: swellIn, level: 0.64 },
    { at: climaxAt, level: 0.74 },
    { at: fadeOutAt, level: 0.56 },
    { at: endSec, level: 0.22 },
  ];

  const chordAtTime = (t: number): TimedChord => {
    for (let i = chords.length - 1; i >= 0; i--) {
      if (t >= chords[i].start - 0.05 && t <= chords[i].end + 0.05) return chords[i];
    }
    return chords[0];
  };

  const melodyActiveAt = (t: number): CompiledNote | undefined => {
    for (const m of melodyNotes) {
      if (t >= m.at - 0.05 && t <= m.at + m.duration + 0.05) return m;
    }
    return undefined;
  };

  const rootMidiOf = (c: ParsedChord, lowFloor = 38, highCeil = 52): number => {
    const pc = c.bass ?? c.root;
    let midi = 36 + pc;
    while (midi < lowFloor) midi += 12;
    while (midi > highCeil) midi -= 12;
    return midi;
  };

  // 1. Expressive Bass & Counter-Bass Line (meter-aware: waltz 3/4, lyrical 4/4, or jazz walking/pocket)
  const buildBassLine = (
    inst: string,
    velScale: number,
    articulation: string | undefined,
    mode: 'lyrical' | 'cinematic' | 'lofi' | 'sub',
  ): CompiledNote[] => {
    const out: CompiledNote[] = [];
    const rngBounds = rangeOf(inst);
    const lowFloor = Math.max(rngBounds[0], mode === 'sub' ? 28 : 36);
    const highCeil = Math.min(rngBounds[1], mode === 'sub' ? 46 : 53);

    for (let i = 0; i < chords.length; i++) {
      const c = chords[i];
      const dur = c.end - c.start;
      if (dur < 0.12) continue;
      const root = safeMidi(rootMidiOf(c.chord, lowFloor, highCeil), key, rngBounds);
      const nextRoot = i + 1 < chords.length
        ? safeMidi(rootMidiOf(chords[i + 1].chord, lowFloor, highCeil), key, rngBounds)
        : root;
      const fifthRaw = root + (c.chord.members[5] ?? 7);
      const fifth = safeMidi(fifthRaw <= highCeil + 3 ? fifthRaw : fifthRaw - 12, key, rngBounds);
      const cycBoost = c.cycle >= 1 ? 1.12 : 0.94;
      const v0 = Math.min(0.88, velScale * cycBoost);

      if (mode === 'lofi' && dur >= beatSec * 2.8) {
        // Authentic acoustic upright-bass pocket: Beat 1 root -> Beat 2.5 ghost/5th -> Beat 4 diatonic walk into nextRoot
        const b1Dur = Math.min(dur * 0.55, beatSec * 2.35);
        out.push({ at: c.start, duration: b1Dur * 0.94, midi: root, velocity: v0, source: 'chord' });
        const tSync = c.start + beatSec * 2.5;
        if (tSync + beatSec * 0.45 < c.end - beatSec * 0.8) {
          out.push({ at: tSync, duration: beatSec * 0.46, midi: fifth, velocity: v0 * 0.72, source: 'chord' });
        }
        const tWalk = c.end - beatSec;
        if (tWalk > c.start + beatSec * 1.6) {
          const stepDir = nextRoot >= root ? 1 : -1;
          const walk = safeMidi(nextRoot - stepDir * 2, key, rngBounds);
          out.push({ at: tWalk, duration: beatSec * 0.92, midi: walk, velocity: v0 * 0.82, source: 'chord' });
        }
      } else if (beatsPerBar === 3 && dur >= beatSec * 2.4 && c.cycle >= 1) {
        // Lyrical 3/4 waltz bass: Beat 1 warm dotted-quarter/half root + Beat 3 gentle 5th/passing lift
        const mainDur = dur - beatSec;
        out.push({ at: c.start, duration: mainDur * 0.97, midi: root, velocity: v0, articulation, source: 'chord' });
        const step = Math.abs(nextRoot - root) <= 4 && nextRoot !== root
          ? safeMidi(root + Math.sign(nextRoot - root) * 2, key, rngBounds)
          : fifth;
        out.push({ at: c.start + mainDur, duration: beatSec * 0.94, midi: step, velocity: v0 * 0.76, articulation, source: 'chord' });
      } else if ((c.cycle >= 1 || mode === 'cinematic') && dur >= beatSec * 2.6) {
        // Flowing bowed bass with smooth stepwise/fifth approach on final beat (legato connected!)
        const appDur = Math.min(beatSec, dur * 0.28);
        const mainDur = dur - appDur;
        out.push({ at: c.start, duration: mainDur * 0.99, midi: root, velocity: v0, articulation, source: 'chord' });
        const diff = nextRoot - root;
        const approach = Math.abs(diff) >= 2 && Math.abs(diff) <= 5
          ? safeMidi(root + Math.sign(diff) * 2, key, rngBounds)
          : fifth;
        out.push({
          at: c.start + mainDur,
          duration: Math.max(0.14, appDur * 0.98),
          midi: approach,
          velocity: v0 * 0.82,
          articulation,
          source: 'chord',
        });
      } else {
        out.push({
          at: c.start,
          duration: Math.max(0.15, dur * 0.98),
          midi: root,
          velocity: v0,
          articulation,
          source: 'chord',
        });
      }
    }
    return out;
  };

  // 2. Clean Register-Separated Divisi Inner Harmony (clears 150-300 Hz mud, voices smoothly in A3-E5!)
  const buildDivisiHarmony = (
    inst: string,
    slot: 'lower-inner' | 'upper-inner' | 'full-open',
    velScale: number,
    minTime = startSec,
    articulation?: string,
  ): CompiledNote[] => {
    const out: CompiledNote[] = [];
    const rngBounds = rangeOf(inst);
    const voiceWindow: [number, number] = [Math.max(52, rngBounds[0]), Math.min(76, rngBounds[1])];
    let prev: number[] | null = null;

    for (const c of chords) {
      if (c.end <= minTime + 0.05) continue;
      const voices = voiceChord(c.chord, 62, 'open', prev, voiceWindow)
        .map((m) => safeMidi(m, key, rngBounds))
        .sort((a, b) => a - b);
      prev = voices;
      const picked =
        slot === 'lower-inner'
          ? voices.slice(0, 2)
          : slot === 'upper-inner'
            ? voices.slice(-2)
            : voices;

      const noteStart = Math.max(c.start, minTime);
      const dur = Math.max(0.16, (c.end - noteStart) * 0.99);
      const cycBoost = c.cycle >= 1 ? 1.16 : 0.88;
      for (const midi of picked) {
        out.push({
          at: noteStart,
          duration: dur,
          midi,
          velocity: Math.min(0.80, velScale * cycBoost),
          articulation,
          source: 'chord',
        });
      }
    }
    return out;
  };

  // 3. Flowing Meter-Aware Arpeggio & Waltz Ostinato Weaver (Piano / Harp / Guitar)
  const buildFlowingArpeggio = (inst: string, velScale: number): CompiledNote[] => {
    const out: CompiledNote[] = [];
    const rngBounds = rangeOf(inst);
    const arpWindow: [number, number] = [Math.max(50, rngBounds[0]), Math.min(81, rngBounds[1])];
    let prev: number[] | null = null;

    for (const c of chords) {
      const dur = c.end - c.start;
      if (dur < beatSec * 0.9) continue;
      const baseVoices = voiceChord(c.chord, 64, 'open', prev, arpWindow)
        .map((m) => safeMidi(m, key, rngBounds))
        .sort((a, b) => a - b);
      prev = baseVoices;
      if (baseVoices.length < 2) continue;

      // Expand to 4 expressive harp/piano hand positions [low, mid1, mid2, top]
      const v0 = baseVoices[0];
      const v1 = baseVoices[Math.min(1, baseVoices.length - 1)];
      const v2 = baseVoices[Math.min(2, baseVoices.length - 1)];
      const v3 = safeMidi(v0 + 12 <= arpWindow[1] ? Math.max(v2, v0 + 12) : v2, key, rngBounds);
      const hand = [v0, v1, v2, v3];

      if (beatsPerBar === 3) {
        // Authentic 3/4 Waltz accompaniment: Beat 1 low anchor -> Beat 2 mid dyad/note -> Beat 3 upper sparkle
        const steps = Math.max(1, Math.round(dur / beatSec));
        for (let s = 0; s < steps; s++) {
          const t = c.start + s * beatSec;
          if (t >= c.end - 0.06 || t >= endSec - 0.08) break;
          const beatIn3 = s % 3;
          const mel = melodyActiveAt(t);
          const duck = mel && Math.abs(mel.midi - hand[2]) < 7 ? 0.80 : 1.0;
          if (beatIn3 === 0) {
            out.push({
              at: t,
              duration: Math.min(beatSec * 2.6, c.end - t),
              midi: hand[0],
              velocity: velScale * 0.88 * duck,
              source: 'chord',
            });
          } else if (beatIn3 === 1) {
            out.push({
              at: t,
              duration: Math.min(beatSec * 1.5, c.end - t),
              midi: hand[1],
              velocity: velScale * 0.74 * duck,
              source: 'chord',
            });
            if (c.cycle >= 1 && hand[2] !== hand[1]) {
              out.push({
                at: t + 0.014,
                duration: Math.min(beatSec * 1.4, c.end - t),
                midi: hand[2],
                velocity: velScale * 0.68 * duck,
                source: 'chord',
              });
            }
          } else {
            out.push({
              at: t,
              duration: Math.min(beatSec * 1.1, c.end - t),
              midi: hand[3],
              velocity: velScale * 0.70 * duck,
              source: 'chord',
            });
          }
        }
      } else {
        // Flowing 4/4 eighth-note broken-chord arpeggio wave: [0, 1, 2, 3, 2, 1, 2, 3]
        const stepSec = c.cycle === 0 && style === 'documentary' ? beatSec : beatSec * 0.5;
        const pattern = stepSec < beatSec * 0.75 ? [0, 1, 2, 3, 2, 1, 2, 0] : [0, 2, 1, 3];
        const nSteps = Math.floor((dur + 0.02) / stepSec);
        for (let s = 0; s < nSteps; s++) {
          const t = c.start + s * stepSec;
          if (t >= c.end - 0.05 || t >= endSec - 0.08) break;
          const midi = hand[pattern[s % pattern.length]];
          const mel = melodyActiveAt(t);
          // Breathe up when melody rests or holds a long note; tuck politely underneath active melody motion
          const melSpaceBoost = !mel ? 1.15 : Math.abs(mel.midi - midi) < 6 ? 0.76 : 0.92;
          const accent = s % 4 === 0 ? 1.06 : s % 2 === 0 ? 0.94 : 0.84;
          const cycScale = c.cycle >= 1 ? 1.08 : 0.92;
          out.push({
            at: t,
            duration: Math.min(stepSec * 2.4, c.end - t + 0.08),
            midi,
            velocity: Math.min(0.84, velScale * accent * melSpaceBoost * cycScale),
            source: 'chord',
          });
        }
      }
    }
    return out;
  };

  // 4. Lyrical Counter-Melody & Rest-Aware Call-and-Response (Horn / Flute / Pan-Flute / Solo Cello)
  const buildCounterAndResponse = (inst: string, velScale: number, includeSustainedCounter: boolean): CompiledNote[] => {
    const out: CompiledNote[] = [];
    const rngBounds = rangeOf(inst);
    const targetCenter = Math.max(rngBounds[0] + 6, Math.min(rngBounds[1] - 6, INSTRUMENTS[inst]?.center ?? 66));

    // A. Singing 2-4 note answering motifs woven inside melody breathing rests (z2 / z4)
    for (let g = 0; g < gaps.length; g++) {
      const gap = gaps[g];
      const tc = chordAtTime(gap.start + 0.05);
      const avail = gap.end - gap.start - beatSec * 0.28;
      if (avail < beatSec * 0.65) continue;
      const voices = voiceChord(tc.chord, targetCenter, 'open', null, [
        Math.max(rngBounds[0], targetCenter - 10),
        Math.min(rngBounds[1], targetCenter + 12),
      ])
        .map((m) => safeMidi(m, key, rngBounds))
        .sort((a, b) => a - b);
      if (!voices.length) continue;

      const count = avail >= beatSec * 1.5 ? 3 : 2;
      const step = Math.min(beatSec * 0.55, avail / count);
      const t0 = gap.start + beatSec * 0.18;
      // Move in graceful contrary direction to the melody's leap into the next phrase
      const ascending = gap.nextMidi < gap.prevMidi || g % 2 === 0;
      const seq = ascending ? voices.slice(-count) : voices.slice(-count).reverse();

      for (let k = 0; k < seq.length; k++) {
        const at = t0 + k * step;
        if (at >= gap.end - 0.08) break;
        const isLast = k === seq.length - 1;
        out.push({
          at,
          duration: isLast ? Math.min(beatSec * 1.4, gap.end - at + 0.06) : step * 0.98,
          midi: seq[k],
          velocity: Math.min(0.84, velScale * (k === seq.length - 1 ? 0.94 : 0.84 + k * 0.08)),
          source: 'chord',
        });
      }
    }

    // B. Noble sustained counter-line in Cycle 1+ (harmonies answering the lead in contrary register)
    if (includeSustainedCounter) {
      let prevMidi = targetCenter;
      for (let i = 0; i < chords.length; i++) {
        const c = chords[i];
        if (c.cycle < 1) continue;
        // Skip bars where a gap answer already plays so the soloist breathes naturally
        if (gaps.some((g) => g.start >= c.start - 0.1 && g.start < c.end)) continue;
        const voices = voiceChord(c.chord, targetCenter, 'open', [prevMidi], [
          Math.max(rngBounds[0], targetCenter - 9),
          Math.min(rngBounds[1], targetCenter + 9),
        ]).map((m) => safeMidi(m, key, rngBounds));
        // Pick chord tone smooth from prevMidi & distinct from lead melody pitch class when possible
        const mel = melodyActiveAt(c.start + 0.1);
        const pick = voices
          .slice()
          .sort((a, b) => {
            const clashA = mel && (a - mel.midi) % 12 === 0 ? 5 : 0;
            const clashB = mel && (b - mel.midi) % 12 === 0 ? 5 : 0;
            return Math.abs(a - prevMidi) + clashA - (Math.abs(b - prevMidi) + clashB);
          })[0];
        if (pick !== undefined) {
          prevMidi = pick;
          out.push({
            at: c.start,
            duration: Math.max(0.2, (c.end - c.start) * 0.96),
            midi: pick,
            velocity: Math.min(0.80, velScale * 0.90),
            source: 'chord',
          });
        }
      }
    }

    return out;
  };

  // 5. Soaring Climax Octave/Harmonic Violin Section Lift (Cycle 1+ in Cinematic)
  const buildClimaxViolinLift = (inst: string, velScale: number): CompiledNote[] => {
    const out: CompiledNote[] = [];
    const rngBounds = rangeOf(inst);
    for (const m of melodyNotes) {
      const tc = chordAtTime(m.at);
      if (tc.cycle < 1) continue;
      // Place soaring 1st violins in singing E5..A6 register (1 octave above cello/mid lead, or unison if already high)
      let liftMidi = m.midi < 69 ? m.midi + 12 : m.midi;
      liftMidi = safeMidi(liftMidi, key, rngBounds);
      out.push({
        at: m.at,
        duration: m.duration,
        midi: liftMidi,
        velocity: Math.min(0.86, m.velocity * velScale),
        source: 'chord',
      });
    }
    return out;
  };

  // 6. Syncopated Jazz / Neo-Soul Rhodes Comping & Brushed Pocket Drums for `warm-lofi`
  const buildRhodesComping = (inst: string, velScale: number): CompiledNote[] => {
    const out: CompiledNote[] = [];
    const rngBounds = rangeOf(inst);
    let prev: number[] | null = null;
    for (const c of chords) {
      const dur = c.end - c.start;
      const voices = voiceChord(c.chord, 62, 'open', prev, [53, 76])
        .map((m) => safeMidi(m, key, rngBounds))
        .sort((a, b) => a - b);
      prev = voices;
      // Hit 1: Rolled warm downbeat chord
      voices.forEach((midi, k) => {
        const at = c.start + k * 0.018;
        if (at < c.end - 0.08) {
          out.push({
            at,
            duration: Math.min(beatSec * 2.1, c.end - at),
            midi,
            velocity: velScale * (0.90 + k * 0.04),
            source: 'chord',
          });
        }
      });
      // Hit 2: Charleston syncopated "and-of-2" or beat-3.5 gentle comping stab in 4/4
      if (dur >= beatSec * 3.2) {
        const syncAt = c.start + beatSec * 2.5;
        if (syncAt < c.end - 0.15) {
          voices.slice(1).forEach((midi, k) => {
            out.push({
              at: syncAt + k * 0.014,
              duration: Math.min(beatSec * 1.15, c.end - syncAt),
              midi,
              velocity: velScale * 0.72,
              source: 'chord',
            });
          });
        }
      }
    }
    return out;
  };

  const buildPocketDrums = (velScale: number): CompiledNote[] => {
    const out: CompiledNote[] = [];
    const addHit = (at: number, drum: DrumName, vel: number) => {
      if (at >= startSec && at < endSec - 0.06) {
        out.push({
          at,
          duration: 0.15,
          midi: DRUM_MIDI[drum],
          drum,
          velocity: Math.min(0.88, Math.max(0.18, vel * velScale)),
          source: 'drums',
        });
      }
    };

    const barDur = beatsPerBar * beatSec;
    let barIdx = 0;
    for (let bStart = startSec; bStart < endSec - 0.25; bStart += barDur, barIdx++) {
      // Leave first 2 bars intimate drum-less intro if piece has >= 6 bars!
      if (total >= barDur * 6 && barIdx < 2) continue;
      const swingSec = beatSec * 0.07;
      if (beatsPerBar === 3) {
        addHit(bStart, 'kick', 0.66);
        addHit(bStart + beatSec, 'rim', 0.46);
        addHit(bStart + beatSec * 2, 'rim', 0.42);
        for (let e = 0; e < 6; e++) {
          addHit(bStart + e * beatSec * 0.5 + (e % 2 === 1 ? swingSec : 0), 'shaker', e % 2 === 0 ? 0.42 : 0.28);
        }
      } else {
        // Classic dusty lo-fi / jazz brush pocket: Kick on 1 & 2.5/3.5, crisp Rim on 2 & 4, swung 8th hats & shaker
        addHit(bStart, 'kick', 0.72);
        if (barIdx % 2 === 0) addHit(bStart + beatSec * 2.5 + swingSec, 'kick', 0.50);
        else addHit(bStart + beatSec * 1.75, 'kick', 0.42);
        addHit(bStart + beatSec, 'rim', 0.62);
        addHit(bStart + beatSec * 3, 'rim', 0.66);
        for (let e = 0; e < 8; e++) {
          const tHat = bStart + e * beatSec * 0.5 + (e % 2 === 1 ? swingSec : 0);
          addHit(tHat, 'hat', e % 2 === 0 ? 0.46 : 0.30);
          if (e % 2 === 1) addHit(tHat, 'shaker', 0.26);
        }
      }
    }
    return out;
  };

  const out: CompiledTrack[] = [];

  if (style === 'minimal') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloSection,
        parent,
        gainOffset: -6.5,
        pan: 0.24,
        brightness: 0.50,
        space: 0.42,
        notes: buildBassLine(celloSection, 0.58, studio ? 'sustain' : undefined, 'lyrical'),
        dynamics: steadyPocketArc,
        hasVoice,
        seed,
      }),
    );
    const resp = buildCounterAndResponse(harpVoice, 0.50, false);
    if (resp.length) {
      out.push(
        makeCompanionTrack({
          id: `${parent.id}__air`,
          instrument: harpVoice,
          parent,
          gainOffset: -7.0,
          pan: -0.26,
          brightness: 0.68,
          space: 0.48,
          notes: resp,
          dynamics: steadyPocketArc,
          hasVoice,
          seed,
        }),
      );
    }
    return out;
  }

  if (style === 'documentary') {
    // Intimate Max Richter / Olafur Arnalds neo-classical chamber ensemble (voiceover-safe yet rich & luminous!)
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloSection,
        parent,
        gainOffset: -6.2,
        pan: 0.28,
        brightness: 0.52,
        space: 0.44,
        notes: buildBassLine(celloSection, 0.60, studio ? 'sustain' : undefined, 'lyrical'),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__bed`,
        instrument: violaSection,
        parent,
        gainOffset: studio ? -7.2 : -9.0,
        pan: -0.28,
        brightness: 0.56,
        space: 0.48,
        notes: buildDivisiHarmony(violaSection, 'lower-inner', 0.54, startSec, studio ? 'sustain' : undefined),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__arpeggio`,
        instrument: harpVoice,
        parent,
        gainOffset: 0.2,
        pan: 0.36,
        brightness: 0.78,
        space: 0.48,
        notes: buildFlowingArpeggio(harpVoice, 0.60),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
    );
    const resp = buildCounterAndResponse(docCounterVoice, 0.56, totalCycles >= 2);
    if (resp.length) {
      out.push(
        makeCompanionTrack({
          id: `${parent.id}__air`,
          instrument: docCounterVoice,
          parent,
          gainOffset: -5.8,
          pan: -0.18,
          brightness: 0.66,
          space: 0.46,
          notes: resp,
          dynamics: climaxLiftArc,
          hasVoice,
          seed,
        }),
      );
    }
    return out;
  }

  if (style === 'east-asian') {
    // Authentic Eastern Chamber Ensemble: airy plucked zither/harp cascade + bamboo pan-flute answers + restrained silk cellos/violas
    const pluckCompanion = leadInst === 'guzheng' ? harpVoice : (studio ? 'guzheng' : 'acoustic-guitar');
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloSection,
        parent,
        gainOffset: -9.2,
        pan: 0.26,
        brightness: 0.50,
        space: 0.46,
        notes: buildBassLine(celloSection, 0.52, studio ? 'sustain' : undefined, 'lyrical'),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__strings`,
        instrument: violaSection,
        parent,
        gainOffset: studio ? -9.4 : -10.5,
        pan: -0.30,
        brightness: 0.58,
        space: 0.52,
        notes: buildDivisiHarmony(violaSection, 'upper-inner', 0.50, startSec + Math.min(3.5, total * 0.16), studio ? 'sustain' : undefined),
        dynamics: climaxLiftArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__air`,
        instrument: pluckCompanion,
        parent,
        gainOffset: -3.2,
        pan: 0.36,
        brightness: 0.80,
        space: 0.50,
        notes: buildFlowingArpeggio(pluckCompanion, 0.56),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
    );
    const windResp = buildCounterAndResponse(counterWindVoice, 0.64, totalCycles >= 2);
    if (windResp.length) {
      out.push(
        makeCompanionTrack({
          id: `${parent.id}__flute`,
          instrument: counterWindVoice,
          parent,
          gainOffset: -5.6,
          pan: -0.18,
          brightness: 0.76,
          space: 0.52,
          notes: windResp,
          dynamics: narrativeArc,
          hasVoice,
          seed,
        }),
      );
    }
    return out;
  }

  if (style === 'cinematic') {
    // Full Symphonic Film Orchestra: Basses/Cellos + SATB Violas/Violins2 Divisi + Grand-Piano/Harp Arpeggios + Noble Horn Counter-Melody + Climax Violins I Lift!
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloSection,
        parent,
        gainOffset: -8.6,
        pan: 0.32,
        brightness: 0.54,
        space: 0.46,
        notes: buildBassLine(celloSection, 0.60, studio ? 'sustain' : undefined, 'cinematic'),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__violas`,
        instrument: violaSection,
        parent,
        gainOffset: studio ? -8.4 : -10.2,
        pan: 0.20,
        brightness: 0.56,
        space: 0.48,
        notes: buildDivisiHarmony(violaSection, 'lower-inner', 0.54, startSec, studio ? 'sustain' : undefined),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__strings`,
        instrument: violin2Section,
        parent,
        gainOffset: studio ? -9.4 : -10.6,
        pan: -0.30,
        brightness: 0.60,
        space: 0.50,
        notes: buildDivisiHarmony(violin2Section, 'upper-inner', 0.52, startSec + Math.min(2.4, total * 0.1), studio ? 'sustain' : undefined),
        dynamics: climaxLiftArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__air`,
        instrument: pianoArpVoice,
        parent,
        gainOffset: leadIsKeys ? -4.8 : -6.0,
        pan: leadIsKeys ? 0.36 : -0.32,
        brightness: 0.74,
        space: 0.44,
        notes: buildFlowingArpeggio(pianoArpVoice, 0.56),
        dynamics: narrativeArc,
        hasVoice,
        seed,
      }),
    );

    // Deep double-bass floor entering in Cycle 1+ climax
    if (totalCycles >= 2) {
      const subBassNotes = buildBassLine(doubleBass, 0.60, studio ? 'sustain' : undefined, 'sub').filter(
        (n) => chordAtTime(n.at).cycle >= 1,
      );
      if (subBassNotes.length) {
        out.push(
          makeCompanionTrack({
            id: `${parent.id}__contrabass`,
            instrument: doubleBass,
            parent,
            gainOffset: -7.0,
            pan: 0.0,
            brightness: 0.46,
            space: 0.36,
            notes: subBassNotes,
            dynamics: climaxLiftArc,
            hasVoice,
            seed,
          }),
        );
      }
    }

    // Noble French Horn / Flute lyrical counter-melody & phrase answers
    const hornNotes = buildCounterAndResponse(counterWindVoice, 0.64, true);
    if (hornNotes.length) {
      out.push(
        makeCompanionTrack({
          id: `${parent.id}__counter`,
          instrument: counterWindVoice,
          parent,
          gainOffset: -5.4,
          pan: -0.32,
          brightness: 0.62,
          space: 0.52,
          notes: hornNotes,
          dynamics: narrativeArc,
          hasVoice,
          seed,
        }),
      );
    }

    // Soaring 1st Violins octave lyrical doubling in Cycle 1+ climax (when lead isn't already violins)
    if (totalCycles >= 2 && leadInst !== 'violins' && leadInst !== 'violin') {
      const lift = buildClimaxViolinLift(violin1Section, 0.78);
      if (lift.length) {
        out.push(
          makeCompanionTrack({
            id: `${parent.id}__climax`,
            instrument: violin1Section,
            parent,
            gainOffset: -3.2,
            pan: -0.42,
            brightness: 0.68,
            space: 0.50,
            notes: lift,
            dynamics: climaxLiftArc,
            hasVoice,
            seed,
          }),
        );
      }
    }

    return out;
  }

  if (style === 'warm-lofi') {
    // Authentic Acoustic Jazz / Lo-Fi Pocket Band: Walking Upright-Bass + Syncopated Rhodes 7th/9th Comping + Fingerpicked Guitar + Brushed Drums!
    const rhodesVoice = leadInst === 'epiano' ? 'felt-piano' : 'epiano';
    const gtrVoice = studio ? 'nylon-guitar' : 'acoustic-guitar';
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: 'upright-bass',
        parent,
        gainOffset: -1.6,
        pan: 0.0,
        brightness: 0.54,
        space: 0.20,
        notes: buildBassLine('upright-bass', 0.76, undefined, 'lofi'),
        dynamics: steadyPocketArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__bed`,
        instrument: rhodesVoice,
        parent,
        gainOffset: -5.6,
        pan: -0.24,
        brightness: 0.60,
        space: 0.34,
        notes: buildRhodesComping(rhodesVoice, 0.58),
        dynamics: steadyPocketArc,
        hasVoice,
        seed,
      }),
    );
    if (!leadIsPluck) {
      const gtrResp = buildCounterAndResponse(gtrVoice, 0.64, false);
      if (gtrResp.length) {
        out.push(
          makeCompanionTrack({
            id: `${parent.id}__guitar`,
            instrument: gtrVoice,
            parent,
            gainOffset: -4.2,
            pan: 0.28,
            brightness: 0.68,
            space: 0.32,
            notes: gtrResp,
            dynamics: steadyPocketArc,
            hasVoice,
            seed,
          }),
        );
      }
    }
    if (!hasVoice && total >= beatSec * 8) {
      const drumNotes = buildPocketDrums(0.68);
      if (drumNotes.length) {
        out.push(
          makeCompanionTrack({
            id: `${parent.id}__drums`,
            instrument: 'acoustic-drums',
            parent,
            gainOffset: -7.2,
            pan: 0.0,
            brightness: 0.46,
            space: 0.18,
            notes: drumNotes,
            dynamics: narrativeArc,
            hasVoice,
            seed,
            humanizeAmount: 0.30,
          }),
        );
      }
    }
    return out;
  }

  // tech-ambient: Deep sub pulse + 8th-note crystalline arp-pluck + wide evolving sweep-pad + liquid-glass answers
  out.push(
    makeCompanionTrack({
      id: `${parent.id}__sub`,
      instrument: 'sub',
      parent,
      gainOffset: -5.8,
      pan: 0,
      brightness: 0.40,
      space: 0.16,
      notes: buildBassLine('sub', 0.66, undefined, 'sub'),
      dynamics: steadyPocketArc,
      hasVoice,
      seed,
    }),
    makeCompanionTrack({
      id: `${parent.id}__arp`,
      instrument: 'arp-pluck',
      parent,
      gainOffset: -7.5,
      pan: 0.28,
      brightness: 0.66,
      space: 0.48,
      notes: buildFlowingArpeggio('arp-pluck', 0.54),
      dynamics: narrativeArc,
      hasVoice,
      seed,
    }),
    makeCompanionTrack({
      id: `${parent.id}__glass`,
      instrument: 'liquid-glass',
      parent,
      gainOffset: -7.8,
      pan: -0.26,
      brightness: 0.72,
      space: 0.56,
      notes: buildDivisiHarmony('liquid-glass', 'upper-inner', 0.50),
      dynamics: narrativeArc,
      hasVoice,
      seed,
    }),
  );
  return out;
}
