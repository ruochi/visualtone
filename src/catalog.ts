/** The instrument list as structured data, with optional role/genre/tier filtering for AI tools. */
import { DRUM_NAMES, INSTRUMENTS, type MusicalRole } from './instruments.js';
import { midiToName } from './theory.js';

export interface CatalogEntry {
  name: string;
  group: string;
  /** `'lite'` built into visualtone via prebuilt Rust core; `'studio'` requires `visualtonestudio`. */
  tier: 'lite' | 'studio';
  /** Arrangement roles this instrument naturally fills (`rhythm`, `bass`, `harmony`, `lead`, `texture`). */
  roles: MusicalRole[];
  /** Genre/mood tags (`lofi`, `folk`, `jazz`, `pop`, `rock`, `electronic`, `cyberpunk`, `orchestral`, `cinematic`, `world`). */
  genres: string[];
  /** Concise character summary so an AI model picks appropriate timbres without guessing. */
  description: string;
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

export interface CatalogFilter {
  tier?: 'lite' | 'studio';
  role?: MusicalRole | string;
  genre?: string;
  group?: string;
}

export function catalog(filter?: CatalogFilter): CatalogEntry[] {
  const entries = Object.entries(INSTRUMENTS).map(([name, info]) => {
    const group = info.sampled?.family ?? (info.kind === 'drums' ? 'drums' : 'synth');
    const isStudio = info.kind === 'sampled';
    const entry: CatalogEntry = {
      name,
      group,
      tier: isStudio ? 'studio' : 'lite',
      roles: info.roles ?? (info.kind === 'drums' ? ['rhythm'] : ['harmony']),
      genres: info.genres ?? (isStudio ? ['orchestral'] : ['electronic']),
      description: info.description ?? name,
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

  if (!filter) return entries;
  const wantTier = filter.tier?.toLowerCase();
  const wantRole = filter.role?.toLowerCase();
  const wantGenre = filter.genre?.toLowerCase();
  const wantGroup = filter.group?.toLowerCase();

  return entries.filter((e) => {
    if (wantTier && e.tier !== wantTier) return false;
    if (wantRole && !e.roles.some((r) => r.toLowerCase() === wantRole)) return false;
    if (wantGenre && !e.genres.some((g) => g.toLowerCase().includes(wantGenre) || wantGenre.includes(g.toLowerCase()))) return false;
    if (wantGroup && e.group.toLowerCase() !== wantGroup) return false;
    return true;
  });
}
