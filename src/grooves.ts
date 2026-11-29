/**
 * Built-in drum groove macros so AI models can get authentic, pocketed rhythms
 * with ghost notes (`g`) and accents (`X`) in one word (`"groove": "lofi-lazy"`),
 * and swap freely across `"drums"`, `"acoustic-drums"`, and `"hand-perc"`.
 */
import type { DrumName } from './instruments.js';

export const GROOVE_NAMES = [
  'four-on-the-floor',
  'boom-bap',
  'lofi-lazy',
  'funk-pocket',
  'indie-pop',
  'rock-backbeat',
  'bossa-nova',
  'trap-halftime',
  'breakbeat',
  'waltz-brush',
] as const;

export type GrooveName = (typeof GROOVE_NAMES)[number];

export interface GrooveDef {
  grid: string;
  description: string;
  steps: Partial<Record<DrumName, string>>;
}

export const GROOVES: Readonly<Record<GrooveName, GrooveDef>> = {
  'four-on-the-floor': {
    grid: '1/16',
    description: 'Driving house / synth-pop / dance 4-on-the-floor pulse with offbeat open hats',
    steps: {
      kick: 'X...x...X...x...',
      snare: '....X.......X...',
      clap: '............x...',
      hat: 'x.g.x.g.x.g.x.g.',
      openhat: '..x...x...x...x.',
    },
  },
  'boom-bap': {
    grid: '1/16',
    description: 'Classic 90s hip-hop / chillhop pocket with ghosted kicks and crisp backbeat',
    steps: {
      kick: 'X..g..x...x.....',
      snare: '....X..g....X..g',
      hat: 'x.x.x.x.x.x.x.x.',
      openhat: '..............x.',
    },
  },
  'lofi-lazy': {
    grid: '1/16',
    description: 'Intimate dusty lo-fi beat with rimshot/snare, shaker texture, and sparse kick',
    steps: {
      kick: 'X......gx.x.....',
      rim: '....X.......X...',
      hat: 'x.g.x.g.x.g.x.g.',
      shaker: '..g...g...g...g.',
    },
  },
  'funk-pocket': {
    grid: '1/16',
    description: 'Syncopated 16th-note funk groove with snare ghost notes and open-hat bark',
    steps: {
      kick: 'X..x..x...x..g..',
      snare: '....X..g.g..X..g',
      hat: 'Xgx.xgx.Xgx.xg..',
      openhat: '..............x.',
    },
  },
  'indie-pop': {
    grid: '1/16',
    description: 'Upbeat indie / folk-pop groove with tambourine/shaker lift',
    steps: {
      kick: 'X.....x.X.x.....',
      snare: '....X.......X...',
      hat: 'x.x.x.x.x.x.x.x.',
      shaker: 'g.x.g.x.g.x.g.x.',
    },
  },
  'rock-backbeat': {
    grid: '1/16',
    description: 'Energetic rock / anthem beat with ride/hat drive and bar-end tom fill accent',
    steps: {
      kick: 'X...x.x...x.....',
      snare: '....X.......X..g',
      ride: 'X.x.x.x.X.x.x.x.',
      hat: '....x.......x...',
      'tom-mid': '..............x.',
      'tom-low': '...............x',
    },
  },
  'bossa-nova': {
    grid: '1/16',
    description: 'Authentic 2-bar Brazilian bossa nova clave rimshot, heartbeat kick, and shaker',
    steps: {
      kick: 'X..xX..xX..xX..xX..xX..xX..xX..x',
      rim: 'X..x..x...x..x....x..x..x...x...',
      hat: 'x.g.x.g.x.g.x.g.x.g.x.g.x.g.x.g.',
      shaker: 'gxgxgxgxgxgxgxgxgxgxgxgxgxgxgxgx',
    },
  },
  'trap-halftime': {
    grid: '1/16',
    description: 'Modern half-time electronic / cyberpunk / trap groove with rolling hats',
    steps: {
      kick: 'X.....x...x...g.',
      snare: '........X.......',
      clap: '........x.......',
      hat: 'x.x.xxx.x.x.xxxx',
      openhat: '......x.........',
    },
  },
  breakbeat: {
    grid: '1/16',
    description: 'Syncopated Amen/DnB/electronic breakbeat with ghost snares',
    steps: {
      kick: 'X.x.......x.....',
      snare: '....X..g.g..X..g',
      hat: 'X.x.x.x.X.x.x.x.',
      ride: 'x...x...x...x...',
    },
  },
  'waltz-brush': {
    grid: '1/8',
    description: 'Gentle 3/4 waltz / film / jazz-ballad 6-eighth pulse (use with meter "3/4" or "6/8")',
    steps: {
      kick: 'X.....',
      rim: '..x.x.',
      ride: 'X.x.x.',
      shaker: '.g.g.g',
    },
  },
};
