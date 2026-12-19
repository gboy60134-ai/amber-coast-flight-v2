// Solmere Skies: game state, flight model, scoring and the main loop.
// Missions, world, rendering, input and audio live in their own modules.

import { MISSIONS, missionById, medalFor, formatTime, STALL_KT, MAX_KT } from './config.js';
import { buildCourse, terrainHeight, clamp } from './world.js';
import { drawScene } from './render.js';
import { bindInput, pollControls } from './input.js';
import * as sfx from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const menuEl = document.getElementById('menu');
const bannerEl = document.getElementById('banner');
const touchEl = document.getElementById('touch');

const KT = 0.514; // knots to metres per second
const CAMERAS = ['chase', 'far', 'cockpit'];

const game = {
  state: 'menu', mission: MISSIONS[0], course: null, plane: null,
  nextRing: null, elapsed: 0, score: 0, combo: 0, lastRingAt: -99,
  fuel: 100, hull: 100, wind: 0, stalled: false, boosting: false,
  particles: [], flash: null, cameraMode: 'chase', time: 0,
  best: {}, stallBeepAt: 0,
};

function freshPlane() {
  return {
    x: 0, y: 265, z: 420, heading: 0, pitch: 0.02, roll: 0,
    speedKt: 118, throttle: 0.62, vy: 0,
  };
}

function startMission(mission) {
  game.mission = mission;
  game.course = buildCourse(mission);
  game.plane = freshPlane();
  game.nextRing = game.course.rings[0];
  game.elapsed = 0;
  game.score = 0;
  game.combo = 0;
  game.lastRingAt = -99;
  game.fuel = mission.fuel;
  game.hull = 100;
  game.particles = [];
  game.flash = { text: mission.title + ' — thread ring 1', until: game.time + 3.2 };
  game.state = 'flying';
  menuEl.classList.add('hidden');
  bannerEl.classList.add('hidden');
  touchEl.classList.toggle('hidden', !('ontouchstart' in window));
  sfx.startAudio();
}

function buildMenuCards() {
  const wrap = document.getElementById('mission-cards');
  wrap.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    const card = document.createElement('button');
    card.className = 'card ' + m.id;
    const best = game.best[m.id]
      ? '<div>Your best: ' + formatTime(game.best[m.id]) + '</div>' : '';
    card.innerHTML =
      '<div class="no">SORTIE ' + (i + 1) + '</div><h2>' + m.title + '</h2>' +
      '<p>' + m.blurb + '</p><div class="meta"><div>' + m.goal + '</div>' +
      '<div>Gold ' + formatTime(m.gold) + ' · Silver ' + formatTime(m.silver) +
      ' · Bronze ' + formatTime(m.bronze) + '</div>' + best + '</div>';
    card.addEventListener('click', () => startMission(m));
    wrap.appendChild(card);
  });
}

function showBanner(html) {
  bannerEl.innerHTML = '<div class="sheet">' + html + '</div>';
  bannerEl.classList.remove('hidden');
  touchEl.classList.add('hidden');
  const again = document.getElementById('again');
  const toMenu = document.getElementById('to-menu');
  if (again) again.addEventListener('click', () => startMission(game.mission));
  if (toMenu) toMenu.addEventListener('click', backToMenu);
}

function backToMenu() {
  game.state = 'menu';
  bannerEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
  touchEl.classList.add('hidden');
  buildMenuCards();
  // keep a pretty coast scene drifting behind the menu
  game.mission = MISSIONS[0];
  game.course = buildCourse(game.mission);
  game.plane = freshPlane();
  game.plane.y = 300;
  game.nextRing = game.course.rings[0];
}

