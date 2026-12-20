/* SI units. Axes point right, away from the camera and up, respectively.
 * Unit mass. The cube has scalar inertia, even as its orientation changes.
 * The body moves relative to the cylinder, but velocities are world velocities.
 */
"use strict";
const Physics = (() => {
  const gravity = 9.81;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  function random(seed) {
    // Mulberry32, for reproducible sampling on the same JS engine.
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Each group of three entries is one local basis vector in world coordinates.
  function basis(yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return [c, s, 0, -s, c, 0, 0, 0, 1];
  }

  function face(axes, pose) {
    const vertical = [axes[2], axes[5], axes[8]];
    const index = vertical.map(Math.abs).indexOf(Math.max(...vertical.map(Math.abs)));
    const positive = [pose.right, 7 - pose.front, pose.top][index];
    return {number: vertical[index] >= 0 ? positive : 7 - positive,
            alignment: Math.abs(vertical[index])};
  }

  // Rodrigues' rotation formula applied to the three columns.
  function rotate(axes, omega, dt) {
    const [x, y, z] = omega;
    const speed2 = x*x + y*y + z*z;
    if (speed2 < 1e-16) return;
    const speed = Math.sqrt(speed2);
    const a = Math.sin(speed * dt) / speed;
    const b = (1 - Math.cos(speed * dt)) / speed2;
    for (let i = 0; i < 9; i += 3) {
      const u = y * axes[i+2] - z * axes[i+1];
      const v = z * axes[i] - x * axes[i+2];
      const w = x * axes[i+1] - y * axes[i];
      axes[i]   += a*u + b*(y*w - z*v);
      axes[i+1] += a*v + b*(z*u - x*w);
      axes[i+2] += a*w + b*(x*v - y*u);
    }
  }

  // Cubic interpolation of regularly sampled [horizontal, vertical] centers.
  function interpolate(track, index, axis) {
    const last = track.length - 1;
    index = clamp(index, 0, last);
    const i = Math.floor(index), f = index - i;
    const a = track[Math.max(i-1, 0)][axis], b = track[i][axis];
    const c = track[Math.min(i+1, last)][axis], d = track[Math.min(i+2, last)][axis];
    return b + 0.5*f*(c-a + f*(2*a-5*b+4*c-d + f*(3*(b-c)+d-a)));
  }

  function drive(observation, hz) {
    const {track, duration, table} = observation;
    const n = Math.ceil(duration * hz);
    const dx = new Float64Array(n), dz = new Float64Array(n);
    let x = track[0][0], z = track[0][1];
    for (let i = 0; i < n; i++) {
      const index = (i+1) * (track.length-1) / n;
      const nextX = interpolate(track, index, 0);
      const nextZ = interpolate(track, index, 1);
      dx[i] = nextX - x;
      dz[i] = table ? 0 : nextZ - z;
      x = nextX;
      z = nextZ;
    }
    return {dx, dz, hz};
  }

  function applyImpulse(body, rx, ry, rz, x, y, z) {
    const {velocity, spin, invI} = body;
    velocity[0] += x;
    velocity[1] += y;
    velocity[2] += z;
    spin[0] += invI * (ry*z - rz*y);
    spin[1] += invI * (rz*x - rx*z);
    spin[2] += invI * (rx*y - ry*x);
  }

  // First cancel approaching normal speed, then clamp the friction impulse
  // to the Coulomb cone using the *updated* tangential speed.
  function resolve(body, rx, ry, rz, nx, ny, nz, vx, vy, vz, bounce) {
    const {velocity, spin, invI, mu} = body;
    let ux = velocity[0] - vx + spin[1]*rz - spin[2]*ry;
    let uy = velocity[1] - vy + spin[2]*rx - spin[0]*rz;
    let uz = velocity[2] - vz + spin[0]*ry - spin[1]*rx;
    const un = ux*nx + uy*ny + uz*nz;
    if (un >= 0) return 0;
    const r2 = rx*rx + ry*ry + rz*rz;
    const rn = rx*nx + ry*ny + rz*nz;
    const e = un < -0.12 ? bounce : 0;
    const impulse = -(1 + e) * un / (1 + invI * (r2 - rn*rn));
    applyImpulse(body, rx, ry, rz, nx*impulse, ny*impulse, nz*impulse);

    ux = velocity[0] - vx + spin[1]*rz - spin[2]*ry;
    uy = velocity[1] - vy + spin[2]*rx - spin[0]*rz;
    uz = velocity[2] - vz + spin[0]*ry - spin[1]*rx;
    const residual = ux*nx + uy*ny + uz*nz;
    const tx = ux - residual*nx, ty = uy - residual*ny, tz = uz - residual*nz;
    const tangential2 = tx*tx + ty*ty + tz*tz;
    if (tangential2 > 1e-18) {
      const rt = tx*rx + ty*ry + tz*rz;
      const inverseMass = 1 + invI * (r2 - rt*rt/tangential2);
      const scale = -Math.min(1/inverseMass, mu*impulse/Math.sqrt(tangential2));
      applyImpulse(body, rx, ry, rz, tx*scale, ty*scale, tz*scale);
    }
    return impulse;
  }

  // Preallocate contacts. Multiple vertices can hit the floor or wall at once.
  function contacts(body, offsets, radius, height, half, vx, vy, vz, table, step) {
    const {position, axes} = body;
    let count = 0, pushZ = 0, pushX = 0, pushY = 0;
    let deepest = 0;
    for (let vertex = 0; vertex < 8; vertex++) {
      const index = (vertex + step) & 7;
      const a = index & 1 ? half : -half;
      const b = index & 2 ? half : -half;
      const c = index & 4 ? half : -half;
      const rx = a*axes[0] + b*axes[3] + c*axes[6];
      const ry = a*axes[1] + b*axes[4] + c*axes[7];
      const rz = a*axes[2] + b*axes[5] + c*axes[8];
      const x = position[0]+rx, y = position[1]+ry, z = position[2]+rz;
      // A thin contact band keeps all four support vertices active at rest.
      if (z <= 0.00004 || z >= height-0.00004) {
        const floor = z <= 0.00004;
        pushZ = floor ? Math.max(pushZ, -z) : Math.min(pushZ, height-z);
        const hit = offsets[count++];
        hit.rx = rx; hit.ry = ry; hit.rz = rz;
        hit.nx = 0; hit.ny = 0; hit.nz = floor ? 1 : -1;
        hit.static = floor && table;
      }
      if (x*x+y*y >= radius*radius) {
        const distance = Math.sqrt(x*x+y*y);
        const hit = offsets[count++];
        hit.rx = rx; hit.ry = ry; hit.rz = rz;
        hit.nx = -x/distance; hit.ny = -y/distance; hit.nz = 0;
        hit.static = false;
        if (distance - radius > deepest) {
          deepest = distance - radius;
          pushX = hit.nx * deepest;
          pushY = hit.ny * deepest;
        }
      }
    }
    position[0] += pushX;
    position[1] += pushY;
    position[2] += pushZ;
    let peak = 0;
    const passes = count > 1 ? 4 : 1;
    for (let pass = 0; pass < passes; pass++) {
      for (let i = 0; i < count; i++) {
        const hit = offsets[i];
        const impulse = resolve(body, hit.rx, hit.ry, hit.rz, hit.nx, hit.ny, hit.nz,
          hit.static ? 0 : vx, hit.static ? 0 : vy, hit.static ? 0 : vz,
          pass === 0 ? body.restitution : 0);
        peak = Math.max(peak, impulse);
      }
    }
    return peak;
  }

  function simulate(observation, motion, params, record = false) {
    const {side, radius, height, pose, table, duration} = observation;
    const {dx, dz, hz} = motion;
    const dt = 1/hz, half = side/2;
    const position = [params.x, params.y, half];
    const velocity = [0,0,0], spin = [0,0,0], axes = basis(params.yaw);
    const body = {position, velocity, spin, axes, invI: 6/(side*side),
                  mu: params.mu, restitution: params.restitution};
    const offsets = Array.from({length:16}, () => ({}));
    const events = [], frames = [];
    const stride = Math.round(hz/60);
    let quietSteps = 0;
    let sleeping = true;
    const save = t => frames.push({t, position: position.slice(), axes: axes.slice()});
    for (let i = 0; i < dx.length; i++) {
      if (record && i % stride === 0) save(i*dt);
      const shiftX = dx[i]*params.gain;
      const shiftY = dx[i]*params.depth;
      const shiftZ = dz[i]*params.gain;
      if (sleeping && shiftX === 0 && shiftY === 0 && shiftZ === 0) {
        quietSteps++;
        continue;
      }
      sleeping = false;
      velocity[2] -= gravity*dt;
      position[0] += velocity[0]*dt - shiftX;
      position[1] += velocity[1]*dt - shiftY;
      position[2] += velocity[2]*dt - shiftZ;
      rotate(axes, spin, dt);
      const peak = contacts(body, offsets, radius, height, half,
                            shiftX*hz, shiftY*hz, shiftZ*hz, table, i);
      const t = (i+1)*dt;
      if (peak > params.threshold) {
        const last = events.at(-1);
        if (last && t-last.t < 0.018) last.strength = Math.max(last.strength, peak);
        else events.push({t: Math.min(duration, t), strength: peak});
      }
      // Require rest relative to the floor and an upright face for the final call.
      const speed2 = velocity[0]**2 + velocity[1]**2 + velocity[2]**2;
      const spin2 = spin[0]**2 + spin[1]**2 + spin[2]**2;
      const still = speed2 < 0.03**2 && spin2 < 2.5**2 && position[2] < half*1.055
        && hz*Math.sqrt(shiftX**2 + shiftY**2 + shiftZ**2) < 0.04;
      quietSteps = still ? quietSteps+1 : 0;
      if (quietSteps >= hz*0.055 && shiftX === 0 && shiftY === 0 && shiftZ === 0) {
        velocity.fill(0);
        spin.fill(0);
        sleeping = true;
      }
    }
    if (record) save(duration);
    const top = face(axes, pose);
    const settled = quietSteps >= 0.055*hz && top.alignment > 0.995;
    return {events, frames, face: top.number, settled};
  }

  return {basis, rotate, face, drive, resolve, simulate, random, clamp, interpolate};
})();
if (typeof module !== "undefined") module.exports = Physics;
