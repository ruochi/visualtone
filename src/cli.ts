#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { analyze, formatAnalysis } from './analyze.js';
import { catalog } from './catalog.js';
import { compile } from './compile.js';
import { serveMcp } from './mcp.js';
import { baseDirOf, render } from './render.js';
import { parseScore, type Score } from './schema.js';
import { encodeWav } from './wav.js';

const USAGE = `usage:
  visualtone render <score.json> [out.wav]   render electronic, drum, clip, and SFX scores via built-in Rust core
  visualtone validate <score.json>           check the score without rendering
  visualtone instruments [--json]            list instruments, ranges, and Lite vs Studio tiers
  visualtone guide                           the score-writing guide for AI models
  visualtone mcp                             MCP server on stdio (tools for AI clients)

(Orchestral instruments require visualtonestudio / vtstudio.)`;

const [cmd, input, output] = process.argv.slice(2);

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

async function main(): Promise<void> {
  switch (cmd) {
    case 'validate': {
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
    case 'instruments': {
      const list = catalog();
      if (input === '--json') {
        console.log(JSON.stringify(list, null, 2));
        return;
      }
      for (const i of list) {
        const extra = i.articulations ? ` articulations: ${i.articulations.join(' ')}` : '';
        const hits = i.hits ? ` hits: ${i.hits.join(' ')}` : '';
        console.log(`${i.name.padEnd(13)} ${i.tier.padEnd(7)} ${i.group.padEnd(10)} ${i.range.padEnd(8)}${extra}${hits}`);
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
