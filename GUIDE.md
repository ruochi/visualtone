# Writing a visualtone score

This guide is for a model that writes music as JSON. You cannot hear the result. The renderer gives you numbers instead. Write the score, render it, read the analysis, revise.

```
visualtone guide                      this text
visualtone instruments                names, ranges, articulations
visualtone validate score.json        errors and musical issues, no audio
visualtone render score.json out.wav  audio plus analysis
```

The same tools are available over MCP (`visualtone mcp`): `guide`, `instruments`, `validate`, `render`.

## 1. Plan before you write notes

Decide these first and write them down as `tempo`, `key` and `sections`:

1. **Form.** A section is a span with one job: introduce, build, climax, release. Give each a bar count. A 2–4 minute piece has 4–8 sections. Changes come at section boundaries, every 4 or 8 bars.
2. **Theme.** One melody, 2–8 bars, that the whole piece is about. Bring it back in different instruments, registers and harmonies. A piece without a returning theme sounds like random notes.
3. **Harmony per section.** A chord progression, one chord per bar or per half bar.
4. **Dynamic arc.** Where the quietest and loudest moments are. Orchestral music lives on contrast: pp to ff is about 20 dB. Do not keep everything at mf.
5. **Who plays what.** Melody, harmony (sustained), bass, and rhythm/motion. In each section, decide which family carries the melody.

## 2. Score shape

```json
{
  "tempo": { "bpm": 76, "meter": "4/4" },
  "key": "D minor",
  "sections": [
    { "id": "intro", "at": "1:1" },
    { "id": "theme", "at": "9:1" },
    { "id": "climax", "at": "25:1" },
    { "id": "coda", "at": "33:1" }
  ],
  "duration": 120,
  "tracks": [ ... ],
  "mix": { "loudness": -18 }
}
```

- `sections[].at` is seconds or `"bar:beat"`. Bars and beats are 1-based.
- `duration` (seconds) ends the piece. Leave it out and the piece ends after the last note.
- `mix.loudness`: -18 LUFS for orchestral (leaves room for dynamics), -14 to -16 for pop and electronic.
- Unknown fields are errors. The message tells you the field you probably meant.

## 3. Time

Every start is `at`, every length is `duration`:

| write | means |
|---|---|
| `"5:1"` | bar 5, beat 1 |
| `"5:2.5"` | bar 5, halfway between beats 2 and 3 |
| `"theme"` | start of section `theme` |
| `"theme@3:1"` | bar 3 of section `theme` |
| `"1/4"`, `"1/8"`, `"1/2."`, `"2bar"` | lengths: quarter, eighth, dotted half, two bars |
| `12.5` | seconds |

For anything rhythmic, use `patterns` (a grid) instead of many `notes`.

## 4. Tracks

```json
{
  "id": "vln1",
  "instrument": "violins",
  "articulation": "sustain",
  "dynamics": [{ "at": "1:1", "level": "pp" }, { "at": "9:1", "level": "mf" }, { "at": "25:1", "level": "ff" }],
  "notes": [ { "at": "9:1", "pitch": "A4", "duration": "1/2" } ],
  "patterns": [ { "in": ["theme"], "grid": "1/8", "notes": "D5 - - E5 F5 - G5 A5" } ],
  "chords": [ { "in": ["intro"], "progression": "Dm | Bb | Gm | A7", "style": "pad", "register": "D4" } ]
}
```

A track can mix `notes`, `patterns` and `chords`. Each of them, and each note, can set its own `articulation`.

- `gain` (dB) and `pan` (-1 left, 1 right) are optional. Instruments already sit at a balanced level and a standard seating position. Change gain by ±3 dB to bring a line forward or back.
- `space` (0–1) is the reverb send. Defaults are set per instrument; leave them.

### Pitches

`"C4"` is middle C. `"F#3"`, `"Bb2"`. Or a MIDI number.

On a track with `follow` (or its own `chords`), degrees `1 3 5 7 8 b7 #4 9` resolve against the chord sounding at that moment. This is the easiest way to write a bass line or counter-melody that fits the harmony.

### Patterns

One token per grid step, separated by spaces. `.` is a rest, `-` holds the previous note. `|` is a bar line for reading only.

```json
{ "in": ["theme"], "grid": "1/8", "notes": "D4 . F4 . A4 - - . | G4 . E4 . C#4 - - ." }
```

