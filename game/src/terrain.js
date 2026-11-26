// Volcanic archipelago: one cone, a crater lake, three islets, a village and a strip.
// Heightfield + a pre-built low-poly mesh (flat-shaded quads, golden-hour palette).
import { WORLD, PALETTE } from './config.js';
import { clamp, hash2, smoothstep } from './random.js';

const MESH_N = 40; // 40x40 quads over the whole world
const MESH_SPAN = 2500;

function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz) * 2 - 1;
}

function dist(x, z, cx, cz) {
  const dx = x - cx;
  const dz = z - cz;
  return Math.sqrt(dx * dx + dz * dz);
}

// Raw terrain height (metres above sea level) at a world point.
export function buildHeightAt(seed) {
  return function heightAt(x, z) {
    const v = WORLD.volcano;
    const dv = dist(x, z, v.x, v.z);
    // Volcano cone with a crater dip. Concave profile (^1.6): a dramatic peak
    // with a gentle lower skirt the bomber can actually fly over.
    let cone = 0;
    if (dv < v.radius) {
      cone = v.peak * Math.pow(1 - dv / v.radius, 1.6);
      if (dv < v.crater) cone -= (v.crater - dv) * 1.6;
    }
    // Islets.
    let isle = 0;
    for (let i = 0; i < WORLD.islands.length; i += 1) {
      const s = WORLD.islands[i];
      const d = dist(x, z, s.x, s.z);
      if (d < s.radius) isle += s.height * (1 - d / s.radius);
    }
    // Rolling hills, two octaves of value noise.
    const hills = 34 * valueNoise(x * 0.0016, z * 0.0016, seed)
      + 14 * valueNoise(x * 0.006, z * 0.006, seed + 7);
    // Coast falloff: main island fades into the sea, islets hold their own ground.
    const dc = Math.sqrt(x * x + z * z);
    const coast = smoothstep(1180, 860, dc);
    let isleMask = 0;
    for (let i = 0; i < WORLD.islands.length; i += 1) {
      const s = WORLD.islands[i];
      isleMask = Math.max(isleMask, smoothstep(s.radius + 90, s.radius * 0.55, dist(x, z, s.x, s.z)));
    }
    const land = Math.max(coast, isleMask);
    let h = (hills + cone + isle) * land - 9 * (1 - land);
    // Crater lake bowl: flat water at 30 m.
    const dl = dist(x, z, WORLD.lake.x, WORLD.lake.z);
    if (dl < WORLD.lake.radius) {
      h = Math.min(h, WORLD.lake.water);
      if (dl < WORLD.lake.radius * 0.86) h = WORLD.lake.water;
    }
    // Grass strip + approach corridor: flat, level ground (a valley the pilot
    // can see and the autopilot can descend through without hitting a ridge).
    const st = WORLD.strip;
    if (Math.abs(x - st.x) < st.length / 2 + 230 && Math.abs(z - st.z) < st.width / 2 + 55) {
      const fx = smoothstep(st.length / 2 + 230, st.length / 2 - 10, Math.abs(x - st.x));
      const fz = smoothstep(st.width / 2 + 55, st.width / 2 - 6, Math.abs(z - st.z));
      h = h * (1 - fx * fz) + st.ground * fx * fz;
    }
    // Village terrace: gently levelled.
    const vg = WORLD.village;
    const dvg = dist(x, z, vg.x, vg.z);
    if (dvg < vg.radius + 40) {
      const f = smoothstep(vg.radius + 40, vg.radius * 0.5, dvg);
      h = h * (1 - f) + vg.ground * f;
    }
    return h;
  };
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

// Colour of one terrain vertex: water, sand, grass, forest, rock, basalt.
function vertexColor(h, x, z, seed) {
  if (h <= 0.5) return h < -3 ? PALETTE.seaDeep : PALETTE.seaShallow;
  const dl = dist(x, z, WORLD.lake.x, WORLD.lake.z);
  if (dl < WORLD.lake.radius * 0.9) return '#2E7FA8';
  if (h < 5) return PALETTE.sand;
  const dv = dist(x, z, WORLD.volcano.x, WORLD.volcano.z);
  if (dv < WORLD.volcano.crater + 60) return PALETTE.crater;
  if (dv < WORLD.volcano.radius * 0.62 && h > 150) return PALETTE.basalt;
  if (h > 210) return PALETTE.rock;
  const forest = valueNoise(x * 0.004 + 40, z * 0.004 - 17, seed + 31) > 0.12;
  if (forest && h < 150) return PALETTE.forest;
  const dry = valueNoise(x * 0.002 - 9, z * 0.002 + 23, seed + 53);
  return dry > 0.25 ? PALETTE.grassDry : PALETTE.grass;
}

export function buildTerrain(seed) {
  const heightAt = buildHeightAt(seed);
  const n = MESH_N;
  const step = MESH_SPAN / n;
  const origin = -MESH_SPAN / 2;
  // Vertex heights and colours, precomputed once (deterministic per seed).
  const verts = [];
  for (let j = 0; j <= n; j += 1) {
    for (let i = 0; i <= n; i += 1) {
      const x = origin + i * step;
      const z = origin + j * step;
      const h = heightAt(x, z);
      const jitter = 0.94 + hash2(i, j, seed + 91) * 0.12;
      verts.push({ x, z, h, color: shade(vertexColor(h, x, z, seed), jitter) });
    }
  }
  const quads = [];
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = verts[j * (n + 1) + i];
      const b = verts[j * (n + 1) + i + 1];
      const c = verts[(j + 1) * (n + 1) + i + 1];
      const d = verts[(j + 1) * (n + 1) + i];
      // Water quads sit flat at the water level so the sea reads as a plane.
      const water = a.h <= 0.5 && b.h <= 0.5 && c.h <= 0.5 && d.h <= 0.5;
      const cy = (a.h + b.h + c.h + d.h) / 4;
      quads.push({
        pts: [a, b, c, d],
        cx: (a.x + b.x + c.x + d.x) / 4,
        cy,
        cz: (a.z + b.z + c.z + d.z) / 4,
        color: a.color,
        water,
      });
    }
  }
  return {
    heightAt,
    quads,
    // Water level at a point: 0 = sea, 30 = crater lake, null = dry land.
    waterLevelAt(x, z) {
      const dl = dist(x, z, WORLD.lake.x, WORLD.lake.z);
      if (dl < WORLD.lake.radius * 0.9) return WORLD.lake.water;
      if (heightAt(x, z) < 0) return 0;
      return null;
    },
    isWater(x, z) {
      return this.waterLevelAt(x, z) !== null;
    },
    onStrip(x, z) {
      // The grass beside the asphalt is flat and landable (6 m margin);
      // the centreline bonus still needs |z - 430| < 9.
      const st = WORLD.strip;
      return Math.abs(x - st.x) < st.length / 2 + 6 && Math.abs(z - st.z) < st.width / 2 + 6;
    },
    nearVillage(x, z, radius) {
      return dist(x, z, WORLD.village.x, WORLD.village.z) < radius;
    },
  };
}
