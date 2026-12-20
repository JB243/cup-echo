"use strict";
const MediaInput = (() => {
  function wait(target, event) {
    return new Promise((resolve,reject) => {
      const timer = setTimeout(fail, 8000);
      function clear() {
        clearTimeout(timer);
        target.removeEventListener("error",fail);
        target.removeEventListener(event,done);
      }
      function fail() {
        clear();
        reject(Error("Cannot decode this file. Try a short MP4 (H.264) or WebM clip."));
      }
      function done() { clear(); resolve(); }
      target.addEventListener(event,done);
      target.addEventListener("error",fail);
    });
  }

  async function open(file, still, url) {
    if (!file) throw Error("Choose a file first.");
    const image = document.createElement(still ? "img" : "video");
    image.muted = true;
    image.playsInline = true;
    image.preload = "auto";
    const loading = wait(image, still ? "load" : "loadeddata");
    image.src = url;
    await loading;
    if (!still && (!Number.isFinite(image.duration) || image.duration < 0.6 || image.duration > 10))
      throw Error("Trim the recording to 0.6–10 s with a finite duration.");
    const w = image.videoWidth || image.naturalWidth;
    const h = image.videoHeight || image.naturalHeight;
    const scale = Math.min(1, 640/Math.max(w,h));
    return {image, url, still, file, frameWidth:Math.round(w*scale), frameHeight:Math.round(h*scale)};
  }

  async function decode(file) {
    if (!file) throw Error("Add an audio file.");
    const decoder = new OfflineAudioContext(1, 1, 24000);
    let buffer;
    try {
      buffer = await decoder.decodeAudioData(await file.arrayBuffer());
    } catch {
      throw Error("Audio could not be decoded. Add a synchronized WAV file.");
    }
    if (buffer.duration < 0.6 || buffer.duration > 10.15)
      throw Error("Trim the audio to match your 0.6–10 s recording.");
    const samples = new Float32Array(buffer.length);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i=0; i<samples.length; i++) samples[i] += data[i]/buffer.numberOfChannels;
    }
    return {samples, rate:buffer.sampleRate};
  }

  async function seek(video, t) {
    if (!video.seeking && Math.abs(video.currentTime-t) < 0.00001) return;
    const done = wait(video,"seeked");
    video.currentTime = t;
    await done;
  }

  async function extract(media, file, geometry, stickerMm, progress) {
    const {image, still, frameWidth, frameHeight, color} = media;
    if (!still && !color) throw Error("Click the sticker in the preview first.");
    const {samples,rate} = await decode(file || (!still && media.file));
    const duration = still ? samples.length/rate : image.duration;
    if (Math.abs(samples.length/rate-duration) > 0.15)
      throw Error("The video and audio durations differ by over 150 ms.");
    const peaks = Signals.onsets(samples,rate).filter(t => t <= duration);
    let track = null, points = null;
    if (!still) {
      points = [];
      const canvas = document.createElement("canvas");
      canvas.width = frameWidth;
      canvas.height = frameHeight;
      const c = canvas.getContext("2d",{willReadFrequently:true});
      const n = Math.round(duration*60);
      // Query the video decoder on a regular time grid. For low-rate clips
      // adjacent requests may produce the same decoded frame.
      try {
        for (let i=0; i<=n; i++) {
          await seek(image,Math.min(duration-0.001,i*duration/n));
          c.drawImage(image,0,0,frameWidth,frameHeight);
          const frame = c.getImageData(0,0,frameWidth,frameHeight);
          const point = Signals.marker(frame,color);
          if (!point) throw Error("Lost the sticker at "+image.currentTime.toFixed(2)+" s.");
          if (i === 0 && Math.hypot(point.x-media.pick[0],point.y-media.pick[1]) > point.width)
            throw Error("A larger patch has the same color. Use a unique sticker.");
          points.push(point);
          progress(i/n);
        }
        track = Signals.calibrate(points,stickerMm,geometry.table);
      } finally {
        await seek(image,0);
      }
    }
    return {observation:{...geometry,track,duration,peaks}, samples,rate,
            media:{...media,points,duration}, name:media.file.name};
  }
  return {open,extract};
})();
