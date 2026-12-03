/**
 * What a model "hears" after a render: numbers AND prescriptive coaching hints
 * it can act on immediately. Loudness over time, each track's level in the mix,
 * spectral balance, stereo width, mid-register crowding detection, and render issues.
 */
import { compile } from './compile.js';
import { INSTRUMENTS } from './instruments.js';
import type { RenderResult } from './render.js';
import type { Score } from './schema.js';
import { midiToName } from './theory.js';

export interface TrackAnalysis {
  id: string;
  instrument?: string;
  notes: number;
  /** Lowest and highest note played, as names. */
  span?: string;
  /** RMS level in the final mix while the track plays, dBFS. */
  levelDb: number;
  /** Share of the mix energy, percent. */
  share: number;
  /** Level in each timeline segment, dBFS; null where the track is silent. */
  bySegment: (number | null)[];
}

export interface Analysis {
  duration: number;
  loudnessLufs: number;
  peakDb: number;
  limiterDb: number;
  /** 400 ms loudness spread, 10th to 95th percentile, dB. Orchestral music: 8-20. Pop: 4-8. */
  loudnessRange: number;
  /** Short-term loudness per segment (section or 4 s window). */
  timeline: { label: string; at: number; db: number }[];
  /** Energy share: low < 250 Hz, mid 250-2k, high 2k-6k, air > 6k, percent. */
  bands: { low: number; mid: number; high: number; air: number };
  /** 1 = mono, 0 = uncorrelated. Orchestra in a hall: 0.3-0.7. */
  stereoCorrelation: number;
  tracks: TrackAnalysis[];
  issues: RenderResult['report']['issues'];
  notes: string[];
}

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    const wr = Math.cos(a);
    const wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k + len / 2;
        const xr = re[p] * cr - im[p] * ci;
        const xi = re[p] * ci + im[p] * cr;
        re[p] = re[i + k] - xr;
        im[p] = im[i + k] - xi;
        re[i + k] += xr;
        im[i + k] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

const db = (power: number) => (power > 1e-12 ? 10 * Math.log10(power) : -120);

