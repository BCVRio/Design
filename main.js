// ─── Shipping Lanes Particle Art — Evolving Edition ────────────────────────

const canvas = document.getElementById('c');
const ctx    = canvas.getContext('2d');

let W, H;
function resize() {
  W = canvas.width  = window.innerWidth;
  H = canvas.height = window.innerHeight;
}
resize();
window.addEventListener('resize', () => { resize(); });

// ── Map projection ───────────────────────────────────────────────────────
function lonToX(lon) { return ((lon + 180) / 360) * W; }
function latToY(lat) { return ((90 - lat) / 180) * H; }
function xToLon(x)   { return (x / W) * 360 - 180; }
function yToLat(y)   { return 90 - (y / H) * 180; }

// ── Shipping lane corridors ──────────────────────────────────────────────
const LANES = [
  { name: 'Trans-Pacific',   color: '#00d4ff', type: 'container',
    waypoints: [[121,31],[140,35],[170,40],[200,45],[220,40],[235,34],[242,34]] },
  { name: 'Trans-Atlantic',  color: '#00d4ff', type: 'container',
    waypoints: [[-8,51],[-20,47],[-40,42],[-55,38],[-65,35],[-72,36],[-74,40]] },
  { name: 'Suez–Europe',     color: '#ffd700', type: 'general',
    waypoints: [[103,1],[80,10],[60,12],[43,13],[32,30],[30,32],[20,36],[10,38],[-5,36],[0,51]] },
  { name: 'Cape Route',      color: '#ff6b35', type: 'tanker',
    waypoints: [[103,1],[90,-5],[60,-20],[20,-35],[0,-20],[-5,10],[-8,25],[0,51]] },
  { name: 'Arabian–Asia',    color: '#ff6b35', type: 'tanker',
    waypoints: [[56,24],[65,20],[72,18],[80,10],[90,5],[103,1],[120,20],[121,31]] },
  { name: 'Gulf–Europe',     color: '#ff6b35', type: 'tanker',
    waypoints: [[-95,29],[-85,27],[-75,25],[-65,30],[-40,38],[-20,42],[-5,44],[0,51]] },
  { name: 'SE Asia Loop',    color: '#7fff00', type: 'bulk',
    waypoints: [[103,1],[110,5],[115,10],[119,18],[121,25],[121,31]] },
  { name: 'Australia–Asia',  color: '#7fff00', type: 'bulk',
    waypoints: [[150,-33],[140,-20],[130,-10],[120,0],[110,5],[103,1],[121,31]] },
  { name: 'LNG Qatar–Asia',  color: '#ff00ff', type: 'lng',
    waypoints: [[51,25],[65,20],[75,15],[85,8],[95,3],[103,1],[110,5],[121,31]] },
  { name: 'LNG US–Europe',   color: '#ff00ff', type: 'lng',
    waypoints: [[-93,30],[-80,28],[-65,32],[-40,38],[-10,44],[0,51],[5,54]] },
  { name: 'North Sea',       color: '#ffd700', type: 'general',
    waypoints: [[0,51],[5,55],[8,57],[10,58],[12,58],[18,59],[24,60]] },
  { name: 'Mediterranean',   color: '#ffd700', type: 'general',
    waypoints: [[-5,36],[5,38],[14,38],[20,38],[28,38],[32,35],[36,33]] },
  { name: 'Malacca–Japan',   color: '#00d4ff', type: 'container',
    waypoints: [[103,1],[108,3],[112,5],[118,10],[121,20],[125,25],[130,30],[135,33],[139,35]] },
  { name: 'Pacific–SAm',     color: '#7fff00', type: 'bulk',
    waypoints: [[-118,34],[-105,20],[-85,10],[-80,0],[-78,-10],[-75,-20],[-72,-33]] },
  { name: 'Brazil–Europe',   color: '#ff6b35', type: 'tanker',
    waypoints: [[-48,-23],[-40,-20],[-35,-10],[-30,0],[-20,15],[-10,30],[0,40],[5,48]] },
];

// Each lane gets runtime state for surges and phase
LANES.forEach((l, i) => {
  l.phase      = (i / LANES.length) * Math.PI * 2;  // staggered pulse phase
  l.surgeLevel = 0;   // 0–1 surge intensity
  l.nextSurge  = 4000 + Math.random() * 12000;       // ms until next surge
  l.surgeTimer = 0;
  l.activity   = 0.5 + Math.random() * 0.5;          // baseline busyness
});

