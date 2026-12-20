# How Cup Echo infers a face

[Overview](../README.md) · [한국어](guide.ko.md) · [References](references.md)

## What can be identified?

Suppose the first frame reveals only a 5 on top. Rotate the die 180° about the vertical axis, leaving its center fixed. A perfectly uniform cube occupies exactly the same volume. Its mass distribution and contact geometry are unchanged. Under identical forcing the same geometric trajectory produces the same contact times, while front and back labels swap and so do left and right. If the original front ends on top, the two outcomes differ.

This is an **identifiability** issue. Even noiseless collision times can leave alternatives when initial side labels are missing. The code requires three adjacent labels to remove this particular ambiguity. Real recesses, paint and mass imbalance could carry extra information. The solver treats pips as labels. A regression test swaps the two pairs of side labels and checks every simulated cost. [Test](../tests/core.test.js)

Even with the full starting orientation, scalar event times omit contact location, normal and tangential velocity. Try the built-in roll with seed 42. The best costs conditional on final face 5 and face 2 are about 2.788 and 2.879, yet those candidates end on opposite faces. The difference in cost, 0.091, equals the price of shifting one peak by approximately 2 ms at our timing scale. The paths need not differ by a single shift.

## Observations

The browser or CLI passes a JSON observation with the following fields.

| Field | Interpretation |
| --- | --- |
| `pose` | `top`, `front` and `right` from three opposite pairs and `yaw` in radians |
| `side`, `radius`, `height` | Die edge, internal cylinder radius and usable height in meters |
| `table` | Boolean for a stationary table floor |
| `duration` | Seconds, including the quiet tail |
| `track` | Uniformly sampled pairs $[x,z]$ in meters, including both endpoints, or `null` for unknown motion |
| `peaks` | Strictly increasing sound onset times in seconds. An empty array uses motion only. |

Video tracking uses the largest four-connected component close to the user-selected normalized RGB value. Frame centroids are smoothed with weights $(1,2,1)/4$ and interpolated to the solver clock with cubic polynomials. The 75th percentile of sticker widths sets the metric scale to reduce the effect of eroded edge pixels. The tracker assumes fixed perspective, mild blur and a single marker. The moving base follows the tracked translation. Table mode fixes the floor and ignores vertical motion. Large jumps and marker loss trigger errors. [Signal processing](../src/signal.js) · [Browser extraction](../src/media.js)

Photo assistance samples an affine grid inside each face from four clicked corners. Eighty-four samples per edge cover the central 82% of the face width. Dark, interior connected components count as pips. Check the resulting labels. The angle and dimensions remain user inputs.

The audio detector thresholds the RMS first difference over 2 ms blocks. The threshold is the largest of $10^{-6}$, five times the median block value and 10.5% of the peak value. Local maxima compete inside an 18 ms window. The solver similarly merges contacts occurring within 18 ms of the first event. Echoes and rubbing can add false events. Two real impacts may also merge.

## Forward dynamics

Let the world axes point right, away from the camera and up. Write $R$ for the orientation matrix whose columns are the body's axes, $a$ for edge length, $\omega$ for angular velocity and $v$ for world velocity. A uniform cube of unit mass has isotropic inertia $I=(a^2/6)I_3$. Free motion uses a semi-implicit gravity step and Rodrigues rotation. The position is stored relative to the translating cup center at its base.

$$
v_{j+1}=v_j-g\Delta t\,e_z,\qquad
p_{j+1}=p_j+v_{j+1}\Delta t-\Delta c_j,\qquad
R_{j+1}=\exp([\omega_j]_\times\Delta t)R_j .
$$

Each corner has world offset $r=R(\pm a/2,\pm a/2,\pm a/2)^\top$. For a contact with inward unit normal $n$ and surface velocity $v_s$, relative velocity is $u=v+\omega\times r-v_s$. For $u\cdot n<0$, the normal impulse magnitude is

$$
J_n=\frac{-(1+e)(u\cdot n)}{1+(6/a^2)\|r\times n\|^2}.
$$

The unit mass converts normal impulse directly to velocity change. Torque changes angular velocity by $I^{-1}(r\times J_n n)$. Using the updated slip velocity, the solver applies a tangential impulse opposite slip, capped by $\mu J_n$. This is where a collision can flip the die. Replaying only its center loses the contact lever arm.

