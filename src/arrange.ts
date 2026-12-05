/**
 * Musical humanization & restrained auto-arrangement for ABC / melody tracks.
 *
 * Designed so an AI model only writes ONE clean ABC melody track (optionally
 * with inline "Bm" / "G" chord symbols) and chooses an `arrange` style:
 *   - `humanizeNotes()` removes robotic MIDI quantization via deterministic
 *     rubato micro-timing, phrase velocity breathing, chord rolling, and gentle
 *     legato pedal overlap.
 *   - `buildCompanionTracks()` automatically adds 1–3 restrained, voiceover-safe
 *     backing tracks (low root support, warm open-voicing harmony, subtle high
 *     texture) with smooth fade-in/fade-out over [startSec, endSec].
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

  // Sort by onset time then pitch ascending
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

  // Segment clusters into musical phrases (gap > 0.38s or > 10 clusters)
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
    const phrasePeakPos = 0.58; // natural musical climax slightly past midpoint
    for (let i = 0; i < len; i++) {
      const cluster = phrase[i];
      const pos = len <= 1 ? 0.5 : i / (len - 1);
      // Smooth arch: softer start (0.86), fuller peak (1.06), gentle phrase ending (0.78)
      const dist = Math.abs(pos - phrasePeakPos);
      const arch = 1.05 - 0.28 * dist * dist - (i === len - 1 && len > 2 ? 0.1 : 0);
      // Rubato: slow sinusoidal tempo breathing + tiny finger jitter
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
        // Subtle velocity voicing: top melody note slightly clearer in chords
        const topBoost = cluster.length > 1 && k === cluster.length - 1 ? 1.05 : cluster.length > 1 ? 0.92 : 1.0;
        const microVel = 1 + (rand() - 0.5) * 0.11 * amt;
        n.velocity = Math.min(0.95, Math.max(0.18, n.velocity * arch * topBoost * microVel));

        // Gentle pedal/legato extension
        if (canPedal) {
          const ext = Math.min(0.18, n.duration * 0.16 * amt);
          n.duration = Math.min(maxEnd - n.at, n.duration + ext);
        }
      }
    }
  }

  return sorted;
}

/** Infer a clean diatonic chord symbol for a bar of melody notes when ABC has no "Chord" marks. */
function inferChordForBar(barNotes: AbcNote[], key?: ParsedKey): string {
  const rootPc = key ? key.root : 0; // C major default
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
}

export interface ExpandedAbcResult {
  notes: CompiledNote[];
  companionTracks: CompiledTrack[];
  endSec: number;
}

