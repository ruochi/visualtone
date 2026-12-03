export interface StereoResult {
  left: Float32Array;
  right: Float32Array;
}
export const backend: string;
export const studioLoaded?: boolean;
export function loadStudioPak?(path: string): boolean;
export function hasStudioVoice?(instrument: string): boolean;
export function studioVoiceKind?(instrument: string): string | null;
export function studioTail?(instrument: string, midi: number): number | null;
export function renderOrchestral?(
  instrument: string,
  articulation: string,
  midi: number,
  velocity: number,
  duration: number,
  sampleRate: number,
): StereoResult;
export function renderStruck?(
  instrument: string,
  articulation: string,
  hitName: string,
  midi: number,
  velocity: number,
  duration: number,
  sampleRate: number,
  seedOffset: number,
): StereoResult;
export function electronicTail(voice: string): number | null;
export function renderElectronic(
  voice: string,
  midi: number,
  duration: number,
  velocity: number,
  brightness: number,
  sampleRate: number,
  seed: number,
): StereoResult;
export function renderDrum(
  hit: string,
  velocity: number,
  sampleRate: number,
  seed: number,
  tuneRand: number,
  decRand: number,
  velRand: number,
  chokeAtSec: number,
): StereoResult;
export function runTrackStrip(
  left: Float32Array,
  right: Float32Array,
  isDrums: boolean,
  drive: number,
  comp: number,
  width: number,
  sampleRate: number,
): void;
export function runElectronicMaster(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
): void;
