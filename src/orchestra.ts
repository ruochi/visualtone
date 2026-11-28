/**
 * Sampled orchestra, played from Sonatina Symphonic Orchestra (SFZ).
 * Names here are what a score writes; each articulation points at one .sfz
 * file in the library. Ranges come from the sample maps.
 */
import type { InstrumentInfo } from './instruments.js';

/** Sonatina Symphonic Orchestra at a fixed commit, so a score always gets the same samples. */
export const SONATINA = {
  repo: 'peastman/sso',
  commit: '32bbdb169aef636b8216029a2e056424ba7c2abb',
  root: 'Sonatina Symphonic Orchestra',
  license: 'Creative Commons Sampling Plus 1.0 (horn sustains: CC BY-SA 3.0)',
  credit: 'Instrument samples: Sonatina Symphonic Orchestra (CC Sampling Plus 1.0)',
} as const;

export interface SampledArticulation {
  sfz: string;
  /** Added to the note before the sample map is read (timpani rolls live two octaves up). */
  keyOffset?: number;
}

export interface SampledSpec {
  family: 'strings' | 'woodwinds' | 'brass' | 'percussion' | 'keys' | 'choir';
  articulations: Record<string, SampledArticulation>;
  defaultArticulation: string;
  /** Named hits for unpitched percussion: name → key. */
  hits?: Record<string, number>;
  /** Max random onset delay, seconds. Sections are looser than soloists. */
  looseness: number;
}

const S = 'Strings - Notation/';
const W = 'Woodwinds - Notation/';
const B = 'Brass - Notation/';
const P = 'Percussion/';

const arts = (entries: Record<string, string>): Record<string, SampledArticulation> =>
  Object.fromEntries(Object.entries(entries).map(([k, sfz]) => [k, { sfz }]));

const section = (name: string) =>
  arts({
    sustain: `${S}${name} Sustain.sfz`,
    marcato: `${S}${name} Marcato.sfz`,
    staccato: `${S}${name} Staccato.sfz`,
    pizzicato: `${S}${name} Pizzicato.sfz`,
    tremolo: `${S}${name} Tremolo.sfz`,
  });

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

type Entry = Omit<InstrumentInfo, 'kind' | 'vocalDip'> & { vocalDip?: number; sampled: SampledSpec };

const e = (x: Entry): InstrumentInfo => ({ kind: 'sampled', vocalDip: 0.3, ...x });

/**
 * gain: dB that brings a mezzo-forte note to the same loudness as the others
 * in its family, measured from the samples (scripts/calibrate-orchestra.mjs).
 * pan: a standard seating plan, violins left, cellos and basses right.
 */
