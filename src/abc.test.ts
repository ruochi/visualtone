import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARRANGE_STYLES, compile, hall, parseAbc, parseScore, render } from './index.js';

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
    assert.deepEqual(c.issues, [], `style ${style} has zero compiler issues`);
    const r = render(score);
    assert.ok(r.left.every(Number.isFinite) && r.left.some((v) => Math.abs(v) > 0.005), `style ${style} renders audio`);
  }
});

test('Viterbi functional harmony infers dominant cadences on naked minor ABC and keeps lead in foreground', () => {
  const score = parseScore({
    seed: 42,
    tempo: { bpm: 88, meter: '4/4' },
    key: 'D minor',
    tracks: [
      {
        id: 'theme',
        instrument: 'felt-piano',
        arrange: 'cinematic',
        at: 0,
        to: 22.5,
        abc: 'L:1/8\n| D2 A2 d3 e | f2 e d A4 | G2 d2 g2 f e | ^c4 z4 |\n| d2 f2 a2 g f | e3 d c2 A2 | _B2 d2 e2 ^c2 | d4 z4 |',
      },
    ],
  });
  const c = compile(score);
  assert.deepEqual(c.issues, [], `expected zero issues on naked D-minor cinematic ensemble: ${JSON.stringify(c.issues)}`);
  assert.ok(c.tracks.length >= 5, `cinematic arrangement expands full multi-section ensemble (${c.tracks.length} tracks)`);

  // Bar 4 (^c4 half-cadence, ~8.18s) should resolve bass to dominant A (pitch class 9), and Bar 8 (d4, ~19.1s) to tonic D (pitch class 2)
  const bass = c.tracks.find((t) => t.id === 'theme__bass')!;
  const bar4Bass = bass.notes.find((n) => n.at >= 8.0 && n.at <= 8.6);
  const bar8Bass = bass.notes.find((n) => n.at >= 18.8 && n.at <= 19.5);
  assert.ok(bar4Bass && bar4Bass.midi % 12 === 9, `bar 4 half-cadence lands on dominant A bass (got ${bar4Bass?.midi})`);
  assert.ok(bar8Bass && bar8Bass.midi % 12 === 2, `bar 8 authentic cadence lands on tonic D bass (got ${bar8Bass?.midi})`);

  // Render with envelopes and verify lead track is loudest foreground voice
  const r = render(score, { envelopes: true });
  const energyOf = (id: string) => {
    const env = r.envelopes!.find((e) => e.id === id)!.level;
    let sq = 0;
    for (let i = 0; i < env.length; i++) sq += env[i] * env[i];
    return sq;
  };
  const leadE = energyOf('theme');
  for (const t of c.tracks) {
    if (t.id === 'theme') continue;
    assert.ok(leadE > energyOf(t.id), `lead track "theme" leads companion "${t.id}"`);
  }
});

