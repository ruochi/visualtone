/**
 * Orchestral tracks through the sample library. `prepareSamples` downloads
 * what a score plays; `sampledInstrument` renders it.
 */
import { compile, type CompiledNote, type CompiledScore, levelAt } from './compile.js';
import { INSTRUMENTS } from './instruments.js';
import type { SampleLibrary } from './library.js';
import type { Instrument } from './render.js';
import type { Score, Track } from './schema.js';

/** dB of gain ride per unit of dynamics level (pp 0.2 → ff 0.88 is about 20 dB). */
const DB_PER_LEVEL = 30;

/** Stereo width kept from each recording, 0 mono to 1 as recorded. */
const STAGE_WIDTH = 0.75;

/** Score velocity 0..1 → SFZ velocity 1..127. */
export function sfzVelocity(v: number): number {
  return Math.max(1, Math.min(127, Math.round(1 + v * 126)));
}

function sfzFor(track: Track, note: CompiledNote): { sfz: string; key: number } | undefined {
  const spec = track.instrument ? INSTRUMENTS[track.instrument]?.sampled : undefined;
  if (!spec) return undefined;
  const art = spec.articulations[note.articulation ?? spec.defaultArticulation] ?? spec.articulations[spec.defaultArticulation];
  return { sfz: art.sfz, key: note.midi + (art.keyOffset ?? 0) };
}

/** Whether any track in the score is a sampled instrument. */
export function usesSamples(score: Score): boolean {
  return score.tracks.some((t) => t.instrument && INSTRUMENTS[t.instrument]?.kind === 'sampled');
}

/**
 * Download every sample the score needs (all round robins and release
 * samples of each played key and velocity). Returns bytes downloaded.
 */
export async function prepareSamples(score: Score, library: SampleLibrary, compiled: CompiledScore = compile(score)): Promise<{ files: number; bytes: number }> {
  if (!usesSamples(score)) return { files: 0, bytes: 0 };
  await library.fetchIndex();
  const wanted = new Map<string, Set<string>>();
  for (const track of compiled.tracks) {
    for (const note of track.notes) {
      const where = sfzFor(track.source, note);
      if (!where) continue;
      let keys = wanted.get(where.sfz);
      if (!keys) wanted.set(where.sfz, (keys = new Set()));
      keys.add(`${where.key}:${sfzVelocity(note.velocity)}`);
    }
  }
  await Promise.all([...wanted.keys()].map((sfz) => library.ensureSfz(sfz)));
  const files = new Set<string>();
  for (const [sfz, keys] of wanted) {
    const player = library.player(sfz);
    for (const k of keys) {
      const [key, vel] = k.split(':').map(Number);
      for (const s of player.samplesFor(key, vel)) files.add(s);
    }
  }
  const bytes = await library.download(files);
  return { files: files.size, bytes };
}

export function sampledInstrument(track: Track, library: SampleLibrary): Instrument | undefined {
  const info = track.instrument ? INSTRUMENTS[track.instrument] : undefined;
  if (!info?.sampled) return undefined;
  const spec = info.sampled;
  return {
    tail: info.tail,
    renderNote: (note, _midi, ctx) => {
      const where = sfzFor(track, note)!;
      const player = library.player(where.sfz);
      // A section never starts exactly together: a few ms of random onset.
      const lag = Math.round(ctx.rand() * spec.looseness * ctx.sampleRate);
      const [l, r] = player.render({
        midi: where.key,
        velocity: sfzVelocity(note.velocity),
        duration: note.duration,
        sampleRate: ctx.sampleRate,
        rand: ctx.rand,
      });
      // Velocity picks the sample layer at the onset. A crescendo or diminuendo
      // under a held note is a gain ride on top, relative to the onset level.
      if (ctx.dynamics.length > 1 && note.duration > 0.25) {
        const start = levelAt(ctx.dynamics, note.at);
        const step = Math.round(0.005 * ctx.sampleRate);
        for (let i = 0; i < l.length; i += step) {
          const t = note.at + i / ctx.sampleRate;
          const db = Math.max(-30, Math.min(18, DB_PER_LEVEL * (levelAt(ctx.dynamics, t) - start)));
          const g0 = 10 ** (db / 20);
          const end = Math.min(l.length, i + step);
          for (let j = i; j < end; j++) {
            l[j] *= g0;
            r[j] *= g0;
          }
        }
      }
      // The recordings are wide room takes. Narrow each one a little so its pan
      // reads as a seat on the stage instead of a wash across both speakers.
      for (let i = 0; i < l.length; i++) {
 const mid = (l[i] + r[i]) * 0.5;
 const side = (l[i] - r[i]) * 0.5 * STAGE_WIDTH;
 l[i] = mid + side;
 r[i] = mid - side;
      }
      if (!lag) return [l, r];
      const L = new Float32Array(l.length + lag);
      const R = new Float32Array(r.length + lag);
      L.set(l, lag);
      R.set(r, lag);
      return [L, R];
    },
  };
}
