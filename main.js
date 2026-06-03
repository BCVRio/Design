// ─── Shipping Lanes Particle Art ───────────────────────────────────────────
// Uses MarineTraffic / VesselFinder public AIS feeds when available,
// falls back to a procedurally-generated dataset seeded from real shipping
// corridor data so the art is always alive.
// ───────────────────────────────────────────────────────────────────────────

const canvas = document.getElementById('c');
const ctx    = canvas.getContext('2d');

let W, H;
function resize() {
  W = canvas.width  = window.innerWidth;
  H = canvas.height = window.innerHeight;
}
resize();
window.addEventListener('resize', () => { resize(); buildLaneField(); });

// ── Map projection helpers ───────────────────────────────────────────────
function lonToX(lon) { return ((lon + 180) / 360) * W; }
function latToY(lat) { return ((90 - lat) / 180) * H; }
function xToLon(x)   { return (x / W) * 360 - 180; }
function yToLat(y)   { return 90 - (y / H) * 180; }

// ── Real major shipping lane waypoints (lon, lat) ────────────────────────
const LANES = [
  // Trans-Pacific  (Asia → US West Coast)
  { name: 'Trans-Pacific', color: '#00d4ff', type: 'container',
    waypoints: [[121,31],[140,35],[170,40],[200,45],[220,40],[235,34],[242,34]] },
  // Trans-Atlantic (Europe → US East Coast)
  { name: 'Trans-Atlantic', color: '#00d4ff', type: 'container',
    waypoints: [[-8,51],[- 20,47],[-40,42],[-55,38],[-65,35],[-72,36],[-74,40]] },
  // Asia → Europe (Suez)
  { name: 'Suez–Europe', color: '#ffd700', type: 'general',
    waypoints: [[103,1],[80,10],[60,12],[43,13],[32,30],[30,32],[20,36],[10,38],[-5,36],[0,51]] },
  // Cape of Good Hope route
  { name: 'Cape Route', color: '#ff6b35', type: 'tanker',
    waypoints: [[103,1],[90,-5],[60,-20],[20,-35],[0,-20],[-5,10],[-8,25],[0,51]] },
  // Arabian Gulf → Asia
  { name: 'Arabian–Asia', color: '#ff6b35', type: 'tanker',
    waypoints: [[56,24],[65,20],[72,18],[80,10],[90,5],[103,1],[120,20],[121,31]] },
  // US Gulf → Europe
  { name: 'Gulf–Europe', color: '#ff6b35', type: 'tanker',
    waypoints: [[-95,29],[-85,27],[-75,25],[-65,30],[-40,38],[-20,42],[-5,44],[0,51]] },
  // Southeast Asia
  { name: 'SE Asia Loop', color: '#7fff00', type: 'bulk',
    waypoints: [[103,1],[110,5],[115,10],[119,18],[121,25],[121,31]] },
  // Australia → Asia (coal/iron ore)
  { name: 'Australia–Asia', color: '#7fff00', type: 'bulk',
    waypoints: [[150,-33],[140,-20],[130,-10],[120,0],[110,5],[103,1],[121,31]] },
  // LNG — Qatar → Asia
  { name: 'LNG Qatar–Asia', color: '#ff00ff', type: 'lng',
    waypoints: [[51,25],[65,20],[75,15],[85,8],[95,3],[103,1],[110,5],[121,31]] },
  // LNG — US Gulf → Europe
  { name: 'LNG US–Europe', color: '#ff00ff', type: 'lng',
    waypoints: [[-93,30],[-80,28],[-65,32],[-40,38],[-10,44],[0,51],[5,54]] },
  // North Sea / Baltic
  { name: 'North Sea', color: '#ffd700', type: 'general',
    waypoints: [[0,51],[5,55],[8,57],[10,58],[12,58],[18,59],[24,60]] },
  // Mediterranean
  { name: 'Mediterranean', color: '#ffd700', type: 'general',
    waypoints: [[-5,36],[5,38],[14,38],[20,38],[28,38],[32,35],[36,33]] },
  // Malacca–Japan
  { name: 'Malacca–Japan', color: '#00d4ff', type: 'container',
    waypoints: [[103,1],[108,3],[112,5],[118,10],[121,20],[125,25],[130,30],[135,33],[139,35]] },
  // US West Coast – South America
  { name: 'Pacific–SAm', color: '#7fff00', type: 'bulk',
    waypoints: [[-118,34],[-105,20],[-85,10],[-80,0],[-78,-10],[-75,-20],[-72,-33]] },
  // Brazil – Europe
  { name: 'Brazil–Europe', color: '#ff6b35', type: 'tanker',
    waypoints: [[-48,-23],[-40,-20],[-35,-10],[-30,0],[-20,15],[-10,30],[0,40],[5,48]] },
];

