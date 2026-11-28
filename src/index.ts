export * from './schema.js';
export * from './dsp.js';
export { compile, levelAt, type CompiledNote, type CompiledScore, type CompiledSfx, type CompiledTrack, type Issue, type IssueCode, type LevelPoint } from './compile.js';
export { ORCHESTRA, DYNAMICS, PERCUSSION_HITS, SONATINA, type SampledSpec } from './orchestra.js';
export { SampleLibrary, MissingSample, defaultLibraryDir, type LibraryOptions } from './library.js';
export { prepareSamples, sampledInstrument, usesSamples } from './sampled.js';
export { SfzPlayer, type LoadedSample, type SampleLoader } from './sampler.js';
export { parseSfz, preprocess, type SfzInstrument, type SfzRegion } from './sfz.js';
export { decodeFlac } from './flac.js';
export { analyze, formatAnalysis, type Analysis, type TrackAnalysis } from './analyze.js';
export { catalog, type CatalogEntry } from './catalog.js';
export { hall } from './effects.js';
export {
  DRUM_NAMES,
  INSTRUMENT_NAMES,
  INSTRUMENTS,
  type DrumName,
  type InstrumentInfo,
  type SynthPreset,
} from './instruments.js';
export { SFX_ANCHOR, SFX_DURATION, SFX_NAMES, type SfxName } from './sfx.js';
export { delay, limit, reverb } from './effects.js';
export { encodeWav, decodeWav, type DecodedWav } from './wav.js';
export { toMidi, midiToName, parseKey, parseChord, voiceChord } from './theory.js';
export {
  render,
  liteInstrument,
  baseDirOf,
  type Instrument,
  type InstrumentResolver,
  type NoteContext,
  type RenderOptions,
  type RenderResult,
  type TrackEnvelope,
  type ClipBuffer,
  type Stereo,
} from './render.js';

import { render, type RenderOptions } from './render.js';
import { parseScore } from './schema.js';
import { encodeWav } from './wav.js';

/** Validate a score object and render it to a WAV buffer. */
export function renderToWav(input: unknown, opts?: RenderOptions): Buffer {
  const { left, right, sampleRate } = render(parseScore(input), opts);
  return encodeWav(left, right, sampleRate);
}
