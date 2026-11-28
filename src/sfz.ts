/**
 * SFZ reader: the text format most free sample libraries ship in.
 *
 * Handles `#define` / `#include`, the <control> <global> <master> <group>
 * <region> inheritance, values with spaces (sample paths), and the opcodes a
 * sampled orchestra needs. Anything else is kept in `opcodes` and ignored.
 */
import { posix } from 'node:path';

export interface SfzRegion {
  /** Sample path relative to the top-level .sfz file's directory, forward slashes. */
  sample: string;
  lokey: number;
  hikey: number;
  lovel: number;
  hivel: number;
  keycenter: number;
  /** Cents per key, default 100. */
  keytrack: number;
  /** Cents: tune + 100 × transpose. */
  tune: number;
  /** dB: volume + group_volume + master_volume, including CC defaults. */
  volume: number;
  /** Linear multiplier from `amplitude` (percent). */
  amplitude: number;
  /** Percent, default 100. 0 means velocity does not change level. */
  ampVeltrack: number;
  /** -100..100. */
  pan: number;
  /** Percent, default 100. */
  width: number;
  offset: number;
  offsetRandom: number;
  /** Seconds before the region starts. */
  delay: number;
  loopMode: 'no_loop' | 'one_shot' | 'loop_continuous' | 'loop_sustain' | undefined;
  loopStart?: number;
  loopEnd?: number;
  trigger: 'attack' | 'release' | 'release_key' | 'first' | 'legato';
  seqLength: number;
  seqPosition: number;
  lorand: number;
  hirand: number;
  /** CC ranges the region needs, e.g. a pedal-down layer. */
  ccRanges: { cc: number; lo: number; hi: number }[];
  amp: {
    attack: number;
    hold: number;
    decay: number;
    /** 0..1 */
    sustain: number;
    release: number;
    vel2attack: number;
    vel2decay: number;
  };
  filters: { type: string; cutoff: number; veltrack: number; keytrack: number; keycenter: number }[];
  xf: {
    inLoVel?: number; inHiVel?: number; outLoVel?: number; outHiVel?: number;
    velCurve: 'power' | 'gain';
  };
  /** Every opcode as written, after inheritance. */
  opcodes: Record<string, string>;
}

export interface SfzInstrument {
  regions: SfzRegion[];
  /** CC values from <control> set_ccN / set_hdccN, 0..1. */
  cc: Record<number, number>;
}