test('true-stereo 3D shoebox hall preserves Left vs Right stage placement instead of collapsing to mono', () => {
  const sr = 48000;
  const n = sr;
  const inL = new Float32Array(n);
  const inR = new Float32Array(n);
  // Short burst panned hard Left
  for (let i = 0; i < 400; i++) inL[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * Math.exp(-i / 120);
  const [wetL, wetR] = hall(inL, inR, sr, { decay: 2.0, predelay: 0.02 });
  // Early reflection window (20ms..55ms) must carry significantly more energy on Left than Right, while tail spreads to stereo
  let erL = 0;
  let erR = 0;
  for (let i = Math.floor(0.02 * sr); i < Math.floor(0.055 * sr); i++) {
    erL += wetL[i] * wetL[i];
    erR += wetR[i] * wetR[i];
  }
  assert.ok(erL > erR * 1.35, `left-stage source excites stronger left-wall early reflections (${erL.toExponential(2)} vs ${erR.toExponential(2)})`);
  assert.ok(erR > 1e-8, 'cross-stage reflections reach right channel naturally');
});

test('multi-track acoustic 3D Spaced-AB + Transaural Concert Stage projects out-of-speaker Side energy while keeping <110 Hz bass phase-coherent and mono-safe', () => {
  const score = parseScore({
    seed: 19,
    tempo: { bpm: 72, meter: '4/4' },
    key: 'G major',
    tracks: [
      {
        id: 'bass-foundation',
        instrument: 'upright-bass',
        pan: 0.14,
        space: 0.30,
        notes: [
          { at: '1:1', pitch: 'G1', duration: '1bar', velocity: 0.78 },
          { at: '2:1', pitch: 'A1', duration: '1bar', velocity: 0.76 },
          { at: '3:1', pitch: 'D2', duration: '1bar', velocity: 0.80 },
          { at: '4:1', pitch: 'G1', duration: '1bar', velocity: 0.78 },
        ],
      },
      {
        id: 'piano-left',
        instrument: 'felt-piano',
        pan: -0.28,
        space: 0.44,
        chords: [{ progression: 'G Am7 D7 G', per: '1bar', style: 'fingerpick', register: 'G3' }],
      },
      {
        id: 'melody-right',
        instrument: 'piano',
        pan: 0.26,
        space: 0.44,
        notes: [
          { at: '1:1', pitch: 'G4', duration: '1/2', velocity: 0.75 },
          { at: '1:3', pitch: 'F#4', duration: '1/2', velocity: 0.72 },
          { at: '2:1', pitch: 'E4', duration: '1/1', velocity: 0.78 },
        ],
      },
    ],
  });
  const { left, right, sampleRate: sr } = render(score);
  assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite));

  const makeLp95 = () => {
    const w0 = (2 * Math.PI * 95) / sr;
    const cw = Math.cos(w0);
    const alpha = Math.sin(w0) / Math.SQRT2;
    const a0 = 1 + alpha;
    const b0 = ((1 - cw) * 0.5) / a0;
    const b1 = (1 - cw) / a0;
    const a1 = (-2 * cw) / a0;
    const a2 = (1 - alpha) / a0;
    let z1 = 0, z2 = 0;
    return (x: number) => {
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b0 * x - a2 * y;
      return y;
    };
  };
  const lpL1 = makeLp95(), lpL2 = makeLp95();
  const lpR1 = makeLp95(), lpR2 = makeLp95();
  const hp280A = Math.exp((-2 * Math.PI * 280) / sr);
  const lp3200A = 1 - Math.exp((-2 * Math.PI * 3200) / sr);
  let hpPrevInL = 0, hpOutL = 0, bpL = 0;
  let hpPrevInR = 0, hpOutR = 0, bpR = 0;
  let lowLL = 0, lowRR = 0, lowLR = 0;
  let midEnergy = 0, sideEnergy = 0, monoEnergy = 0;

  for (let i = 0; i < left.length; i++) {
    const xl = left[i];
    const xr = right[i];
    const bl = lpL2(lpL1(xl));
    const br = lpR2(lpR1(xr));
    lowLL += bl * bl;
    lowRR += br * br;
    lowLR += bl * br;

    hpOutL = hp280A * (hpOutL + xl - hpPrevInL);
    hpPrevInL = xl;
    bpL += lp3200A * (hpOutL - bpL);

    hpOutR = hp280A * (hpOutR + xr - hpPrevInR);
    hpPrevInR = xr;
    bpR += lp3200A * (hpOutR - bpR);

    const m = 0.5 * (bpL + bpR);
    const s = 0.5 * (bpL - bpR);
    midEnergy += m * m;
    sideEnergy += s * s;
    const mono = 0.5 * (xl + xr);
    monoEnergy += mono * mono;
  }

  const lowCorr = lowLR / Math.sqrt(Math.max(1e-12, lowLL * lowRR));
  const sideOverMidDb = 10 * Math.log10(Math.max(1e-12, sideEnergy) / Math.max(1e-12, midEnergy));
  const monoRms = Math.sqrt(monoEnergy / left.length);

  assert.ok(lowCorr > 0.88, `low bass (<110 Hz) stays phase-coherent in center (corr=${lowCorr.toFixed(3)})`);
  assert.ok(sideOverMidDb > 1.5, `280-3200 Hz transaural stage projects strong Side surround field (${sideOverMidDb.toFixed(2)} dB)`);
  assert.ok(monoRms > 0.015, `mono downmix remains healthy and uncancelled (monoRms=${monoRms.toFixed(4)})`);
});

