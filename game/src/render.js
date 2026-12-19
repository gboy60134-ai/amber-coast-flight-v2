// Rendering: a hand-rolled 3D projector paints sky, terrain mesh, props,
// rings, runway and the Kestrel, then the lit instrument HUD on top.

import { terrainHeight, clamp, lerp } from './world.js';
import { formatTime, STALL_KT } from './config.js';

const W = 1280, H = 800, FOCAL = 760;

function basis(plane, camRoll) {
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const fwd = [sh * cp, sp, -ch * cp];
  let right = [ch, 0, sh];
  let up = cross(right, fwd);
  const cr = Math.cos(camRoll), sr = Math.sin(camRoll);
  const r2 = add(scale(right, cr), scale(up, sr));
  const u2 = add(scale(up, cr), scale(right, -sr));
  right = r2; up = u2;
  return { fwd, right, up };
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

export function makeCamera(plane, mode) {
  const dist = mode === 'cockpit' ? 4 : mode === 'far' ? 95 : 58;
  const lift = mode === 'cockpit' ? 3 : mode === 'far' ? 26 : 17;
  const b = basis(plane, plane.roll * 0.55);
  const cam = [
    plane.x - b.fwd[0] * dist + b.up[0] * lift,
    plane.y - b.fwd[1] * dist + b.up[1] * lift,
    plane.z - b.fwd[2] * dist + b.up[2] * lift,
  ];
  return { cam, ...b, mode };
}

function project(camera, x, y, z) {
  const d = [x - camera.cam[0], y - camera.cam[1], z - camera.cam[2]];
  const cz = dot(d, camera.fwd);
  if (cz < 6) return null;
  const s = FOCAL / cz;
  return { x: W / 2 + dot(d, camera.right) * s, y: H / 2 - dot(d, camera.up) * s, s, depth: cz };
}

function fogBlend(rgb, fog, t) {
  return 'rgb(' + rgb.map((c, i) => Math.round(lerp(c, fog[i], t))).join(',') + ')';
}
function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export function drawScene(ctx, view) {
  const { mission, plane } = view;
  const camera = makeCamera(plane, view.cameraMode);
  drawSky(ctx, mission, plane, view.time);
  drawTerrain(ctx, view, camera);
  drawRunway(ctx, view, camera);
  drawProps(ctx, view, camera);
  drawRings(ctx, view, camera);
  drawClouds(ctx, view, camera);
  drawParticles(ctx, view, camera);
  if (view.cameraMode !== 'cockpit') drawAircraft(ctx, view, camera);
  else drawCockpitFrame(ctx, view);
  drawHud(ctx, view, camera);
}

function drawSky(ctx, mission, plane, time) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const stops = mission.sky;
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (mission.id === 'night') {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 130; i++) {
      const sx = (i * 173.3 + Math.sin(i) * 40) % W;
      const sy = (i * 97.7) % (H * 0.55);
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(i * 3.1 + time * 0.4));
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
  // sun / moon, drifting against heading so turns feel real
  const drift = ((plane.heading * 180 / Math.PI) % 360) / 360;
  const sx = ((mission.sun.x - drift * 0.8) % 1 + 1) % 1 * W;
  const sy = mission.sun.y * H - plane.pitch * 260;
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, mission.sun.r * 5.2);
  glow.addColorStop(0, mission.sun.glow);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 300, sy - 300, 600, 600);
  ctx.beginPath();
  ctx.arc(sx, sy, mission.sun.r, 0, Math.PI * 2);
  ctx.fillStyle = mission.sun.core;
  ctx.fill();
  if (mission.id === 'night') { // crescent shadow
    ctx.beginPath();
    ctx.arc(sx + 13, sy - 7, mission.sun.r * 0.86, 0, Math.PI * 2);
    ctx.fillStyle = mission.sky[1];
    ctx.fill();
  }
}

