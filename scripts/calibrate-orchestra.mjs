// Raw level of each orchestral instrument at mf (default articulation, three
// notes across its range), measured before the loudness match.
// Usage: node scripts/calibrate-orchestra.mjs [cacheDir]
import { ORCHESTRA, parseScore, prepareSamples, render, SampleLibrary } from '../dist/index.js';

const lib = new SampleLibrary({ dir: process.argv[2], concurrency: 24 });
const rows = [];
for (const [name, info] of Object.entries(ORCHESTRA)) {
  const [lo, hi] = info.range;
  const keys = info.sampled.hits ? [52, 57, 67] : [lo + Math.round((hi - lo) * 0.25), info.center, lo + Math.round((hi - lo) * 0.75)];
  const notes = keys.map((midi, i) => ({ at: i * 2, pitch: midi, duration: 1.5, velocity: 'mf' }));
  const score = parseScore({ duration: 6.5, tracks: [{ id: 't', instrument: name, space: 0, notes }] });
  await prepareSamples(score, lib);
  let db = 0;
  render(score, {
    samples: lib,
    processMaster: ([l, r]) => {
      // Mean square over the loudest 2 s windows of each note (onset to 1.5 s).
      let e = 0, n = 0;
      for (const at of [0, 2, 4]) for (let i = at * 48000; i < (at + 1.5) * 48000; i++) { e += l[i] ** 2 + r[i] ** 2; n += 2; }
      db = 10 * Math.log10(e / n);
    },
  });
  rows.push({ name, family: info.sampled.family, db, gain: info.gain });
  process.stdout.write('.');
}
console.log();
const ref = rows.find((r) => r.name === 'violins').db;
for (const r of rows) console.log(r.name.padEnd(14), r.family.padEnd(11), r.db.toFixed(1).padStart(7), 'dB  vs violins', (r.db - ref).toFixed(1).padStart(6), ' current gain', r.gain);