test('3D Binaural SFX fly-by (whoosh), 360 rain surround, and punch-preserving 3D Electronic Stage project wide Side fields while locking <95 Hz kick/sub punch', () => {
  // 1. 3D Fly-By Whoosh sweeps Left -> Right across time and projects wide transaural Side energy (unlike legacy mono L===R)
  const sfxScore = parseScore({
    seed: 11,
    sampleRate: 48000,
    duration: 2.2,
    tracks: [
      { id: 'fx-fly', role: 'sfx', space: 0, sfx: [{ type: 'whoosh', at: 1.0, duration: 0.8, size: 1.0 }] },
    ],
  });
  const { left: wL, right: wR, sampleRate: sr } = render(sfxScore);
  const s0 = Math.round(0.62 * sr), s1 = Math.round(0.86 * sr), s2 = Math.round(1.14 * sr), s3 = Math.round(1.38 * sr);
  let earlyL = 0, earlyR = 0, lateL = 0, lateR = 0, wMid = 0, wSide = 0;
  for (let i = s0; i < s1; i++) { earlyL += wL[i] * wL[i]; earlyR += wR[i] * wR[i]; }
  for (let i = s2; i < s3; i++) { lateL += wL[i] * wL[i]; lateR += wR[i] * wR[i]; }
  let wingMid = 0, wingSide = 0;
  for (let i = s0; i < s1; i++) {
    const m = 0.5 * (wL[i] + wR[i]), s = 0.5 * (wL[i] - wR[i]);
    wingMid += m * m; wingSide += s * s;
  }
  for (let i = s2; i < s3; i++) {
    const m = 0.5 * (wL[i] + wR[i]), s = 0.5 * (wL[i] - wR[i]);
    wingMid += m * m; wingSide += s * s;
  }
  assert.ok(earlyL > earlyR * 1.35, `whoosh approaches from Left (${earlyL.toExponential(2)} > ${earlyR.toExponential(2)})`);
  assert.ok(lateR > lateL * 1.35, `whoosh recedes to Right (${lateR.toExponential(2)} > ${lateL.toExponential(2)})`);
  assert.ok(wingSide > wingMid * 0.45, `3D whoosh wings project strong out-of-speaker Side energy (wing Side/Mid=${(10 * Math.log10(wingSide / wingMid)).toFixed(2)} dB)`);

  // 2. 360-degree Rain procedural nature voice wraps outside speakers
  const rainRes = render(parseScore({
    seed: 12,
    sampleRate: 48000,
    duration: 1.8,
    tracks: [{ id: 'rain', instrument: 'rain', space: 0, notes: [{ at: 0, duration: 1.4, velocity: 0.8 }] }],
  }));
  let rMid = 0, rSide = 0;
  for (let i = 0; i < rainRes.left.length; i++) {
    const m = 0.5 * (rainRes.left[i] + rainRes.right[i]), s = 0.5 * (rainRes.left[i] - rainRes.right[i]);
    rMid += m * m; rSide += s * s;
  }
  assert.ok(rSide > rMid * 1.1, `rain wraps in 360 transaural surround (Side/Mid=${(10 * Math.log10(rSide / rMid)).toFixed(2)} dB)`);

  // 3. Multi-track Pure Electronic Synthwave/EDM mix locks <95 Hz kick/synth-bass in center while detaching synths in 3D
  const elecRes = render(parseScore({
    seed: 29,
    sampleRate: 48000,
    tempo: { bpm: 118, meter: '4/4' },
    key: 'A minor',
    duration: 4.1,
    tracks: [
      { id: 'drums', instrument: 'drums', patterns: [{ grid: '1/8', steps: { kick: 'X...X...', snare: '..X...X.', hat: 'xxxxxxxx' } }] },
      { id: 'bass', instrument: 'synth-bass', notes: [{ at: '1:1', pitch: 'A1', duration: '1bar', velocity: 0.9 }, { at: '2:1', pitch: 'F1', duration: '1bar', velocity: 0.9 }] },
      { id: 'saw', instrument: 'supersaw', pan: -0.32, space: 0.36, chords: [{ progression: 'Am F', per: '1bar', style: 'pad', register: 'A3' }] },
      { id: 'arp', instrument: 'arp-pluck', pan: 0.34, space: 0.38, chords: [{ progression: 'Am F', per: '1bar', style: 'fingerpick', register: 'A4' }] },
    ],
  }));
  const makeLp95 = () => {
    const w0 = (2 * Math.PI * 95) / sr;
    const cw = Math.cos(w0), alpha = Math.sin(w0) / Math.SQRT2, a0 = 1 + alpha;
    const b0 = ((1 - cw) * 0.5) / a0, b1 = (1 - cw) / a0, a1 = (-2 * cw) / a0, a2 = (1 - alpha) / a0;
    let z1 = 0, z2 = 0;
    return (x: number) => { const y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b0 * x - a2 * y; return y; };
  };
  const l1 = makeLp95(), l2 = makeLp95(), r1 = makeLp95(), r2 = makeLp95();
  const hp300 = Math.exp((-2 * Math.PI * 300) / sr), lp3600 = 1 - Math.exp((-2 * Math.PI * 3600) / sr);
  let hInL = 0, hOutL = 0, bL = 0, hInR = 0, hOutR = 0, bR = 0;
  let subLL = 0, subRR = 0, subLR = 0, eMid = 0, eSide = 0;
  for (let i = 0; i < elecRes.left.length; i++) {
    const xl = elecRes.left[i], xr = elecRes.right[i];
    const bl = l2(l1(xl)), br = r2(r1(xr));
    subLL += bl * bl; subRR += br * br; subLR += bl * br;
    hOutL = hp300 * (hOutL + xl - hInL); hInL = xl; bL += lp3600 * (hOutL - bL);
    hOutR = hp300 * (hOutR + xr - hInR); hInR = xr; bR += lp3600 * (hOutR - bR);
    const m = 0.5 * (bL + bR), s = 0.5 * (bL - bR);
    eMid += m * m; eSide += s * s;
  }
  const subCorr = subLR / Math.sqrt(Math.max(1e-12, subLL * subRR));
  const eSideMidDb = 10 * Math.log10(Math.max(1e-12, eSide) / Math.max(1e-12, eMid));
  assert.ok(subCorr > 0.90, `electronic kick & sub-bass (<95 Hz) stay punch-locked in center (corr=${subCorr.toFixed(3)})`);
  assert.ok(eSideMidDb > 0.8, `300-3600 Hz electronic synths project wide 3D surround (${eSideMidDb.toFixed(2)} dB)`);
});
