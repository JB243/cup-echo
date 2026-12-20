"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const number = id => Number($(id).value);
  const camera = $("footage").getContext("2d");
  const inside = $("inside").getContext("2d");
  const dialog = $("dialog");
  const preview = $("preview");
  const previewCtx = preview.getContext("2d",{willReadFrequently:true});
  let data, result, roll, audioContext, audioNode;
  let restartOnPlay = true;
  let time = 0, playing = false, startTime, startPosition, request;
  let demoSeed = 1, pending, revision = 0;
  const percent = v => (v*100).toFixed(1)+"%";
  const video = () => data?.media && !data.media.still ? data.media.image : null;
  const duration = () => data.observation.duration;

  function die(element,n) {
    element.replaceChildren();
    for (const [x,y] of Render.pips[n]) {
      const pip = document.createElement("i");
      pip.style.gridColumn = x+2;
      pip.style.gridRow = y+2;
      element.append(pip);
    }
  }
  die(document.querySelector(".brand .die"),5);

  function draw() {
    const obs = data.observation;
    if (data.media) Render.capture(camera,data.media,time);
    else Render.cup(camera,obs,time);
    Render.cutaway(inside,obs,roll,time);
    $("clock").textContent = time.toFixed(3)+" / "+duration().toFixed(3)+" s";
    $("seek").value = time/duration();
    $("cursor").style.left = time/duration()*100+"%";
  }

  function timeline() {
    const canvas = $("wave"), c = canvas.getContext("2d");
    const {samples,rate,observation} = data;
    const {width,height} = canvas;
    c.clearRect(0,0,width,height);
    c.fillStyle = "#f4f7fb";
    for (const y of [98,148]) c.fillRect(0,y,width,42);
    const bin = duration()*rate/width;
    c.fillStyle = "#6887be";
    for (let x=0;x<width;x++) {
      let peak = 0;
      for (let i=Math.floor(x*bin);i<(x+1)*bin && i<samples.length;i++)
        peak = Math.max(Math.abs(samples[i]),peak);
      const h = Math.max(1,Math.min(44,Math.sqrt(peak)*47));
      c.fillRect(x,46-h,1,2*h);
    }
    const observed = observation.peaks;
    const simulated = roll?.events || [];
    c.fillStyle = "#2259d8";
    for (const t of observed) c.fillRect(width*t/duration()-3,102,6,34);
    c.fillStyle = "#e1812f";
    for (const hit of simulated) c.fillRect(width*hit.t/duration()-3,152,6,34);
    $("peaks").textContent = "Detected · "+observed.length;
    $("hits").textContent = "Simulated · "+simulated.length;
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(request);
    audioNode?.stop();
    audioNode = null;
    video()?.pause();
    $("play").textContent = "▶";
  }

  function tick() {
    if (!playing) return;
    time = Math.min(duration(),startPosition + (audioContext.currentTime-startTime)*number("speed"));
    draw();
    if (time >= duration()) pause();
    else request = requestAnimationFrame(tick);
  }

  async function play() {
    if (playing) return pause();
    if (restartOnPlay || time >= duration()-0.01) time = 0;
    restartOnPlay = false;
    audioContext ??= new AudioContext();
    await audioContext.resume();
    const buffer = audioContext.createBuffer(1,data.samples.length,data.rate);
    buffer.copyToChannel(data.samples,0);
    audioNode = audioContext.createBufferSource();
    audioNode.buffer = buffer;
    audioNode.playbackRate.value = number("speed");
    audioNode.connect(audioContext.destination);
    if (video()) {
      const v = video();
      v.currentTime = time;
      v.playbackRate = number("speed");
      v.muted = true;
      v.play().catch(() => { $("status").textContent = "Video paused. Drag to seek."; });
    }
    startPosition = time;
    startTime = audioContext.currentTime;
    audioNode.start(0,time);
    playing = true;
    $("play").textContent = "Ⅱ";
    tick();
  }
  $("play").onclick = play;
  $("speed").onchange = () => {
    if (playing) { pause(); play(); }
  };
  $("seek").oninput = () => {
    pause();
    restartOnPlay = false;
    time = number("seek")*duration();
    if (video()) video().currentTime = time;
    draw();
  };

  function choose(face) {
    roll = result.representatives.find(r => r.face === face);
    $("trialId").textContent = "Roll #"+(roll.index+1);
    $("candidate").textContent = "Ends on "+face+(roll.weight === 0 ? " · outside vote" : "");
    $("cost").textContent = result.observation.peaks.length ? "Cost "+roll.cost.toFixed(2) : "Unweighted";
    for (const button of $("bars").children) {
      const selected = Number(button.dataset.face) === face;
      button.classList.toggle("selected",selected);
      button.setAttribute("aria-pressed",selected);
    }
    draw();
    timeline();
  }

  function display() {
    const {summary:s,config,observation:obs} = result;
    $("bars").replaceChildren();
    const maximum = Math.max(...s.scores,...s.prior);
    for (const n of s.ranking) {
      const v = s.scores[n-1], base = s.prior[n-1];
      const button = document.createElement("button");
      button.className = "bar";
      button.dataset.face = n;
      button.innerHTML = '<span class="die"></span><span class="rail"><b></b><em></em></span><span></span>';
      die(button.firstChild,n);
      button.querySelector("b").style.width = (v/maximum*100)+"%";
      button.querySelector("em").style.left = (base/maximum*100)+"%";
      button.lastChild.textContent = percent(v);
      button.title = "Face "+n+" · vote "+percent(v)+" · before weighting "+percent(base);
      button.setAttribute("aria-label",button.title);
      button.disabled = !result.representatives.some(r => r.face === n);
      button.onclick = () => choose(n);
      $("bars").append(button);
    }
    $("count").textContent = s.retained.toLocaleString("en-US")+" kept";
    $("call").textContent = s.prediction ? "Top vote · "+s.prediction : "Tied vote";
    $("status").textContent = s.valid.toLocaleString("en-US")+" settled of "+
      config.samples.toLocaleString("en-US")+" · Effective samples "+s.ess.toFixed(1);
    $("diagnosis").textContent = s.warnings.join(" ");
    $("priorLabel").textContent = obs.track ? "Motion only" : "Before weighting";
    $("reveal").hidden = !!data.media;
    $("reveal").textContent = "Reveal roll";
    $("reveal").disabled = !data.truth;
    const mode = !obs.track ? "Pose + sound · sampled motion" : obs.peaks.length ? "Motion + sound" : "Motion only";
    $("subtitle").textContent = mode+"  ·  "+Math.round(obs.side*1000)+" mm die  ·  "+
      Math.round(obs.radius*2000)+" mm cup  ·  "+(obs.table ? "Sliding cup" : "Sealed shaker");
    $("source").textContent = data.media?.still ? "Initial pose" : obs.track ? "Observed motion" : "Motion withheld";
    choose(s.ranking[0]);
  }

  function busy(value) {
    for (const id of ["run","next","import","previous","play","export","seek","mode"])
      $(id).disabled = value;
    $("previous").disabled = value || demoSeed <= 1;
  }

  async function solve(input) {
    const mode = $("mode").value;
    const observation = {...input.observation};
    if (mode === "audio") observation.track = null;
    if (mode === "motion") observation.peaks = [];
    const config = {samples:number("n"),keep:number("k"),seed:number("seed"),
                    tolerance:number("tolerance")/1000};
    const search = Inference.search(observation,config);
    pause();
    busy(true);
    try {
      let fraction = 0;
      while (fraction < 1) {
        fraction = search.advance(24);
        $("status").textContent = "Simulating "+Math.round(fraction*100)+"%";
        await new Promise(resolve => setTimeout(resolve,0));
      }
      const completed = search.result();
      if (data?.media && data.media.url !== input.media?.url) URL.revokeObjectURL(data.media.url);
      data = input;
      result = completed;
      time = data.media ? 0 : 1.15;
      restartOnPlay = true;
      if (video()) {
        video().onseeked = draw;
        video().currentTime = 0;
      }
      $("title").textContent = data.name || "Synthetic roll "+String(demoSeed).padStart(2,"0");
      $("tag").textContent = data.media ? "Local file" : "Synthetic";
      $("initial").textContent = "Top "+observation.pose.top+" · Front "+observation.pose.front+
        " · Right "+observation.pose.right;
      $("mode").querySelectorAll("option").forEach(o => {
        o.disabled = !input.observation.track && o.value !== "audio";
      });
      $("next").textContent = data.media ? "Open demo →" : "Next demo →";
      display();
    } finally {
      busy(false);
    }
  }

  function report(error) { $("status").textContent = error.message; }

  async function demo(seed) {
    const previous = demoSeed;
    demoSeed = seed;
    if (data?.media) $("mode").value = "both";
    const input = Demo.trial(seed);
    if (!data) {
      data = input;
      time = 1.15;
      draw();
      timeline();
    }
    try { await solve(input); }
    catch (error) { demoSeed = previous; report(error); }
  }

  $("next").onclick = () => demo(data.media ? 1 : demoSeed+1);
  $("previous").onclick = () => demo(Math.max(1,demoSeed-1));
  $("settings").onsubmit = e => { e.preventDefault(); solve(data).catch(report); };
  $("reveal").onclick = () => {
    $("reveal").textContent = "Simulated truth · "+data.truth;
    $("reveal").disabled = true;
  };
  $("export").onclick = () => {
    const link = document.createElement("a");
    link.download = "cup-echo.json";
    const json = JSON.stringify({...result, demoSeed:data.media ? undefined : demoSeed});
    link.href = URL.createObjectURL(new Blob([json],{type:"application/json"}));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  };

  function resetPreview() {
    revision++;
    if (pending) URL.revokeObjectURL(pending.url);
    pending = null;
    preview.hidden = true;
    $("error").textContent = "";
  }

  function changeSource() {
    resetPreview();
    const still = $("kind").value === "still";
    $("movieLabel").hidden = still;
    $("photoLabel").hidden = !still;
    $("markerLabel").hidden = still;
    $("sticker").disabled = still;
    $("audioHint").textContent = still ? "Impact audio" : "Optional synchronized audio override";
    $("hint").textContent = still ? "Enter faces below, or click where the three faces meet to count pips on a light die." :
      "Click the sticker in the first frame to calibrate tracking.";
    $("analyze").textContent = still ? "Analyze audio" : "Track & analyze";
    for (const id of ["movie","photo","audio"]) $(id).value = "";
  }
  $("import").onclick = () => {
    pause();
    $("load").reset();
    changeSource();
    dialog.showModal();
  };
  $("close").onclick = () => dialog.close();
  dialog.onclose = resetPreview;
  $("kind").onchange = changeSource;

  async function previewFile(event) {
    resetPreview();
    const ticket = revision;
    const file = event.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const media = await MediaInput.open(file,$("kind").value === "still",url);
      if (ticket !== revision) return URL.revokeObjectURL(url);
      pending = media;
      preview.width = media.frameWidth;
      preview.height = media.frameHeight;
      previewCtx.drawImage(media.image,0,0,preview.width,preview.height);
      preview.hidden = false;
    } catch (e) {
      URL.revokeObjectURL(url);
      if (ticket === revision) $("error").textContent = e.message;
    }
  }
  $("movie").onchange = previewFile;
  $("photo").onchange = previewFile;
  preview.onclick = event => {
    if (!pending || $("analyze").disabled) return;
    const x = Math.floor(event.offsetX*preview.width/preview.clientWidth);
    const y = Math.floor(event.offsetY*preview.height/preview.clientHeight);
    previewCtx.drawImage(pending.image,0,0,preview.width,preview.height);
    if (pending.still) {
      const corners = pending.corners ??= [];
      corners.push([x,y]);
      const image = previewCtx.getImageData(0,0,preview.width,preview.height);
      previewCtx.fillStyle = "#e52667";
      for (const [u,v] of corners) {
        previewCtx.beginPath();
        previewCtx.arc(u,v,7,0,2*Math.PI);
        previewCtx.fill();
      }
      const steps = ["upper left","upper right","bottom"];
      if (corners.length < 4) {
        $("hint").textContent = "Follow the edge from the central corner to the "+steps[corners.length-1]+" and click its end.";
        return;
      }
      try {
        const pose = Signals.readPose(image,corners);
        for (const key of ["top","front","right"]) $(key).value = pose[key];
        $("hint").textContent = "Check the three counts below. Click the central corner again to restart.";
      } catch (error) {
        $("hint").textContent = error.message+" Click the central corner again to restart.";
      }
      pending.corners = [];
      return;
    }
    pending.pick = [x,y];
    pending.color = [...previewCtx.getImageData(x,y,1,1).data].slice(0,3);
    previewCtx.beginPath();
    previewCtx.arc(x,y,18,0,2*Math.PI);
    previewCtx.strokeStyle = "white";
    previewCtx.lineWidth = 3;
    previewCtx.stroke();
    $("hint").textContent = "Sticker selected. Enter its real width and the starting pose.";
    $("error").textContent = "";
  };

  dialog.oncancel = e => { if ($("analyze").disabled) e.preventDefault(); };
  $("load").onsubmit = async e => {
    e.preventDefault();
    const oldMode = $("mode").value;
    const controls = [...$("load").elements].filter(c => !c.disabled);
    controls.forEach(c => { c.disabled = true; });
    try {
      if (!pending) throw Error("Choose your source and wait for the preview.");
      const geometry = {
        pose:{top:number("top"), front:number("front"), right:number("right"), yaw:number("yaw")*Math.PI/180},
        side:number("edge")/1000, radius:number("diameter")/2000,
        height:number("height")/1000, table:$("base").value === "table"
      };
      const input = await MediaInput.extract(pending,$("audio").files[0],geometry,number("sticker"),
        p => { $("analyze").textContent = "Tracking "+Math.round(p*100)+"%"; });
      $("mode").value = pending.still ? "audio" : "both";
      $("analyze").textContent = "Simulating…";
      await solve(input);
      pending = null;
      dialog.close();
    } catch (error) {
      $("mode").value = oldMode;
      $("error").textContent = error.message;
      $("analyze").textContent = "Retry analysis";
    } finally {
      controls.forEach(c => { c.disabled = false; });
    }
  };
  demo(1);
})();
