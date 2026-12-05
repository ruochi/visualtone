# Writing a visualtone score

You are writing a JSON score that `visualtone` renders offline into a mastered WAV file across **118 built-in voices** (`61 Lite` synths/drums/liquid/nature/FX + `57 Studio` precompiled native Rust orchestral/acoustic/world voices).

**Follow ONE unified workflow: pick an `instrument`, write standard `abc` notation for music (with `arrange` so the engine handles harmony, ensemble backing, and humanization automatically), and place frame-accurate `fx` cues by seconds.**

## 1. The Standard Score Shape

```json
{
  "tempo": { "bpm": 84, "meter": "4/4" },
  "key": "D major",
  "tracks": [
    {
      "id": "voice",
      "role": "voice",
      "clips": [{ "src": "vo.wav", "at": 0 }]
    },
    {
      "id": "act1",
      "instrument": "felt-piano",
      "arrange": "documentary",
      "at": 0,
      "to": 69.86,
      "abc": "|\"Bm\" B2 d f |\"G\" g3 f |\"D\" a2 f d |\"A\" e4 |"
    },
    {
      "id": "act2",
      "instrument": "guzheng",
      "arrange": "east-asian",
      "at": 69.86,
      "to": 134.3,
      "abc": "|\"D\" d2 e f |\"G\" g3 e |\"Bm\" f2 d B |\"A\" A4 |"
    },
    {
      "id": "fx-wind",
      "instrument": "wind",
      "notes": [{ "at": 134.3, "duration": 8.5, "velocity": 0.5 }]
    },
    {
      "id": "fx-swell",
      "instrument": "cymbal-swell",
      "notes": [{ "at": 55.25, "velocity": 0.72 }, { "at": 133.56, "velocity": 0.75 }]
    },
    {
      "id": "fx-impact",
      "instrument": "boom",
      "notes": [{ "at": 55.25, "velocity": 0.72 }, { "at": 133.56, "velocity": 0.78 }]
    },
    {
      "id": "fx-reveal",
      "instrument": "data-reveal",
      "notes": [{ "at": 193.34, "velocity": 0.75 }]
    }
  ]
}
```

### Why this works every time
1. **Write ONE clean melody per act in standard `abc`**: Include inline chord marks (`"Bm"`, `"G"`, `"D"`, `"A"`) and leave rests (`z2`, `z4`) so the melody breathes. Do **not** manually write 10+ accompaniment tracks or mechanical 1/8-note loops.
2. **Align acts directly by video seconds (`at` / `to`)**: Set `at` and `to` to your exact scene/act timestamps (in seconds). Inside `[at, to]`, the music plays at steady BPM, loops smoothly if needed, and tapers gently before `to`. Leave gaps between acts (e.g. `134.3–143.5s`) for breath or `wind`.
3. **Let `arrange` add restrained harmony & ensemble backing automatically**:
   - `"minimal"` — soft low `cellos` root only
   - `"documentary"` — `cellos` root + subtle warm `pad` (voiceover-safe)
   - `"east-asian"` — `cellos` root + sparse high `harp` shimmer
   - `"cinematic"` — `cellos` + restrained `strings` swell + sparse `harp` air
   - `"warm-lofi"` — `upright-bass` + soft warm `pad`
   - `"tech-ambient"` — `sub` pulse + airy `liquid-glass`
   Every `abc` track is **automatically humanized** (natural rubato, phrase velocity arch, chord roll, pedal breathing) and automatically ducks for `"role": "voice"`.
4. **Place semantic `fx` cues directly at visual timestamps (`at`)**:
   - Omit `pitch` on all `family: "fx"` voices.
   - **Anchor rule**: `cymbal-swell`, `riser`, `swell`, and `whoosh`/`whoosh-air` already anchor their **peak/arrival** at `at` — put `at` directly on the visual hit timestamp (do **not** subtract 1.2s manually!).
   - Keep `fx` gains near `0` (default pre-calibrated) and `velocity` around `0.6–0.8` so SFX stay crisp and audible.

## 2. ABC Quick Reference

- **Notes**: `C D E F G A B` = octave 4 (`C4..B4`), `c d e f g a b` = octave 5 (`C5..B5`), `,` lowers an octave (`A,`), `'` raises an octave (`c'`).
- **Accidentals**: `^` sharp, `_` flat, `=` natural (key signature from score `key` or `K:` applies automatically).
- **Durations** (default unit `L:1/8`): `A` = 1/8, `A2` = 1/4, `A4` = 1/2, `A/2` = 1/16, `A- A` = tie, `z2` = quarter rest, `[DFa]2` = chord, `(3ABC` = triplet, `A>B` = dotted rhythm.
- **Inline chords**: `"Bm"`, `"Gmaj7"`, `"Dadd9"`, `"A/C#"` directly before notes.

## 3. Voice Catalog (61 Lite + 57 Studio = 118)

Query `instruments({ query: "..." })` or `instruments({ family: "fx" })` instead of listing everything. All 8 families: `keys`, `strings`, `plucked`, `winds`, `brass`, `mallets`, `drums`, `fx`.

- **Recommended Lead / Solo Voices**: `felt-piano`, `grand-piano`, `guzheng`, `nylon-guitar`, `acoustic-guitar`, `harp`, `folk-harp`, `epiano`, `cello`, `violin`, `pan-flute`, `water-drop`, `liquid-glass`.
- **34 Built-in Nature & CC0 Spectral FX (`family: "fx"`, omit `pitch`)**:
  - *Nature (6)*: `droplet`, `bubble`, `ripple`, `stream`, `rain`, `wind`
  - *Transitions & Sweeps (10)*: `whoosh`, `whoosh-air`, `whoosh-fast`, `swipe`, `swoosh`, `riser`, `downlifter`, `swell`, `cymbal-swell`, `gliss-guzheng`
  - *Hits & Impacts (4)*: `impact`, `boom`, `hit`, `thud-soft`
  - *UI, Clicks & Sparkles (14)*: `pop`, `plop`, `drop-ui`, `click`, `tick`, `toggle`, `confirm`, `type`, `glitch`, `shimmer`, `chime`, `bell-tree`, `glass-ding`, `data-reveal`
- **Full 118-Voice Native Core**: On native Node, all 61 Lite + 57 Studio voices (`violins`, `cellos`, `horns`, `timpani`, `choir`, `guzheng`, `pipe-organ`, etc.) render offline out of the box. Never hand-code additive synths via `registerVoice()` to replace built-in voices.

## 4. Render, Check & Revise Once

Call `render` and check the mix report (`loudness`, `limiter`, 4-band spectrum, `!` issues, `~` hints). Fix any `!` issue once, then ship.

*(Note: Low-level `chords`, `patterns`, `follow`, `groove`, and `dynamics` fields remain supported for backward compatibility, but prefer `abc` + `arrange` + flat `fx` for all new scores.)*
