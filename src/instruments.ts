/**
 * Instrument catalog: 25 built-in Lite instruments (22 electronic/acoustic/keyboard voices +
 * 3 12-piece drum/percussion kits) compiled into `visualtone` via the prebuilt Rust synthesis core,
 * plus 57 Studio acoustic/orchestral/solo/world instruments rendered by `visualtonestudio` (82 total).
 *
 * Every instrument is pre-calibrated with default gain, stage pan, reverb space, low-cut Hz,
 * vocal dip, and center octave so AI scores need zero synthesizer knobs.
 */
import { ORCHESTRA, type OrchestralSpec } from './orchestra.js';
import {
  PROCEDURAL_VOICES,
  _onVoiceRegistered,
  type VoiceFamily,
  type VoicePluginInfo,
} from './voices.js';

export const VOICE_FAMILIES: readonly VoiceFamily[] = [
  'keys', 'strings', 'plucked', 'winds', 'brass', 'mallets', 'drums', 'fx',
] as const;

export type MusicalRole = 'rhythm' | 'bass' | 'harmony' | 'lead' | 'texture';

export const DRUM_NAMES = [
  'kick', 'snare', 'clap', 'rim', 'hat', 'openhat',
  'tom-low', 'tom-mid', 'tom-high', 'crash', 'ride', 'shaker',
] as const;
export type DrumName = (typeof DRUM_NAMES)[number];

export const DRUM_KITS = ['drums', 'acoustic-drums', 'hand-perc'] as const;
export type DrumKitName = (typeof DRUM_KITS)[number];

export const DRUM_MIDI: Record<DrumName, number> = {
  kick: 36, snare: 38, clap: 39, rim: 37, hat: 42, openhat: 46,
  'tom-low': 45, 'tom-mid': 47, 'tom-high': 50, crash: 49, ride: 51, shaker: 70,
};

const MIDI_DRUM: Record<number, DrumName> = {
  35: 'kick', 36: 'kick', 37: 'rim', 38: 'snare', 40: 'snare', 39: 'clap',
  42: 'hat', 44: 'hat', 46: 'openhat', 41: 'tom-low', 43: 'tom-low', 45: 'tom-low',
  47: 'tom-mid', 48: 'tom-high', 50: 'tom-high', 49: 'crash', 57: 'crash',
  51: 'ride', 53: 'ride', 59: 'ride', 69: 'shaker', 70: 'shaker', 82: 'shaker',
};

export function drumFromMidi(midi: number): DrumName {
  if (MIDI_DRUM[midi]) return MIDI_DRUM[midi];
  if (midi <= 37) return 'kick';
  if (midi === 39) return 'clap';
  if (midi <= 40) return 'snare';
  if (midi <= 44) return 'hat';
  if (midi === 46) return 'openhat';
  if (midi <= 48) return 'tom-mid';
  if (midi <= 52) return 'crash';
  return 'ride';
}

export interface InstrumentInfo {
  kind: 'synth' | 'drums' | 'sampled' | 'procedural';
  /** Mutually-exclusive flat voice family (`keys`, `strings`, `plucked`, `winds`, `brass`, `mallets`, `drums`, `fx`). */
  family?: VoiceFamily;
  /** Playable midi range. Notes outside it are reported, not moved. */
  range: [number, number];
  /** Where chord degrees sit when the part doesn't name an octave. */
  center: number;
  /** dB added before the track's own gain. 0 on the track means "use this". */
  gain: number;
  pan: number;
  /** Default reverb send, 0 dry -> 1 wet. */
  space: number;
  /** How hard to scoop the vocal range when a voice track is present. */
  vocalDip: number;
  /** Fixed high-pass, Hz. Keeps mud out without a score field. */
  lowCut?: number;
  tail: number;
  /** Unpitched atmosphere / transition / impact voice: `notes` may omit `pitch` and skip key/range checks. */
  unpitched?: boolean;
  /** Musical arrangement roles for AI palette & catalog filtering. */
  roles?: MusicalRole[];
  /** Genre/mood tags for AI palette & catalog filtering. */
  genres?: string[];
  /** Flat searchable keywords for AI discovery (e.g. `water`, `ringtone`, `ambient`). */
  tags?: string[];
  /** Short acoustic character summary for AI models. */
  description?: string;
  /** Studio metadata (requires `visualtonestudio` to render). */
  sampled?: OrchestralSpec;
}