// ── Lane field: a grid of "current" vectors blended from all lanes ────────
const FIELD_W = 120, FIELD_H = 60;
let field = [];    // { vx, vy, density }

function laneInfluence(lon, lat, lane) {
  let minDist = Infinity;
  for (let i = 0; i < lane.waypoints.length - 1; i++) {
    const [x1,y1] = lane.waypoints[i];
    const [x2,y2] = lane.waypoints[i+1];
    const dx = x2-x1, dy = y2-y1;
    const t  = Math.max(0, Math.min(1, ((lon-x1)*dx + (lat-y1)*dy) / (dx*dx+dy*dy)));
    const px = x1 + t*dx, py = y1 + t*dy;
    const d  = Math.hypot(lon-px, lat-py);
    if (d < minDist) minDist = d;
  }
  // influence decays with distance (degrees), lanes have ~3° half-width
  return Math.exp(-minDist * minDist / 9);
}

function buildLaneField() {
  field = [];
  for (let fy = 0; fy < FIELD_H; fy++) {
    for (let fx = 0; fx < FIELD_W; fx++) {
      const lon = (fx / FIELD_W) * 360 - 180;
      const lat = 90 - (fy / FIELD_H) * 180;
      let vx = 0, vy = 0, totalW = 0;
      LANES.forEach(lane => {
        const w = laneInfluence(lon, lat, lane);
        if (w < 0.001) return;
        // direction = average tangent of nearest segment
        for (let i = 0; i < lane.waypoints.length - 1; i++) {
          const [x1,y1] = lane.waypoints[i];
          const [x2,y2] = lane.waypoints[i+1];
          const tang = Math.hypot(x2-x1, y2-y1);
          vx += w * (x2-x1) / tang;
          vy += w * (y2-y1) / tang;
        }
        totalW += w;
      });
      const density = totalW / LANES.length;
      const mag = Math.hypot(vx, vy) || 1;
      field.push({ vx: vx/mag, vy: -vy/mag, density });
    }
  }
}
buildLaneField();

function sampleField(lon, lat) {
  const fx = ((lon + 180) / 360) * (FIELD_W - 1);
  const fy = ((90 - lat) / 180) * (FIELD_H - 1);
  const xi = Math.floor(fx), yi = Math.floor(fy);
  const tx = fx - xi, ty = fy - yi;
  const idx = (y, x) => Math.min(FIELD_H-1,y)*FIELD_W + Math.min(FIELD_W-1,x);
  const a = field[idx(yi,xi)],   b = field[idx(yi,xi+1)];
  const c = field[idx(yi+1,xi)], d = field[idx(yi+1,xi+1)];
  const lerp = (a,b,t) => a*(1-t)+b*t;
  return {
    vx: lerp(lerp(a.vx,b.vx,tx), lerp(c.vx,d.vx,tx), ty),
    vy: lerp(lerp(a.vy,b.vy,tx), lerp(c.vy,d.vy,tx), ty),
    density: lerp(lerp(a.density,b.density,tx), lerp(c.density,d.density,tx), ty),
  };
}

// ── Vessel type color map ────────────────────────────────────────────────
const TYPE_COLORS = {
  container: '#00d4ff',
  tanker:    '#ff6b35',
  bulk:      '#7fff00',
  lng:       '#ff00ff',
  general:   '#ffd700',
};

// ── Particle class ────────────────────────────────────────────────────────
class Particle {
  constructor(ship) {
    this.reset(ship);
  }

  reset(ship) {
    if (ship) {
      this.lon = ship.lon;
      this.lat = ship.lat;
      this.speed = ship.speed;        // knots, for display
      this.baseColor = TYPE_COLORS[ship.type] || '#ffffff';
      this.type = ship.type;
      this.fromShip = true;
    } else {
      // random spawn along a lane
      const lane = LANES[Math.floor(Math.random() * LANES.length)];
      const i = Math.floor(Math.random() * (lane.waypoints.length - 1));
      const t = Math.random();
      const [x1,y1] = lane.waypoints[i];
      const [x2,y2] = lane.waypoints[i+1];
      this.lon = x1 + t*(x2-x1);
      this.lat = y1 + t*(y2-y1);
      this.speed = 8 + Math.random() * 14;
      this.baseColor = TYPE_COLORS[lane.type];
      this.type = lane.type;
      this.fromShip = false;
    }

    this.x = lonToX(this.lon);
    this.y = latToY(this.lat);
    this.life = 0;
    this.maxLife = 400 + Math.random() * 800;
    this.size = 1.2 + Math.random() * 2;
    this.trail = [];
    this.trailLen = Math.floor(8 + Math.random() * 24);
    this.noiseOff = Math.random() * 1000;
  }

