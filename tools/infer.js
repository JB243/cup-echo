"use strict";
// node tools/infer.js [observation-or-export.json] [draws] > result.json
const fs = require("node:fs");
const Demo = require("../src/demo.js");
const Inference = require("../src/inference.js");
const [input, count] = process.argv.slice(2);
const file = input ? JSON.parse(fs.readFileSync(input,"utf8")) : Demo.trial();
const config = {...Inference.defaults, ...file.config};
if (count) {
  config.samples = Number(count);
  config.keep = Math.min(config.keep, Math.ceil(config.samples/18));
}
const run = Inference.search(file.observation ?? file, config);
run.advance();
console.log(JSON.stringify(run.result()));
