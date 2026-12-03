# Writing a visualtone score

You are writing a JSON score that `visualtone` renders offline into a mastered WAV file across **all 104 built-in voices** (47 Lite synths/drums/liquid/nature/FX + 57 precompiled native Rust Studio orchestral/acoustic/world voices).

**Do not browse all 104 voices at once, and do not invent mix knobs.** Every voice — whether musical instrument, liquid synth, nature ambience, or transition SFX — lives flat under `instrument` with pre-calibrated gain, pan, space, and EQ. Follow this 4-step loop:

1. **Pick a palette (`palette`)**: Call `palette({ genre: "..." })` (e.g. `"lofi-chill"`, `"indie-folk"`, `"cyberpunk-drive"`, `"funk-groove"`, `"synth-pop"`, `"tech-product"`, `"acid-techno"`, `"aqua-ringtone"`, `"jazz-noir"`, `"bossa-lounge"`, `"rock-anthem"`, `"east-asian-cinema"`, `"cinematic-epic"`). It gives you a pre-balanced **5-track complementary cast** (`rhythm / bass / harmony / lead / texture`) and a working starter JSON.
2. **Write harmony once, lock the band with `follow`**: Put `chords` on **one** primary harmony track, then set `"follow": "<harmonyTrackId>"` on bass, arpeggio, and counter-melody tracks using chord degrees (`1`, `3`, `5`, `7`, `8`, `b7`, `9`, `10`). Nothing clashes or drifts out of key.
3. **Render & read the ear (`render`)**: Call `render` and read the returned mix report (`timeline`, per-track dB/share, 4-band spectrum, `!` issues, and `~` coaching hints such as `mid-crowding`).
4. **Revise once**: Fix any `!` issues (`out-of-key`, `out-of-range`, `pattern-fit`, `flat-velocity`, `voice-masked`) or `~` mix hints, then re-render.

## 1. Score shape (zero-bloat schema)

```json
{
  "tempo": { "bpm": 96, "meter": "4/4", "swing": 0.12 },
  "key": "F major",
  "sections": [
    { "id": "intro",  "at": "1:1" },
    { "id": "groove", "at": "5:1" },
    { "id": "outro",  "at": "13:1" }
  ],
  "tracks": [
    {
      "id": "gtr",
      "instrument": "acoustic-guitar",
      "chords": [
        { "in": ["intro"], "progression": "Fmaj7 Dm7 Gm9 C9", "per": "1bar", "style": "fingerpick", "register": "C4" },
        { "in": ["groove", "outro"], "progression": "Fmaj7 Dm7 Gm9 C9", "per": "1bar", "style": "strum", "register": "C4", "voicing": "open" }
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
      "patterns": [{ "in": ["groove", "outro"], "grid": "1/8", "notes": "1 - . 5 1 - . 7" }]
    },
    {
      "id": "melody",
      "instrument": "felt-piano",
      "follow": "gtr",
      "patterns": [{ "in": ["groove"], "grid": "1/8", "notes": "5 - 3 1 . 2 3 -" }]
    }
  ]
}
```

- **Time (`at`)**: `"bar:beat"` (`"1:1"`, `"5:1"`, `"2:2.5"`), `"sectionId"`, `"sectionId@bar:beat"`, or seconds.
- **Length (`duration`, `per`, `grid`)**: `"1bar"`, `"2bars"`, `"1/2"`, `"1/4"`, `"1/8"`, `"1/16"`, dotted `"1/4."`, triplet `"1/8t"`, or seconds.
- **Track mix fields (optional — leave omitted unless revising)**: `gain` (dB offset, default `0`), `pan` (`-1..1`), `brightness` (`0..1`), `space` (`0..1`), `duck` (`"auto"`, `"off"`, or `{ "by": "drums", "amount": 0.4 }`). Unknown fields fail with a suggestion.

## 2. Harmony, playing styles & `follow`

