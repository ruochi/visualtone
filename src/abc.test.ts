import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARRANGE_STYLES, compile, parseAbc, parseScore, render } from './index.js';

test('parseAbc parses key signatures, accidentals, chords, ties, triplets, broken rhythms, and repeats', () => {
  const parsed = parseAbc(
    `
M:4/4
L:1/8
Q:1/4=90
K:D
|: "Bm" B2 d2 f2 d2 | "G" g>f e2 d2 d2- | d2 (3fga [D2F2A2] z2 | "A" ^g2 =g2 e4 :|
`,
  );
  assert.equal(parsed.bpm, 90);
  assert.equal(parsed.key, 'D major');
  // Repeat expands 4 bars (16 beats) -> 8 bars = 32 quarter-note beats
  assert.ok(Math.abs(parsed.totalBeats - 32) < 1e-6, `expected 32 beats, got ${parsed.totalBeats}`);
  assert.equal(parsed.chords.length, 6); // 3 chords * 2 repeats
  assert.equal(parsed.chords[0].symbol, 'Bm');
  // In D major, f is F#5 (MIDI 78) and d is D5 (MIDI 74)
  assert.equal(parsed.notes[0].midi, 71); // B4
  assert.equal(parsed.notes[1].midi, 74); // D5
  assert.equal(parsed.notes[2].midi, 78); // F#5 (from K:D)
  // Tie merges d2- | d2 into 2.0 quarter-note beats (1.0 + 1.0)
  const tiedD = parsed.notes.find((n) => n.midi === 74 && Math.abs(n.durationBeats - 2.0) < 1e-6);
  assert.ok(tiedD, 'tie across barline merges note durations');
  // Explicit ^g (G#5 = 80) followed by =g (G5 = 79) in same bar
  assert.ok(parsed.notes.some((n) => n.midi === 80), '^g parses to G#5');
  assert.ok(parsed.notes.some((n) => n.midi === 79), '=g cancels sharp to G5');
});

test('ABC tracks align cleanly to video at/to seconds, humanize deterministically, and auto-arrange restrained backing tracks', () => {
  const score = parseScore({
    seed: 7,
    tempo: { bpm: 84, meter: '4/4' },
    key: 'D major',
    tracks: [
      {
        id: 'act1',
        instrument: 'felt-piano',
        arrange: 'documentary',
        at: 0,
        to: 8.5,
        abc: '|"Bm" B2 d f |"G" g3 f |"D" a2 f d |"A" e4 |',
      },
      {
        id: 'act2',
        instrument: 'felt-piano',
        arrange: 'minimal',
        at: 10.5,
        to: 16.0,
        abc: '|"D" d2 e f |"G" g2 e2 |"A" e4 |',
      },
      {
        id: 'fx-swell',
        instrument: 'cymbal-swell',
        notes: [{ at: 10.5, velocity: 0.72 }],
      },
      {
        id: 'fx-reveal',
        instrument: 'data-reveal',
        notes: [{ at: 15.0, velocity: 0.68 }],
      },
    ],
  });

  const compiled = compile(score);
  assert.deepEqual(compiled.issues, [], `expected 0 issues, got: ${compiled.issues.map((i) => i.message).join('; ')}`);

  // Companion tracks were automatically created for both arranged acts
  const ids = compiled.tracks.map((t) => t.id);
  assert.ok(ids.includes('act1__bass') && ids.includes('act1__bed'), `documentary backing tracks: ${ids.join(', ')}`);
  assert.ok(ids.includes('act2__bass'), `minimal backing track: ${ids.join(', ')}`);

  // Intentional silence gap between 8.5s and 10.5s has zero melody notes
  const act1Track = compiled.tracks.find((t) => t.id === 'act1')!;
  const act2Track = compiled.tracks.find((t) => t.id === 'act2')!;
  assert.ok(act1Track.notes.every((n) => n.at >= 0 && n.at + n.duration <= 8.5 + 1e-6));
  assert.ok(act2Track.notes.every((n) => n.at >= 10.5 - 1e-6 && n.at + n.duration <= 16.0 + 1e-6));

  // Humanize creates natural velocity variation (not flat)
  const vels = act1Track.notes.map((n) => n.velocity);
  assert.ok(Math.max(...vels) - Math.min(...vels) > 0.08, 'humanize produces natural velocity dynamics');

  // Render is finite and deterministic for the same seed
  const r1 = render(score);
  const r2 = render(score);
  assert.ok(r1.left.every(Number.isFinite) && r1.left.some((v) => Math.abs(v) > 0.01));
  assert.deepEqual(r1.left, r2.left);
});

test('all 6 arrange styles render cleanly even without inline chord annotations (auto chord inference)', () => {
  for (const style of ARRANGE_STYLES) {
    const score = parseScore({
      seed: 3,
      tempo: { bpm: 88 },
      key: 'D major',
      tracks: [
        {
          id: 'lead',
          instrument: 'felt-piano',
          arrange: style,
          at: 0,
          to: 5.0,
          abc: '| D2 F A | B2 A F | E2 F D | D4 |',
        },
      ],
    });
    const c = compile(score);
    assert.ok(c.tracks.length >= 2, `style ${style} generates at least one companion track`);
    const r = render(score);
    assert.ok(r.left.every(Number.isFinite) && r.left.some((v) => Math.abs(v) > 0.005), `style ${style} renders audio`);
  }
});