function groundColor(mission, h, slope, x, z, time) {
  if (h < 0.5) {
    const sparkle = Math.sin(x * 0.05 + z * 0.07 + time * 1.6) > 0.86;
    return hexRgb(sparkle ? mission.waterHi : mission.water);
  }
  const ramp = mission.ground;
  const t = clamp(h / 300, 0, 0.999);
  const base = hexRgb(ramp[Math.floor(t * ramp.length)]);
  const shade = clamp(1 - slope * 0.55, 0.45, 1.12);
  return base.map((c) => clamp(c * shade, 0, 255));
}

function drawTerrain(ctx, view, camera) {
  const { mission, plane, time } = view;
  const rows = [];
  for (let i = 0; i <= 30; i++) rows.push(40 + Math.pow(i / 30, 1.65) * 2900);
  const cols = [];
  for (let j = 0; j <= 38; j++) cols.push((j / 38 - 0.5) * 3600);
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const grid = rows.map((d) => cols.map((lat) => {
    const x = plane.x + sh * d + ch * lat;
    const z = plane.z - ch * d + sh * lat;
    const y = terrainHeight(mission, x, z);
    return { x, y, z, p: project(camera, x, y, z) };
  }));
  for (let i = rows.length - 2; i >= 0; i--) {
    for (let j = 0; j < cols.length - 1; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
      if (!a.p || !b.p || !c.p || !d.p) continue;
      const h = (a.y + b.y + c.y + d.y) / 4;
      const slope = Math.abs(c.y - a.y) / Math.max(1, rows[i + 1] - rows[i]);
      const fogT = clamp((rows[i] - 500) / 2400, 0, 0.88);
      ctx.fillStyle = fogBlend(groundColor(mission, h, slope, a.x, a.z, time), mission.fog, fogT);
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(d.p.x, d.p.y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; // same-colour stroke hides mesh seams
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }
}

function drawRunway(ctx, view, camera) {
  const { mission, course, time } = view;
  const r = course.runway;
  const hw = r.width / 2, hl = r.length / 2;
  const corners = [
    [r.x - hw, r.y + 1, r.z + hl], [r.x + hw, r.y + 1, r.z + hl],
    [r.x + hw, r.y + 1, r.z - hl], [r.x - hw, r.y + 1, r.z - hl],
  ].map(([x, y, z]) => project(camera, x, y, z));
  if (corners.some((p) => !p)) return;
  ctx.beginPath();
  corners.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = mission.id === 'night' ? '#232a36' : '#333a44';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = Math.max(1, corners[0].s * 1.4);
  ctx.stroke();
  // centreline dashes + threshold bars + edge lights
  for (let i = 0; i < 12; i++) {
    const z = r.z + hl - 40 - i * 58;
    const a = project(camera, r.x, r.y + 2, z);
    const b = project(camera, r.x, r.y + 2, z - 30);
    if (!a || !b) continue;
    ctx.strokeStyle = '#f5f7fa';
    ctx.lineWidth = Math.max(1, a.s * 2.2);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let i = 0; i <= 10; i++) {
    const z = r.z + hl - i * (r.length / 10);
    for (const side of [-1, 1]) {
      const p = project(camera, r.x + side * (hw + 7), r.y + 3, z);
      if (!p) continue;
      const lit = Math.sin(time * 4 - i) > 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.s * 2.4, 1.2, 5), 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ffd479' : '#8a6a34';
      ctx.fill();
    }
  }
  const label = project(camera, r.x, r.y + 26, r.z + hl);
  if (label && label.depth < 2600) {
    ctx.font = '700 ' + clamp(label.s * 15, 11, 30) + 'px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillText('SOLMERE STRIP 36', label.x, label.y);
  }
}

function drawProps(ctx, view, camera) {
  const { mission, course, plane } = view;
  const near = course.props
    .map((p) => ({ p, d: Math.hypot(p.x - plane.x, p.z - plane.z) }))
    .filter((o) => o.d < 2400)
    .sort((a, b) => b.d - a.d);
  for (const { p, d } of near) {
    const base = project(camera, p.x, p.y, p.z);
    if (!base) continue;
    const fogT = clamp((d - 600) / 1900, 0, 0.85);
    if (p.kind === 'tower') drawTower(ctx, camera, p, mission, fogT);
    else if (p.kind === 'pine') drawPine(ctx, base, p, mission, fogT);
    else drawRock(ctx, base, p, mission, fogT);
  }
}

function drawPine(ctx, base, p, mission, fogT) {
  const h = p.size * 2.4 * base.s, w = p.size * base.s;
  if (h < 3) return;
  const green = mission.id === 'canyon' ? [74, 96, 52] : [34, 92, 54];
  ctx.fillStyle = fogBlend(green.map((c) => c * (0.8 + p.tone * 0.45)), mission.fog, fogT);
  for (let i = 0; i < 3; i++) {
    const y0 = base.y - h * (0.25 + i * 0.26);
    const ww = w * (1 - i * 0.28);
    ctx.beginPath();
    ctx.moveTo(base.x - ww, y0); ctx.lineTo(base.x + ww, y0);
    ctx.lineTo(base.x, y0 - h * 0.42); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = fogBlend([92, 62, 40], mission.fog, fogT);
  ctx.fillRect(base.x - w * 0.08, base.y - h * 0.28, w * 0.16, h * 0.28);
}

function drawRock(ctx, base, p, mission, fogT) {
  const w = p.size * 1.5 * base.s, h = p.size * base.s;
  if (w < 3) return;
  ctx.fillStyle = fogBlend(hexRgb(mission.rock).map((c) => c * (0.75 + p.tone * 0.5)), mission.fog, fogT);
  ctx.beginPath();
  ctx.moveTo(base.x - w, base.y);
  ctx.lineTo(base.x - w * 0.4, base.y - h);
  ctx.lineTo(base.x + w * 0.25, base.y - h * 1.25);
  ctx.lineTo(base.x + w, base.y);
  ctx.closePath(); ctx.fill();
}

function drawTower(ctx, camera, p, mission, fogT) {
  const hw = p.w / 2;
  const faces = [
    { pts: [[p.x - hw, p.y, p.z + hw], [p.x + hw, p.y, p.z + hw],
            [p.x + hw, p.y + p.tall, p.z + hw], [p.x - hw, p.y + p.tall, p.z + hw]], shade: 1 },
    { pts: [[p.x + hw, p.y, p.z + hw], [p.x + hw, p.y, p.z - hw],
            [p.x + hw, p.y + p.tall, p.z - hw], [p.x + hw, p.y + p.tall, p.z + hw]], shade: 0.62 },
  ];
  for (const face of faces) {
    const pts = face.pts.map(([x, y, z]) => project(camera, x, y, z));
    if (pts.some((q) => !q)) return;
    const body = [26 + p.tone * 22, 36 + p.tone * 26, 62 + p.tone * 34]
      .map((c) => c * face.shade);
    ctx.fillStyle = fogBlend(body, mission.fog, fogT);
    ctx.beginPath();
    pts.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
    ctx.closePath(); ctx.fill();
  }
  // lit windows on the south face, deterministic per tower
  const rngState = { s: p.seed };
  const rand = () => (rngState.s = (rngState.s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cols = 4, rowsN = Math.floor(p.tall / 26);
  for (let rI = 0; rI < rowsN; rI++) {
    for (let cI = 0; cI < cols; cI++) {
      if (rand() < 0.45) continue;
      const wx = p.x - hw + (cI + 0.5) * (p.w / cols);
      const wy = p.y + 14 + rI * 26;
      const q = project(camera, wx, wy, p.z + hw + 0.6);
      if (!q || q.s < 0.12) continue;
      ctx.fillStyle = rand() < 0.75 ? 'rgba(255,205,120,.95)' : 'rgba(150,225,255,.95)';
      const s = clamp(q.s * 5, 1, 6);
      ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s * 1.3);
    }
  }
  const beacon = project(camera, p.x, p.y + p.tall + 4, p.z);
  if (beacon) {
    ctx.beginPath();
    ctx.arc(beacon.x, beacon.y, clamp(beacon.s * 2.2, 1, 4), 0, Math.PI * 2);
    ctx.fillStyle = '#ff5a5a';
    ctx.fill();
  }
}

function drawRings(ctx, view, camera) {
  const { course, nextRing, time } = view;
  const ordered = [...course.rings].sort((a, b) => a.z - b.z);
  for (const ring of ordered) {
    const centre = project(camera, ring.x, ring.y, ring.z);
    if (!centre || centre.depth > 4200) continue;
    const isNext = ring === nextRing;
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const p = project(camera, ring.x + Math.cos(a) * ring.r,
        ring.y + Math.sin(a) * ring.r, ring.z);
      if (!p) { pts.length = 0; break; }
      pts.push(p);
    }
    if (!pts.length) continue;
    const pulse = isNext ? 1 + Math.sin(time * 5) * 0.16 : 1;
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.strokeStyle = ring.done ? 'rgba(110,255,170,.5)'
      : isNext ? '#ffd479' : 'rgba(120,220,255,.75)';
    ctx.lineWidth = clamp(centre.s * 5.5 * pulse, 2, 15);
    ctx.shadowColor = isNext ? 'rgba(255,190,80,.9)' : 'rgba(90,200,255,.7)';
    ctx.shadowBlur = isNext ? 22 : 9;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // inner chevrons point the way through
    if (isNext && centre.depth < 2400) {
      ctx.fillStyle = 'rgba(255,225,160,.95)';
      const s = clamp(centre.s * ring.r * 0.34, 7, 44);
      for (const off of [-0.45, 0, 0.45]) {
        const cy = centre.y + off * s * 1.5 + Math.sin(time * 5) * 3;
        ctx.beginPath();
        ctx.moveTo(centre.x - s * 0.55, cy - s * 0.3);
        ctx.lineTo(centre.x, cy + s * 0.32);
        ctx.lineTo(centre.x + s * 0.55, cy - s * 0.3);
        ctx.lineTo(centre.x + s * 0.55, cy - s * 0.02);
        ctx.lineTo(centre.x, cy + s * 0.6);
        ctx.lineTo(centre.x - s * 0.55, cy - s * 0.02);
        ctx.closePath(); ctx.fill();
      }
      ctx.font = '800 ' + clamp(centre.s * 20, 13, 34) + 'px system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff2cf';
      ctx.fillText('RING ' + (ring.index + 1), centre.x, centre.y - centre.s * ring.r - 16);
    }
  }
}

function drawClouds(ctx, view, camera) {
  const { course, mission } = view;
  for (const cloud of course.clouds) {
    const p = project(camera, cloud.x, cloud.y, cloud.z);
    if (!p || p.depth > 5200) continue;
    const w = cloud.size * p.s;
    if (w < 24) continue;
    const tint = mission.id === 'night' ? 'rgba(120,150,210,' :
      mission.id === 'canyon' ? 'rgba(255,214,190,' : 'rgba(255,246,235,';
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * w * 0.34;
      const oy = Math.sin(i * 2.3 + cloud.tone * 9) * w * 0.06;
      const r = w * (0.3 - Math.abs(i - 2) * 0.045);
      const g = ctx.createRadialGradient(p.x + ox, p.y + oy, 0, p.x + ox, p.y + oy, r);
      g.addColorStop(0, tint + '0.5)');
      g.addColorStop(1, tint + '0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawParticles(ctx, view, camera) {
  for (const pt of view.particles) {
    const p = project(camera, pt.x, pt.y, pt.z);
    if (!p) continue;
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.s * pt.size, 1, 26), 0, Math.PI * 2);
    ctx.fillStyle = pt.color.replace('A', String(a * 0.75));
    ctx.fill();
  }
}

// The Kestrel from behind-above: layered shapes, banking with the pilot.
function drawAircraft(ctx, view, camera) {
  const { plane, time } = view;
  const p = project(camera, plane.x, plane.y, plane.z);
  if (!p) return;
  const s = view.cameraMode === 'far' ? 0.62 : 1;
  ctx.save();
  ctx.translate(p.x, p.y + Math.sin(time * 2.1) * 2.5);
  ctx.rotate(plane.roll * 0.82);
  ctx.scale(s, s);
  const boost = view.boosting;
  // exhaust glow
  const glow = ctx.createRadialGradient(0, 34, 2, 0, 34, boost ? 120 : 58);
  glow.addColorStop(0, boost ? 'rgba(140,220,255,.85)' : 'rgba(255,180,90,.5)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.ellipse(0, 40, boost ? 34 : 20, boost ? 86 : 44, 0, 0, Math.PI * 2); ctx.fill();
  // main wing
  const wing = ctx.createLinearGradient(-190, 0, 190, 0);
  wing.addColorStop(0, '#274b7d'); wing.addColorStop(0.5, '#4d84c4'); wing.addColorStop(1, '#274b7d');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-196, 26); ctx.quadraticCurveTo(-120, 2, -34, -6);
  ctx.lineTo(34, -6); ctx.quadraticCurveTo(120, 2, 196, 26);
  ctx.quadraticCurveTo(120, 34, 30, 26); ctx.lineTo(-30, 26);
  ctx.quadraticCurveTo(-120, 34, -196, 26);
  ctx.closePath(); ctx.fill();
  // wing stripes + nav lights
  ctx.fillStyle = '#ffb35c';
  ctx.fillRect(-178, 18, 44, 7); ctx.fillRect(134, 18, 44, 7);
  const blink = Math.sin(time * 6) > 0.2;
  ctx.fillStyle = blink ? '#ff5a5a' : '#7d2a2a';
  ctx.beginPath(); ctx.arc(-196, 26, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = blink ? '#5aff8a' : '#2a7d44';
  ctx.beginPath(); ctx.arc(196, 26, 6, 0, Math.PI * 2); ctx.fill();
  // tailplane + fin
  ctx.fillStyle = '#35639e';
  ctx.beginPath();
  ctx.moveTo(-72, 52); ctx.lineTo(-16, 40); ctx.lineTo(16, 40); ctx.lineTo(72, 52);
  ctx.lineTo(16, 60); ctx.lineTo(-16, 60); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(-7, 58); ctx.lineTo(0, 6); ctx.lineTo(9, 58); ctx.closePath(); ctx.fill();
  // fuselage
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, '#5d8fc9'); body.addColorStop(0.45, '#cfe6ff');
  body.addColorStop(0.62, '#8fb8e8'); body.addColorStop(1, '#3c6396');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -86);
  ctx.quadraticCurveTo(24, -52, 27, -4);
  ctx.quadraticCurveTo(24, 42, 12, 62);
  ctx.lineTo(-12, 62);
  ctx.quadraticCurveTo(-24, 42, -27, -4);
  ctx.quadraticCurveTo(-24, -52, 0, -86);
  ctx.closePath(); ctx.fill();
  // canopy with sun glint
  const canopy = ctx.createLinearGradient(-16, -58, 16, -6);
  canopy.addColorStop(0, '#bfe9ff'); canopy.addColorStop(0.5, '#2c5d8f'); canopy.addColorStop(1, '#122c4c');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.quadraticCurveTo(16, -44, 15, -14);
  ctx.quadraticCurveTo(8, 0, 0, 0);
  ctx.quadraticCurveTo(-8, 0, -15, -14);
  ctx.quadraticCurveTo(-16, -44, 0, -64);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.ellipse(-6, -44, 4.5, 13, 0.35, 0, Math.PI * 2); ctx.fill();
  // spine stripe + registration
  ctx.fillStyle = '#ffb35c';
  ctx.fillRect(-3, 2, 6, 54);
  ctx.font = '800 13px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#12325c';
  ctx.fillText('K-9', 0, 34);
  ctx.restore();
}

function drawCockpitFrame(ctx, view) {
  ctx.fillStyle = 'rgba(10,18,34,.92)';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H - 150);
  ctx.quadraticCurveTo(W * 0.3, H - 215, W * 0.5, H - 205);
  ctx.quadraticCurveTo(W * 0.7, H - 215, W, H - 150);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,255,.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, H - 150);
  ctx.quadraticCurveTo(W * 0.3, H - 215, W * 0.5, H - 205);
  ctx.quadraticCurveTo(W * 0.7, H - 215, W, H - 150);
  ctx.stroke();
  // gunsight-style flight path marker
  ctx.strokeStyle = 'rgba(140,255,190,.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(W / 2, H / 2 - 30, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 42, H / 2 - 30); ctx.lineTo(W / 2 - 20, H / 2 - 30);
  ctx.moveTo(W / 2 + 20, H / 2 - 30); ctx.lineTo(W / 2 + 42, H / 2 - 30);
  ctx.stroke();
}

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(8,18,38,.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,255,.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function drawHud(ctx, view, camera) {
  if (view.state === 'menu') return;
  drawCompass(ctx, view);
  drawTapes(ctx, view);
  drawAttitude(ctx, view);
  drawBars(ctx, view);
  drawMinimap(ctx, view);
  drawObjective(ctx, view);
  drawNextRingArrow(ctx, view, camera);
  drawWarnings(ctx, view);
}

function headingDeg(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function drawCompass(ctx, view) {
  const cx = W / 2, y = 16, w = 430;
  panel(ctx, cx - w / 2, y, w, 44);
  const hdg = headingDeg(view.plane);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, 44, 12); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -70; d <= 70; d += 10) {
    const deg = Math.round((hdg + d) / 10) * 10;
    const off = ((deg - hdg + 540) % 360) - 180;
    const x = cx + off * 3.1;
    const norm = ((deg % 360) + 360) % 360;
    const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
    ctx.fillStyle = label ? '#ffd479' : 'rgba(210,230,255,.8)';
    ctx.font = label ? '800 17px system-ui' : '600 12px system-ui';
    ctx.fillText(label || String(norm / 10).padStart(2, '0'), x, y + 21);
    ctx.fillRect(x - 1, y + 28, 2, label ? 10 : 6);
  }
  ctx.restore();
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 44); ctx.lineTo(cx + 8, y + 44); ctx.lineTo(cx, y + 56);
  ctx.closePath(); ctx.fill();
  ctx.font = '800 15px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText('HDG ' + String(Math.round(hdg)).padStart(3, '0') + '°', cx, y + 76);
}

