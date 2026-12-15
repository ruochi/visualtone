/**
 * VisualTone score format v2.
 *
 * A score is tempo, key, sections and tracks. Tracks hold notes, looping
 * patterns, chord progressions, sound effects and audio clips. Unknown fields
 * are errors: a model that writes `t` or `velocity` in the wrong place is told
 * what to write instead.
 */
import { z, type ZodError } from 'zod';
import { ARRANGE_STYLES } from './arrange.js';
import { GROOVE_NAMES } from './grooves.js';
import { DRUM_NAMES, INSTRUMENT_ALIASES, INSTRUMENT_NAMES, INSTRUMENTS } from './instruments.js';
import { DYNAMICS } from './orchestra.js';
import { SFX_NAMES } from './sfx.js';
import { suggest } from './suggest.js';
import { barBeatSeconds, makeTempo } from './theory.js';

const TimeSchema = z.union([z.number().min(0), z.string().min(1)]);
const LengthSchema = z.union([z.number().positive(), z.string().min(1)]);

const DYNAMIC_NAMES = Object.keys(DYNAMICS) as [string, ...string[]];
/** 0..1, or a dynamic mark (pp … ff). Marks become numbers here. */
const LevelSchema = z.union([z.number().min(0).max(1), z.enum(DYNAMIC_NAMES)]).transform((v) => (typeof v === 'string' ? DYNAMICS[v] : v));
const ArticulationSchema = z.string().min(1);

export const DynamicPointSchema = z
  .object({ at: TimeSchema, level: LevelSchema })
  .strict();

export const NoteSchema = z
  .object({
    at: TimeSchema,
    pitch: z.union([z.number().int().min(0).max(127), z.string().min(1)]).optional(),
    duration: LengthSchema.optional(),
    velocity: LevelSchema.default(0.8),
    articulation: ArticulationSchema.optional(),
  })
  .strict();

const DIRECTIONAL_SFX: ReadonlySet<string> = new Set([
  'whoosh', 'whoosh-air', 'whoosh-fast', 'swipe', 'swoosh',
  'gliss-guzheng', 'bell-tree', 'shimmer', 'data-reveal',
]);

export const SfxSchema = z
  .object({
    type: z.enum(SFX_NAMES),
    at: z.union([TimeSchema, z.array(TimeSchema).min(1)]),
    duration: LengthSchema.optional(),
    size: z.number().min(0).max(1).default(0.6),
    pan: z.number().min(-1).max(1).default(0),
    brightness: z.number().min(0).max(1).default(0.5),
    pitch: z.number().min(-24).max(24).default(0),
    direction: z.enum(['in', 'out']).optional(),
  })
  .strict()
  .refine((e) => e.direction === undefined || DIRECTIONAL_SFX.has(e.type), {
    message: 'direction is only for fly-by / cascade sfx such as whoosh, swipe, swoosh, or gliss-guzheng (in or out)',
  });

export const ClipSchema = z
  .object({
    src: z.string().min(1),
    at: TimeSchema.default(0),
    offset: z.number().min(0).default(0),
    duration: LengthSchema.optional(),
    loop: z.boolean().default(false),
    gain: z.number().default(0),
    fadeIn: z.number().min(0).default(0),
    fadeOut: z.number().min(0).default(0),
  })
  .strict();

const DuckObject = z
  .object({
    by: z.string().min(1),
    amount: z.number().min(0).max(1).default(0.5),
    release: z.number().positive().default(0.25),
  })
  .strict();

export const DuckSchema = z.union([z.enum(['auto', 'off']), DuckObject, z.boolean()]).transform((value, ctx) => {
  if (value === false) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'false is not a value; did you mean "off"?' });
    return z.NEVER;
  }
  if (value === true) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'true is not a value; did you mean "auto"?' });
    return z.NEVER;
  }
  return value;
});

const InSchema = z.union([
  z.array(z.string().min(1)).min(1),
  z.object({ from: z.string().min(1), to: z.string().min(1) }).strict(),
]);

export const CHORD_STYLES = [
  'pad',
  'block',
  'stab',
  'strum',
  'fingerpick',
  'offbeat',
  'arp-up',
  'arp-down',
  'arp-updown',
] as const;
export type ChordStyle = (typeof CHORD_STYLES)[number];

export const PatternSchema = z
  .object({
    in: InSchema.optional(),
    grid: z.union([z.string().min(1), z.number().positive()]).optional(),
    groove: z.enum(GROOVE_NAMES).optional(),
    steps: z.record(z.string(), z.string()).optional(),
    notes: z.string().optional(),
    articulation: ArticulationSchema.optional(),
  })
  .strict()
  .refine(
    (p) => {
      const hasDrum = p.steps !== undefined || p.groove !== undefined;
      const hasNotes = p.notes !== undefined;
      return Number(hasDrum) + Number(hasNotes) === 1;
    },
    {
      message: 'a pattern needs groove/steps (drums) or notes (a pitched line), and not both',
    },
  );

