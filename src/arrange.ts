/**
 * Musical humanization & Arranger v2 for ABC / melody tracks.
 *
 * Given ONE clean ABC melody track (optionally with inline "Bm"/"G" chord
 * symbols) + `arrange` style + video `at`/`to` seconds, the engine produces a
 * rich, evolving, film-score arrangement automatically:
 *   1. Deterministic humanization (phrase rubato, velocity arch, chord roll,
 *      gentle pedal overlap, and subtle ritardando taper into `to`).
 *   2. Cycle evolution (A -> A' -> A''): Cycle 0 stays intimate & sparse;
 *      Cycle 1 introduces passing-tone bass motion & rhythmic pulse; Cycle 2+
 *      adds wide stereo harmonic lift.
 *   3. Rest-aware Call & Response: detects breathing gaps (`z2`/`z4`) in the
 *      melody and weaves delicate 2–3 note answering figures into the pauses.
 *   4. Calibrated air & warm bed presence so companion voices sit audibly and
 *      politely behind voiceover without ever crowding 1–4 kHz.
 */
import { parseAbc, type AbcChord, type AbcNote } from './abc.js';
import type { CompiledNote, CompiledTrack, LevelPoint } from './compile.js';
import { rng } from './dsp.js';
import { INSTRUMENTS } from './instruments.js';
import { rustCore } from './rust-core.js';
import type { Score, Track } from './schema.js';
import { parseChord, parseKey, type ParsedChord, type ParsedKey, type Tempo, voiceChord } from './theory.js';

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
 * 4. Subtle pedal/legato overlap so plucked/piano notes breathe naturally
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
      const arch = 1.05 - 0.28 * dist * dist - (i === len - 1 && len > 2 ? 0.1 : 0);
      const rubato = Math.sin(pos * Math.PI) * 0.014 * amt;
      const jitter = (rand() - 0.5) * 0.018 * amt * (i === 0 ? 0.35 : 1);
      const rollSpread = canRoll && cluster.length > 1 ? (0.016 + rand() * 0.008) * amt : 0;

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
          const ext = Math.min(0.2, n.duration * 0.18 * amt);
          n.duration = Math.min(maxEnd - n.at, n.duration + ext);
        }
      }
    }
  }

  return sorted;
}

/** Infer a clean diatonic chord symbol for a bar of melody notes when ABC has no "Chord" marks. */
function inferChordForBar(barNotes: AbcNote[], key?: ParsedKey): string {
  const rootPc = key ? key.root : 0;
  const isMinor = key ? /\b(minor|aeolian|dorian|phrygian|locrian)\b/i.test(key.name) : false;
  const names = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const deg = (semi: number, suffix: string) => `${names[(rootPc + semi) % 12]}${suffix}`;

  const candidates: Array<{ sym: string; pcs: number[] }> = isMinor
    ? [
        { sym: deg(0, 'm7'), pcs: [0, 3, 7, 10] },
        { sym: deg(8, 'maj7'), pcs: [8, 0, 3, 7] },
        { sym: deg(3, 'maj7'), pcs: [3, 7, 10, 2] },
        { sym: deg(5, 'm7'), pcs: [5, 8, 0, 3] },
        { sym: deg(10, ''), pcs: [10, 2, 5] },
        { sym: deg(7, 'm7'), pcs: [7, 10, 2, 5] },
      ]
    : [
        { sym: deg(0, 'maj7'), pcs: [0, 4, 7, 11] },
        { sym: deg(9, 'm7'), pcs: [9, 0, 4, 7] },
        { sym: deg(5, 'maj7'), pcs: [5, 9, 0, 4] },
        { sym: deg(7, ''), pcs: [7, 11, 2] },
        { sym: deg(2, 'm7'), pcs: [2, 5, 9, 0] },
        { sym: deg(4, 'm7'), pcs: [4, 7, 11, 2] },
      ];

  if (!barNotes.length) return candidates[0].sym;
  let best = candidates[0].sym;
  let bestScore = -1;
  for (const cand of candidates) {
    let score = 0;
    for (const n of barNotes) {
      const rel = ((n.midi - rootPc) % 12 + 12) % 12;
      const weight = n.beatInBar < 0.1 ? 2.2 : n.durationBeats;
      if (cand.pcs.includes(rel)) score += weight;
    }
    if (score > bestScore) {
      bestScore = score;
      best = cand.sym;
    }
  }
  return best;
}