function tape(ctx, x, value, label, unit, step, fmt, dangerBelow) {
  const y = 250, h = 300, w = 86;
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
  ctx.textAlign = 'center';
  const base = Math.round(value / step) * step;
  for (let v = base - step * 6; v <= base + step * 6; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * (h / (step * 9));
    ctx.fillStyle = dangerBelow !== null && v < dangerBelow ? '#ff7a6b' : 'rgba(215,235,255,.9)';
    ctx.font = '600 14px system-ui';
    ctx.fillText(fmt(v), x + w / 2, yy + 5);
    ctx.fillRect(x + 8, yy, 12, 2);
    ctx.fillRect(x + w - 20, yy, 12, 2);
  }
  ctx.restore();
  ctx.fillStyle = '#ffb35c';
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 19, w - 12, 38, 8); ctx.fill();
  ctx.fillStyle = '#241203';
  ctx.font = '800 21px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(fmt(Math.round(value)), x + w / 2, y + h / 2 + 7);
  ctx.fillStyle = '#cfe2ff';
  ctx.font = '700 12px system-ui';
  ctx.fillText(label + ' ' + unit, x + w / 2, y - 10);
}

function drawTapes(ctx, view) {
  const { plane } = view;
  tape(ctx, 26, plane.speedKt, 'SPEED', 'kt', 20, (v) => String(v), STALL_KT);
  tape(ctx, W - 112, Math.max(0, plane.y * 3.28), 'ALTITUDE', 'ft', 200,
    (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v), null);
  // vertical speed readout under the altitude tape
  const vs = Math.round(plane.vy * 196.85 / 10) * 10;
  panel(ctx, W - 112, 562, 86, 40);
  ctx.fillStyle = vs >= 0 ? '#8affc1' : '#ffb3a0';
  ctx.font = '800 15px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText((vs >= 0 ? '+' : '') + vs, W - 69, 581);
  ctx.fillStyle = '#cfe2ff';
  ctx.font = '700 10px system-ui';
  ctx.fillText('V/S fpm', W - 69, 596);
}