export const INSTRUMENTS: Record<string, InstrumentInfo> = {
  // 3 Built-In 12-Piece Drum & Percussion Kits (100% shared DRUM_NAMES)
  drums: {
    kind: 'drums', range: [0, 127], center: 36, gain: -3, pan: 0, space: 0.06, vocalDip: 0, lowCut: 28, tail: 1.6,
    roles: ['rhythm'], genres: ['electronic', 'pop', 'cyberpunk', 'lofi'],
    description: 'Punchy electronic / 808 / studio drum machine kit (12 hits)',
  },
  'acoustic-drums': {
    kind: 'drums', range: [0, 127], center: 36, gain: -3.2, pan: 0, space: 0.14, vocalDip: 0, lowCut: 32, tail: 1.8,
    roles: ['rhythm'], genres: ['folk', 'rock', 'jazz', 'pop', 'lofi', 'cinematic'],
    description: 'Natural studio acoustic drum kit with wood snare & real cymbals (12 hits)',
  },
  'hand-perc': {
    kind: 'drums', range: [0, 127], center: 36, gain: -4, pan: 0, space: 0.18, vocalDip: 0, lowCut: 45, tail: 1.4,
    roles: ['rhythm', 'texture'], genres: ['folk', 'world', 'jazz', 'lofi', 'pop'],
    description: 'Unplugged cajon, conga, bongo, shaker & tambourine kit using standard 12 drum names',
  },

  // 6 Built-In Bass Voices
  bass: {
    kind: 'synth', range: [28, 60], center: 36, gain: -2, pan: 0, space: 0.04, vocalDip: 0, lowCut: 32, tail: 0.22,
    roles: ['bass'], genres: ['pop', 'rock', 'jazz', 'lofi', 'electronic'],
    description: 'Warm fingered electric bass guitar',
  },
  sub: {
    kind: 'synth', range: [24, 48], center: 31, gain: -4, pan: 0, space: 0, vocalDip: 0, lowCut: 28, tail: 0.28,
    roles: ['bass'], genres: ['electronic', 'cyberpunk', 'pop', 'lofi'],
    description: 'Clean TR-808 sub bass foundation',
  },
  'synth-bass': {
    kind: 'synth', range: [28, 62], center: 38, gain: -3, pan: 0, space: 0.08, vocalDip: 0, lowCut: 30, tail: 0.22,
    roles: ['bass'], genres: ['electronic', 'pop', 'cyberpunk'],
    description: 'Fat analog Moog bass for synth-pop, funk, and electro',
  },
  'upright-bass': {
    kind: 'synth', range: [28, 67], center: 40, gain: -2.4, pan: 0, space: 0.12, vocalDip: 0, lowCut: 34, tail: 0.38,
    roles: ['bass'], genres: ['jazz', 'folk', 'lofi', 'cinematic', 'world'],
    description: 'Plucked acoustic upright double bass for jazz, folk, and lo-fi',
  },
  'reese-bass': {
    kind: 'synth', range: [24, 60], center: 36, gain: -3.5, pan: 0, space: 0.06, vocalDip: 0, lowCut: 28, tail: 0.32,
    roles: ['bass'], genres: ['cyberpunk', 'electronic', 'cinematic'],
    description: 'Wide detuned dual-saw low-passed Reese bass for cyberpunk, sci-fi & D&B',
  },
  'acid-bass': {
    kind: 'synth', range: [24, 60], center: 36, gain: -3.2, pan: 0.05, space: 0.1, vocalDip: 0.08, lowCut: 32, tail: 0.24,
    roles: ['bass', 'lead'], genres: ['electronic', 'cyberpunk'],
    description: 'Resonant 303-style squelch synth bass for acid, techno, and driving riffs',
  },

  // 6 Built-In Pianos & Keyboards
  piano: {
    kind: 'synth', range: [21, 108], center: 60, gain: -8, pan: -0.12, space: 0.22, vocalDip: 0.28, tail: 0.55,
    roles: ['harmony', 'lead'], genres: ['pop', 'jazz', 'folk', 'electronic'],
    description: 'Bright studio acoustic piano',
  },
  'felt-piano': {
    kind: 'synth', range: [21, 108], center: 60, gain: -7.5, pan: -0.1, space: 0.32, vocalDip: 0.2, lowCut: 42, tail: 0.85,
    roles: ['harmony', 'lead', 'texture'], genres: ['lofi', 'folk', 'cinematic', 'pop'],
    description: 'Soft intimate felt-damped upright piano for lo-fi, indie & emotional beds',
  },
  epiano: {
    kind: 'synth', range: [40, 84], center: 60, gain: -8, pan: -0.18, space: 0.28, vocalDip: 0.32, tail: 0.65,
    roles: ['harmony', 'lead'], genres: ['lofi', 'jazz', 'pop', 'electronic'],
    description: '1977 Fender Rhodes MkI tine electric piano',
  },
  'fm-epiano': {
    kind: 'synth', range: [36, 96], center: 60, gain: -8.5, pan: 0.16, space: 0.3, vocalDip: 0.26, lowCut: 55, tail: 0.75,
    roles: ['harmony', 'lead'], genres: ['pop', 'electronic', 'lofi', 'cyberpunk'],
    description: '1980s crystalline FM electric piano (TX81Z / DX style)',
  },
  clavinet: {
    kind: 'synth', range: [36, 84], center: 55, gain: -7.5, pan: 0.2, space: 0.16, vocalDip: 0.28, lowCut: 65, tail: 0.32,
    roles: ['harmony', 'rhythm', 'lead'], genres: ['pop', 'jazz', 'electronic', 'rock'],
    description: 'Crisp funky electric clavinet for rhythmic stabs & syncopation',
  },
  organ: {
    kind: 'synth', range: [36, 84], center: 60, gain: -11, pan: 0.08, space: 0.34, vocalDip: 0.4, tail: 0.22,
    roles: ['harmony', 'texture'], genres: ['rock', 'jazz', 'pop', 'folk'],
    description: 'Warm rotary tonewheel organ',
  },

  // 4 Built-In Pads & Ensemble Synths
  pad: {
    kind: 'synth', range: [36, 84], center: 55, gain: -13, pan: 0, space: 0.48, vocalDip: 0.5, tail: 1.35,
    roles: ['texture', 'harmony'], genres: ['electronic', 'lofi', 'pop', 'cinematic'],
    description: 'Warm stereo bowed ambient synth pad',
  },
  'sweep-pad': {
    kind: 'synth', range: [36, 84], center: 55, gain: -12.5, pan: 0, space: 0.46, vocalDip: 0.45, lowCut: 55, tail: 1.45,
    roles: ['texture', 'harmony'], genres: ['cyberpunk', 'electronic', 'cinematic', 'pop'],
    description: 'Evolving stereo filter-sweep pad for sci-fi, synthwave & transitions',
  },
  strings: {
    kind: 'synth', range: [36, 86], center: 55, gain: -11, pan: 0.16, space: 0.4, vocalDip: 0.42, tail: 0.95,
    roles: ['harmony', 'texture'], genres: ['pop', 'electronic', 'lofi', 'folk'],
    description: ' lush retro analog string machine',
  },
  supersaw: {
    kind: 'synth', range: [36, 96], center: 60, gain: -10.5, pan: 0, space: 0.36, vocalDip: 0.44, lowCut: 75, tail: 0.55,
    roles: ['harmony', 'lead'], genres: ['electronic', 'cyberpunk', 'pop'],
    description: 'Wide 7-voice detuned stereo supersaw for EDM drops, synthwave & anthems',
  },

  // 6 Built-In Guitars, Plucks, Leads & Mallets
  pluck: {
    kind: 'synth', range: [48, 88], center: 64, gain: -7, pan: 0.26, space: 0.18, vocalDip: 0.16, tail: 0.55,
    roles: ['harmony', 'lead', 'rhythm'], genres: ['pop', 'lofi', 'electronic', 'rock'],
    description: 'Clean electric guitar pluck & funk skank',
  },
  'acoustic-guitar': {
    kind: 'synth', range: [40, 88], center: 60, gain: -6.8, pan: -0.22, space: 0.22, vocalDip: 0.2, lowCut: 65, tail: 0.95,
    roles: ['harmony', 'lead', 'rhythm'], genres: ['folk', 'pop', 'rock', 'lofi', 'cinematic'],
    description: 'Steel-string acoustic guitar for strumming, fingerpicking & folk melodies',
  },
  'arp-pluck': {
    kind: 'synth', range: [48, 96], center: 64, gain: -8, pan: 0.22, space: 0.28, vocalDip: 0.16, lowCut: 85, tail: 0.42,
    roles: ['harmony', 'texture', 'lead'], genres: ['electronic', 'cyberpunk', 'pop'],
    description: 'Crisp short synth pluck designed for fast arpeggios and tech product beds',
  },
  lead: {
    kind: 'synth', range: [48, 88], center: 72, gain: -5, pan: 0.2, space: 0.3, vocalDip: 0.22, tail: 0.32,
    roles: ['lead'], genres: ['electronic', 'pop', 'cyberpunk'],
    description: 'Expressive analog Moog & sweep synth lead',
  },
  bell: {
    kind: 'synth', range: [60, 96], center: 84, gain: -12, pan: -0.32, space: 0.4, vocalDip: 0.12, tail: 1.85,
    roles: ['texture', 'lead'], genres: ['lofi', 'jazz', 'pop', 'electronic', 'cinematic'],
    description: 'Stereo hard-mallet vibraphone & crystalline bell',
  },
  marimba: {
    kind: 'synth', range: [48, 84], center: 60, gain: -7, pan: 0.14, space: 0.22, vocalDip: 0.14, tail: 0.95,
    roles: ['harmony', 'lead', 'rhythm'], genres: ['world', 'pop', 'cinematic', 'lofi'],
    description: 'Warm stereo rosewood marimba',
  },

  ...ORCHESTRA,
  ...PROCEDURAL_VOICES,
};

