/**
 * Zero-dependency standard ABC notation parser for VisualTone.
 *
 * Supports:
 * - Optional headers: M: (meter), L: (unit note length), Q: (tempo), K: (key)
 * - Inline chord symbols: "Bm", "Gmaj7", "Dadd9", "A/C#"
 * - Accidentals (^, ^^, _, __, =), octave modifiers (', ,), key signatures & bar-level persistence
 * - Durations (2, 3, /2, /, 3/2), broken rhythms (>, <), ties (-), rests (z, x)
 * - Polyphonic chords ([CEG]), triplets ((3ABC), slurs ((AB)), and repeat bars (|: ... :|)
 */

export interface AbcNote {
  /** Start position in quarter-note beats from the beginning of the ABC phrase. */
  beat: number;
  /** Duration in quarter-note beats. */
  durationBeats: number;
  /** MIDI note number (0..127). */
  midi: number;
  /** 0-based bar index. */
  bar: number;
  /** Beat offset within the bar (quarter-note beats). */
  beatInBar: number;
  /** True when inside a slur (...) for smoother legato articulation. */
  slur: boolean;
}

export interface AbcChord {
  /** Start position in quarter-note beats. */
  beat: number;
  /** Duration in quarter-note beats until the next chord or end of phrase. */
  durationBeats: number;
  /** Raw chord symbol (e.g. "Bm", "Gmaj7", "Dadd9", "A/C#"). */
  symbol: string;
  /** 0-based bar index. */
  bar: number;
}

export interface ParsedAbc {
  notes: AbcNote[];
  chords: AbcChord[];
  totalBeats: number;
  key?: string;
  bpm?: number;
  meter?: string;
}

const BASE_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Number of sharps (>0) or flats (<0) for standard major/minor keys. */
const KEY_FIFTHS: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
  Am: 0, Em: 1, Bm: 2, 'F#m': 3, 'C#m': 4, 'G#m': 5, 'D#m': 6, 'A#m': 7,
  Dm: -1, Gm: -2, Cm: -3, Fm: -4, Bbm: -5, Ebm: -6, Abm: -7,
};

const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

