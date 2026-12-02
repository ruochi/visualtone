/**
 * Curated Genre & Mood Ensembles (`palette` tool).
 *
 * Instead of dumping 82 instruments into an LLM's context window and causing
 * cross-genre collisions or mid-band mud, `palette()` maps a creative intent
 * (`lofi-chill`, `indie-folk`, `cyberpunk-drive`, `jazz-noir`, `east-asian-cinema`, ...)
 * onto a pre-balanced 5–6 track band cast (`rhythm / bass / harmony / lead / texture`)
 * plus a ready-to-compile starter `ScoreInput` skeleton using `chords` + `follow` + `groove`.
 */
import type { ScoreInput } from './schema.js';

export interface PaletteSlot {
  role: 'rhythm' | 'bass' | 'harmony' | 'lead' | 'texture';
  /** Default instrument (matches `tier`: `'lite'` or `'studio'`). */
  instrument: string;
  /** Optional upgrade when `visualtonestudio` is available. */
  studioUpgrade?: string;
  /** Recommended register or playing style hint. */
  playingTip: string;
}

export interface PaletteSpec {
  id: string;
  title: string;
  keywords: string[];
  /** Whether the default cast runs 100% in standalone `Lite` or requires `Studio`. */
  minTier: 'lite' | 'studio';
  tempo: { bpm: number; meter: '4/4' | '3/4' | '6/8'; swing?: number };
  recommendedKeys: string[];
  recommendedGroove?: string;
  cast: PaletteSlot[];
  arrangementTips: string[];
  starter: ScoreInput;
}

