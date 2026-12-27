# visualtone

Offline music, sound-design, and voiceover audio rendering from a zero-bloat JSON score. Open-source TypeScript SDK/CLI/MCP paired with a prebuilt Rust synthesis core + `studio.vtpak` (`native/`), **118 built-in voices**, zero sample downloads, Node 22+.

## Retrace • edit a sound from a recording

[Download the offline editor](https://github.com/ruochi/visualtone/raw/refs/heads/main/native/retrace/Retrace.html) · [Compiled downloads](https://github.com/ruochi/visualtone/releases) · [Examples and CLI](native/retrace/)

Save `Retrace.html` and open it in a browser. Five built-in sounds are ready to play. Drop in a short recording, select part of the waveform, change its pitch or texture, and export WAV or editable JSON. The WebAssembly engine runs locally. The editor works on the first 20 seconds in mono. Use recordings you can share when distributing a trace.

下载 HTML 后双击就能用。先试木门或钢琴，拖选局部并调节音色。也可导入自己的声音。导出的 WAV 能作为下方曲谱的 `clips` 轨使用。[命令行示例](native/retrace/README.md)演示了如何把敲门声和钢琴合在一起。

This GitHub build also adds `visualtone-trace` alongside the existing `visualtone` command. The score renderer and 118 instrument definitions keep their existing interfaces.

## One Unified Workflow (Built for AI & Video)

Pick an `instrument`, write a clean melody in standard **ABC notation** (with inline `"Chord"` symbols, video `at`/`to` seconds, and an `arrange` style), and place frame-accurate **CC0 spectral SFX** by seconds. `visualtone` automatically handles **humanized rubato/velocity phrasing, restrained harmony & ensemble backing, voiceover ducking, and `-16 LUFS` mastering**.

```json
{
  "tempo": { "bpm": 84, "meter": "4/4" },
  "key": "D major",
  "tracks": [
    { "id": "voice", "role": "voice", "clips": [{ "src": "vo.wav", "at": 0 }] },
    {
      "id": "act1",
      "instrument": "felt-piano",
      "arrange": "documentary",
      "at": 0,
      "to": 69.86,
      "abc": "|\"Bm\" B2 d f |\"G\" g3 f |\"D\" a2 f d |\"A\" e4 |"
    },
    { "id": "fx-swell",  "instrument": "cymbal-swell", "notes": [{ "at": 55.25, "velocity": 0.72 }] },
    { "id": "fx-impact", "instrument": "boom",         "notes": [{ "at": 55.25, "velocity": 0.72 }] },
    { "id": "fx-reveal", "instrument": "data-reveal",  "notes": [{ "at": 62.0,  "velocity": 0.75 }] }
  ]
}
```

- **Auto-arrangement styles (`arrange`)**: `"minimal"`, `"documentary"`, `"east-asian"`, `"cinematic"`, `"warm-lofi"`, `"tech-ambient"`.
- **Auto-humanization (`humanize`)**: On by default for `abc` tracks — deterministic rubato micro-timing, phrase velocity breathing, chord roll, and gentle pedal overlap.

## Quick Start (CLI & MCP)

```bash
npx visualtone guide                             # read the concise AI score-writing guide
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
  - **3 12-Piece Drum Kits**: `drums`, `acoustic-drums`, `hand-perc`.
  - **24 Pitched Voices**: `bass`, `sub`, `synth-bass`, `upright-bass`, `reese-bass`, `acid-bass`, `piano`, `felt-piano`, `epiano`, `fm-epiano`, `clavinet`, `organ`, `pad`, `sweep-pad`, `strings`, `supersaw`, `acoustic-guitar`, `pluck`, `arp-pluck`, `lead`, `bell`, `marimba`, `water-drop`, `liquid-glass`.
  - **34 Nature & CC0 Spectral FX (`family: "fx"`, no `pitch` needed)**:
    - *Nature (6)*: `droplet`, `bubble`, `ripple`, `stream`, `rain`, `wind`
    - *Transitions & Sweeps (10)*: `whoosh`, `whoosh-air`, `whoosh-fast`, `swipe`, `swoosh`, `riser`, `downlifter`, `swell`, `cymbal-swell`, `gliss-guzheng`
    - *Hits & Impacts (4)*: `impact`, `boom`, `hit`, `thud-soft`
    - *UI, Clicks & Sparkles (14)*: `pop`, `plop`, `drop-ui`, `click`, `tick`, `toggle`, `confirm`, `type`, `glitch`, `shimmer`, `chime`, `bell-tree`, `glass-ding`, `data-reveal`
- **Studio Core (`+57` voices, bundled in native Rust `studio.vtpak`, zero downloads)**:
  - Symphonic sections & soloists (`violins`, `cellos`, `horns`, `flutes`, `timpani`, `harp`, `celesta`, `choir`, …), jazz/film winds & brass (`tenor-sax`, `muted-trumpet`, `trombone`, `harmonica`, `accordion`, …), acoustic guitars & historic keys (`nylon-guitar`, `jazz-guitar`, `grand-piano`, `harpsichord`, `pipe-organ`, …), and world instruments (`guzheng`, `kalimba`, `balafon`, `ocarina`, `recorder`, `pan-flute`).

## Programmatic API

```ts
import { parseScore, render, renderToWav } from 'visualtone';

const score = {
  tempo: { bpm: 84 },
  key: 'D major',
  tracks: [
    { id: 'theme', instrument: 'felt-piano', arrange: 'documentary', at: 0, to: 16, abc: '|"Bm" B2 d f |"G" g3 f |"D" a2 f d |"A" e4 |' },
    { id: 'fx', instrument: 'whoosh-air', notes: [{ at: 8.0, velocity: 0.7 }] },
  ],
};
const wavBuffer = renderToWav(score);
const { left, right, report } = render(parseScore(score), { envelopes: true });
```

## Tests

```bash
npm test                  # native .node test suite (all 118 voices)
VT_FORCE_WASM=1 npm test  # universal .wasm fallback test suite (61 Lite voices)
```

## License

- **TypeScript SDK, JSON Score Schema, ABC/Auto-Arranger, Mixer, CLI & MCP Server (`src/`, `examples/`, `GUIDE.md`)**: [MIT License](LICENSE).
- **Prebuilt Rust Synthesis Binary & `studio.vtpak` (`native/`)**: Freeware binary redistribution — free to use, bundle, and run alongside `visualtone` in personal and commercial projects.
