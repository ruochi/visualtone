import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  DRUM_KITS,
  DRUM_NAMES,
  ELECTRONIC_VOICES,
  GROOVE_NAMES,
  INSTRUMENT_NAMES,
  INSTRUMENTS,
  PALETTES,
  VOICE_FAMILIES,
  analyze,
  catalog,
  chokeAfter,
  compile,
  findPalettes,
  midiToName,
  parseScore,
  registerVoice,
  render,
  rustCore,
} from './index.js';

const corr = (l: Float32Array, r: Float32Array) => {
  let lr = 0, ll = 0, rr = 0;
  for (let i = 0; i < l.length; i++) { lr += l[i] * r[i]; ll += l[i] ** 2; rr += r[i] ** 2; }
  return lr / Math.sqrt(ll * rr);
};

test('prebuilt Rust core renders all 22 Lite voices and all 3 12-piece drum kits with hat choke', () => {
  assert.equal(ELECTRONIC_VOICES.length, 22);
  assert.equal(DRUM_KITS.length, 3);

  const pad = render(parseScore({ seed: 2, tracks: [{ id: 'pad', instrument: 'pad', notes: [{ at: 0, pitch: 'C4', duration: 1 }] }] }));
  assert.ok(corr(pad.left, pad.right) < 0.85, `pad stereo width corr=${corr(pad.left, pad.right).toFixed(3)}`);

  for (const [a, b, pitch] of [
    ['bass', 'upright-bass', 'E2'],
    ['synth-bass', 'acid-bass', 'C2'],
    ['piano', 'felt-piano', 'C4'],
    ['epiano', 'fm-epiano', 'C4'],
    ['pluck', 'acoustic-guitar', 'G3'],
    ['pad', 'supersaw', 'C4'],
    ['bell', 'marimba', 'C5'],
  ] as const) {
    const ra = render(parseScore({ seed: 2, tracks: [{ id: 'a', instrument: a, notes: [{ at: 0, pitch, duration: 0.5 }] }] }));
    const rb = render(parseScore({ seed: 2, tracks: [{ id: 'b', instrument: b, notes: [{ at: 0, pitch, duration: 0.5 }] }] }));
    assert.ok(ra.left.some((v, i) => v !== rb.left[i]), `${a} vs ${b} are distinct models`);
  }

  for (const v of ELECTRONIC_VOICES) {
    const r = render(parseScore({ seed: 2, tracks: [{ id: v, instrument: v, notes: [{ at: 0, pitch: midiToName(INSTRUMENTS[v].center), duration: 0.35 }] }] }));
    assert.ok(r.left.every(Number.isFinite));
  }

  const kitBuffers: Float32Array[] = [];
  for (const kit of DRUM_KITS) {
    const r = render(parseScore({
      seed: 2,
      tracks: [{ id: 'd', instrument: kit, notes: DRUM_NAMES.map((pitch, i) => ({ at: i * 0.18, pitch })) }],
    }));
    assert.ok(r.left.every(Number.isFinite), `${kit} renders finite audio`);
    kitBuffers.push(r.left);
  }
  assert.ok(kitBuffers[0].some((v, i) => v !== kitBuffers[1][i]), 'drums vs acoustic-drums are distinct');
  assert.ok(kitBuffers[1].some((v, i) => v !== kitBuffers[2][i]), 'acoustic-drums vs hand-perc are distinct');

  const hatScore = parseScore({ seed: 2, tracks: [{ id: 'd', instrument: 'acoustic-drums', notes: [{ at: 0, pitch: 'openhat' }, { at: 0.25, pitch: 'hat' }] }] });
  const notes = compile(hatScore).tracks[0].notes;
  assert.ok(Math.abs(chokeAfter(notes[0], notes)! - 0.25) < 1e-9);
});