// ── Noise ────────────────────────────────────────────────────────────────
function makeNoise() {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(Math.random() * (i+1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  const fade = t => t*t*t*(t*(t*6-15)+10);
  const lerp = (a,b,t) => a + t*(b-a);
  const grad = (h, x, y) => {
    const u = (h&2) ? x : y, v = (h&2) ? y : x;
    return ((h&1)?-u:u) + ((h&4)?-v:v);
  };
  return (x, y) => {
    const X = Math.floor(x)&255, Y = Math.floor(y)&255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a=perm[X]+Y, b=perm[X+1]+Y;
    return lerp(
      lerp(grad(perm[a],x,y),     grad(perm[b],x-1,y),   u),
      lerp(grad(perm[a+1],x,y-1), grad(perm[b+1],x-1,y-1), u), v
    );
  };
}
const noise = makeNoise();
const noise2 = makeNoise(); // second independent noise for field drift

// ── Flow field ────────────────────────────────────────────────────────────
const FIELD_W = 100, FIELD_H = 50;

function laneInfluence(lon, lat, lane) {
  let minDist = Infinity;
  for (let i = 0; i < lane.waypoints.length - 1; i++) {
    const [x1,y1] = lane.waypoints[i], [x2,y2] = lane.waypoints[i+1];
    const dx=x2-x1, dy=y2-y1;
    const t = Math.max(0, Math.min(1, ((lon-x1)*dx+(lat-y1)*dy)/(dx*dx+dy*dy)));
    const d = Math.hypot(lon-x1-t*dx, lat-y1-t*dy);
    if (d < minDist) minDist = d;
  }
  return Math.exp(-minDist*minDist/9);
}

// Cached base field (lane skeleton, doesn't change)
let baseField = [];
function buildBaseField() {
  baseField = [];
  for (let fy = 0; fy < FIELD_H; fy++) {
    for (let fx = 0; fx < FIELD_W; fx++) {
      const lon = (fx/FIELD_W)*360-180, lat = 90-(fy/FIELD_H)*180;
      let vx=0, vy=0, totalW=0;
      LANES.forEach(lane => {
        const w = laneInfluence(lon, lat, lane);
        if (w < 0.001) return;
        for (let i=0; i<lane.waypoints.length-1; i++) {
          const [x1,y1]=lane.waypoints[i], [x2,y2]=lane.waypoints[i+1];
          const tang = Math.hypot(x2-x1,y2-y1);
          vx += w*(x2-x1)/tang;
          vy += w*(y2-y1)/tang;
        }
        totalW += w;
      });
      const mag = Math.hypot(vx,vy)||1;
      baseField.push({ vx:vx/mag, vy:-vy/mag, density:totalW/LANES.length });
    }
  }
}
buildBaseField();

// Sample field with time-based drift layered on top
function sampleField(lon, lat, t) {
  const fx = ((lon+180)/360)*(FIELD_W-1);
  const fy = ((90-lat)/180)*(FIELD_H-1);
  const xi=Math.floor(fx), yi=Math.floor(fy);
  const tx=fx-xi, ty=fy-yi;
  const idx=(y,x)=>Math.min(FIELD_H-1,y)*FIELD_W+Math.min(FIELD_W-1,x);
  const a=baseField[idx(yi,xi)], b=baseField[idx(yi,xi+1)];
  const c=baseField[idx(yi+1,xi)], d=baseField[idx(yi+1,xi+1)];
  const li=(a,b,t)=>a*(1-t)+b*t;
  let vx = li(li(a.vx,b.vx,tx),li(c.vx,d.vx,tx),ty);
  let vy = li(li(a.vy,b.vy,tx),li(c.vy,d.vy,tx),ty);
  const density = li(li(a.density,b.density,tx),li(c.density,d.density,tx),ty);

  // Animate: slow temporal drift via noise2
  const driftScale = 0.0015, timeScale = 0.00008;
  const dn = noise2(lon*driftScale + t*timeScale, lat*driftScale)*0.35;
  const dn2= noise2(lon*driftScale, lat*driftScale + t*timeScale + 99)*0.35;
  vx += dn; vy += dn2;
  const mag = Math.hypot(vx,vy)||1;
  return { vx:vx/mag, vy:vy/mag, density };
}

// ── Global rhythm state ──────────────────────────────────────────────────
const state = {
  time: 0,          // ms elapsed
  globalSpeed: 1,   // tide multiplier (0.4–1.8)
  hue: 0,           // slow global hue rotation (degrees)
  intensity: 1,     // overall glow pulse (0.7–1.3)
};

// ── Colour helpers ────────────────────────────────────────────────────────
const TYPE_BASE = {
  container: [0,   212, 255],
  tanker:    [255, 107,  53],
  bulk:      [127, 255,   0],
  lng:       [255,   0, 255],
  general:   [255, 215,   0],
};

function shiftedColor(type, alpha, timeShift) {
  const [r,g,b] = TYPE_BASE[type] || [255,255,255];
  // Rotate hue slowly over time
  const angle = (state.hue + timeShift) * Math.PI / 180;
  const cos = Math.cos(angle)*0.18, sin = Math.sin(angle)*0.18;
  const nr = Math.min(255, Math.max(0, r + r*cos - g*sin));
  const ng = Math.min(255, Math.max(0, g + r*sin + g*cos));
  const nb = Math.min(255, Math.max(0, b));
  const a  = Math.round(alpha*255).toString(16).padStart(2,'0');
  return `rgba(${Math.round(nr)},${Math.round(ng)},${Math.round(nb)},${alpha})`;
}

function hexColor(type, alpha) {
  const [r,g,b] = TYPE_BASE[type] || [255,255,255];
  const a = Math.round(alpha*255).toString(16).padStart(2,'0');
  return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}${a}`;
}

// ── Surge system ──────────────────────────────────────────────────────────
function updateSurges(dt) {
  LANES.forEach(lane => {
    lane.surgeTimer += dt * 16.67;
    if (lane.surgeTimer >= lane.nextSurge) {
      lane.surgeLevel = 1;
      lane.surgeTimer = 0;
      lane.nextSurge  = 6000 + Math.random() * 18000;
    }
    // Decay surge
    if (lane.surgeLevel > 0) {
      lane.surgeLevel = Math.max(0, lane.surgeLevel - 0.008 * dt);
    }
  });
}

// ── Particle ──────────────────────────────────────────────────────────────
class Particle {
  constructor(laneIdx, ship) {
    this.laneIdx = laneIdx != null ? laneIdx : Math.floor(Math.random()*LANES.length);
    this.reset(ship);
  }

  reset(ship) {
    const lane = LANES[this.laneIdx];
    if (ship) {
      this.lon = ship.lon; this.lat = ship.lat;
      this.speed = ship.speed;
      this.type  = ship.type;
    } else {
      const i = Math.floor(Math.random()*(lane.waypoints.length-1));
      const t = Math.random();
      const [x1,y1]=lane.waypoints[i], [x2,y2]=lane.waypoints[i+1];
      this.lon = x1+t*(x2-x1); this.lat = y1+t*(y2-y1);
      this.speed = 7 + Math.random()*16;
      this.type  = lane.type;
    }
    this.x        = lonToX(this.lon);
    this.y        = latToY(this.lat);
    this.life     = 0;
    this.maxLife  = 350 + Math.random()*900;
    this.baseSize = 1.1 + Math.random()*2.2;
    this.trail    = [];
    this.trailLen = Math.floor(6 + Math.random()*28);
    this.noiseOff = Math.random()*2000;
    this.mutateAt = 200 + Math.random()*400;  // life tick to maybe mutate type
    this.mutated  = false;
    this.birthHue = state.hue;
  }

  update(dt) {
    this.trail.push({ x:this.x, y:this.y });
    if (this.trail.length > this.trailLen) this.trail.shift();

    const f   = sampleField(xToLon(this.x), yToLat(this.y), state.time);
    const spd = (this.speed/20) * 0.55 * state.globalSpeed;
    const nx  = noise(this.x*0.0025 + this.noiseOff, this.y*0.0025 + state.time*0.00004)*0.4;
    const ny  = noise(this.x*0.0025, this.y*0.0025 + this.noiseOff + 700 + state.time*0.00004)*0.4;

    // Surge pushes particles faster
    const surge = LANES[this.laneIdx].surgeLevel;
    const spdMul = 1 + surge * 1.8;

    this.x += (f.vx + nx) * spd * spdMul * W/360 * dt;
    this.y += (f.vy + ny) * spd * spdMul * H/180 * dt;
    this.life++;

    // Occasional type mutation (colour shift mid-journey)
    if (!this.mutated && this.life > this.mutateAt && Math.random() < 0.002) {
      const types = Object.keys(TYPE_BASE);
      this.type   = types[Math.floor(Math.random()*types.length)];
      this.mutated = true;
    }

    if (this.x < -10) this.x = W+10;
    if (this.x > W+10) this.x = -10;
    if (this.y < -10 || this.y > H+10) this.life = this.maxLife+1;
  }

  draw() {
    const progress = this.life / this.maxLife;
    const alpha = Math.min(1, this.life/50) * Math.max(0, 1-(progress-0.85)/0.15);
    if (alpha <= 0) return;

    const surge    = LANES[this.laneIdx].surgeLevel;
    const sizeMul  = (1 + surge*0.8) * state.intensity;
    const sz       = this.baseSize * sizeMul;
    const glowRad  = sz * (3 + surge*3);
    const hueShift = (state.hue - this.birthHue) * 0.4;

    // Trail
    if (this.trail.length > 1) {
      ctx.beginPath();
      ctx.moveTo(this.trail[0].x, this.trail[0].y);
      for (let i=1; i<this.trail.length; i++) ctx.lineTo(this.trail[i].x, this.trail[i].y);
      ctx.strokeStyle = shiftedColor(this.type, alpha*(0.25+surge*0.35), hueShift);
      ctx.lineWidth   = sz*0.45;
      ctx.stroke();
    }

    // Glow
    const grd = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, glowRad);
    grd.addColorStop(0, shiftedColor(this.type, alpha*(0.9+surge*0.3), hueShift));
    grd.addColorStop(1, shiftedColor(this.type, 0, hueShift));
    ctx.beginPath();
    ctx.arc(this.x, this.y, glowRad, 0, Math.PI*2);
    ctx.fillStyle = grd;
    ctx.fill();

    // Core
    ctx.beginPath();
    ctx.arc(this.x, this.y, sz*0.65, 0, Math.PI*2);
    ctx.fillStyle = `rgba(255,255,255,${alpha*(0.7+surge*0.3)})`;
    ctx.fill();
  }

  isDead() { return this.life > this.maxLife; }
}

// ── AIS live feed ─────────────────────────────────────────────────────────
let liveShips = [], lastFetch = 0;
const FETCH_INTERVAL = 30000;

async function fetchAIS() {
  try {
    const url = 'https://www.vesselfinder.com/api/pub/vesselsonmap?bbox=-180,-85,180,85&zoom=2&mmsi=&show_names=0';
    const res  = await fetch(url, { cache:'no-store' });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    liveShips = data.slice(0,600).map(v=>({
      lon:   parseFloat(v[1]),
      lat:   parseFloat(v[2]),
      speed: parseFloat(v[4])||12,
      type:  aisType(parseInt(v[5])||70),
    })).filter(s=>isFinite(s.lon)&&isFinite(s.lat));
    document.getElementById('hud-count').textContent = liveShips.length.toLocaleString();
    const avg = (liveShips.reduce((a,s)=>a+s.speed,0)/liveShips.length).toFixed(1);
    document.getElementById('hud-speed').textContent = avg;
    document.getElementById('hud-time').textContent  = new Date().toLocaleTimeString()+' ✓';
  } catch {
    document.getElementById('hud-time').textContent = 'Simulated · '+new Date().toLocaleTimeString();
  }
}
function aisType(c) {
  if (c>=70&&c<=79) return 'container';
  if (c>=80&&c<=89) return 'tanker';
  if (c>=72&&c<=75) return 'bulk';
  if (c===84||c===85) return 'lng';
  return 'general';
}

// ── Particle pool ─────────────────────────────────────────────────────────
const MAX_PARTICLES = 1400;
let particles = [];

function fillParticles() {
  while (particles.length < MAX_PARTICLES) {
    const laneIdx = Math.floor(Math.random()*LANES.length);
    const ship = liveShips.length && Math.random()<0.5
      ? liveShips[Math.floor(Math.random()*liveShips.length)]
      : null;
    particles.push(new Particle(laneIdx, ship));
  }
}
fillParticles();

// ── Lane glow ─────────────────────────────────────────────────────────────
function drawLaneGlow() {
  LANES.forEach(lane => {
    const pulse = 0.015 + 0.008*Math.sin(state.time*0.0004 + lane.phase);
    const surgeBright = pulse + lane.surgeLevel * 0.12;
    const pts = lane.waypoints.map(([lon,lat])=>[lonToX(lon),latToY(lat)]);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i=1; i<pts.length; i++) ctx.lineTo(pts[i][0],pts[i][1]);
    ctx.strokeStyle = lane.color + Math.round(surgeBright*255).toString(16).padStart(2,'0');
    ctx.lineWidth   = 1 + lane.surgeLevel*3;
    ctx.shadowColor = lane.color;
    ctx.shadowBlur  = 4 + lane.surgeLevel*16;
    ctx.stroke();
    ctx.shadowBlur  = 0;
  });
}

// ── HUD ───────────────────────────────────────────────────────────────────
let activeSurgeName = '';
function updateHUD() {
  const surging = LANES.filter(l=>l.surgeLevel>0.1).map(l=>l.name);
  if (surging.length) activeSurgeName = surging[Math.floor(Math.random()*surging.length)];
  document.getElementById('hud-lanes').textContent =
    surging.length ? `${LANES.length} · surge: ${activeSurgeName}` : `${LANES.length} corridors`;
  document.getElementById('hud-speed').textContent =
    liveShips.length
      ? (liveShips.reduce((a,s)=>a+s.speed,0)/liveShips.length * state.globalSpeed).toFixed(1)
      : (12*state.globalSpeed).toFixed(1);
}
setInterval(updateHUD, 1500);

// ── Surge burst: spawn extra particles on active lanes ───────────────────
function spawnSurgeBurst() {
  LANES.forEach((lane, li) => {
    if (lane.surgeLevel > 0.5) {
      const n = Math.floor(lane.surgeLevel * 8);
      for (let i=0; i<n && particles.length < MAX_PARTICLES+200; i++) {
        particles.push(new Particle(li, null));
      }
    }
  });
}

// ── Main loop ─────────────────────────────────────────────────────────────
let last  = performance.now();
let frame = 0;

function loop(now) {
  const dt = Math.min((now - last)/16.67, 3);
  last = now;
  frame++;
  state.time = now;

  // Evolving globals
  state.globalSpeed = 0.55 + 0.45*Math.sin(now*0.00007) + 0.25*Math.sin(now*0.000031);
  state.hue         = (now * 0.0025) % 360;
  state.intensity   = 0.85 + 0.15*Math.sin(now*0.00015);

  updateSurges(dt);

  // Fade
  ctx.globalAlpha = 0.15;
  ctx.fillStyle   = '#000810';
  ctx.fillRect(0,0,W,H);
  ctx.globalAlpha = 1;

  drawLaneGlow();

  // Update & draw particles
  particles = particles.filter(p => {
    p.update(dt);
    if (p.isDead()) return false;
    p.draw();
    return true;
  });

  // Maintain pool
  if (frame % 3 === 0) {
    spawnSurgeBurst();
    fillParticles();
  }

  // Trim overshoot from surge bursts
  if (particles.length > MAX_PARTICLES + 300) {
    particles.splice(0, particles.length - MAX_PARTICLES);
  }

  // AIS refresh
  if (now - lastFetch > FETCH_INTERVAL) {
    lastFetch = now;
    fetchAIS();
  }

  requestAnimationFrame(loop);
}

// ── Mouse attraction ──────────────────────────────────────────────────────
let mouse = null;
canvas.addEventListener('mousemove', e => { mouse={x:e.clientX, y:e.clientY}; });
canvas.addEventListener('mouseleave', () => { mouse=null; });

const _origUpdate = Particle.prototype.update;
Particle.prototype.update = function(dt) {
  _origUpdate.call(this, dt);
  if (mouse) {
    const dx=mouse.x-this.x, dy=mouse.y-this.y, d=Math.hypot(dx,dy);
    if (d<200&&d>0) { const f=(1-d/200)*0.5; this.x+=dx/d*f; this.y+=dy/d*f; }
  }
};

// ── Click: trigger surge on nearest lane ─────────────────────────────────
canvas.addEventListener('click', e => {
  const lon = xToLon(e.clientX), lat = yToLat(e.clientY);
  let best = Infinity, bestLane = 0;
  LANES.forEach((lane, i) => {
    const inf = laneInfluence(lon, lat, lane);
    if (inf > best || best===Infinity) { best=inf; bestLane=i; }
  });
  LANES[bestLane].surgeLevel = 1;
  LANES[bestLane].surgeTimer = 0;
});

// Boot
ctx.fillStyle = '#000810';
ctx.fillRect(0,0,W,H);
fetchAIS();
requestAnimationFrame(loop);
