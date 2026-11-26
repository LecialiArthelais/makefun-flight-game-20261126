// Arcade flight model: throttle -> speed, pitch -> climb, bank -> turn.
// Fixed timestep, seeded, no wall-clock: the same inputs always fly the same sortie.
import { PLANE, STEP } from './config.js';
import { clamp, angleDiff } from './random.js';

export function createPlane() {
  const strip = { x: 620, z: 430 };
  return {
    x: strip.x - 90, z: strip.z, alt: 42, // parked on the strip, facing east
    heading: Math.PI / 2, // east (+x): heading measured from north (+z)
    pitch: 0,
    bank: 0,
    speed: 0,
    throttle: 0,
    throttleTarget: 0,
    vspeed: 0,
    onGround: true,
    landed: false,
    crashed: false,
    skimming: false,
    grace: 0, // seconds after liftoff during which the strip cannot re-catch the plane
    airTime: 0, // seconds since liftoff: a touchdown only scores after a real flight
    pitchInput: 0, // -1..1 (up positive)
    bankInput: 0, // -1..1 (right positive)
  };
}

// Turn rate of a coordinated turn: g * tan(bank) / speed.
function turnRate(bank, speed) {
  if (speed < 4) return 0;
  return (9.81 * Math.tan(bank)) / speed;
}

export function updateFlight(plane, input, terrain, wind, dt, events) {
  const p = plane;
  if (p.grace > 0) p.grace -= dt;
  if (p.onGround) p.airTime = 0;
  else p.airTime += dt;
  // Throttle eases toward its target: discipline, not an on/off switch.
  p.throttleTarget = clamp(p.throttleTarget + input.throttleDelta * dt, 0, 1);
  p.throttle += clamp(p.throttleTarget - p.throttle, -PLANE.throttleRate * dt, PLANE.throttleRate * dt);

  // Pitch and bank ease toward the commanded attitude.
  const wantPitch = input.pitch * PLANE.maxPitch;
  const wantBank = input.bank * PLANE.maxBank;
  const stalled = p.speed < PLANE.stallSpeed && !p.onGround;
  const authority = stalled ? 0.4 : 1;
  p.pitch += clamp(wantPitch - p.pitch, -PLANE.pitchRate * authority * dt, PLANE.pitchRate * authority * dt);
  p.bank += clamp(wantBank - p.bank, -PLANE.bankRate * authority * dt, PLANE.bankRate * authority * dt);

  // Speed: throttle sets the target, climbing bleeds it, diving gains it.
  const targetSpeed = PLANE.minSpeed + p.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
  let accel = (targetSpeed - p.speed) * 0.55 - Math.sin(p.pitch) * 7.5;
  if (p.onGround) accel = Math.max(accel, 0);
  p.speed = Math.max(0, p.speed + accel * dt);

  // Coordinated turn: banking turns the nose.
  p.heading += turnRate(p.bank, Math.max(p.speed, 6)) * dt;

  // Vertical speed: climb from pitch (arcade factor), sink when slow.
  let vs = p.speed * Math.sin(p.pitch) * PLANE.climbRate;
  if (stalled) vs -= (PLANE.stallSpeed - p.speed) * 0.9;
  if (p.onGround) vs = Math.max(vs, 0);
  p.vspeed = vs;
  p.alt += vs * dt;

  // Crosswind pushes the airframe sideways; it bites hardest when slow (landing).
  const windPush = clamp(1.4 - p.speed / 45, 0.25, 1.4);
  p.x += Math.sin(wind.dir) * wind.knots * 0.514 * windPush * dt;
  p.z += Math.cos(wind.dir) * wind.knots * 0.514 * windPush * dt;

  // Move along the heading.
  const forward = Math.cos(p.pitch);
  p.x += Math.sin(p.heading) * p.speed * forward * dt;
  p.z += Math.cos(p.heading) * p.speed * forward * dt;

  // Stay inside the charted archipelago.
  const r = Math.sqrt(p.x * p.x + p.z * p.z);
  if (r > 1350) {
    const s = 1350 / r;
    p.x *= s;
    p.z *= s;
    events.push({ type: 'edge', text: 'EDGE OF CHART — TURN BACK' });
  }

  // Skimming the water: low, slow and level over a lake or the sea.
  // The caller fills the tank while this flag is set; it never crashes the plane.
  const waterLevel = terrain.waterLevelAt(p.x, p.z);
  p.skimming = waterLevel !== null
    && p.alt >= waterLevel + 2.5
    && p.alt <= waterLevel + PLANE.scoopAlt
    && p.speed >= PLANE.scoopSpeedMin
    && p.speed <= PLANE.scoopSpeedMax
    && Math.abs(p.pitch) < 0.12
    && !p.onGround;

  // Ground contact. On the ground the plane follows the terrain; it lifts off
  // only when fast enough AND the pilot pulls up (rotate). Rolling off the strip
  // into water or rough ground at speed ends the sortie.
  const ground = terrain.heightAt(p.x, p.z);
  if (p.onGround) {
    p.alt = ground;
    p.pitch = 0;
    if (p.speed > 16 && input.pitch > 0.15) {
      p.onGround = false;
      p.landed = false;
      p.grace = 1.5; // climbing away: the strip cannot catch the plane again yet
    } else if (terrain.isWater(p.x, p.z)) {
      p.crashed = true;
      events.push({ type: 'crash' });
    } else if (!terrain.onStrip(p.x, p.z) && p.speed > 28) {
      p.crashed = true;
      events.push({ type: 'crash' });
    }
  } else if (p.alt <= ground + PLANE.crashAlt && p.grace <= 0) {
    if (terrain.onStrip(p.x, p.z) && p.alt <= ground + 3 && p.speed < 34 && p.vspeed > -9) {
      // Touchdown on the strip. A bounce right after liftoff is not a landing.
      if (!p.onGround) {
        p.onGround = true;
        p.landed = true;
        if (p.airTime > 4) events.push({ type: 'land', vspeed: p.vspeed, centred: Math.abs(p.z - 430) < 9 });
      }
      p.alt = ground;
      p.pitch = 0;
      p.bank *= 0.8;
    } else {
      // Terrain, ridge or water at speed: crash.
      p.crashed = true;
      events.push({ type: 'crash' });
    }
  }
  // Rolling on the strip bleeds speed; braking with throttle idle.
  if (p.onGround) {
    p.speed = Math.max(0, p.speed - (p.throttle < 0.05 ? 9 : 1.5) * dt);
  }
  return p;
}

// True heading in degrees (0 = north, 90 = east).
export function headingDeg(plane) {
  let d = (plane.heading * 180) / Math.PI;
  d %= 360;
  if (d < 0) d += 360;
  return d;
}

export function knots(speed) {
  return speed * 1.94384;
}

export function feet(alt) {
  return alt * 3.28084;
}