test('orchestral & Studio tracks validate cleanly in schema, and require visualtonestudio when rendered standalone in Lite', () => {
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
      { id: 'sax', instrument: 'tenor-sax', notes: [{ at: 0, pitch: 'Bb3', articulation: 'staccato' }] },
      { id: 'zither', instrument: 'guzheng', notes: [{ at: 0, pitch: 'G4' }] },
    ],
  });
  const c = compile(score);
  const vln = c.tracks[0].notes.slice().sort((x, y) => x.at - y.at || x.midi - y.midi);
  assert.deepEqual(vln.map((n) => n.articulation), ['staccato', 'tremolo', 'staccato', 'pizzicato']);
  if (rustCore.studioLoaded) {
    const r = render(score);
    assert.ok(r.left.every(Number.isFinite) && r.left.some((v) => Math.abs(v) > 0.01), 'native Rust core renders all orchestral & Studio tracks');
  } else {
    assert.throws(() => render(score), /requires the native Rust binary/);
  }

  const one = (track: object) => () => parseScore({ ...base, tracks: [{ id: 't', notes: [{ at: 0, pitch: 'A4' }], ...track }] });
  assert.throws(one({ instrument: 'violins', articulation: 'pizz' }), /did you mean "pizzicato"/);
  assert.throws(one({ instrument: 'oboes', articulation: 'pizzicato' }), /oboes has no articulation "pizzicato".*Known: sustain, staccato/);
  assert.throws(one({ instrument: 'piano', articulation: 'staccato' }), /articulation is for orchestral instruments/);
  assert.throws(one({ instrument: 'viola' }), /did you mean "violas"/);
});

test('a pattern that does not divide its section is reported', () => {
  const make = (notes: string) => compile(parseScore({
    tempo: { bpm: 120 }, duration: 16, sections: [{ id: 'a', at: 0 }, { id: 'b', at: 8 }],
    tracks: [{ id: 'm', instrument: 'piano', patterns: [{ in: ['a'], grid: '1/4', notes }] }],
  })).issues.map((i) => i.code);
  assert.deepEqual(make('C4 . E4 . G4 . E4 .'), []);
  assert.deepEqual(make('C4 . E4 . G4 . E4'), ['pattern-fit']);
});

test('catalog exposes 118 flat voices (61 Lite + 57 Studio) across 8 mutually-exclusive families and filters cleanly by query, family, tier, role, genre, and group', () => {
  const all = catalog();
  assert.equal(all.length, 118);
  assert.equal(catalog({ tier: 'lite' }).length, 61);
  assert.equal(catalog({ tier: 'studio' }).length, 57);

  const familySet = new Set<string>(VOICE_FAMILIES);
  assert.equal(familySet.size, 8);
  for (const entry of all) {
    assert.ok(familySet.has(entry.family), `${entry.name} has valid family ${entry.family}`);
  }

  const waterMatches = catalog({ query: 'water' }).map((i) => i.name);
  assert.ok(waterMatches.includes('water-drop') && waterMatches.includes('liquid-glass') && waterMatches.includes('ripple') && waterMatches.includes('stream'));

  const fxVoices = catalog({ family: 'fx' });
  assert.equal(fxVoices.length, 34);
  assert.ok(fxVoices.every((v) => v.unpitched === true));
  assert.ok(fxVoices.some((v) => v.name === 'rain') && fxVoices.some((v) => v.name === 'whoosh'));

  const jazzLeads = catalog({ role: 'lead', genre: 'jazz' }).map((i) => i.name);
  assert.ok(jazzLeads.includes('tenor-sax') && jazzLeads.includes('muted-trumpet'));

  const worldInsts = catalog({ group: 'world' }).map((i) => i.name);
  assert.ok(worldInsts.includes('guzheng') && worldInsts.includes('kalimba') && worldInsts.includes('pan-flute'));

  const violins = all.find((i) => i.name === 'violins')!;
  assert.equal(violins.tier, 'studio');
  assert.equal(violins.family, 'strings');
  assert.deepEqual(violins.articulations, ['sustain', 'marcato', 'staccato', 'pizzicato', 'tremolo']);
  assert.equal(violins.range, 'G3-C7');
  assert.ok(all.find((i) => i.name === 'percussion')!.hits!.includes('cymbals'));
  const epiano = all.find((i) => i.name === 'epiano')!;
  assert.equal(epiano.tier, 'lite');
  assert.equal(epiano.sampled, false);
});

