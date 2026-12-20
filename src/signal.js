"use strict";
const Signals = (() => {
  // First difference emphasizes attack transients. Pick local energy maxima
  // over 2 ms windows, then suppress weaker neighbors inside 18 ms.
  function onsets(samples, rate, sensitivity = 1) {
    const block = Math.max(1, Math.round(rate * 0.002));
    const levels = [];
    let maximum = 0;
    for (let i = 0; i < samples.length; i += block) {
      let sum = 0;
      for (let k = i; k < Math.min(i+block, samples.length); k++) {
        const diff = samples[k] - (samples[k-1] || 0);
        sum += diff*diff;
      }
      levels.push(Math.sqrt(sum/block));
      maximum = Math.max(maximum, levels.at(-1));
    }
    const sorted = levels.slice().sort((a,b) => a-b);
    const median = sorted[Math.floor(sorted.length/2)] || 0;
    const limit = Math.max(1e-6, 5*median, 0.105*maximum) / sensitivity;
    const candidates = [];
    for (let i = 0; i < levels.length; i++) {
      if (levels[i] > limit && levels[i] > (levels[i-1] || 0) &&
          levels[i] >= (levels[i+1] || 0)) candidates.push(i);
    }
    candidates.sort((a,b) => levels[b]-levels[a]);
    const peaks = [];
    for (const i of candidates) {
      const t = i * block/rate;
      if (peaks.every(p => Math.abs(p-t) >= 0.018)) peaks.push(t);
    }
    return peaks.sort((a,b) => a-b);
  }

  // Find the largest connected patch of the selected saturated color.
  // Normalizing by brightness makes the sticker robust to mild shadow.
  function marker(image, reference) {
    const {data, width, height} = image;
    const [r,g,b] = reference;
    const sum = r+g+b;
    if (Math.max(...reference)-Math.min(...reference) < 65)
      throw Error("Pick the center of a brightly colored sticker.");
    const mask = new Uint8Array(width*height);
    const queue = new Int32Array(mask.length);
    for (let i = 0; i < mask.length; i++) {
      const k = i*4;
      const total = data[k] + data[k+1] + data[k+2];
      if (total < 70) continue;
      const dr = data[k]/total - r/sum;
      const dg = data[k+1]/total - g/sum;
      const db = data[k+2]/total - b/sum;
      if (dr*dr + dg*dg + db*db < 0.024) mask[i] = 1;
    }
    let best = null;
    function visit(j, tail) {
      if (mask[j]) {
        mask[j] = 0;
        queue[tail++] = j;
      }
      return tail;
    }
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      let tail = visit(i, 0), sx = 0, sy = 0;
      let left = width, right = 0;
      for (let head = 0; head < tail; head++) {
        const j = queue[head], x = j%width;
        sx += x;
        sy += Math.floor(j/width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        if (x > 0) tail = visit(j-1, tail);
        if (x < width-1) tail = visit(j+1, tail);
        if (j >= width) tail = visit(j-width, tail);
        if (j < mask.length-width) tail = visit(j+width, tail);
      }
      if (tail >= 16 && (!best || tail > best.area))
        best = {x: sx/tail, y: sy/tail, width: right-left+1, area: tail};
    }
    return best;
  }

  function calibrate(points, widthMm, table) {
    const start = points[0];
    if (!start || start.width < 8) throw Error("Use a larger sticker, at least 8 pixels wide.");
    if (points.some(p => !p || p.area < start.area*0.3 || p.area > start.area*2.8))
      throw Error("Marker lost. Keep one bright sticker visible throughout the clip.");
    // Compression can erode one or two edge pixels on the initial still.
    const widths = points.map(p => p.width).sort((a,b) => a-b);
    const scale = widthMm / (1000*widths[Math.floor(0.75*widths.length)]);
    const track = points.map((p,i) => {
      const a = points[Math.max(0,i-1)], b = points[Math.min(points.length-1,i+1)];
      return [scale*((a.x+2*p.x+b.x)/4-start.x),
              table ? 0 : scale*(start.y-(a.y+2*p.y+b.y)/4)];
    });
    for (let i=1; i<track.length; i++) {
      const speed = Math.hypot(track[i][0]-track[i-1][0],track[i][1]-track[i-1][1])*60;
      if (speed > 4) throw Error("Implausible marker jump. Check size, lighting and occlusion.");
    }
    return track;
  }
  // Three visible faces meet at O. Each is approximated by a parallelogram
  // spanned by two of the incident edges. Count dark pips on a light die.
  function readPose(image, [origin,left,right,bottom]) {
    const size = 84;
    function count(a,b) {
      const u = [a[0]-origin[0],a[1]-origin[1]];
      const v = [b[0]-origin[0],b[1]-origin[1]];
      if (Math.abs(u[0]*v[1]-u[1]*v[0]) < 500)
        throw Error("Choose a larger die or correct the selected corners.");
      const gray = new Float32Array(size*size);
      for (let i=0; i<gray.length; i++) {
        const s = 0.09 + 0.82*(i%size)/(size-1);
        const t = 0.09 + 0.82*Math.floor(i/size)/(size-1);
        const x = Math.round(origin[0]+s*u[0]+t*v[0]);
        const y = Math.round(origin[1]+s*u[1]+t*v[1]);
        if (x < 0 || x >= image.width || y < 0 || y >= image.height)
          throw Error("A selected face extends beyond the photo.");
        const k = 4*(y*image.width+x);
        gray[i] = 0.21*image.data[k]+0.72*image.data[k+1]+0.07*image.data[k+2];
      }
      const median = gray.slice().sort()[gray.length/2];
      const mask = gray.map(g => Number(g < 0.68*median));
      let dots = 0;
      for (let i=0; i<gray.length; i++) {
        if (!mask[i]) continue;
        const pixels = [i];
        mask[i] = 0;
        let touchesBorder = false;
        for (const p of pixels) {
          const x = p%size;
          if (!x || x === size-1 || p < size || p >= mask.length-size) {
            touchesBorder = true;
            continue;
          }
          for (const j of [p-1,p+1,p-size,p+size]) {
            if (mask[j]) { pixels.push(j); mask[j] = 0; }
          }
        }
        const fraction = pixels.length/gray.length;
        if (!touchesBorder && fraction > 0.004 && fraction < 0.11) dots++;
      }
      if (dots < 1 || dots > 6) throw Error("Unclear pips. Enter the faces manually.");
      return dots;
    }
    return {top:count(left,right),front:count(left,bottom),right:count(right,bottom)};
  }
  return {onsets, marker, calibrate, readPose};
})();
if (typeof module !== "undefined") module.exports = Signals;