/**
 * Compile a track's `abc` field into humanized notes fitted to [startSec, endSec],
 * plus optional restrained companion tracks when `track.arrange` is set.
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
  const fadeTailSec = Math.min(2.6, Math.max(0.8, (targetEnd - startSec) * 0.12));

  // Repeat phrase cleanly across [startSec, targetEnd]
  let cycle = 0;
  while (startSec + cycle * phraseSec < targetEnd - 0.04 && cycle < 200) {
    const origin = startSec + cycle * phraseSec;
    for (const n of parsed.notes) {
      const at = origin + n.beat * beatSec;
      if (at >= targetEnd - 0.03) continue;
      const rawDur = n.durationBeats * beatSec * (n.slur ? 1.04 : 0.96);
      const duration = Math.min(Math.max(0.05, rawDur), targetEnd - at);
      // Natural metric emphasis + gentle fadeout approaching targetEnd
      let vel = n.beatInBar < 0.05 ? 0.78 : Math.abs(n.beatInBar - 2) < 0.05 ? 0.7 : 0.63;
      const rem = targetEnd - at;
      if (params.endSec !== undefined && rem < fadeTailSec) {
        vel *= 0.45 + 0.55 * (rem / fadeTailSec);
      }
      rawNotes.push({
        at,
        duration,
        midi: n.midi,
        velocity: vel,
        source: 'pattern',
      });
    }
    for (const c of abcChords) {
      const cStart = origin + c.beat * beatSec;
      if (cStart >= targetEnd - 0.05) continue;
      const cEnd = Math.min(targetEnd, cStart + c.durationBeats * beatSec);
      try {
        timedChords.push({ start: cStart, end: cEnd, chord: parseChord(c.symbol) });
      } catch {
        // Skip unrecognized chord annotations rather than failing the whole track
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

  const companionTracks = track.arrange
    ? buildCompanionTracks({
        parent: track,
        style: track.arrange,
        chords: timedChords,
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
  const duck = autoDuck ? { auto: true, amount: 0.62, release: 0.3 } : undefined;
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
    vocalDip: duck?.auto ? (info?.vocalDip ?? 0.35) : 0,
    lowCut: info?.lowCut,
    tail: info?.tail ?? 0.8,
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
  startSec: number;
  endSec: number;
  seed: number;
  hasVoice: boolean;
}): CompiledTrack[] {
  const { parent, style, chords, startSec, endSec, seed, hasVoice } = params;
  if (!chords.length || endSec <= startSec + 0.1) return [];
  const celloVoice = rustCore.studioLoaded ? 'cellos' : 'bass';
  const celloArt = rustCore.studioLoaded ? 'sustain' : undefined;
  const harpVoice = rustCore.studioLoaded ? 'harp' : 'felt-piano';

  const total = endSec - startSec;
  const fadeOutAt = Math.max(startSec, endSec - Math.min(3.0, total * 0.16));
  const swellMid = startSec + total * 0.55;
  const swellIn = startSec + Math.min(4.0, total * 0.22);

  // Helper: low root bass line (E2–G3, MIDI 40..55)
  const bassNotes = (velScale = 0.55, articulation?: string): CompiledNote[] =>
    chords.map((c) => {
      const rootPc = c.chord.bass ?? c.chord.root;
      let midi = 36 + rootPc; // C2..B2
      if (midi < 40) midi += 12; // keep >= E2 for clean low-end
      return {
        at: c.start,
        duration: Math.max(0.15, (c.end - c.start) * 0.96),
        midi,
        velocity: velScale,
        articulation,
        source: 'chord' as const,
      };
    });

  // Helper: warm open-voicing pad chords (D3–A4, avoiding mid-crowding)
  const padNotes = (centerMidi: number, velScale = 0.44, minTime = startSec, articulation?: string): CompiledNote[] => {
    const out: CompiledNote[] = [];
    let prev: number[] | null = null;
    for (const c of chords) {
      if (c.end <= minTime) continue;
      const voices = voiceChord(c.chord, centerMidi, 'open', prev, [45, 72]);
      prev = voices;
      const noteStart = Math.max(c.start, minTime);
      const dur = Math.max(0.15, (c.end - noteStart) * 0.98);
      for (const midi of voices) {
        out.push({ at: noteStart, duration: dur, midi, velocity: velScale, articulation, source: 'chord' });
      }
    }
    return out;
  };

  // Helper: sparse high shimmer notes on alternating chord changes (air without clutter)
  const shimmerNotes = (velScale = 0.48): CompiledNote[] => {
    const out: CompiledNote[] = [];
    for (let i = 0; i < chords.length; i += 2) {
      const c = chords[i];
      const voices = voiceChord(c.chord, 74, 'open', null, [67, 88]);
      const top = voices[voices.length - 1] ?? 74;
      const mid = voices[Math.max(0, voices.length - 2)] ?? 69;
      out.push({ at: c.start, duration: Math.min(1.8, c.end - c.start), midi: top, velocity: velScale, source: 'chord' });
      if (c.end - c.start > 1.2) {
        out.push({
          at: c.start + (c.end - c.start) * 0.5,
          duration: Math.min(1.4, (c.end - c.start) * 0.5),
          midi: mid,
          velocity: velScale * 0.78,
          source: 'chord',
        });
      }
    }
    return out;
  };

  const gentleArc: LevelPoint[] = [
    { at: startSec, level: 0.35 },
    { at: swellIn, level: 0.56 },
    { at: swellMid, level: 0.66 },
    { at: fadeOutAt, level: 0.52 },
    { at: endSec, level: 0.2 },
  ];

  const lateSwellArc: LevelPoint[] = [
    { at: startSec, level: 0.22 },
    { at: swellIn, level: 0.44 },
    { at: swellMid, level: 0.62 },
    { at: fadeOutAt, level: 0.48 },
    { at: endSec, level: 0.16 },
  ];

  const out: CompiledTrack[] = [];

  if (style === 'minimal') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloVoice,
        parent,
        gainOffset: -9,
        pan: 0.22,
        brightness: 0.45,
        space: 0.45,
        notes: bassNotes(0.52, celloArt),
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
        gainOffset: -8.5,
        pan: 0.28,
        brightness: 0.44,
        space: 0.48,
        notes: bassNotes(0.56, celloArt),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__bed`,
        instrument: 'pad',
        parent,
        gainOffset: -13.5,
        pan: -0.22,
        brightness: 0.36,
        space: 0.58,
        notes: padNotes(55, 0.42),
        dynamics: lateSwellArc,
        hasVoice,
        seed,
      }),
    );
    return out;
  }

  if (style === 'east-asian') {
    out.push(
      makeCompanionTrack({
        id: `${parent.id}__bass`,
        instrument: celloVoice,
        parent,
        gainOffset: -9,
        pan: 0.3,
        brightness: 0.46,
        space: 0.5,
        notes: bassNotes(0.54, celloArt),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__air`,
        instrument: harpVoice,
        parent,
        gainOffset: -10.5,
        pan: -0.32,
        brightness: 0.72,
        space: 0.52,
        notes: shimmerNotes(0.48),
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
        gainOffset: -8,
        pan: 0.3,
        brightness: 0.48,
        space: 0.5,
        notes: bassNotes(0.58, celloArt),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__strings`,
        instrument: 'strings',
        parent,
        gainOffset: -11.5,
        pan: -0.26,
        brightness: 0.52,
        space: 0.56,
        notes: padNotes(57, 0.46, startSec + Math.min(3.5, total * 0.15)),
        dynamics: lateSwellArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__air`,
        instrument: harpVoice,
        parent,
        gainOffset: -11,
        pan: 0.36,
        brightness: 0.76,
        space: 0.5,
        notes: shimmerNotes(0.46),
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
        gainOffset: -6.5,
        pan: 0.1,
        brightness: 0.42,
        space: 0.25,
        notes: bassNotes(0.62),
        dynamics: gentleArc,
        hasVoice,
        seed,
      }),
      makeCompanionTrack({
        id: `${parent.id}__bed`,
        instrument: 'pad',
        parent,
        gainOffset: -12.5,
        pan: -0.2,
        brightness: 0.38,
        space: 0.5,
        notes: padNotes(56, 0.42),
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
      gainOffset: -8.5,
      pan: 0,
      brightness: 0.35,
      space: 0.2,
      notes: bassNotes(0.56),
      dynamics: gentleArc,
      hasVoice,
      seed,
    }),
    makeCompanionTrack({
      id: `${parent.id}__glass`,
      instrument: 'liquid-glass',
      parent,
      gainOffset: -11.5,
      pan: -0.25,
      brightness: 0.65,
      space: 0.58,
      notes: padNotes(62, 0.42),
      dynamics: lateSwellArc,
      hasVoice,
      seed,
    }),
  );
  return out;
}