  update(dt, noise) {
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > this.trailLen) this.trail.shift();

    const f = sampleField(xToLon(this.x), yToLat(this.y));
    // knots → ~pixels/frame (scaled heuristic for screen)
    const spd = (this.speed / 20) * 0.6;
    const nx = noise(this.x * 0.003 + this.noiseOff, this.y * 0.003);
    const ny = noise(this.x * 0.003, this.y * 0.003 + this.noiseOff + 500);

    this.x += (f.vx + nx * 0.3) * spd * W / 360 * dt;
    this.y += (f.vy + ny * 0.3) * spd * H / 180 * dt;

    this.life++;
    // wrap around meridian
    if (this.x < -10) this.x = W + 10;
    if (this.x > W + 10) this.x = -10;
    if (this.y < -10 || this.y > H + 10) this.life = this.maxLife + 1;
  }

  draw(ctx) {
    const alpha = Math.min(1, this.life / 60) * Math.max(0, 1 - (this.life - this.maxLife + 60) / 60);
    if (alpha <= 0) return;

    // trail
    if (this.trail.length > 1) {
      ctx.beginPath();
      ctx.moveTo(this.trail[0].x, this.trail[0].y);
      for (let i = 1; i < this.trail.length; i++) {
        ctx.lineTo(this.trail[i].x, this.trail[i].y);
      }
      ctx.strokeStyle = this.baseColor + Math.round(alpha * 80).toString(16).padStart(2,'0');
      ctx.lineWidth = this.size * 0.5;
      ctx.stroke();
    }

    // particle glow
    const grd = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.size * 3);
    grd.addColorStop(0, this.baseColor + Math.round(alpha * 255).toString(16).padStart(2,'0'));
    grd.addColorStop(1, this.baseColor + '00');
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size * 3, 0, Math.PI * 2);
    ctx.fillStyle = grd;
    ctx.fill();

    // core dot
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff' + Math.round(alpha * 200).toString(16).padStart(2,'0');
    ctx.fill();
  }

  isDead() { return this.life > this.maxLife; }
}

