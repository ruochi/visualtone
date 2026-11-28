/**
 * Orchestral instrument metadata (ranges, seating pan, articulations, and named percussion hits)
 * used for score schema validation. Rendering orchestral tracks requires `visualtonestudio`.
 */
import type { InstrumentInfo } from './instruments.js';

export interface OrchestralSpec {
  family: 'strings' | 'woodwinds' | 'brass' | 'percussion' | 'keys' | 'choir';
  articulations: Record<string, Record<string, never>>;
  defaultArticulation: string;
  /** Named hits for unpitched percussion: name -> MIDI key. */
  hits?: Record<string, number>;
  /** Max random onset delay, seconds. Sections are looser than soloists. */
  looseness: number;
}

const arts = (...names: string[]): Record<string, Record<string, never>> =>
  Object.fromEntries(names.map((n) => [n, {}]));

const section = () => arts('sustain', 'marcato', 'staccato', 'pizzicato', 'tremolo');

export const PERCUSSION_HITS: Record<string, number> = {
  'bass-drum': 38,
  snare: 39,
  'snare-roll': 40,
  'cymbal-roll': 41,
  'cymbal-roll-soft': 43,
  cymbals: 45,
  'bar-chimes': 46,
  conga: 50,
  tambourine: 52,
  'tambourine-roll': 54,
  'triangle-muted': 55,
  triangle: 57,
  'triangle-roll': 58,
  'finger-cymbal': 59,
  castanets: 61,
  shaker: 64,
  tamtam: 67,
  'sleigh-bells': 70,
  'bell-tree': 71,
  ratchet: 73,
  woodblock: 74,
  'woodblock-high': 75,
};

type Entry = Omit<InstrumentInfo, 'kind' | 'vocalDip'> & { vocalDip?: number; sampled: OrchestralSpec };

const e = (x: Entry): InstrumentInfo => ({ kind: 'sampled', vocalDip: 0.3, ...x });

export const ORCHESTRA: Record<string, InstrumentInfo> = {
  violins: e({ range: [55, 96], center: 72, gain: 0, pan: -0.45, space: 0.32, tail: 1.6, sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 } }),
  violins2: e({ range: [55, 96], center: 67, gain: 1.4, pan: -0.15, space: 0.32, tail: 1.6, sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 } }),
  violas: e({ range: [48, 84], center: 60, gain: -0.4, pan: 0.15, space: 0.32, tail: 1.6, sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 } }),
  cellos: e({ range: [36, 73], center: 50, gain: -0.1, pan: 0.35, space: 0.3, tail: 1.8, sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 } }),
  basses: e({ range: [24, 60], center: 38, gain: -2.2, pan: 0.5, space: 0.28, tail: 1.8, lowCut: 25, sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 } }),
  violin: e({ range: [55, 96], center: 74, gain: -1, pan: -0.25, space: 0.3, tail: 1.4, sampled: { family: 'strings', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato', 'spiccato', 'pizzicato') } }),
  cello: e({ range: [36, 84], center: 55, gain: 0.3, pan: 0.25, space: 0.3, tail: 1.4, sampled: { family: 'strings', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato', 'pizzicato') } }),

  piccolo: e({ range: [72, 103], center: 86, gain: -2.6, pan: -0.05, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.005, articulations: arts('sustain', 'marcato', 'staccato') } }),
  flutes: e({ range: [60, 96], center: 76, gain: -1.3, pan: -0.12, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'marcato', 'staccato') } }),
  flute: e({ range: [60, 96], center: 76, gain: -2, pan: -0.1, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato') } }),
  oboes: e({ range: [58, 91], center: 72, gain: 0.6, pan: 0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'staccato') } }),
  oboe: e({ range: [58, 87], center: 72, gain: -0.5, pan: 0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') } }),
  clarinets: e({ range: [50, 89], center: 67, gain: -1.1, pan: -0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'staccato') } }),
  clarinet: e({ range: [50, 86], center: 67, gain: -3.5, pan: -0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') } }),
  bassoons: e({ range: [34, 76], center: 50, gain: -1.3, pan: 0.12, space: 0.32, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'staccato') } }),

  horns: e({ range: [40, 77], center: 58, gain: -1.7, pan: -0.3, space: 0.4, tail: 1.4, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.01, articulations: arts('sustain', 'marcato', 'staccato') } }),
  horn: e({ range: [40, 76], center: 58, gain: -1.1, pan: -0.3, space: 0.4, tail: 1.4, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato') } }),
  trumpets: e({ range: [52, 88], center: 70, gain: 7.5, pan: 0.05, space: 0.36, tail: 1.2, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'marcato', 'staccato') } }),
  trumpet: e({ range: [52, 88], center: 70, gain: 1.8, pan: 0.05, space: 0.36, tail: 1.2, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato') } }),
  trombones: e({ range: [40, 77], center: 53, gain: 2.6, pan: 0.3, space: 0.36, tail: 1.2, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'marcato', 'staccato') } }),
  tuba: e({ range: [28, 62], center: 41, gain: -0.2, pan: 0.4, space: 0.34, tail: 1.2, lowCut: 25, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.006, articulations: arts('sustain', 'marcato', 'staccato') } }),

  timpani: e({ range: [36, 53], center: 43, gain: 6, pan: -0.05, space: 0.3, tail: 3.5, vocalDip: 0, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit', 'roll', 'roll-crescendo') } }),
  percussion: e({ range: [38, 75], center: 52, gain: 3.9, pan: 0.15, space: 0.32, tail: 5, vocalDip: 0, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, hits: PERCUSSION_HITS, articulations: arts('hit') } }),
  glockenspiel: e({ range: [72, 108], center: 88, gain: 4.4, pan: 0.2, space: 0.34, tail: 3, vocalDip: 0.1, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') } }),
  xylophone: e({ range: [67, 106], center: 84, gain: 5.7, pan: 0.2, space: 0.3, tail: 1.5, vocalDip: 0.1, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') } }),
  chimes: e({ range: [60, 96], center: 72, gain: 2.8, pan: 0.25, space: 0.36, tail: 5, vocalDip: 0.1, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') } }),
  celesta: e({ range: [60, 108], center: 79, gain: 5.1, pan: -0.35, space: 0.34, tail: 3, vocalDip: 0.1, sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') } }),
  harp: e({ range: [36, 96], center: 64, gain: 5.1, pan: -0.5, space: 0.34, tail: 3.5, sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.002, articulations: arts('hit') } }),
  'grand-piano': e({ range: [21, 108], center: 60, gain: 2.1, pan: -0.1, space: 0.24, tail: 3, sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.002, articulations: arts('hit') } }),
  choir: e({ range: [43, 84], center: 62, gain: 3.1, pan: 0, space: 0.4, tail: 1.8, vocalDip: 0.5, sampled: { family: 'choir', defaultArticulation: 'sustain', looseness: 0.01, articulations: arts('sustain') } }),
};

/** Dynamic marks, as velocity 0..1. */
export const DYNAMICS: Record<string, number> = { ppp: 0.1, pp: 0.2, p: 0.33, mp: 0.48, mf: 0.62, f: 0.76, ff: 0.88, fff: 0.97 };
