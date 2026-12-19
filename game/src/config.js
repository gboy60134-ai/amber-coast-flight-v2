// Mission definitions for Solmere Skies: three sorties, three skies.
// Each mission is data only; world.js turns it into terrain, rings and props.

export const PLANE_NAME = 'Kestrel K-9';
export const STALL_KT = 55;
export const MAX_KT = 215;

export const MISSIONS = [
  {
    id: 'coast',
    title: 'Dawn Coast Run',
    blurb: 'Sunrise over the Solmere shoreline. Wide rings, a sea breeze, ' +
      'and a cliff-top strip waiting at the end.',
    rings: 10,
    ringRadius: 46,
    spacing: 620,
    seed: 1207,
    wind: 3,
    fuel: 100,
    gold: 95, silver: 125, bronze: 165,
    goal: '10 rings, then land on the cliff strip',
    sky: ['#2e5f9e', '#7fb2e5', '#ffd9a0', '#ffb37a'],
    sun: { x: 0.72, y: 0.30, r: 46, core: '#fff3cf', glow: 'rgba(255,190,110,.55)' },
    fog: [210, 198, 168],
    water: '#1d6f9e', waterHi: '#57b6d9',
    ground: ['#3f7a4a', '#5d9a55', '#8fbf6d', '#d9c98a', '#e8dcb0'],
    rock: '#7a6a58',
    accent: '#ffb35c',
  },
  {
    id: 'canyon',
    title: 'Ember Canyon Thread',
    blurb: 'Late light in a red-rock gorge. Tight rings between the walls, ' +
      'gusting crosswind, no room for lazy turns.',
    rings: 12,
    ringRadius: 34,
    spacing: 540,
    seed: 4411,
    wind: 9,
    fuel: 92,
    gold: 105, silver: 140, bronze: 185,
    goal: '12 tight rings through the gorge, then land',
    sky: ['#3a3f7d', '#a35d7e', '#ff9e64', '#ffc98a'],
    sun: { x: 0.24, y: 0.36, r: 54, core: '#ffe9c4', glow: 'rgba(255,140,80,.6)' },
    fog: [226, 168, 128],
    water: '#2c6e8f', waterHi: '#6fc3d8',
    ground: ['#8a4a2a', '#b06236', '#c97e47', '#e0a05e', '#eec27f'],
    rock: '#6e3a22',
    accent: '#ff9e64',
  },
  {
    id: 'night',
    title: 'Neon Night Delivery',
    blurb: 'A parcel run over Port Lumen after dark. Lit towers, a moonlit ' +
      'harbour, and just enough fuel if you fly it clean.',
    rings: 11,
    ringRadius: 40,
    spacing: 580,
    seed: 9021,
    wind: 5,
    fuel: 84,
    gold: 100, silver: 132, bronze: 175,
    goal: '11 rings over the city, then land at the harbour strip',
    sky: ['#050a24', '#101c4a', '#233a7d', '#3d5a9e'],
    sun: { x: 0.82, y: 0.16, r: 30, core: '#f4f7ff', glow: 'rgba(180,205,255,.45)' },
    fog: [38, 54, 96],
    water: '#0d2c52', waterHi: '#2c5f96',
    ground: ['#16263f', '#1d3350', '#274264', '#33547c', '#40648f'],
    rock: '#22344f',
    accent: '#6fe3ff',
  },
];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}

export function medalFor(mission, seconds) {
  if (seconds <= mission.gold) return { name: 'Gold', icon: '\u{1F947}', next: null };
  if (seconds <= mission.silver) return { name: 'Silver', icon: '\u{1F948}', next: mission.gold };
  if (seconds <= mission.bronze) return { name: 'Bronze', icon: '\u{1F949}', next: mission.silver };
  return { name: 'Finisher', icon: '\u{1F3C1}', next: mission.bronze };
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
}