function finishSortie(landingQuality) {
  game.state = 'finished';
  const t = game.elapsed;
  const medal = medalFor(game.mission, t);
  const timeBonus = Math.max(0, Math.round((game.mission.bronze - t) * 12));
  const fuelBonus = Math.round(game.fuel * 4);
  const hullBonus = Math.round(game.hull * 3);
  game.score += timeBonus + fuelBonus + hullBonus;
  if (!game.best[game.mission.id] || t < game.best[game.mission.id]) {
    game.best[game.mission.id] = t;
  }
  sfx.fanfare();
  sfx.thump(landingQuality === 'firm');
  showBanner(
    '<div class="medal">' + medal.icon + '</div>' +
    '<h2>' + medal.name + ' — ' + game.mission.title + '</h2>' +
    '<p>' + landingQuality + ' landing on the Solmere strip. ' +
    (medal.next ? 'Next medal at ' + formatTime(medal.next) + '.' : 'Top of the board, pilot.') + '</p>' +
    '<div class="stats">' +
    '<span>Time</span><b>' + formatTime(t) + '</b>' +
    '<span>Rings</span><b>' + game.course.rings.length + ' / ' + game.course.rings.length + '</b>' +
    '<span>Fuel left</span><b>' + Math.round(game.fuel) + '%</b>' +
    '<span>Hull</span><b>' + Math.round(game.hull) + '%</b>' +
    '<span>Bonuses</span><b>+' + (timeBonus + fuelBonus + hullBonus) + '</b>' +
    '<span>Score</span><b>' + game.score + '</b></div>' +
    '<button id="again">Fly again</button>' +
    '<button id="to-menu" class="ghost">All sorties</button>');
}

function crashSortie(reason) {
  game.state = 'crashed';
  game.hull = 0;
  sfx.thump(true);
  burst(game.plane.x, game.plane.y, game.plane.z, 'rgba(255,150,80,A)', 42, 9);
  showBanner(
    '<div class="medal">\u{1F4A5}</div><h2>Down in ' + game.mission.title + '</h2>' +
    '<p>' + reason + '</p>' +
    '<div class="stats"><span>Time</span><b>' + formatTime(game.elapsed) + '</b>' +
    '<span>Rings threaded</span><b>' +
    game.course.rings.filter((r) => r.done).length + ' / ' + game.course.rings.length +
    '</b><span>Score</span><b>' + game.score + '</b></div>' +
    '<button id="again">Try again</button>' +
    '<button id="to-menu" class="ghost">All sorties</button>');
}

function burst(x, y, z, color, n, size) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 6 + Math.random() * 26;
    game.particles.push({
      x, y, z, vx: Math.cos(a) * sp, vy: Math.random() * 18,
      vz: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.9,
      maxLife: 1.8, size: size * (0.5 + Math.random()), color,
    });
  }
}

