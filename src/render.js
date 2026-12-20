"use strict";
const Render = ((Physics) => {
  const width = 800, height = 650, tau = 2*Math.PI;
  const pips = [
    [], [[0,0]], [[-1,-1],[1,1]], [[-1,-1],[0,0],[1,1]],
    [[-1,-1],[-1,1],[1,-1],[1,1]], [[-1,-1],[-1,1],[1,-1],[1,1],[0,0]],
    [[-1,-1],[-1,0],[-1,1],[1,-1],[1,0],[1,1]]
  ];

  function ellipse(c,x,y,rx,ry,fill,stroke,line=2) {
    c.beginPath();
    c.ellipse(x,y,rx,ry,0,0,tau);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
  }

  function path(c,points,stroke,line=2,fill=null) {
    c.beginPath();
    for (const point of points) c.lineTo(...point);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = line; c.strokeStyle = stroke; c.stroke(); }
  }

  function gradient(c,from,to,stops) {
    const g = c.createLinearGradient(...from,...to);
    for (const [p,color] of stops) g.addColorStop(p,color);
    return g;
  }

  function cupCenter(obs,t) {
    const i = t/obs.duration * (obs.track.length-1);
    return [400+Physics.interpolate(obs.track,i,0)*3100,
            319-Physics.interpolate(obs.track,i,1)*3100];
  }

  // Original synthetic camera target. Sticker diameter is 12 mm at 3100 px/m.
  function cup(c, obs, time, overlay = true) {
    c.save();
    c.fillStyle = gradient(c,[0,0],[800,610],[[0,"#c9d3e1"],[0.43,"#edf2f8"],[1,"#c2cddc"]]);
    c.fillRect(0,0,width,height);
    const [x,y] = cupCenter(obs,time);
    c.translate(x,y);
    c.save();
    c.filter = "blur(18px)";
    ellipse(c,40,170+(320-y)*0.3,166,27,"#14274b36");
    c.restore();
    const main = gradient(c,[-115,0],[115,0],
      [[0,"#153593"],[0.05,"#1a4bc2"],[0.23,"#2566eb"],[0.32,"#3376ff"],
       [0.51,"#205be0"],[0.77,"#1743be"],[0.96,"#102e8a"],[1,"#1a44ad"]]);
    const dark = gradient(c,[-122,0],[122,0],
      [[0,"#0b256d"],[0.15,"#1445bc"],[0.35,"#265aed"],[0.8,"#0d2780"],[1,"#061954"]]);
    c.fillStyle = main;
    c.fillRect(-115,-117,230,242);
    ellipse(c,0,125,115,31,main);
    for (const offset of [115,121,127]) {
      c.beginPath();
      c.ellipse(0,offset,115,29,0,0,Math.PI);
      c.strokeStyle = "#6d9bff66";
      c.lineWidth = 1.7;
      c.stroke();
    }
    ellipse(c,0,-94,115,31,"#122b8299");
    ellipse(c,0,-101,121,31,dark);
    c.fillStyle = dark;
    c.fillRect(-121,-127,242,26);
    ellipse(c,0,-127,121,32,"#356bf2","#668ffc");
    ellipse(c,0,-127,107,26,"#1c4ac4","#1946b7",3);
    ellipse(c,0,-126,102,22,"#295de0","#5481ff");
    for (let k=-26; k<=26; k++) {
      const a = k*0.058, u = 120*Math.sin(a), v = -127+32*Math.cos(a);
      path(c,[[u,v+3],[u,v+21]],"#b4cdff4d",2);
    }
    ellipse(c,0,13,18.6,18.6,"#ff407d");
    c.restore();
    if (overlay) {
      const points = [];
      for (let t = Math.max(0,time-0.38); t < time; t += 0.008) {
        const p = cupCenter(obs,t);
        points.push([p[0],p[1]+13]);
      }
      path(c,points,"#ffffffa0",4);
      ellipse(c,x,y+13,26,26,null,"#fff",3);
      ellipse(c,x,y+13,5,5,"#fff");
    }
  }

  function capture(c, media, t) {
    c.fillStyle = "#e3e9f0";
    c.fillRect(0,0,width,height);
    const {image, points, duration} = media;
    const w = image.videoWidth || image.naturalWidth;
    const h = image.videoHeight || image.naturalHeight;
    const scale = Math.min(width/w, height/h);
    const x = (width-w*scale)/2, y = (height-h*scale)/2;
    c.drawImage(image,x,y,w*scale,h*scale);
    if (!points) return;
    const index = Math.round((points.length-1)*t/duration);
    const coords = points.slice(Math.max(0,index-12), index+1)
      .map(p => [x+p.x*w*scale/media.frameWidth,y+p.y*h*scale/media.frameHeight]);
    path(c,coords,"#35e2e3",4);
    ellipse(c,...coords.at(-1),19,19,null,"#fff",4);
  }

  function cube(c, frame, pose, half, project, view) {
    const {position,axes} = frame;
    const labels = [pose.right,7-pose.front,pose.top];
    const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const columns = [axes.slice(0,3), axes.slice(3,6), axes.slice(6,9)];
    c.save();
    c.lineJoin = "round";
    for (const [i,normal] of columns.entries()) {
      const sign = dot(normal,view) > 0 ? 1 : -1;
      const u = columns[(i+1)%3], v = columns[(i+2)%3];
      function point(a,b) {
        return project(...position.map((p,k) => p+half*(sign*normal[k]+a*u[k]+b*v[k])));
      }
      const face = sign > 0 ? labels[i] : 7-labels[i];
      const light = dot(normal,[-0.38,-0.45,0.81])*sign;
      const shade = Math.round(212 + 43*light);
      const corners = [point(-1,-1),point(1,-1),point(1,1),point(-1,1),point(-1,-1)];
      path(c,corners,"#a1b0ca",2,"rgb("+shade+","+(shade+4)+","+(shade+13)+")");
      for (const [a,b] of pips[face]) {
        const circle = [];
        for (let k = 0; k <= 16; k++)
          circle.push(point(a*0.525+0.145*Math.cos(k*tau/16),b*0.525+0.145*Math.sin(k*tau/16)));
        path(c,circle,null,0,face === 1 ? "#f65335" : "#091e3c");
      }
    }
    c.restore();
  }

  function cutaway(c, obs, roll, time) {
    const {radius,height:h,side,pose} = obs;
    const scale = Math.min(535/(2*radius),485/(0.94*h+0.73*radius));
    const base = 335 + 0.466*h*scale;
    const project = (x,y,z) => [400+scale*(0.8*x+0.6*y),
      base+scale*(0.36*(0.6*x-0.8*y)-0.933*z)];
    c.fillStyle = gradient(c,[60,0],[810,680],[[0,"#182f51"],[1,"#0a182d"]]);
    c.fillRect(0,0,width,height);
    for (let i=-16;i<=16;i++) {
      const k = i*radius/5, d = 4*radius;
      path(c,[project(-d,k,0),project(d,k,0)],"#86b8ec20",1.6);
      path(c,[project(k,-d,0),project(k,d,0)],"#86b8ec20",1.6);
    }
    const rx = radius*scale, ry = rx*0.36, top = project(0,0,h)[1];
    const rim = "#8ebbf9";
    ellipse(c,400,base,rx,ry,"#5096ee22",rim,2);
    c.fillStyle = "#89bcff0c";
    c.fillRect(400-rx,top,2*rx,base-top);
    for (let k=0;k<=12;k++) {
      const x = 400+rx*Math.cos(k*Math.PI/12);
      const y = ry*Math.sin(k*Math.PI/12);
      path(c,[[x,top-y],[x,base-y]],k%12 ? "#97c3ff47" : rim,2);
    }
    ellipse(c,400,top,rx,ry,"#5897e31c",rim,3);
    for (const frac of [0.25,0.5,0.75]) {
      c.setLineDash([6,8]);
      ellipse(c,400,base+(top-base)*frac,rx,ry,null,"#acd0ff44",1.8);
      c.setLineDash([]);
    }
    if (!roll) return;
    const index = Math.min(roll.frames.length-1,Math.round(time*60));
    const frame = roll.frames[index];
    const [x,y] = frame.position;
    ellipse(c,...project(x,y,0),side*scale*0.72,side*scale*0.26,"#0007296e");
    const recent = roll.frames.slice(Math.max(0,index-32),index+1);
    c.save();
    c.lineCap = "round";
    for (let i=1;i<recent.length;i++) {
      c.globalAlpha = i/recent.length;
      path(c,[project(...recent[i-1].position),project(...recent[i].position)],"#f9ad53",5);
    }
    c.restore();
    for (const event of roll.events) {
      if (event.t > time || event.t < time-0.53) continue;
      const f = roll.frames[Math.min(index,Math.round(event.t*60))];
      ellipse(c,...project(...f.position),6,6,"#ffaf4f","#fff3c1");
    }
    cube(c,frame,pose,side/2,project,[0.6*0.933,-0.8*0.933,0.36]);
    c.beginPath();
    c.ellipse(400,base,rx,ry,0,0,Math.PI);
    c.strokeStyle = "#add7ff";
    c.lineWidth = 3;
    c.stroke();
  }
  function startingPose(c,pose) {
    c.fillStyle = "#edf2fa";
    c.fillRect(0,0,width,height);
    ellipse(c,415,433,168,58,"#c6d3e6");
    const project = (x,y,z) => [400+0.8*x+0.6*y,315+0.55*(0.6*x-0.8*y)-0.835*z];
    cube(c,{position:[0,0,0], axes:Physics.basis(pose.yaw)},pose,116,project,[0.501,-0.668,0.55]);
  }
  return {cup, cutaway, capture, pips, startingPose};
})(typeof module === "undefined" ? Physics : require("./physics.js"));
if (typeof module !== "undefined") module.exports = Render;