export const INSTRUMENT_NAMES = Object.keys(INSTRUMENTS);

_onVoiceRegistered((name: string, info: VoicePluginInfo) => {
  INSTRUMENTS[name] = info;
  if (!INSTRUMENT_NAMES.includes(name)) INSTRUMENT_NAMES.push(name);
});

const MALLET_NAMES = new Set([
  'bell', 'marimba', 'glockenspiel', 'xylophone', 'chimes',
  'tubular-glock', 'kalimba', 'balafon', 'water-drop', 'liquid-glass',
]);
const PLUCKED_NAMES = new Set([
  'bass', 'upright-bass', 'pluck', 'acoustic-guitar', 'arp-pluck',
  'nylon-guitar', 'overdrive-guitar', 'jazz-guitar', 'harp', 'folk-harp',
  'dulcimer', 'guzheng',
]);
const WIND_NAMES = new Set(['ocarina', 'pan-flute', 'recorder']);

/** Resolve the single mutually-exclusive flat voice family for any instrument. */
export function voiceFamilyOf(name: string, info: InstrumentInfo): VoiceFamily {
  if (info.family) return info.family;
  if (info.kind === 'drums' || name === 'percussion' || name === 'timpani') return 'drums';
  if (MALLET_NAMES.has(name)) return 'mallets';
  if (PLUCKED_NAMES.has(name)) return 'plucked';
  if (WIND_NAMES.has(name)) return 'winds';
  if (info.sampled) {
    switch (info.sampled.family) {
      case 'strings':
      case 'choir':
        return 'strings';
      case 'woodwinds':
        return 'winds';
      case 'brass':
        return 'brass';
      case 'guitars':
        return 'plucked';
      case 'keys':
        return 'keys';
      case 'percussion':
        return 'mallets';
      case 'world':
        return 'plucked';
    }
  }
  if (name === 'strings') return 'strings';
  return 'keys';
}

