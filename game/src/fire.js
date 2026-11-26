// Fire fronts: a simple FSM per front (smoulder -> spread -> intense -> doused).
// Fronts grow, drift toward the village, and throw smoke; water kills them.
// Perception runs on the fronts list; decisions never raycast (game-ai skill).
import { FIRE, WORLD } from './config.js';
import { clamp } from './random.js';

// Spawn the wave's fronts on the volcano slopes and forested ridges.
export function spawnFireFronts(rng, wave, terrain) {
  const count = FIRE.frontsPerWave[wave - 1];
  const fronts = [];
  // All spots sit >= 470 m from the village and on gentle ground (off the
  // steep cone): a front threatens the village after minutes, not at spawn.
  const spots = [
    { x: -450, z: -80 }, { x: 250, z: -350 }, { x: -600, z: 200 },
    { x: -150, z: 250 }, { x: -650, z: 350 }, { x: -500, z: 500 },
    { x: 550, z: -450 }, { x: 600, z: -200 },
  ];
  for (let i = 0; i < count; i += 1) {
    const spot = spots[(wave * 2 + i * 3) % spots.length];
    const x = spot.x + (rng() - 0.5) * 160;
    const z = spot.z + (rng() - 0.5) * 160;
    fronts.push({
      id: wave * 10 + i,
      x, z,
      radius: FIRE.startRadius * (0.8 + rng() * 0.5),
      intensity: FIRE.intensityStart + rng() * 0.2,
      state: 'spread',
      age: 0,
      seed: rng(),
    });
  }
  return fronts;
}

// Advance every front one step; returns events (village burning, front out).
export function spreadFire(fronts, dt, wave, rng, village) {
  const events = [];
  const rate = FIRE.spreadRate[wave - 1];
  for (let i = fronts.length - 1; i >= 0; i -= 1) {
    const f = fronts[i];
    f.age += dt;
    if (f.state === 'spread' || f.state === 'intense') {
      f.radius = Math.min(130, f.radius + rate * dt * (0.7 + f.intensity * 0.6));
      f.intensity = clamp(f.intensity + 0.004 * dt, 0, 1);
      if (f.intensity > 0.85) f.state = 'intense';
      // Drift downhill toward the village: the threat walks to the objective.
      const dx = village.x - f.x;
      const dz = village.z - f.z;
      const d = Math.sqrt(dx * dx + dz * dz) || 1;
      f.x += (dx / d) * rate * 0.12 * dt;
      f.z += (dz / d) * rate * 0.12 * dt;
    }
    if (f.state === 'doused') {
      // A doused front collapses instead of lingering as a dead circle.
      f.radius = Math.max(0, f.radius - 30 * dt);
    }
    // Village integrity falls while a front touches it.
    const dv = Math.sqrt((f.x - village.x) ** 2 + (f.z - village.z) ** 2);
    if (f.state !== 'doused' && dv < f.radius + FIRE.villageRadius) {
      village.integrity = Math.max(0, village.integrity - FIRE.villageBurnRate * dt);
      events.push({ type: 'village-burning' });
    }
    if (f.state === 'doused' && f.radius <= 4) {
      fronts.splice(i, 1);
      events.push({ type: 'front-out', id: f.id });
    }
  }
  return events;
}

// Drop water on a ground point: fronts inside the splash lose intensity and shrink.
// Returns { litresEffective, directHit } for scoring.
export function douseFire(fronts, x, z, litres, altitude) {
  let litresEffective = 0;
  let directHit = false;
  const spread = 1 + altitude / 160; // high drops scatter wide and douse less
  const radius = FIRE.douseRadius * spread;
  for (const f of fronts) {
    if (f.state === 'doused') continue;
    const d = Math.sqrt((f.x - x) ** 2 + (f.z - z) ** 2);
    if (d < radius + f.radius) {
      const centred = d < 55;
      // Low drops hit harder: a drop from 55 m above the fire counts ~1.1x,
      // one from 150 m only ~0.7x (the water scatters on the way down).
      const altFactor = clamp(1.3 - altitude / 250, 0.6, 1.3);
      const power = FIRE.dousePower * (centred ? 1.4 : 0.7) * altFactor * (litres / 100);
      f.intensity = Math.max(0, f.intensity - power);
      f.radius = Math.max(8, f.radius - 34 * power);
      litresEffective += litres * (centred ? 1 : 0.45);
      if (centred && altitude < 120) directHit = true;
      if (f.intensity <= 0) f.state = 'doused';
    }
  }
  return { litresEffective, directHit };
}

export function firesRemaining(fronts) {
  let n = 0;
  for (const f of fronts) if (f.state !== 'doused') n += 1;
  return n;
}

export function nearestFire(fronts, x, z) {
  let best = null;
  let bestD = Infinity;
  for (const f of fronts) {
    if (f.state === 'doused') continue;
    const d = Math.sqrt((f.x - x) ** 2 + (f.z - z) ** 2);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best ? { front: best, dist: bestD } : null;
}

export function villageOf(wave) {
  void wave;
  return { x: WORLD.village.x, z: WORLD.village.z, integrity: 100 };
}
