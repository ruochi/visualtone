/**
 * Model Context Protocol server on stdio, no SDK: newline-delimited JSON-RPC 2.0.
 *
 * Designed for zero-bloat AI composition across 82 instruments:
 *   1. `palette` narrows 82 instruments down to a curated 5-track band cast + starter score.
 *   2. `instruments` supports optional `tier`, `role`, `genre`, `group` filters to swap one slot cleanly.
 *   3. `validate` checks musical & schema rules without rendering.
 *   4. `render` synthesizes offline WAV audio and returns prescriptive mix/masking coaching.
 *   5. `guide` returns the score authoring workflow.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { analyze, formatAnalysis } from './analyze.js';
import { catalog } from './catalog.js';
import { compile } from './compile.js';
import { formatPaletteResult } from './palettes.js';
import { render, type RenderOptions, type RenderResult } from './render.js';
import { parseScore, type Score } from './schema.js';
import { encodeWav } from './wav.js';

const VERSION = '0.7.0';

export interface McpServerOptions {
  serverName?: string;
  version?: string;
  defaultTier?: 'lite' | 'studio';
  renderFn?: (score: Score, opts: RenderOptions) => RenderResult;
}

const scoreArg = {
  score: { description: 'The score as a JSON object (see the guide). Either score or path.', type: 'object' },
  path: { description: 'Path to a score .json file. Either score or path.', type: 'string' },
};

function makeTools(defaultTier: 'lite' | 'studio') {
  return [
    {
      name: 'guide',
      description: 'How to write a visualtone score: the fast palette -> chords+follow+groove -> render -> revise workflow, format rules, ducking, and examples. Call this first.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'palette',
      description:
        'Recommend a pre-balanced 5-track instrument cast (rhythm, bass, harmony, lead, texture) + starter JSON score for a genre or mood (e.g. "lofi-chill", "indie-folk", "cyberpunk-drive", "funk-groove", "synth-pop", "tech-product", "jazz-noir", "bossa-lounge", "rock-anthem", "east-asian-cinema", "cinematic-epic"). Call with {} to list all palettes.',
      inputSchema: {
        type: 'object',
        properties: {
          genre: { description: 'Genre, mood, or palette id (e.g. "lofi", "folk", "cyberpunk", "jazz", "video", "epic"). Omit to list all.', type: 'string' },
          tier: {
            description: `"lite" (25 built-in voices, zero dependencies) or "studio" (all 82 instruments). Default: "${defaultTier}".`,
            type: 'string',
            enum: ['lite', 'studio'],
          },
        },
      },
    },
    {
      name: 'instruments',
      description:
        'Search the flat unified voice catalog (104 voices: musical instruments, liquid/glass melodic synths, nature ambience, and UI/transition FX). Filter by free-text query, mutually-exclusive family (keys/strings/plucked/winds/brass/mallets/drums/fx), role, genre, or tier.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { description: 'Free-text search across name, description, family, tags, and genres (e.g. "water", "rain", "ringtone", "whoosh", "piano").', type: 'string' },
          family: { description: 'Mutually-exclusive voice family: "keys", "strings", "plucked", "winds", "brass", "mallets", "drums", or "fx".', type: 'string' },
          tier: { description: 'Filter by "lite" (47 built-in voices) or "studio" (57 sampled orchestral/acoustic voices).', type: 'string', enum: ['lite', 'studio'] },
          role: { description: 'Filter by arrangement role: "rhythm", "bass", "harmony", "lead", or "texture".', type: 'string' },
          genre: { description: 'Filter by genre/mood tag (e.g. "lofi", "folk", "jazz", "ambient", "ringtone", "sfx", "nature", "cinematic").', type: 'string' },
          group: { description: 'Legacy alias for family/sub-group filtering.', type: 'string' },
        },
      },
    },
    {
      name: 'validate',
      description: 'Check a score without rendering. Returns errors with the field to fix, or the compiled length and musical issues (out of key, out of range, pattern-fit).',
      inputSchema: { type: 'object', properties: scoreArg },
    },
    {
      name: 'render',
      description:
        defaultTier === 'studio'
          ? 'Render any score across all 82 Lite + Studio instruments offline to a WAV file. Returns the output path and prescriptive mix/masking analysis.'
          : 'Render a Lite electronic, acoustic-band, drum, clip, or SFX score offline to a WAV file via the prebuilt Rust core. Returns the output path and prescriptive mix/masking analysis.',
      inputSchema: {
        type: 'object',
        properties: { ...scoreArg, out: { description: 'Output .wav path. Default: next to the score file, or ./visualtone-out.wav', type: 'string' } },
      },
    },
  ] as const;
}

type Args = {
  score?: unknown;
  path?: string;
  out?: string;
  query?: string;
  family?: string;
  genre?: string;
  tier?: 'lite' | 'studio';
  role?: string;
  group?: string;
};

function readScore(args: Args): { input: unknown; base: string } {
  if (args.score !== undefined) return { input: typeof args.score === 'string' ? JSON.parse(args.score) : args.score, base: process.cwd() };
  if (args.path) return { input: JSON.parse(readFileSync(args.path, 'utf8')), base: dirname(resolve(args.path)) };
  throw new Error('give "score" (the JSON object) or "path" (a .json file)');
}

function guideText(): string {
  return readFileSync(new URL('../GUIDE.md', import.meta.url), 'utf8');
}

async function call(
  name: string,
  args: Args,
  defaultTier: 'lite' | 'studio',
  renderFn: (score: Score, opts: RenderOptions) => RenderResult,
): Promise<string> {
  switch (name) {
    case 'guide':
      return guideText();
    case 'palette':
      return formatPaletteResult({
        genre: args.genre,
        tier: args.tier ?? defaultTier,
      });
    case 'instruments':
      return JSON.stringify(
        catalog({
          query: args.query,
          family: args.family,
          tier: args.tier,
          role: args.role,
          genre: args.genre,
          group: args.group,
        }),
      );
    case 'validate': {
      const { input } = readScore(args);
      const score = parseScore(input);
      const compiled = compile(score);
      const lines = [`ok: ${score.tracks.length} tracks, ${compiled.contentEnd.toFixed(2)}s, ${compiled.tracks.reduce((n, t) => n + t.notes.length, 0)} notes`];
      for (const i of compiled.issues) lines.push(`! ${i.code}: ${i.message}`);
      return lines.join('\n');
    }
    case 'render': {
      const { input, base } = readScore(args);
      const score = parseScore(input);
      const t0 = performance.now();
      const r = renderFn(score, { baseDir: base, envelopes: true });
      const out = resolve(args.out ?? (args.path ? args.path.replace(/\.json$/, '') + '.wav' : 'visualtone-out.wav'));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, encodeWav(r.left, r.right, r.sampleRate));
      const head = `wrote ${out} (rendered in ${((performance.now() - t0) / 1000).toFixed(2)}s)`;
      return `${head}\n${formatAnalysis(analyze(score, r))}`;
    }
    default:
      throw new Error(`unknown tool ${name}`);
  }
}

export async function serveMcp(options: McpServerOptions = {}): Promise<void> {
  const serverName = options.serverName ?? 'visualtone';
  const version = options.version ?? VERSION;
  const defaultTier = options.defaultTier ?? 'lite';
  const renderFn = options.renderFn ?? render;
  const tools = makeTools(defaultTier);

  const send = (msg: unknown) => process.stdout.write(JSON.stringify(msg) + '\n');
  const rl = createInterface({ input: process.stdin });
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg: { id?: number | string; method?: string; params?: { name?: string; arguments?: Args; protocolVersion?: string } };
    try {
      msg = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
      return;
    }
    queue = queue.then(async () => {
      const { id, method, params } = msg;
      if (id === undefined) return;
      const reply = (result: unknown) => send({ jsonrpc: '2.0', id, result });
      switch (method) {
        case 'initialize':
          reply({
            protocolVersion: params?.protocolVersion ?? '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: serverName, version },
            instructions:
              defaultTier === 'studio'
                ? '1) Call "guide" once. 2) Call "palette" with a genre/mood to get a pre-balanced 5-track cast & starter score. 3) Customize chords/follow/melody, call "render", read the mix analysis, and revise. Studio renders all 82 instruments offline.'
                : '1) Call "guide" once. 2) Call "palette" with a genre/mood (tier "lite") to get a pre-balanced 5-track cast & starter score. 3) Customize chords/follow/melody, call "render", read the mix analysis, and revise. Lite renders 25 built-in electronic/acoustic/drum instruments & SFX offline.',
          });
          return;
        case 'ping':
          reply({});
          return;
        case 'tools/list':
          reply({ tools });
          return;
        case 'tools/call':
          try {
            const text = await call(params?.name ?? '', params?.arguments ?? {}, defaultTier, renderFn);
            reply({ content: [{ type: 'text', text }] });
          } catch (e) {
            reply({ content: [{ type: 'text', text: (e as Error).message }], isError: true });
          }
          return;
        default:
          send({ jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } });
      }
    });
  });
  await new Promise<void>((done) => rl.on('close', () => queue.then(() => done())));
}
