# Writing a visualtone score

You are writing a JSON score that `visualtone` renders offline into a mastered WAV file across **118 built-in voices** (`61 Lite` synths/drums/liquid/nature/FX + `57 Studio` precompiled native Rust orchestral/acoustic/world voices).

**Do not browse all 118 voices at once, and do not invent mix knobs.** Every voice lives flat under `instrument` with pre-calibrated gain, pan, space, and EQ.

## Choose Your Mode First

### Mode A: Narrated Videos & Motion Graphics (Sound-Design-First — Recommended)
When scoring a narrated video or UI/motion-graphics piece (e.g. Motion Flex Layer):
1. **Keep the music minimal**: Use **1–2 warm mood-bed tracks** (e.g. `felt-piano` + `pad` or `liquid-glass`), not a dense 5-track band competing with speech.
2. **Put voiceover on `"role": "voice"`**: `clips: [{ "src": "vo.wav", "at": 0.5 }]` automatically ducks music tracks and scoops `2.5 kHz` (`duck: "auto"`).
3. **Punctuate visual beats with semantic FX**: Use flat `family: "fx"` cues (`whoosh-air`, `swipe`, `swoosh`, `plop`, `toggle`, `confirm`, `glass-ding`, `data-reveal`, `cymbal-swell`, `gliss-guzheng`, `bell-tree`, `thud-soft`) aligned to scene cuts, card entrances, and data reveals.
4. **Never change `chords` on every spoken sentence**: Speech timestamps rarely fall on musical bars. Keep chords on a steady bar grid across macro acts (`per: "1bar"` or `"2bars"`), and reserve sentence timestamps for macro acts and sparse FX hits.

### Mode B: Full Musical Tracks (4-Step Loop)
1. **Pick a palette (`palette`)**: Call `palette({ genre: "..." })` (`lofi-chill`, `indie-folk`, `cyberpunk-drive`, `funk-groove`, `synth-pop`, `tech-product`, `acid-techno`, `aqua-ringtone`, `jazz-noir`, `bossa-lounge`, `rock-anthem`, `east-asian-cinema`, `cinematic-epic`) for a balanced 5-track cast + starter JSON.
2. **Write harmony once, lock the band with `follow`**: Put `chords` on **one** harmony track, then set `"follow": "<harmonyTrackId>"` on bass, arps, and counter-melodies using chord degrees (`1 3 5 7 8 b7 9 10`).
3. **Render & read the mix report (`render`)**: Inspect `timeline`, per-track dB, 4-band spectrum, `!` issues, and `~` hints (`mid-crowding`, `off-grid-chords`, `no-melody`).
4. **Revise once**: Fix any `!` issues or `~` hints, then re-render.

## 1. Score Schema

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
    { "id": "drums", "instrument": "acoustic-drums", "patterns": [{ "in": ["groove"], "groove": "lofi-lazy" }] },
    { "id": "bass", "instrument": "upright-bass", "follow": "gtr", "patterns": [{ "in": ["groove"], "grid": "1/8", "notes": "1 - . 5 1 - . 7" }] },
    { "id": "fx", "instrument": "whoosh-air", "notes": [{ "at": "5:1", "velocity": 0.75 }] }
  ]
}
```

- **Time (`at`)**: `"bar:beat"` (`"1:1"`, `"2:2.5"`), `"sectionId"`, `"sectionId@bar:beat"`, or seconds.
- **Length (`duration`, `per`, `grid`)**: `"1bar"`, `"2bars"`, `"1/2"`, `"1/4"`, `"1/8"`, `"1/16"`, dotted `"1/4."`, triplet `"1/8t"`, or seconds.
- **Optional mix overrides (omit unless revising)**: `gain` (dB offset), `pan` (`-1..1`), `brightness` (`0..1`), `space` (`0..1`), `duck` (`"auto"`, `"off"`, or `{ "by": "drums", "amount": 0.4 }`).

## 2. Harmony, Grooves & Flat FX

- **`chords[].style`**: `"pad"`, `"block"`, `"strum"`, `"fingerpick"`, `"offbeat"`, `"stab"`, `"arp-up"`, `"arp-down"`, `"arp-updown"`. **`voicing`**: `"close"`, `"open"`, `"spread"`.
- **`follow` notation**: Chord degrees `1..10` (or `b3`, `b7`, `#4`), `.` for rest, `-` to hold (`"1 - . 5"`).
- **Drums (`drums`, `acoustic-drums`, `hand-perc`)**:
  - Built-in `"groove"`: `four-on-the-floor`, `boom-bap`, `lofi-lazy`, `funk-pocket`, `indie-pop`, `rock-backbeat`, `bossa-nova`, `trap-halftime`, `breakbeat`, `waltz-brush`.
  - Custom `"steps"`: 12 hit names (`kick`, `snare`, `clap`, `rim`, `hat`, `openhat`, `tom-low`, `tom-mid`, `tom-high`, `crash`, `ride`, `shaker`); `X` accent, `x` normal, `g` ghost, `.` rest.
