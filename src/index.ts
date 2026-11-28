export * from './schema.js';
export * from './dsp.js';
export {
  compile,
  levelAt,
  type CompiledNote,
  type CompiledScore,
  type CompiledSfx,
  type CompiledTrack,
  type Issue,
  type IssueCode,
  type LevelPoint,
} from './compile.js';
export { ORCHESTRA, DYNAMICS, PERCUSSION_HITS, type OrchestralSpec } from './orchestra.js';
export { analyze, formatAnalysis, type Analysis, type TrackAnalysis } from './analyze.js';
export { catalog, type CatalogEntry } from './catalog.js';
export { delay, hall, limit, reverb } from './effects.js';
export {
  DRUM_NAMES,
  INSTRUMENT_NAMES,
  INSTRUMENTS,
  type DrumName,
  type InstrumentInfo,
} from './instruments.js';
export {
  ELECTRONIC_VOICES,
  LITE_STRIP_DEFAULTS,
  chokeAfter,
  isElectronicVoice,
  renderRustDrumNote,
  renderRustElectronicNote,
  rustCore,
  rustLiteInstrument,
  type ElectronicVoice,
  type NativeCore,
  type TrackStripParams,
} from './rust-core.js';
export { SFX_ANCHOR, SFX_DURATION, SFX_NAMES, type SfxName } from './sfx.js';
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