test('flat procedural liquid/nature/FX voices render without pitch, keep legacy sfx compatible, and support registerVoice()', () => {
  const flatScore = parseScore({
    tempo: { bpm: 112 },
    key: 'G major',
    tracks: [
      { id: 'glass', instrument: 'liquid-glass', chords: [{ progression: 'Gmaj7 D6', per: '1bar', style: 'pad', register: 'G4' }] },
      { id: 'drop', instrument: 'water-drop', notes: [{ at: '1:1', pitch: 'G5', duration: '1/4' }, { at: '1:3', pitch: 'D5', duration: '1/4' }] },
      { id: 'rip', instrument: 'ripple', notes: [{ at: '1:1', duration: 0.6, velocity: 0.7 }] },
      { id: 'rain', instrument: 'rain', notes: [{ at: '1:1', duration: 1.5, velocity: 0.5 }] },
      { id: 'whoosh', instrument: 'whoosh', notes: [{ at: '2:1', velocity: 0.8 }] },
      { id: 'legacy', role: 'sfx', sfx: [{ type: 'chime', at: '1:2', size: 0.5 }] },
    ],
  });
  const compiled = compile(flatScore);
  assert.deepEqual(compiled.issues, [], 'flat liquid/nature/FX tracks trigger zero out-of-key/out-of-range issues');
  const rendered = render(flatScore);
  assert.ok(rendered.left.every(Number.isFinite));
  assert.ok(rendered.left.some((v) => Math.abs(v) > 0.01));

  assert.throws(
    () => compile(parseScore({ tracks: [{ id: 'p', instrument: 'piano', notes: [{ at: 0 }] }] })),
    /missing "pitch"/,
  );

  registerVoice('test-spark', {
    info: {
      kind: 'procedural',
      family: 'fx',
      unpitched: true,
      tags: ['spark', 'plugin-test'],
      description: 'Test custom plugin spark voice',
      range: [48, 84],
      center: 60,
      gain: -2,
      pan: 0,
      space: 0.2,
      vocalDip: 0,
      tail: 0.3,
      roles: ['texture'],
      genres: ['sfx'],
    },
    create: () => ({
      renderNote: (note, _midi, ctx) => {
        const n = Math.max(128, Math.round(note.duration * ctx.sampleRate));
        const out = new Float32Array(n);
        for (let i = 0; i < n; i++) out[i] = Math.sin((2 * Math.PI * 880 * i) / ctx.sampleRate) * Math.exp((-6 * i) / n) * note.velocity * 0.4;
        return out;
      },
    }),
  });
  assert.ok(INSTRUMENT_NAMES.includes('test-spark'));
  assert.ok(catalog({ query: 'plugin-test' }).some((e) => e.name === 'test-spark'));
  const customRender = render(parseScore({ tracks: [{ id: 'sp', instrument: 'test-spark', notes: [{ at: 0, duration: 0.2 }] }] }));
  assert.ok(customRender.left.every(Number.isFinite) && customRender.left.some((v) => Math.abs(v) > 0.01));
});

