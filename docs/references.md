# Sources and attribution

[Overview](../README.md) · [Method](method.md) · [한국어](guide.ko.md)

## Origin of the experiment

Cup Echo is an independent implementation of the publicly described experiment. We used public accounts to identify the question, the observable signals and the 1,800/100 search budget. We designed the contact solver, motion priors, event distance parameters, filtering, synthetic fixtures and user interface for this repository. The original prediction program and its full settings were unavailable to us. All recordings, images and animations included here are synthetic and generated for this project.

| Source | Role in this project |
| --- | --- |
| [Blue-cup clip circulated by @weiyux2021](https://x.com/weiyux2021/status/2132494564850282712) and [the @NFT_Chen clip indexed by EvalCases](https://www.evalcases.com/cases/dice-cup-shake-point-prediction) | Visual and conceptual starting points. These are distribution links. Original authorship is uncertain. |
| [BlockBeats, via Cnyes, 15 December 2026](https://news.cnyes.com/news/id/6694247) | Describes the blue cup, a visible starting 5, a single shake, 1,800 simulations and a weighted vote over 100 paths. This is a report about an example, with no independent accuracy estimate. |
| [Sliven 褚崇名, Whoops SEO, 16 December 2026](https://seo.whoops.com.tw/gpt-6-3-astra-multimodal-physics-verification/) | A separate account of tracking, rigid-body simulation and comparing impact times. |
| [@timbidefi, 16 December 2026](https://x.com/timbidefi/status/2133287294731702302) and [a comparison of multiple clips by XABC](https://xabcnews.com/articles/c374fac1-f5a1-4551-91e2-b844a9d5d593) | Context for side-by-side replays and the distinction between independent throws and multiple analyses of a recording. |
| [OpenAI, Introducing GPT‑6.3 Astra](https://openai.com/index/introducing-gpt-6-3-astra/) | The official audiovisual example reconstructs a tennis rally. The dice experiments above were posted by third parties. |
| [stat1xxx/Astra-6-3-dice](https://github.com/stat1xxx/Astra-6-3-dice) and [its renderer](https://github.com/stat1xxx/Astra-6-3-dice/blob/main/render.py) | A separately documented parody with a scripted outcome. Cited to clarify provenance. Cup Echo uses a separately simulated hidden roll and retains misses. |

Links reviewed on 19 December 2026. Some social posts may require an account. The project has no dependency on these sites.

## Technical references

1. M. Kapitaniak, J. Strzałko, J. Grabski and T. Kapitaniak (2012). *The three-dimensional dynamics of the die throw*. Chaos 22, 047504. Relevant to dissipative bounces, changing initial conditions and bias toward the original orientation. [DOI](https://doi.org/10.1063/1.4746038) · [Abstract](https://pubmed.ncbi.nlm.nih.gov/23278090/)
2. Cornell CS 5643. *Basics of rigid body motion*. Background on rigid-body mechanics and effective mass at a contact. [Course notes](https://www.cs.cornell.edu/courses/cs5643/2023sp/notes/rigidbodies.pdf)
3. J. D. Victor and K. P. Purpura (1997). *Metric-space analysis of spike trains: theory, algorithms and application*. Network 8, 127. We adapt their insertion, deletion and time-shift distance to impact events. [DOI](https://doi.org/10.1088/0954-898X/8/2/003)
4. M. A. Beaumont (2019). *Approximate Bayesian Computation*. Annual Review of Statistics and Its Application 6, 379–403. Background on comparing simulated and observed summaries. The top-K exponential kernel here is our modeling choice. [DOI](https://doi.org/10.1146/annurev-statistics-030718-105212)
5. G. W. Brier (1950). *Verification of forecasts expressed in terms of probability*. Monthly Weather Review 78, 1–3. We use the sum of squared discrepancies over six categories. [Journal](https://journals.ametsoc.org/view/journals/mwre/78/1/1520-0493_1950_078_0001_vofeit_2_0_co_2.xml)
6. Tommy Ettinger. *Mulberry32*. Source of the seeded pseudorandom algorithm implemented in JavaScript in [physics.js](../src/physics.js). [Algorithm](https://gist.github.com/tommyettinger/46a874533244883189143505d203312c)

## Tools

The browser implementation uses Canvas 2D, native media seeking and Web Audio. Optional command-line workflows use Node.js and FFmpeg. Only the fixture builder uses the Node canvas package. These tools are installed separately.

[Web Audio decoding](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData) · [Media seeking](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime) · [Node.js](https://nodejs.org/) · [FFmpeg](https://ffmpeg.org/) · [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas)
