/**
 * Sample library on disk. Files come from the Sonatina repository at a pinned
 * commit and are cached under one directory, so a score only downloads what it
 * plays (a few MB to a few hundred MB, not the whole 1.5 GB library).
 *
 * Cache: $VISUALTONE_SAMPLES, else ~/.cache/visualtone/sonatina-<commit>.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { decodeFlac } from './flac.js';
import { SONATINA } from './orchestra.js';
import { type LoadedSample, SfzPlayer } from './sampler.js';
import { parseSfz, preprocess } from './sfz.js';
import { decodeWav } from './wav.js';

export function defaultLibraryDir(): string {
  return process.env.VISUALTONE_SAMPLES ?? join(homedir(), '.cache', 'visualtone', `sonatina-${SONATINA.commit.slice(0, 8)}`);
}

function rawUrl(path: string): string {
  const full = `${SONATINA.root}/${path}`.split('/').map(encodeURIComponent).join('/');
  return `https://raw.githubusercontent.com/${SONATINA.repo}/${SONATINA.commit}/${full}`;
}

export interface LibraryOptions {
  dir?: string;
  /** Called once per file that is downloaded. */
  onDownload?: (path: string, bytes: number) => void;
  /** Parallel downloads. */
  concurrency?: number;
}

/**
 * Sonatina's sfz files name some folders in lower case ("Samples/cello/…")
 * while the repository has "Samples/Cello/…". The file index fixes that.
 */
interface FileIndex {
  byLower: Map<string, string>;
}

export class SampleLibrary {
  readonly dir: string;
  private readonly players = new Map<string, SfzPlayer>();
  private readonly samples = new Map<string, LoadedSample>();
  private index?: FileIndex;

  constructor(private readonly opts: LibraryOptions = {}) {
    this.dir = opts.dir ?? defaultLibraryDir();
  }

  private local(path: string): string {
    return join(this.dir, ...path.split('/'));
  }

  /** Map a path as written in an .sfz to the path in the repository. */
  resolve(path: string): string {
    const clean = posix.normalize(path);
    if (!this.index) {
      const file = join(this.dir, 'index.json');
      if (existsSync(file)) {
        const list: string[] = JSON.parse(readFileSync(file, 'utf8'));
        this.index = { byLower: new Map(list.map((p) => [p.toLowerCase(), p])) };
      }
    }
    return this.index?.byLower.get(clean.toLowerCase()) ?? clean;
  }

  has(path: string): boolean {
    return existsSync(this.local(this.resolve(path)));
  }

  /** Files that must be present before `player()` works for this .sfz: itself and its includes. */
  private readText(path: string): string {
    const file = this.local(this.resolve(path));
    if (!existsSync(file)) throw new MissingSample(this.resolve(path));
    return readFileSync(file, 'utf8');
  }

  player(sfzPath: string): SfzPlayer {
    let p = this.players.get(sfzPath);
    if (!p) {
      const text = preprocess(sfzPath, (path) => this.readText(path));
      p = new SfzPlayer(parseSfz(text), sfzPath, (path) => this.sample(path));
      this.players.set(sfzPath, p);
    }
    return p;
  }

  sample(path: string): LoadedSample {
    const resolved = this.resolve(path);
    let s = this.samples.get(resolved);
    if (!s) {
      const file = this.local(resolved);
      if (!existsSync(file)) throw new MissingSample(resolved);
      const buf = readFileSync(file);
      s = resolved.toLowerCase().endsWith('.flac') ? decodeFlac(buf) : decodeWav(buf);
      this.samples.set(resolved, s);
    }
    return s;
  }

  /** Download the repository file list (one request, about 1 MB), used to fix path case. */
  async fetchIndex(): Promise<void> {
    const file = join(this.dir, 'index.json');
    if (existsSync(file)) return;
    const url = `https://api.github.com/repos/${SONATINA.repo}/git/trees/${SONATINA.commit}?recursive=1`;
    const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'visualtone' } });
    if (!res.ok) throw new Error(`sample index: ${url} returned ${res.status}`);
    const body = (await res.json()) as { tree: { path: string; type: string }[] };
    const prefix = `${SONATINA.root}/`;
    const list = body.tree.filter((t) => t.type === 'blob' && t.path.startsWith(prefix)).map((t) => t.path.slice(prefix.length));
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(file, JSON.stringify(list));
    this.index = undefined;
  }

  /** Download files that are not cached yet. Paths are library paths. */
  async download(paths: Iterable<string>): Promise<number> {
    const todo = [...new Set([...paths].map((p) => this.resolve(p)))].filter((p) => !existsSync(this.local(p)));
    let next = 0;
    let bytes = 0;
    const worker = async () => {
      while (next < todo.length) {
        const path = todo[next++];
        const data = await fetchWithRetry(rawUrl(path));
        const file = this.local(path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file + '.part', data);
        renameSync(file + '.part', file);
        bytes += data.length;
        this.opts.onDownload?.(path, data.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.opts.concurrency ?? 16, todo.length) }, worker));
    return bytes;
  }

  /** Make an .sfz and everything it includes available, following includes as they arrive. */
  async ensureSfz(sfzPath: string): Promise<void> {
    for (let round = 0; round < 8; round++) {
      try {
        preprocess(sfzPath, (path) => this.readText(path));
        return;
      } catch (e) {
        if (!(e instanceof MissingSample)) throw e;
        await this.download([e.path]);
      }
    }
    throw new Error(`sample library: could not resolve the includes of ${sfzPath}`);
  }
}

export class MissingSample extends Error {
  constructor(readonly path: string) {
    super(`sample "${path}" is not downloaded. Run \`visualtone samples <score.json>\` or render with the CLI, which downloads it`);
  }
}

async function fetchWithRetry(url: string): Promise<Buffer> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) throw new Error(`not found: ${url}`);
      if (!res.ok) throw new Error(`${url} returned ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      last = e;
      if ((e as Error).message.startsWith('not found')) break;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  throw new Error(`download failed: ${(last as Error).message}`);
}