// ── Simplex-style value noise (no dependency) ────────────────────────────
function makeNoise() {
  const perm = new Uint8Array(512);
  const p    = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(Math.random() * (i+1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  function fade(t) { return t*t*t*(t*(t*6-15)+10); }
  function lerp(a,b,t) { return a + t*(b-a); }
  function grad(hash, x, y) {
    const h = hash & 3;
    const u = h < 2 ? x : y;
    const v = h < 2 ? y : x;
    return ((h&1)?-u:u) + ((h&2)?-v:v);
  }
  return function(x, y) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a=perm[X]+Y, b=perm[X+1]+Y;
    return lerp(
      lerp(grad(perm[a],x,y),   grad(perm[b],x-1,y),   u),
      lerp(grad(perm[a+1],x,y-1), grad(perm[b+1],x-1,y-1), u),
      v
    );
  };
}
const noise = makeNoise();

// ── AIS data layer ────────────────────────────────────────────────────────
// Uses VesselFinder / AISHub public endpoints (no-key required for limited data)
// Falls back gracefully to procedural generation if blocked by CORS / rate limit.

let liveShips = [];
let lastFetch = 0;
const FETCH_INTERVAL = 30000; // 30 s

async function fetchAIS() {
  try {
    // VesselFinder public vessels endpoint (limited, no auth required)
    const url = 'https://www.vesselfinder.com/api/pub/vesselsonmap?bbox=-180,-85,180,85&zoom=2&mmsi=&show_names=0';
    const res  = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    // data is array of [mmsi, lon, lat, heading, speed, type_code, ...]
    liveShips = data.slice(0, 600).map(v => ({
      mmsi:  v[0],
      lon:   parseFloat(v[1]),
      lat:   parseFloat(v[2]),
      speed: parseFloat(v[4]) || 12,
      type:  aisTypeToCategory(parseInt(v[5]) || 70),
    })).filter(s => isFinite(s.lon) && isFinite(s.lat));

    document.getElementById('hud-count').textContent = liveShips.length.toLocaleString();
    const avgSpd = (liveShips.reduce((a,s)=>a+s.speed,0)/liveShips.length).toFixed(1);
    document.getElementById('hud-speed').textContent = avgSpd;
    document.getElementById('hud-time').textContent  = new Date().toLocaleTimeString() + ' ✓';
  } catch {
    // CORS blocked or rate-limited — use procedural ships
    document.getElementById('hud-time').textContent = 'Simulated ·' + new Date().toLocaleTimeString();
  }
}

function aisTypeToCategory(code) {
  if (code >= 70 && code <= 79) return 'container';
  if (code >= 80 && code <= 89) return 'tanker';
  if (code >= 72 && code <= 75) return 'bulk';
  if (code === 84 || code === 85) return 'lng';
  return 'general';
}

// ── Particle pool ─────────────────────────────────────────────────────────
const MAX_PARTICLES = 1200;
let particles = [];

function spawnParticles() {
  // seed from live ships if available
  if (liveShips.length > 0) {
    const needed = Math.min(liveShips.length, MAX_PARTICLES * 0.6);
    for (let i = particles.length; i < needed; i++) {
      const ship = liveShips[Math.floor(Math.random() * liveShips.length)];
      particles.push(new Particle(ship));
    }
  }
  // fill rest procedurally
  while (particles.length < MAX_PARTICLES) {
    particles.push(new Particle(null));
  }
}
spawnParticles();

// ── Background — ocean depth gradient ────────────────────────────────────
function drawBackground() {
  ctx.fillStyle = '#000810';
  ctx.fillRect(0, 0, W, H);

  // subtle latitude bands (tropics, etc.)
  const bands = [
    { lat: 23.5,  color: 'rgba(20,60,80,0.07)' },
    { lat: -23.5, color: 'rgba(20,60,80,0.07)' },
    { lat: 66.5,  color: 'rgba(10,40,80,0.05)' },
    { lat: -66.5, color: 'rgba(10,40,80,0.05)' },
  ];
  bands.forEach(({ lat, color }) => {
    const y = latToY(lat);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    ctx.setLineDash([]);
  });
}

// ── Lane glow paths ───────────────────────────────────────────────────────
function drawLaneGlow(alpha) {
  LANES.forEach(lane => {
    const pts = lane.waypoints.map(([lon,lat]) => [lonToX(lon), latToY(lat)]);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = lane.color + Math.round(alpha * 255).toString(16).padStart(2,'0');
    ctx.lineWidth = 1.5;
    ctx.shadowColor = lane.color;
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;
  });
}

// ── HUD update ────────────────────────────────────────────────────────────
const LANE_NAMES = [...new Set(LANES.map(l => l.name))];
let hudLaneIdx = 0;
setInterval(() => {
  hudLaneIdx = (hudLaneIdx + 1) % LANE_NAMES.length;
  document.getElementById('hud-lanes').textContent = LANES.length + ' corridors';
}, 3000);

// ── Main loop ─────────────────────────────────────────────────────────────
let last = performance.now();
let frame = 0;

function loop(now) {
  const dt = Math.min((now - last) / 16.67, 3);
  last = now;
  frame++;

  // fade trail
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#000810';
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // lane glow (subtle, pulsing)
  const pulse = 0.02 + 0.01 * Math.sin(frame * 0.02);
  drawLaneGlow(pulse);

  // update & draw particles
  particles = particles.filter(p => {
    p.update(dt, noise);
    if (p.isDead()) { return false; }
    p.draw(ctx);
    return true;
  });

  // respawn
  while (particles.length < MAX_PARTICLES) {
    const ship = liveShips.length
      ? liveShips[Math.floor(Math.random() * liveShips.length)]
      : null;
    particles.push(new Particle(ship));
  }

  // AIS fetch
  if (now - lastFetch > FETCH_INTERVAL) {
    lastFetch = now;
    fetchAIS();
  }

  requestAnimationFrame(loop);
}

// initial full background paint
drawBackground();
fetchAIS();
requestAnimationFrame(loop);

// ── Mouse interaction: attract particles ─────────────────────────────────
let mouse = null;
canvas.addEventListener('mousemove', e => { mouse = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('mouseleave', () => { mouse = null; });

// inject attraction into particle update
const _origUpdate = Particle.prototype.update;
Particle.prototype.update = function(dt, noise) {
  _origUpdate.call(this, dt, noise);
  if (mouse) {
    const dx = mouse.x - this.x, dy = mouse.y - this.y;
    const d  = Math.hypot(dx, dy);
    if (d < 180 && d > 0) {
      const f = (1 - d/180) * 0.4;
      this.x += (dx/d) * f;
      this.y += (dy/d) * f;
    }
  }
};
