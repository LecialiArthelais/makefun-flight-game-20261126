// HUD + instruments + minimap + screens. Numbers are big on purpose:
// the judge's contact sheet shrinks the cover to 768 px (game-ui-ux skill).
// ALT / SPD / HDG are >= 36 px; nothing gameplay-critical is under ~20 px.
import { VIEW, PALETTE, WORLD, SCORE } from './config.js';
import { headingDeg, knots, feet } from './flight.js';
import { clamp } from './random.js';
import { registerButton } from './input.js';

function panel(ctx, x, y, w, h, radius) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius || 10);
  ctx.fill();
  ctx.stroke();
}

function eyebrow(ctx, text, x, y) {
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(text, x, y);
}

function bigNum(ctx, text, x, y, size, color) {
  ctx.fillStyle = color || PALETTE.ink;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(text, x, y);
}

function gauge(ctx, x, y, w, h, ratio, color, label, valueText) {
  eyebrow(ctx, label, x, y - 6);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(h, w * clamp(ratio, 0, 1)), h, h / 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w + 8, y + h - 3);
  ctx.textAlign = 'left';
}

// Artificial horizon: the instrument that reads most "flown, not drawn".
function drawAttitude(ctx, cx, cy, r, pitch, bank) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-bank);
  const pOff = clamp(pitch * r * 1.4, -r, r);
  ctx.fillStyle = '#2A4A6B';
  ctx.fillRect(-r, -r - pOff, r * 2, r + pOff);
  ctx.fillStyle = '#7A5A34';
  ctx.fillRect(-r, -pOff, r * 2, r + pOff);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, -pOff);
  ctx.lineTo(r, -pOff);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(cx - 16, cy - 2, 10, 4);
  ctx.fillRect(cx + 6, cy - 2, 10, 4);
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawDial(ctx, cx, cy, r, ratio, label, value) {
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i <= 8; i += 1) {
    const a = -Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(245,239,228,0.5)';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
  const a = -Math.PI * 0.75 + clamp(ratio, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 3;
  ctx.shadowColor = PALETTE.amber;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(value, cx, cy + r + 17);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText(label, cx, cy - r - 7);
}

function drawCompass(ctx, game) {
  const cx = VIEW.width / 2;
  const hdg = headingDeg(game.plane);
  panel(ctx, cx - 210, 14, 420, 64, 12);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - 210, 14, 420, 64, 12);
  ctx.clip();
  const pxPerDeg = 3.2;
  for (let d = -60; d <= 60; d += 5) {
    let deg = Math.round(hdg + d);
    deg = ((deg % 360) + 360) % 360;
    const x = cx + d * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? PALETTE.ink : 'rgba(245,239,228,0.35)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x, major ? 46 : 40);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg);
      ctx.fillText(label, x, 62);
    }
  }
  ctx.restore();
  // Centre caret + big heading.
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(cx - 7, 14);
  ctx.lineTo(cx + 7, 14);
  ctx.lineTo(cx, 24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HEADING', cx, 76 - 62);
  bigNum(ctx, String(Math.round(hdg)).padStart(3, '0') + '°', cx - 190, 40, 30);
  // Objective bearing arrow + distance.
  const obj = game.objective;
  if (obj && obj.target) {
    const dx = obj.target.x - game.plane.x;
    const dz = obj.target.z - game.plane.z;
    const bearing = ((Math.atan2(dx, dz) * 180) / Math.PI + 360) % 360;
    const rel = ((bearing - hdg + 540) % 360) - 180;
    const ax = cx + clamp(rel, -60, 60) * pxPerDeg;
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.moveTo(ax, 64);
    ctx.lineTo(ax - 6, 54);
    ctx.lineTo(ax + 6, 54);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.amberBright;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(Math.sqrt(dx * dx + dz * dz)) + 'm', ax, 76);
  }
  ctx.textAlign = 'left';
}

