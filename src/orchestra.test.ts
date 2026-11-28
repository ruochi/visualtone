import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FLAC_FIXTURE } from './fixtures.js';
import {
  analyze, catalog, compile, decodeFlac, decodeWav, encodeWav, formatAnalysis, ORCHESTRA, parseScore, parseSfz, preprocess,
  prepareSamples, render, SampleLibrary, SfzPlayer, type LoadedSample,
} from './index.js';

const SR = 48000;

function sine(hz: number, seconds: number, amp = 0.5): Float32Array {
  const x = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * hz * i) / SR);
  return x;
}

/** Zero crossings per second / 2: good enough for a clean sine. */
function freq(x: Float32Array, from: number, to: number): number {
  let n = 0;
  for (let i = from + 1; i < to; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
  return (n * SR) / (to - from);
}

const rms = (x: Float32Array, from = 0, to = x.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, to - from));
};

test('FLAC decodes bit-exact (LPC, stereo decorrelation, two frames)', () => {
  const { sampleRate, channels } = decodeFlac(Buffer.from(FLAC_FIXTURE, 'base64'));
  assert.equal(sampleRate, 44100);
  assert.equal(channels.length, 2);
  assert.equal(channels[0].length, 4700);
  for (let i = 0; i < 4700; i++) {
    const tri = Math.abs(((i * 53) % 4000) - 2000) * 6 - 6000;
    const l = tri + ((i * i) % 97) - 48;
    const r = i < 4650 ? l - Math.abs(((i * 7) % 600) - 300) : 1234;
    assert.equal(Math.round(channels[0][i] * 32768), l, `left ${i}`);
    assert.equal(Math.round(channels[1][i] * 32768), r, `right ${i}`);
  }
});

test('WAV reader finds a smpl loop that comes after the data chunk', () => {
  const wav = encodeWav(sine(440, 0.1), sine(440, 0.1), SR);
  const smpl = Buffer.alloc(8 + 60);
  smpl.write('smpl', 0);
  smpl.writeUInt32LE(60, 4);
  smpl.writeUInt32LE(1, 8 + 28);
  smpl.writeUInt32LE(1000, 8 + 36 + 8);
  smpl.writeUInt32LE(4000, 8 + 36 + 12);
  const out = Buffer.concat([wav, smpl]);
  out.writeUInt32LE(out.length - 8, 4);
  assert.deepEqual(decodeWav(out).loop, { start: 1000, end: 4000 });
  assert.equal(decodeWav(wav).loop, undefined);
});

test('SFZ: defines, includes, inheritance, paths with spaces, CC defaults', () => {
  const files: Record<string, string> = {
    'Strings/Violins Sustain.sfz': `
      // comment
      <control> set_cc1=127 default_path=../Samples/
      #define $REL 0.9
      #define $DIR inc
      <global> ampeg_release=$REL
      <group> ampeg_attack=0.2 gain_cc1=6 volume=-3 cutoff=1000 fil_veltrack=4800
      #include "$DIR/map.sfz"
      <group> seq_length=2 seq_position=2 loop_mode=one_shot
      <region> sample=1st Violins\\short a4.wav key=a4`,
    'Strings/inc/map.sfz': `
      <region> sample=1st Violins/sus g3.wav lokey=g3 hikey=g#3 pitch_keycenter=g3 tune=10 loop_start=10 loop_end=99
      <region> sample=1st Violins/sus c4.wav lokey=a3 hikey=d4 pitch_keycenter=c4 volume=2 transpose=-1`,
  };
  const text = preprocess('Strings/Violins Sustain.sfz', (p) => {
    if (!(p in files)) throw new Error(`no ${p}`);
    return files[p];
  });
  const { regions, cc } = parseSfz(text);
  assert.equal(cc[1], 1);
  assert.equal(regions.length, 3);
  const [g3, c4, a4] = regions;
  assert.equal(g3.sample, '../Samples/1st Violins/sus g3.wav');
  assert.deepEqual([g3.lokey, g3.hikey, g3.keycenter, g3.tune], [55, 56, 55, 10]);
  assert.deepEqual([g3.loopStart, g3.loopEnd], [10, 99]);
  assert.equal(g3.amp.attack, 0.2);
  assert.equal(g3.amp.release, 0.9);
  // Group volume -3, plus gain_cc1 6 dB at full CC.
  assert.equal(g3.volume, 3);
  assert.equal(c4.volume, 8);
  assert.equal(c4.tune, -100);
  assert.equal(g3.filters[0].cutoff, 1000);
  // The second group does not inherit the first group's opcodes.
  assert.equal(a4.sample, '../Samples/1st Violins/short a4.wav');
  assert.deepEqual([a4.lokey, a4.hikey, a4.keycenter, a4.seqPosition, a4.loopMode], [69, 69, 69, 2, 'one_shot']);
  assert.equal(a4.amp.attack, 0);
  assert.equal(a4.amp.release, 0.9);
});

