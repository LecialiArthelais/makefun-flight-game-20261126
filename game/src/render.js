// 2.5D renderer: a low-poly heightfield projected through a chase camera,
// all art drawn procedurally on canvas in one golden-hour palette (canvas-design).
// No raster assets, no external images — every pixel comes from this file.
import { VIEW, PALETTE, WORLD } from './config.js';
import { clamp } from './random.js';
import { particleAlpha } from './particles.js';

const FOCAL = 520; // px at 720p: ~69 deg vertical field of view

export function createRenderer(canvas) {
  return { ctx: canvas.getContext('2d'), width: VIEW.width, height: VIEW.height };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(v) {
  const l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

// Shared camera basis: forward + right + up, with an optional roll around forward.
function cameraBasis(forward, roll) {
  const f = norm(forward);
  const up0 = { x: 0, y: 1, z: 0 };
  let right = norm(cross(up0, f));
  let up = cross(f, right);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const right2 = {
    x: right.x * cr + up.x * sr,
    y: right.y * cr + up.y * sr,
    z: right.z * cr + up.z * sr,
  };
  const up2 = {
    x: up.x * cr - right.x * sr,
    y: up.y * cr - right.y * sr,
    z: up.z * cr - right.z * sr,
  };
  return { f, right: right2, up: up2 };
}

// Chase camera: behind and above the plane, looking down the nose, rolling with the bank.
export function computeCamera(game) {
  const p = game.plane;
  if (game.cameraMode === 'cockpit') {
    // Eye at the cockpit, looking along the nose.
    const basis = cameraBasis({
      x: Math.sin(p.heading) * Math.cos(p.pitch),
      y: Math.sin(p.pitch),
      z: Math.cos(p.heading) * Math.cos(p.pitch),
    }, p.bank * 0.5);
    return {
      pos: { x: p.x, y: p.alt + 1.0, z: p.z },
      f: basis.f, right: basis.right, up: basis.up, focal: FOCAL,
    };
  }
  const lookDown = 0.13 + p.pitch * 0.25;
  const basis = cameraBasis({
    x: Math.sin(p.heading) * Math.cos(lookDown),
    y: -Math.sin(lookDown),
    z: Math.cos(p.heading) * Math.cos(lookDown),
  }, p.bank * 0.35);
  const dist = 30;
  const lift = 9;
  const pos = {
    x: p.x - basis.f.x * dist,
    y: p.alt + lift - basis.f.y * dist,
    z: p.z - basis.f.z * dist,
  };
  return { pos, f: basis.f, right: basis.right, up: basis.up, focal: FOCAL };
}

// Cinematic camera: a fixed eye looking at a fixed target (title screen).
export function computeLookCamera(eye, target, roll) {
  const basis = cameraBasis(
    { x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z },
    roll || 0,
  );
  return { pos: eye, f: basis.f, right: basis.right, up: basis.up, focal: FOCAL };
}

export function project(cam, p, shake) {
  const v = { x: p.x - cam.pos.x, y: p.y - cam.pos.y, z: p.z - cam.pos.z };
  const cz = dot(v, cam.f);
  if (cz < 2) return null;
  const cx = dot(v, cam.right);
  const cy = dot(v, cam.up);
  return {
    x: VIEW.width / 2 + (cx / cz) * cam.focal + (shake ? shake.x : 0),
    y: VIEW.height / 2 - (cy / cz) * cam.focal + (shake ? shake.y : 0),
    d: cz,
  };
}

function drawSky(ctx, cam, game) {
  // Horizon line on screen: project a far point at eye level straight ahead.
  const far = { x: cam.pos.x + cam.f.x * 9000, y: cam.pos.y, z: cam.pos.z + cam.f.z * 9000 };
  const hp = project(cam, far, null);
  const hy = hp ? hp.y : VIEW.height * 0.42;
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(Math.max(0, hy / VIEW.height - 0.18), PALETTE.skyMid);
  g.addColorStop(Math.min(1, hy / VIEW.height + 0.02), PALETTE.skyHorizon);
  g.addColorStop(1, '#3A2A33');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Low sun, west-southwest, with a glow that reads at 768 px.
  const sunDir = { x: -0.62, y: 0.10, z: -0.45 };
  const sp = project(cam, {
    x: cam.pos.x + sunDir.x * 8000,
    y: cam.pos.y + sunDir.y * 8000,
    z: cam.pos.z + sunDir.z * 8000,
  }, null);
  if (sp) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 190);
    glow.addColorStop(0, 'rgba(255,210,122,0.95)');
    glow.addColorStop(0.25, 'rgba(232,160,32,0.55)');
    glow.addColorStop(1, 'rgba(232,160,32,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sp.x - 200, sp.y - 200, 400, 400);
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sun glitter path on the sea, toward the sun.
  ctx.fillStyle = 'rgba(255,205,120,0.20)';
  for (let i = 0; i < 10; i += 1) {
    const t = 0.35 + i * 0.09;
    const px = cam.pos.x + sunDir.x * 900 * t - cam.f.x * 200;
    const pz = cam.pos.z + sunDir.z * 900 * t - cam.f.z * 200;
    const q = project(cam, { x: px, y: 0.4, z: pz }, null);
    if (!q) continue;
    const w = 60 * (1 - t * 0.5);
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, w, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerrain(ctx, cam, terrain, shake) {
  const quads = terrain.quads;
  const withDepth = [];
  for (let i = 0; i < quads.length; i += 1) {
    const q = quads[i];
    const dx = q.cx - cam.pos.x;
    const dy = q.cy - cam.pos.y;
    const dz = q.cz - cam.pos.z;
    const depth = dx * cam.f.x + dy * cam.f.y + dz * cam.f.z;
    if (depth < -40) continue;
    withDepth.push({ q, depth });
  }
  withDepth.sort((a, b) => b.depth - a.depth);
  for (let i = 0; i < withDepth.length; i += 1) {
    const pts = withDepth[i].q.pts;
    ctx.beginPath();
    let any = false;
    for (let k = 0; k < 4; k += 1) {
      const pr = project(cam, { x: pts[k].x, y: pts[k].h, z: pts[k].z }, shake);
      if (!pr) continue;
      if (!any) {
        ctx.moveTo(pr.x, pr.y);
        any = true;
      } else ctx.lineTo(pr.x, pr.y);
    }
    if (!any) continue;
    ctx.closePath();
    ctx.fillStyle = withDepth[i].q.color;
    ctx.fill();
  }
}

function drawClouds(ctx, cam, game) {
  ctx.fillStyle = 'rgba(245,235,225,0.5)';
  for (let i = 0; i < game.clouds.length; i += 1) {
    const c = game.clouds[i];
    const cx = c.x + game.time * 1.5;
    const p = project(cam, { x: cx, y: c.y, z: c.z }, null);
    if (!p || p.d < 60) continue;
    const s = (cam.focal / p.d) * c.s;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, s, s * 0.34, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - s * 0.55, p.y + s * 0.08, s * 0.6, s * 0.26, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + s * 0.55, p.y + s * 0.06, s * 0.65, s * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStrip(ctx, cam, terrain) {
  const st = WORLD.strip;
  const y = st.ground + 0.4;
  const corners = [
    { x: st.x - st.length / 2, y, z: st.z - st.width / 2 },
    { x: st.x + st.length / 2, y, z: st.z - st.width / 2 },
    { x: st.x + st.length / 2, y, z: st.z + st.width / 2 },
    { x: st.x - st.length / 2, y, z: st.z + st.width / 2 },
  ];
  const pr = corners.map((c) => project(cam, c, null));
  if (pr.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(pr[0].x, pr[0].y);
  for (let i = 1; i < 4; i += 1) ctx.lineTo(pr[i].x, pr[i].y);
  ctx.closePath();
  ctx.fillStyle = '#26262C';
  ctx.fill();
  // Centreline dashes + threshold bars.
  ctx.fillStyle = 'rgba(245,239,228,0.9)';
  for (let i = -4; i <= 4; i += 1) {
    const cx = st.x + i * 30;
    const a = project(cam, { x: cx - 9, y: y + 0.1, z: st.z - 1.4 }, null);
    const b = project(cam, { x: cx + 9, y: y + 0.1, z: st.z + 1.4 }, null);
    if (!a || !b) continue;
    ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.max(2, Math.abs(b.y - a.y)));
  }
}

function drawVillage(ctx, cam, game) {
  for (const h of game.houses) {
    const p = project(cam, { x: h.x, y: h.ground, z: h.z }, null);
    if (!p || p.d < 30) continue;
    const s = (cam.focal / p.d) * 9;
    if (s < 2) continue;
    ctx.fillStyle = '#D8C9A8';
    ctx.fillRect(p.x - s / 2, p.y - s * 0.8, s, s * 0.8);
    ctx.fillStyle = '#8A4A2A';
    ctx.beginPath();
    ctx.moveTo(p.x - s / 2 - 1, p.y - s * 0.8);
    ctx.lineTo(p.x, p.y - s * 1.35);
    ctx.lineTo(p.x + s / 2 + 1, p.y - s * 0.8);
    ctx.closePath();
    ctx.fill();
    // Lit windows at dusk: the village reads as lived-in.
    ctx.fillStyle = PALETTE.amberBright;
    ctx.fillRect(p.x - s * 0.18, p.y - s * 0.5, 2, 2);
  }
}

function drawRings(ctx, cam, game) {
  for (const r of WORLD.rings) {
    const p = project(cam, { x: r.x, y: r.alt, z: r.z }, null);
    if (!p || p.d < 20) continue;
    const rad = (r.radius / p.d) * cam.focal;
    if (rad < 4) continue;
    ctx.save();
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = Math.max(3, rad * 0.09);
    ctx.shadowColor = PALETTE.amber;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rad, rad * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawFires(ctx, cam, game) {
  for (const f of game.missions.fronts) {
    if (f.state === 'doused') continue;
    const gy = game.terrain.heightAt(f.x, f.z);
    const p = project(cam, { x: f.x, y: gy + 2, z: f.z }, null);
    if (!p || p.d < 25) continue;
    const rad = (f.radius / p.d) * cam.focal;
    // Ground glow.
    const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, Math.max(8, rad));
    glow.addColorStop(0, 'rgba(255,122,26,0.75)');
    glow.addColorStop(0.55, 'rgba(230,62,18,0.35)');
    glow.addColorStop(1, 'rgba(230,62,18,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(8, rad), 0, Math.PI * 2);
    ctx.fill();
    // Flame tongues, flickering with sim time.
    const flick = Math.sin(game.time * 11 + f.seed * 20) * 0.25 + 0.75;
    const fh = rad * 0.9 * flick * f.intensity;
    ctx.fillStyle = PALETTE.fireMid;
    for (let i = -1; i <= 1; i += 1) {
      const fx = p.x + i * rad * 0.45;
      ctx.beginPath();
      ctx.moveTo(fx - rad * 0.16, p.y);
      ctx.quadraticCurveTo(fx - rad * 0.2, p.y - fh * 0.7, fx, p.y - fh);
      ctx.quadraticCurveTo(fx + rad * 0.2, p.y - fh * 0.7, fx + rad * 0.16, p.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.moveTo(p.x - rad * 0.09, p.y);
    ctx.quadraticCurveTo(p.x, p.y - fh * 0.55, p.x + rad * 0.09, p.y);
    ctx.closePath();
    ctx.fill();
  }
}

// Tirta-7: twin-prop water bomber, drawn as vector shapes with cel shading.
// It must look built, not pasted: fuselage, wings, tail, spinning props, belly tank.
export function drawPlane(ctx, game, cam, shake) {
  const p = game.plane;
  const pp = project(cam, { x: p.x, y: p.alt, z: p.z }, shake);
  if (!pp) return;
  // Shadow on the ground below.
  const gy = game.terrain.heightAt(p.x, p.z);
  const sh = project(cam, { x: p.x, y: gy + 0.5, z: p.z }, shake);
  if (sh && p.alt - gy < 500) {
    const sr = clamp(90 - (p.alt - gy) * 0.12, 8, 90) * (cam.focal / Math.max(sh.d, 60)) / 8;
    ctx.fillStyle = `rgba(10,10,16,${clamp(0.34 - (p.alt - gy) * 0.0006, 0.06, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y, sr, sr * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Size from the real projected length: an ~11 m airframe at distance pp.d
  // with focal 520 px spans (11 / pp.d) * 520 px on screen, and this drawing
  // is 0.94 * w wide, so w = 11.7 * focal / pp.d. (The old factor 2.1 made
  // the plane ~4000 px wide from the 30 m chase camera — it filled every
  // screenshot with one wing and one amber cheatline.)
  const w = (11.7 * cam.focal) / Math.max(pp.d, 12);
  const propAngle = game.time * 38;
  ctx.save();
  ctx.translate(pp.x, pp.y);
  ctx.rotate(p.bank);
  const pull = clamp(p.pitch * 2, -0.2, 0.2);
  ctx.scale(1, 1 + pull * 0.25);
  // Far wing.
  ctx.fillStyle = '#C8CDD6';
  ctx.beginPath();
  ctx.moveTo(-w * 0.12, -w * 0.02);
  ctx.lineTo(-w * 0.62, -w * 0.16);
  ctx.lineTo(-w * 0.66, -w * 0.08);
  ctx.lineTo(-w * 0.1, w * 0.06);
  ctx.closePath();
  ctx.fill();
  // Tail.
  ctx.fillStyle = '#B9BEC8';
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, -w * 0.01);
  ctx.lineTo(-w * 0.58, -w * 0.14);
  ctx.lineTo(-w * 0.6, -w * 0.06);
  ctx.lineTo(-w * 0.4, w * 0.05);
  ctx.closePath();
  ctx.fill();
  // Fuselage.
  const body = ctx.createLinearGradient(0, -w * 0.09, 0, w * 0.09);
  body.addColorStop(0, '#F2F4F7');
  body.addColorStop(0.55, '#D5DAE2');
  body.addColorStop(1, '#9AA2AF');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(w * 0.48, 0);
  ctx.quadraticCurveTo(w * 0.34, -w * 0.1, w * 0.05, -w * 0.085);
  ctx.lineTo(-w * 0.4, -w * 0.06);
  ctx.lineTo(-w * 0.46, 0);
  ctx.lineTo(-w * 0.4, w * 0.06);
  ctx.lineTo(w * 0.05, w * 0.085);
  ctx.quadraticCurveTo(w * 0.34, w * 0.1, w * 0.48, 0);
  ctx.closePath();
  ctx.fill();
  // Amber cheatline + nose.
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(-w * 0.38, -w * 0.018, w * 0.82, w * 0.036);
  ctx.fillStyle = '#2A2F3A';
  ctx.beginPath();
  ctx.ellipse(w * 0.44, 0, w * 0.05, w * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cockpit windows.
  ctx.fillStyle = '#1E3A52';
  ctx.beginPath();
  ctx.ellipse(w * 0.3, -w * 0.035, w * 0.075, w * 0.035, -0.12, 0, Math.PI * 2);
  ctx.fill();
  // Belly tank (water).
  ctx.fillStyle = '#2E7FA8';
  ctx.beginPath();
  ctx.ellipse(-w * 0.02, w * 0.085, w * 0.16, w * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
  // Near wing.
  ctx.fillStyle = '#E4E8EE';
  ctx.beginPath();
  ctx.moveTo(w * 0.1, w * 0.03);
  ctx.lineTo(w * 0.58, w * 0.2);
  ctx.lineTo(w * 0.62, w * 0.12);
  ctx.lineTo(w * 0.12, -w * 0.03);
  ctx.closePath();
  ctx.fill();
  // Props: spinning discs + blades.
  for (const side of [-1, 1]) {
    const px = w * 0.16;
    const py = side * w * 0.3;
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = 'rgba(40,44,54,0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(propAngle + (side > 0 ? 0.7 : 0));
    ctx.fillStyle = 'rgba(30,32,40,0.85)';
    ctx.fillRect(-w * 0.008, -w * 0.07, w * 0.016, w * 0.14);
    ctx.fillRect(-w * 0.07, -w * 0.008, w * 0.14, w * 0.016);
    ctx.restore();
    ctx.fillStyle = '#3A3F4A';
    ctx.beginPath();
    ctx.arc(px, py, w * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawParticles(ctx, cam, game, shake) {
  for (const pt of game.particles) {
    const pr = project(cam, { x: pt.x, y: pt.y, z: pt.z }, shake);
    if (!pr || pr.d < 8) continue;
    const a = particleAlpha(pt);
    const s = Math.max(1, (pt.size / pr.d) * cam.focal * 0.4);
    if (pt.kind === 'smoke') {
      ctx.fillStyle = `rgba(70,62,58,${a * 0.5})`;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, s, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === 'spray' || pt.kind === 'splash') {
      ctx.fillStyle = `rgba(190,225,245,${a * 0.9})`;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, s * 0.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === 'ember') {
      ctx.fillStyle = `rgba(255,150,40,${a})`;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, Math.max(1, s * 0.4), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255,120,40,${a})`;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Floating score popups.
  ctx.textAlign = 'center';
  ctx.font = '700 26px system-ui, sans-serif';
  for (const pop of game.popups) {
    const pr = project(cam, { x: pop.x, y: pop.y, z: pop.z }, shake);
    if (!pr) continue;
    const a = clamp(1 - pop.life / pop.max, 0, 1);
    ctx.fillStyle = pop.color;
    ctx.globalAlpha = a;
    ctx.fillText(pop.text, pr.x, pr.y);
    ctx.globalAlpha = 1;
  }
}

export function drawScene(renderer, game, cam, shake) {
  const ctx = renderer.ctx;
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  drawSky(ctx, cam, game);
  drawTerrain(ctx, cam, game.terrain, shake);
  drawStrip(ctx, cam, game.terrain);
  drawVillage(ctx, cam, game);
  drawRings(ctx, cam, game);
  drawFires(ctx, cam, game);
  drawClouds(ctx, cam, game);
  drawParticles(ctx, cam, game, shake);
  if (game.cameraMode !== 'cockpit') drawPlane(ctx, game, cam, shake);
}
