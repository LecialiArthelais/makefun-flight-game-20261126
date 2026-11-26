// Particles and floating score popups. Visual only: they never move bodies
// or stall logic (game-feel skill). All motion comes from the seeded sim clock,
// so a staged screenshot renders the same particles every time.
import { clamp } from './random.js';

const MAX_PARTICLES = 420;

export function createParticles() {
  return [];
}

// kind: splash | spray | smoke | debris | ember | glitter
export function spawnParticles(list, rng, kind, x, y, z, count, spread) {
  for (let i = 0; i < count; i += 1) {
    if (list.length >= MAX_PARTICLES) return;
    const a = rng() * Math.PI * 2;
    const r = rng() * spread;
    list.push({
      kind,
      x: x + Math.cos(a) * r,
      y,
      z: z + Math.sin(a) * r,
      vx: (rng() - 0.5) * 14,
      vy: kind === 'smoke' ? 6 + rng() * 8 : (rng() - 0.5) * 10,
      vz: (rng() - 0.5) * 14,
      life: 0,
      max: kind === 'smoke' ? 2.6 + rng() * 1.6 : 0.5 + rng() * 0.7,
      size: kind === 'smoke' ? 14 + rng() * 18 : 2 + rng() * 4,
    });
  }
}

export function updateParticles(list, dt) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const p = list[i];
    p.life += dt;
    if (p.life >= p.max) {
      list.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.kind === 'smoke') {
      p.vy *= 1 - 0.2 * dt;
      p.size += 9 * dt;
    } else if (p.kind === 'spray' || p.kind === 'splash') {
      p.vy -= 22 * dt; // water falls
    } else if (p.kind === 'debris') {
      p.vy -= 18 * dt;
    }
    p.y = Math.max(p.y, 0.5);
  }
}

export function particleAlpha(p) {
  return clamp(1 - p.life / p.max, 0, 1);
}

export function createPopups() {
  return [];
}

export function spawnPopup(popups, text, x, y, z, color) {
  popups.push({ text, x, y, z, life: 0, max: 1.4, color: color || '#FFB92E' });
  if (popups.length > 12) popups.shift();
}

export function updatePopups(popups, dt) {
  for (let i = popups.length - 1; i >= 0; i -= 1) {
    popups[i].life += dt;
    popups[i].y += 14 * dt;
    if (popups[i].life >= popups[i].max) popups.splice(i, 1);
  }
}

// Trauma-based shake (game-feel): shake = trauma^2, summed sines, decays in real time.
export function createShake() {
  return { trauma: 0, t: 0, strength: 1 };
}

export function addTrauma(shake, amount) {
  shake.trauma = clamp(shake.trauma + amount, 0, 1);
}

export function shakeOffset(shake, realDt) {
  if (shake.trauma <= 0) return { x: 0, y: 0, roll: 0 };
  shake.trauma = Math.max(0, shake.trauma - 1.2 * realDt);
  const s = shake.trauma * shake.trauma * shake.strength;
  shake.t += realDt * 30;
  return {
    x: 12 * s * Math.sin(shake.t * 1.7),
    y: 8 * s * Math.sin(shake.t * 2.3),
    roll: 0.02 * s * Math.sin(shake.t * 1.1),
  };
}
