// Deterministic screenshot staging (starter pattern, rebuilt for FIRELINE):
// play the real rules forward from a fresh world with a simple autopilot,
// paint twice, set window.__shotReady. The same seed always gives the same frame.
import { WORLD, PLANE, STEP } from './config.js';
import { angleDiff, clamp } from './random.js';
import { nextObjective } from './missions.js';
import { spawnFireFronts } from './fire.js';

export function createAutopilot() {
  return { override: null, drop: false };
}

// Steer toward the current objective: heading, altitude and throttle targets
// become pitch / bank / throttle inputs, exactly as a player would give them.
export function autopilotInput(game, ap) {
  const p = game.plane;
  const obj = nextObjective(game);
  let tx;
  let tz;
  let desiredAlt;
  let desiredSpeed;
  if (ap.override) {
    tx = ap.override.x;
    tz = ap.override.z;
    desiredAlt = ap.override.alt;
    desiredSpeed = 34;
  } else if (obj.kind === 'scoop') {
    tx = WORLD.lake.x;
    tz = WORLD.lake.z;
    desiredAlt = WORLD.lake.water + 6;
    desiredSpeed = 22;
  } else if (obj.kind === 'douse' && obj.target) {
    const d = Math.hypot(obj.target.x - p.x, obj.target.z - p.z);
    if (d < 350) {
      // Fly THROUGH the front, not at it: aim beyond the centre so the run-in
      // is a straight line and the drop lands centred instead of on the edge.
      tx = obj.target.x + ((obj.target.x - p.x) / d) * 120;
      tz = obj.target.z + ((obj.target.z - p.z) / d) * 120;
    } else {
      tx = obj.target.x;
      tz = obj.target.z;
    }
    // Attack run: slow down and fly straight over the centre when close,
    // instead of orbiting at the turn radius and spraying the edge.
    desiredAlt = game.terrain.heightAt(obj.target.x, obj.target.z) + (d < 250 ? 55 : 70);
    desiredSpeed = d < 250 ? 24 : 38;
  } else if (obj.kind === 'land') {
    const st = WORLD.strip;
    const d = Math.hypot(st.x - p.x, st.z - p.z);
    // Land from whichever side the plane is already on: the threshold is on
    // the near side, so a low-fuel return never flies past the strip to turn.
    const side = p.x >= st.x ? 1 : -1;
    if (d < 350) {
      // Final leg: straight down the strip to the centre, on the glide path,
      // flaring below the strip only once over the threshold.
      tx = st.x;
      tz = st.z;
      desiredAlt = d < 80 ? st.ground - 2 : st.ground + 4 + d * 0.06;
      desiredSpeed = 24;
    } else {
      // Approach fix 400 m out on the extended centreline: aim 200 m BEYOND
      // the strip's far end so the plane flies THROUGH the fix on the runway
      // axis instead of orbiting it, then the final leg is straight.
      tx = st.x - side * 200;
      tz = st.z;
      desiredAlt = st.ground + 60;
      desiredSpeed = 38;
    }
    if (p.onGround) desiredSpeed = 0;
  } else {
    tx = WORLD.strip.x;
    tz = WORLD.strip.z;
    desiredAlt = 150;
    desiredSpeed = 34;
  }
  const desiredHeading = Math.atan2(tx - p.x, tz - p.z);
  const hErr = angleDiff(p.heading, desiredHeading);
  let bank = clamp(hErr * 1.4, -1, 1);
  // Distances to the REAL target (not the fly-through aim point) drive the rules.
  const dTarget = obj.kind === 'douse' && obj.target
    ? Math.hypot(obj.target.x - p.x, obj.target.z - p.z)
    : Math.hypot(tx - p.x, tz - p.z);
  if (obj.kind === 'douse' && dTarget < 220 && Math.abs(hErr) < 0.35) bank = hErr * 0.5;
  // Terrain clearance: stay 40 m above local ground until close to the target,
  // or the descent to the lake / a fire / the strip flies into a ridge.
  let close = dTarget < 240;
  if (obj.kind === 'land') close = Math.hypot(WORLD.strip.x - p.x, WORLD.strip.z - p.z) < 320;
  if (!close) desiredAlt = Math.max(desiredAlt, game.terrain.heightAt(p.x, p.z) + 40);
  // Look-ahead: sample the ground ahead along the heading — a ridge between
  // the plane and the target is invisible to the clearance above. Water never
  // constrains (the lake and the sea are flat). Near the target the samples
  // shrink to the near field: a fire sits on a slope, so the far volcano must
  // not drag the attack run up, and the lake is flat, so the scoop may descend.
  // The final landing approach is exempt: the strip corridor is flat.
  const dStrip = Math.hypot(WORLD.strip.x - p.x, WORLD.strip.z - p.z);
  const useLookAhead = obj.kind === 'douse' || !close;
  let aheadMax = -Infinity;
  if (useLookAhead && (obj.kind !== 'land' || dStrip > 200)) {
    const samples = close ? [80, 160, 240] : [80, 160, 240, 320, 450, 600];
    for (const sd of samples) {
      const sx = p.x + Math.sin(p.heading) * sd;
      const sz = p.z + Math.cos(p.heading) * sd;
      if (game.terrain.waterLevelAt(sx, sz) === null) {
        aheadMax = Math.max(aheadMax, game.terrain.heightAt(sx, sz));
      }
    }
    if (aheadMax > -Infinity) desiredAlt = Math.max(desiredAlt, aheadMax + 28);
  }
  // Steep ground ahead: keep energy up and get above it early — a slow climb
  // into a rising slope is how bombers die on this archipelago.
  if (aheadMax > -Infinity && aheadMax - p.alt > 10) {
    desiredSpeed = Math.max(desiredSpeed, 38);
    desiredAlt = Math.max(desiredAlt, aheadMax + (close ? 35 : 55));
  }
  // Engine out: never pitch up for the glide path — glide down and land now.
  // Climbing on an empty tank bleeds the last of the speed and stalls the
  // plane short of the strip.
  if (game.fuel <= 0 && !p.onGround) {
    desiredAlt = Math.min(desiredAlt, p.alt - 15);
    desiredSpeed = 28;
  }
  let pitch = clamp((desiredAlt - p.alt) * 0.03, -1, 1);
  let throttleTarget;
  if (p.onGround) {
    // Parked after a landing (objective 'land' / 'wait' / 'hold'): stay put so
    // the plane rolls to a stop — otherwise every landing is immediately
    // followed by another takeoff and the victory never seals.
    if (obj.kind === 'land' || obj.kind === 'wait' || obj.kind === 'hold') {
      throttleTarget = 0;
      pitch = 0;
      bank = 0;
    } else {
      throttleTarget = 0.85;
      pitch = p.speed > 18 ? 0.9 : 0;
      bank = 0;
    }
  } else {
    throttleTarget = clamp((desiredSpeed - PLANE.minSpeed) / (PLANE.maxSpeed - PLANE.minSpeed), 0.15, 0.9);
  }
  const throttleDelta = clamp((throttleTarget - p.throttleTarget) * 2.5, -1, 1);
  let drop = false;
  if (obj.kind === 'douse' && !p.onGround && game.tank > 5 && obj.target) {
    const d = Math.hypot(obj.target.x - p.x, obj.target.z - p.z);
    const ground = game.terrain.heightAt(obj.target.x, obj.target.z);
    if (d < 60 && p.alt < ground + 130) drop = true;
  }
  return { pitch, bank, throttleDelta, drop };
}