A pattern loops through every section in `in` and restarts at each one. Make its length a whole number of bars: with `grid: "1/8"` in 4/4, a bar is 8 tokens. The validator warns (`pattern-fit`) when a pattern does not divide its section.

### Chords

```json
{ "in": ["theme"], "progression": "Dm | Gm/Bb | A7sus4 A7 | Dm", "per": "1bar", "style": "pad", "register": "D4", "voicing": "open" }
```

`style`: `pad` and `block` hold, `stab` hits on a `rhythm` (`"x...x.x."`), `strum`, `arp-up`, `arp-down` and `arp-updown` play one tone per step. Voices move to the nearest note of the next chord. `per` sets how long each chord lasts and may hold several chords in one bar (`"per": "1/2"`).

## 5. Orchestral instruments

They play real recordings (Sonatina Symphonic Orchestra). `visualtone instruments` lists all of them.

| family | sections (several players) | solo |
|---|---|---|
| strings | `violins` `violins2` `violas` `cellos` `basses` | `violin` `cello` |
| woodwinds | `flutes` `oboes` `clarinets` `bassoons` | `piccolo` `flute` `oboe` `clarinet` |
| brass | `horns` `trumpets` `trombones` `tuba` | `horn` `trumpet` |
| percussion | `timpani` `percussion` `glockenspiel` `xylophone` `chimes` | |
| other | `harp` `celesta` `grand-piano` `choir` | |

### Articulations

| articulation | sound | write it for |
|---|---|---|
| `sustain` | held, bowed or blown | melodies, pads, anything longer than an eighth note |
| `marcato` | accented attack, then held | strong entries, brass fanfares, climaxes |
| `staccato` | short | fast repeated notes, ostinatos, rhythmic accompaniment |
| `spiccato` | short, bouncing (solo violin) | light fast passages |
| `pizzicato` | plucked strings | walking bass, light accompaniment, quiet sections |
| `tremolo` | fast bow shake | tension, swells, under a climax |
| `roll`, `roll-crescendo` | timpani roll | builds; set `duration` to the roll length |
| `hit` | percussion, harp, piano | the default for struck instruments |

Short articulations (`staccato`, `pizzicato`, `spiccato`) ignore `duration`. Long ones sound until `duration` ends, then release into the hall.

### Percussion

`timpani` plays pitched hits (C2–F3). Give rolls `"articulation": "roll"`.

`percussion` takes named hits as the pitch:

```json
{ "id": "perc", "instrument": "percussion", "notes": [
  { "at": "25:1", "pitch": "cymbals", "velocity": "ff" },
  { "at": "24:1", "pitch": "cymbal-roll", "duration": "1bar" },
  { "at": "33:1", "pitch": "tamtam", "velocity": "f" }
] }
```

Hits: `bass-drum` `snare` `snare-roll` `cymbals` `cymbal-roll` `cymbal-roll-soft` `tamtam` `triangle` `triangle-roll` `tambourine` `castanets` `woodblock` `sleigh-bells` `bell-tree` `bar-chimes` and more (see `instruments`).

### Dynamics

`velocity` on a note and `level` in a curve take 0–1 or a mark: `ppp pp p mp mf f ff fff`.

`dynamics` on a track is a curve. Between points the level moves linearly, so `p` at bar 1 and `ff` at bar 9 is an eight-bar crescendo. To hold a level and then rise, write the level twice: `p` at 1:1, `p` at 21:1, `ff` at 25:1 stays soft for twenty bars and swells over the last four. The curve chooses the recorded layer at each note's start (soft samples sound different from loud ones, not only quieter) and rides held notes up or down. A note's own `velocity` is an accent relative to the curve: `0.8` (the default) means "as marked", higher stands out, lower recedes.

A `dynamics` curve on the score applies to every orchestral track without its own.

## 6. Orchestration rules

These are what separate music from a list of notes.

**Registers.** Keep each instrument in its comfortable middle. The ranges in `instruments` are the extremes.

| instrument | sings well | avoid |
|---|---|---|
| violins | G4–E6 | above A6 except at ff |
| violas | C4–C5 | |
| cellos | C3–A4 (melody), C2–G3 (bass) | |
| basses | E1–D3 | melody |
| flutes | C5–C7 | below E4 (weak) |
| oboes | D4–D6 | |
| clarinets | E3–C6 | |
| bassoons | A#1–C4 | |
| horns | F3–C5 | |
| trumpets | G4–C6 | |
| trombones | E2–F4 | |
| tuba | E1–C3 | |