function drawAttitude(ctx, view) {
  const { plane } = view;
  const cx = 112, cy = H - 104, r = 72;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.7, 0.7) * 90;
  ctx.fillStyle = '#3d7dc4';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const yy = pitchPx - deg * 2.2;
    ctx.beginPath(); ctx.moveTo(-26, yy); ctx.lineTo(26, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(170,210,255,.8)'; ctx.lineWidth = 3; ctx.stroke();
  // fixed aircraft symbol
  ctx.strokeStyle = '#ffd479';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 44, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 14, cy + 9);
  ctx.moveTo(cx + 44, cy); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 14, cy + 9);
  ctx.stroke();
  ctx.fillStyle = '#ffd479';
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#cfe2ff';
  ctx.font = '700 11px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, cy + r + 17);
}

function bar(ctx, x, y, w, label, frac, color) {
  ctx.fillStyle = '#cfe2ff';
  ctx.font = '700 11px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.beginPath(); ctx.roundRect(x, y, w, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y, w * clamp(frac, 0, 1), 12, 6);
  ctx.fillStyle = color; ctx.fill();
}

function drawBars(ctx, view) {
  const x = 206, w = 168;
  panel(ctx, x - 12, H - 168, w + 24, 132);
  bar(ctx, x, H - 138, w, 'THROTTLE', view.plane.throttle, '#ffb35c');
  bar(ctx, x, H - 104, w, 'FUEL', view.fuel / 100,
    view.fuel < 18 ? '#ff6b5a' : '#6fe3ff');
  bar(ctx, x, H - 70, w, 'HULL', view.hull / 100,
    view.hull < 35 ? '#ff6b5a' : '#8affc1');
  ctx.fillStyle = '#cfe2ff';
  ctx.font = '700 11px system-ui';
  ctx.fillText(view.boosting ? 'BOOSTING' : 'BOOST READY', x, H - 44);
}