const NOTE_INDEX: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** SFZ note names: c4 = 60. Numbers are MIDI. */
export function sfzKey(value: string): number {
  const v = value.trim().toLowerCase();
  if (/^-?\d+$/.test(v)) return Number(v);
  const m = /^([a-g])(#|b)?(-?\d+)$/.exec(v);
  if (!m) throw new Error(`SFZ: bad key "${value}"`);
  return NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

/**
 * Expand `#define` and `#include`. Defines are textual and apply from the
 * point they appear, including inside included files, as in sforzando/sfizz.
 */
export function preprocess(path: string, read: (path: string) => string, defines: Map<string, string> = new Map(), depth = 0): string {
  if (depth > 16) throw new Error(`SFZ: #include nesting too deep at ${path}`);
  const dir = posix.dirname(path);
  const out: string[] = [];
  for (const raw of read(path).split(/\r?\n/)) {
    const line = substitute(raw.replace(/\/\/.*$/, ''), defines);
    const def = /^\s*#define\s+(\$\w+)\s+(.*?)\s*$/.exec(line);
    if (def) {
      defines.set(def[1], def[2]);
      continue;
    }
    const inc = /^\s*#include\s+"([^"]+)"/.exec(line);
    if (inc) {
      out.push(preprocess(posix.normalize(posix.join(dir, inc[1].replace(/\\/g, '/'))), read, defines, depth + 1));
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

function substitute(line: string, defines: Map<string, string>): string {
  if (!line.includes('$') || !defines.size) return line;
  // Longest name first, so $VIB_PITCH is not read as $VIB + _PITCH.
  const names = [...defines.keys()].sort((a, b) => b.length - a.length);
  for (const name of names) if (line.includes(name)) line = line.split(name).join(defines.get(name)!);
  return line;
}

type Header = 'control' | 'global' | 'master' | 'group' | 'region' | 'curve' | 'effect' | 'midi' | 'sample' | 'other';

/** Headers and opcodes in order. A value runs to the next opcode, header or end of line. */
function tokens(text: string): ({ header: Header } | { key: string; value: string })[] {
  const out: ({ header: Header } | { key: string; value: string })[] = [];
  for (const line of text.split('\n')) {
    const re = /<(\w+)>|([A-Za-z0-9_$]+)=/g;
    const marks: { index: number; end: number; header?: string; key?: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) marks.push({ index: m.index, end: re.lastIndex, header: m[1], key: m[2] });
    marks.forEach((mark, i) => {
      if (mark.header) {
        const h = mark.header.toLowerCase();
        out.push({ header: (['control', 'global', 'master', 'group', 'region', 'curve', 'effect', 'midi', 'sample'].includes(h) ? h : 'other') as Header });
        return;
      }
      const stop = i + 1 < marks.length ? marks[i + 1].index : line.length;
      out.push({ key: mark.key!, value: line.slice(mark.end, stop).trim() });
    });
  }
  return out;
}

const num = (ops: Record<string, string>, key: string, fallback: number): number => {
  const v = ops[key];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/**
 * Sum of `<base>_onccN` / `<base>ccN` / `<base>_ccN` contributions at the
 * control defaults. SFZ writes the same modulation three ways.
 */
function ccSum(ops: Record<string, string>, base: string, cc: Record<number, number>): number {
  let sum = 0;
  for (const [key, value] of Object.entries(ops)) {
    if (!key.startsWith(base)) continue;
    const m = /^(?:_oncc|_cc|cc)(\d+)$/.exec(key.slice(base.length));
    if (!m) continue;
    const n = Number(m[1]);
    const x = cc[n] ?? 0;
    // Default curves 0-3: linear, bipolar, inverted, inverted bipolar. Others read as linear.
    const curve = Number(ops[`${base}_curvecc${n}`] ?? 0);
    const shaped = curve === 1 ? 2 * x - 1 : curve === 2 ? 1 - x : curve === 3 ? 1 - 2 * x : x;
    sum += Number(value) * shaped;
  }
  return sum;
}

export function parseSfz(text: string): SfzInstrument {
  const cc: Record<number, number> = {};
  let defaultPath = '';
  let header: Header = 'other';
  let global: Record<string, string> = {};
  let master: Record<string, string> = {};
  let group: Record<string, string> = {};
  let region: Record<string, string> | undefined;
  const raw: Record<string, string>[] = [];
  const close = () => {
    if (region) raw.push({ ...global, ...master, ...group, ...region });
    region = undefined;
  };
  for (const t of tokens(text)) {
    if ('header' in t) {
      close();
      header = t.header;
      if (header === 'global') { global = {}; master = {}; group = {}; }
      else if (header === 'master') { master = {}; group = {}; }
      else if (header === 'group') group = {};
      else if (header === 'region') region = {};
      continue;
    }
    const { key, value } = t;
    if (header === 'control') {
      const set = /^set_(hd)?cc(\d+)$/.exec(key);
      if (set) cc[Number(set[2])] = set[1] ? Number(value) : Number(value) / 127;
      else if (key === 'default_path') defaultPath = value.replace(/\\/g, '/');
      continue;
    }
    if (header === 'global') global[key] = value;
    else if (header === 'master') master[key] = value;
    else if (header === 'group') group[key] = value;
    else if (header === 'region' && region) region[key] = value;
  }
  close();

  const regions: SfzRegion[] = [];
  for (const ops of raw) {
    if (!ops.sample) continue;
    const sample = posix.normalize(posix.join(defaultPath, ops.sample.replace(/\\/g, '/')));
    let lokey = ops.lokey !== undefined ? sfzKey(ops.lokey) : 0;
    let hikey = ops.hikey !== undefined ? sfzKey(ops.hikey) : 127;
    let keycenter = ops.pitch_keycenter !== undefined ? sfzKey(ops.pitch_keycenter) : 60;
    if (ops.key !== undefined) {
      lokey = hikey = sfzKey(ops.key);
      if (ops.pitch_keycenter === undefined) keycenter = lokey;
    }
    const ccRanges: SfzRegion['ccRanges'] = [];
    for (const key of Object.keys(ops)) {
      const m = /^(lo|hi)cc(\d+)$/.exec(key);
      if (!m) continue;
      const n = Number(m[2]);
      let r = ccRanges.find((x) => x.cc === n);
      if (!r) ccRanges.push((r = { cc: n, lo: 0, hi: 127 }));
      r[m[1] as 'lo' | 'hi'] = Number(ops[key]);
    }
    const filters: SfzRegion['filters'] = [];
    for (const [suffix, typeKey] of [['', 'fil_type'], ['2', 'fil2_type']] as const) {
      const cutoff = ops[`cutoff${suffix}`];
      if (cutoff === undefined) continue;
      const pre = suffix ? 'fil2' : 'fil';
      filters.push({
        type: ops[typeKey] ?? (suffix ? 'lpf_2p' : 'lpf_2p'),
        cutoff: Number(cutoff) * 2 ** (ccSum(ops, `cutoff${suffix}`, cc) / 1200),
        veltrack: num(ops, `${pre}_veltrack`, 0),
        keytrack: num(ops, `${pre}_keytrack`, 0),
        keycenter: ops[`${pre}_keycenter`] !== undefined ? sfzKey(ops[`${pre}_keycenter`]) : 60,
      });
    }
    const loopMode = ops.loop_mode ?? ops.loopmode;
    const trigger = (ops.trigger ?? 'attack') as SfzRegion['trigger'];
    regions.push({
      sample,
      lokey,
      hikey,
      lovel: num(ops, 'lovel', 1),
      hivel: num(ops, 'hivel', 127),
      keycenter,
      keytrack: num(ops, 'pitch_keytrack', 100),
      tune: num(ops, 'tune', 0) + 100 * num(ops, 'transpose', 0),
      volume: num(ops, 'volume', 0) + num(ops, 'group_volume', 0) + num(ops, 'master_volume', 0) + num(ops, 'global_volume', 0)
        + ccSum(ops, 'gain', cc) + ccSum(ops, 'volume', cc),
      amplitude: num(ops, 'amplitude', 100) / 100,
      ampVeltrack: num(ops, 'amp_veltrack', 100) + ccSum(ops, 'amp_veltrack', cc),
      pan: num(ops, 'pan', 0),
      width: num(ops, 'width', 100),
      offset: num(ops, 'offset', 0),
      offsetRandom: num(ops, 'offset_random', 0),
      delay: num(ops, 'delay', 0),
      loopMode: loopMode as SfzRegion['loopMode'],
      loopStart: ops.loop_start !== undefined ? Number(ops.loop_start) : ops.loopstart !== undefined ? Number(ops.loopstart) : undefined,
      loopEnd: ops.loop_end !== undefined ? Number(ops.loop_end) : ops.loopend !== undefined ? Number(ops.loopend) : undefined,
      trigger,
      seqLength: num(ops, 'seq_length', 1),
      seqPosition: num(ops, 'seq_position', 1),
      lorand: num(ops, 'lorand', 0),
      hirand: num(ops, 'hirand', 1),
      ccRanges,
      amp: {
        attack: num(ops, 'ampeg_attack', 0) + ccSum(ops, 'ampeg_attack', cc),
        hold: num(ops, 'ampeg_hold', 0) + ccSum(ops, 'ampeg_hold', cc),
        decay: num(ops, 'ampeg_decay', 0) + ccSum(ops, 'ampeg_decay', cc),
        sustain: (num(ops, 'ampeg_sustain', 100) + ccSum(ops, 'ampeg_sustain', cc)) / 100,
        release: num(ops, 'ampeg_release', 0.001) + ccSum(ops, 'ampeg_release', cc),
        vel2attack: num(ops, 'ampeg_vel2attack', 0),
        vel2decay: num(ops, 'ampeg_vel2decay', 0),
      },
      filters,
      xf: {
        inLoVel: ops.xfin_lovel !== undefined ? Number(ops.xfin_lovel) : undefined,
        inHiVel: ops.xfin_hivel !== undefined ? Number(ops.xfin_hivel) : undefined,
        outLoVel: ops.xfout_lovel !== undefined ? Number(ops.xfout_lovel) : undefined,
        outHiVel: ops.xfout_hivel !== undefined ? Number(ops.xfout_hivel) : undefined,
        velCurve: ops.xf_velcurve === 'gain' ? 'gain' : 'power',
      },
      opcodes: ops,
    });
  }
  return { regions, cc };
}

/** Velocity crossfade gain for a region, 0..1. */
export function xfadeGain(r: SfzRegion, vel: number): number {
  let g = 1;
  const { inLoVel, inHiVel, outLoVel, outHiVel, velCurve } = r.xf;
  const shape = (x: number) => (velCurve === 'power' ? Math.sqrt(Math.max(0, Math.min(1, x))) : Math.max(0, Math.min(1, x)));
  if (inLoVel !== undefined && inHiVel !== undefined) {
    if (vel < inLoVel) g *= 0;
    else if (vel < inHiVel) g *= shape((vel - inLoVel) / Math.max(1, inHiVel - inLoVel));
  }
  if (outLoVel !== undefined && outHiVel !== undefined) {
    if (vel > outHiVel) g *= 0;
    else if (vel > outLoVel) g *= shape((outHiVel - vel) / Math.max(1, outHiVel - outLoVel));
  }
  return g;
}