**Spacing.** Put wide intervals in the bass and close ones on top: octaves or fifths below C3, thirds and sixths above C4. A close chord low down (C2 E2 G2) sounds like mud.

**Doubling.** A melody carries when it is doubled: violins with flutes an octave up, cellos with horns or bassoons, violins and violas in octaves. A melody alone in one quiet instrument against a full orchestra disappears.

**Layers.** At any moment, use at most four roles:
1. melody (one line, maybe doubled)
2. a counter-melody or answering phrase (optional)
3. sustained harmony (strings `sustain`, horns, woodwinds)
4. bass (cellos + basses an octave apart, or bassoons, tuba)

Add motion with a rhythmic layer (`staccato` strings or `pizzicato`) instead of more sustained notes.

**Contrast between sections.** Change something at each section: the instrument with the melody, the register, the articulation, the density. Quiet sections often drop brass and percussion completely. A climax brings everything in, with brass `marcato`, timpani and cymbals on the downbeat.

**Brass and percussion are spice.** Trumpets, trombones and timpani dominate when they play. Use them for entries, climaxes and cadences, not continuously.

**Rhythm.** Not every part on every downbeat. Overlap phrase ends with the next entry. Leave rests. In fast music, strings `staccato` on eighths with horns sustaining under them gives drive.

**Voice leading.** Move inner voices by step. `chords` does this for you; with `notes`, avoid big leaps in harmony parts.

**Endings.** End on the tonic chord, held (`"2bar"`) with a fermata feel: a `dynamics` point that falls to `p` or rises to `ff`. Timpani roll and cymbal on the last chord for a big ending. Leave `duration` 3–4 s past the last note so the hall rings out.

## 7. Read the analysis, then revise

`render` returns:

```
loudness range 14.2 dB, stereo correlation 0.48
spectrum: low 31%  mid 58%  high 10%  air 1%
timeline: intro -31dB | theme -24dB | climax -15dB | coda -27dB
tracks:
  vln1     violins     64 notes  D4-A5   -22.1 dB  28% of mix
  ...
! out-of-range: ...
~ suggestions
```

How to act on it:

- **timeline** is your dynamic arc. The climax should be the loudest section by 6 dB or more; quiet sections 10–15 dB under it.
- **loudness range** under 6 dB for orchestral music means it is flat. Use stronger dynamics and thinner textures in quiet parts.
- **tracks**: the melody should be among the louder tracks while it plays. A track under -45 dB is inaudible; raise it or cut it. One track over 60% of the mix is covering the others.
- **spectrum low** over 50%: too much bass. Remove doublings below C3, or move the cellos up.
- Lines starting with `!` are mistakes to fix (out of key, out of range, a pattern that does not fit its section). Lines starting with `~` are suggestions.

Revise one or two things at a time, render again, compare.

## 8. Full example

A 36-bar piece in D minor: quiet opening, theme in the strings, the theme moves to horns and woodwinds, a climax, a quiet ending. Copy its structure and replace the material.