function drawMinimap(ctx, view) {
  const { course, plane, nextRing } = view;
  const x = W - 206, y = H - 206, w = 180, h = 180;
  panel(ctx, x, y, w, h, 14);
  const endZ = course.runway.z - 500;
  const mx = (wx) => x + w / 2 + clamp(wx / 1500, -0.48, 0.48) * w;
  const mz = (wz) => y + 14 + clamp((300 - wz) / (300 - endZ), 0, 1) * (h - 28);
  ctx.strokeStyle = 'rgba(160,205,255,.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  course.rings.forEach((r, i) => i ? ctx.lineTo(mx(r.x), mz(r.z)) : ctx.moveTo(mx(r.x), mz(r.z)));
  ctx.lineTo(mx(course.runway.x), mz(course.runway.z));
  ctx.stroke();
  for (const r of course.rings) {
    ctx.beginPath();
    ctx.arc(mx(r.x), mz(r.z), r === nextRing ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = r.done ? '#5aff8a' : r === nextRing ? '#ffd479' : '#6fc7ff';
    ctx.fill();
  }
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(mx(course.runway.x) - 3, mz(course.runway.z) - 9, 6, 18);
  // own ship triangle, rotated by heading
  ctx.save();
  ctx.translate(mx(plane.x), mz(plane.z));
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#cfe2ff';
  ctx.font = '700 11px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('COURSE MAP', x + w / 2, y + h - 8);
}

function drawObjective(ctx, view) {
  const { mission, course, nextRing } = view;
  panel(ctx, 26, 16, 330, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd479';
  ctx.font = '800 17px system-ui';
  ctx.fillText(mission.title.toUpperCase(), 44, 44);
  const done = course.rings.filter((r) => r.done).length;
  ctx.fillStyle = '#eef4ff';
  ctx.font = '700 16px system-ui';
  const target = nextRing
    ? 'RING ' + (nextRing.index + 1) + ' / ' + course.rings.length
    : 'LAND ON THE STRIP';
  ctx.fillText(target + '   ·   ' + done + ' threaded', 44, 70);
  ctx.fillStyle = '#a9c6ee';
  ctx.font = '600 13px system-ui';
  ctx.fillText('TIME ' + formatTime(view.elapsed) + '   GOLD ' + formatTime(mission.gold) +
    '   SCORE ' + view.score, 44, 93);
}

function drawNextRingArrow(ctx, view, camera) {
  const target = view.nextRing || view.course.runway;
  const ty = view.nextRing ? target.y : target.y + 30;
  const p = project(camera, target.x, ty, target.z);
  const dist = Math.round(Math.hypot(target.x - view.plane.x,
    ty - view.plane.y, target.z - view.plane.z));
  if (p && p.x > 90 && p.x < W - 90 && p.y > 90 && p.y < H - 90) {
    ctx.strokeStyle = 'rgba(255,212,121,.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff2cf';
    ctx.font = '700 13px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(dist + ' m', p.x, p.y - 22);
    return;
  }
  // off-screen: an arrow on a circle around the centre points the way
  const dx = p ? p.x - W / 2 : Math.sin(view.plane.heading) * -1;
  const dy = p ? p.y - H / 2 : -1;
  const a = Math.atan2(dy, dx);
  const ax = W / 2 + Math.cos(a) * 210, ay = H / 2 + Math.sin(a) * 165;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(a);
  ctx.fillStyle = '#ffd479';
  ctx.beginPath();
  ctx.moveTo(24, 0); ctx.lineTo(-12, -13); ctx.lineTo(-5, 0); ctx.lineTo(-12, 13);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff2cf';
  ctx.font = '700 13px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(dist + ' m', ax, ay + 34);
}

function drawWarnings(ctx, view) {
  const msgs = [];
  if (view.stalled) msgs.push(['STALL — NOSE DOWN, POWER UP', '#ff7a6b']);
  if (view.fuel < 18 && view.fuel > 0) msgs.push(['LOW FUEL', '#ffd479']);
  if (view.fuel <= 0) msgs.push(['ENGINE OUT — GLIDE TO THE STRIP', '#ff7a6b']);
  if (Math.abs(view.wind) > 6) {
    msgs.push(['CROSSWIND ' + (view.wind > 0 ? '→' : '←') + ' ' +
      Math.abs(Math.round(view.wind)) + ' kt', '#a9d6ff']);
  }
  if (view.flash && view.time < view.flash.until) msgs.push([view.flash.text, '#8affc1']);
  ctx.textAlign = 'center';
  msgs.forEach(([text, color], i) => {
    const y = 128 + i * 34;
    const w = ctx.measureText(text).width + 90;
    panel(ctx, W / 2 - w / 2, y - 24, w, 34, 17);
    ctx.fillStyle = color;
    ctx.font = '800 17px system-ui';
    ctx.fillText(text, W / 2, y);
  });
  if (view.state === 'paused') {
    ctx.fillStyle = 'rgba(5,10,22,.5)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = '800 52px system-ui';
    ctx.fillText('PAUSED', W / 2, H / 2 - 8);
    ctx.font = '600 19px system-ui';
    ctx.fillStyle = '#cfe2ff';
    ctx.fillText('P resume · R restart · C camera · M mute', W / 2, H / 2 + 34);
  }
}
