/**
 * Studio instrument metadata (ranges, seating pan, articulations, and named percussion hits)
 * used for score schema validation and Studio synthesis. Rendering Studio tracks requires `visualtonestudio`.
 */
import type { InstrumentInfo, MusicalRole } from './instruments.js';

export type StudioFamily =
  | 'strings'
  | 'woodwinds'
  | 'brass'
  | 'percussion'
  | 'keys'
  | 'choir'
  | 'guitars'
  | 'world';

export interface OrchestralSpec {
  family: StudioFamily;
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

type Entry = Omit<InstrumentInfo, 'kind' | 'vocalDip'> & {
  vocalDip?: number;
  roles?: MusicalRole[];
  genres?: string[];
  description?: string;
  sampled: OrchestralSpec;
};

const e = (x: Entry): InstrumentInfo => ({ kind: 'sampled', vocalDip: 0.3, ...x });

/** Original 30 classical symphonic instruments backed by Sonatina SFZ reference library. */
export const CLASSICAL_ORCHESTRA: Record<string, InstrumentInfo> = {
  violins: e({
    range: [55, 96], center: 72, gain: 0, pan: -0.45, space: 0.32, tail: 1.6,
    roles: ['lead', 'harmony', 'texture'], genres: ['orchestral', 'cinematic'],
    description: '1st violin section: soaring melodies, lush pads, pizzicato, tremolo',
    sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 },
  }),
  violins2: e({
    range: [55, 96], center: 67, gain: 1.4, pan: -0.15, space: 0.32, tail: 1.6,
    roles: ['harmony', 'texture'], genres: ['orchestral', 'cinematic'],
    description: '2nd violin section: inner string harmony and rhythmic accompaniment',
    sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 },
  }),
  violas: e({
    range: [48, 84], center: 60, gain: -0.4, pan: 0.15, space: 0.32, tail: 1.6,
    roles: ['harmony', 'texture'], genres: ['orchestral', 'cinematic'],
    description: 'Viola section: warm alto/tenor string glue',
    sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 },
  }),
  cellos: e({
    range: [36, 73], center: 50, gain: -0.1, pan: 0.35, space: 0.3, tail: 1.8,
    roles: ['bass', 'harmony', 'lead'], genres: ['orchestral', 'cinematic', 'world'],
    description: 'Cello section: rich baritone lyricism and low string foundation',
    sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 },
  }),
  basses: e({
    range: [24, 60], center: 38, gain: -2.2, pan: 0.5, space: 0.28, tail: 1.8, lowCut: 25,
    roles: ['bass'], genres: ['orchestral', 'cinematic'],
    description: 'Double bass section: deep orchestral floor and bowed/plucked bass',
    sampled: { family: 'strings', articulations: section(), defaultArticulation: 'sustain', looseness: 0.012 },
  }),
  violin: e({
    range: [55, 96], center: 74, gain: -1, pan: -0.25, space: 0.3, tail: 1.4,
    roles: ['lead'], genres: ['orchestral', 'cinematic', 'folk'],
    description: 'Solo violin: intimate expressive melody and agile spiccato',
    sampled: { family: 'strings', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato', 'spiccato', 'pizzicato') },
  }),
  cello: e({
    range: [36, 84], center: 55, gain: 0.3, pan: 0.25, space: 0.3, tail: 1.4,
    roles: ['lead', 'harmony'], genres: ['orchestral', 'cinematic', 'folk'],
    description: 'Solo cello: emotional singing tenor/bass soloist',
    sampled: { family: 'strings', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato', 'pizzicato') },
  }),

  piccolo: e({
    range: [72, 103], center: 86, gain: -2.6, pan: -0.05, space: 0.34, tail: 1,
    roles: ['lead', 'texture'], genres: ['orchestral', 'cinematic'],
    description: 'Piccolo: sparkling top-octave orchestral brilliance',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.005, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  flutes: e({
    range: [60, 96], center: 76, gain: -1.3, pan: -0.12, space: 0.34, tail: 1,
    roles: ['lead', 'harmony', 'texture'], genres: ['orchestral', 'cinematic'],
    description: 'Flute section: airy upper woodwind lines andruns',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  flute: e({
    range: [60, 96], center: 76, gain: -2, pan: -0.1, space: 0.34, tail: 1,
    roles: ['lead'], genres: ['orchestral', 'cinematic', 'jazz', 'folk'],
    description: 'Solo concert flute: pure lyrical woodwind lead',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  oboes: e({
    range: [58, 91], center: 72, gain: 0.6, pan: 0.08, space: 0.34, tail: 1,
    roles: ['harmony', 'lead'], genres: ['orchestral', 'cinematic'],
    description: 'Oboe section: focused pastoral woodwind harmony',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'staccato') },
  }),
  oboe: e({
    range: [58, 87], center: 72, gain: -0.5, pan: 0.08, space: 0.34, tail: 1,
    roles: ['lead'], genres: ['orchestral', 'cinematic'],
    description: 'Solo oboe: poignant singing double-reed melody',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  clarinets: e({
    range: [50, 89], center: 67, gain: -1.1, pan: -0.08, space: 0.34, tail: 1,
    roles: ['harmony', 'texture'], genres: ['orchestral', 'cinematic'],
    description: 'Clarinet section: smooth mid-register woodwind blend',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'staccato') },
  }),
  clarinet: e({
    range: [50, 86], center: 67, gain: -3.5, pan: -0.08, space: 0.34, tail: 1,
    roles: ['lead'], genres: ['orchestral', 'cinematic', 'jazz'],
    description: 'Solo clarinet: warm woody melody and agile arpeggios',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  bassoons: e({
    range: [34, 76], center: 50, gain: -1.3, pan: 0.12, space: 0.32, tail: 1,
    roles: ['bass', 'harmony'], genres: ['orchestral', 'cinematic'],
    description: 'Bassoon section: dark woodwind bass and mischievous staccato',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'staccato') },
  }),

  horns: e({
    range: [40, 77], center: 58, gain: -1.7, pan: -0.3, space: 0.4, tail: 1.4,
    roles: ['harmony', 'lead'], genres: ['orchestral', 'cinematic'],
    description: 'French horn section: noble cinematic brass swells and chords',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.01, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  horn: e({
    range: [40, 76], center: 58, gain: -1.1, pan: -0.3, space: 0.4, tail: 1.4,
    roles: ['lead', 'harmony'], genres: ['orchestral', 'cinematic'],
    description: 'Solo French horn: heroic and warm brass soloist',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  trumpets: e({
    range: [52, 88], center: 70, gain: 7.5, pan: 0.05, space: 0.36, tail: 1.2,
    roles: ['lead', 'harmony'], genres: ['orchestral', 'cinematic'],
    description: 'Trumpet section: bright triumphant fanfares and climaxes',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  trumpet: e({
    range: [52, 88], center: 70, gain: 1.8, pan: 0.05, space: 0.36, tail: 1.2,
    roles: ['lead'], genres: ['orchestral', 'cinematic', 'jazz', 'pop'],
    description: 'Solo trumpet: clear heraldic or jazz brass lead',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  trombones: e({
    range: [40, 77], center: 53, gain: 2.6, pan: 0.3, space: 0.36, tail: 1.2,
    roles: ['harmony', 'bass'], genres: ['orchestral', 'cinematic'],
    description: 'Trombone section: powerful low-mid brass weight',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.008, articulations: arts('sustain', 'marcato', 'staccato') },
  }),
  tuba: e({
    range: [28, 62], center: 41, gain: -0.2, pan: 0.4, space: 0.34, tail: 1.2, lowCut: 25,
    roles: ['bass'], genres: ['orchestral', 'cinematic', 'jazz'],
    description: 'Solo tuba: massive brass foundation',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.006, articulations: arts('sustain', 'marcato', 'staccato') },
  }),

  timpani: e({
    range: [36, 53], center: 43, gain: 6, pan: -0.05, space: 0.3, tail: 3.5, vocalDip: 0,
    roles: ['rhythm', 'bass'], genres: ['orchestral', 'cinematic'],
    description: 'Orchestral timpani: pitched kettle-drum hits and thunderous rolls',
    sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit', 'roll', 'roll-crescendo') },
  }),
  percussion: e({
    range: [38, 75], center: 52, gain: 3.9, pan: 0.15, space: 0.32, tail: 5, vocalDip: 0,
    roles: ['rhythm', 'texture'], genres: ['orchestral', 'cinematic', 'world'],
    description: '22 concert percussion hits & rolls (bass-drum, cymbals, tamtam, triangle, etc.)',
    sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, hits: PERCUSSION_HITS, articulations: arts('hit') },
  }),
  glockenspiel: e({
    range: [72, 108], center: 88, gain: 4.4, pan: 0.2, space: 0.34, tail: 3, vocalDip: 0.1,
    roles: ['texture', 'lead'], genres: ['orchestral', 'cinematic', 'pop'],
    description: 'Orchestral glockenspiel: bright bell sparkle on melody tops',
    sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  xylophone: e({
    range: [67, 106], center: 84, gain: 5.7, pan: 0.2, space: 0.3, tail: 1.5, vocalDip: 0.1,
    roles: ['lead', 'texture'], genres: ['orchestral', 'cinematic'],
    description: 'Concert xylophone: crisp woody mallet articulation',
    sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  chimes: e({
    range: [60, 96], center: 72, gain: 2.8, pan: 0.25, space: 0.36, tail: 5, vocalDip: 0.1,
    roles: ['texture'], genres: ['orchestral', 'cinematic'],
    description: 'Tubular bells / church chimes: solemn resonant toll',
    sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  celesta: e({
    range: [60, 108], center: 79, gain: 5.1, pan: -0.35, space: 0.34, tail: 3, vocalDip: 0.1,
    roles: ['texture', 'harmony', 'lead'], genres: ['orchestral', 'cinematic'],
    description: 'Celesta: magical music-box bell keyboard',
    sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  harp: e({
    range: [36, 96], center: 64, gain: 5.1, pan: -0.5, space: 0.34, tail: 3.5,
    roles: ['harmony', 'texture'], genres: ['orchestral', 'cinematic'],
    description: 'Concert pedal harp: shimmering arpeggios and rolled chords',
    sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.002, articulations: arts('hit') },
  }),
  'grand-piano': e({
    range: [21, 108], center: 60, gain: 2.1, pan: -0.1, space: 0.24, tail: 3,
    roles: ['harmony', 'lead'], genres: ['orchestral', 'cinematic', 'jazz'],
    description: 'Concert grand piano: full-range resonant classical & film piano',
    sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.002, articulations: arts('hit') },
  }),
  choir: e({
    range: [43, 84], center: 62, gain: 3.1, pan: 0, space: 0.4, tail: 1.8, vocalDip: 0.5,
    roles: ['texture', 'harmony'], genres: ['orchestral', 'cinematic'],
    description: 'Mixed SATB choir: epic human vocal pad',
    sampled: { family: 'choir', defaultArticulation: 'sustain', looseness: 0.01, articulations: arts('sustain') },
  }),
};

/** 27 Studio Band, Solo Jazz/Film, Historic Keyboard & World/East-Asian Instruments. */
export const STUDIO_EXTENDED: Record<string, InstrumentInfo> = {
  // Guitars & Plucked/Bowed Folk Strings (6)
  'nylon-guitar': e({
    range: [40, 83], center: 60, gain: 1.8, pan: -0.22, space: 0.24, tail: 2.2, vocalDip: 0.22, lowCut: 65,
    roles: ['harmony', 'lead'], genres: ['folk', 'jazz', 'world', 'lofi', 'cinematic'],
    description: 'Classical / Spanish nylon-string guitar: warm fingerpicking & bossa chords',
    sampled: { family: 'guitars', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  'overdrive-guitar': e({
    range: [40, 88], center: 64, gain: -2.2, pan: 0.24, space: 0.26, tail: 1.2, vocalDip: 0.35, lowCut: 80,
    roles: ['lead', 'harmony'], genres: ['rock', 'pop', 'cyberpunk'],
    description: 'Tube-overdriven electric guitar: singing rock/blues sustain & palm-mute staccato',
    sampled: { family: 'guitars', defaultArticulation: 'sustain', looseness: 0.003, articulations: arts('sustain', 'staccato') },
  }),
  'jazz-guitar': e({
    range: [40, 84], center: 60, gain: 1.4, pan: -0.24, space: 0.25, tail: 1.8, vocalDip: 0.2, lowCut: 70,
    roles: ['harmony', 'lead'], genres: ['jazz', 'lofi', 'pop'],
    description: 'Hollow-body archtop jazz guitar: mellow neck-pickup comping & solo lines',
    sampled: { family: 'guitars', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  'folk-harp': e({
    range: [45, 96], center: 64, gain: 2.4, pan: -0.32, space: 0.34, tail: 2.8, vocalDip: 0.18, lowCut: 55,
    roles: ['harmony', 'texture'], genres: ['folk', 'world', 'cinematic'],
    description: 'Celtic lever harp: intimate bright plucked arpeggios',
    sampled: { family: 'guitars', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  dulcimer: e({
    range: [50, 91], center: 62, gain: 1.6, pan: 0.22, space: 0.26, tail: 2.1, vocalDip: 0.18, lowCut: 75,
    roles: ['harmony', 'texture', 'lead'], genres: ['folk', 'world', 'cinematic'],
    description: 'Appalachian plucked dulcimer / strumstick: rustic ringing strings',
    sampled: { family: 'guitars', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  'bowed-psaltery': e({
    range: [67, 96], center: 76, gain: -2.0, pan: -0.28, space: 0.42, tail: 1.8, vocalDip: 0.22, lowCut: 140,
    roles: ['texture', 'lead'], genres: ['cinematic', 'world', 'folk'],
    description: 'Bowed psaltery: shimmering crystalline fantasy & thriller texture',
    sampled: { family: 'strings', defaultArticulation: 'sustain', looseness: 0.005, articulations: arts('sustain') },
  }),

  // Solo Jazz, Film & Symphonic Winds/Brass/Reeds (10)
  'tenor-sax': e({
    range: [44, 76], center: 58, gain: -1.4, pan: 0.12, space: 0.28, tail: 1.0, vocalDip: 0.34, lowCut: 75,
    roles: ['lead', 'harmony'], genres: ['jazz', 'lofi', 'pop', 'rock'],
    description: 'Solo tenor saxophone: smoky expressive jazz, noir, and city-pop lead',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  'alto-sax': e({
    range: [49, 81], center: 65, gain: -1.8, pan: -0.14, space: 0.28, tail: 0.95, vocalDip: 0.34, lowCut: 90,
    roles: ['lead'], genres: ['jazz', 'pop', 'lofi'],
    description: 'Solo alto saxophone: bright agile lyrical lead',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  'soprano-sax': e({
    range: [56, 88], center: 70, gain: -2.2, pan: 0.1, space: 0.3, tail: 0.95, vocalDip: 0.32, lowCut: 110,
    roles: ['lead'], genres: ['jazz', 'cinematic', 'pop'],
    description: 'Solo soprano sax / saxello: focused singing upper-register reed',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain') },
  }),
  trombone: e({
    range: [34, 67], center: 50, gain: -0.8, pan: 0.24, space: 0.32, tail: 1.1, vocalDip: 0.26, lowCut: 50,
    roles: ['lead', 'harmony', 'bass'], genres: ['jazz', 'orchestral', 'cinematic', 'pop'],
    description: 'Solo tenor trombone: warm brass melody, jazz horn lines, and noble low brass',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  bassoon: e({
    range: [34, 75], center: 52, gain: -1.2, pan: 0.14, space: 0.32, tail: 1.0, vocalDip: 0.24, lowCut: 45,
    roles: ['lead', 'bass', 'harmony'], genres: ['orchestral', 'cinematic'],
    description: 'Solo bassoon: expressive woody baritone melody & agile staccato',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  'english-horn': e({
    range: [52, 81], center: 64, gain: -1.0, pan: 0.1, space: 0.36, tail: 1.1, vocalDip: 0.3, lowCut: 100,
    roles: ['lead'], genres: ['orchestral', 'cinematic'],
    description: 'Solo English horn (cor anglais): nostalgic pastoral & film-score soloist',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain') },
  }),
  'bass-clarinet': e({
    range: [38, 69], center: 50, gain: -1.8, pan: -0.12, space: 0.34, tail: 1.1, vocalDip: 0.22, lowCut: 45,
    roles: ['bass', 'lead', 'texture'], genres: ['orchestral', 'cinematic', 'jazz'],
    description: 'Solo bass clarinet: dark velvet mystery & film-noir low woodwind',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  'muted-trumpet': e({
    range: [52, 84], center: 67, gain: -1.2, pan: -0.08, space: 0.34, tail: 0.95, vocalDip: 0.3, lowCut: 130,
    roles: ['lead'], genres: ['jazz', 'lofi', 'cinematic'],
    description: 'Harmon-muted solo trumpet: classic late-night Miles/noir jazz lead',
    sampled: { family: 'brass', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  harmonica: e({
    range: [48, 96], center: 67, gain: -2.2, pan: 0.08, space: 0.26, tail: 0.9, vocalDip: 0.32, lowCut: 110,
    roles: ['lead'], genres: ['folk', 'pop', 'jazz', 'cinematic'],
    description: 'Blues / folk diatonic harmonica: soulful breathy reed melody',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  accordion: e({
    range: [41, 89], center: 60, gain: -2.8, pan: -0.16, space: 0.28, tail: 0.95, vocalDip: 0.36, lowCut: 75,
    roles: ['harmony', 'lead'], genres: ['folk', 'world', 'cinematic', 'jazz'],
    description: 'Musette accordion / reed harmonium: European cafe, tango & folk warmth',
    sampled: { family: 'keys', defaultArticulation: 'sustain', looseness: 0.005, articulations: arts('sustain', 'staccato') },
  }),

  // Historic & Studio Keyboards (4)
  harpsichord: e({
    range: [29, 89], center: 60, gain: 1.6, pan: -0.15, space: 0.28, tail: 1.9, vocalDip: 0.28, lowCut: 55,
    roles: ['harmony', 'lead'], genres: ['orchestral', 'cinematic', 'pop'],
    description: 'Flemish baroque harpsichord: crisp plucked quills for baroque & dark drama',
    sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.002, articulations: arts('hit') },
  }),
  'pipe-organ': e({
    range: [24, 96], center: 55, gain: -3.2, pan: 0, space: 0.46, tail: 1.9, vocalDip: 0.45, lowCut: 26,
    roles: ['harmony', 'bass', 'texture'], genres: ['orchestral', 'cinematic'],
    description: 'Cathedral pipe organ: towering gothic & sci-fi harmonic grandeur',
    sampled: { family: 'keys', defaultArticulation: 'sustain', looseness: 0.006, articulations: arts('sustain') },
  }),
  'renaissance-organ': e({
    range: [36, 84], center: 60, gain: -2.8, pan: 0.12, space: 0.34, tail: 1.2, vocalDip: 0.32, lowCut: 55,
    roles: ['harmony', 'texture'], genres: ['orchestral', 'folk', 'world', 'cinematic'],
    description: 'Chamber 4-foot flute organ: gentle wooden early-music & pastoral organ',
    sampled: { family: 'keys', defaultArticulation: 'sustain', looseness: 0.005, articulations: arts('sustain') },
  }),
  'upright-piano': e({
    range: [21, 108], center: 60, gain: 1.5, pan: -0.12, space: 0.24, tail: 2.5, vocalDip: 0.28, lowCut: 36,
    roles: ['harmony', 'lead'], genres: ['folk', 'jazz', 'pop', 'lofi', 'cinematic'],
    description: 'Vintage Knight studio upright piano: woody, intimate room character',
    sampled: { family: 'keys', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),

  // East-Asian, World & Cinematic Color Instruments (7)
  guzheng: e({
    range: [47, 91], center: 64, gain: 2.0, pan: -0.2, space: 0.34, tail: 3.0, vocalDip: 0.2, lowCut: 70,
    roles: ['lead', 'harmony', 'texture'], genres: ['world', 'cinematic', 'lofi'],
    description: 'East-Asian plucked zither (guzheng / dan tranh): resonant pentatonic runs & arpeggios',
    sampled: { family: 'world', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  kalimba: e({
    range: [59, 88], center: 72, gain: 2.2, pan: 0.18, space: 0.32, tail: 2.2, vocalDip: 0.14, lowCut: 110,
    roles: ['lead', 'texture', 'harmony'], genres: ['world', 'lofi', 'pop', 'folk'],
    description: 'African thumb piano (kalimba / mbira): warm bell-like plucked tines for vlogs & chill',
    sampled: { family: 'world', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  balafon: e({
    range: [48, 91], center: 64, gain: 2.0, pan: -0.18, space: 0.26, tail: 1.5, vocalDip: 0.16, lowCut: 80,
    roles: ['harmony', 'lead', 'rhythm'], genres: ['world', 'folk', 'cinematic'],
    description: 'West-African gourd-resonated wooden marimba (balafon): earthy organic mallet buzz',
    sampled: { family: 'world', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
  ocarina: e({
    range: [65, 89], center: 76, gain: -2.4, pan: -0.06, space: 0.38, tail: 1.0, vocalDip: 0.24, lowCut: 180,
    roles: ['lead'], genres: ['world', 'cinematic', 'folk'],
    description: 'Ceramic vessel flute (ocarina): pure nostalgic fantasy & game-score melody',
    sampled: { family: 'world', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  recorder: e({
    range: [65, 91], center: 74, gain: -2.2, pan: 0.08, space: 0.32, tail: 0.95, vocalDip: 0.24, lowCut: 170,
    roles: ['lead', 'harmony'], genres: ['folk', 'world', 'orchestral', 'cinematic'],
    description: 'Baroque alto wood recorder: gentle breathy pastoral & early-music flute',
    sampled: { family: 'woodwinds', defaultArticulation: 'sustain', looseness: 0.004, articulations: arts('sustain', 'staccato') },
  }),
  'pan-flute': e({
    range: [60, 96], center: 72, gain: -2.0, pan: -0.1, space: 0.42, tail: 1.2, vocalDip: 0.24, lowCut: 150,
    roles: ['lead', 'texture'], genres: ['world', 'cinematic', 'folk'],
    description: 'Breath-rich bamboo / pan flute: airy meditative & East-Asian / Andean melody',
    sampled: { family: 'world', defaultArticulation: 'sustain', looseness: 0.005, articulations: arts('sustain') },
  }),
  'tubular-glock': e({
    range: [72, 108], center: 84, gain: 2.6, pan: 0.28, space: 0.38, tail: 3.2, vocalDip: 0.1, lowCut: 220,
    roles: ['texture', 'lead'], genres: ['cinematic', 'lofi', 'world', 'pop'],
    description: 'Tubular glockenspiel / music-box chimes: delicate crystalline bell overtones',
    sampled: { family: 'percussion', defaultArticulation: 'hit', looseness: 0.003, articulations: arts('hit') },
  }),
};

export const ORCHESTRA: Record<string, InstrumentInfo> = {
  ...CLASSICAL_ORCHESTRA,
  ...STUDIO_EXTENDED,
};

/** Dynamic marks, as velocity 0..1. */
export const DYNAMICS: Record<string, number> = { ppp: 0.1, pp: 0.2, p: 0.33, mp: 0.48, mf: 0.62, f: 0.76, ff: 0.88, fff: 0.97 };