export const ChordSchema = z
  .object({
    in: InSchema.optional(),
    progression: z.string().min(1),
    per: z.union([z.string().min(1), z.number().positive()]).optional(),
    style: z.enum(CHORD_STYLES).default('block'),
    rhythm: z.string().optional(),
    register: z.string().optional(),
    voicing: z.enum(['close', 'open', 'spread']).default('close'),
    articulation: ArticulationSchema.optional(),
  })
  .strict();

export const TrackSchema = z
  .object({
    id: z.string().min(1),
    role: z.enum(['music', 'sfx', 'voice']).default('music'),
    instrument: z.string().optional(),
    gain: z.number().default(0),
    pan: z.number().min(-1).max(1).optional(),
    brightness: z.number().min(0).max(1).default(0.5),
    space: z.number().min(0).max(1).optional(),
    duck: DuckSchema.optional(),
    follow: z.string().min(1).optional(),
    articulation: ArticulationSchema.optional(),
    dynamics: z.union([LevelSchema, z.array(DynamicPointSchema).min(1)]).optional(),
    at: TimeSchema.optional(),
    to: TimeSchema.optional(),
    abc: z.string().min(1).optional(),
    arrange: z.enum(ARRANGE_STYLES).optional(),
    humanize: z.union([z.boolean(), z.number().min(0).max(1)]).optional(),
    notes: z.array(NoteSchema).default([]),
    patterns: z.array(PatternSchema).default([]),
    chords: z.array(ChordSchema).default([]),
    sfx: z.array(SfxSchema).default([]),
    clips: z.array(ClipSchema).default([]),
  })
  .strict();

