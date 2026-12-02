/** Flat unified voice catalog with mutually-exclusive family, keyword query, and role/genre filtering for AI tools. */
import { DRUM_NAMES, INSTRUMENTS, voiceFamilyOf, type MusicalRole } from './instruments.js';
import { midiToName } from './theory.js';
import type { VoiceFamily } from './voices.js';

export interface CatalogEntry {
  name: string;
  /** Single mutually-exclusive flat family (`keys`, `strings`, `plucked`, `winds`, `brass`, `mallets`, `drums`, `fx`). */
  family: VoiceFamily;
  /** Legacy grouping alias (Studio family or flat family). */
  group: string;
  /** `'lite'` built into visualtone with zero dependencies; `'studio'` requires `visualtonestudio`. */
  tier: 'lite' | 'studio';
  /** True for unpitched nature/transition/drum voices where `notes` may omit `pitch`. */
  unpitched: boolean;
  /** Arrangement roles this voice naturally fills (`rhythm`, `bass`, `harmony`, `lead`, `texture`). */
  roles: MusicalRole[];
  /** Genre/mood tags (`lofi`, `folk`, `jazz`, `pop`, `rock`, `electronic`, `cyberpunk`, `orchestral`, `cinematic`, `world`, `ringtone`, `nature`). */
  genres: string[];
  /** Flat searchable keywords (e.g. `water`, `droplet`, `ringtone`, `ambient`). */
  tags: string[];
  /** Concise character summary so an AI model picks appropriate timbres without guessing. */
  description: string;
  /** Playable range as note names, e.g. "G3-C7", or "-" for unpitched voices. */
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
  /** Free-text keyword search across name, family, tags, genres, roles, and description (e.g. `"water"`, `"ringtone"`, `"rain"`). */
  query?: string;
  /** Mutually-exclusive flat family (`keys`, `strings`, `plucked`, `winds`, `brass`, `mallets`, `drums`, `fx`). */
  family?: VoiceFamily | string;
  tier?: 'lite' | 'studio';
  role?: MusicalRole | string;
  genre?: string;
  group?: string;
}

export function catalog(filter?: CatalogFilter): CatalogEntry[] {
  const entries = Object.entries(INSTRUMENTS).map(([name, info]) => {
    const family = voiceFamilyOf(name, info);
    const group = info.sampled?.family ?? (info.kind === 'drums' ? 'drums' : info.kind === 'procedural' ? family : 'synth');
    const isStudio = info.kind === 'sampled';
    const isUnpitched = Boolean(info.unpitched || info.kind === 'drums' || info.sampled?.hits);
    const entry: CatalogEntry = {
      name,
      family,
      group,
      tier: isStudio ? 'studio' : 'lite',
      unpitched: isUnpitched,
      roles: info.roles ?? (info.kind === 'drums' ? ['rhythm'] : ['harmony']),
      genres: info.genres ?? (isStudio ? ['orchestral'] : ['electronic']),
      tags: info.tags ?? [],
      description: info.description ?? name,
      range: isUnpitched ? '-' : `${midiToName(info.range[0])}-${midiToName(info.range[1])}`,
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
  const wantQuery = filter.query?.trim().toLowerCase();
  const wantFamily = filter.family?.trim().toLowerCase();
  const wantTier = filter.tier?.toLowerCase();
  const wantRole = filter.role?.toLowerCase();
  const wantGenre = filter.genre?.toLowerCase();
  const wantGroup = filter.group?.toLowerCase();

  return entries.filter((e) => {
    if (wantTier && e.tier !== wantTier) return false;
    if (wantFamily && e.family.toLowerCase() !== wantFamily) return false;
    if (wantRole && !e.roles.some((r) => r.toLowerCase() === wantRole)) return false;
    if (wantGenre && !e.genres.some((g) => g.toLowerCase().includes(wantGenre) || wantGenre.includes(g.toLowerCase()))) return false;
    if (wantGroup && e.group.toLowerCase() !== wantGroup && e.family.toLowerCase() !== wantGroup) return false;
    if (wantQuery) {
      const hay = [
        e.name,
        e.family,
        e.group,
        e.description,
        ...e.roles,
        ...e.genres,
        ...e.tags,
      ].join(' ').toLowerCase();
      const terms = wantQuery.split(/\s+/).filter(Boolean);
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}