function stepFlight(dt) {
  const p = game.plane;
  const c = pollControls(dt);
  if (c.throttleUp) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (c.throttleDown) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  game.boosting = c.boost && game.fuel > 0;
  if (game.fuel <= 0) p.throttle = 0;

  // attitude: stick inputs ease toward bank/pitch, wings level themselves
  const targetRoll = c.roll * 1.05;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 4.2);
  const pitchAuthority = clamp(p.speedKt / 110, 0.35, 1.15);
  p.pitch += c.pitch * 0.62 * pitchAuthority * dt;
  p.pitch += (0 - p.pitch) * dt * (c.pitch === 0 ? 0.35 : 0.05);
  p.pitch = clamp(p.pitch, -0.62, 0.55);

  game.stalled = p.speedKt < STALL_KT;
  if (game.stalled) {
    p.pitch -= dt * 0.55; // nose drops on its own
    if (game.time - game.stallBeepAt > 0.85) {
      game.stallBeepAt = game.time;
      sfx.stallWarble();
    }
  }

  // energy: thrust vs drag vs gravity along the flight path
  const thrust = p.throttle * 26 + (game.boosting ? 22 : 0);
  const drag = 0.0016 * p.speedKt * p.speedKt * 0.514;
  const gravity = Math.sin(p.pitch) * 19;
  p.speedKt = clamp(p.speedKt + (thrust - drag - gravity) * dt * 1.9, 24, MAX_KT);

  const turnRate = Math.tan(clamp(p.roll, -1.1, 1.1)) * 9.81 /
    Math.max(28, p.speedKt * KT) * 2.4;
  p.heading += turnRate * dt;

  // wind: steady push plus gusts on the canyon sortie
  game.wind = game.mission.wind *
    (0.7 + 0.6 * Math.sin(game.time * 0.35 + p.z * 0.001));
  const speedMs = p.speedKt * KT;
  const prevZ = p.z;
  p.x += (Math.sin(p.heading) * Math.cos(p.pitch) * speedMs + game.wind * KT) * dt;
  p.z += -Math.cos(p.heading) * Math.cos(p.pitch) * speedMs * dt;
  p.vy = Math.sin(p.pitch) * speedMs - (game.stalled ? 13 : 0) -
    (p.speedKt < 70 ? (70 - p.speedKt) * 0.11 : 0);
  p.y += p.vy * dt;
  p.y = Math.min(p.y, 1250);

  game.fuel = Math.max(0, game.fuel -
    dt * (0.55 + p.throttle * 1.05 + (game.boosting ? 2.4 : 0)));
  game.elapsed += dt;

  emitTrail(dt);
  checkRing(prevZ);
  checkGround();
  sfx.updateAudio(p.speedKt, p.throttle, game.boosting, true);
}

function emitTrail(dt) {
  const p = game.plane;
  if (Math.random() < dt * (game.boosting ? 90 : 26)) {
    const back = 16;
    game.particles.push({
      x: p.x - Math.sin(p.heading) * back + (Math.random() - 0.5) * 7,
      y: p.y - 1.5, z: p.z + Math.cos(p.heading) * back,
      vx: 0, vy: -1.2, vz: 0, life: game.boosting ? 0.55 : 1.1,
      maxLife: game.boosting ? 0.55 : 1.1,
      size: game.boosting ? 5.5 : 3.2,
      color: game.boosting ? 'rgba(140,220,255,A)' : 'rgba(255,255,255,A)',
    });
  }
}

function checkRing(prevZ) {
  const ring = game.nextRing;
  if (!ring) return;
  const p = game.plane;
  const crossed = (prevZ - ring.z) * (p.z - ring.z) <= 0 && prevZ !== p.z;
  if (!crossed) return;
  const off = Math.hypot(p.x - ring.x, p.y - ring.y);
  if (off <= ring.r) {
    ring.done = true;
    game.combo = game.elapsed - game.lastRingAt < 16 ? game.combo + 1 : 1;
    game.lastRingAt = game.elapsed;
    const gained = 250 + game.combo * 60 +
      Math.round((1 - off / ring.r) * 200);
    game.score += gained;
    game.flash = {
      text: 'RING ' + (ring.index + 1) + ' +' + gained +
        (game.combo > 1 ? '  COMBO x' + game.combo : ''),
      until: game.time + 2.2,
    };
    burst(ring.x, ring.y, ring.z, 'rgba(255,214,120,A)', 30, 6);
    sfx.ringChime(game.combo);
    game.nextRing = game.course.rings.find((r) => !r.done) || null;
    if (!game.nextRing) {
      game.flash = { text: 'ALL RINGS — LAND ON THE STRIP', until: game.time + 3.4 };
    }
  } else if (off < ring.r * 2.6) {
    game.combo = 0;
    game.score = Math.max(0, game.score - 120);
    game.flash = { text: 'MISSED RING ' + (ring.index + 1) + ' — LOOP BACK', until: game.time + 2.6 };
    sfx.missBuzz();
  }
}