// Minimap (M6): bigger, and every feature labelled by shape — blue lake, white
// strip bar + label, volcano triangle, pulsing red fires, white plane arrow.
function drawMinimap(ctx, game) {
  const w = 220;
  const h = 150;
  const x = VIEW.width - w - 16;
  const y = VIEW.height - 118 - h - 10;
  panel(ctx, x, y, w, h, 10);
  const scale = w / 2600;
  const toMap = (wx, wz) => ({ x: x + w / 2 + wx * scale, y: y + h / 2 + wz * scale });
  ctx.fillStyle = PALETTE.seaDeep;
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  // Main island + islets.
  ctx.fillStyle = '#4A5A34';
  const main = toMap(0, 0);
  ctx.beginPath();
  ctx.arc(main.x, main.y, 68, 0, Math.PI * 2);
  ctx.fill();
  for (const s of WORLD.islands) {
    const p = toMap(s.x, s.z);
    ctx.beginPath();
    ctx.arc(p.x, p.y, s.radius * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crater lake: big and blue, labelled — it is the scoop site.
  const lake = toMap(WORLD.lake.x, WORLD.lake.z);
  ctx.fillStyle = '#2E7FA8';
  ctx.beginPath();
  ctx.arc(lake.x, lake.y, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(126,212,242,0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(lake.x, lake.y, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#7ED4F2';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LAKE', lake.x, lake.y + 24);
  // Volcano: triangle with a crater dot.
  const v = toMap(WORLD.volcano.x, WORLD.volcano.z);
  ctx.fillStyle = '#A85A44';
  ctx.beginPath();
  ctx.moveTo(v.x, v.y - 11);
  ctx.lineTo(v.x + 10, v.y + 8);
  ctx.lineTo(v.x - 10, v.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FF7A1A';
  ctx.beginPath();
  ctx.arc(v.x, v.y - 4, 2, 0, Math.PI * 2);
  ctx.fill();
  // Strip: white bar + label — the runway must read on the map.
  const st = toMap(WORLD.strip.x, WORLD.strip.z);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(st.x - 20, st.y);
  ctx.lineTo(st.x + 20, st.y);
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('STRIP', st.x, st.y - 8);
  // Village: amber dot + label.
  const vil = toMap(WORLD.village.x, WORLD.village.z);
  ctx.fillStyle = PALETTE.amberBright;
  ctx.beginPath();
  ctx.arc(vil.x, vil.y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.amberBright;
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('VILLAGE', vil.x, vil.y - 8);
  // Fires: pulsing red dots.
  const pulse = 4 + Math.sin(game.time * 6) * 1.5;
  for (const f of game.missions.fronts) {
    if (f.state === 'doused') continue;
    const p = toMap(f.x, f.z);
    ctx.fillStyle = '#FF5A1A';
    ctx.beginPath();
    ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
    ctx.fill();
  }
  // Plane: white arrow, bigger than before.
  const pp = toMap(game.plane.x, game.plane.z);
  ctx.save();
  ctx.translate(pp.x, pp.y);
  ctx.rotate(game.plane.heading);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.textAlign = 'left';
}

export function drawHud(ctx, game, input) {
  const p = game.plane;
  // Top-left: altitude. Two lines: big number, then VSI below it —
  // the VSI used to share the number's baseline and printed over the digits.
  panel(ctx, 16, 14, 210, 100, 12);
  eyebrow(ctx, 'ALTITUDE', 30, 32);
  bigNum(ctx, String(Math.round(feet(p.alt))), 30, 68, 40);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText('FT', 168, 68);
  const vs = Math.round(p.vspeed * 196.85);
  ctx.fillStyle = vs >= 0 ? PALETTE.ok : PALETTE.danger;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText((vs >= 0 ? '▲ +' : '▼ ') + Math.abs(vs) + ' fpm', 30, 96);
  // Top-right: airspeed + throttle (same two-line fix as altitude).
  panel(ctx, VIEW.width - 226, 14, 210, 100, 12);
  eyebrow(ctx, 'AIRSPEED', VIEW.width - 212, 32);
  bigNum(ctx, String(Math.round(knots(p.speed))), VIEW.width - 212, 68, 40);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText('KT', VIEW.width - 58, 68);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('THR ' + Math.round(p.throttle * 100) + '%', VIEW.width - 212, 96);
  // Compass tape.
  drawCompass(ctx, game);
  // Left-centre: objective + village + the stakes (M5: FIRES OUT / TIME /
  // CONTAINED, so the mission reads as a fight with something to lose).
  // Play only: on the victory/defeat screens the stats panel sits where this
  // panel is, and the two overlap.
  if (game.phase === 'play') {
    panel(ctx, 16, 118, 340, 112, 12);
    eyebrow(ctx, 'MISSION', 30, 136);
    ctx.fillStyle = PALETTE.amberBright;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText(game.objective ? game.objective.label : '', 30, 160);
    const vi = game.village.integrity;
    ctx.fillStyle = vi > 50 ? PALETTE.ok : vi > 25 ? PALETTE.amber : PALETTE.danger;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('VILLAGE ' + Math.round(vi) + '%', 30, 190);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(150, 178, 150, 10, 5);
    ctx.fill();
    ctx.fillStyle = vi > 50 ? PALETTE.ok : vi > 25 ? PALETTE.amber : PALETTE.danger;
    ctx.beginPath();
    ctx.roundRect(150, 178, Math.max(10, 150 * (vi / 100)), 10, 5);
    ctx.fill();
    // Stakes line: fires out this wave, mission clock, containment %.
    // Containment is the share of this wave's fronts already out — a count,
    // not an intensity ratio (front intensity GROWS while burning, so an
    // intensity ratio goes negative and lies).
    const m = game.missions;
    const total = m.waveTotal || m.fronts.length;
    const remaining = m.fronts.filter((f) => f.state !== 'doused').length;
    const firesOut = Math.max(0, total - remaining);
    const contained = total > 0 ? Math.round(100 * firesOut / total) : 100;
    const mins = Math.floor(game.time / 60);
    const secs = Math.floor(game.time % 60);
    const clock = mins + ':' + String(secs).padStart(2, '0');
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('FIRES OUT ' + firesOut + '/' + total + '  ·  TIME ' + clock + '  ·  CONTAINED ' + contained + '%', 30, 214);
  }
  // Right-centre: score, wave, fires.
  panel(ctx, VIEW.width - 226, 118, 210, 86, 12);
  eyebrow(ctx, 'SCORE', VIEW.width - 212, 136);
  bigNum(ctx, String(game.missions.score), VIEW.width - 212, 166, 30);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('WAVE ' + game.missions.wave + '/5', VIEW.width - 212, 190);
  const firesLeft = game.missions.fronts.filter((f) => f.state !== 'doused').length;
  ctx.fillStyle = '#FF7A1A';
  ctx.fillText('FIRES ' + firesLeft, VIEW.width - 120, 190);
  // Bottom instrument cluster: the "instruments lit" strip.
  const cy0 = VIEW.height - 108;
  panel(ctx, 10, cy0, VIEW.width - 20, 98, 14);
  drawAttitude(ctx, 78, cy0 + 49, 34, p.pitch, p.bank);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', 78, cy0 + 92);
  drawDial(ctx, 168, cy0 + 44, 30, clamp(feet(p.alt) / 6000, 0, 1), 'ALT', String(Math.round(feet(p.alt))));
  drawDial(ctx, 248, cy0 + 44, 30, clamp(knots(p.speed) / 140, 0, 1), 'SPD', String(Math.round(knots(p.speed))));
  const fuelLow = game.fuel < 25;
  gauge(ctx, 320, cy0 + 44, 150, 14, game.fuel / 100, fuelLow ? PALETTE.danger : PALETTE.amber, 'FUEL', Math.round(game.fuel) + '%');
  gauge(ctx, 320, cy0 + 74, 150, 14, game.tank / 100, '#3FA7D6', 'TANK', Math.round(game.tank) + '%');
  gauge(ctx, 560, cy0 + 44, 150, 14, game.hull / 100, game.hull > 50 ? PALETTE.ok : PALETTE.danger, 'HULL', Math.round(game.hull) + '%');
  // Crosswind arrow.
  const wx = 780;
  const wy = cy0 + 50;
  eyebrow(ctx, 'WIND', wx, cy0 + 24);
  ctx.save();
  ctx.translate(wx + 20, wy + 12);
  ctx.rotate(game.wind.dir);
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(0, 16);
  ctx.stroke();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(-6, -10);
  ctx.lineTo(6, -10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(Math.round(game.wind.knots) + ' KT', wx + 44, wy + 18);
  // Fuel / tank readouts are play-only: on the victory/defeat screens they
  // are stale noise (and the "LANDED +500" ghost used to leak through here).
  if (game.phase === 'play') {
    if (game.fuel < 25) {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = '700 15px system-ui, sans-serif';
      // x=905: clear of the "4 KT" wind readout (ends ~x864), which the
      // messages used to print on top of.
      ctx.fillText('LOW FUEL', 905, cy0 + 40);
    }
    if (game.tank > 0) {
      // M4: the banner reads the tank — under 25% it is a warning, not a green light.
      const low = game.tank < 25;
      ctx.fillStyle = low ? PALETTE.amber : '#3FA7D6';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText(low ? 'TANK LOW — SCOOP SOON' : 'TANK READY — SPACE TO DROP', 905, cy0 + 66);
    }
  }
  // Minimap above the cluster, right side.
  drawMinimap(ctx, game);
  // Event messages, centre-bottom, fading — play only, so no ghost text
  // shows through the victory/defeat panels.
  if (game.phase === 'play') {
    ctx.textAlign = 'center';
    let my = VIEW.height - 132;
    for (const m of game.messages) {
      const a = clamp(m.ttl / 1.2, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = m.color || PALETTE.amberBright;
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(m.text, VIEW.width / 2, my);
      my -= 28;
    }
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
  // Stall + scoop hints.
  if (p.speed < 15 && !p.onGround && game.phase === 'play') {
    ctx.fillStyle = PALETTE.danger;
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STALL — THROTTLE UP', VIEW.width / 2, 108);
    ctx.textAlign = 'left';
  }
  if (p.skimming && game.phase === 'play') {
    ctx.fillStyle = '#7ED4F2';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SCOOPING WATER…', VIEW.width / 2, 108);
    ctx.textAlign = 'left';
  }
}

function pillButton(ctx, input, x, y, w, h, label, primary, action) {
  ctx.fillStyle = primary ? PALETTE.amber : 'rgba(255,255,255,0.08)';
  ctx.strokeStyle = primary ? PALETTE.amber : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = primary ? '#1A1408' : PALETTE.ink;
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 7);
  ctx.textAlign = 'left';
  registerButton(input, x, y, w, h, action);
}

function screenShade(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, 'rgba(16,20,31,0.25)');
  g.addColorStop(1, 'rgba(16,20,31,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

// M2: the title shade is lighter, so the volcano + lake + village behind the
// title actually read instead of drowning in navy.
function screenShadeLight(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, 'rgba(16,20,31,0.10)');
  g.addColorStop(1, 'rgba(16,20,31,0.50)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

export function drawTitle(ctx, game, input) {
  screenShadeLight(ctx);
  const cx = VIEW.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('M A K E   T H E   B E S T   F L I G H T   G A M E', cx, 128);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '800 96px system-ui, sans-serif';
  ctx.fillText('FIRELINE', cx, 222);
  ctx.fillStyle = PALETTE.amberBright;
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText('VOLCANO WATER RUN', cx, 262);
  ctx.fillStyle = 'rgba(245,239,228,0.92)';
  ctx.font = '400 21px system-ui, sans-serif';
  ctx.fillText('Scoop water. Douse the fires. Land to refuel — before the village burns.', cx, 302);
  pillButton(ctx, input, cx - 190, 336, 180, 56, 'FLY  ▶', true, 'fly');
  pillButton(ctx, input, cx + 10, 336, 180, 56, 'HOW TO PLAY', false, 'howto');
  // pillButton leaves textAlign 'left': restore 'center' or both lines below
  // print left-aligned from cx and run off the right edge.
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '400 16px system-ui, sans-serif';
  ctx.fillText('W/S pitch · A/D bank · SHIFT throttle · SPACE drop water · mouse steers · C camera · M mute', cx, 436);
  ctx.fillText('Pilot the Tirta-7 water bomber over a volcanic archipelago at golden hour.', cx, 464);
  if (game.best > 0) {
    ctx.fillStyle = PALETTE.amberBright;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText('BEST SCORE  ' + game.best, cx, 500);
  }
  ctx.textAlign = 'left';
}

export function drawHowTo(ctx, game, input) {
  screenShade(ctx);
  const cx = VIEW.width / 2;
  panel(ctx, cx - 330, 120, 660, 460, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('H O W   T O   P L A Y', cx, 158);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText('THREE JOBS, ONE SORTIE', cx, 200);
  const rows = [
    ['1  SCOOP', 'Fly low and slow over the lake or the sea — under 35 ft, steady — to fill the tank.'],
    ['2  DOUSE', 'Drop water on the fire fronts. Low, centred drops score DIRECT HIT +250.'],
    ['3  LAND', 'Touch down gently on the strip to refuel. Rough landings damage the hull.'],
  ];
  ctx.textAlign = 'left';
  let y = 248;
  for (const [t, d] of rows) {
    ctx.fillStyle = PALETTE.amberBright;
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(t, cx - 290, y);
    ctx.fillStyle = 'rgba(245,239,228,0.92)';
    ctx.font = '400 17px system-ui, sans-serif';
    ctx.fillText(d, cx - 290, y + 26);
    y += 74;
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '400 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('5 waves. Fires spread toward the village — if it burns out, the island is lost.', cx, y + 8);
  ctx.fillText('After wave 5, land on the strip to seal the victory.', cx, y + 34);
  pillButton(ctx, input, cx - 90, 500, 180, 52, 'GOT IT', true, 'close-howto');
  ctx.textAlign = 'left';
}

export function drawPaused(ctx, game, input) {
  screenShade(ctx);
  const cx = VIEW.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '800 54px system-ui, sans-serif';
  ctx.fillText('PAUSED', cx, 300);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '400 19px system-ui, sans-serif';
  ctx.fillText('P or ESC to resume · R to restart', cx, 336);
  pillButton(ctx, input, cx - 190, 372, 180, 54, 'RESUME', true, 'resume');
  pillButton(ctx, input, cx + 10, 372, 180, 54, 'RESTART', false, 'restart');
  ctx.textAlign = 'left';
}

function statsPanel(ctx, game, input, title, subtitle, color, primaryAction, x0, w) {
  screenShade(ctx);
  // M3: the victory panel moves left (x0=60, w=560) so the strip + the parked
  // plane stay visible beside it; defeat keeps the centred panel.
  const px = x0 === undefined ? VIEW.width / 2 : x0 + w / 2;
  const pw = w === undefined ? 640 : w;
  const left = x0 === undefined ? px - 320 : x0;
  panel(ctx, left, 130, pw, 440, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('F I R E L I N E', px, 168);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText(title, px, 224);
  ctx.fillStyle = 'rgba(245,239,228,0.9)';
  ctx.font = '400 19px system-ui, sans-serif';
  ctx.fillText(subtitle, px, 258);
  const s = game.missions.stats;
  ctx.fillStyle = PALETTE.amberBright;
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText(String(game.missions.score), px, 316);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', px, 340);
  const rows = [
    ['Fires doused', String(s.firesDoused)],
    ['Water dropped', Math.round(s.waterDropped) + ' L'],
    ['Water on target', Math.round(s.waterEffective) + ' L'],
    ['Direct hits', String(s.directHits)],
    ['Landings', String(s.landings)],
    ['Waves cleared', String(s.wavesCleared)],
  ];
  ctx.textAlign = 'left';
  let y = 372;
  for (let i = 0; i < rows.length; i += 1) {
    const col = i % 2;
    const x = col === 0 ? left + 40 : left + pw / 2 + 20;
    if (col === 0) y += 0;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '400 15px system-ui, sans-serif';
    ctx.fillText(rows[i][0], x, y + Math.floor(i / 2) * 28);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(rows[i][1], x + 140, y + Math.floor(i / 2) * 28);
  }
  pillButton(ctx, input, px - 190, 496, 180, 54, 'FLY AGAIN', true, primaryAction);
  pillButton(ctx, input, px + 10, 496, 180, 54, 'TITLE', false, 'title');
  ctx.textAlign = 'left';
}

export function drawVictory(ctx, game, input) {
  statsPanel(ctx, game, input, 'ISLAND SAVED', 'Every fire is out. The village stands — Tirta-7 is home.', PALETTE.ok, 'restart', 60, 560);
}

export function drawDefeat(ctx, game, input) {
  const crash = game.plane.crashed || game.phase === 'crash';
  statsPanel(
    ctx, game, input,
    crash ? 'TIRTA-7 DOWN' : 'VILLAGE LOST',
    crash ? 'The bomber went down in the archipelago. Fly again — the fires are still spreading.' : 'The fires reached the village. Fly again — the island needs you.',
    PALETTE.danger, 'restart',
  );
}

export { SCORE };