export const ORCHESTRA: Record<string, InstrumentInfo> = {
  violins: e({ range: [55, 96], center: 72, gain: 0, pan: -0.45, space: 0.32, tail: 1.6, sampled: { family: 'strings', articulations: section('1st Violins'), defaultArticulation: 'sustain', looseness: 0.012 } }),
  violins2: e({ range: [55, 96], center: 67, gain: 1.4, pan: -0.15, space: 0.32, tail: 1.6, sampled: { family: 'strings', articulations: section('2nd Violins'), defaultArticulation: 'sustain', looseness: 0.012 } }),
  violas: e({ range: [48, 84], center: 60, gain: -0.4, pan: 0.15, space: 0.32, tail: 1.6, sampled: { family: 'strings', articulations: section('Violas'), defaultArticulation: 'sustain', looseness: 0.012 } }),
  cellos: e({ range: [36, 73], center: 50, gain: -0.1, pan: 0.35, space: 0.3, tail: 1.8, sampled: { family: 'strings', articulations: section('Celli'), defaultArticulation: 'sustain', looseness: 0.012 } }),
  basses: e({ range: [24, 60], center: 38, gain: -2.2, pan: 0.5, space: 0.28, tail: 1.8, lowCut: 25, sampled: { family: 'strings', articulations: section('Basses'), defaultArticulation: 'sustain', looseness: 0.012 } }),
  violin: e({ range: [55, 96], center: 74, gain: -1, pan: -0.25, space: 0.3, tail: 1.4, sampled: {
    family: 'strings', defaultArticulation: 'sustain', looseness: 0.004,
    articulations: arts({
      sustain: `${S}Violin Solo 1 Sustain (looped).sfz`, marcato: `${S}Violin Solo 1 Marcato (looped).sfz`, staccato: `${S}Violin Solo 1 Staccato.sfz`,
      spiccato: `${S}Violin Solo 1 Spiccato.sfz`, pizzicato: `${S}Violin Solo 1 Pizzicato.sfz`,
    }),
  } }),
  cello: e({ range: [36, 84], center: 55, gain: 0.3, pan: 0.25, space: 0.3, tail: 1.4, sampled: {
    family: 'strings', defaultArticulation: 'sustain', looseness: 0.004,
    articulations: arts({ sustain: `${S}Cello Solo Sustain.sfz`, marcato: `${S}Cello Solo Marcato.sfz`, staccato: `${S}Cello Solo Staccato.sfz`, pizzicato: `${S}Cello Solo Pizzicato.sfz` }),
  } }),

  piccolo: e({ range: [72, 103], center: 86, gain: -2.6, pan: -0.05, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.005, articulations: arts({ sustain: `${W}Piccolo Solo Sustain (looped).sfz`, marcato: `${W}Piccolo Solo Marcato (looped).sfz`, staccato: `${W}Piccolo Solo Staccato.sfz` }) } }),
  flutes: e({ range: [60, 96], center: 76, gain: -1.3, pan: -0.12, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts({ sustain: `${W}Flutes Sustain (looped).sfz`, marcato: `${W}Flutes Marcato (looped).sfz`, staccato: `${W}Flutes Staccato.sfz` }) } }),
  flute: e({ range: [60, 96], center: 76, gain: -2, pan: -0.1, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts({ sustain: `${W}Flute Solo 1 Sustain (looped).sfz`, marcato: `${W}Flute Solo 1 Marcato (looped).sfz`, staccato: `${W}Flute Solo 1 Staccato.sfz` }) } }),
  oboes: e({ range: [58, 91], center: 72, gain: 0.6, pan: 0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts({ sustain: `${W}Oboes Sustain (looped).sfz`, staccato: `${W}Oboes Staccato.sfz` }) } }),
  oboe: e({ range: [58, 87], center: 72, gain: -0.5, pan: 0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts({ sustain: `${W}Oboe Solo Sustain (looped).sfz`, staccato: `${W}Oboe Solo Staccato.sfz` }) } }),
  clarinets: e({ range: [50, 89], center: 67, gain: -1.1, pan: -0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts({ sustain: `${W}Clarinets Sustain (looped).sfz`, staccato: `${W}Clarinets Staccato.sfz` }) } }),
  clarinet: e({ range: [50, 86], center: 67, gain: -3.5, pan: -0.08, space: 0.34, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts({ sustain: `${W}Clarinet Solo Sustain (looped).sfz`, staccato: `${W}Clarinet Solo Staccato.sfz` }) } }),
  bassoons: e({ range: [34, 76], center: 50, gain: -1.3, pan: 0.12, space: 0.32, tail: 1, sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts({ sustain: `${W}Bassoons Sustain (looped).sfz`, staccato: `${W}Bassoons Staccato.sfz` }) } }),

  horns: e({ range: [40, 77], center: 58, gain: -1.7, pan: -0.3, space: 0.4, tail: 1.4, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.01, articulations: arts({ sustain: `${B}Horns Sustain.sfz`, marcato: `${B}Horns Marcato.sfz`, staccato: `${B}Horns Staccato.sfz` }) } }),
  horn: e({ range: [40, 76], center: 58, gain: -1.1, pan: -0.3, space: 0.4, tail: 1.4, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts({ sustain: `${B}Horn Solo Sustain (looped).sfz`, marcato: `${B}Horn Solo Marcato (looped).sfz`, staccato: `${B}Horn Solo Staccato.sfz` }) } }),
  trumpets: e({ range: [52, 88], center: 70, gain: 7.5, pan: 0.05, space: 0.36, tail: 1.2, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts({ sustain: `${B}Trumpets Sustain (looped).sfz`, marcato: `${B}Trumpets Marcato (looped).sfz`, staccato: `${B}Trumpets Staccato.sfz` }) } }),
  trumpet: e({ range: [52, 88], center: 70, gain: 1.8, pan: 0.05, space: 0.36, tail: 1.2, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts({ sustain: `${B}Trumpet Solo Sustain (looped).sfz`, marcato: `${B}Trumpet Solo Marcato (looped).sfz`, staccato: `${B}Trumpet Solo Staccato.sfz` }) } }),
  trombones: e({ range: [40, 77], center: 53, gain: 2.6, pan: 0.3, space: 0.36, tail: 1.2, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts({ sustain: `${B}Trombones Sustain (looped).sfz`, marcato: `${B}Trombones Marcato (looped).sfz`, staccato: `${B}Trombones Staccato.sfz` }) } }),
  tuba: e({ range: [28, 62], center: 41, gain: -0.2, pan: 0.4, space: 0.34, tail: 1.2, lowCut: 25, sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.006, articulations: arts({ sustain: `${B}Tuba Sustain (looped).sfz`, marcato: `${B}Tuba Marcato (looped).sfz`, staccato: `${B}Tuba Staccato.sfz` }) } }),

  timpani: e({ range: [36, 53], center: 43, gain: 6, pan: -0.05, space: 0.3, tail: 3.5, vocalDip: 0, sampled: {
    family: 'percussion', defaultArticulation: 'hit', looseness: 0.003,
    articulations: { hit: { sfz: `${P}Timpani.sfz` }, roll: { sfz: `${P}Timpani.sfz`, keyOffset: 24 }, 'roll-crescendo': { sfz: `${P}Timpani.sfz`, keyOffset: 48 } },
  } }),
  percussion: e({ range: [38, 75], center: 52, gain: 3.9, pan: 0.15, space: 0.32, tail: 5, vocalDip: 0, sampled: {
    family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, hits: PERCUSSION_HITS,
    articulations: { hit: { sfz: `${P}All Unpitched Percussion.sfz` } },
  } }),
  // Mallets: the library maps written pitch. Offsets make the score pitch the sounding pitch
  // (measured: glockenspiel and xylophone sound two octaves above their key, chimes one).
  glockenspiel: e({ range: [72, 108], center: 88, gain: 4.4, pan: 0.2, space: 0.34, tail: 3, vocalDip: 0.1, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: { hit: { sfz: `${P}Glockenspiel.sfz`, keyOffset: -24 } } } }),
  xylophone: e({ range: [67, 106], center: 84, gain: 5.7, pan: 0.2, space: 0.3, tail: 1.5, vocalDip: 0.1, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: { hit: { sfz: `${P}Xylophone.sfz`, keyOffset: -24 } } } }),
  chimes: e({ range: [60, 96], center: 72, gain: 2.8, pan: 0.25, space: 0.36, tail: 5, vocalDip: 0.1, sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: { hit: { sfz: `${P}Chimes.sfz`, keyOffset: -12 } } } }),
  celesta: e({ range: [60, 108], center: 79, gain: 5.1, pan: -0.35, space: 0.34, tail: 3, vocalDip: 0.1, sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.003, articulations: { hit: { sfz: `${P}Celeste.sfz` } } } }),
  harp: e({ range: [36, 96], center: 64, gain: 5.1, pan: -0.5, space: 0.34, tail: 3.5, sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.002, articulations: { hit: { sfz: 'Concert Harp.sfz' } } } }),
  'grand-piano': e({ range: [21, 108], center: 60, gain: 2.1, pan: -0.1, space: 0.24, tail: 3, sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.002, articulations: { hit: { sfz: 'Grand Piano/Grand Piano.sfz' } } } }),
  choir: e({ range: [43, 84], center: 62, gain: 3.1, pan: 0, space: 0.4, tail: 1.8, vocalDip: 0.5, sampled: { family: 'choir', defaultArticulation: 'sustain', looseness: 0.01, articulations: { sustain: { sfz: 'Chorus - Notation/Mixed Chorus.sfz' } } } }),
};

/** Dynamic marks, as velocity 0..1. */
export const DYNAMICS: Record<string, number> = { ppp: 0.1, pp: 0.2, p: 0.33, mp: 0.48, mf: 0.62, f: 0.76, ff: 0.88, fff: 0.97 };
