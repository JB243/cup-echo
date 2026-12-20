"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {execFileSync,spawnSync} = require("node:child_process");
const path = require("node:path");
const Signals = require("../src/signal.js");
const Demo = require("../src/demo.js");
const Inference = require("../src/inference.js");
const skip = spawnSync("ffmpeg",["-version"]).status !== 0 && "FFmpeg unavailable";
function decode(name,args) {
  return execFileSync("ffmpeg",["-v","error","-i",path.resolve(__dirname,"../examples",name),
    ...args,"pipe:1"],{maxBuffer:4*1024*1024});
}
function image(data) { return {data,width:640,height:520}; }
const raw = ["-vf","scale=640:520","-pix_fmt","rgba","-f","rawvideo"];

test("photo and WAV fixture recover pose and attacks",{skip},()=>{
  const photo = image(decode("pose.png",raw));
  const corners = [[339,246],[190,185],[450,164],[339,401]];
  const pose = Signals.readPose(photo,corners);
  assert.deepEqual(pose,{top:5,front:1,right:3});
  const wav = decode("impacts.wav",["-f","f32le"]);
  const peaks = Signals.onsets(new Float32Array(wav.buffer,wav.byteOffset,wav.length/4),24000);
  assert.deepEqual(peaks,Demo.trial().observation.peaks);
});

test("compressed MP4 to tracked centers, onsets and votes",{skip},async ()=>{
  const clip = path.resolve(__dirname,"../examples/shaker.mp4");
  const calibration = require("../examples/shaker.json");
  const {extract} = require("../tools/video.js");
  const observation = await extract(clip,calibration);
  const {track,peaks} = observation;
  assert.equal(track.length,169);
  const original = Demo.trial().observation;
  const error = track.reduce((sum,p,i) => sum+(original.track[i][0]-p[0])**2+
                             (original.track[i][1]-p[1])**2,0);
  const rms = Math.sqrt(error/track.length);
  assert.ok(rms < 0.003);
  assert.ok(peaks.length >= 8 && peaks.length <= 16);
  const job = Inference.search(observation,calibration.config);
  job.advance();
  const {summary} = job.result();
  console.log({rmsMm:1000*rms,detected:peaks.length,settled:summary.valid,prediction:summary.prediction});
  assert.ok(summary.valid > 1500);
  assert.ok(summary.scores.every(Number.isFinite));
});