export const PALETTES: readonly PaletteSpec[] = [
  {
    id: 'lofi-chill',
    title: 'Lo-Fi Chill / Study Beats',
    keywords: ['lofi', 'lo-fi', 'chill', 'study', 'relax', 'cafe', 'cozy', 'vlog'],
    minTier: 'lite',
    tempo: { bpm: 82, meter: '4/4', swing: 0.16 },
    recommendedKeys: ['F major', 'D minor', 'Eb major', 'C major'],
    recommendedGroove: 'lofi-lazy',
    cast: [
      { role: 'rhythm', instrument: 'acoustic-drums', playingTip: 'groove "lofi-lazy" in verse/chorus; silent in intro' },
      { role: 'bass', instrument: 'upright-bass', playingTip: 'follow harmony track with "1 . . 5 | 1 . b7 ."' },
      { role: 'harmony', instrument: 'felt-piano', studioUpgrade: 'upright-piano', playingTip: '7th/9th chords (Fmaj7 Dm9 Gm9 C13), style "strum" or "block" around C4' },
      { role: 'lead', instrument: 'acoustic-guitar', studioUpgrade: 'tenor-sax', playingTip: 'sparse lyrical melody above G4; leave 30% rests' },
      { role: 'texture', instrument: 'bell', studioUpgrade: 'kalimba', playingTip: 'delicate top-octave answer notes in C5-C6' },
    ],
    arrangementTips: [
      'Start with solo felt-piano for 2-4 bars before bringing in acoustic-drums and upright-bass.',
      'Keep felt-piano around C4 and lead around C5 so mid frequencies stay airy and uncrowded.',
    ],
    starter: {
      tempo: { bpm: 82, meter: '4/4', swing: 0.16 },
      key: 'F major',
      sections: [{ id: 'intro', at: '1:1' }, { id: 'chill', at: '3:1' }],
      tracks: [
        {
          id: 'keys',
          instrument: 'felt-piano',
          chords: [{ progression: 'Fmaj7 Dm7 Gm9 C9', per: '1bar', style: 'strum', register: 'C4', voicing: 'open' }],
        },
        {
          id: 'drums',
          instrument: 'acoustic-drums',
          patterns: [{ in: ['chill'], groove: 'lofi-lazy' }],
        },
        {
          id: 'bass',
          instrument: 'upright-bass',
          follow: 'keys',
          patterns: [{ in: ['chill'], grid: '1/8', notes: '1 - . 5 1 - . 7' }],
        },
        {
          id: 'melody',
          instrument: 'acoustic-guitar',
          follow: 'keys',
          patterns: [{ in: ['chill'], grid: '1/8', notes: '5 - 3 1 . 2 3 -' }],
        },
      ],
    },
  },
  {
    id: 'indie-folk',
    title: 'Indie Folk / Acoustic Warmth',
    keywords: ['folk', 'acoustic', 'indie', 'unplugged', 'travel', 'warm', 'guitar', 'campfire'],
    minTier: 'lite',
    tempo: { bpm: 104, meter: '4/4', swing: 0.05 },
    recommendedKeys: ['G major', 'C major', 'D major', 'E minor'],
    recommendedGroove: 'indie-pop',
    cast: [
      { role: 'rhythm', instrument: 'hand-perc', studioUpgrade: 'acoustic-drums', playingTip: 'groove "indie-pop" on hand-perc or acoustic-drums' },
      { role: 'bass', instrument: 'upright-bass', playingTip: 'warm root-fifth quarter notes following guitar chords' },
      { role: 'harmony', instrument: 'acoustic-guitar', studioUpgrade: 'nylon-guitar', playingTip: 'style "fingerpick" in verse, style "strum" in chorus' },
      { role: 'lead', instrument: 'piano', studioUpgrade: 'harmonica', playingTip: 'singing folk motif in G4-E5' },
      { role: 'texture', instrument: 'strings', studioUpgrade: 'cello', playingTip: 'gentle sustained pad entering in chorus' },
    ],
    arrangementTips: [
      'Use style "fingerpick" in quiet sections and switch to style "strum" in the chorus for an instant lift.',
      'Let upright-bass and hand-perc enter together at section 2.',
    ],
    starter: {
      tempo: { bpm: 104, meter: '4/4' },
      key: 'G major',
      sections: [{ id: 'verse', at: '1:1' }, { id: 'chorus', at: '5:1' }],
      tracks: [
        {
          id: 'gtr',
          instrument: 'acoustic-guitar',
          chords: [
            { in: ['verse'], progression: 'G Em7 Cadd9 D', per: '1bar', style: 'fingerpick', register: 'G3' },
            { in: ['chorus'], progression: 'C G Em7 D', per: '1bar', style: 'strum', register: 'G3', voicing: 'open' },
          ],
        },
        {
          id: 'perc',
          instrument: 'hand-perc',
          patterns: [{ in: ['chorus'], groove: 'indie-pop' }],
        },
        {
          id: 'bass',
          instrument: 'upright-bass',
          follow: 'gtr',
          patterns: [{ in: ['chorus'], grid: '1/4', notes: '1 . 5 .' }],
        },
        {
          id: 'pad',
          instrument: 'felt-piano',
          follow: 'gtr',
          patterns: [{ in: ['chorus'], grid: '1/4', notes: '8 - 5 3' }],
        },
      ],
    },
  },
  {
    id: 'cyberpunk-drive',
    title: 'Cyberpunk / Synthwave Drive',
    keywords: ['cyberpunk', 'synthwave', 'scifi', 'sci-fi', 'neon', 'dark', 'futuristic', 'electronic', 'action'],
    minTier: 'lite',
    tempo: { bpm: 118, meter: '4/4' },
    recommendedKeys: ['D minor', 'A minor', 'F# minor', 'E minor'],
    recommendedGroove: 'four-on-the-floor',
    cast: [
      { role: 'rhythm', instrument: 'drums', playingTip: 'groove "four-on-the-floor" or "trap-halftime"' },
      { role: 'bass', instrument: 'reese-bass', playingTip: 'sustained dark sub-saw bass or driving 16th pulse on "1"' },
      { role: 'harmony', instrument: 'supersaw', playingTip: 'open chords in drop/chorus; use sweep-pad in intro/breakdown' },
      { role: 'texture', instrument: 'arp-pluck', playingTip: '16th-note degree pattern "1 5 8 5 10 8 5 3" following chords' },
      { role: 'lead', instrument: 'lead', studioUpgrade: 'overdrive-guitar', playingTip: 'soaring minor-scale hook in D5-A5' },
    ],
    arrangementTips: [
      'Pair reese-bass (low) + arp-pluck (upper-mid motion) + sweep-pad (intro atmosphere), saving supersaw for the climax.',
      'Add riser -> impact on an sfx track at section transitions.',
    ],
    starter: {
      tempo: { bpm: 118, meter: '4/4' },
      key: 'D minor',
      sections: [{ id: 'pulse', at: '1:1' }, { id: 'drop', at: '5:1' }],
      tracks: [
        {
          id: 'chords',
          instrument: 'sweep-pad',
          chords: [{ progression: 'Dm Bb Gm A7', per: '1bar', style: 'pad', register: 'D4', voicing: 'open' }],
        },
        {
          id: 'arp',
          instrument: 'arp-pluck',
          follow: 'chords',
          patterns: [{ grid: '1/16', notes: '1 5 8 5 10 8 5 3' }],
        },
        {
          id: 'bass',
          instrument: 'reese-bass',
          follow: 'chords',
          patterns: [{ grid: '1bar', notes: '1' }],
        },
        {
          id: 'drums',
          instrument: 'drums',
          patterns: [{ in: ['drop'], groove: 'four-on-the-floor' }],
        },
        {
          id: 'saw',
          instrument: 'supersaw',
          chords: [{ in: ['drop'], progression: 'Dm Bb Gm A7', per: '1bar', style: 'block', register: 'D4', voicing: 'spread' }],
        },
      ],
    },
  },
  {
    id: 'funk-groove',
    title: 'Funk / City-Pop Pocket',
    keywords: ['funk', 'disco', 'groove', 'city-pop', 'upbeat', 'retro', 'soul'],
    minTier: 'lite',
    tempo: { bpm: 110, meter: '4/4', swing: 0.14 },
    recommendedKeys: ['E minor', 'A minor', 'F major', 'Bb major'],
    recommendedGroove: 'funk-pocket',
    cast: [
      { role: 'rhythm', instrument: 'drums', playingTip: 'groove "funk-pocket" with ghost snares' },
      { role: 'bass', instrument: 'bass', playingTip: 'syncopated 16th-note root/octave/b7 line following epiano' },
      { role: 'harmony', instrument: 'epiano', playingTip: 'extended 7th/9th chords (Em9 A13 Dmaj9 Bm7)' },
      { role: 'texture', instrument: 'clavinet', playingTip: 'style "offbeat" or rhythmic 16th stabs panned opposite epiano' },
      { role: 'lead', instrument: 'lead', studioUpgrade: 'tenor-sax', playingTip: 'punchy syncopated riff in E4-E5' },
    ],
    arrangementTips: [
      'Keep epiano sustained/warm and clavinet short ("stab" or "offbeat") so they interlock rhythmically instead of colliding.',
    ],
    starter: {
      tempo: { bpm: 110, meter: '4/4', swing: 0.14 },
      key: 'E minor',
      sections: [{ id: 'groove', at: '1:1' }],
      tracks: [
        {
          id: 'keys',
          instrument: 'epiano',
          chords: [{ progression: 'Em9 A13 Dmaj7 Bm7', per: '1bar', style: 'block', register: 'C4' }],
        },
        {
          id: 'clav',
          instrument: 'clavinet',
          chords: [{ progression: 'Em9 A13 Dmaj7 Bm7', per: '1bar', style: 'offbeat', register: 'G4' }],
        },
        {
          id: 'drums',
          instrument: 'drums',
          patterns: [{ groove: 'funk-pocket' }],
        },
        {
          id: 'bass',
          instrument: 'bass',
          follow: 'keys',
          patterns: [{ grid: '1/16', notes: '1 . . 1 . 8 . b7 1 . . 5 . . b7 .' }],
        },
      ],
    },
  },
  {
    id: 'synth-pop',
    title: 'Modern Synth-Pop / Electro Anthem',
    keywords: ['pop', 'synth-pop', 'bright', 'energetic', 'commercial', 'dance'],
    minTier: 'lite',
    tempo: { bpm: 122, meter: '4/4' },
    recommendedKeys: ['A major', 'C major', 'F# minor', 'Eb major'],
    recommendedGroove: 'four-on-the-floor',
    cast: [
      { role: 'rhythm', instrument: 'drums', playingTip: 'groove "four-on-the-floor"' },
      { role: 'bass', instrument: 'synth-bass', playingTip: 'driving 8th-note Moog bass on chord root "1"' },
      { role: 'harmony', instrument: 'fm-epiano', playingTip: 'crystalline 80s chords around C4' },
      { role: 'texture', instrument: 'pluck', playingTip: 'style "offbeat" or "arp-up" around C5' },
      { role: 'lead', instrument: 'supersaw', playingTip: 'bright hook in chorus' },
    ],
    arrangementTips: [
      'Contrast verse (fm-epiano + pluck) with chorus (+ drums + synth-bass + supersaw).',
    ],
    starter: {
      tempo: { bpm: 122, meter: '4/4' },
      key: 'C major',
      sections: [{ id: 'verse', at: '1:1' }, { id: 'chorus', at: '5:1' }],
      tracks: [
        {
          id: 'keys',
          instrument: 'fm-epiano',
          chords: [{ progression: 'C G Am7 Fmaj7', per: '1bar', style: 'block', register: 'C4' }],
        },
        {
          id: 'pluck',
          instrument: 'pluck',
          chords: [{ progression: 'C G Am7 Fmaj7', per: '1bar', style: 'arp-up', register: 'C5' }],
        },
        {
          id: 'drums',
          instrument: 'drums',
          patterns: [{ in: ['chorus'], groove: 'four-on-the-floor' }],
        },
        {
          id: 'bass',
          instrument: 'synth-bass',
          follow: 'keys',
          patterns: [{ in: ['chorus'], grid: '1/8', notes: '1 1 1 1 1 1 5 8' }],
        },
      ],
    },
  },
  {
    id: 'tech-product',
    title: 'Tech Product / Explainer Video Bed (Voice-Safe)',
    keywords: ['tech', 'product', 'video', 'explainer', 'podcast', 'presentation', 'startup', 'voiceover', 'narration'],
    minTier: 'lite',
    tempo: { bpm: 108, meter: '4/4' },
    recommendedKeys: ['C major', 'G major', 'D major'],
    recommendedGroove: 'indie-pop',
    cast: [
      { role: 'harmony', instrument: 'felt-piano', playingTip: 'warm unobtrusive chords around G3-C4 (auto-ducks under voice)' },
      { role: 'texture', instrument: 'arp-pluck', playingTip: 'light 8th-note motion in C5 above vocal range' },
      { role: 'bass', instrument: 'bass', playingTip: 'clean root notes on beat 1 & 3' },
      { role: 'rhythm', instrument: 'acoustic-drums', playingTip: 'light groove entering after intro hook' },
      { role: 'lead', instrument: 'marimba', playingTip: 'friendly 3-note sonic branding motif in intro/outro' },
    ],
    arrangementTips: [
      'Avoid busy leads between C4-C5 while a voiceover is speaking; keep arp-pluck high (C5) and felt-piano warm (G3).',
      'Music tracks automatically duck and scoop 2.5 kHz whenever a track with role "voice" plays.',
    ],
    starter: {
      tempo: { bpm: 108, meter: '4/4' },
      key: 'C major',
      sections: [{ id: 'intro', at: '1:1' }, { id: 'body', at: '3:1' }],
      tracks: [
        {
          id: 'piano',
          instrument: 'felt-piano',
          chords: [{ progression: 'Cmaj7 G6 Am7 Fmaj7', per: '1bar', style: 'pad', register: 'G3' }],
        },
        {
          id: 'arp',
          instrument: 'arp-pluck',
          follow: 'piano',
          patterns: [{ grid: '1/8', notes: '5 8 10 8 5 8 9 8' }],
        },
        {
          id: 'bass',
          instrument: 'bass',
          follow: 'piano',
          patterns: [{ in: ['body'], grid: '1/4', notes: '1 . 5 .' }],
        },
        {
          id: 'drums',
          instrument: 'acoustic-drums',
          gain: -3,
          patterns: [{ in: ['body'], groove: 'indie-pop' }],
        },
        {
          id: 'fx',
          role: 'sfx',
          sfx: [{ type: 'whoosh', at: 'body', size: 0.45 }, { type: 'chime', at: '1:1', size: 0.4 }],
        },
      ],
    },
  },
  {
    id: 'acid-techno',
    title: 'Acid / Club Techno',
    keywords: ['acid', 'techno', 'club', 'rave', '303', 'electro', 'underground'],
    minTier: 'lite',
    tempo: { bpm: 130, meter: '4/4' },
    recommendedKeys: ['F minor', 'A minor', 'G minor'],
    recommendedGroove: 'four-on-the-floor',
    cast: [
      { role: 'rhythm', instrument: 'drums', playingTip: 'groove "four-on-the-floor" or "breakbeat"' },
      { role: 'bass', instrument: 'sub', playingTip: 'offbeat sub pulse locking with kick' },
      { role: 'lead', instrument: 'acid-bass', playingTip: 'hypnotic 16th-note 303 riff across octaves' },
      { role: 'harmony', instrument: 'sweep-pad', playingTip: 'dark minor chord drone every 2-4 bars' },
      { role: 'texture', instrument: 'arp-pluck', playingTip: 'sparse high metallic stabs' },
    ],
    arrangementTips: [
      'Keep harmony static (1-2 minor chords) and let the 16th-note acid-bass line drive the energy.',
    ],
    starter: {
      tempo: { bpm: 130, meter: '4/4' },
      key: 'A minor',
      sections: [{ id: 'club', at: '1:1' }],
      tracks: [
        {
          id: 'pad',
          instrument: 'sweep-pad',
          chords: [{ progression: 'Am7 Fmaj7', per: '2bar', style: 'pad', register: 'A3' }],
        },
        {
          id: 'drums',
          instrument: 'drums',
          patterns: [{ groove: 'four-on-the-floor' }],
        },
        {
          id: 'acid',
          instrument: 'acid-bass',
          follow: 'pad',
          patterns: [{ grid: '1/16', notes: '1 . 8 1 7 . 1 5 . 8 1 . 3 1 5 .' }],
        },
      ],
    },
  },
  {
    id: 'jazz-noir',
    title: 'Late-Night Jazz Trio / Film Noir',
    keywords: ['jazz', 'noir', 'swing', 'ballad', 'sax', 'muted-trumpet', 'cocktail', 'detective'],
    minTier: 'studio',
    tempo: { bpm: 88, meter: '4/4', swing: 0.28 },
    recommendedKeys: ['C minor', 'Bb major', 'F minor', 'Eb major'],
    recommendedGroove: 'lofi-lazy',
    cast: [
      { role: 'rhythm', instrument: 'acoustic-drums', playingTip: 'soft ride/rim groove with swing 0.28' },
      { role: 'bass', instrument: 'upright-bass', playingTip: 'walking quarter-note bass "1 3 5 b7"' },
      { role: 'harmony', instrument: 'upright-piano', playingTip: 'rich jazz ii-V-i voicings around C4 (Lite fallback: epiano)' },
      { role: 'lead', instrument: 'muted-trumpet', playingTip: 'smoky late-night melody in G4-G5 (or tenor-sax)' },
      { role: 'texture', instrument: 'jazz-guitar', playingTip: 'sparse offbeat chord comping panned left' },
    ],
    arrangementTips: [
      'Use swing 0.24-0.32 and extended chords (Dm7b5 G7alt Cm9) for instant jazz harmony.',
      'In Lite mode, swap upright-piano -> epiano, muted-trumpet -> lead/bell, and jazz-guitar -> pluck.',
    ],
    starter: {
      tempo: { bpm: 88, meter: '4/4', swing: 0.28 },
      key: 'C minor',
      sections: [{ id: 'head', at: '1:1' }],
      tracks: [
        {
          id: 'piano',
          instrument: 'upright-piano',
          chords: [{ progression: 'Cm9 Fm9 Dm7b5 G7', per: '1bar', style: 'strum', register: 'C4', voicing: 'open' }],
        },
        {
          id: 'bass',
          instrument: 'upright-bass',
          follow: 'piano',
          patterns: [{ grid: '1/4', notes: '1 3 5 7' }],
        },
        {
          id: 'drums',
          instrument: 'acoustic-drums',
          gain: -4,
          patterns: [{ groove: 'lofi-lazy' }],
        },
        {
          id: 'horn',
          instrument: 'muted-trumpet',
          dynamics: [{ at: '1:1', level: 'mp' }, { at: '3:1', level: 'mf' }],
          follow: 'piano',
          patterns: [{ grid: '1/8', notes: '5 - - 3 7 1 - .' }],
        },
      ],
    },
  },
  {
    id: 'bossa-lounge',
    title: 'Brazilian Bossa Nova / Nylon Lounge',
    keywords: ['bossa', 'latin', 'brazilian', 'nylon', 'summer', 'beach', 'lounge'],
    minTier: 'studio',
    tempo: { bpm: 124, meter: '4/4' },
    recommendedKeys: ['D major', 'F major', 'A minor', 'G major'],
    recommendedGroove: 'bossa-nova',
    cast: [
      { role: 'rhythm', instrument: 'hand-perc', playingTip: 'groove "bossa-nova" clave & shaker' },
      { role: 'bass', instrument: 'upright-bass', playingTip: 'classic 1-and-5 bossa half-note / dotted-quarter pulse' },
      { role: 'harmony', instrument: 'nylon-guitar', playingTip: 'style "offbeat" or syncopated rhythm on 9th/6th chords (Lite: acoustic-guitar)' },
      { role: 'lead', instrument: 'flute', playingTip: 'breezy lyrical melody in A4-A5 (or alto-sax)' },
      { role: 'texture', instrument: 'epiano', playingTip: 'soft sustained pad chords low in mix' },
    ],
    arrangementTips: [
      'Bossa feels effortless when nylon-guitar plays syncopated chords and upright-bass plays clean root-fifth two-feel.',
    ],
    starter: {
      tempo: { bpm: 124, meter: '4/4' },
      key: 'F major',
      sections: [{ id: 'bossa', at: '1:1' }],
      tracks: [
        {
          id: 'guitar',
          instrument: 'nylon-guitar',
          chords: [{ progression: 'Fmaj9 G13 Gm9 C9', per: '1bar', style: 'offbeat', register: 'C4' }],
        },
        {
          id: 'perc',
          instrument: 'hand-perc',
          patterns: [{ groove: 'bossa-nova' }],
        },
        {
          id: 'bass',
          instrument: 'upright-bass',
          follow: 'guitar',
          patterns: [{ grid: '1/8', notes: '1 - - 5 5 - - 1' }],
        },
        {
          id: 'flute',
          instrument: 'flute',
          follow: 'guitar',
          patterns: [{ grid: '1/4', notes: '5 - 3 2 1 - . .' }],
        },
      ],
    },
  },
  {
    id: 'rock-anthem',
    title: 'Indie / Classic Rock Band',
    keywords: ['rock', 'band', 'overdrive', 'anthem', 'energetic', 'sports', 'trailer'],
    minTier: 'studio',
    tempo: { bpm: 126, meter: '4/4' },
    recommendedKeys: ['E minor', 'A major', 'D major', 'G major'],
    recommendedGroove: 'rock-backbeat',
    cast: [
      { role: 'rhythm', instrument: 'acoustic-drums', playingTip: 'groove "rock-backbeat"' },
      { role: 'bass', instrument: 'bass', playingTip: 'driving 8th-note electric bass' },
      { role: 'harmony', instrument: 'acoustic-guitar', playingTip: 'wide strummed chords panned left' },
      { role: 'lead', instrument: 'overdrive-guitar', playingTip: 'singing tube-overdrive riff or chorus lead panned right' },
      { role: 'texture', instrument: 'organ', playingTip: 'warm Hammond tonewheel glue in chorus' },
    ],
    arrangementTips: [
      'Pan acoustic-guitar left and overdrive-guitar right for wide studio band separation.',
    ],
    starter: {
      tempo: { bpm: 126, meter: '4/4' },
      key: 'E minor',
      sections: [{ id: 'drive', at: '1:1' }],
      tracks: [
        {
          id: 'rhythmGtr',
          instrument: 'acoustic-guitar',
          chords: [{ progression: 'Em C G D', per: '1bar', style: 'strum', register: 'E3', voicing: 'open' }],
        },
        {
          id: 'drums',
          instrument: 'acoustic-drums',
          patterns: [{ groove: 'rock-backbeat' }],
        },
        {
          id: 'bass',
          instrument: 'bass',
          follow: 'rhythmGtr',
          patterns: [{ grid: '1/8', notes: '1 1 1 1 1 1 5 1' }],
        },
        {
          id: 'leadGtr',
          instrument: 'overdrive-guitar',
          follow: 'rhythmGtr',
          patterns: [{ grid: '1/4', notes: '5 - 8 7' }],
        },
      ],
    },
  },
  {
    id: 'east-asian-cinema',
    title: 'East-Asian Ink / Guzheng & Bamboo Flute Score',
    keywords: ['chinese', 'east-asian', 'guzheng', 'zither', 'flute', 'ink', 'wuxia', 'oriental', 'zen', 'world'],
    minTier: 'studio',
    tempo: { bpm: 76, meter: '4/4' },
    recommendedKeys: ['D minor', 'G major', 'E minor', 'A minor'],
    cast: [
      { role: 'harmony', instrument: 'guzheng', playingTip: 'style "fingerpick" or "strum" pentatonic arpeggios around C4-G4' },
      { role: 'lead', instrument: 'pan-flute', playingTip: 'breath-rich pentatonic melody (1 2 3 5 6) above C5 (or ocarina)' },
      { role: 'bass', instrument: 'cellos', playingTip: 'warm bowed drone or slow root line with dynamics p -> mf' },
      { role: 'texture', instrument: 'violins', playingTip: 'high ethereal sustain entering in second half' },
      { role: 'rhythm', instrument: 'percussion', playingTip: 'sparse tamtam, bass-drum, or bar-chimes accents at phrase starts' },
    ],
    arrangementTips: [
      'Stick to pentatonic degrees (1, 2, 3, 5, 6 in major; 1, b3, 4, 5, b7 in minor) for authentic East-Asian phrasing.',
      'Leave generous breathing space around pan-flute phrases so guzheng resonance shines through.',
    ],
    starter: {
      tempo: { bpm: 76, meter: '4/4' },
      key: 'G major',
      sections: [{ id: 'mist', at: '1:1' }, { id: 'river', at: '5:1' }],
      tracks: [
        {
          id: 'zither',
          instrument: 'guzheng',
          chords: [{ progression: 'Em7 Cadd9 G Dsus4', per: '1bar', style: 'fingerpick', register: 'G4' }],
        },
        {
          id: 'flute',
          instrument: 'pan-flute',
          dynamics: [{ at: '1:1', level: 'mp' }, { at: '5:1', level: 'f' }],
          notes: [
            { at: '1:1', pitch: 'B4', duration: '1/2' },
            { at: '1:3', pitch: 'D5', duration: '1/4' },
            { at: '1:4', pitch: 'E5', duration: '1/4' },
            { at: '2:1', pitch: 'G5', duration: '1bar' },
          ],
        },
        {
          id: 'cello',
          instrument: 'cellos',
          follow: 'zither',
          dynamics: [{ at: '1:1', level: 'p' }, { at: '5:1', level: 'mf' }],
          patterns: [{ grid: '1bar', notes: '1' }],
        },
        {
          id: 'perc',
          instrument: 'percussion',
          notes: [{ at: '1:1', pitch: 'bar-chimes', velocity: 'mp' }, { at: '5:1', pitch: 'tamtam', velocity: 'p' }],
        },
      ],
    },
  },
  {
    id: 'cinematic-epic',
    title: 'Symphonic Film Score / Epic Orchestra',
    keywords: ['orchestral', 'symphony', 'cinematic', 'epic', 'film', 'trailer', 'classical', 'soundtrack'],
    minTier: 'studio',
    tempo: { bpm: 92, meter: '4/4' },
    recommendedKeys: ['D minor', 'C minor', 'G minor', 'E minor'],
    cast: [
      { role: 'bass', instrument: 'basses', playingTip: 'deep octave foundation doubled by cellos' },
      { role: 'harmony', instrument: 'horns', playingTip: 'noble brass chords in F3-F4 with hairpin dynamics' },
      { role: 'lead', instrument: 'violins', playingTip: 'soaring theme in A4-E6; use tremolo in tense buildup' },
      { role: 'texture', instrument: 'choir', playingTip: 'enter solely at climax section for emotional lift' },
      { role: 'rhythm', instrument: 'timpani', playingTip: 'root-fifth hits and roll-crescendo before climax' },
    ],
    arrangementTips: [
      'Shape score-wide dynamics (p in intro -> mf in theme -> ff in climax -> pp in coda) so loudnessRange reaches 10-16 dB.',
      'Hold choir, trumpets, and cymbal crashes in reserve until the climax.',
    ],
    starter: {
      tempo: { bpm: 92, meter: '4/4' },
      key: 'D minor',
      sections: [{ id: 'theme', at: '1:1' }, { id: 'climax', at: '5:1' }],
      dynamics: [{ at: '1:1', level: 'mp' }, { at: '5:1', level: 'ff' }],
      tracks: [
        {
          id: 'horns',
          instrument: 'horns',
          chords: [{ progression: 'Dm Bb Gm A', per: '1bar', style: 'pad', register: 'F3', voicing: 'open' }],
        },
        {
          id: 'basses',
          instrument: 'basses',
          follow: 'horns',
          patterns: [{ grid: '1bar', notes: '1' }],
        },
        {
          id: 'violins',
          instrument: 'violins',
          follow: 'horns',
          patterns: [{ grid: '1/4', notes: '5 - 8 5 3 - 5 1' }],
        },
        {
          id: 'choir',
          instrument: 'choir',
          chords: [{ in: ['climax'], progression: 'Dm Bb Gm A', per: '1bar', style: 'pad', register: 'D4' }],
        },
        {
          id: 'timp',
          instrument: 'timpani',
          notes: [
            { at: '4:1', pitch: 'A2', duration: '1bar', articulation: 'roll-crescendo', velocity: 'f' },
            { at: '5:1', pitch: 'D2', duration: '1/2', velocity: 'ff' },
          ],
        },
      ],
    },
  },
  {
    id: 'aqua-ringtone',
    title: 'Liquid Crystal / Aqua Ringtone & Calm UI',
    keywords: ['water', 'aqua', 'liquid', 'ringtone', 'iphone', 'glass', 'drop', 'ripple', 'calm', 'ui', 'notification'],
    minTier: 'lite',
    tempo: { bpm: 112, meter: '4/4' },
    recommendedKeys: ['G major', 'F major', 'C major', 'D major'],
    cast: [
      { role: 'lead', instrument: 'water-drop', playingTip: 'crystalline Minnaert droplet melody in D5-A5 (let-ring arpeggios or crisp 8ths)' },
      { role: 'harmony', instrument: 'liquid-glass', playingTip: 'shimmering bowed-glass + bubble pad chords around G4' },
      { role: 'texture', instrument: 'marimba', studioUpgrade: 'kalimba', playingTip: 'warm wooden harmonic support panned slightly left' },
      { role: 'rhythm', instrument: 'ripple', playingTip: 'flat FX track: omit pitch in notes ({ at: "1:1", duration: 0.6 }) for gentle water ripples' },
      { role: 'bass', instrument: 'felt-piano', playingTip: 'soft warm root support in G3-D4' },
    ],
    arrangementTips: [
      'Combine water-drop (pitched Minnaert melody) with liquid-glass (airy glass pad) and unpitched ripple/droplet tracks — all live flat under instrument.',
      'Leave 25–35% air between melody drops so each upward bubble chirp resolves cleanly.',
    ],
    starter: {
      tempo: { bpm: 112, meter: '4/4' },
      key: 'G major',
      sections: [{ id: 'chime', at: '1:1' }, { id: 'bloom', at: '3:1' }],
      tracks: [
        {
          id: 'glass',
          instrument: 'liquid-glass',
          chords: [{ progression: 'Gmaj7 Em9 Cadd9 D6', per: '1bar', style: 'pad', register: 'G4', voicing: 'open' }],
        },
        {
          id: 'drops',
          instrument: 'water-drop',
          follow: 'glass',
          patterns: [{ grid: '1/8', notes: '5 . 8 10 . 8 5 3' }],
        },
        {
          id: 'wood',
          instrument: 'marimba',
          pan: -0.25,
          gain: -2,
          chords: [{ in: ['bloom'], progression: 'Gmaj7 Em9 Cadd9 D6', per: '1bar', style: 'arp-up', register: 'D4' }],
        },
        {
          id: 'ripples',
          instrument: 'ripple',
          gain: -4,
          notes: [
            { at: '1:1', duration: 0.65, velocity: 0.65 },
            { at: '3:1', duration: 0.8, velocity: 0.8 },
          ],
        },
      ],
    },
  },
];

