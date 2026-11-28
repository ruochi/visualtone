// Renders single notes on every pitched orchestral instrument and articulation,
// detects the fundamental by autocorrelation, and reports notes that are more
// than 35 cents off or silent. Catches bad sample maps, wrong key centers and
// sample-rate mistakes without listening.
// Usage: node scripts/check-pitch.mjs [instrument ...]
import { ORCHESTRA, parseScore, prepareSamples, render, SampleLibrary, midiToName } from '../dist/index.js';

const lib = new SampleLibrary({ concurrency: 24 });
const only = process.argv.slice(2);

function detect(x, sr, expectHz) {
  // Search one octave either side of the expected pitch.
  const n = Math.min(x.length, Math.round(sr * 0.25));
  const minLag = Math.floor(sr / (expectHz * 2.1));
  const maxLag = Math.ceil(sr / (expectHz / 2.1));
  let best = 0, bestLag = 0;
  const corr = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0, a = 0, b = 0;
    for (let i = 0; i + lag < n; i++) { c += x[i] * x[i + lag]; a += x[i] ** 2; b += x[i + lag] ** 2; }
    const v = c / Math.sqrt(a * b + 1e-20);
    corr.push(v);
    if (v > best) { best = v; bestLag = lag; }
  }
  // Prefer the shortest lag within 5% of the best peak (avoids octave-down errors).
  for (let k = 1; k < corr.length - 1; k++) {
    if (corr[k] > best * 0.95 && corr[k] >= corr[k - 1] && corr[k] >= corr[k + 1]) { bestLag = minLag + k; best = corr[k]; break; }
  }
  const k = bestLag - minLag;
  let lag = bestLag;
  if (k > 0 && k < corr.length - 1) {
    const [y0, y1, y2] = [corr[k - 1], corr[k], corr[k + 1]];
    lag += (0.5 * (y0 - y2)) / (y0 - 2 * y1 + y2 || 1);
  }
  return { hz: sr / lag, clarity: best };
}

// Struck bars and tubes are inharmonic, so autocorrelation misreads them. For those,
// look for a strong partial where the pitch should be: the fundamental for bars,
// the octave for chimes (their strike tone is heard an octave under that partial).
const PARTIAL = { glockenspiel: 1, xylophone: 1, chimes: 2 };
function partialCents(x, sr, hz) {
  const n = x.length;
  const power = (f) => {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); re += x[i] * w * Math.cos((2 * Math.PI * f * i) / sr); im += x[i] * w * Math.sin((2 * Math.PI * f * i) / sr); }
    return re * re + im * im;
  };
  let best = 0, at = 0;
  for (let c = -100; c <= 100; c += 5) { const p = power(hz * 2 ** (c / 1200)); if (p > best) { best = p; at = c; } }
  return at;
}

let bad = 0, checked = 0;
for (const [name, info] of Object.entries(ORCHESTRA)) {
  if (only.length && !only.includes(name)) continue;
  if (info.sampled.hits) continue;
  const [lo, hi] = info.range;
  const keys = [...new Set([lo, lo + Math.round((hi - lo) * 0.2), info.center, lo + Math.round((hi - lo) * 0.7), hi])];
  for (const art of Object.keys(info.sampled.articulations)) {
    if (art.startsWith('roll')) continue;
    const notes = keys.map((midi, i) => ({ at: i * 3, pitch: midi, duration: 1.2, velocity: 'mf', articulation: art }));
    const score = parseScore({ duration: keys.length * 3, tracks: [{ id: 't', instrument: name, space: 0, pan: 0, notes }] });
    await prepareSamples(score, lib);
    let mono;
    render(score, { samples: lib, processMaster: ([l, r]) => { mono = l.map((v, i) => (v + r[i]) / 2); } });
    const row = [];
    keys.forEach((midi, i) => {
      const sr = 48000;
      const short = ['staccato', 'pizzicato', 'spiccato', 'hit'].includes(art);
      const from = Math.round((i * 3 + (short ? 0.03 : 0.45)) * sr);
      const seg = mono.subarray(from, from + Math.round(0.25 * sr));
      let e = 0; for (const v of seg) e += v * v;
      const db = 10 * Math.log10(e / seg.length + 1e-12);
      const expect = 440 * 2 ** ((midi - 69) / 12);
      let cents, clarity = 1;
      if (PARTIAL[name]) cents = partialCents(seg, sr, expect * PARTIAL[name]);
      else if (name === 'timpani') cents = 0; // drum modes are not harmonic; level only
      else { const d = detect(seg, sr, expect); clarity = d.clarity; cents = 1200 * Math.log2(d.hz / expect); }
      checked++;
      const silent = db < -60;
      const off = !silent && clarity > 0.5 && Math.abs(cents) > 35;
      if (silent || off) { bad++; row.push(`${midiToName(midi)} ${silent ? 'SILENT' : `${cents.toFixed(0)}c`}`); }
    });
    console.log(`${name.padEnd(13)} ${art.padEnd(10)} ${row.length ? 'BAD: ' + row.join(', ') : 'ok'}`);
  }
}
console.log(`${checked} notes checked, ${bad} bad`);
process.exit(bad ? 1 : 0);
