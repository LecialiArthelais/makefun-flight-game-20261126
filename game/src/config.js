// FIRELINE — Volcano Water Run. All tuning, palette and constants in one place.
// Golden-hour volcanic archipelago, one accent (amber), 21st.dev UI language.
// Units: metres, knots for display, seconds. Fixed timestep 1/60 s.

export const VIEW = { width: 1280, height: 720 };

export const PALETTE = {
  skyTop: '#171D33',
  skyMid: '#2A2350',
  skyHorizon: '#E8823A',
  sunCore: '#FFD27A',
  sunGlow: '#E8A020',
  seaDeep: '#14263E',
  seaShallow: '#1E4A5E',
  sand: '#C9A86A',
  grass: '#5A6B3A',
  grassDry: '#8A7A44',
  forest: '#2E4A2E',
  rock: '#6B5A4A',
  basalt: '#241F1C',
  crater: '#3A1F16',
  snow: '#E8E2D4',
  amber: '#E8A020',
  amberBright: '#FFB92E',
  ink: '#F5EFE4',
  muted: '#9AA3B2',
  panel: 'rgba(16,20,31,0.82)',
  panelBorder: 'rgba(255,255,255,0.14)',
  water: '#3FA7D6',
  fireCore: '#FFD23E',
  fireMid: '#FF7A1A',
  fireEdge: '#E63E12',
  smoke: 'rgba(60,52,48,0.55)',
  danger: '#FF5A3C',
  ok: '#7ED491',
};

export const WORLD = {
  size: 2400,
  half: 1200,
  seaLevel: 0,
  // Volcano cone: the silhouette that reads in under a second.
  volcano: { x: -150, z: -500, radius: 560, peak: 380, crater: 95 },
  // Crater lake: the scoop site.
  lake: { x: -480, z: 380, radius: 170, water: 30 },
  // Village the player protects.
  village: { x: 320, z: 260, radius: 95, ground: 46 },
  // Grass strip: refuel happens only by landing here.
  strip: { x: 620, z: 430, length: 280, width: 26, ground: 42 },
  islands: [
    { x: 850, z: 720, radius: 300, height: 95 },
    { x: -920, z: 640, radius: 260, height: 75 },
    { x: 720, z: -820, radius: 280, height: 85 },
  ],
  // Amber navigation rings between the fire fronts.
  rings: [
    { x: -250, z: -80, alt: 170, radius: 34 },
    { x: 240, z: 60, alt: 190, radius: 34 },
    { x: -620, z: 520, alt: 160, radius: 34 },
  ],
};

export const PLANE = {
  // Tirta-7, twin-prop water bomber (fictional).
  name: 'TIRTA-7',
  tankMax: 100,
  fuelMax: 100,
  hullMax: 100,
  // Arcade flight model.
  minSpeed: 12, // m/s (~23 kt) — below this the wing stops flying
  stallSpeed: 15, // m/s (~29 kt) — sink grows, controls go mushy
  cruiseSpeed: 42, // m/s (~82 kt) at 60% throttle
  maxSpeed: 62, // m/s (~120 kt)
  climbRate: 0.55, // how much of speed becomes climb at full pitch
  maxPitch: 0.44, // rad (~25 deg)
  maxBank: 0.79, // rad (~45 deg)
  pitchRate: 1.6, // rad/s toward commanded pitch
  bankRate: 2.2, // rad/s toward commanded bank
  throttleRate: 0.45, // per second (0..1)
  fuelBurn: 0.55, // %/s at full throttle (plus a base drain)
  fuelBase: 0.12, // %/s always
  scoopAlt: 10, // must be within this many metres above the water to scoop
  scoopSpeedMin: 13, // m/s — too slow and the scoop stalls
  scoopSpeedMax: 34, // m/s — too fast and the hull slams the water
  scoopRate: 55, // tank %/s while scooping
  dropRate: 70, // tank %/s while dropping
  crashAlt: 1.5, // metres above terrain: touching ground outside the strip
};

export const FIRE = {
  frontsPerWave: [2, 3, 3, 4, 4],
  startRadius: 55,
  spreadRate: [1.1, 1.4, 1.7, 2.0, 2.4], // m/s of front growth
  intensityStart: 0.55,
  douseRadius: 85, // drop effect radius on the ground
  dousePower: 1.15, // intensity removed by a centred full-tank drop
  villageBurnRate: 0.6, // village %/s while a front touches it
  villageRadius: 110,
};

export const WAVES = {
  count: 5,
  breather: 5, // seconds between waves
  clearBonus: 500,
  crosswind: [4, 7, 10, 13, 16], // knots, grows per wave
};

export const SCORE = {
  perLitre: 10,
  directHit: 250,
  landingSmooth: 500,
  landingRough: 150,
  waveClear: 500,
  comboThree: 300, // three fronts doused without scooping again
};

export const STEP = 1 / 60;
export const BEST_KEY = 'fireline-best-score-v1';