/** Common aliases an AI model may write, mapped to canonical catalog names. */
export const INSTRUMENT_ALIASES: Record<string, string> = {
  keys: 'epiano',
  rhodes: 'epiano',
  'e-piano': 'epiano',
  wurlitzer: 'epiano',
  dx7: 'fm-epiano',
  'fm-piano': 'fm-epiano',
  'lofi-piano': 'felt-piano',
  'soft-piano': 'felt-piano',
  clav: 'clavinet',
  synthbass: 'synth-bass',
  'synth bass': 'synth-bass',
  reese: 'reese-bass',
  tb303: 'acid-bass',
  '303': 'acid-bass',
  'acoustic-bass': 'upright-bass',
  'double-bass': 'basses',
  contrabass: 'basses',
  drum: 'drums',
  kit: 'drums',
  'drum-kit': 'acoustic-drums',
  'live-drums': 'acoustic-drums',
  'real-drums': 'acoustic-drums',
  cajon: 'hand-perc',
  'latin-perc': 'hand-perc',
  guitar: 'acoustic-guitar',
  'electric-guitar': 'pluck',
  'clean-guitar': 'pluck',
  'distorted-guitar': 'overdrive-guitar',
  'rock-guitar': 'overdrive-guitar',
  'classical-guitar': 'nylon-guitar',
  'spanish-guitar': 'nylon-guitar',
  sax: 'tenor-sax',
  saxophone: 'tenor-sax',
  'solo-trombone': 'trombone',
  'solo-bassoon': 'bassoon',
  'cor-anglais': 'english-horn',
  violins1: 'violins',
  violin1: 'violins',
  violin2: 'violins2',
  'first-violins': 'violins',
  'second-violins': 'violins2',
  viola: 'violas',
  celli: 'cellos',
  'french-horn': 'horns',
  'french-horns': 'horns',
  'concert-harp': 'harp',
  celeste: 'celesta',
  glock: 'glockenspiel',
  'music-box': 'tubular-glock',
  chorus: 'choir',
  timpanis: 'timpani',
  timp: 'timpani',
  zither: 'guzheng',
  'dan-tranh': 'guzheng',
  koto: 'guzheng',
  mbira: 'kalimba',
  'thumb-piano': 'kalimba',
  harmonium: 'accordion',
  'bamboo-flute': 'pan-flute',
  shakuhachi: 'pan-flute',
  dizi: 'pan-flute',
  water: 'water-drop',
  aqua: 'water-drop',
  'water-drops': 'water-drop',
  'water-droplet': 'droplet',
  'glass-bell': 'liquid-glass',
  ripples: 'ripple',
  pond: 'ripple',
  brook: 'stream',
  river: 'stream',
  breeze: 'wind',
  swoosh: 'whoosh',
  woosh: 'whoosh',
  swish: 'whoosh',
  ding: 'chime',
};
