// World building: seeded terrain, the ring course, runway and scenery props.
// Everything is a pure function of the mission seed, so a sortie flies the
// same every time and screenshots are reproducible.

export function makeRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ridge(x, z, a, b) {
  return Math.sin(x * a + z * b) * 0.55 + Math.sin(x * b * 2.7 - z * a * 1.9) * 0.3 +
    Math.cos((x + z) * a * 0.7) * 0.45;
}

export function terrainHeight(mission, x, z) {
  if (mission.id === 'coast') {
    const shore = -420 + Math.sin(z * 0.0016) * 260 + Math.sin(z * 0.00041) * 180;
    const inland = (x - shore) / 900;
    if (inland <= 0) return -14 + inland * 30;
    const hills = Math.max(0, ridge(x, z, 0.0016, 0.0011)) * 150;
    return Math.min(320, inland * 130 + hills * Math.min(1, inland * 1.6));
  }
  if (mission.id === 'canyon') {
    const bend = Math.sin(z * 0.0009) * 190;
    const wall = Math.abs(x - bend);
    const floor = 6 + Math.max(0, ridge(x, z, 0.004, 0.003)) * 14;
    if (wall < 230) return floor;
    const rise = (wall - 230) / 420;
    return floor + Math.min(1.25, rise) * (300 + ridge(x, z, 0.0022, 0.0017) * 90);
  }
  // night: a flat city plain, harbour water to the east
  const harbour = 640 + Math.sin(z * 0.0012) * 160;
  if (x > harbour) return -10;
  return 2 + Math.max(0, ridge(x, z, 0.002, 0.0015)) * 7;
}

export function isWater(mission, x, z) {
  return terrainHeight(mission, x, z) < 0.5;
}

// Build one sortie: rings to thread in order, then a runway to land on.
export function buildCourse(mission) {
  const rng = makeRng(mission.seed);
  const rings = [];
  let px = 0, py = 240;
  for (let i = 0; i < mission.rings; i++) {
    const z = -(i + 1) * mission.spacing;
    const sway = mission.id === 'canyon' ? 150 : 330;
    const x = clamp(px + (rng() - 0.5) * 2 * sway, -560, 560);
    const floor = Math.max(terrainHeight(mission, x, z), 0);
    const y = clamp(py + (rng() - 0.5) * 260, floor + 130, floor + 430);
    rings.push({ x, y, z, r: mission.ringRadius, done: false, index: i });
    px = x; py = y;
  }
  const runwayZ = -(mission.rings + 1.6) * mission.spacing;
  const runway = {
    x: clamp(px * 0.4, -240, 240), z: runwayZ, length: 760, width: 64,
    y: Math.max(terrainHeight(mission, 0, runwayZ), 4),
  };
  runway.y = Math.max(runway.y, 6);
  return { rings, runway, props: scatterProps(mission, runwayZ), clouds: scatterClouds(mission, runwayZ) };
}

function scatterProps(mission, endZ) {
  const rng = makeRng(mission.seed * 7 + 13);
  const props = [];
  const count = mission.id === 'night' ? 340 : 520;
  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.5) * 2600;
    const z = 500 + rng() * (endZ - 900);
    const h = terrainHeight(mission, x, z);
    if (h < 1) continue;
    if (mission.id === 'night') {
      if (Math.abs(x) < 90) continue; // keep the approach lane clear
      props.push({ kind: 'tower', x, z, y: h, w: 34 + rng() * 46,
        tall: 55 + rng() * 190, tone: rng(), seed: Math.floor(rng() * 1e9) });
    } else if (mission.id === 'canyon') {
      props.push({ kind: rng() < 0.72 ? 'rock' : 'pine', x, z, y: h,
        size: 14 + rng() * 30, tone: rng() });
    } else {
      props.push({ kind: rng() < 0.8 ? 'pine' : 'rock', x, z, y: h,
        size: 16 + rng() * 22, tone: rng() });
    }
  }
  return props;
}

function scatterClouds(mission, endZ) {
  const rng = makeRng(mission.seed * 31 + 7);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rng() - 0.5) * 3400,
      y: 520 + rng() * 420,
      z: 600 + rng() * (endZ - 1200),
      size: 130 + rng() * 240,
      tone: rng(),
    });
  }
  return clouds;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
