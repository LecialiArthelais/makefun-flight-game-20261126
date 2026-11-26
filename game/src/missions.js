// Mission director: objectives, waves, scoring, victory and defeat.
// One job: turn the sortie into decisions (scoop / douse / land).
import { WAVES, SCORE, WORLD } from './config.js';
import { spawnFireFronts, firesRemaining, nearestFire } from './fire.js';
import { clamp } from './random.js';

export function createMissions(rng, terrain) {
  const fronts = spawnFireFronts(rng, 1, terrain);
  return {
    wave: 1,
    waveState: 'fight', // fight | breather | done
    breatherT: 0,
    fronts,
    // Totals for the HUD stakes line (M5): what this wave started with, so
    // FIRES OUT / CONTAINED are real fractions, not guesses.
    waveTotal: fronts.length,
    waveIntensity0: fronts.reduce((s, f) => s + f.intensity, 0),
    score: 0,
    combo: 0, // fronts doused since the last scoop
    scoopsSinceDouse: 0,
    stats: { waterDropped: 0, waterEffective: 0, firesDoused: 0, landings: 0, drops: 0, directHits: 0, wavesCleared: 0 },
  };
}

export function startNextWave(missions, rng, terrain) {
  missions.wave += 1;
  missions.waveState = 'fight';
  missions.fronts = spawnFireFronts(rng, missions.wave, terrain);
  missions.waveTotal = missions.fronts.length;
  missions.waveIntensity0 = missions.fronts.reduce((s, f) => s + f.intensity, 0);
  missions.combo = 0;
}

// Current objective for the HUD + autopilot: the next thing the pilot must do.
export function nextObjective(game) {
  const m = game.missions;
  const p = game.plane;
  if (m.waveState === 'done') return { kind: 'land', label: 'LAND — COMPLETE THE MISSION', target: WORLD.strip };
  if (m.waveState === 'breather') return { kind: 'wait', label: 'WAVE CLEARED — NEXT WAVE INCOMING', target: null };
  const near = nearestFire(m.fronts, p.x, p.z);
  // Low fuel: land and refuel. 35% leaves room for the approach plus a
  // go-around; the tank only holds ~400 s of flight.
  if (game.fuel < 35) return { kind: 'land', label: 'LOW FUEL — LAND TO REFUEL', target: WORLD.strip };
  // Scoop latch: once scooping starts, fill the tank to 60 before attacking,
  // or the sortie becomes a shuttle of 25-litre drops that never kill a front.
  if (game.scooping && game.tank < 60) {
    const lake = WORLD.lake;
    const d = Math.sqrt((lake.x - p.x) ** 2 + (lake.z - p.z) ** 2);
    return { kind: 'scoop', label: 'SCOOP WATER — LAKE ' + Math.round(d) + 'm', target: lake };
  }
  game.scooping = false;
  if (game.tank < 10) {
    game.scooping = true;
    const lake = WORLD.lake;
    const d = Math.sqrt((lake.x - p.x) ** 2 + (lake.z - p.z) ** 2);
    return { kind: 'scoop', label: 'SCOOP WATER — LAKE ' + Math.round(d) + 'm', target: lake };
  }
  if (near) {
    return { kind: 'douse', label: 'DOUSE FIRE FRONT — ' + Math.round(near.dist) + 'm', target: near.front };
  }
  if (game.tank < 60) {
    game.scooping = true;
    const lake = WORLD.lake;
    const d = Math.sqrt((lake.x - p.x) ** 2 + (lake.z - p.z) ** 2);
    return { kind: 'scoop', label: 'SCOOP WATER — LAKE ' + Math.round(d) + 'm', target: lake };
  }
  return { kind: 'land', label: 'RETURN TO STRIP', target: WORLD.strip };
}

// Score a water drop; returns the points earned and whether it was a direct hit.
export function scoreDrop(game, litresEffective, directHit) {
  const m = game.missions;
  let points = Math.round(litresEffective * SCORE.perLitre);
  if (directHit) {
    points += SCORE.directHit;
    m.stats.directHits += 1;
  }
  m.score += points;
  m.stats.waterEffective += litresEffective;
  return { points, directHit };
}

export function scoreLanding(game, vspeed, centred) {
  const m = game.missions;
  const smooth = vspeed > -3.5;
  const points = (smooth ? SCORE.landingSmooth : SCORE.landingRough) + (centred ? 100 : 0);
  m.score += points;
  m.stats.landings += 1;
  return { points, smooth };
}

// Advance waves; returns 'victory' | 'defeat' | 'wave-clear' | null.
export function checkVictory(game, events) {
  const m = game.missions;
  if (m.waveState === 'fight' && firesRemaining(m.fronts) === 0) {
    m.stats.firesDoused += 1;
    if (game.missions.wave >= WAVES.count) {
      m.waveState = 'done';
      m.score += SCORE.waveClear * m.wave;
      m.stats.wavesCleared += 1;
      return 'wave-clear-final';
    }
    m.waveState = 'breather';
    m.breatherT = WAVES.breather;
    m.score += SCORE.waveClear * m.wave;
    m.stats.wavesCleared += 1;
    events.push({ type: 'wave-clear', wave: m.wave });
    return 'wave-clear';
  }
  if (m.waveState === 'breather') {
    m.breatherT -= 1 / 60;
    if (m.breatherT <= 0) startNextWave(m, game.rng, game.terrain);
  }
  if (game.village.integrity <= 0) return 'defeat-village';
  if (game.plane.crashed) return 'defeat-crash';
  // Empty tanks glide, they do not end the sortie: the plane either lands on
  // the strip (refuel) or touches down elsewhere (crash, handled above).
  return null;
}

// Victory seals only when the plane lands back on the strip after the last wave.
export function checkLandingVictory(game) {
  return game.missions.waveState === 'done' && game.plane.onGround && game.plane.speed < 8;
}

export function crosswindFor(wave, rng) {
  return {
    dir: rng() * Math.PI * 2,
    knots: WAVES.crosswind[wave - 1],
  };
}

export function clampFuel(fuel) {
  return clamp(fuel, 0, 100);
}
