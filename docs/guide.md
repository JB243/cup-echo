# Cup Echo user guide

**If you know when a die hits the inside of a cup, can you tell which face ends up on top?**

Cup Echo is an independent implementation of an experiment inspired by the GPT‑6.3 Astra dice-cup demos. It runs physical simulations on your device and requires no API key or model tokens.

[한국어 가이드](guide.ko.md) · [Project overview](../README.md) · [Equations and assumptions](method.md) · [Sources and attribution](references.md)

![Synthetic cup footage beside a candidate trajectory, with detected sounds and simulated impacts aligned in time](replay.gif)

## Run the built-in demo

1. Extract the ZIP and open `index.html` in a desktop browser. Keep the `src/` folder and `style.css` alongside it.
2. Once the simulation finishes, press **Play**. The left panel shows a synthetic recording of the cup. The middle panel shows one possible trajectory inside it. Drag along the waveform to scrub through the clip or select **0.25×** to slow it down.
3. Under **Face votes**, alternate between faces **5** and **2**. The blue marks show detected sounds, and the orange marks show contacts in the selected simulation. Two trajectories can produce similar impact timings and still end on opposite faces.
4. Click **Reveal roll** to see the synthetic ground truth. Use **Next demo** to try a different roll.
5. In **Experiment settings**, change **Evidence** and click **Run again**. Keep the seed fixed as you compare settings. For a quick run, use 360 simulations and keep 20. The defaults are 1,800 and 100.

| Evidence | Inputs to the search | What to look for |
| --- | --- | --- |
| Motion only | Starting pose and tracked cup motion | Which face leads before the audio is used? |
| Motion + sound | Starting pose, tracked cup motion and impact times | How does matching the recorded sounds change the ranking? |
| Pose + sound | Starting pose and impact times | How does the result change when cup motion has to be estimated? |

Each **Face votes** bar sums the weights of retained trajectories that end on that face. The thin vertical mark shows the share before audio weighting. Bar lengths are scaled relative to the largest share, so read the displayed percentage for the value itself. A 60% vote share means that face received 60% of the weight under the chosen model and settings. Measuring the chance of a correct prediction requires held-out physical recordings.

**Effective samples** indicates how concentrated the weights are. One hundred equally weighted candidates give a value of 100. If one candidate carries almost all the weight, the value approaches 1. **Close vote** appears when the top two faces differ by fewer than 8 percentage points. You can replay the lowest-cost settled trajectory for a face even if it fell outside the retained set.

## Load your own recording

### Video with audio

- To try the bundled clip, choose **Load recording**, open the sample video, and click the center of the pink circle in the first frame. Use top 5, front 1, right 3, yaw 0°, a 16 mm die, a 74 mm inside diameter, a 78 mm usable height, and a 12 mm sticker. [Sample MP4](../examples/shaker.mp4)
- For your own clip, use a fixed side view and keep the cup upright as it moves. Place a brightly colored circular sticker on the side facing the camera. Measure its diameter, keep it visible, and choose a color distinct from the background. If available, record at 60 fps.
- Record the three visible faces before closing the cup. Start the analysis clip with the closed cup at rest, then shake it and allow about a second for the die to settle. Use a 0.6–10 second clip that ends before you reveal the result.
- Choose **Sealed shaker** if the base moves with the cup. Choose **Sliding on table** if the floor is a stationary table and the cup slides horizontally. Table mode ignores vertical marker movement.
- If the browser cannot decode the soundtrack, supply a synchronized WAV from the same interval. Click **Track & analyze** and check that the tracked point follows the sticker.

### Starting photo and audio only

Under **Load recording**, choose **Starting photo + audio** and load both files. Enter the three faces manually or count pips from the image. For a light die with dark pips, click these four vertices in order. [Sample photo](../examples/pose.png) · [Sample WAV](../examples/impacts.wav)