test('zero-knob AI composition helpers: palettes, fingerpick, offbeat, grooves, and mid-crowding diagnosis', () => {
  assert.equal(PALETTES.length, 13);
  const litePalettes = findPalettes({ tier: 'lite' });
  assert.equal(litePalettes.length, 13);
  for (const p of litePalettes) {
    const parsed = parseScore(p.starter);
    const compiled = compile(parsed);
    assert.deepEqual(compiled.issues, [], `palette ${p.id} (lite) has zero musical issues`);
    const rendered = render(parsed);
    assert.ok(rendered.left.every(Number.isFinite), `palette ${p.id} (lite) renders cleanly`);
  }

  for (const g of GROOVE_NAMES) {
    const s = parseScore({
      tempo: { bpm: 110, meter: g === 'waltz-brush' ? '3/4' : '4/4' },
      tracks: [{ id: 'd', instrument: 'acoustic-drums', patterns: [{ groove: g }] }],
    });
    const c = compile(s);
    assert.ok(c.tracks[0].notes.length >= 4, `groove ${g} expands drum hits`);
  }

  const pickAndSkank = parseScore({
    tempo: { bpm: 100 },
    tracks: [
      { id: 'fp', instrument: 'acoustic-guitar', chords: [{ progression: 'G Cadd9', per: '1bar', style: 'fingerpick', register: 'G3' }] },
      { id: 'ob', instrument: 'clavinet', chords: [{ progression: 'G Cadd9', per: '1bar', style: 'offbeat', register: 'G4' }] },
    ],
  });
  const cPick = compile(pickAndSkank);
  assert.equal(cPick.tracks[0].notes.length, 16, '2 bars of 1/8 fingerpicking = 16 notes');
  assert.ok(cPick.tracks[1].notes.length >= 24, '2 bars of 4/4 offbeat chords');

  // Verify mid-crowding coaching triggers when 4 tracks crowd C4 simultaneously
  const crowdedScore = parseScore({
    tempo: { bpm: 100 },
    sections: [{ id: 'dense', at: '1:1' }],
    tracks: [
      { id: 't1', instrument: 'piano', chords: [{ progression: 'C Am F G', per: '1bar', style: 'block', register: 'C4' }] },
      { id: 't2', instrument: 'epiano', chords: [{ progression: 'C Am F G', per: '1bar', style: 'block', register: 'C4' }] },
      { id: 't3', instrument: 'organ', chords: [{ progression: 'C Am F G', per: '1bar', style: 'pad', register: 'C4' }] },
      { id: 't4', instrument: 'acoustic-guitar', chords: [{ progression: 'C Am F G', per: '1bar', style: 'strum', register: 'C4' }] },
    ],
  });
  const crowdedRender = render(crowdedScore, { envelopes: true });
  const analysis = analyze(crowdedScore, crowdedRender);
  assert.ok(analysis.notes.some((n) => n.includes('mid-crowding')), `expected mid-crowding hint, got: ${analysis.notes.join('; ')}`);

  // Verify off-grid-chords + no-melody coaching triggers on speech-synced chord-only beds
  const speechSyncedScore = parseScore({
    tempo: { bpm: 84 },
    key: 'D major',
    sections: [
      { id: 's1', at: 0 },
      { id: 's2', at: 5.31 },
      { id: 's3', at: 10.94 },
      { id: 's4', at: 16.42 },
      { id: 's5', at: 21.87 },
    ],
    duration: 24,
    tracks: [
      {
        id: 'pad',
        instrument: 'pad',
        chords: [
          { in: ['s1'], progression: 'Bm', style: 'pad', register: 'D3' },
          { in: ['s2'], progression: 'Gmaj7', style: 'pad', register: 'D3' },
          { in: ['s3'], progression: 'Dadd9', style: 'pad', register: 'D3' },
          { in: ['s4'], progression: 'A', style: 'pad', register: 'D3' },
          { in: ['s5'], progression: 'Bm7', style: 'pad', register: 'D3' },
        ],
      },
      {
        id: 'arp',
        instrument: 'felt-piano',
        chords: [
          { in: ['s1', 's2', 's3', 's4', 's5'], progression: 'Bm Gmaj7 Dadd9 A', per: '1bar', style: 'arp-up', register: 'D5' },
        ],
      },
    ],
  });
  const speechRender = render(speechSyncedScore, { envelopes: true });
  const speechAnalysis = analyze(speechSyncedScore, speechRender);
  assert.ok(speechAnalysis.notes.some((n) => n.includes('off-grid-chords')), `expected off-grid-chords hint, got: ${speechAnalysis.notes.join('; ')}`);
  assert.ok(speechAnalysis.notes.some((n) => n.includes('no-melody')), `expected no-melody hint, got: ${speechAnalysis.notes.join('; ')}`);
});

test('MCP server: initialize, list 5 tools, palette, filtered instruments, validate, error path', async () => {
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
  send({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'palette', arguments: { genre: 'lofi' } } });
  send({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'instruments', arguments: { tier: 'lite', role: 'bass' } } });
  send({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'instruments', arguments: { query: 'water' } } });
  child.stdin.end();
  await new Promise((done) => child.on('close', done));
  const byId = new Map(lines.map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.equal(byId.size, 8);
  assert.equal(byId.get(1).result.serverInfo.name, 'visualtone');
  assert.deepEqual(byId.get(2).result.tools.map((t: { name: string }) => t.name), ['guide', 'palette', 'instruments', 'validate', 'render']);
  assert.match(byId.get(3).result.content[0].text, /^ok: 1 tracks[\s\S]*out-of-key/);
  assert.equal(byId.get(4).result.isError, true);
  assert.match(byId.get(4).result.content[0].text, /did you mean "violins"/);
  assert.match(byId.get(5).result.content[0].text, /Writing a visualtone score/);
  assert.match(byId.get(6).result.content[0].text, /Palette: lofi-chill/);
  const liteBass = JSON.parse(byId.get(7).result.content[0].text) as Array<{ name: string }>;
  assert.equal(liteBass.length, 6);
  assert.ok(liteBass.some((x) => x.name === 'upright-bass'));
  const waterVoices = JSON.parse(byId.get(8).result.content[0].text) as Array<{ name: string }>;
  assert.ok(waterVoices.some((x) => x.name === 'water-drop') && waterVoices.some((x) => x.name === 'ripple'));
});
