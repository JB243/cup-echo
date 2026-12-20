"use strict";
// Optional asset builder. Run from the repository root with @napi-rs/canvas
// installed and FFmpeg on PATH. The browser app needs neither dependency.
const {createCanvas} = require("@napi-rs/canvas");
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Demo = require("../src/demo.js");
const Inference = require("../src/inference.js");
const Render = require("../src/render.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cup-echo-"));
const camera = createCanvas(800,650), model = createCanvas(800,650);
const card = createCanvas(1000,592);
const ctx = card.getContext("2d");
const {observation:obs, samples, rate, truth} = Demo.trial(1);
const run = Inference.search(obs);
run.advance();
const {summary, representatives} = run.result();
const roll = representatives[0];

function label(text,x,y,size,color="#142541",weight="bold") {
  ctx.fillStyle = color;
  ctx.font = weight+" "+size+"px DejaVu Sans, sans-serif";
  ctx.fillText(text,x,y);
}
function comparison(t) {
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(0,0,card.width,card.height);
  label("Cup Echo",24,41,28);
  label("SYNTHETIC ROLL 01",205,39,14,"#536684");
  label("1,800 simulations   /   "+summary.retained+" kept",688,39,16,"#536684");
  ctx.drawImage(camera,24,65,376,306);
  ctx.drawImage(model,414,65,376,306);
  label("Cup motion",24,399,18);
  label("Candidate ending on "+roll.face,414,399,18);
  label("Face votes",816,89,19);
  summary.ranking.forEach((n,i) => {
    const y = 128+41*i;
    const v = summary.scores[n-1];
    label(String(n),816,y,18);
    ctx.fillStyle = "#dae2ee";
    ctx.fillRect(843,y-11,68,9);
    ctx.fillStyle = i === 0 ? "#2159d9" : "#799ee6";
    ctx.fillRect(843,y-11,68*v/summary.scores[summary.ranking[0]-1],9);
    label((v*100).toFixed(1)+"%",922,y,15);
  });
  label("Vote "+(summary.prediction ?? "tie"),816,375,17,"#2159d9");
  if (t > 1.85) label("Hidden face "+truth,816,400,16,"#86430b");
  label("Audio",24,462,16);
  label("Detected",24,507,16,"#2159d9");
  label("Simulated",24,545,16,"#ad5012");
  const scale = 840/obs.duration;
  ctx.fillStyle = "#6a8ac4";
  for (let x=0;x<840;x++) {
    const i = Math.floor(x*samples.length/840);
    const amplitude = Math.max(...samples.subarray(i,i+80).map(Math.abs));
    const a = Math.max(1,Math.sqrt(amplitude)*27);
    ctx.fillRect(132+x,455-a,1,2*a);
  }
  ctx.fillStyle = "#e3eaf5";
  for (const y of [490,528]) ctx.fillRect(132,y,840,24);
  ctx.fillStyle = "#2159d9";
  for (const peak of obs.peaks) ctx.fillRect(132+peak*scale,490,3,24);
  ctx.fillStyle = "#df781f";
  for (const hit of roll.events) ctx.fillRect(132+hit.t*scale,528,3,24);
  ctx.fillStyle = "#152541";
  ctx.fillRect(132+t*scale,418,2,145);
}

function encode(args, options={}) {
  execFileSync("ffmpeg",["-v","error","-y",...args],options);
}

try {
  const audio = "examples/impacts.wav";
  encode(["-f","f32le","-ar",String(rate),"-ac","1","-i","pipe:0",audio],
         {input:Buffer.from(samples.buffer)});
  Render.startingPose(camera.getContext("2d"),obs.pose);
  fs.writeFileSync("examples/pose.png",camera.toBuffer("image/png"));
  for (let i=0; i<Math.round(obs.duration*60); i++) {
    const t = i/60;
    Render.cup(camera.getContext("2d"),obs,t,false);
    fs.writeFileSync(path.join(dir,"camera"+i+".png"),camera.toBuffer("image/png"));
    if (i%3 === 0) {
      Render.cup(camera.getContext("2d"),obs,t,true);
      Render.cutaway(model.getContext("2d"),obs,roll,t);
      comparison(t);
      fs.writeFileSync(path.join(dir,"pair"+(i/3)+".png"),card.toBuffer("image/png"));
    }
  }
  encode(["-framerate","60","-i",path.join(dir,"camera%d.png"),"-i",audio,
          "-c:v","libx264","-crf","15","-pix_fmt","yuv420p","-g","12","-c:a","aac",
          "-movflags","+faststart","examples/shaker.mp4"]);
  encode(["-framerate","20","-i",path.join(dir,"pair%d.png"),"-filter_complex",
    "setpts=1.6*PTS,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer:bayer_scale=3",
    "-loop","0","docs/replay.gif"]);
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