interface TimedChord {
  start: number;
  end: number;
  chord: ParsedChord;
  cycle: number;
}

interface MelodyGap {
  start: number;
  end: number;
  prevMidi: number;
  cycle: number;
}

export interface ExpandedAbcResult {
  notes: CompiledNote[];
  companionTracks: CompiledTrack[];
  endSec: number;
}

/**
 * Compile a track's `abc` field into humanized, evolving notes fitted to [startSec, endSec],
 * plus rich restrained companion tracks when `track.arrange` is set.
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
  const parsed = parseAbc(track.abc!, {
    key: score.key,
    meter: score.tempo?.meter ?? '4/4',
  });
  const bpm = parsed.bpm ?? tempo?.bpm ?? 88;
  const beatSec = 60 / bpm;
  const phraseBeats = Math.max(parsed.totalBeats, 0.5);
  const phraseSec = phraseBeats * beatSec;
  const targetEnd = Math.min(
    contentEnd,
    params.endSec !== undefined ? params.endSec : startSec + phraseSec,
  );
  const effectiveKey = parsed.key ? parseKey(parsed.key) : key;

  // Build chord timeline in beats (either from ABC "Chord" annotations or inferred per bar)
  let abcChords: AbcChord[] = parsed.chords;
  if (!abcChords.length && parsed.notes.length) {
    const byBar = new Map<number, AbcNote[]>();
    for (const n of parsed.notes) {
      const arr = byBar.get(n.bar) ?? [];
      arr.push(n);
      byBar.set(n.bar, arr);
    }
    const bars = [...byBar.keys()].sort((a, b) => a - b);
    abcChords = bars.map((b, idx) => {
      const barNotes = byBar.get(b)!;
      const bStart = Math.min(...barNotes.map((n) => n.beat));
      const nextStart = idx + 1 < bars.length
        ? Math.min(...byBar.get(bars[idx + 1])!.map((n) => n.beat))
        : phraseBeats;
      return {
        beat: bStart,
        durationBeats: Math.max(0.5, nextStart - bStart),
        symbol: inferChordForBar(barNotes, effectiveKey),
        bar: b,
      };
    });
  }

  const rawNotes: CompiledNote[] = [];
  const timedChords: TimedChord[] = [];
  const fadeTailSec = Math.min(2.8, Math.max(0.9, (targetEnd - startSec) * 0.13));

  // Repeat phrase cleanly across [startSec, targetEnd] with A -> A' -> A'' dynamic evolution
  let cycle = 0;
  while (startSec + cycle * phraseSec < targetEnd - 0.04 && cycle < 200) {
    const origin = startSec + cycle * phraseSec;
    // Subtle exposition -> development -> lift velocity contour across cycles
    const cycleGain = cycle === 0 ? 0.93 : cycle === 1 ? 1.0 : 1.05;
    for (const n of parsed.notes) {
      let at = origin + n.beat * beatSec;
      if (at >= targetEnd - 0.03) continue;
      // Gentle ritardando in the final 2 seconds of an act
      const rem = targetEnd - at;
      if (params.endSec !== undefined && rem < 2.0 && rem > 0.15) {
        const rit = (1 - rem / 2.0) ** 2 * 0.045;
        if (at + rit < targetEnd - 0.04) at += rit;
      }
      const rawDur = n.durationBeats * beatSec * (n.slur ? 1.05 : 0.96);
      const duration = Math.min(Math.max(0.05, rawDur), targetEnd - at);
      let vel = (n.beatInBar < 0.05 ? 0.78 : Math.abs(n.beatInBar - 2) < 0.05 ? 0.7 : 0.63) * cycleGain;
      if (params.endSec !== undefined && rem < fadeTailSec) {
        vel *= 0.44 + 0.56 * (rem / fadeTailSec);
      }
      rawNotes.push({
        at,
        duration,
        midi: n.midi,
        velocity: Math.min(0.94, vel),
        source: 'pattern',
      });
    }
    for (const c of abcChords) {
      const cStart = origin + c.beat * beatSec;
      if (cStart >= targetEnd - 0.05) continue;
      const cEnd = Math.min(targetEnd, cStart + c.durationBeats * beatSec);
      try {
        timedChords.push({ start: cStart, end: cEnd, chord: parseChord(c.symbol), cycle });
      } catch {
        // Skip unrecognized chord annotations
      }
    }
    cycle++;
  }

  // Humanize by default on ABC tracks unless explicitly disabled (humanize: false)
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

  // Detect breathing gaps (rests >= 1.15 beats) in the melody for Call & Response fills
  const gaps: MelodyGap[] = [];
  if (notes.length >= 2) {
    const sortedM = [...notes].sort((a, b) => a.at - b.at);
    for (let i = 0; i < sortedM.length - 1; i++) {
      const curEnd = sortedM[i].at + sortedM[i].duration;
      const nextAt = sortedM[i + 1].at;
      if (nextAt - curEnd >= beatSec * 1.15) {
        const gapCycle = Math.floor((curEnd - startSec) / Math.max(0.1, phraseSec));
        gaps.push({ start: curEnd, end: nextAt, prevMidi: sortedM[i].midi, cycle: gapCycle });
      }
    }
  }

  const companionTracks = track.arrange
    ? buildCompanionTracks({
        parent: track,
        style: track.arrange,
        chords: timedChords,
        gaps,
        beatSec,
        startSec,
        endSec: targetEnd,
        seed: score.seed,
        hasVoice,
      })
    : [];

  return { notes, companionTracks, endSec: targetEnd };
}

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
}): CompiledTrack {
  const info = INSTRUMENTS[params.instrument];
  const autoDuck = params.hasVoice && params.parent.duck !== 'off';
  const duck = autoDuck ? { auto: true, amount: 0.64, release: 0.3 } : undefined;
  const humanized = humanizeNotes(params.notes, {
    seed: params.seed,
    trackId: params.id,
    instrument: params.instrument,
    amount: 0.45,
  });
  return {
    source: { ...params.parent, id: params.id, instrument: params.instrument },
    id: params.id,
    role: 'music',
    instrument: params.instrument,
    gain: (info?.gain ?? 0) + params.gainOffset + params.parent.gain,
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
  gaps: MelodyGap[];
  beatSec: number;
  startSec: number;
  endSec: number;
  seed: number;
  hasVoice: boolean;
}): CompiledTrack[] {
  const { parent, style, chords, gaps, beatSec, startSec, endSec, seed, hasVoice } = params;
  if (!chords.length || endSec <= startSec + 0.1) return [];
  const celloVoice = rustCore.studioLoaded ? 'cellos' : 'bass';
  const celloArt = rustCore.studioLoaded ? 'sustain' : undefined;
  const harpVoice = rustCore.studioLoaded ? 'harp' : 'felt-piano';

  const total = endSec - startSec;
  const fadeOutAt = Math.max(startSec, endSec - Math.min(3.0, total * 0.16));
  const swellMid = startSec + total * 0.56;
  const swellIn = startSec + Math.min(4.0, total * 0.22);

  const chordAtTime = (t: number): TimedChord | undefined => {
    for (let i = chords.length - 1; i >= 0; i--) {
      if (t >= chords[i].start - 0.05 && t <= chords[i].end + 0.05) return chords[i];
    }
    return chords[0];
  };

  const rootMidiOf = (c: ParsedChord): number => {
    const rootPc = c.bass ?? c.root;
    let midi = 36 + rootPc; // C2..B2
    if (midi < 40) midi += 12; // >= E2
    return midi;
  };

  // Evolving bass line: Cycle 0 = calm sustained root; Cycle 1+ = root + smooth 5th/passing-tone approach
  const evolvingBassNotes = (velScale = 0.56, articulation?: string, rhythmicPulse = false): CompiledNote[] => {
    const out: CompiledNote[] = [];
    for (let i = 0; i < chords.length; i++) {
      const c = chords[i];
      const dur = c.end - c.start;
      const root = rootMidiOf(c.chord);
      const nextRoot = i + 1 < chords.length ? rootMidiOf(chords[i + 1].chord) : root;

      if (c.cycle >= 1 && dur >= beatSec * 2.2) {
        // Approach note on the last beat leading smoothly into next chord's root
        const approachDur = Math.min(beatSec * 0.95, dur * 0.28);
        const mainDur = dur - approachDur;
        if (rhythmicPulse && mainDur >= beatSec * 1.8) {
          // Two gentle pulses before the passing-tone approach
          const half = mainDur * 0.5;
          out.push({ at: c.start, duration: half * 0.95, midi: root, velocity: velScale, articulation, source: 'chord' });
          out.push({ at: c.start + half, duration: half * 0.95, midi: root, velocity: velScale * 0.84, articulation, source: 'chord' });
        } else {
          out.push({ at: c.start, duration: mainDur * 0.96, midi: root, velocity: velScale, articulation, source: 'chord' });
        }
        // Choose 5th or stepwise passing tone toward nextRoot
        const fifth = root + (c.chord.members[5] ?? 7);
        const diff = nextRoot - root;
        const approach =
          Math.abs(diff) >= 2 && Math.abs(diff) <= 5
            ? root + Math.sign(diff) * Math.min(2, Math.abs(diff) - 1)
            : fifth <= 55
              ? fifth
              : fifth - 12;
        out.push({
          at: c.start + mainDur,
          duration: Math.max(0.12, approachDur * 0.94),
          midi: Math.max(38, Math.min(57, approach)),
          velocity: velScale * 0.76,
          articulation,
          source: 'chord',
        });
      } else {
        out.push({
          at: c.start,
          duration: Math.max(0.15, dur * 0.96),
          midi: root,
          velocity: velScale,
          articulation,
          source: 'chord',
        });
      }
    }
    return out;
  };

  // Warm open-voicing harmony pad (D3–A4), evolving gently across cycles
  const padNotes = (centerMidi: number, velScale = 0.46, minTime = startSec, articulation?: string): CompiledNote[] => {
    const out: CompiledNote[] = [];
    let prev: number[] | null = null;
    for (const c of chords) {
      if (c.end <= minTime) continue;
      const voices = voiceChord(c.chord, centerMidi, 'open', prev, [45, 72]);
      prev = voices;
      const noteStart = Math.max(c.start, minTime);
      const dur = Math.max(0.15, (c.end - noteStart) * 0.98);
      const cycleBoost = c.cycle >= 2 ? 1.12 : c.cycle === 1 ? 1.04 : 0.92;
      for (const midi of voices) {
        out.push({ at: noteStart, duration: dur, midi, velocity: Math.min(0.75, velScale * cycleBoost), articulation, source: 'chord' });
      }
    }
    return out;
  };

  // Call & Response + gentle broken-chord air texture (fills melody rests cleanly!)
  const airAndResponseNotes = (velScale = 0.56): CompiledNote[] => {
    const out: CompiledNote[] = [];
    // 1. Delicate 2–3 note answering figures inside melody breathing gaps (z2/z4)
    for (let g = 0; g < gaps.length; g++) {
      const gap = gaps[g];
      const tc = chordAtTime(gap.start);
      if (!tc) continue;
      const voices = voiceChord(tc.chord, 74, 'open', null, [65, 86]).sort((a, b) => a - b);
      if (!voices.length) continue;
      const avail = gap.end - gap.start - beatSec * 0.35;
      if (avail < beatSec * 0.6) continue;
      const step = Math.min(beatSec * 0.48, avail / 3);
      const t0 = gap.start + beatSec * 0.22;
      const count = avail >= beatSec * 1.25 ? 3 : 2;
      // Alternate ascending and descending delicate echo
      const seq = g % 2 === 0 ? voices.slice(-count) : voices.slice(-count).reverse();
      for (let k = 0; k < seq.length; k++) {
        const at = t0 + k * step;
        if (at >= gap.end - 0.12) break;
        out.push({
          at,
          duration: Math.min(1.6, gap.end - at + 0.25),
          midi: seq[k],
          velocity: velScale * (0.95 - k * 0.1),
          source: 'chord',
        });
      }
    }

    // 2. Soft rolled 3-note chord bloom on alternating phrase downbeats (Cycle 1+ or sparse on Cycle 0)
    for (let i = 0; i < chords.length; i += 2) {
      const c = chords[i];
      if (c.cycle === 0 && i % 4 !== 0) continue;
      const voices = voiceChord(c.chord, 74, 'open', null, [64, 86]).sort((a, b) => a - b);
      const take = voices.slice(-3);
      take.forEach((midi, idx) => {
        const at = c.start + idx * 0.055;
        if (at < c.end - 0.05) {
          out.push({
            at,
            duration: Math.min(1.8, c.end - at),
            midi,
            velocity: velScale * (0.76 + idx * 0.06),
            source: 'chord',
          });
        }
      });
    }
    return out;
  };

  const gentleArc: LevelPoint[] = [
    { at: startSec, level: 0.38 },
    { at: swellIn, level: 0.58 },
    { at: swellMid, level: 0.68 },
    { at: fadeOutAt, level: 0.52 },
    { at: endSec, level: 0.2 },
  ];

  const lateSwellArc: LevelPoint[] = [
    { at: startSec, level: 0.26 },
    { at: swellIn, level: 0.48 },
    { at: swellMid, level: 0.66 },
    { at: fadeOutAt, level: 0.5 },
    { at: endSec, level: 0.18 },
  ];

  const out: CompiledTrack[] = [];

  if (style === 'minimal') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloVoice,
        parent,
        gainOffset: -8.5,
        pan: 0.22,
        brightness: 0.46,
        space: 0.46,
        notes: evolvingBassNotes(0.54, celloArt, false),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
    );
    return out;
  }

  if (style === 'documentary') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloVoice,
        parent,
        gainOffset: -8,
        pan: 0.28,
        brightness: 0.46,
        space: 0.48,
        notes: evolvingBassNotes(0.58, celloArt, true),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__bed`,
        instrument: 'pad',
        parent,
        gainOffset: -9.5,
        pan: -0.24,
        brightness: 0.38,
        space: 0.58,
        notes: padNotes(55, 0.46),
        dynamics: lateSwellArc,
        hasVoice,
        seed,
      }),
    );
    const resp = airAndResponseNotes(0.52);
    if (resp.length) {
      out.push(
        makeCompanionTrack({
          id: `${parent.id}__air`,
          instrument: harpVoice,
          parent,
          gainOffset: -6.5,
          pan: 0.34,
          brightness: 0.72,
          space: 0.52,
          notes: resp,
          dynamics: gentleArc,
          hasVoice,
          seed,
        }),
      );
    }
    return out;
  }

  if (style === 'east-asian') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloVoice,
        parent,
        gainOffset: -8.5,
        pan: 0.3,
        brightness: 0.48,
        space: 0.5,
        notes: evolvingBassNotes(0.56, celloArt, false),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__air`,
        instrument: harpVoice,
        parent,
        gainOffset: -5.5,
        pan: -0.34,
        brightness: 0.76,
        space: 0.54,
        notes: airAndResponseNotes(0.58),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
    );
    return out;
  }

  if (style === 'cinematic') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloVoice,
        parent,
        gainOffset: -7.5,
        pan: 0.3,
        brightness: 0.5,
        space: 0.5,
        notes: evolvingBassNotes(0.6, celloArt, true),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__strings`,
        instrument: 'strings',
        parent,
        gainOffset: -10.5,
        pan: -0.28,
        brightness: 0.54,
        space: 0.58,
        notes: padNotes(57, 0.48, startSec + Math.min(3.0, total * 0.14)),
        dynamics: lateSwellArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__air`,
        instrument: harpVoice,
        parent,
        gainOffset: -6,
        pan: 0.38,
        brightness: 0.78,
        space: 0.52,
        notes: airAndResponseNotes(0.56),
        dynamics: lateSwellArc,
        hasVoice,
        seed,
      }),
    );
    return out;
  }

  if (style === 'warm-lofi') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: 'upright-bass',
        parent,
        gainOffset: -6,
        pan: 0.1,
        brightness: 0.44,
        space: 0.25,
        notes: evolvingBassNotes(0.64, undefined, true),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__bed`,
        instrument: 'pad',
        parent,
        gainOffset: -9.5,
        pan: -0.22,
        brightness: 0.4,
        space: 0.5,
        notes: padNotes(56, 0.44),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
    );
    return out;
  }

  // tech-ambient
  out.push(
    makeCompanionTrack({
      id: `${parent.id}__sub`,
      instrument: 'sub',
      parent,
      gainOffset: -8,
      pan: 0,
      brightness: 0.36,
      space: 0.2,
      notes: evolvingBassNotes(0.58, undefined, true),
      dynamics: gentleArc,
      hasVoice,
      seed,
    }),
    makeCompanionTrack({
      id: `${parent.id}__glass`,
      instrument: 'liquid-glass',
      parent,
      gainOffset: -8.5,
      pan: -0.26,
      brightness: 0.68,
      space: 0.58,
      notes: padNotes(62, 0.46),
      dynamics: lateSwellArc,
      hasVoice,
      seed,
    }),
  );
  return out;
}
