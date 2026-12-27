# VisualTone Retrace · 听音描摹

[Download the offline editor](https://github.com/ruochi/visualtone/raw/refs/heads/main/native/retrace/Retrace.html) and open the saved HTML in a browser. The single file includes the compiled WebAssembly core and five editable parameter sets. It works without a server, sample library or network connection.

下载上面的 HTML 到电脑，直接用浏览器打开。先听木门或钢琴，拖选一段波形，调节音高、明暗或空气感。点「叠加此步」保存编辑。导出 JSON 后即使移走录音也能重新打开。把 WAV 放回视频时间线就能使用。

## Input and output

- Choose a dry voice, instrument or sound effect. The page accepts local browser-decodable audio up to 40 MB, takes the first 20 seconds and mixes it to 48 kHz mono. Start with 320. The three budgets limit the number of short vibrations per second. Higher budgets take longer and usually retain more detail.
- The fitted `vt.trace/1` JSON holds short tones, stochastic texture, gate curves, estimated event marks and edits. The recording is only needed for analysis. The parameters preserve recognizable content. Only redistribute material you can share.
- This is reconstruction of a given take. It cannot recover separate tracks, infer exact physical gestures or predict a new performance. Reverberation, broadband impacts and overlapping parts are difficult. Automatic marks are approximate. Drag over the waveform for precise edits.
- WAV export uses 24-bit PCM at 48 kHz. These are dry mono renders. Mix them with the existing stereo score engine as clips.

## Command line

With Node.js 22 or newer, run in this directory. The command line and browser share the same engine. They accept the same uncompressed scene files. The command line also reads and writes gzip-compressed JSON.

```sh
node retrace.cjs info door.json.gz
node retrace.cjs play door.json.gz tap.wav --edits edit.json --save updated.json
```

From a built VisualTone checkout, keep the generated `tap.wav` next to [score.json](score.json) and run the original renderer.

```sh
node ../../dist/cli.js validate score.json
node ../../dist/cli.js render score.json scene.wav
```

You can also trace a local recording. Select the part to analyze with `--start` and `--seconds`. Choose new paths to keep earlier versions. The CLI accepts PCM and float WAV input.

```sh
node retrace.cjs fit input.wav take.json --rate 320 --preview first.wav
node retrace.cjs play take.json replay.wav
```

A local package installation exposes the additional command `visualtone-trace`. No global installation is required for the examples above.

## Credits

The examples are measurements and resyntheses of recordings identified as CC0 in the project archive. The browser embeds the fitted parameters. The included example score adds five original piano notes.

- Versilian Studios LLC, [Versilian Community Sample Library](https://github.com/sgossner/VCSL), upright piano and bongo.
- Freesound, [smmassuda · knockingeffects](https://freesound.org/people/smmassuda/sounds/136640/), [Tim_Verberne · Wooden Planks 01](https://freesound.org/people/Tim_Verberne/sounds/537755/) and [fthgurdy · Metal bowl](https://freesound.org/people/fthgurdy/sounds/342111/). The archived inputs for these three are transcoded previews.

See the [component notices](NOTICE.txt) and [checksums](SHA256SUMS). Use `shasum -a 256 -c SHA256SUMS` in this directory to verify a download of the full folder.