function player(sfz: string, samples: Record<string, LoadedSample>): SfzPlayer {
  return new SfzPlayer(parseSfz(sfz), 'x.sfz', (p) => {
    const s = samples[p];
    if (!s) throw new Error(`missing ${p}`);
    return s;
  });
}

test('sampler: pitch, loop, one-shot, round robin, velocity layers, release trigger', () => {
  const a4: LoadedSample = { sampleRate: SR, channels: [sine(440, 0.5)] };
  const opts = { sampleRate: SR, rand: () => 0.5 };

  // An octave up plays twice as fast; a looped region lasts as long as the note.
  const looped = player('<region> sample=a4.wav pitch_keycenter=a4 loop_mode=loop_continuous loop_start=4800 loop_end=23999 ampeg_release=0.1', { 'a4.wav': a4 });
  const [up] = looped.render({ ...opts, midi: 81, velocity: 100, duration: 2 });
  assert.ok(Math.abs(freq(up, SR * 0.5, SR * 1.5) - 880) < 3);
  assert.ok(rms(up, SR * 1.8, SR * 1.9) > 0.1, 'still sounding at 1.8 s, longer than the 0.5 s sample');
  assert.ok(up.length <= SR * 2.11);
  // Loop length is a whole number of cycles here, so the loop seam is clean.
  let jump = 0;
  for (let i = SR; i < SR * 1.5; i++) jump = Math.max(jump, Math.abs(up[i] - up[i - 1]));
  assert.ok(jump < 0.08, `no click at the loop point (max step ${jump})`);

  // Different sample rate: pitch is still right.
  const a4at44: LoadedSample = { sampleRate: 44100, channels: [Float32Array.from({ length: 22050 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / 44100))] };
  const [same] = player('<region> sample=a.wav pitch_keycenter=a4', { 'a.wav': a4at44 }).render({ ...opts, midi: 69, velocity: 100, duration: 0.4 });
  assert.ok(Math.abs(freq(same, 2000, 16000) - 440) < 3);

  // one_shot plays the whole sample, whatever the duration.
  const [shot] = player('<region> sample=a4.wav pitch_keycenter=a4 loop_mode=one_shot', { 'a4.wav': a4 }).render({ ...opts, midi: 69, velocity: 100, duration: 0.05 });
  assert.ok(rms(shot, SR * 0.4, SR * 0.45) > 0.2);

  // Round robin alternates; velocity picks the layer.
  const lo: LoadedSample = { sampleRate: SR, channels: [sine(220, 0.3)] };
  const rr = player(
    `<group> seq_length=2 seq_position=1 <region> sample=a4.wav key=60 pitch_keycenter=69 pitch_keytrack=0
     <group> seq_length=2 seq_position=2 <region> sample=lo.wav key=60 pitch_keycenter=69 pitch_keytrack=0
     <group> <region> sample=a4.wav key=62 pitch_keytrack=0 lovel=64 hivel=127 amp_veltrack=0
     <region> sample=lo.wav key=62 pitch_keytrack=0 lovel=1 hivel=63 amp_veltrack=0`,
    { 'a4.wav': a4, 'lo.wav': lo },
  );
  const hit = () => freq(rr.render({ ...opts, midi: 60, velocity: 100, duration: 0.2 })[0], 1000, 9000);
  const seq = [hit(), hit(), hit()].map((f) => Math.round(f / 10) * 10);
  assert.deepEqual(seq, [440, 220, 440]);
  assert.ok(Math.abs(freq(rr.render({ ...opts, midi: 62, velocity: 110, duration: 0.2 })[0], 1000, 9000) - 440) < 5);
  assert.ok(Math.abs(freq(rr.render({ ...opts, midi: 62, velocity: 30, duration: 0.2 })[0], 1000, 9000) - 220) < 5);
  assert.deepEqual(rr.samplesFor(60, 100).sort(), ['a4.wav', 'lo.wav']);

  // A release-trigger region starts at note-off.
  const rel = player(
    `<region> sample=a4.wav key=69 ampeg_release=0.01
     <region> sample=lo.wav key=69 pitch_keycenter=57 trigger=release_key loop_mode=one_shot`,
    { 'a4.wav': a4, 'lo.wav': lo },
  );
  const [withRelease] = rel.render({ ...opts, midi: 69, velocity: 100, duration: 0.2 });
  assert.ok(Math.abs(freq(withRelease, 2000, 8000) - 440) < 5);
  // The 0.3 s release sample plays an octave up, so it lasts 0.15 s from note-off at 0.2 s.
  assert.ok(Math.abs(freq(withRelease, SR * 0.22, SR * 0.33) - 440) < 12, 'release sample sounds after note-off');
  assert.ok(rms(withRelease, SR * 0.22, SR * 0.33) > 0.2);
  const [noRelease] = player('<region> sample=a4.wav key=69 ampeg_release=0.01', { 'a4.wav': a4 }).render({ ...opts, midi: 69, velocity: 100, duration: 0.2 });
  assert.ok(noRelease.length < SR * 0.22);

  // A key just outside the map borrows the nearest region.
  const narrow = player('<region> sample=a4.wav lokey=60 hikey=62 pitch_keycenter=61', { 'a4.wav': a4 });
  assert.equal(narrow.regions(64, 100, 'attack').length, 1);
  assert.equal(narrow.regions(80, 100, 'attack').length, 0);
});

