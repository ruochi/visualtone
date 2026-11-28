#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { analyze, formatAnalysis } from './analyze.js';
import { compile } from './compile.js';
import { catalog } from './catalog.js';
import { SampleLibrary } from './library.js';
import { serveMcp } from './mcp.js';
import { baseDirOf, render } from './render.js';
import { prepareSamples, usesSamples } from './sampled.js';
import { parseScore, type Score } from './schema.js';
import { encodeWav } from './wav.js';

const USAGE = `usage:
  visualtone render <score.json> [out.wav]   render; downloads orchestral samples it needs
  visualtone validate <score.json>           check the score without rendering
  visualtone samples <score.json>            only download the samples
  visualtone instruments [--json]            instruments, ranges, articulations
  visualtone guide                           the score-writing guide for AI models
  visualtone mcp                             MCP server on stdio (tools for AI clients)

samples are cached in $VISUALTONE_SAMPLES or ~/.cache/visualtone`;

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

function library(): SampleLibrary {
  let files = 0;
  let bytes = 0;
  return new SampleLibrary({
    onDownload: (_path, n) => {
      files++;
      bytes += n;
      if (process.stderr.isTTY) process.stderr.write(`\rdownloading samples: ${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
    },
  });
}

async function prepare(score: Score, lib: SampleLibrary): Promise<void> {
  if (!usesSamples(score)) return;
  const t0 = performance.now();
  const got = await prepareSamples(score, lib);
  if (process.stderr.isTTY && got.bytes) process.stderr.write('\n');
  if (got.bytes) console.error(`samples: ${got.files} files ready, ${(got.bytes / 1e6).toFixed(1)} MB downloaded in ${((performance.now() - t0) / 1000).toFixed(1)}s (${lib.dir})`);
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
    case 'samples': {
      const score = load(input);
      await prepare(score, library());
      console.log('samples ready');
      return;
    }
    case 'render': {
      const score = load(input);
      const lib = library();
      await prepare(score, lib);
      const out = output ?? input!.replace(/\.json$/, '') + '.wav';
      const t0 = performance.now();
      let rendered;
      try {
        rendered = render(score, { baseDir: baseDirOf(input!), samples: lib, envelopes: true });
      } catch (e) {
        fail(`${input}: ${(e as Error).message}`);
      }
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, encodeWav(rendered.left, rendered.right, rendered.sampleRate));
      console.log(`${out}: rendered in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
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
        console.log(`${i.name.padEnd(13)} ${i.group.padEnd(10)} ${i.range.padEnd(8)}${extra}${hits}`);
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