function checkGround() {
  const p = game.plane;
  const r = game.course.runway;
  const overStrip = Math.abs(p.x - r.x) < r.width / 2 + 6 &&
    Math.abs(p.z - r.z) < r.length / 2;
  const ground = overStrip ? r.y : terrainHeight(game.mission, p.x, p.z);
  if (p.y > ground + 3) return;
  if (overStrip && !game.nextRing) {
    if (p.vy < -11 || p.speedKt > 165 || Math.abs(p.roll) > 0.5) {
      crashSortie('You slammed the Kestrel onto the strip far too hard. ' +
        'Flare gently: under 120 kt, wings level, sink near zero.');
    } else {
      const quality = p.vy > -3.5 && p.speedKt < 125 ? 'Silky' :
        p.vy > -7 ? 'Tidy' : 'Firm';
      if (quality === 'Firm') game.hull = Math.max(12, game.hull - 34);
      p.y = r.y + 3;
      finishSortie(quality);
    }
    return;
  }
  if (overStrip && game.nextRing) {
    crashSortie('You touched down with rings still to thread. ' +
      'The rally marshal is unimpressed; the Kestrel is bent.');
    return;
  }
  const water = ground < 0.5;
  crashSortie(water
    ? 'You ditched in the water. Watch the altitude tape and the stall warning.'
    : 'You flew into the terrain. Climb earlier, and never trust a descending turn near the ground.');
}

function stepParticles(dt) {
  for (const pt of game.particles) {
    pt.life -= dt;
    pt.x += (pt.vx || 0) * dt;
    pt.y += (pt.vy || 0) * dt;
    pt.z += (pt.vz || 0) * dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);
}

// Screenshot staging: ?shot=coast|canyon|night|menu freezes a composed
// moment of real gameplay so the entry screenshots show the game itself.
function stageShot(name) {
  if (name === 'menu') { backToMenu(); return true; }
  const mission = missionById(name);
  startMission(mission);
  const ring = game.course.rings[2];
  game.course.rings[0].done = true;
  game.course.rings[1].done = true;
  game.nextRing = ring;
  const p = game.plane;
  p.x = ring.x - 90; p.y = ring.y + 26; p.z = ring.z + 430;
  p.heading = Math.atan2(ring.x - p.x, -(ring.z - p.z));
  p.pitch = -0.03; p.roll = 0.34; p.speedKt = 142; p.throttle = 0.78;
  p.vy = 2.4;
  game.elapsed = 41.6;
  game.score = 1480;
  game.combo = 2;
  game.fuel = mission.fuel - 24;
  game.hull = 96;
  game.wind = mission.wind * 0.8;
  game.flash = { text: 'RING 2 +470  COMBO x2', until: 1e9 };
  game.state = 'shot';
  menuEl.classList.add('hidden');
  touchEl.classList.add('hidden');
  return true;
}

bindInput(canvas, {
  onPause() {
    if (game.state === 'flying') game.state = 'paused';
    else if (game.state === 'paused') game.state = 'flying';
  },
  onRestart() {
    if (game.state !== 'menu') startMission(game.mission);
  },
  onCamera() {
    const i = CAMERAS.indexOf(game.cameraMode);
    game.cameraMode = CAMERAS[(i + 1) % CAMERAS.length];
  },
  onMute() {
    const muted = sfx.toggleMute();
    game.flash = { text: muted ? 'SOUND OFF' : 'SOUND ON', until: game.time + 1.6 };
  },
  onConfirm() {
    if (game.state === 'finished' || game.state === 'crashed') startMission(game.mission);
  },
});

backToMenu();
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game.state !== 'shot') game.time += dt;
  if (game.state === 'flying') stepFlight(dt);
  if (game.state === 'menu') {
    // slow drift behind the menu cards
    game.plane.z -= dt * 46;
    game.plane.x = Math.sin(game.time * 0.11) * 160;
    game.plane.roll = Math.sin(game.time * 0.11 + 0.6) * 0.22;
    if (game.plane.z < -2600) { game.plane.z = 420; }
  }
  stepParticles(dt);
  drawScene(ctx, game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