The solver checks all eight vertices against floor, lid and cylinder wall at 600 Hz. It uses four sequential passes for multiple contacts, a 0.04 mm support band, simple penetration correction and zero restitution below 0.12 m/s approach speed. This is an approximate discrete solver. Very fast motion can skip contacts, and simultaneous impacts are order dependent. The cup stays upright. Its motion is prescribed, with no reaction to the die.

A candidate must end with at least 55 ms of near-rest, speed below 0.03 m/s, spin below 2.5 rad/s, low cup speed, center near the floor and final alignment above 0.995. The largest upward projection among the six face normals chooses the label. Unsettled candidates are excluded and counted. All unsettled is an error. [Solver](../src/physics.js)

## Search and event matching

The nuisance variables below are broad engineering assumptions. They have not been measured for a particular cup.

| Quantity | Draw |
| --- | --- |
| Initial center | Uniform area in a disk of radius up to 9 mm, limited by available space |
| Initial yaw error | Uniform from −0.27 to +0.27 radians |
| Friction and restitution | Uniform on [0.16, 0.56] and [0.22, 0.67] |
| Track gain | Uniform on [0.92, 1.08] |
| Unseen depth displacement | Horizontal displacement times a coefficient in [−0.23, 0.23] |
| Minimum audible impulse per unit mass | Uniform on [0.042, 0.107] m/s |

With a photo and sound alone, a random windowed sinusoid supplies a possible shake. Its active interval depends on the first and last peaks. Horizontal amplitude spans 20–75 mm, frequency 2–4.6 Hz, with random phase and vertical amplitude 10–42 mm for the sealed shaker. These assumptions strongly influence the results. The unweighted photo-mode baseline already depends on the audio interval.

Let $a_i$ be detected times and $b_j$ simulated times. A Victor–Purpura edit distance enforces chronological one-to-one matching. Missing or extra peaks cost 1 each. A timing error of $\tau=22$ ms also costs 1.

$$
D_{ij}=\min\left\{D_{i-1,j}+1,\ D_{i,j-1}+1,\ D_{i-1,j-1}+\frac{|a_i-b_j|}{\tau}\right\},
\quad D_{i0}=i,\quad D_{0j}=j.
$$

For peaks at 100 and 240 ms versus 106 and 235 ms the cost is $(6+5)/22=0.5$. A timing gap above 44 ms makes deletion plus insertion cheaper than moving one peak. Dynamic programming uses $O(mn)$ time and $O(n)$ working memory.

For settled candidate $k$, let $d_k$ be the final edit cost and $f_k$ its face. Keep the lowest 100 costs from 1,800 simulations, including ties at the cutoff. With $T=1$,

$$
w_k=\frac{\exp(-(d_k-d_{\min})/T)}{\sum_{\ell\in K}\exp(-(d_\ell-d_{\min})/T)},\qquad
s_f=\sum_{k\in K} w_k\,\mathbf{1}\{f_k=f\},\qquad
N_{\mathrm{eff}}=\frac{1}{\sum_{k\in K}w_k^2}.
$$

This is a simulation-based, ABC-inspired weighting heuristic. The kernel and prior ranges are choices. There is no fitted acoustic likelihood. A tie for the largest score yields a null prediction. With no detected peaks all settled candidates vote equally. The replay for each face shows its lowest-cost settled trajectory, even if that trajectory lies outside the retained set. [Inference](../src/inference.js)

## Validation

The synthetic generator creates a hidden roll at 1,200 Hz. Its impulses trigger short damped tones and noise. The solver receives geometry, pose, optional track and detected event times. The outcome is used for scoring and reveal. Simulation and inference share substantial structure. The reference run tests computational consistency and exposes failure cases. [Generator](../src/demo.js) · [Benchmark](../tools/benchmark.js)

For a held-out physical recording, lock the prediction before opening the cup. Compare the four methods on each distinct throw. Report tracking failures, unresolved ties, accuracy and mean multiclass Brier score. The benchmark counts top ties as misses and excludes unresolved simulated ground truths. Use a fresh set of throws after changing any thresholds. For outcome $y$ the score is

$$
B(s,y)=\sum_{f=1}^{6}(s_f-\mathbf{1}\{f=y\})^2.
$$

The uniform forecast gives $5/6$ for every throw. A confident wrong call can score as high as 2. This explains how top-1 accuracy can improve while probability quality worsens. Inspect the [360-simulation run](../examples/benchmark.json) for an example.
