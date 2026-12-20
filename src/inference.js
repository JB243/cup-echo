"use strict";
const Inference = ((P) => {
  const defaults = {samples: 1800, keep: 100, seed: 42, hz: 600, tolerance: 0.022, temperature: 1};

  function validate(obs, config) {
    const {duration, pose, track, peaks, side, radius, height} = obs;
    if (!Number.isFinite(duration) || duration < 0.6 || duration > 10)
      throw Error("Use a clip between 0.6 and 10 seconds.");
    const labels = [pose.top, pose.front, pose.right];
    if (!labels.every(n => Number.isInteger(n) && n >= 1 && n <= 6) ||
        new Set(labels.map(n => Math.min(n, 7-n))).size !== 3)
      throw Error("Choose three adjacent faces. Opposite pairs sum to seven.");
    if (![side,radius,height,pose.yaw].every(Number.isFinite) ||
        side < 0.008 || side > 0.04 || radius < side || radius > 0.2 ||
        height < 1.8*side || height > 0.5) throw Error("Check die and cup dimensions.");
    if (track !== null && (!Array.isArray(track) || track.length < 2 ||
        !track.every(p => p.length === 2 && p.every(Number.isFinite))))
      throw Error("Invalid cup path.");
    if (!Array.isArray(peaks) || peaks.some((t,i) => !Number.isFinite(t) ||
        t < 0 || t > duration || (i && t <= peaks[i-1]))) throw Error("Invalid impact times.");
    if (track === null && peaks.length === 0) throw Error("No impacts or motion to fit.");
    const {samples, keep, seed, hz, tolerance, temperature} = config;
    if (![samples,keep,seed,hz].every(Number.isInteger) || samples < 1 || samples > 50000 ||
        keep < 1 || keep > samples || hz < 300 || hz > 2400 ||
        !Number.isFinite(tolerance) || tolerance <= 0 ||
        !Number.isFinite(temperature) || temperature <= 0) throw Error("Invalid search settings.");
  }

  // Victor–Purpura edit distance. A peak can explain at most one contact.
  function distance(observed, simulated, tolerance) {
    let row = Float64Array.from({length: simulated.length+1}, (_, j) => j);
    let next = new Float64Array(row.length);
    for (let i = 1; i <= observed.length; i++) {
      next[0] = i;
      for (let j = 1; j <= simulated.length; j++) {
        const shift = Math.abs(observed[i-1] - simulated[j-1]) / tolerance;
        next[j] = Math.min(row[j] + 1, next[j-1] + 1, row[j-1] + shift);
      }
      [row,next] = [next,row];
    }
    return row[simulated.length];
  }

  // In the still + audio case the cup path is unknown. Explicitly sample
  // short, windowed shakes using the detected interval as a rough guide.
  function guessedPath(obs, rand) {
    const {peaks, duration, table} = obs;
    const start = Math.max(0, peaks[0] - 0.08 - 0.22*rand());
    const end = Math.min(duration, Math.max(start+0.32, peaks.at(-1) + 0.08 - 0.32*rand()));
    const amplitude = 0.02 + 0.055*rand();
    const frequency = 2 + 2.6*rand();
    const phase = rand()*Math.PI*2;
    const lift = table ? 0 : 0.01 + rand()*0.032;
    const n = Math.ceil(duration*60);
    return Array.from({length:n+1}, (_,i) => {
      const t = i*duration/n - start;
      if (t <= 0 || t >= end-start) return [0,0];
      const envelope = Math.sin(Math.PI*t/(end-start))**2;
      const angle = 2*Math.PI*frequency*t + phase;
      return [amplitude*envelope*Math.cos(angle), lift*envelope*Math.sin(angle)];
    });
  }

  function parameters(obs, rand) {
    const angle = 2*Math.PI*rand();
    const offset = Math.sqrt(rand())*Math.min(0.009, obs.radius-obs.side/Math.sqrt(2));
    return {
      x: offset*Math.cos(angle), y: offset*Math.sin(angle),
      yaw: obs.pose.yaw + (rand()-0.5)*0.54,
      mu: 0.16 + rand()*0.4, restitution: 0.22 + rand()*0.45,
      gain: 0.92 + 0.16*rand(), depth: (rand()-0.5)*0.46,
      threshold: 0.042 + rand()*0.065
    };
  }

  function votes(items, weight) {
    const totals = Array(6).fill(0);
    for (const item of items) totals[item.face-1] += weight(item);
    const sum = totals.reduce((x,y) => x+y);
    return totals.map(x => x/sum);
  }

  function summarize(candidates, obs, config) {
    const settled = candidates.filter(c => c.settled).sort((a,b) => a.cost-b.cost);
    if (!settled.length) throw Error("No settled rolls. Include a longer quiet tail or check the motion scale.");
    const prior = votes(settled, () => 1);
    const best = settled[0].cost;
    // Keep all ties at the cutoff. With silence, every settled roll votes.
    const cutoff = settled[Math.min(config.keep, settled.length)-1].cost;
    const selected = settled.filter(c => c.cost <= cutoff);
    const weights = selected.map(c => Math.exp(-(c.cost-best)/config.temperature));
    const norm = weights.reduce((x,y) => x+y);
    selected.forEach((c,i) => { c.weight = weights[i]/norm; });
    const scores = votes(selected, c => c.weight);
    const ranking = [1,2,3,4,5,6].sort((a,b) => scores[b-1]-scores[a-1]);
    const gap = scores[ranking[0]-1]-scores[ranking[1]-1];
    const ess = 1/selected.reduce((sum,c) => sum+c.weight**2,0);
    const warnings = [];
    if (!obs.track) warnings.push("Cup motion is sampled from a shake model.");
    if (!obs.peaks.length) warnings.push("No peaks detected. Motion-only vote.");
    if (settled.length < 0.8*config.samples) warnings.push("Many rolls still moving at cutoff.");
    if (obs.peaks.length && best/obs.peaks.length > 0.65) warnings.push("Weak timing match.");
    if (gap < 0.08) warnings.push("Close vote.");
    if (ess < 10) warnings.push("Few effective samples.");
    return {scores, prior, ranking, gap, ess, best, cutoff, warnings,
            valid: settled.length, retained: selected.length, prediction: gap < 1e-12 ? null : ranking[0]};
  }

  function search(obs, settings = {}) {
    const config = {...defaults, ...settings};
    validate(obs, config);
    const fixed = obs.track ? P.drive(obs, config.hz) : null;
    const candidates = [];
    function sample(index, record) {
      const seed = (config.seed + Math.imul(index+1, 0x9e3779b1)) >>> 0;
      const rand = P.random(seed);
      const track = obs.track || guessedPath(obs, rand);
      const params = parameters(obs, rand);
      const motion = fixed || P.drive({...obs, track}, config.hz);
      const roll = P.simulate(obs, motion, params, record);
      if (record) return {...roll, params, track};
      const times = roll.events.map(e => e.t);
      return {index, face:roll.face, settled:roll.settled, hits:times.length, weight:0,
              cost: obs.peaks.length ? distance(obs.peaks, times, config.tolerance) : 0};
    }
    function advance(batch = config.samples) {
      const end = Math.min(config.samples, candidates.length+batch);
      while (candidates.length < end) candidates.push(sample(candidates.length, false));
      return candidates.length/config.samples;
    }
    function result() {
      if (candidates.length !== config.samples) throw Error("Search incomplete.");
      const summary = summarize(candidates, obs, config);
      const representatives = summary.ranking.map(face => {
        const best = candidates.filter(c => c.settled && c.face === face)
          .sort((a,b) => a.cost-b.cost)[0];
        return best ? {...best, ...sample(best.index,true)} : null;
      }).filter(Boolean);
      return {config, observation:obs, summary, candidates, representatives};
    }
    return {advance,result};
  }
  return {defaults, search, distance, parameters, summarize, validate};
})(typeof module === "undefined" ? Physics : require("./physics.js"));
if (typeof module !== "undefined") module.exports = Inference;
