# Cup Echo

**Can you infer the top face of a hidden die from its starting pose and the sounds it makes?**

Cup Echo is an independent, local experiment inspired by the December 2026 GPT‑6.3 Astra dice-cup demonstrations. It simulates a rigid die inside a moving cylinder, compares candidate impact times with recorded sounds, and lets you replay competing explanations. All inference runs on your CPU. No model account, API key, build, or token budget is required.

[한국어 사용법과 수학 해설](docs/guide.ko.md) · [Equations and assumptions](docs/method.md) · [Sources and attribution](docs/references.md)

![Two views of a synthetic shake with a candidate roll, six vote shares and aligned impact times. The leading vote misses the hidden face.](docs/replay.gif)

*The left panel shows a synthetic recording. The right panel shows the best timing fit among paths ending on the leading face. The orange dots mark the die's center at recent impacts. The first example is a miss.*

## Try it

1. Download and extract the repository. Open **`index.html`** in a recent desktop browser. Keep `src/` and `style.css` beside it.
2. Press **Play**. Drag across the waveform or switch to **0.25×**. Blue ticks are detected sounds. Orange ticks are contact events from the selected candidate.
3. Select any row under **Face votes**. Compare how a roll ending on 2 and a roll ending on 5 can fit almost the same sounds. Click **Reveal roll** to see the separately simulated outcome.
4. In **Experiment settings**, keep the seed fixed and switch between **Motion + sound**, **Motion only** and **Pose + sound**. Click **Run again**. For a quick pass try 360 simulations and 20 retained. The default is 1,800 and 100.
5. Use **Export JSON** to save the measurements, settings, candidate costs, weights, vote shares and representative trajectories. The export excludes the source media and hidden label. Synthetic outputs include a reproducible demo seed.

The dark marks in the vote chart show shares before audio weighting. Each bar is scaled to the largest share in either series. Hover for both values. Effective sample size measures weight concentration. **Vote shares are uncalibrated.** A high share can occur when most sampled motions barely turn the die.

## Load a recording

| Input | Try the supplied files | What the model receives |
| --- | --- | --- |
| Video with audio | [shaker.mp4](examples/shaker.mp4) · click the pink sticker and keep the defaults | Tracked cup translation, initial pose, dimensions and audio peaks |
| Starting photo and audio | [pose.png](examples/pose.png) + [impacts.wav](examples/impacts.wav) | Initial pose, dimensions and audio peaks. The search generates possible cup paths. |

Choose **Load recording**. For the sample, the upward, front and right faces are 5, 1 and 3. In photo mode enter them directly or click four vertices in order. Start where all three visible faces meet, then follow the three edges to the upper left, upper right and bottom endpoints. Check the counts before submitting. This helper expects dark pips, a light die and mild perspective.

**For a physical trial**

- Use one die with opposite faces summing to seven. Measure its edge, the inside diameter and the usable inside height of a straight cylinder. Start near the center. Record the initial orientation before closing the cup. Positive yaw is counterclockwise from above. A right-facing side normal parallel to image right gives zero yaw.
- For video, use a fixed side view, strong light and preferably 60 fps. Attach one bright, uniquely colored circular sticker to the side facing the camera. Measure its diameter. Keep it unobstructed and at least 8 pixels wide after the longest frame side is resized to at most 640 pixels. Avoid tilt and large motion toward the camera.
- Choose **Sealed shaker** if the base moves with the cylinder. Choose **Sliding on table** for a cup sliding horizontally over a stationary surface. For the second setup the marker's vertical displacement is ignored.
- Start with the cup closed and still. Shake briefly. Allow about a second of rest and end the clip **before** revealing the die. Use 0.6–10 seconds of media. A synchronized WAV can replace a video soundtrack if the browser cannot decode it. Sudden hand noises and table taps can produce spurious peaks.
- Save the prediction, then record the actual face separately. Count every trial, including tracking failures and ties. A second run on the same recording is a sensitivity check on one throw.

## What happened in 30 synthetic trials?

The generator uses a 1,200 Hz integrator. Each search uses 600 Hz, 1,800 draws and the best 100 settled candidates with ties. The simulated shaker and inference code share the same contact model. The benchmark supplies the exact sampled cup track in motion modes. It exercises inference under favorable assumptions. Performance on physical recordings remains unknown.

| Method | Correct / 30 | Mean multiclass Brier score ↓ |
| --- | ---: | ---: |
| Uniform, theoretical expectation for top-1 | 5 expected | 0.833 |
| Always select the initial face | 5 | 1.667 |
| Measured motion only | 7 | 0.843 |
| Starting pose + sound, unknown motion | 6 | 1.014 |
| Measured motion + sound | 9 | 0.792 |

Adding impact times to known motion fixed three misses and introduced one new miss. The small paired sample leaves substantial uncertainty. In the photo-and-audio condition the model selected the initial face in 24 of 30 trials. That bias is part of the result. [All 30 trials and six scores per condition](examples/benchmark-1800.json) · [360-draw sensitivity check](examples/benchmark.json)

**One failure worth inspecting.** On synthetic roll 01, the uncompressed track gives face 5 the largest share (24.9%). Re-extracting the track and sound from the MP4 using FFmpeg gives face 1 the largest share (28.2%) in the reference run. The hidden face was 6. The measured planar RMS position error was 0.83 mm. More than one input changed in this comparison. It measures combined sensitivity to processing.

## Reproduce from the terminal

Use Node.js 20+ for the command line. The media importer and two media tests also use FFmpeg. Run the following from the repository root with an ordinary shell. The web interface works independently of these commands.

```sh
node --test
node tools/infer.js > result.json
node tools/infer.js result.json > rerun.json
node tools/video.js examples/shaker.mp4 examples/shaker.json > from-video.json
node tools/benchmark.js 30 1800 > benchmark-local.json
```

- [tools/infer.js](tools/infer.js) accepts a raw observation or a saved export. An optional second argument overrides the draw count. The CLI emits JSON on stdout. View `summary.scores` in face order 1–6 and `summary.prediction` for the leading face. A tie yields `null`.
- [tools/video.js](tools/video.js) accepts a local video and a [calibration file](examples/shaker.json). Specify sticker RGB, diameter in mm, geometry in meters and yaw in radians. The browser uses a color picker. The CLI uses the configured color and a 60 Hz FFmpeg resample.
- [tools/benchmark.js](tools/benchmark.js) uses demo seeds 1–30 and inference seed 1000 + trial number. The interactive example uses inference seed 42. To reproduce the benchmark's first row in the app, set seed 1001. Different seeds, floating-point implementations or media decoders can change individual rolls.
- Optional fixture regeneration requires FFmpeg with H.264 and AAC support, plus `npm install --no-save --package-lock=false @napi-rs/canvas@0.1.100`. Run `node tools/fixtures.js` to rebuild the GIF, MP4, PNG and WAV. The fixtures are generated locally with the same simulator and renderer used by the app.

Reference runs used Node.js 24.24.0 and FFmpeg 7.1.6 on Linux. See the [model specification](docs/method.md) for verification criteria and limits.

## Attribution

The public blue-cup descriptions motivated the 1,800/100 search and impact matching. This repository implements its own solver, scoring rules, tracker, synthetic data and interface. The demo authors and OpenAI have no stated affiliation with this project. [Demo history, technical references and implementation credits](docs/references.md)