function keyAccidentals(rawKey?: string): Record<string, number> {
  const acc: Record<string, number> = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  if (!rawKey) return acc;
  const cleaned = rawKey.trim().replace(/\s+/g, ' ');
  // Normalize "D major" -> "D", "B minor" -> "Bm", "F# min" -> "F#m", "Dmaj" -> "D"
  const m = /^([A-Ga-g])([#b]?)(?:\s*(maj(?:or)?|min(?:or)?|m))?/i.exec(cleaned);
  if (!m) return acc;
  const letter = m[1].toUpperCase();
  const sign = m[2] ?? '';
  const mode = (m[3] ?? '').toLowerCase();
  const isMinor = mode === 'm' || mode.startsWith('min');
  const norm = `${letter}${sign}${isMinor ? 'm' : ''}`;
  const fifths = KEY_FIFTHS[norm] ?? 0;
  if (fifths > 0) {
    for (let i = 0; i < Math.min(7, fifths); i++) acc[SHARP_ORDER[i]] = 1;
  } else if (fifths < 0) {
    for (let i = 0; i < Math.min(7, -fifths); i++) acc[FLAT_ORDER[i]] = -1;
  }
  return acc;
}

function parseFraction(str: string): number {
  const parts = str.trim().split('/');
  if (parts.length === 1) return Number(parts[0]) || 1;
  const num = parts[0] === '' ? 1 : Number(parts[0]);
  const den = parts[1] === '' ? 2 : Number(parts[1]);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 1;
  return num / den;
}

function parseDurationModifier(src: string, pos: number): { mult: number; next: number } {
  let i = pos;
  let numStr = '';
  while (i < src.length && src[i] >= '0' && src[i] <= '9') numStr += src[i++];
  let mult = numStr ? Number(numStr) : 1;
  if (i < src.length && src[i] === '/') {
    let slashes = 0;
    while (i < src.length && src[i] === '/') {
      slashes++;
      i++;
    }
    let denStr = '';
    while (i < src.length && src[i] >= '0' && src[i] <= '9') denStr += src[i++];
    if (denStr) {
      const den = Number(denStr);
      if (den > 0) mult /= den;
    } else {
      mult /= 2 ** slashes;
    }
  }
  return { mult, next: i };
}

/** Expand simple |: ... :| repeat sections in the ABC body before tokenizing. */
function expandRepeats(body: string): string {
  return body.replace(/\|:([\s\S]*?):\|/g, (_m, inner: string) => `| ${inner.trim()} | ${inner.trim()} |`);
}

function normalizeKeyLabel(raw: string): string {
  const m = /^([A-Ga-g])([#b]?)(?:\s*(maj(?:or)?|min(?:or)?|m))?/i.exec(raw.trim());
  if (!m) return raw.trim();
  const root = m[1].toUpperCase() + (m[2] ?? '');
  const mode = (m[3] ?? '').toLowerCase();
  return mode === 'm' || mode.startsWith('min') ? `${root} minor` : `${root} major`;
}

export function parseAbc(abcText: string, defaults?: { key?: string; meter?: string }): ParsedAbc {
  const lines = abcText.replace(/\r\n/g, '\n').split('\n');
  let keyStr = defaults?.key;
  let meterStr = defaults?.meter ?? '4/4';
  let unitBeats = 0.5; // L:1/8 = 0.5 quarter-note beats
  let explicitUnit = false;
  let bpm: number | undefined;
  const bodyLines: string[] = [];

  for (const rawLine of lines) {
    const noComment = rawLine.replace(/%.*$/, '').trim();
    if (!noComment) continue;
    const hdr = /^([A-Za-z]):\s*(.*)$/.exec(noComment);
    if (hdr) {
      const tag = hdr[1].toUpperCase();
      const val = hdr[2].trim();
      if (tag === 'M') {
        meterStr = val === 'C' ? '4/4' : val === 'C|' ? '2/2' : val;
        if (!explicitUnit) {
          const ratio = parseFraction(meterStr);
          unitBeats = ratio < 0.75 ? 0.25 : 0.5;
        }
      } else if (tag === 'L') {
        unitBeats = parseFraction(val) * 4;
        explicitUnit = true;
      } else if (tag === 'Q') {
        // Supports Q:84 or Q:1/4=84 or Q:1/8=120
        const eq = /^(\d+\/\d+)\s*=\s*(\d+(?:\.\d+)?)/.exec(val);
        if (eq) {
          const refBeats = parseFraction(eq[1]) * 4;
          bpm = Number(eq[2]) * refBeats;
        } else {
          const n = Number(val);
          if (Number.isFinite(n) && n > 0) bpm = n;
        }
      } else if (tag === 'K') {
        keyStr = normalizeKeyLabel(val);
      }
      continue;
    }
    bodyLines.push(noComment);
  }

  const body = expandRepeats(bodyLines.join(' '));
  const keyAcc = keyAccidentals(keyStr);
  let barAcc: Record<string, number> = {};

  const notes: AbcNote[] = [];
  const rawChords: Array<{ beat: number; symbol: string; bar: number }> = [];

  let beat = 0;
  let bar = 0;
  let barStartBeat = 0;
  let slurDepth = 0;
  let tupletRemaining = 0;
  let tupletScale = 1;
  let pendingBroken: '>' | '<' | null = null;
  let lastEventStart = -1;
  let lastEventNotes: AbcNote[] = [];
  let tiePending = false;
  let prevNoteByMidi = new Map<number, AbcNote>();

  const parseSinglePitch = (src: string, start: number): { midi: number; next: number } | null => {
    let i = start;
    let explicitAcc: number | undefined;
    if (src[i] === '^') {
      explicitAcc = 1;
      i++;
      if (src[i] === '^') {
        explicitAcc = 2;
        i++;
      }
    } else if (src[i] === '_') {
      explicitAcc = -1;
      i++;
      if (src[i] === '_') {
        explicitAcc = -2;
        i++;
      }
    } else if (src[i] === '=') {
      explicitAcc = 0;
      i++;
    }
    if (i >= src.length) return null;
    const ch = src[i];
    const upper = ch.toUpperCase();
    if (BASE_SEMITONE[upper] === undefined) return null;
    i++;

    let octave = ch === upper ? 4 : 5;
    while (i < src.length && (src[i] === "'" || src[i] === ',')) {
      if (src[i] === "'") octave++;
      else octave--;
      i++;
    }

    const pitchKey = `${upper}${octave}`;
    if (explicitAcc !== undefined) {
      barAcc[pitchKey] = explicitAcc;
    }
    const acc = barAcc[pitchKey] ?? keyAcc[upper] ?? 0;
    const midi = Math.max(12, Math.min(115, (octave + 1) * 12 + BASE_SEMITONE[upper] + acc));
    return { midi, next: i };
  };

  let i = 0;
  while (i < body.length) {
    const ch = body[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Inline chord symbol: "Bm", "Gmaj7", "Dadd9", "A/C#"
    if (ch === '"') {
      const end = body.indexOf('"', i + 1);
      if (end > i + 1) {
        const sym = body.slice(i + 1, end).trim();
        // Ignore ABC annotations like "^text" or "_text" or "@x,y"
        if (sym && !/^[\^_<>@]/.test(sym)) {
          rawChords.push({ beat, symbol: sym, bar });
        }
        i = end + 1;
      } else {
        i++;
      }
      continue;
    }

    // Barline
    if (ch === '|' || ch === ':') {
      while (i < body.length && (body[i] === '|' || body[i] === ':' || body[i] === ']')) i++;
      if (beat > barStartBeat + 1e-6) {
        bar++;
        barStartBeat = beat;
        barAcc = {};
      }
      continue;
    }

    // Triplet / tuplet: (3 or (2 or (4
    if (ch === '(' && i + 1 < body.length && body[i + 1] >= '2' && body[i + 1] <= '9') {
      const n = Number(body[i + 1]);
      tupletRemaining = n;
      tupletScale = n === 2 ? 1.5 : n === 3 ? 2 / 3 : n === 4 ? 0.75 : (n - 1) / n;
      i += 2;
      continue;
    }

    // Slurs
    if (ch === '(') {
      slurDepth++;
      i++;
      continue;
    }
    if (ch === ')') {
      slurDepth = Math.max(0, slurDepth - 1);
      i++;
      continue;
    }

    // Ties
    if (ch === '-') {
      tiePending = true;
      i++;
      continue;
    }

    // Broken rhythm (> or <)
    if (ch === '>' || ch === '<') {
      pendingBroken = ch;
      i++;
      continue;
    }

    // Skip decorations (!ff!, +trill+, ~, ., H, L, M, O, P, S, T, u, v)
    if (ch === '!' || ch === '+') {
      const close = body.indexOf(ch, i + 1);
      i = close > i ? close + 1 : i + 1;
      continue;
    }
    if (ch === '~' || ch === '.' || ch === '\\') {
      i++;
      continue;
    }

    // Rests (z, Z, x)
    if (ch === 'z' || ch === 'Z' || ch === 'x') {
      const isWholeBar = ch === 'Z';
      const { mult, next } = parseDurationModifier(body, i + 1);
      const dur = isWholeBar ? mult * parseFraction(meterStr) * 4 : unitBeats * mult;
      const scaled = tupletRemaining > 0 ? dur * tupletScale : dur;
      if (tupletRemaining > 0) tupletRemaining--;
      beat += scaled;
      lastEventNotes = [];
      lastEventStart = -1;
      tiePending = false;
      prevNoteByMidi.clear();
      i = next;
      continue;
    }

    // Inline chord bracket: [CEG]2
    if (ch === '[') {
      // Inline field [K:Am] or [M:3/4] or [L:1/8]
      if (i + 2 < body.length && body[i + 2] === ':') {
        const close = body.indexOf(']', i + 1);
        if (close > i) {
          const tag = body[i + 1].toUpperCase();
          const val = body.slice(i + 3, close).trim();
          if (tag === 'K') {
            Object.assign(keyAcc, keyAccidentals(val));
            barAcc = {};
          } else if (tag === 'L') {
            unitBeats = parseFraction(val) * 4;
          }
          i = close + 1;
          continue;
        }
      }

      i++;
      const chordPitches: number[] = [];
      let innerMult: number | undefined;
      while (i < body.length && body[i] !== ']') {
        if (/\s/.test(body[i])) {
          i++;
          continue;
        }
        const parsed = parseSinglePitch(body, i);
        if (parsed) {
          chordPitches.push(parsed.midi);
          i = parsed.next;
          const beforeDm = i;
          const dm = parseDurationModifier(body, i);
          if (dm.next > beforeDm && innerMult === undefined) innerMult = dm.mult;
          i = dm.next;
        } else {
          i++;
        }
      }
      if (i < body.length && body[i] === ']') i++;
      const beforeOuter = i;
      const { mult: outerMult, next } = parseDurationModifier(body, i);
      const mult = next > beforeOuter ? outerMult : (innerMult ?? 1);
      let dur = unitBeats * mult;
      if (tupletRemaining > 0) {
        dur *= tupletScale;
        tupletRemaining--;
      }
      if (pendingBroken && lastEventNotes.length > 0) {
        const prevDur = lastEventNotes[0].durationBeats;
        const delta = pendingBroken === '>' ? prevDur * 0.5 : -prevDur * 0.5;
        for (const pn of lastEventNotes) pn.durationBeats = Math.max(0.05, pn.durationBeats + delta);
        beat = lastEventStart + lastEventNotes[0].durationBeats;
        dur = Math.max(0.05, dur - delta);
        pendingBroken = null;
      }

      const currentNotes: AbcNote[] = [];
      const nextMap = new Map<number, AbcNote>();
      for (const midi of chordPitches) {
        if (tiePending && prevNoteByMidi.has(midi)) {
          const prev = prevNoteByMidi.get(midi)!;
          prev.durationBeats += dur;
          nextMap.set(midi, prev);
          currentNotes.push(prev);
        } else {
          const n: AbcNote = {
            beat,
            durationBeats: dur,
            midi,
            bar,
            beatInBar: beat - barStartBeat,
            slur: slurDepth > 0,
          };
          notes.push(n);
          currentNotes.push(n);
          nextMap.set(midi, n);
        }
      }
      lastEventStart = beat;
      lastEventNotes = currentNotes;
      prevNoteByMidi = nextMap;
      tiePending = false;
      beat += dur;
      i = next;
      continue;
    }

    // Single note
    const parsed = parseSinglePitch(body, i);
    if (parsed) {
      const { mult, next } = parseDurationModifier(body, parsed.next);
      let dur = unitBeats * mult;
      if (tupletRemaining > 0) {
        dur *= tupletScale;
        tupletRemaining--;
      }
      if (pendingBroken && lastEventNotes.length > 0) {
        const prevDur = lastEventNotes[0].durationBeats;
        const delta = pendingBroken === '>' ? prevDur * 0.5 : -prevDur * 0.5;
        for (const pn of lastEventNotes) pn.durationBeats = Math.max(0.05, pn.durationBeats + delta);
        beat = lastEventStart + lastEventNotes[0].durationBeats;
        dur = Math.max(0.05, dur - delta);
        pendingBroken = null;
      }

      const nextMap = new Map<number, AbcNote>();
      let current: AbcNote;
      if (tiePending && prevNoteByMidi.has(parsed.midi)) {
        current = prevNoteByMidi.get(parsed.midi)!;
        current.durationBeats += dur;
      } else {
        current = {
          beat,
          durationBeats: dur,
          midi: parsed.midi,
          bar,
          beatInBar: beat - barStartBeat,
          slur: slurDepth > 0,
        };
        notes.push(current);
      }
      nextMap.set(parsed.midi, current);
      lastEventStart = beat;
      lastEventNotes = [current];
      prevNoteByMidi = nextMap;
      tiePending = false;
      beat += dur;
      i = next;
      continue;
    }

    // Unknown character: skip safely
    i++;
  }

  const totalBeats = Math.max(beat, ...notes.map((n) => n.beat + n.durationBeats), 0);
  const chords: AbcChord[] = rawChords.map((c, idx) => {
    const nextBeat = idx + 1 < rawChords.length ? rawChords[idx + 1].beat : totalBeats;
    return {
      beat: c.beat,
      durationBeats: Math.max(0.25, nextBeat - c.beat),
      symbol: c.symbol,
      bar: c.bar,
    };
  });

  return {
    notes,
    chords,
    totalBeats,
    key: keyStr,
    bpm,
    meter: meterStr,
  };
}
