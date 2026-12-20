"use strict";
// Optional FFmpeg front end for batch work. Supply one local, pre-reveal
// recording and a calibration JSON, following examples/shaker.json.
const {execFileSync,spawn} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const Signals = require("../src/signal.js");
const Inference = require("../src/inference.js");

function ffmpegArgs(file) {
  return ["-nostdin","-v","error","-protocol_whitelist","file,pipe","-i",path.resolve(file)];
}

async function readTrack(file, color) {
  const width = 640, height = 640;
  const frame = Buffer.alloc(width*height*4);
  const points = [];
  const filter = "fps=60,scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2";
  const decoder = spawn("ffmpeg",[...ffmpegArgs(file),"-an","-vf",filter,"-pix_fmt","rgba","-f","rawvideo","pipe:1"],
    {stdio:["ignore","pipe","inherit"]});
  const done = new Promise(resolve => {
    decoder.on("error", () => resolve(-1));
    decoder.on("close",resolve);
  });
  let used = 0;
  try {
    for await (const chunk of decoder.stdout) {
      let offset = 0;
      while (offset < chunk.length) {
        const copied = chunk.copy(frame,used,offset);
        used += copied;
        offset += copied;
        if (used === frame.length) {
          if (points.length >= 600) throw Error("Limit the clip to ten seconds.");
          points.push(Signals.marker({data:frame,width,height},color));
          used = 0;
        }
      }
    }
    if (await done !== 0 || used || points.length < 36) throw Error("Cannot decode video. Check FFmpeg and clip length.");
  } finally {
    if (decoder.exitCode === null) decoder.kill();
  }
  points.push(points.at(-1));
  return points;
}

async function extract(file, calibration) {
  const {pose,side,radius,height,table,color,stickerMm} = calibration;
  if (!Array.isArray(color) || color.length !== 3 || !color.every(x => Number.isFinite(x) && x>=0 && x<=255)
    || !Number.isFinite(stickerMm) || stickerMm<=0) throw Error("Check stickerMm and RGB color.");
  const points = await readTrack(file,color);
  const duration = (points.length-1)/60;
  const track = Signals.calibrate(points,stickerMm,table);
  const audio = execFileSync("ffmpeg",[...ffmpegArgs(file),"-vn","-f","f32le","-ac","1","-ar","24000","pipe:1"],
                            {maxBuffer:2*1024*1024});
  const samples = new Float32Array(audio.buffer,audio.byteOffset,audio.length/4);
  if (Math.abs(samples.length/24000-duration)>0.15) throw Error("Audio duration does not match video.");
  const peaks = Signals.onsets(samples,24000).filter(t=>t<=duration);
  return {pose,side,radius,height,table,track,duration,peaks};
}

async function main() {
  const [file,settings] = process.argv.slice(2);
  if (!file || !settings) throw Error("Usage: node tools/video.js clip.mp4 calibration.json");
  const calibration = JSON.parse(fs.readFileSync(settings,"utf8"));
  const obs = await extract(file,calibration);
  const run = Inference.search(obs,calibration.config);
  run.advance();
  console.log(JSON.stringify(run.result()));
}

if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = {extract};
