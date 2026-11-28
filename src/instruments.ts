/**
 * Instrument catalog: 12 electronic/keyboard synths + 12-piece drum kit built into `visualtone` (Lite)
 * via the prebuilt Rust synthesis core, plus 30 orchestral instrument definitions rendered by `visualtonestudio`.
 */
import { ORCHESTRA, type OrchestralSpec } from './orchestra.js';

export const DRUM_NAMES = [
  'kick', 'snare', 'clap', 'rim', 'hat', 'openhat',
  'tom-low', 'tom-mid', 'tom-high', 'crash', 'ride', 'shaker',
] as const;
export type DrumName = (typeof DRUM_NAMES)[number];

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
  kind: 'synth' | 'drums' | 'sampled';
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
  /** Orchestral metadata (requires `visualtonestudio` to render). */
  sampled?: OrchestralSpec;
}

export const INSTRUMENTS: Record<string, InstrumentInfo> = {
  drums: { kind: 'drums', range: [0, 127], center: 36, gain: -3, pan: 0, space: 0.06, vocalDip: 0, lowCut: 28, tail: 1.6 },
  bass: { kind: 'synth', range: [28, 60], center: 36, gain: -2, pan: 0, space: 0.04, vocalDip: 0, lowCut: 32, tail: 0.22 },
  sub: { kind: 'synth', range: [24, 48], center: 31, gain: -4, pan: 0, space: 0, vocalDip: 0, lowCut: 28, tail: 0.28 },
  'synth-bass': { kind: 'synth', range: [28, 62], center: 38, gain: -3, pan: 0, space: 0.08, vocalDip: 0, lowCut: 30, tail: 0.22 },
  piano: { kind: 'synth', range: [21, 108], center: 60, gain: -8, pan: -0.12, space: 0.22, vocalDip: 0.28, tail: 0.55 },
  epiano: { kind: 'synth', range: [40, 84], center: 60, gain: -8, pan: -0.18, space: 0.28, vocalDip: 0.32, tail: 0.65 },
  organ: { kind: 'synth', range: [36, 84], center: 60, gain: -11, pan: 0.08, space: 0.34, vocalDip: 0.4, tail: 0.22 },
  pad: { kind: 'synth', range: [36, 84], center: 55, gain: -13, pan: 0, space: 0.48, vocalDip: 0.5, tail: 1.35 },
  strings: { kind: 'synth', range: [36, 86], center: 55, gain: -11, pan: 0.16, space: 0.4, vocalDip: 0.42, tail: 0.95 },
  pluck: { kind: 'synth', range: [48, 88], center: 64, gain: -7, pan: 0.26, space: 0.18, vocalDip: 0.16, tail: 0.55 },
  lead: { kind: 'synth', range: [48, 88], center: 72, gain: -5, pan: 0.2, space: 0.3, vocalDip: 0.22, tail: 0.32 },
  bell: { kind: 'synth', range: [60, 96], center: 84, gain: -12, pan: -0.32, space: 0.4, vocalDip: 0.12, tail: 1.85 },
  marimba: { kind: 'synth', range: [48, 84], center: 60, gain: -7, pan: 0.14, space: 0.22, vocalDip: 0.14, tail: 0.95 },
  ...ORCHESTRA,
};

export const INSTRUMENT_NAMES = Object.keys(INSTRUMENTS);

/** Old names a model still writes, and the current catalog name. */
export const INSTRUMENT_ALIASES: Record<string, string> = {
  keys: 'epiano',
  rhodes: 'epiano',
  'e-piano': 'epiano',
  synthbass: 'synth-bass',
  'synth bass': 'synth-bass',
  drum: 'drums',
  kit: 'drums',
  guitar: 'pluck',
  violins1: 'violins',
  violin1: 'violins',
  violin2: 'violins2',
  'first-violins': 'violins',
  'second-violins': 'violins2',
  viola: 'violas',
  celli: 'cellos',
  'double-bass': 'basses',
  contrabass: 'basses',
  'french-horn': 'horns',
  'french-horns': 'horns',
  trombone: 'trombones',
  bassoon: 'bassoons',
  'concert-harp': 'harp',
  celeste: 'celesta',
  glock: 'glockenspiel',
  chorus: 'choir',
  timpanis: 'timpani',
  timp: 'timpani',
};