export const ScoreSchema = z
  .object({
    version: z.literal(2).default(2),
    seed: z.number().int().default(1),
    sampleRate: z.number().int().positive().default(48000),
    duration: z.number().positive().optional(),
    tempo: z
      .object({
        bpm: z.number().positive().max(400),
        meter: z.enum(['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '12/8']).default('4/4'),
        swing: z.number().min(0).max(0.5).default(0),
      })
      .strict()
      .optional(),
    key: z.string().optional(),
    sections: z
      .array(
        z
          .object({
            id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/, 'section id must start with a letter (no ":" or "@")'),
            at: z.union([z.number().min(0), z.string().regex(/^\d+:\d+(\.\d+)?$/, 'section at is seconds or "bar:beat" like "5:1"')]),
          })
          .strict(),
      )
      .default([]),
    dynamics: z.union([LevelSchema, z.array(DynamicPointSchema).min(1)]).optional(),
    tracks: z.array(TrackSchema),
    mix: z
      .object({
        loudness: z.number().default(-16),
        ceiling: z.number().max(0).default(-1),
      })
      .strict()
      .default({}),
  })
  .strict();

type ParsedScore = z.infer<typeof ScoreSchema>;
/** A parsed score. Section starts are always seconds here. */
export type Score = Omit<ParsedScore, 'sections'> & { sections: { id: string; at: number }[] };
export type ScoreInput = z.input<typeof ScoreSchema>;
export type Track = z.infer<typeof TrackSchema>;
export type Note = z.infer<typeof NoteSchema>;
export type SfxEvent = z.infer<typeof SfxSchema>;
export type Clip = z.infer<typeof ClipSchema>;
export type Pattern = z.infer<typeof PatternSchema>;
export type ChordTrack = z.infer<typeof ChordSchema>;
export type DynamicPoint = z.infer<typeof DynamicPointSchema>;

const FIELD_ALIASES: Record<string, Record<string, string>> = {
  score: { master: 'mix', bpm: 'tempo', keySignature: 'key' },
  tempo: { rate: 'bpm', time: 'meter', signature: 'meter' },
  sections: { name: 'id', t: 'at', time: 'at', start: 'at' },
  tracks: {
    name: 'id', t: 'at', start: 'at', from: 'at', end: 'to', melody: 'abc', score: 'abc', mood: 'arrange',
    hue: 'brightness', lightness: 'brightness', reverb: 'space', delay: 'space',
    volume: 'gain', level: 'gain', track: 'id', dynamic: 'dynamics', expression: 'dynamics', technique: 'articulation', style: 'arrange',
  },
  notes: {
    t: 'at', time: 'at', start: 'at', len: 'duration', length: 'duration', size: 'velocity', vel: 'velocity', note: 'pitch',
    dynamic: 'velocity', dynamics: 'velocity', technique: 'articulation', style: 'articulation',
  },
  patterns: { pattern: 'notes', sequence: 'steps', beat: 'groove', preset: 'groove', section: 'in', technique: 'articulation' },
  chords: { chords: 'progression', chord: 'progression', section: 'in', length: 'per', technique: 'articulation' },
  dynamics: { t: 'at', time: 'at', value: 'level', dynamic: 'level', velocity: 'level' },
  sfx: { sfx: 'type', name: 'type', t: 'at', time: 'at', start: 'at', velocity: 'size', len: 'duration', length: 'duration' },
  clips: { file: 'src', path: 'src', t: 'at', time: 'at', start: 'at', len: 'duration', length: 'duration', volume: 'gain' },
  mix: { master: 'loudness', gain: 'loudness', limit: 'ceiling' },
  duck: { track: 'by', source: 'by', from: 'by' },
  in: { start: 'from', end: 'to' },
};

const FIELDS: Record<string, readonly string[]> = {
  score: ['version', 'seed', 'sampleRate', 'duration', 'tempo', 'key', 'sections', 'dynamics', 'tracks', 'mix'],
  tempo: ['bpm', 'meter', 'swing'],
  sections: ['id', 'at'],
  tracks: ['id', 'role', 'instrument', 'gain', 'pan', 'brightness', 'space', 'duck', 'follow', 'articulation', 'dynamics', 'at', 'to', 'abc', 'arrange', 'humanize', 'notes', 'patterns', 'chords', 'sfx', 'clips'],
  notes: ['at', 'pitch', 'duration', 'velocity', 'articulation'],
  patterns: ['in', 'grid', 'groove', 'steps', 'notes', 'articulation'],
  chords: ['in', 'progression', 'per', 'style', 'rhythm', 'register', 'voicing', 'articulation'],
  dynamics: ['at', 'level'],
  sfx: ['type', 'at', 'duration', 'size', 'pan', 'brightness', 'pitch', 'direction'],
  clips: ['src', 'at', 'offset', 'duration', 'loop', 'gain', 'fadeIn', 'fadeOut'],
  mix: ['loudness', 'ceiling'],
  duck: ['by', 'amount', 'release'],
  in: ['from', 'to'],
  steps: DRUM_NAMES,
};

function pathString(path: (string | number)[]): string {
  if (!path.length) return 'score';
  let s = '';
  for (const p of path) s += typeof p === 'number' ? `[${p}]` : (s ? '.' : '') + p;
  return s;
}

function kindOf(path: (string | number)[]): string {
  for (let i = path.length - 1; i >= 0; i--) if (typeof path[i] === 'string') return path[i] as string;
  return 'score';
}

type ZodIssue = ZodError['issues'][number];

/** Union failures keep the variant that named a real field, and drop "expected boolean". */
function flattenIssues(issues: ZodIssue[]): ZodIssue[] {
  const out: ZodIssue[] = [];
  for (const issue of issues) {
    if (issue.code !== 'invalid_union') {
      out.push(issue);
      continue;
    }
    const nested = issue.unionErrors.flatMap((err) =>
      err.issues.map((inner) => ({ ...inner, path: [...issue.path, ...inner.path] }) as ZodIssue),
    );
    const useful = nested.filter((inner) => inner.code !== 'invalid_type');
    out.push(...flattenIssues(useful.length ? useful : nested.slice(0, 1)));
  }
  return out;
}

function formatZod(error: ZodError): string {
  const lines: string[] = [];
  for (const issue of flattenIssues(error.issues)) {
    if (lines.length >= 8) break;
    const path = pathString(issue.path);
    if (issue.code === 'unrecognized_keys') {
      const kind = kindOf(issue.path);
      const fields = FIELDS[kind] ?? [];
      for (const key of issue.keys) {
        if (lines.length >= 8) break;
        const hint = suggest(key, fields, FIELD_ALIASES[kind] ?? {});
        lines.push(`${path}.${key}: unknown field${hint ? `; did you mean "${hint}"?` : ''}`);
      }
      continue;
    }
    if (issue.code === 'invalid_enum_value') {
      const received = String(issue.received);
      const field = String(issue.path[issue.path.length - 1] ?? '');
      if (field === 'instrument') {
        lines.push(`${path}: unknown instrument "${received}"`);
        continue;
      }
      const aliases: Record<string, string> = field === 'type'
        ? { swoosh: 'whoosh', woosh: 'whoosh', swish: 'whoosh', ding: 'chime' }
        : field === 'style'
          ? { pick: 'fingerpick', fingerstyle: 'fingerpick', skank: 'offbeat', arp: 'arp-up', arpeggio: 'arp-up' }
          : field === 'groove'
            ? { lofi: 'lofi-lazy', hiphop: 'boom-bap', house: 'four-on-the-floor', disco: 'four-on-the-floor', funk: 'funk-pocket', rock: 'rock-backbeat', bossa: 'bossa-nova', trap: 'trap-halftime', dnb: 'breakbeat', waltz: 'waltz-brush' }
            : {};
      const hint = suggest(received, issue.options.map(String), aliases);
      const noun = field === 'type' ? 'sound' : field === 'groove' ? 'groove' : 'value';
      lines.push(`${path}: unknown ${noun} "${received}"${hint ? `; did you mean "${hint}"?` : ''}`);
      continue;
    }
    lines.push(`${path}: ${issue.message}`);
  }
  const extra = flattenIssues(error.issues).length - lines.length;
  if (extra > 0) lines.push(`and ${extra} more`);
  return lines.join('\n');
}

function checkNames(score: Score): void {
  const ids = new Set<string>();
  for (const t of score.tracks) {
    if (ids.has(t.id)) throw new Error(`track ${t.id}: track id "${t.id}" is used twice`);
    ids.add(t.id);
  }
  const sections = new Set<string>();
  let prev = -1;
  for (const s of score.sections) {
    if (sections.has(s.id)) throw new Error(`section id "${s.id}" is used twice`);
    sections.add(s.id);
    if (s.at < prev) throw new Error(`section "${s.id}" starts before the previous section; list sections in time order`);
    prev = s.at;
  }
  for (const t of score.tracks) {
    if (t.follow && !ids.has(t.follow)) {
      const hint = suggest(t.follow, [...ids]);
      throw new Error(`track ${t.id}: follow "${t.follow}" is not a track${hint ? `; did you mean "${hint}"?` : ''}`);
    }
    if (t.duck && typeof t.duck === 'object' && !ids.has(t.duck.by)) {
      const hint = suggest(t.duck.by, [...ids]);
      throw new Error(`track ${t.id}: duck.by "${t.duck.by}" is not a track${hint ? `; did you mean "${hint}"?` : ''}`);
    }
    const needsInstrument = t.notes.length + t.patterns.length + t.chords.length > 0 || t.abc !== undefined;
    if (needsInstrument && !t.instrument) throw new Error(`track ${t.id}: needs an instrument (${INSTRUMENT_NAMES.join(', ')})`);
    if (t.instrument && !Object.hasOwn(INSTRUMENTS, t.instrument)) {
      const hint = suggest(t.instrument, INSTRUMENT_NAMES, INSTRUMENT_ALIASES);
      throw new Error(`track ${t.id}: unknown instrument "${t.instrument}"${hint ? `; did you mean "${hint}"?` : ''}. Known: ${INSTRUMENT_NAMES.join(', ')}`);
    }
    const sampled = t.instrument ? INSTRUMENTS[t.instrument]?.sampled : undefined;
    const used = [t.articulation, ...t.notes.map((n) => n.articulation), ...t.patterns.map((p) => p.articulation), ...t.chords.map((c) => c.articulation)]
      .filter((a): a is string => a !== undefined);
    for (const a of used) {
      if (!sampled) throw new Error(`track ${t.id}: articulation is for orchestral instruments; ${t.instrument} has none`);
      const known = Object.keys(sampled.articulations);
      if (!known.includes(a)) {
        const hint = suggest(a, known, { legato: 'sustain', arco: 'sustain', long: 'sustain', short: 'staccato', pizz: 'pizzicato', trem: 'tremolo', accent: 'marcato', spic: 'spiccato' });
        throw new Error(`track ${t.id}: ${t.instrument} has no articulation "${a}"${hint ? `; did you mean "${hint}"?` : ''}. Known: ${known.join(', ')}`);
      }
    }
  }
}

export function parseScore(input: unknown): Score {
  if (input && typeof input === 'object' && (input as { version?: unknown }).version === 1) {
    throw new Error('score version 1 is not supported. Write version 2: tempo, sections, patterns and chords (see README)');
  }
  const parsed = ScoreSchema.safeParse(input);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  const data = parsed.data;
  const tempo = data.tempo ? makeTempo(data.tempo.bpm, data.tempo.meter, data.tempo.swing) : undefined;
  const sections = data.sections.map((sec) => {
    if (typeof sec.at === 'number') return { id: sec.id, at: sec.at };
    if (!tempo) throw new Error(`section "${sec.id}": "${sec.at}" needs a tempo`);
    const [bar, beat] = sec.at.split(':').map(Number);
    return { id: sec.id, at: barBeatSeconds(bar, beat, tempo, `section "${sec.id}"`) };
  });
  const score: Score = { ...data, sections };
  checkNames(score);
  return score;
}
