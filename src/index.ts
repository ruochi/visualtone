export * from './schema.js';
export * from './dsp.js';
export { parseAbc, type AbcChord, type AbcNote, type ParsedAbc } from './abc.js';
export { ARRANGE_STYLES, humanizeNotes, type ArrangeStyle, type HumanizeOptions } from './arrange.js';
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
export {
  CLASSICAL_ORCHESTRA,
  DYNAMICS,
  ORCHESTRA,
  PERCUSSION_HITS,
  STUDIO_EXTENDED,
  type OrchestralSpec,
  type StudioFamily,
} from './orchestra.js';
export { analyze, formatAnalysis, type Analysis, type TrackAnalysis } from './analyze.js';
export { catalog, type CatalogEntry, type CatalogFilter } from './catalog.js';
export { GROOVES, GROOVE_NAMES, type GrooveDef, type GrooveName } from './grooves.js';
export {
  PALETTES,
  findPalettes,
  formatPaletteResult,
  type PaletteQuery,
  type PaletteSlot,
  type PaletteSpec,
} from './palettes.js';
export { serveMcp, type McpServerOptions } from './mcp.js';
export { applyElectronic3DStage, applyTransauralConcertStage, delay, hall, limit, placeOnSpacedAbStage, reverb } from './effects.js';
export {
  DRUM_KITS,
  DRUM_NAMES,
  INSTRUMENT_ALIASES,
  INSTRUMENT_NAMES,
  INSTRUMENTS,
  VOICE_FAMILIES,
  voiceFamilyOf,
  type DrumKitName,
  type DrumName,
  type InstrumentInfo,
  type MusicalRole,
} from './instruments.js';
export {
  PROCEDURAL_VOICES,
  getVoiceEngine,
  registerVoice,
  type RegisteredVoice,
  type VoiceFactory,
  type VoiceFamily,
  type VoicePluginInfo,
} from './voices.js';
export {
  ELECTRONIC_VOICES,
  LITE_STRIP_DEFAULTS,
  chokeAfter,
  drumHitKey,
  isDrumKitVoice,
  isElectronicVoice,
  renderRustDrumNote,
  renderRustElectronicNote,
  rustCore,
  rustLiteInstrument,
  rustStudioInstrument,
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
