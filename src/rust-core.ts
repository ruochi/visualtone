/**
 * Thin MIT bridge over the prebuilt Rust electronic & drum synthesis binary (`../native/index.cjs`).
 * All synthesis algorithms and fitted acoustic tables reside inside the compiled Rust binary.
 */
import { createRequire } from 'node:module';
import type { CompiledNote } from './compile.js';
import type { DrumName } from './instruments.js';
import type { Instrument, NoteContext, Stereo } from './render.js';
import type { Track } from './schema.js';

interface NativeStereo {
  left: Float32Array;
  right: Float32Array;
}

export interface NativeCore {
  electronicTail(voice: string): number | null;
  renderElectronic(
    voice: string,
    midi: number,
    duration: number,
    velocity: number,
    brightness: number,
    sampleRate: number,
    seed: number,
  ): NativeStereo;
  renderDrum(
    hit: string,
    velocity: number,
    sampleRate: number,
    seed: number,
    tuneRand: number,
    decRand: number,
    velRand: number,
    chokeAtSec: number,
  ): NativeStereo;
  runTrackStrip(
    left: Float32Array,
    right: Float32Array,
    isDrums: boolean,
    drive: number,
    comp: number,
    width: number,
    sampleRate: number,
  ): void;
  runElectronicMaster(left: Float32Array, right: Float32Array, sampleRate: number): void;
}

const require = createRequire(import.meta.url);
export const rustCore: NativeCore = require('../native/index.cjs') as NativeCore;

export const ELECTRONIC_VOICES = [
  'epiano',
  'piano',
  'organ',
  'bass',
  'synth-bass',
  'sub',
  'pluck',
  'pad',
  'strings',
  'lead',
  'bell',
  'marimba',
] as const;
export type ElectronicVoice = (typeof ELECTRONIC_VOICES)[number];

const ELECTRONIC_SET: ReadonlySet<string> = new Set<string>(ELECTRONIC_VOICES);

export function isElectronicVoice(name: string | undefined): name is ElectronicVoice {
  return name !== undefined && ELECTRONIC_SET.has(name);
}

export interface TrackStripParams {
  drive?: number;
  comp?: number;
  width?: number;
}

export const LITE_STRIP_DEFAULTS: Readonly<Record<string, TrackStripParams>> = {
  drums: { drive: 0.14, comp: 0.2, width: 1.1 },
  bass: { drive: 0.22, comp: 0.32, width: 0 },
  'synth-bass': { drive: 0.28, comp: 0.35, width: 0 },
  sub: { drive: 0.08, comp: 0.38, width: 0 },
  piano: { drive: 0.06, comp: 0.18, width: 1.15 },
  epiano: { drive: 0.12, comp: 0.22, width: 1.22 },
  organ: { drive: 0.14, comp: 0.18, width: 1.2 },
  pad: { drive: 0.05, comp: 0.1, width: 1.4 },
  strings: { drive: 0.06, comp: 0.12, width: 1.32 },
  pluck: { drive: 0.08, comp: 0.18, width: 1.25 },
  lead: { drive: 0.15, comp: 0.28, width: 1.2 },
  bell: { drive: 0.03, comp: 0.1, width: 1.28 },
  marimba: { drive: 0.04, comp: 0.14, width: 1.15 },
};

/** Seconds after an open hat's start when the next closed hat on the same track chokes it. */
export function chokeAfter(note: CompiledNote, notes: readonly CompiledNote[]): number | undefined {
  let best: number | undefined;
  for (const n of notes) {
    if (n.drum === 'hat' && n.at > note.at + 1e-4 && (best === undefined || n.at < best)) best = n.at;
  }
  return best === undefined ? undefined : best - note.at;
}

export function renderRustElectronicNote(
  voice: ElectronicVoice,
  note: CompiledNote,
  midi: number,
  ctx: Pick<NoteContext, 'sampleRate' | 'rand' | 'brightness'>,
): Stereo {
  const seed = (Math.floor(ctx.rand() * 4294967296) >>> 0) || 1;
  const { left, right } = rustCore.renderElectronic(
    voice,
    midi,
    Math.max(0.04, note.duration),
    Math.max(0.02, Math.min(1, note.velocity)),
    ctx.brightness,
    ctx.sampleRate,
    seed,
  );
  return [left, right];
}

export function renderRustDrumNote(
  hit: DrumName,
  note: CompiledNote,
  ctx: Pick<NoteContext, 'sampleRate' | 'rand'>,
  chokeSec?: number,
): Stereo {
  const seed = (Math.floor(ctx.rand() * 4294967296) >>> 0) || 1;
  const tr = ctx.rand();
  const dr = ctx.rand();
  const vr = ctx.rand();
  const { left, right } = rustCore.renderDrum(
    hit,
    Math.max(0.02, Math.min(1, note.velocity)),
    ctx.sampleRate,
    seed,
    tr,
    dr,
    vr,
    chokeSec ?? -1,
  );
  return [left, right];
}

export function rustLiteInstrument(track: Track, notes: readonly CompiledNote[] = []): Instrument | undefined {
  const name = track.instrument;
  if (name === 'drums') {
    return {
      tail: 1.6,
      renderNote: (note, _midi, ctx) => {
        const hit = (note.drum ?? 'snare') as DrumName;
        const at = hit === 'openhat' ? chokeAfter(note, notes) : undefined;
        return renderRustDrumNote(hit, note, ctx, at);
      },
    };
  }
  if (isElectronicVoice(name)) {
    return {
      tail: rustCore.electronicTail(name) ?? 0.6,
      renderNote: (note, midi, ctx) => renderRustElectronicNote(name, note, midi, ctx),
    };
  }
  return undefined;
}
