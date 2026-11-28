/**
 * Model Context Protocol server on stdio, no SDK: newline-delimited JSON-RPC 2.0.
 * Tools let an AI client read the guide, list instruments, validate a score,
 * and render it to a WAV with an analysis it can use for the next revision.
 *
 *   claude mcp add visualtone -- npx visualtone mcp
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { analyze, formatAnalysis } from './analyze.js';
import { catalog } from './catalog.js';
import { compile } from './compile.js';
import { SampleLibrary } from './library.js';
import { render } from './render.js';
import { prepareSamples } from './sampled.js';
import { parseScore } from './schema.js';
import { encodeWav } from './wav.js';

const VERSION = '0.5.0';

const scoreArg = {
  score: { description: 'The score as a JSON object (see the guide). Either score or path.', type: 'object' },
  path: { description: 'Path to a score .json file. Either score or path.', type: 'string' },
};

const TOOLS = [
  {
    name: 'guide',
    description: 'How to write a visualtone score: format, instruments, articulations, dynamics, orchestration rules, and a full example. Read this before writing a score.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'instruments',
    description: 'All instruments with range, default articulation, articulations and named hits.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'validate',
    description: 'Check a score without rendering. Returns errors with the field to fix, or the compiled length and musical issues (out of key, out of range).',
    inputSchema: { type: 'object', properties: scoreArg },
  },
  {
    name: 'render',
    description:
      'Render a score to a WAV file. Downloads the orchestral samples it needs on first use. Returns the output path and an analysis: loudness over time, each track\'s level and share of the mix, spectrum balance, stereo width, and suggestions. Use the analysis to revise the score.',
    inputSchema: {
      type: 'object',
      properties: { ...scoreArg, out: { description: 'Output .wav path. Default: next to the score file, or ./visualtone-out.wav', type: 'string' } },
    },
  },
] as const;

type Args = { score?: unknown; path?: string; out?: string };

function readScore(args: Args): { input: unknown; base: string } {
  if (args.score !== undefined) return { input: typeof args.score === 'string' ? JSON.parse(args.score) : args.score, base: process.cwd() };
  if (args.path) return { input: JSON.parse(readFileSync(args.path, 'utf8')), base: dirname(resolve(args.path)) };
  throw new Error('give "score" (the JSON object) or "path" (a .json file)');
}

function guideText(): string {
  return readFileSync(new URL('../GUIDE.md', import.meta.url), 'utf8');
}

async function call(name: string, args: Args, lib: SampleLibrary): Promise<string> {
  switch (name) {
    case 'guide':
      return guideText();
    case 'instruments':
      return JSON.stringify(catalog());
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
      const got = await prepareSamples(score, lib);
      const t0 = performance.now();
      const r = render(score, { baseDir: base, samples: lib, envelopes: true });
      const out = resolve(args.out ?? (args.path ? args.path.replace(/\.json$/, '') + '.wav' : 'visualtone-out.wav'));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, encodeWav(r.left, r.right, r.sampleRate));
      const head = `wrote ${out} (rendered in ${((performance.now() - t0) / 1000).toFixed(1)}s${got.bytes ? `, downloaded ${(got.bytes / 1e6).toFixed(1)} MB of samples` : ''})`;
      return `${head}\n${formatAnalysis(analyze(score, r))}`;
    }
    default:
      throw new Error(`unknown tool ${name}`);
  }
}

export async function serveMcp(): Promise<void> {
  const lib = new SampleLibrary();
  const send = (msg: unknown) => process.stdout.write(JSON.stringify(msg) + '\n');
  const rl = createInterface({ input: process.stdin });
  // Requests run one at a time so a render never races another render's downloads.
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
      if (id === undefined) return; // notification
      const reply = (result: unknown) => send({ jsonrpc: '2.0', id, result });
      switch (method) {
        case 'initialize':
          reply({
            protocolVersion: params?.protocolVersion ?? '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'visualtone', version: VERSION },
            instructions: 'Call "guide" first. Write a score, call "render", read the analysis, revise. Orchestral instruments use real samples (Sonatina Symphonic Orchestra).',
          });
          return;
        case 'ping':
          reply({});
          return;
        case 'tools/list':
          reply({ tools: TOOLS });
          return;
        case 'tools/call':
          try {
            const text = await call(params?.name ?? '', params?.arguments ?? {}, lib);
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