```json
{
  "seed": 3,
  "tempo": { "bpm": 84, "meter": "4/4" },
  "key": "D minor",
  "sections": [
    { "id": "intro", "at": "1:1" },
    { "id": "theme", "at": "5:1" },
    { "id": "answer", "at": "13:1" },
    { "id": "build", "at": "21:1" },
    { "id": "climax", "at": "25:1" },
    { "id": "coda", "at": "33:1" }
  ],
  "duration": 106,
  "mix": { "loudness": -18 },
  "tracks": [
    {
      "id": "vln1", "instrument": "violins", "gain": 3,
      "dynamics": [{ "at": "1:1", "level": "pp" }, { "at": "5:1", "level": "mp" }, { "at": "21:1", "level": "mf" }, { "at": "25:1", "level": "ff" }, { "at": "33:1", "level": "p" }],
      "chords": [{ "in": ["intro"], "progression": "Dm | Dm | Bb | A", "style": "pad", "register": "A4" }],
      "patterns": [
        { "in": ["theme", "climax"], "grid": "1/8", "notes": "A4 - - - D5 - E5 - | F5 - - - E5 - D5 - | C#5 - - - A4 - - - | D5 - - - - - - - | Bb4 - - - A4 - G4 - | F4 - - - G4 - A4 - | E4 - - - C#5 - - - | D5 - - - - - - -" },
        { "in": ["build"], "grid": "1/8", "articulation": "tremolo", "notes": "D5 - - - - - - - | E5 - - - - - - - | F5 - - - - - - - | A5 - - - - - - -" }
      ],
      "notes": [{ "at": "33:1", "pitch": "D5", "duration": "4bar" }]
    },
    {
      "id": "vln2", "instrument": "violins2",
      "dynamics": [{ "at": "1:1", "level": "pp" }, { "at": "5:1", "level": "p" }, { "at": "21:1", "level": "mp" }, { "at": "25:1", "level": "f" }, { "at": "33:1", "level": "pp" }],
      "chords": [
        { "in": ["intro"], "progression": "Dm | Dm | Bb | A", "style": "pad", "register": "D4" },
        { "in": ["theme", "answer"], "progression": "Dm | Gm | A7 | Dm | Bb | Gm | A7 | Dm", "style": "pad", "register": "F4" },
        { "in": ["build"], "progression": "Dm | C | Bb | A", "style": "stab", "rhythm": "x.x.x.x.x.x.x.x.", "register": "F4", "articulation": "staccato" },
        { "in": ["climax"], "progression": "Dm | Gm | A7 | Dm | Bb | Gm | A7 | Dm", "style": "stab", "rhythm": "X.x.x.x.X.x.x.x.", "register": "D5", "articulation": "staccato" },
        { "in": ["coda"], "progression": "Dm", "style": "pad", "register": "F4" }
      ]
    },
    {
      "id": "vla", "instrument": "violas",
      "dynamics": [{ "at": "1:1", "level": "pp" }, { "at": "5:1", "level": "p" }, { "at": "21:1", "level": "mp" }, { "at": "25:1", "level": "f" }, { "at": "33:1", "level": "pp" }],
      "chords": [
        { "in": ["intro", "theme", "answer", "coda"], "progression": "Dm | Gm | A7 | Dm | Bb | Gm | A7 | Dm", "style": "pad", "register": "D4" },
        { "in": ["build", "climax"], "progression": "Dm | C | Bb | A", "style": "stab", "rhythm": "x.x.x.x.x.x.x.x.", "register": "A3", "articulation": "staccato" }
      ]
    },
    {
      "id": "vc", "instrument": "cellos",
      "dynamics": [{ "at": "1:1", "level": "p" }, { "at": "21:1", "level": "mp" }, { "at": "25:1", "level": "ff" }, { "at": "33:1", "level": "p" }],
      "follow": "vln2",
      "patterns": [
        { "in": ["intro", "theme", "coda"], "grid": "1/2", "notes": "1 5" },
        { "in": ["answer"], "grid": "1/8", "articulation": "pizzicato", "notes": "1 . 5 . 8 . 5 ." },
        { "in": ["build", "climax"], "grid": "1/8", "articulation": "staccato", "notes": "1 1 1 1 5 5 5 5" }
      ]
    },
    {
      "id": "cb", "instrument": "basses",
      "dynamics": [{ "at": "1:1", "level": "p" }, { "at": "21:1", "level": "p" }, { "at": "25:1", "level": "ff" }, { "at": "33:1", "level": "p" }],
      "follow": "vln2",
      "patterns": [
        { "in": ["intro", "theme", "answer", "coda"], "grid": "1bar", "notes": "1" },
        { "in": ["build", "climax"], "grid": "1/4", "articulation": "marcato", "notes": "1 . 1 ." }
      ]
    },
    {
      "id": "hn", "instrument": "horns",
      "dynamics": [{ "at": "13:1", "level": "mf" }, { "at": "21:1", "level": "mf" }, { "at": "25:1", "level": "mf" }],
      "patterns": [
        { "in": ["answer"], "grid": "1/8", "notes": "A3 - - - D4 - E4 - | F4 - - - E4 - D4 - | C#4 - - - A3 - - - | D4 - - - - - - - | Bb3 - - - A3 - G3 - | F3 - - - G3 - A3 - | E3 - - - C#4 - - - | D4 - - - - - - -" },
        { "in": ["climax"], "grid": "1/8", "articulation": "marcato", "notes": "D4 - - - - - - - | Bb3 - - - - - - - | A3 - - - - - - - | A3 - - - - - - - | D4 - - - - - - - | Bb3 - - - - - - - | A3 - - - - - - - | D4 - - - - - - -" }
      ]
    },
    {
      "id": "fl", "instrument": "flutes", "gain": 2,
      "dynamics": [{ "at": "13:1", "level": "mp" }, { "at": "25:1", "level": "f" }],
      "patterns": [
        { "in": ["answer"], "grid": "1/8", "notes": ". . . . . . . . | . . . . A5 - G5 - | F5 - E5 - - - - - | . . . . . . . . | . . . . . . . . | . . . . D5 - E5 - | F5 - - - E5 - - - | D5 - - - - - - -" },
        { "in": ["climax"], "grid": "1/8", "notes": "A5 - - - D6 - E6 - | F6 - - - E6 - D6 - | C#6 - - - A5 - - - | D6 - - - - - - - | Bb5 - - - A5 - G5 - | F5 - - - G5 - A5 - | E5 - - - C#6 - - - | D6 - - - - - - -" }
      ]
    },
    {
      "id": "cl", "instrument": "clarinets",
      "dynamics": [{ "at": "13:1", "level": "mp" }, { "at": "33:1", "level": "pp" }],
      "chords": [{ "in": ["answer", "coda"], "progression": "Dm | Gm | A7 | Dm", "style": "pad", "register": "A3" }]
    },
    {
      "id": "tpt", "instrument": "trumpets",
      "dynamics": "f",
      "notes": [
        { "at": "25:1", "pitch": "D5", "duration": "1/2", "articulation": "marcato", "velocity": 0.9 },
        { "at": "25:3", "pitch": "A4", "duration": "1/2", "articulation": "marcato" },
        { "at": "29:1", "pitch": "F5", "duration": "1/2", "articulation": "marcato", "velocity": 0.9 },
        { "at": "31:1", "pitch": "E5", "duration": "1bar", "articulation": "marcato" },
        { "at": "32:1", "pitch": "D5", "duration": "1bar", "articulation": "sustain" }
      ]
    },
    {
      "id": "tbn", "instrument": "trombones", "gain": -6,
      "dynamics": [{ "at": "25:1", "level": "mf" }],
      "chords": [{ "in": ["climax"], "progression": "Dm | Gm | A7 | Dm", "style": "pad", "register": "D3", "voicing": "open", "articulation": "marcato" }]
    },
    {
      "id": "timp", "instrument": "timpani",
      "notes": [
        { "at": "24:1", "pitch": "A2", "duration": "1bar", "articulation": "roll-crescendo", "velocity": "f" },
        { "at": "25:1", "pitch": "D2", "velocity": "ff" },
        { "at": "27:1", "pitch": "A2", "velocity": "f" },
        { "at": "29:1", "pitch": "D2", "velocity": "ff" },
        { "at": "31:1", "pitch": "A2", "velocity": "f" },
        { "at": "32:1", "pitch": "D2", "duration": "1bar", "articulation": "roll", "velocity": "f" }
      ]
    },
    {
      "id": "perc", "instrument": "percussion",
      "notes": [
        { "at": "24:1", "pitch": "cymbal-roll", "duration": "1bar", "velocity": "mf" },
        { "at": "25:1", "pitch": "cymbals", "velocity": "ff" },
        { "at": "33:1", "pitch": "tamtam", "velocity": "mp" }
      ]
    },
    {
      "id": "hp", "instrument": "harp",
      "dynamics": "mp",
      "chords": [
        { "in": ["intro"], "progression": "Dm | Dm | Bb | A", "style": "arp-up", "register": "D4" },
        { "in": ["coda"], "progression": "Dm", "style": "arp-up", "register": "D4" }
      ]
    }
  ]
}
```

## 9. Other kinds of music

The lite instruments (`drums`, `bass`, `epiano`, `pad`, `lead`, `pluck`, …) are synthesized and suit electronic and pop. They work the same way: `patterns` for drums (`"steps": { "kick": "x...x...", "snare": "....x..." }`), `chords` for keys, `follow` for bass. See `examples/funk.json`. Orchestral and synth instruments can share one score.

Sound effects (`sfx`: `whoosh`, `riser`, `impact`, …) and audio clips (`clips`: a WAV such as a voice-over) are for video. A track with `"role": "voice"` makes the music duck under it.

## Credit

Orchestral samples: Sonatina Symphonic Orchestra, CC Sampling Plus 1.0. Credit it when you publish music made with them: "Instrument samples: Sonatina Symphonic Orchestra".