function runSteps(game, stepFn, maxSeconds, stopFn) {
  const max = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < max; i += 1) {
    stepFn();
    if (stopFn && stopFn()) return true;
  }
  return false;
}

// Set the world to the named scene and return the screen to draw over it.
export function stageShot(name, game, stepGame) {
  const ap = createAutopilot();
  game.autopilot = ap;
  if (name === 'title') {
    game.phase = 'title';
    game.titleHeading = Math.atan2(WORLD.volcano.x - game.plane.x, WORLD.volcano.z - game.plane.z);
    runSteps(game, () => stepGame(game, null, STEP), 5, null);
    return { screen: 'title' };
  }
  game.phase = 'play';
  if (name === 'flight') {
    ap.override = { x: WORLD.rings[0].x, z: WORLD.rings[0].z, alt: WORLD.rings[0].alt };
    runSteps(game, () => stepGame(game, null, STEP), 45, () => {
      const p = game.plane;
      const d = Math.hypot(WORLD.rings[0].x - p.x, WORLD.rings[0].z - p.z);
      return !p.onGround && d < 260 && Math.abs(p.bank) > 0.12;
    });
    return { screen: 'play' };
  }
  if (name === 'drop') {
    let droppedAt = -1;
    runSteps(game, () => stepGame(game, null, STEP), 150, () => {
      if (game.lastDirectHitAt >= 0 && droppedAt < 0) droppedAt = game.time;
      return droppedAt >= 0 && game.time - droppedAt > 0.45;
    });
    return { screen: 'play' };
  }
  if (name === 'landing') {
    // Wave 5, one last front on the approach slope: douse it, then land to seal it.
    game.missions.wave = 5;
    game.missions.waveState = 'fight';
    game.missions.fronts = [{
      id: 51, x: 150, z: 60, radius: 48, intensity: 0.6, state: 'spread', age: 0, seed: 0.3,
    }];
    game.tank = 100;
    game.fuel = 90;
    runSteps(game, () => stepGame(game, null, STEP), 260, () => {
      if (game.phase === 'victory') {
        if (game.victoryAt < 0) game.victoryAt = game.time;
        return game.time - game.victoryAt > 1.0;
      }
      return false;
    });
    return { screen: game.phase === 'victory' ? 'victory' : 'play' };
  }
  return { screen: 'title' };
}

export { spawnFireFronts };