export function analyze(score: Score, r: RenderResult): Analysis {
  const sr = r.sampleRate;
  const { left: l, right: rt } = r;
  const n = l.length;

  // Spectrum, sparse frames.
  const N = 4096;
  const band = [0, 0, 0, 0];
  const hop = Math.max(N, Math.floor(n / 200));
  for (let s = 0; s + N <= n; s += hop) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = ((l[s + i] + rt[s + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sr) / N;
      const p = re[k] ** 2 + im[k] ** 2;
      band[f < 250 ? 0 : f < 2000 ? 1 : f < 6000 ? 2 : 3] += p;
    }
  }
  const total = band.reduce((a, b) => a + b, 0) || 1;
  const pct = (x: number) => Math.round((100 * x) / total);

  let lr = 0, ll = 0, rr = 0;
  for (let i = 0; i < n; i++) {
    lr += l[i] * rt[i];
    ll += l[i] * l[i];
    rr += rt[i] * rt[i];
  }

  const blockLoud = (from: number, to: number) => {
    let e = 0;
    for (let i = from; i < to; i++) e += (l[i] * l[i] + rt[i] * rt[i]) / 2;
    return db(e / Math.max(1, to - from));
  };
  const w = Math.round(0.4 * sr);
  const st: number[] = [];
  for (let s = 0; s + w <= n; s += w) {
    const v = blockLoud(s, s + w);
    if (v > -60) st.push(v);
  }
  st.sort((a, b) => a - b);
  const loudnessRange = st.length > 4 ? st[Math.floor(st.length * 0.95)] - st[Math.floor(st.length * 0.1)] : 0;

  const compiled = compile(score);
  const timeline: Analysis['timeline'] = [];
  const end = r.report.contentDuration;
  if (score.sections.length) {
    score.sections.forEach((s, i) => {
      const to = i + 1 < score.sections.length ? score.sections[i + 1].at : end;
      timeline.push({ label: s.id, at: s.at, db: blockLoud(Math.round(s.at * sr), Math.min(n, Math.round(to * sr))) });
    });
  } else {
    const step = end > 40 ? 8 : 4;
    for (let t = 0; t < end; t += step) timeline.push({ label: `${t}s`, at: t, db: blockLoud(Math.round(t * sr), Math.min(n, Math.round((t + step) * sr))) });
  }

  const tracks: TrackAnalysis[] = [];
  const trackMedians: (number | undefined)[] = [];
  const env = r.envelopes;
  let mixEnergy = 0;
  const energies: number[] = [];
  compiled.tracks.forEach((t, i) => {
    const level = env?.[i]?.level;
    let e = 0;
    let active = 0;
    if (level) {
      for (let k = 0; k < level.length; k += 64) {
        const v = level[k];
        if (v > 1e-4) {
          e += v * v;
          active++;
        }
      }
    }
    energies.push(e);
    mixEnergy += e;
    const info = t.instrument ? INSTRUMENTS[t.instrument] : undefined;
    const isUnpitched = info?.kind === 'drums' || Boolean(info?.sampled?.hits);
    const pitched = isUnpitched ? [] : t.notes.filter((x) => !x.drum);
    const lo = pitched.length ? Math.min(...pitched.map((x) => x.midi)) : undefined;
    const hi = pitched.length ? Math.max(...pitched.map((x) => x.midi)) : undefined;
    if (pitched.length) {
      const sorted = pitched.map((x) => x.midi).sort((a, c) => a - c);
      trackMedians.push(sorted[sorted.length >> 1]);
    } else {
      trackMedians.push(undefined);
    }
    tracks.push({
      id: t.id,
      instrument: t.instrument,
      notes: t.notes.length,
      span: lo !== undefined && hi !== undefined ? `${midiToName(lo)}-${midiToName(hi)}` : undefined,
      levelDb: active ? db(e / active) - 3 : -120,
      share: 0,
      bySegment: timeline.map((seg, k) => {
        if (!level) return null;
        const from = Math.round(seg.at * sr);
        const to = Math.min(level.length, Math.round((k + 1 < timeline.length ? timeline[k + 1].at : end) * sr));
        let se = 0;
        let sn = 0;
        for (let j = from; j < to; j += 64) {
          se += level[j] * level[j];
          sn++;
        }
        const v = sn ? db(se / sn) - 3 : -120;
        return v > -70 ? Math.round(v) : null;
      }),
    });
  });
  tracks.forEach((t, i) => (t.share = mixEnergy ? Math.round((100 * energies[i]) / mixEnergy) : 0));

  const notes: string[] = [];
  const corr = lr / Math.sqrt(ll * rr || 1);
  const b = { low: pct(band[0]), mid: pct(band[1]), high: pct(band[2]), air: pct(band[3]) };
  const orchestral = compiled.tracks.some((t) => t.notes.length > 0 && !!t.instrument && INSTRUMENTS[t.instrument]?.kind === 'sampled');
  if (orchestral && loudnessRange < 6) notes.push(`loudness range is ${loudnessRange.toFixed(1)} dB; orchestral music usually has 8-20. Use dynamics curves (p → ff) and lighter textures in quiet sections`);
  if (b.low > (orchestral ? 55 : 75)) {
    notes.push(`low end is ${b.low}% of the energy; ${orchestral ? 'thin the low register (fewer notes below C3, basses an octave up, or lower their gain)' : 'lower the bass or kick, or bring the chords and melody up'}`);
  }
  if (b.mid + b.high < (orchestral ? 35 : 20)) notes.push('little energy above 250 Hz: the melody may be missing or too quiet');
  if (corr > 0.9) notes.push(`stereo correlation ${corr.toFixed(2)}: the mix is almost mono; spread instruments with pan`);
  const loudest = [...tracks].sort((a, c) => c.share - a.share)[0];
  if (loudest && loudest.share > 60 && tracks.length > 2) notes.push(`${loudest.id} carries ${loudest.share}% of the mix; the others may be buried`);
  for (const t of tracks) if (t.notes && t.levelDb < -45) notes.push(`${t.id} is very quiet (${t.levelDb.toFixed(0)} dB); raise gain or velocity, or cut it`);

  // Prescriptive mid-register crowding check (C3..D5 = MIDI 48..74)
  if (!orchestral && timeline.length > 0) {
    for (let segIdx = 0; segIdx < timeline.length; segIdx++) {
      const crowded = tracks.filter((t, ti) => {
        const med = trackMedians[ti];
        const segDb = t.bySegment[segIdx];
        return med !== undefined && med >= 48 && med <= 74 && (segDb !== null ? segDb > -32 : t.notes > 0 && t.share >= 8);
      });
      if (crowded.length >= 4 || (crowded.length === 3 && b.mid > 62)) {
        const names = crowded.map((c) => `${c.id} (${c.instrument})`).join(', ');
        notes.push(
          `mid-crowding in "${timeline[segIdx].label}": ${names} all sit in C3-D5 (250Hz-1kHz). Fix: move lead/arp register up to C5, switch one chord track to style "fingerpick"/"arp-up", or alternate sections with "in"`,
        );
        break;
      }
    }
  }

  if (timeline.length >= 3) {
    const vals = timeline.map((x) => x.db);
    const spread = Math.max(...vals) - Math.min(...vals);
    if (spread < 3) notes.push(`sections differ by only ${spread.toFixed(1)} dB; the piece may feel flat. Build to a climax and drop after it`);
  }

  // Long-form dynamic flatness check (non-orchestral; orchestral already checks < 6 dB above)
  if (!orchestral && r.report.contentDuration >= 45 && loudnessRange > 0 && loudnessRange < 8) {
    notes.push(
      `flat-dynamics: loudness range is only ${loudnessRange.toFixed(1)} dB over ${Math.round(r.report.contentDuration)}s. Drop out pads/drums in quiet sections and shape dynamics curves (p -> ff) toward 10-14 dB`,
    );
  }

  // Dark / muffled mix check (high + air < 10%)
  if (r.report.contentDuration >= 20 && b.high + b.air < 10 && b.low + b.mid > 85) {
    notes.push(
      `dark-mix: high + air energy is only ${b.high + b.air}% (low ${b.low}%, mid ${b.mid}%). Add upper-register overtones, brighter plucks/hats, or raise brightness so the mix doesn't sound muffled`,
    );
  }

  // Off-grid chord changes (e.g. chords bound to arbitrary speech/voiceover sentence timestamps)
  if (score.tempo && score.sections.length >= 4) {
    const beatSec = 60 / score.tempo.bpm;
    const secAt = new Map(score.sections.map((s) => [s.id, s.at]));
    const chordSecIds = new Set<string>();
    for (const t of score.tracks) {
      for (const c of t.chords) {
        if (Array.isArray(c.in)) {
          for (const id of c.in) chordSecIds.add(id);
        }
      }
    }
    if (chordSecIds.size >= 4) {
      let offBeat = 0;
      for (const id of chordSecIds) {
        const at = secAt.get(id);
        if (at === undefined || at <= 0.01) continue;
        const beats = at / beatSec;
        const dist = Math.min(beats % 1, 1 - (beats % 1));
        if (dist > 0.15) offBeat++;
      }
      if (offBeat >= 3 && offBeat / chordSecIds.size >= 0.4) {
        notes.push(
          `off-grid-chords: ${offBeat}/${chordSecIds.size} chord section changes land off the beat (often caused by binding chords to voiceover sentence timestamps). Keep chord progressions on an independent bar grid across macro acts instead of changing chords per spoken line`,
        );
      }
    }
  }

  // Missing melodic motif check on multi-track scores >= 20s
  if (r.report.contentDuration >= 20) {
    let pitchedMusicalTracks = 0;
    let hasMelodyTrack = false;
    compiled.tracks.forEach((t, ti) => {
      const info = t.instrument ? INSTRUMENTS[t.instrument] : undefined;
      if (!info || info.kind === 'drums' || info.sampled?.hits || info.unpitched) return;
      if (t.notes.length === 0) return;
      pitchedMusicalTracks++;
      const med = trackMedians[ti];
      const isBassOnly = info.roles?.length === 1 && info.roles[0] === 'bass';
      if (isBassOnly || (med !== undefined && med < 52)) return;
      const explicitMelodyNotes = t.notes.filter((x) => x.source === 'note' || x.source === 'pattern').length;
      if (explicitMelodyNotes >= 6) hasMelodyTrack = true;
    });
    if (pitchedMusicalTracks >= 2 && !hasMelodyTrack) {
      notes.push(
        'no-melody: upper pitched tracks rely only on chords/arpeggios or sparse hits with no melodic motif. Add a lead melody track (notes or a follow pattern with rests and ties) so the piece feels composed rather than an accompaniment bed',
      );
    }
  }

  return {
    duration: r.report.duration,
    loudnessLufs: r.report.loudnessDb,
    peakDb: r.report.peakDb,
    limiterDb: r.report.limiterDb,
    loudnessRange,
    timeline,
    bands: b,
    stereoCorrelation: corr,
    tracks,
    issues: r.report.issues,
    notes,
  };
}

