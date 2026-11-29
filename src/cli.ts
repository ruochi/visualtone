#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { analyze, formatAnalysis } from './analyze.js';
import { catalog } from './catalog.js';
import { compile } from './compile.js';
import { serveMcp } from './mcp.js';
import { formatPaletteResult } from './palettes.js';
import { baseDirOf, render } from './render.js';
import { parseScore, type Score } from './schema.js';
import { encodeWav } from './wav.js';

const USAGE = `usage:
  visualtone render <score.json> [out.wav]   render electronic, acoustic-band, drum, clip, and SFX scores via built-in Rust core
  visualtone validate <score.json>           check the score without rendering
  visualtone palette [genre] [--studio]      get a curated 5-track ensemble cast & starter score (omit genre to list all)
  visualtone instruments [--lite|--studio] [--role <role>] [--genre <genre>] [--json]
  visualtone guide                           the score-writing guide for AI models
  visualtone mcp                             MCP server on stdio (tools for AI clients)

(Studio orchestral/solo/world instruments require visualtonestudio / vtstudio.)`;

const rawArgs = process.argv.slice(2);
const cmd = rawArgs[0];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function load(path: string | undefined): Score {
  if (!path) fail(USAGE);
  try {
    return parseScore(JSON.parse(readFileSync(path, 'utf8')));
  } catch (e) {
    fail(`${path}: ${(e as Error).message}`);
  }
}

function flagValue(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main(): Promise<void> {
  const rest = rawArgs.slice(1);
  switch (cmd) {
    case 'validate': {
      const input = rest.find((a) => !a.startsWith('--'));
      const score = load(input);
      try {
        const compiled = compile(score);
        console.log(`${input}: ok, ${score.tracks.length} tracks, ${compiled.contentEnd.toFixed(2)}s`);
        for (const issue of compiled.issues) console.log(`! ${issue.code}: ${issue.message}`);
      } catch (e) {
        fail(`${input}: ${(e as Error).message}`);
      }
      return;
    }
    case 'render': {
      const pos = rest.filter((a) => !a.startsWith('--'));
      const [input, output] = pos;
      const score = load(input);
      const out = output ?? input!.replace(/\.json$/, '') + '.wav';
      const t0 = performance.now();
      let rendered;
      try {
        rendered = render(score, { baseDir: baseDirOf(input!), envelopes: true });
      } catch (e) {
        fail(`${input}: ${(e as Error).message}`);
      }
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, encodeWav(rendered.left, rendered.right, rendered.sampleRate));
      console.log(`${out}: rendered in ${((performance.now() - t0) / 1000).toFixed(2)}s`);
      console.log(formatAnalysis(analyze(score, rendered)));
      return;
    }
    case 'palette': {
      const wantStudio = rest.includes('--studio');
      const genre = rest.find((a) => !a.startsWith('--'));
      console.log(formatPaletteResult({ genre, tier: wantStudio ? 'studio' : 'lite' }));
      return;
    }
    case 'instruments': {
      const tier = rest.includes('--lite') ? 'lite' : rest.includes('--studio') ? 'studio' : undefined;
      const role = flagValue(rest, '--role');
      const genre = flagValue(rest, '--genre');
      const group = flagValue(rest, '--group');
      const list = catalog({ tier, role, genre, group });
      if (rest.includes('--json')) {
        console.log(JSON.stringify(list, null, 2));
        return;
      }
      for (const i of list) {
        const roles = `[${i.roles.join('/')}]`;
        const extra = i.articulations ? ` arts: ${i.articulations.join(',')}` : '';
        const hits = i.hits ? ` hits: ${i.hits.length}` : '';
        console.log(`${i.name.padEnd(17)} ${i.tier.padEnd(7)} ${i.group.padEnd(10)} ${i.range.padEnd(8)} ${roles.padEnd(22)} ${i.description}${extra}${hits}`);
      }
      return;
    }
    case 'guide': {
      console.log(readFileSync(new URL('../GUIDE.md', import.meta.url), 'utf8'));
      return;
    }
    case 'mcp': {
      await serveMcp();
      return;
    }
    default:
      fail(USAGE);
  }
}

main().catch((e) => fail((e as Error).message));
