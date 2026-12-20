"use strict";
// The fixture generator owns the hidden state. Only its observed track, pose,
// geometry and extracted onset times cross into Inference.search.
const Demo = ((P, S, I) => {
  function synthesize(events, duration, rate, rand) {
    const samples = new Float32Array(Math.round(duration*rate));
    for (let i = 0; i < samples.length; i++) samples[i] = (rand()-0.5)*0.004;
    for (const hit of events) {
      const start = Math.round((hit.t + 0.001*(rand()-0.5))*rate);
      const amplitude = Math.min(0.82, 0.32+hit.strength);
      for (let k = 0; k < rate*0.052 && k+start < samples.length; k++) {
        const t = k/rate;
        const ring = 0.53*Math.sin(2*Math.PI*1320*t) + 0.21*Math.sin(2*Math.PI*2660*t);
        samples[start+k] += amplitude*Math.exp(-t*127)*(ring+0.45*(rand()-0.5));
      }
    }
    return samples;
  }

  function trial(seed = 1) {
    const rand = P.random(seed);
    const duration = 2.8, rate = 24000;
    const amplitude = 0.05 + rand()*0.022;
    const frequency = 3.0 + rand()*1.6;
    const phase = rand()*Math.PI*2;
    const lift = 0.022+rand()*0.017;
    const track = Array.from({length:169}, (_,i) => {
      const t = i/60 - 0.3;
      if (t < 0 || t > 1.6) return [0,0];
      const envelope = Math.sin(Math.PI*t/1.6)**2;
      const angle = 2*Math.PI*frequency*t+phase;
      return [amplitude*envelope*Math.sin(angle),
              lift*envelope*Math.cos(angle*1.22)];
    });
    const geometry = {side:0.016, radius:0.037, height:0.078, table:false,
                      pose:{top:5, front:1, right:3, yaw:0}, duration};
    const params = I.parameters(geometry,rand);
    params.gain = 1;
    const truth = P.simulate(geometry, P.drive({...geometry,track},1200), params);
    const samples = synthesize(truth.events, duration, rate, rand);
    const peaks = S.onsets(samples,rate);
    return {observation:{...geometry,track,peaks}, samples, rate,
            truth:truth.settled ? truth.face : null};
  }
  return {trial};
})(...(typeof module === "undefined" ? [Physics, Signals, Inference] :
  [require("./physics.js"),require("./signal.js"),require("./inference.js")]));
if (typeof module !== "undefined") module.exports = Demo;