- **Flat FX & Nature tracks (omit `pitch`)**: Any `family: "fx"` voice uses `notes` with no `pitch`, e.g. `{ "id": "fx", "instrument": "swipe", "notes": [{ "at": 4.2, "velocity": 0.7 }] }` (use `duration` for beds like `rain`/`stream`/`wind`). Legacy `"role": "sfx"` with `sfx: [...]` also works.
- **Dynamics & Studio Articulations**: `dynamics` accepts `"ppp".."fff"`, `0..1`, or hairpin curves `[{ "at": "1:1", "level": "p" }, { "at": "9:1", "level": "ff" }]`. Studio `articulation` supports strings (`sustain`, `marcato`, `staccato`, `pizzicato`, `tremolo`, solo violin `spiccato`), winds/brass (`sustain`, `marcato`, `staccato`), timpani (`hit`, `roll`, `roll-crescendo`). Do not set `articulation` on Lite voices.

## 3. Voice Catalog (61 Lite + 57 Studio = 118)

Query `instruments({ query: "..." })` or `instruments({ family: "fx" })` instead of listing everything. All 8 families: `keys`, `strings`, `plucked`, `winds`, `brass`, `mallets`, `drums`, `fx`.

- **Lite (`61` built-in)**:
  - *Drums (3)*: `drums`, `acoustic-drums`, `hand-perc`
  - *Bass (6)*: `bass`, `sub`, `synth-bass`, `upright-bass`, `reese-bass`, `acid-bass`
  - *Keys & Pads (10)*: `piano`, `felt-piano`, `epiano`, `fm-epiano`, `clavinet`, `organ`, `pad`, `sweep-pad`, `strings`, `supersaw`
  - *Guitars, Leads & Liquid (8)*: `acoustic-guitar`, `pluck`, `arp-pluck`, `lead`, `bell`, `marimba`, `water-drop`, `liquid-glass`
  - *Nature & FX (34, unpitched)*:
    - Nature: `droplet`, `bubble`, `ripple`, `stream`, `rain`, `wind`
    - Transitions/Sweeps: `whoosh`, `whoosh-air`, `whoosh-fast`, `swipe`, `swoosh`, `riser`, `downlifter`, `swell`, `cymbal-swell`, `gliss-guzheng`
    - Hits/Impacts: `impact`, `boom`, `hit`, `thud-soft`
    - UI/Clicks/Sparkles: `pop`, `plop`, `drop-ui`, `click`, `tick`, `toggle`, `confirm`, `type`, `glitch`, `shimmer`, `chime`, `bell-tree`, `glass-ding`, `data-reveal`
- **Studio (`+57` built-in on native Node via `studio.vtpak`)**:
  - *Guitars & Folk*: `nylon-guitar`, `overdrive-guitar`, `jazz-guitar`, `folk-harp`, `dulcimer`, `bowed-psaltery`
  - *Solo Winds & Brass*: `tenor-sax`, `alto-sax`, `soprano-sax`, `muted-trumpet`, `trombone`, `bassoon`, `english-horn`, `bass-clarinet`, `harmonica`, `accordion`, `flute`, `oboe`, `clarinet`, `piccolo`, `horn`, `trumpet`, `tuba`
  - *Symphonic Sections & Choir*: `violins`, `violins2`, `violas`, `cellos`, `basses`, `violin`, `cello`, `flutes`, `oboes`, `clarinets`, `bassoons`, `horns`, `trumpets`, `trombones`, `choir`
  - *Keys, Concert Percussion & World*: `grand-piano`, `upright-piano`, `harpsichord`, `pipe-organ`, `renaissance-organ`, `celesta`, `harp`, `timpani`, `percussion` (22 hits), `glockenspiel`, `xylophone`, `chimes`, `tubular-glock`, `guzheng`, `kalimba`, `balafon`, `ocarina`, `recorder`, `pan-flute`

## 4. Three Rules for Musical Results

1. **Spread registers vertically**: Bass `E1–C3`, chords `G3–G4`, melodies/arps `G4–C6`. Never stack 4 tracks in `C3–C5`.
2. **Shape an arc**: Start sparse (`intro`), add rhythm/bass (`groove`), save widest synth/brass/choir for `climax`, strip back for `outro`.
3. **Use built-in voices directly**: On native Node, all 118 voices render out of the box (including `guzheng`, `pan-flute`, `violins`, `horns`, `choir`). Never hand-code additive synths via `registerVoice()` to replace built-in instruments.