test('score: articulations, dynamic marks, dynamics curves, percussion names, bar:beat sections', () => {
  const base = { tempo: { bpm: 120 }, sections: [{ id: 'a', at: '1:1' }, { id: 'b', at: '3:1' }] };
  const score = parseScore({
    ...base,
    tracks: [
      {
        id: 'vln', instrument: 'violins', articulation: 'staccato',
        dynamics: [{ at: 'a', level: 'p' }, { at: 'b', level: 'ff' }],
        notes: [
   { at: '1:1', pitch: 'A4' },
   { at: '2:1', pitch: 'A4', articulation: 'tremolo' },
   { at: '3:1', pitch: 'A4', velocity: 1 },
        ],
 patterns: [{ in: ['b'], grid: '1/4', notes: 'D5 . . .', articulation: 'pizzicato' }],
      },
      { id: 'perc', instrument: 'percussion', notes: [{ at: 0, pitch: 'cymbals', velocity: 'ff' }, { at: 1, pitch: 'tamtam' }] },
      { id: 'timp', instrument: 'timpani', notes: [{ at: 0, pitch: 'D2', articulation: 'roll', duration: 1 }] },
    ],
  });
  assert.deepEqual(score.sections, [{ id: 'a', at: 0 }, { id: 'b', at: 4 }]);
  const c = compile(score);
  const vln = c.tracks[0].notes.slice().sort((x, y) => x.at - y.at || x.midi - y.midi);
  assert.deepEqual(vln.map((n) => n.articulation), ['staccato', 'tremolo', 'staccato', 'pizzicato']);
  // p = 0.33 at bar 1, halfway to ff (0.88) at bar 2, ff at bar 3 with an accent on top.
  assert.ok(Math.abs(vln[0].velocity - 0.33) < 1e-9);
  assert.ok(Math.abs(vln[1].velocity - 0.605) < 1e-9);
  assert.ok(Math.abs(vln[2].velocity - 1) < 1e-9);
  assert.deepEqual(c.tracks[1].notes.map((n) => [n.midi, n.velocity]), [[45, 0.88], [67, 0.8]]);
  assert.equal(c.tracks[2].notes[0].articulation, 'roll');
  assert.deepEqual(c.issues, []);

  const one = (track: object) => () => parseScore({ ...base, tracks: [{ id: 't', notes: [{ at: 0, pitch: 'A4' }], ...track }] });
  assert.throws(one({ instrument: 'violins', articulation: 'pizz' }), /did you mean "pizzicato"/);
  assert.throws(one({ instrument: 'oboes', articulation: 'pizzicato' }), /oboes has no articulation "pizzicato".*Known: sustain, staccato/);
  assert.throws(one({ instrument: 'piano', articulation: 'staccato' }), /articulation is for orchestral instruments/);
  assert.throws(one({ instrument: 'viola' }), /did you mean "violas"/);
  assert.throws(one({ instrument: 'violins', dynamics: 'loud' }), /dynamics/);
  assert.throws(one({ instrument: 'violins', dynamic: 'f' }), /did you mean "dynamics"/);
  assert.throws(
    () => compile(parseScore({ tracks: [{ id: 'p', instrument: 'percussion', notes: [{ at: 0, pitch: 'gong' }] }] })),
    /did you mean "tamtam"/,
  );
  assert.throws(() => parseScore({ sections: [{ id: 'a', at: '2:1' }], tracks: [] }), /needs a tempo/);

  // A score-level curve reaches orchestral tracks without their own.
  const shared = compile(parseScore({
    dynamics: 'pp',
    tracks: [
      { id: 'a', instrument: 'cellos', notes: [{ at: 0, pitch: 'C3' }] },
      { id: 'b', instrument: 'cellos', dynamics: 'f', notes: [{ at: 0, pitch: 'C3' }] },
      { id: 'c', instrument: 'piano', notes: [{ at: 0, pitch: 'C3' }] },
    ],
  }));
  assert.deepEqual(shared.tracks.map((t) => +t.notes[0].velocity.toFixed(2)), [0.2, 0.76, 0.8]);
});