export function formatAnalysis(a: Analysis): string {
  const lines: string[] = [];
  lines.push(`duration ${a.duration.toFixed(1)}s, loudness ${a.loudnessLufs.toFixed(1)} LUFS, peak ${a.peakDb.toFixed(1)} dBFS, limiter ${a.limiterDb.toFixed(1)} dB`);
  lines.push(`loudness range ${a.loudnessRange.toFixed(1)} dB, stereo correlation ${a.stereoCorrelation.toFixed(2)}`);
  lines.push(`spectrum: low ${a.bands.low}%  mid ${a.bands.mid}%  high ${a.bands.high}%  air ${a.bands.air}%`);
  if (a.timeline.length) lines.push('timeline: ' + a.timeline.map((t) => `${t.label} ${t.db.toFixed(0)}dB`).join(' | '));
  const cols = a.timeline.length > 1 && a.timeline.length <= 12;
  lines.push(cols ? `tracks (dB in each segment: ${a.timeline.map((t) => t.label).join(', ')}; -- is silent):` : 'tracks:');
  for (const t of a.tracks) {
    const head = `  ${t.id.padEnd(12)} ${String(t.instrument ?? '-').padEnd(16)} ${String(t.notes).padStart(4)} notes  ${(t.span ?? '').padEnd(8)}`;
    const level = t.levelDb > -120 ? `${t.levelDb.toFixed(0)} dB avg, ${t.share}% of mix` : 'silent';
    lines.push(cols ? `${head} ${t.bySegment.map((v) => (v === null ? ' --' : String(v).padStart(3))).join(' ')}   ${level}` : `${head} ${level}`);
  }
  for (const i of a.issues) lines.push(`! ${i.code}: ${i.message}`);
  for (const n of a.notes) lines.push(`~ ${n}`);
  return lines.join('\n');
}