One `chords` entry generates smooth voice-led harmony across sections:
- **`progression`**: `"Fmaj7 Dm9 Gm7 C13"`, `"Em7 A7 Dmaj7 Bm7"`, `"Cm Fm G7 Cm"`, slash chords `"C/E"`.
- **`style`** (adapts automatically to guitars, harps, keys, and synths):
  - `"pad"` (seamless held bed), `"block"` (90% length), `"strum"` (human upward pick/harp roll),
  - `"fingerpick"` (broken-chord Travis fingerpicking across low-to-high chord tones),
  - `"offbeat"` (crisp `&`-of-the-beat skank/bossa/funk comping),
  - `"stab"` (short rhythmic hits), `"arp-up"`, `"arp-down"`, `"arp-updown"` (optional 16th `"rhythm": "x..x..x."`).
- **`voicing`**: `"close"` (compact), `"open"` (raised middle voice — best for guitars/strings/horns), `"spread"` (root down an octave).
- **`follow`**: Any track with `"follow": "gtr"` can write chord degrees (`1 2 3 4 5 6 7 8 9 10`, or chromatic `b3 b7 #4`) in `patterns[].notes` or `notes[].pitch`. Use `.` for rest and `-` to hold the previous note (`"1 - . 5"`).

## 3. Drums & built-in grooves

All three 12-piece drum kits — `"drums"` (electronic/808), `"acoustic-drums"` (studio wood kit), and `"hand-perc"` (cajon/conga/bongo/shaker) — share the exact same 12 hit names:
`kick`, `snare`, `clap`, `rim`, `hat`, `openhat`, `tom-low`, `tom-mid`, `tom-high`, `crash`, `ride`, `shaker`.

- **One-word grooves (`"groove"`)**: `"four-on-the-floor"`, `"boom-bap"`, `"lofi-lazy"`, `"funk-pocket"`, `"indie-pop"`, `"rock-backbeat"`, `"bossa-nova"`, `"trap-halftime"`, `"breakbeat"`, `"waltz-brush"`.
- **Custom or layered `steps`**: `{ "kick": "X..g..x...x.....", "snare": "....X..g....X..." }` (`X` = accent `1.0`, `x` = normal `0.8`, `g` = ghost `0.35`, `.` = rest; `|` and spaces are visual dividers only). You can combine `"groove"` + `"steps"` to override individual drums.

## 4. Flat unified voice catalog (47 Lite + 57 Studio = 104)

All voices live flat under `instrument` and belong to **one of 8 mutually-exclusive families**: `keys`, `strings`, `plucked`, `winds`, `brass`, `mallets`, `drums`, `fx`. Query `instruments({ query: "water" })` or `instruments({ family: "fx" })` or `instruments({ role: "lead", genre: "jazz" })` instead of listing everything:
- **Lite (`visualtone`, 47 built-in)**:
  - *Drums (3)*: `drums`, `acoustic-drums`, `hand-perc`
  - *Bass (6)*: `bass`, `sub`, `synth-bass`, `upright-bass`, `reese-bass`, `acid-bass`
  - *Keys & Pads (10)*: `piano`, `felt-piano`, `epiano`, `fm-epiano`, `clavinet`, `organ`, `pad`, `sweep-pad`, `strings`, `supersaw`
  - *Guitars, Plucks, Leads & Mallets (8)*: `acoustic-guitar`, `pluck`, `arp-pluck`, `lead`, `bell`, `marimba`, `water-drop` (Minnaert pitched liquid melody), `liquid-glass` (bowed glass + bubble pad)
  - *Nature & FX (20, unpitched)*: `droplet`, `bubble`, `ripple`, `stream`, `rain`, `wind`, plus `whoosh`, `riser`, `downlifter`, `swell`, `impact`, `boom`, `hit`, `pop`, `click`, `tick`, `type`, `glitch`, `shimmer`, `chime`
