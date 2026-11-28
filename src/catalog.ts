/** The instrument list as data, for `visualtone instruments` and the MCP tool. */
import { DRUM_NAMES, INSTRUMENTS } from './instruments.js';
import { midiToName } from './theory.js';

export interface CatalogEntry {
  name: string;
  group: string;
  /** `'lite'` built into visualtone via prebuilt Rust core; `'studio'` requires `visualtonestudio`. */
  tier: 'lite' | 'studio';
  /** Playable range as note names, e.g. "G3-C7". */
  range: string;
  /** Where chords and degrees sit when no register is given. */
  center: string;
  sampled: boolean;
  articulations?: string[];
  defaultArticulation?: string;
  /** Named hits (unpitched percussion, drum kit). */
  hits?: string[];
}

export function catalog(): CatalogEntry[] {
  return Object.entries(INSTRUMENTS).map(([name, info]) => {
    const group = info.sampled?.family ?? (info.kind === 'drums' ? 'drums' : 'synth');
    const isStudio = info.kind === 'sampled';
    const entry: CatalogEntry = {
      name,
      group,
      tier: isStudio ? 'studio' : 'lite',
      range: info.kind === 'drums' || info.sampled?.hits ? '-' : `${midiToName(info.range[0])}-${midiToName(info.range[1])}`,
      center: midiToName(info.center),
      sampled: isStudio,
    };
    if (info.sampled) {
      entry.articulations = Object.keys(info.sampled.articulations);
      entry.defaultArticulation = info.sampled.defaultArticulation;
      if (info.sampled.hits) entry.hits = Object.keys(info.sampled.hits);
    }
    if (info.kind === 'drums') entry.hits = [...DRUM_NAMES];
    return entry;
  });
}