test('a pattern that does not divide its section is reported', () => {
  const make = (notes: string) => compile(parseScore({
    tempo: { bpm: 120 }, duration: 16, sections: [{ id: 'a', at: 0 }, { id: 'b', at: 8 }],
    tracks: [{ id: 'm', instrument: 'piano', patterns: [{ in: ['a'], grid: '1/4', notes }] }],
  })).issues.map((i) => i.code);
  assert.deepEqual(make('C4 . E4 . G4 . E4 .'), []);
  assert.deepEqual(make('C4 . E4 . G4 . E4'), ['pattern-fit']);
});

/** A library on disk with sine-wave "violins" and "cellos", so rendering needs no network. */
function fakeLibrary(): SampleLibrary {
  const dir = mkdtempSync(join(tmpdir(), 'visualtone-lib-'));
  const put = (path: string, data: string | Buffer) => {
    const file = join(dir, ...path.split('/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  };
  const tone = (hz: number) => encodeWav(sine(hz, 1), sine(hz, 1), SR);
  put('Samples/tone-a4.wav', tone(440));
  put('Samples/tone-a2.wav', tone(110));
  const sus = (sample: string, center: string) =>
    `<group> loop_mode=loop_continuous loop_start=9600 loop_end=38399 ampeg_attack=0.05 ampeg_release=0.3\n<region> sample=../Samples/${sample} pitch_keycenter=${center}\n`;
  const short = (sample: string, center: string) => `<group> loop_mode=one_shot ampeg_sustain=0 ampeg_decay=0.3\n<region> sample=../Samples/${sample} pitch_keycenter=${center}\n`;
  const files: string[] = ['Samples/tone-a4.wav', 'Samples/tone-a2.wav'];
  for (const [name, sample, center] of [['violins', 'tone-a4.wav', 'a4'], ['cellos', 'tone-a2.wav', 'a2']] as const) {
    for (const [art, spec] of Object.entries(ORCHESTRA[name].sampled!.articulations)) {
      put(spec.sfz, art === 'staccato' || art === 'pizzicato' ? short(sample, center) : sus(sample, center));
      files.push(spec.sfz);
    }
  }
  put('index.json', JSON.stringify(files));
  return new SampleLibrary({ dir });
}

test('orchestral tracks render through the sample library, with dynamics and analysis', async () => {
  const lib = fakeLibrary();
  const score = parseScore({
    tempo: { bpm: 120 },
    sections: [{ id: 'quiet', at: '1:1' }, { id: 'loud', at: '3:1' }],
    tracks: [
      {
        id: 'vln', instrument: 'violins',
        dynamics: [{ at: 'quiet', level: 'pp' }, { at: 'loud', level: 'ff' }],
        notes: [{ at: '1:1', pitch: 'A4', duration: '4bar' }],
      },
      { id: 'vc', instrument: 'cellos', dynamics: 'mp', articulation: 'pizzicato', patterns: [{ grid: '1/4', notes: 'A2 . E3 .' }] },
    ],
  });
  assert.throws(() => render(score), /sampled instrument.*prepareSamples/);
  const got = await prepareSamples(score, lib);
  assert.equal(got.bytes, 0, 'everything is already on disk');
  assert.ok(got.files >= 2);

  const r = render(score, { samples: lib, envelopes: true });
  assert.ok(r.left.every(Number.isFinite));
  assert.deepEqual(render(score, { samples: lib }).left, r.left, 'deterministic');
  // Violins sit left of center, cellos right.
  const vlnOnly = render(parseScore({ ...score, tracks: [score.tracks[0]] } as never), { samples: lib });
  assert.ok(rms(vlnOnly.left) > rms(vlnOnly.right) * 1.2);
  // The held note swells with the curve: louder in the last bar than the first.
  const env = r.envelopes!.find((e) => e.id === 'vln')!.level;
  const at = (sec: number) => env[Math.round(sec * SR)];
  assert.ok(at(7) > at(1) * 4, `crescendo under a held note (${at(1)} → ${at(7)})`);

  const a = analyze(score, r);
  assert.deepEqual(a.timeline.map((t) => t.label), ['quiet', 'loud']);
  assert.ok(a.timeline[1].db > a.timeline[0].db + 3, `loud section is louder (${a.timeline.map((t) => t.db.toFixed(1))})`);
  assert.deepEqual(a.tracks.map((t) => [t.id, t.span]), [['vln', 'A4-A4'], ['vc', 'A2-E3']]);
  assert.ok(a.tracks.every((t) => t.levelDb > -60 && t.share > 0));
  assert.equal(a.tracks.reduce((s, t) => s + t.share, 0) >= 99, true);
  const text = formatAnalysis(a);
  assert.match(text, /timeline: quiet -?\d+dB \| loud -?\d+dB/);
  assert.match(text, /vln\s+violins\s+1 notes\s+A4-A4\s+-?\d+\s+-?\d+ /);
  const vln = a.tracks[0].bySegment as number[];
  assert.ok(vln[1] > vln[0] + 3, `violins are louder in the loud section (${vln})`);
});

test('catalog lists articulations and percussion hits', () => {
  const list = catalog();
  const violins = list.find((i) => i.name === 'violins')!;
  assert.deepEqual(violins.articulations, ['sustain', 'marcato', 'staccato', 'pizzicato', 'tremolo']);
  assert.equal(violins.range, 'G3-C7');
  assert.ok(list.find((i) => i.name === 'percussion')!.hits!.includes('cymbals'));
  assert.equal(list.find((i) => i.name === 'epiano')!.sampled, false);
});

test('MCP server: initialize, list tools, validate, error path', async () => {
  const cli = join(dirname(fileURLToPath(import.meta.url)), 'cli.js');
  const child = spawn(process.execPath, [cli, 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines: string[] = [];
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      lines.push(buf.slice(0, i));
      buf = buf.slice(i + 1);
    }
  });
  const send = (o: object) => child.stdin.write(JSON.stringify(o) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'validate', arguments: { score: { key: 'C major', tracks: [{ id: 'p', instrument: 'piano', notes: [{ at: 0, pitch: 'C#4' }] }] } } } });
  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'validate', arguments: { score: { tracks: [{ id: 'p', instrument: 'violin1', notes: [{ at: 0, pitch: 'C4' }] }] } } } });
  send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'guide', arguments: {} } });
  child.stdin.end();
  await new Promise((done) => child.on('close', done));
  const byId = new Map(lines.map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.equal(byId.size, 5, 'one reply per request, none for the notification');
  assert.equal(byId.get(1).result.serverInfo.name, 'visualtone');
  assert.deepEqual(byId.get(2).result.tools.map((t: { name: string }) => t.name), ['guide', 'instruments', 'validate', 'render']);
  assert.match(byId.get(3).result.content[0].text, /^ok: 1 tracks[\s\S]*out-of-key/);
  assert.equal(byId.get(4).result.isError, true);
  assert.match(byId.get(4).result.content[0].text, /did you mean "violins"/);
  assert.match(byId.get(5).result.content[0].text, /Writing a visualtone score/);
});