- **Studio (`visualtonestudio`, +57 acoustic, orchestral, solo & world)**:
  - *Guitars & Folk Strings*: `nylon-guitar`, `overdrive-guitar`, `jazz-guitar`, `folk-harp`, `dulcimer`, `bowed-psaltery`
  - *Solo Jazz/Film Winds & Brass*: `tenor-sax`, `alto-sax`, `soprano-sax`, `muted-trumpet`, `trombone`, `bassoon`, `english-horn`, `bass-clarinet`, `harmonica`, `accordion`, `flute`, `oboe`, `clarinet`, `piccolo`, `horn`, `trumpet`, `tuba`
  - *Symphonic Sections & Choir*: `violins`, `violins2`, `violas`, `cellos`, `basses`, `violin`, `cello`, `flutes`, `oboes`, `clarinets`, `bassoons`, `horns`, `trumpets`, `trombones`, `choir`
  - *Keys, Concert Percussion & World*: `grand-piano`, `upright-piano`, `harpsichord`, `pipe-organ`, `renaissance-organ`, `celesta`, `harp`, `timpani`, `percussion` (22 hits), `glockenspiel`, `xylophone`, `chimes`, `tubular-glock`, `guzheng`, `kalimba`, `balafon`, `ocarina`, `recorder`, `pan-flute`

## 5. Dynamics, orchestral articulations, voice ducking & flat FX

- **Dynamics (`dynamics` on score or track)**: Marks `"ppp" "pp" "p" "mp" "mf" "f" "ff" "fff"` or `0..1`, or hairpin curves `[{ "at": "1:1", "level": "p" }, { "at": "9:1", "level": "ff" }]`. Sustained Studio strings, winds, brass, and rolls swell continuously mid-note!
- **Studio articulations (`articulation`)**: Strings (`sustain`, `marcato`, `staccato`, `pizzicato`, `tremolo`, solo violin `spiccato`), winds/brass (`sustain`, `marcato`, `staccato`), timpani (`hit`, `roll`, `roll-crescendo`). Do not set `articulation` on Lite synth tracks.
- **Flat nature & FX tracks (omit `pitch`)**: Any `family: "fx"` voice (`rain`, `stream`, `ripple`, `droplet`, `bubble`, `wind`, `whoosh`, `riser`, `chime`, etc.) can be written just like an instrument track with `notes` and **no `pitch`**: `{ "id": "rain", "instrument": "rain", "notes": [{ "at": "1:1", "duration": "4bars", "velocity": 0.5 }] }`. Legacy `"role": "sfx"` with `sfx: [...]` also remains supported.
- **Video narration**: Put voiceover clips on a `"role": "voice"` track (`clips: [{ "src": "vo.wav", "at": 0.5 }]`) — all `"role": "music"` tracks duck and scoop `2.5 kHz` automatically (`duck: "auto"`).

## 6. Three rules that make AI music sound human

1. **Spread registers vertically**: Bass in `E1–C3`, chords in `G3–G4`, arpeggios/melodies in `G4–C6`. Never stack 4 tracks in `C3–C5`.
2. **Build an arc across sections**: Start with 2–3 tracks (`intro`), add drums & bass (`verse`/`groove`), bring in the widest synth/brass/choir only at the `climax`, and strip back for the `outro`. Aim for `10–14 dB` loudness range on long pieces.
3. **Write a theme motif & leave air**: Never ship a long track made solely of `chords` pads and automatic arpeggios. Include at least one recurring 4–8 note melodic motif (with rests `.` and ties `-`) that evolves across acts.

## 7. Scoring narrated videos (voiceover timelines) & Studio vs Lite

- **Speech sections are NOT musical bars**: When a video engine (such as Motion Flex Layer) imports TTS/voiceover sentence timestamps as `sections`, those timestamps rarely fall on musical beats. **Never change `chords` on every spoken sentence** — it tears harmony away from the drum/bass beat grid. Keep chord progressions and looping patterns on an independent bar grid across macro acts (`per: "1bar"` or `"2bars"`), and use sentence timestamps only for macro act boundaries and sparse dramatic/foley hits.
- **Use built-in acoustic & world voices directly**: On native Node (macOS/Linux), `visualtone` ships the precompiled Rust core + `studio.vtpak` covering **all 104 voices** out of the box (including `guzheng`, `pan-flute`, `pipe-organ`, `violins`, `cellos`, `horns`, `timpani`, and `choir`). Never hand-code simplified additive synths via `registerVoice()` to replace built-in instruments — call them directly by name! (Only the pure WASM fallback is limited to the 47 Lite voices.)

