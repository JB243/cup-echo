"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const P = require("../src/physics.js");
const S = require("../src/signal.js");
const I = require("../src/inference.js");
const Demo = require("../src/demo.js");
const fixture = Demo.trial(1).observation;

function close(actual,expected,eps=1e-8) {
  assert.ok(Math.abs(actual-expected)<eps,actual+" differs from "+expected);
}
function fit(obs) {
  const job = I.search(obs,{samples:60,keep:10});
  job.advance(11);
  assert.throws(() => job.result(), /incomplete/);
  job.advance();
  return job.result();
}

test("normal restitution and angular response at the center of a flat face",()=>{
  const body = {velocity:[0,0,-2],spin:[0,0,0],invI:6,mu:0.2};
  const j = P.resolve(body,0,0,-0.5,0,0,1,0,0,0,0.4);
  close(j,2.8);
  close(body.velocity[2],0.8);
  assert.deepEqual(body.spin,[0,0,0]);
  assert.equal(P.resolve(body,0,0,-0.5,0,0,1,0,0,0,0.4),0);
});

test("off-center collision transfers angular momentum and dissipates energy",()=>{
  const body = {velocity:[0,0,-1],spin:[0,0,0],invI:6,mu:0.3};
  P.resolve(body,0.45,0,-0.5,0,0,1,0,0,0,0.4);
  assert.ok(body.spin[1]<0);
  const energy = Math.hypot(...body.velocity)**2 + Math.hypot(...body.spin)**2/6;
  assert.ok(energy < 1);
});

test("quarter turns map the six faces in world coordinates",()=>{
  const seen = new Set();
  for (const axis of [[1,0,0],[0,1,0]]) {
    const basis = P.basis(0);
    for (let i=0;i<4;i++) {
      seen.add(P.face(basis,fixture.pose).number);
      P.rotate(basis,axis,Math.PI/2);
    }
    basis.forEach((v,i) => close(v,P.basis(0)[i]));
  }
  assert.equal(seen.size,6);
});

test("resting cube stays still and silent, with no arbitrary top-K tie break",()=>{
  const result = fit({...fixture,track:[[0,0],[0,0]],peaks:[]});
  assert.equal(result.summary.retained,60);
  assert.equal(result.summary.prediction,fixture.pose.top);
  const {events,frames} = result.representatives[0];
  assert.deepEqual(frames.at(-1).position,frames[0].position);
  assert.equal(events.length,0);
});

test("event distance respects one-to-one timing, insertions and deletions",()=>{
  assert.equal(I.distance([],[],0.02),0);
  assert.equal(I.distance([],[0.1,0.2],0.02),2);
  close(I.distance([0.11],[0.1],0.02),0.5);
  close(I.distance([0.1,0.11],[0.1],0.02),1);
  close(I.distance([0.2],[0.1],0.02),2);
  const a = [0.1,0.12,0.6], b = [0.11,0.59];
  close(I.distance(a,b,0.02),I.distance(b,a,0.02));
});

test("audio peaks exclude silence and suppress nearby echoes",()=>{
  const samples = new Float32Array(24000);
  assert.deepEqual(S.onsets(samples,24000),[]);
  for (const index of [2400,2460,4800]) samples[index] = 0.75;
  assert.deepEqual(S.onsets(samples,24000),[0.1,0.2]);
});

test("missing evidence, invalid poses and unsettled runs fail explicitly",()=>{
  assert.throws(() => fit({...fixture,track:null,peaks:[]}),/No impacts/);
  assert.throws(() => fit({...fixture,pose:{...fixture.pose,front:2}}),/adjacent/);
  assert.throws(() => I.summarize([],fixture,I.defaults),/settled/);
  assert.throws(() => fit({...fixture,peaks:[0.2,0.1]}),/impact/);
  assert.throws(() => S.calibrate([null],12,true),/larger/);
});

test("fixed seed reproduces inference and pose labels never affect event costs",()=>{
  const a = fit(fixture);
  const b = fit({...fixture,truth:99});
  assert.deepEqual(a.summary,b.summary);
  const pose = {...fixture.pose,front:6,right:4};
  const c = fit({...fixture,pose});
  assert.deepEqual(a.candidates.map(r => r.cost),c.candidates.map(r => r.cost));
  const change = r => [2,5].includes(r.face) ? r.face : 7-r.face;
  assert.deepEqual(a.candidates.map(change),c.candidates.map(r => r.face));
  assert.ok(a.candidates.some(r => r.face !== change(r)));
  close(a.summary.scores.reduce((x,y) => x+y),1);
  close(a.candidates.reduce((s,c) => s+c.weight,0),1);
  assert.ok(a.summary.ess <= a.summary.retained+1e-8);
  for (const r of a.representatives) {
    const last = r.frames.at(-1);
    assert.equal(P.face(last.axes,fixture.pose).number,r.face);
    close(I.distance(fixture.peaks,r.events.map(e=>e.t),I.defaults.tolerance),r.cost);
  }
});

test("pose plus sound works with a fully missing path",()=>{
  const result = fit({...fixture,track:null});
  assert.ok(result.summary.warnings.some(s => s.includes("sampled")));
  assert.ok(result.representatives[0].track.length > 2);
});

test("table mode ignores vertical marker motion",()=>{
  const motion = P.drive({...fixture,table:true},600);
  assert.ok(motion.dz.every(x => x === 0));
  assert.ok(motion.dx.some(x => x !== 0));
});