export interface PaletteQuery {
  genre?: string;
  tier?: 'lite' | 'studio';
}

/** Convert a Studio-tier palette starter into a 100% Lite-runnable starter when `tier: 'lite'` is requested. */
const LITE_FALLBACK_MAP: Readonly<Record<string, string>> = {
  'upright-piano': 'felt-piano',
  'nylon-guitar': 'acoustic-guitar',
  'jazz-guitar': 'pluck',
  'overdrive-guitar': 'lead',
  'muted-trumpet': 'lead',
  'tenor-sax': 'lead',
  'alto-sax': 'lead',
  flute: 'bell',
  guzheng: 'acoustic-guitar',
  'pan-flute': 'lead',
  cellos: 'strings',
  violins: 'strings',
  basses: 'upright-bass',
  horns: 'pad',
  choir: 'sweep-pad',
  timpani: 'sub',
};

export function findPalettes(query: PaletteQuery = {}): PaletteSpec[] {
  const q = query.genre?.trim().toLowerCase();
  const wantLiteOnly = query.tier === 'lite';

  let list = [...PALETTES];
  if (q) {
    const scored = list
      .map((p) => {
        let s = 0;
        if (p.id === q) s += 100;
        if (p.id.includes(q) || q.includes(p.id)) s += 50;
        if (p.title.toLowerCase().includes(q)) s += 30;
        for (const kw of p.keywords) {
          if (kw === q) s += 40;
          else if (q.includes(kw) || kw.includes(q)) s += 20;
        }
        return { p, s };
      })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    if (scored.length) list = scored.map((x) => x.p);
  }

  if (!wantLiteOnly) return list;
  return list.map((p) => {
    if (p.minTier === 'lite') return p;
    const starter: ScoreInput = {
      ...p.starter,
      tracks: p.starter.tracks
        .filter((t) => t.instrument !== 'percussion' && t.instrument !== 'timpani')
        .map((t) => {
          const nextInst = t.instrument ? (LITE_FALLBACK_MAP[t.instrument] ?? t.instrument) : undefined;
          const { articulation: _a, ...rest } = t;
          void _a;
          return {
            ...rest,
            ...(nextInst ? { instrument: nextInst } : {}),
            notes: (t.notes ?? []).map(({ articulation: _na, ...nRest }) => {
              void _na;
              return nRest;
            }),
          };
        }),
    };
    return {
      ...p,
      minTier: 'lite',
      cast: p.cast
        .filter((c) => c.instrument !== 'percussion' && c.instrument !== 'timpani')
        .map((c) => ({
          ...c,
          instrument: LITE_FALLBACK_MAP[c.instrument] ?? c.instrument,
        })),
      starter,
    };
  });
}

