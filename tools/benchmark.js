"use strict";
// One row per synthetic throw, including misses. The same initial face is
// intentional: quantify how much a "never turned" baseline can explain.
const Demo = require("../src/demo.js");
const Inference = require("../src/inference.js");
const [trials=30, samples=360] = process.argv.slice(2).map(Number);
if (!Number.isInteger(trials) || trials < 1) throw Error("Use a positive trial count.");
const rows = [];
function evaluate(obs, track, seed) {
  const run = Inference.search({...obs, track}, {seed,samples,keep:Math.ceil(samples/18)});
  run.advance();
  return run.result().summary;
}
function call(scores) {
  const max = Math.max(...scores);
  return scores.filter(x => x === max).length > 1 ? null : scores.indexOf(max)+1;
}
function brier(scores, face) {
  return scores.reduce((sum,p,i) => sum + (p-Number(i+1 === face))**2,0);
}

for (let seed = 1; seed <= trials; seed++) {
  const {observation:obs, truth} = Demo.trial(seed);
  if (!truth) {
    rows.push({seed, truth});
    continue;
  }
  const withTrack = evaluate(obs, obs.track, 1000+seed);
  const withoutTrack = evaluate(obs, null, 1000+seed);
  const scores = {initial:[0,0,0,0,1,0], motion:withTrack.prior,
                  motionAudio:withTrack.scores, stillAudio:withoutTrack.scores};
  const row = {seed, truth, peaks: obs.peaks.length};
  for (const [key,values] of Object.entries(scores))
    row[key] = {call:call(values), brier:brier(values,truth), scores:values};
  rows.push(row);
}
const valid = rows.filter(r => r.truth);
const summary = {};
for (const key of ["initial","motion","motionAudio","stillAudio"]) {
  const hits = valid.filter(r => r[key].call === r.truth).length;
  const ties = valid.filter(r => r[key].call === null).length;
  const meanBrier = valid.reduce((sum,r) => sum+r[key].brier,0)/valid.length;
  summary[key] = {hits,ties,accuracy:hits/valid.length,meanBrier};
}
console.log(JSON.stringify({trials, samples, valid:valid.length, summary, rows}, null, 2));
