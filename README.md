# visualtone

Offline music, sound-design, and voiceover audio rendering from a zero-bloat JSON score. Open-source TypeScript SDK/CLI/MCP paired with a prebuilt Rust synthesis core + `studio.vtpak` (`native/`), **118 built-in voices**, zero sample downloads, Node 22+.

## Best Way to Use visualtone

Pick the workflow that matches your project:

1. **Narrated Videos & Motion Graphics (Sound-Design-First — Recommended)**
   Keep the music minimal (**1–2 warm bed tracks** like `felt-piano`, `pad`, or `liquid-glass`), put narration on a `"role": "voice"` track (`duck: "auto"` scoops room automatically), and punctuate visual transitions and UI moments with semantic spectral SFX (`whoosh-air`, `swipe`, `swoosh`, `plop`, `toggle`, `confirm`, `glass-ding`, `data-reveal`, `cymbal-swell`, `gliss-guzheng`, `bell-tree`, `thud-soft`).
2. **Full Musical Tracks (4-Step AI Loop)**
   1. `palette` — pick a genre cast + starter score (`lofi-chill`, `indie-folk`, `cyberpunk-drive`, `funk-groove`, `synth-pop`, `tech-product`, `aqua-ringtone`, `jazz-noir`, `bossa-lounge`, `rock-anthem`, `east-asian-cinema`, `cinematic-epic`, `acid-techno`).
   2. `chords` + `follow` — write harmony once on one track and lock bass/melody with chord degrees (`1 3 5 7`).
   3. `render` — render offline WAV and read the automatic mix/masking report.
   4. Revise once if `!` issues or `~` hints appear.

## Quick Start (CLI & MCP)

```bash
npx visualtone guide                             # read the concise AI score-writing guide
npx visualtone palette lofi-chill                # curated 5-track cast & starter JSON
npx visualtone instruments --family fx           # browse 34 nature, transition & UI SFX
npx visualtone instruments --role lead --genre jazz
npx visualtone validate score.json
npx visualtone render score.json out.wav         # render WAV + print mix coaching
```

Connect all 5 tools (`guide`, `palette`, `instruments`, `validate`, `render`) over stdio MCP — one server covers all 118 voices natively on Node:

```bash
claude mcp add visualtone -- npx visualtone mcp
```

See [GUIDE.md](GUIDE.md) for the complete AI score-writing reference.

## 118 Built-in Voices (61 Lite + 57 Studio)

Every voice lives flat under `instrument` with pre-calibrated loudness, pan, space, and EQ across 8 families (`keys`, `strings`, `plucked`, `winds`, `brass`, `mallets`, `drums`, `fx`):

- **Lite Core (`61` voices, native `.node` + universal `.wasm` fallback)**:
  - **3 12-Piece Drum Kits**: `drums` (808/electronic), `acoustic-drums` (studio kit), `hand-perc` (cajon/conga/bongo/shaker).
  - **24 Pitched Synths & Acoustic Voices**: `bass`, `sub`, `synth-bass`, `upright-bass`, `reese-bass`, `acid-bass`, `piano`, `felt-piano`, `epiano`, `fm-epiano`, `clavinet`, `organ`, `pad`, `sweep-pad`, `strings`, `supersaw`, `acoustic-guitar`, `pluck`, `arp-pluck`, `lead`, `bell`, `marimba`, `water-drop`, `liquid-glass`.
  - **34 Nature & CC0 Spectral FX (`family: "fx"`, no `pitch` needed)**:
    - *Nature (6)*: `droplet`, `bubble`, `ripple`, `stream`, `rain`, `wind`
    - *Transitions & Sweeps (10)*: `whoosh`, `whoosh-air`, `whoosh-fast`, `swipe`, `swoosh`, `riser`, `downlifter`, `swell`, `cymbal-swell`, `gliss-guzheng`
    - *Hits & Impacts (4)*: `impact`, `boom`, `hit`, `thud-soft`
    - *UI, Clicks & Sparkles (14)*: `pop`, `plop`, `drop-ui`, `click`, `tick`, `toggle`, `confirm`, `type`, `glitch`, `shimmer`, `chime`, `bell-tree`, `glass-ding`, `data-reveal`
- **Studio Core (`+57` voices, bundled in native Rust `studio.vtpak`, zero downloads)**:
  - Symphonic sections & soloists (`violins`, `cellos`, `horns`, `flutes`, `timpani`, `harp`, `celesta`, `choir`, …), jazz/film winds & brass (`tenor-sax`, `muted-trumpet`, `trombone`, `harmonica`, `accordion`, …), acoustic guitars & historic keys (`nylon-guitar`, `jazz-guitar`, `grand-piano`, `harpsichord`, `pipe-organ`, …), and world instruments (`guzheng`, `kalimba`, `balafon`, `ocarina`, `recorder`, `pan-flute`).

## Minimal Score Example

```json
{
  "tempo": { "bpm": 96, "meter": "4/4", "swing": 0.12 },
  "key": "F major",
  "sections": [
    { "id": "intro", "at": "1:1" },
    { "id": "groove", "at": "5:1" }
  ],
  "tracks": [
    {
      "id": "keys",
      "instrument": "felt-piano",
      "chords": [
        { "in": ["intro", "groove"], "progression": "Fmaj7 Dm7 Gm9 C9", "per": "1bar", "style": "pad", "register": "C4" }
      ]
    },
    {
      "id": "bass",
      "instrument": "upright-bass",
      "follow": "keys",
      "patterns": [{ "in": ["groove"], "grid": "1/8", "notes": "1 - . 5 1 - . 7" }]
    },
    {
      "id": "drums",
      "instrument": "acoustic-drums",
      "patterns": [{ "in": ["groove"], "groove": "lofi-lazy" }]
    },
    {
      "id": "fx",
      "instrument": "whoosh-air",
      "notes": [{ "at": "5:1", "velocity": 0.75 }]
    }
  ]
}
```

## Programmatic API

```ts
import { findPalettes, parseScore, render, renderToWav } from 'visualtone';

const [lofi] = findPalettes({ genre: 'lofi-chill' });
const wavBuffer = renderToWav(lofi.starter);
const { left, right, report, envelopes } = render(parseScore(lofi.starter), { envelopes: true });
```

## Tests

```bash
npm test                  # native .node test suite (all 118 voices)
VT_FORCE_WASM=1 npm test  # universal .wasm fallback test suite (61 Lite voices)
```

## License

- **TypeScript SDK, JSON Score Schema, Palettes, Grooves, Mixer, CLI & MCP Server (`src/`, `examples/`, `GUIDE.md`)**: [MIT License](LICENSE).
- **Prebuilt Rust Synthesis Binary & `studio.vtpak` (`native/`)**: Freeware binary redistribution — free to use, bundle, and run alongside `visualtone` in personal and commercial projects.