export function formatPaletteResult(query: PaletteQuery = {}): string {
  if (!query.genre?.trim()) {
    const lines = [
      'Available ensemble palettes (call palette with { "genre": "<id>" } for the curated 5-track cast & starter score):',
      ...PALETTES.map(
        (p) =>
          `  ${p.id.padEnd(18)} [${p.minTier.padEnd(6)}] ${p.tempo.bpm} BPM — ${p.title} (${p.cast.map((c) => c.instrument).join(', ')})`,
      ),
    ];
    return lines.join('\n');
  }
  const matches = findPalettes(query).slice(0, 2);
  return matches
    .map((p) => {
      const castLines = p.cast.map(
        (c) =>
          `  - ${c.role.padEnd(8)} -> ${c.instrument}${c.studioUpgrade && query.tier !== 'lite' ? ` (Studio upgrade: ${c.studioUpgrade})` : ''}: ${c.playingTip}`,
      );
      return [
        `# Palette: ${p.id} — ${p.title} (tier: ${p.minTier})`,
        `Recommended tempo: ${p.tempo.bpm} BPM (${p.tempo.meter}${p.tempo.swing ? `, swing ${p.tempo.swing}` : ''}) | Keys: ${p.recommendedKeys.join(', ')}${p.recommendedGroove ? ` | Groove: "${p.recommendedGroove}"` : ''}`,
        'Curated 5-track complementary cast (pre-balanced gain, pan & EQ):',
        ...castLines,
        'Arrangement tips:',
        ...p.arrangementTips.map((t) => `  * ${t}`),
        'Starter score (customize progression, sections & melody, then render):',
        JSON.stringify(p.starter, null, 2),
      ].join('\n');
    })
    .join('\n\n');
}
