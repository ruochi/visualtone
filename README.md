# visualtone (Lite v0.7)

Render electronic music, indie/acoustic bands, studio & hand-percussion drums, voiceover mixes, and sound effects offline from a JSON score. Open-source TypeScript SDK/CLI/MCP paired with a prebuilt Rust synthesis core (`native/`), zero external sample downloads, Node 22.

One unified, zero-bloat score format spans two tiers (**82 total instruments**):

- **Built-in Lite Core (`25` instruments + `14` procedural `sfx`)**:
  - **3 12-Piece Drum & Percussion Kits**: `drums` (electronic/808), `acoustic-drums` (studio wood kit), `hand-perc` (cajon/conga/bongo/shaker/tambourine).
  - **22 Pitched Voices**: `bass`, `sub`, `synth-bass`, `upright-bass`, `reese-bass`, `acid-bass`, `piano`, `felt-piano`, `epiano`, `fm-epiano`, `clavinet`, `organ`, `pad`, `sweep-pad`, `strings`, `supersaw`, `acoustic-guitar`, `pluck`, `arp-pluck`, `lead`, `bell`, `marimba`.
  - Powered by the prebuilt Rust closed-loop harmonic/modal/OLA synthesis core (`.node` + universal `.wasm` fallback) — instant, offline, stereo, with zero sample downloads.
- **Studio Full Engine (`visualtonestudio`, +`57` instruments = `82` total)**:
  - Adds classical symphonic sections & soloists (`violins`, `cellos`, `horns`, `flutes`, `timpani`, `harp`, `celesta`, `choir`, …), solo jazz/film winds & brass (`tenor-sax`, `alto-sax`, `soprano-sax`, `muted-trumpet`, `trombone`, `bassoon`, `english-horn`, `bass-clarinet`, `harmonica`, `accordion`), guitars & historic keys (`nylon-guitar`, `overdrive-guitar`, `jazz-guitar`, `upright-piano`, `harpsichord`, `pipe-organ`, `folk-harp`, `dulcimer`, `bowed-psaltery`), and East-Asian/world colors (`guzheng`, `kalimba`, `balafon`, `ocarina`, `recorder`, `pan-flute`, `tubular-glock`).

## Designed for AI Models (Zero Parameter Bloat)

Adding more instruments never adds synthesizer knobs to the score. Every instrument is pre-calibrated with default loudness, stage pan, reverb space, low-cut EQ, vocal dip, and register. AI clients follow a 4-step workflow:

```bash
npx visualtone guide                        # read the concise 4-step AI composition workflow
npx visualtone palette lofi-chill           # get a curated 5-track band cast & starter JSON score
npx visualtone instruments --role lead      # filter instruments by role, genre, group, or tier
npx visualtone validate score.json
npx visualtone render score.json out.wav    # render WAV + print mix & mid-crowding coaching
```

Expose all 5 tools (`guide`, `palette`, `instruments`, `validate`, `render`) over stdio MCP:

```bash
claude mcp add visualtone -- npx visualtone mcp
# Or with visualtonestudio installed (renders all 82 instruments offline):
claude mcp add visualtonestudio -- npx vtstudio mcp
```

See [GUIDE.md](GUIDE.md) for the complete AI score-writing guide.

## Score Example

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
      "id": "gtr",
      "instrument": "acoustic-guitar",
      "chords": [
        { "in": ["intro"], "progression": "Fmaj7 Dm7 Gm9 C9", "per": "1bar", "style": "fingerpick", "register": "C4" },
        { "in": ["groove"], "progression": "Fmaj7 Dm7 Gm9 C9", "per": "1bar", "style": "strum", "register": "C4", "voicing": "open" }
      ]
    },
    {
      "id": "drums",
      "instrument": "acoustic-drums",
      "patterns": [{ "in": ["groove"], "groove": "lofi-lazy" }]
    },
    {
      "id": "bass",
      "instrument": "upright-bass",
      "follow": "gtr",
      "patterns": [{ "in": ["groove"], "grid": "1/8", "notes": "1 - . 5 1 - . 7" }]
    },
    {
      "id": "keys",
      "instrument": "felt-piano",
      "follow": "gtr",
      "patterns": [{ "in": ["groove"], "grid": "1/8", "notes": "5 - 3 1 . 2 3 -" }]
    }
  ]
}
```

### Chord Playing Styles & Drum Grooves

- **`chords[].style`**: `pad`, `block`, `stab`, `strum` (human pick/harp roll), `fingerpick` (broken-chord Travis fingerpicking), `offbeat` (`&`-of-the-beat skank/bossa comping), `arp-up`, `arp-down`, `arp-updown`.
- **`patterns[].groove`**: `four-on-the-floor`, `boom-bap`, `lofi-lazy`, `funk-pocket`, `indie-pop`, `rock-backbeat`, `bossa-nova`, `trap-halftime`, `breakbeat`, `waltz-brush` — interchangeable across `drums`, `acoustic-drums`, and `hand-perc`.

## Programmatic API

```ts
import { findPalettes, parseScore, render, renderToWav } from 'visualtone';

const [lofi] = findPalettes({ genre: 'lofi-chill', tier: 'lite' });
const wavBuffer = renderToWav(lofi.starter);
const { left, right, report, envelopes } = render(parseScore(lofi.starter), { envelopes: true });
```

## Checks

```bash
npm test                  # native .node test suite
VT_FORCE_WASM=1 npm test  # universal .wasm fallback test suite
```

## License

- **TypeScript SDK, JSON Score Schema, Palettes, Grooves, Mixer, CLI & MCP Server (`src/`, `examples/`, `GUIDE.md`)**: Open-source under the [MIT License](LICENSE).
- **Prebuilt Rust Synthesis Binary (`native/`)**: Freeware binary redistribution — free to use, bundle, and run alongside `visualtone` in personal and commercial projects; synthesis engine source code and Studio acoustic models remain part of `visualtonestudio`.