1. The corner where the top, front and right faces meet.
2. The far end of the edge running up and left from that corner.
3. The far end of the edge running up and right.
4. The far end of the edge running downward.

Check the reported counts and correct them if needed. Use a die with opposite faces summing to seven. In this view, **Front** is the lower-left face and **Right** is the lower-right face. Positive yaw is counterclockwise when viewed from above. Yaw is 0° when the right face's outward normal points to the right in the image.

With no video track, Cup Echo samples plausible shake amplitudes, frequencies and phases around the interval in which it detected sounds. Results depend on those motion assumptions.

## How the inference works

### The same impact times can correspond to different faces

Take a uniform cubic die with 5 on top, 1 facing front and 3 facing right. Rotate it 180° about the vertical axis without moving its center. The top is still 5, the front becomes 6, and the right becomes 4. In the model, pips have no effect on mass or contact geometry. The cube can therefore undergo the same sequence of contacts at the same times. If the front face at the start ends up on top, the outcomes differ between the two starting orientations.

This is an **identifiability** problem. Recording the side faces removes this particular ambiguity. The test suite checks that swapping the two pairs of side labels leaves all candidate timing costs unchanged. [Test source](../tests/core.test.js)

### Matching detected impacts to simulated contacts

Suppose the recording has sounds at 100 ms and 240 ms, and a simulation produces contacts at 106 ms and 235 ms. A 22 ms timing shift costs 1, so matching these pairs costs

$$
D = \frac{|106-100|+|235-240|}{22}=0.5.
$$

A recording may pick up a hand tap or miss a quiet collision. Adding or deleting an event costs 1. Dynamic programming finds the cheapest ordered alignment, with each event used at most once. This applies the **Victor–Purpura distance**, developed for comparing the timing of neuronal spikes, to recorded sounds and simulated contacts. [Technical references](references.md#technical-references)

### A close timing fit is one candidate's evidence

By default, the search keeps the 100 lowest-cost settled candidates, including any candidates tied at the cutoff. Each retained trajectory gets a weight based on its timing cost, and the app adds up those weights by ending face. If candidate $k$ has cost $D_k$ and ends on face $f_k$, then

$$
w_k=\frac{e^{-(D_k-D_{\min})}}{\sum_j e^{-(D_j-D_{\min})}},
\qquad
s_f=\sum_{k:f_k=f}w_k.
$$

In the first demo, the best trajectories ending on 5 and 2 cost about 2.79 and 2.88. That difference is equivalent to the cost of shifting one event by about 2 ms. Across all retained candidates, the two faces receive about 24.9% and 10.3% of the total weight. The timing cost describes one trajectory. The vote share reflects the full retained set. [Model specification](method.md)

## Reproducible results

The table summarizes 30 synthetic throws with 1,800 simulations per condition. The starting top face was 5 in every throw. The generator and inference engine share a contact model and run at different time resolutions.

| Condition | Correct | Mean Brier score ↓ |
| --- | ---: | ---: |
| Always pick the starting top face | 5/30 | 1.667 |
| Starting pose + measured motion | 7/30 | 0.843 |
| Starting pose + sound | 6/30 | 1.014 |
| Starting pose + measured motion + sound | 9/30 | 0.792 |

The Brier score sums the squared errors between the six predicted shares and the six outcome indicators. A uniform forecast scores $5/6$, or about 0.833. In the pose-and-sound condition, the model chose the starting top face in 24 of 30 trials. The assumptions about cup motion can therefore have a substantial effect on the vote.

Once the synthetic cup track was supplied, adding sound fixed three misses and introduced one. The small sample and shared physics limit what this says about real recordings. In a physical experiment, export the JSON before revealing the die, then record the actual face separately. Repeated analyses of the same video count as one throw.

[1,800-draw results](../examples/benchmark-1800.json) · [360-draw results](../examples/benchmark.json) · [Command-line reproduction](../README.md#reproduce-from-the-terminal)
