// FIRELINE — Volcano Water Run. Boot, fixed-step loop, state machine, ?shot= staging.
// Screens: title | play | paused | victory | defeat (+ howto overlay).
import { VIEW, STEP, BEST_KEY, PLANE, WORLD } from './config.js';
import { createRandom, clamp } from './random.js';
import { buildTerrain } from './terrain.js';
import { createPlane, updateFlight } from './flight.js';
import { spreadFire, douseFire, firesRemaining, villageOf } from './fire.js';
import { createMissions, nextObjective, scoreDrop, scoreLanding, checkVictory, checkLandingVictory, crosswindFor } from './missions.js';
import { createParticles, spawnParticles, updateParticles, createPopups, spawnPopup, updatePopups, createShake, addTrauma, shakeOffset } from './particles.js';
import { createInput, pollInput, wasPressed, clearPressed, clickButton } from './input.js';
import { createAudio, startAudio, setMuted, updateAudio, playSplash, playDrop, playChime, playAlarm, playThud, playBoom, playStinger, duckMusic } from './audio.js';
import { createRenderer, computeCamera, computeLookCamera, drawScene } from './render.js';
import { drawHud, drawTitle, drawHowTo, drawPaused, drawVictory, drawDefeat } from './hud.js';
import { stageShot, autopilotInput } from './shots.js';

export function createGame(seed) {
  const rng = createRandom(seed);
  const terrain = buildTerrain(seed);
  const game = {
    seed,
    rng,
    terrain,
    time: 0,
    phase: 'title', // title | play | paused | victory | defeat
    howto: false,
    plane: createPlane(),
    fuel: 100,
    tank: 0,
    hull: 100,
    village: villageOf(1),
    wind: crosswindFor(1, rng),
    missions: createMissions(rng, terrain),
    particles: createParticles(),
    popups: createPopups(),
    messages: [],
    shake: createShake(),
    hitStopT: 0,
    cameraMode: 'chase',
    objective: null,
    best: 0,
    autopilot: null,
    lastDirectHitAt: -1,
    victoryAt: -1,
    crashT: 0,
    lowFuelWarned: false,
    dropBurst: false,
    scoopSoundT: 0,
    clouds: [],
    houses: [],
    titleHeading: null,
    reduceShake: false,
    scooping: false,
  };
  // Clouds: seeded puffs drifting with the wind.
  for (let i = 0; i < 11; i += 1) {
    game.clouds.push({
      x: (rng() - 0.5) * 2200,
      y: 340 + rng() * 180,
      z: (rng() - 0.5) * 2200,
      s: 60 + rng() * 90,
    });
  }
  // Village houses around the terrace.
  for (let i = 0; i < 8; i += 1) {
    const a = rng() * Math.PI * 2;
    const r = 18 + rng() * 62;
    const hx = WORLD.village.x + Math.cos(a) * r;
    const hz = WORLD.village.z + Math.sin(a) * r;
    game.houses.push({ x: hx, z: hz, ground: terrain.heightAt(hx, hz) });
  }
  try {
    game.best = Number(window.localStorage.getItem(BEST_KEY) || 0) || 0;
  } catch (err) {
    game.best = 0;
  }
  game.objective = nextObjective(game);
  return game;
}

export function resetGame(game) {
  const seed = game.seed;
  const fresh = createGame(seed);
  for (const key of Object.keys(fresh)) game[key] = fresh[key];
}

function pushMessage(game, text, color) {
  game.messages.push({ text, ttl: 2.6, color: color || '#FFB92E' });
  if (game.messages.length > 3) game.messages.shift();
}

// One fixed step of the simulation. `input` is null in staged (autopilot) runs.
export function stepGame(game, input, dt) {
  game.time += dt;
  if (game.phase === 'title') {
    // Ambient world behind the title: fires spread, smoke rises, clouds drift.
    spreadFire(game.missions.fronts, dt, game.missions.wave, game.rng, game.village);
    updateParticles(game.particles, dt);
    updatePopups(game.popups, dt);
    return;
  }
  if (game.phase !== 'play') return;
  // Hit-stop freezes the sim for a beat after a direct hit (game-feel, medium tier).
  if (game.hitStopT > 0) {
    game.hitStopT -= dt;
    return;
  }
  const events = [];
  let ap = null;
  if (game.autopilot) {
    ap = autopilotInput(game, game.autopilot);
  } else if (input) {
    pollInput(input, dt);
  }
  const ctrl = game.autopilot
    ? { pitch: ap.pitch, bank: ap.bank, throttleDelta: ap.throttleDelta }
    : { pitch: input.pitch, bank: input.bank, throttleDelta: input.throttleDelta };
  updateFlight(game.plane, ctrl, game.terrain, game.wind, dt, events);
  // Fuel burns with throttle; empty tanks glide, they do not fall out of the sky.
  game.fuel = clamp(game.fuel - (0.12 + game.plane.throttle * 0.55) * dt, 0, 100);
  if (game.fuel <= 0) game.plane.throttleTarget = 0;
  if (game.fuel < 25 && !game.lowFuelWarned) {
    game.lowFuelWarned = true;
    pushMessage(game, 'LOW FUEL — LAND TO REFUEL', '#FF5A3C');
    playAlarm(game.audio);
  }
  if (game.fuel > 30) game.lowFuelWarned = false;
  // Scooping: low, slow and level over water fills the tank.
  const p = game.plane;
  if (p.skimming && game.tank < 100) {
    const before = game.tank;
    game.tank = clamp(game.tank + PLANE.scoopRate * dt, 0, 100);
    game.missions.combo = 0;
    spawnParticles(game.particles, game.rng, 'splash', p.x, p.alt - 1, p.z, 2, 6);
    game.scoopSoundT -= dt;
    if (game.scoopSoundT <= 0) {
      game.scoopSoundT = 0.4;
      playSplash(game.audio);
    }
    if (before < 100 && game.tank >= 100) {
      pushMessage(game, 'TANK FULL', '#7ED4F2');
      playChime(game.audio);
    }
  }
  // Dropping: Space, a quick tap, or the autopilot over a front.
  const wantDrop = game.autopilot ? ap.drop : input && input.dropBuffered > 0;
  if (wantDrop && game.tank > 0 && !p.onGround) {
    const litres = Math.min(game.tank, PLANE.dropRate * dt);
    game.tank -= litres;
    game.missions.stats.waterDropped += litres;
    game.missions.stats.drops += 1;
    const groundY = game.terrain.heightAt(p.x, p.z);
    spawnParticles(game.particles, game.rng, 'spray', p.x, p.alt - 2, p.z, 3, 4);
    spawnParticles(game.particles, game.rng, 'spray', p.x, groundY + 2, p.z, 2, 10);
    const res = douseFire(game.missions.fronts, p.x, p.z, litres, p.alt - groundY);
    if (res.litresEffective > 0.01) {
      // The DIRECT HIT bonus is once per drop burst, not once per step,
      // or a single pass would pay the bonus forty times over.
      const firstHit = res.directHit && !game.dropBurst;
      const scored = scoreDrop(game, res.litresEffective, firstHit);
      if (res.directHit && !game.dropBurst) {
        game.dropBurst = true;
        game.lastDirectHitAt = game.time;
        game.missions.combo += 1;
        // M4: one source of truth for the hit text — the world-space popup.
        // The old centre-screen "DIRECT HIT +262" message duplicated it.
        spawnPopup(game.popups, '+' + scored.points + ' DIRECT HIT', p.x, p.alt + 12, p.z, '#FFB92E');
        game.hitStopT = 0.06;
        addTrauma(game.shake, 0.4);
        playDrop(game.audio);
        playChime(game.audio);
        if (game.missions.combo >= 3) {
          game.missions.score += 300;
          pushMessage(game, 'COMBO x3 — NO RESCOOP +300', '#FFB92E');
          game.missions.combo = 0;
        }
      }
    }
  } else {
    game.dropBurst = false;
  }
  // Fires spread; the village burns while a front touches it.
  const fireEvents = spreadFire(game.missions.fronts, dt, game.missions.wave, game.rng, game.village);
  for (const fe of fireEvents) {
    if (fe.type === 'front-out') {
      game.missions.stats.firesDoused += 1;
      pushMessage(game, 'FIRE FRONT OUT', '#7ED491');
    }
  }
  // Smoke + embers rise from burning fronts.
  for (const f of game.missions.fronts) {
    if (f.state === 'doused') continue;
    if (game.rng() < 0.25) {
      const gy = game.terrain.heightAt(f.x, f.z);
      spawnParticles(game.particles, game.rng, 'smoke', f.x, gy + 6, f.z, 1, f.radius * 0.5);
    }
    if (game.rng() < 0.12) {
      const gy = game.terrain.heightAt(f.x, f.z);
      spawnParticles(game.particles, game.rng, 'ember', f.x, gy + 4, f.z, 1, f.radius * 0.6);
    }
  }
  // Landing, crash and wave outcomes.
  for (const ev of events) {
    if (ev.type === 'land') {
      const scored = scoreLanding(game, ev.vspeed, ev.centred);
      game.fuel = 100;
      pushMessage(game, 'LANDED +' + scored.points + ' — REFUELLED', '#7ED491');
      addTrauma(game.shake, 0.3);
      playThud(game.audio);
      spawnParticles(game.particles, game.rng, 'splash', p.x, p.alt + 1, p.z, 6, 8);
      if (checkLandingVictory(game)) {
        game.phase = 'victory';
        game.victoryAt = game.time;
        playStinger(game.audio, true);
        saveBest(game);
      }
    } else if (ev.type === 'crash') {
      game.phase = 'defeat';
      game.crashT = game.time;
      addTrauma(game.shake, 1);
      playBoom(game.audio);
      spawnParticles(game.particles, game.rng, 'debris', p.x, p.alt, p.z, 26, 10);
      spawnParticles(game.particles, game.rng, 'smoke', p.x, p.alt + 4, p.z, 12, 8);
      saveBest(game);
    }
  }
  // Victory seals when the plane has rolled to a stop on the strip after the
  // last wave — the touchdown event fires too early (speed ~24), so check
  // every step while the plane is on the ground.
  if (game.phase === 'play' && checkLandingVictory(game)) {
    game.phase = 'victory';
    game.victoryAt = game.time;
    playStinger(game.audio, true);
    saveBest(game);
  }
  const outcome = checkVictory(game, events);
  if (outcome === 'wave-clear') {
    pushMessage(game, 'WAVE ' + game.missions.wave + ' CLEARED +' + (500 * game.missions.wave), '#7ED491');
    playChime(game.audio);
    game.wind = crosswindFor(game.missions.wave + 1 > 5 ? 5 : game.missions.wave + 1, game.rng);
  } else if (outcome === 'wave-clear-final') {
    pushMessage(game, 'ALL FIRES OUT — LAND AT THE STRIP', '#7ED491');
    playChime(game.audio);
  } else if (outcome === 'defeat-village') {
    game.phase = 'defeat';
    playStinger(game.audio, false);
    saveBest(game);
  } else if (outcome === 'defeat-fuel') {
    game.phase = 'defeat';
    playStinger(game.audio, false);
    saveBest(game);
  }
  game.objective = nextObjective(game);
  updateParticles(game.particles, dt);
  updatePopups(game.popups, dt);
  for (let i = game.messages.length - 1; i >= 0; i -= 1) {
    game.messages[i].ttl -= dt;
    if (game.messages[i].ttl <= 0) game.messages.splice(i, 1);
  }
  // Audio follows the sim (engine, wind, crackle, music).
  const near = game.missions.fronts.some((f) => {
    const d = Math.hypot(f.x - p.x, f.z - p.z);
    return f.state !== 'doused' && d < 220;
  });
  game.audio.wave = game.missions.wave;
  updateAudio(game.audio, p, near, dt);
}

function saveBest(game) {
  if (game.missions.score > game.best) {
    game.best = game.missions.score;
    try {
      window.localStorage.setItem(BEST_KEY, String(game.best));
    } catch (err) {
      // storage unavailable: best score just lives for the session
    }
  }
}

function handleMenuAction(game, input, action) {
  if (action === 'fly') {
    startAudio(game.audio);
    game.phase = 'play';
    game.tank = 0;
  } else if (action === 'howto') {
    game.howto = true;
  } else if (action === 'close-howto') {
    game.howto = false;
  } else if (action === 'resume') {
    game.phase = 'play';
  } else if (action === 'restart') {
    resetGame(game);
    game.audio = game.audio || createAudio();
    startAudio(game.audio);
    game.phase = 'play';
  } else if (action === 'title') {
    resetGame(game);
    game.phase = 'title';
  }
}

export function createGameShell(canvas, seed) {
  const renderer = createRenderer(canvas);
  const game = createGame(seed);
  game.audio = createAudio();
  const input = createInput(canvas);
  return { renderer, game, input };
}

function renderFrame(shell) {
  const { renderer, game, input } = shell;
  const ctx = renderer.ctx;
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  input.buttons.length = 0;
  const shake = shakeOffset(game.shake, 1 / 60);
  let cam = computeCamera(game);
  if (game.phase === 'title' && game.titleHeading !== null) {
    // Cinematic title camera: behind the parked plane, looking at the volcano.
    // M2: closer (26 m) so the plane reads big, and aimed slightly down so
    // the terrain — not empty sky — fills the frame behind the title.
    const p = game.plane;
    const h = game.titleHeading;
    const eye = { x: p.x - Math.sin(h) * 26, y: p.alt + 9, z: p.z - Math.cos(h) * 26 };
    const target = { x: p.x + Math.sin(h) * 90, y: p.alt + 6, z: p.z + Math.cos(h) * 90 };
    cam = computeLookCamera(eye, target, 0);
  }
  drawScene(renderer, game, cam, shake);
  if (game.phase === 'play' || game.phase === 'paused') drawHud(ctx, game, input);
  if (game.phase === 'title') {
    if (game.howto) drawHowTo(ctx, game, input);
    else drawTitle(ctx, game, input);
  } else if (game.phase === 'paused') {
    drawPaused(ctx, game, input);
  } else if (game.phase === 'victory') {
    drawHud(ctx, game, input);
    drawVictory(ctx, game, input);
  } else if (game.phase === 'defeat') {
    drawDefeat(ctx, game, input);
  }
  const status = document.getElementById('status');
  if (status) {
    const text = game.phase === 'play'
      ? `Flying. ${game.objective ? game.objective.label : ''} Score ${game.missions.score}.`
      : game.phase;
    if (status.textContent !== text) status.textContent = text;
  }
}

function boot() {
  const canvas = document.getElementById('game');
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed') || 7) || 7;
  const shot = params.get('shot');
  const shell = createGameShell(canvas, seed);
  const { game, input } = shell;
  window.__shotGame = game; // debug handle for headless play-tests; harmless in the browser
  if (shot) {
    // Staged screenshot: play the rules forward, paint twice, signal readiness.
    const staged = stageShot(shot, game, stepGame);
    game.phase = staged.screen === 'victory' ? 'victory' : staged.screen === 'title' ? 'title' : 'play';
    renderFrame(shell);
    renderFrame(shell);
    window.__shotReady = true;
    return;
  }
  let last = performance.now();
  let acc = 0;
  function loop(now) {
    const realDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (game.phase === 'play' && !game.autopilot) {
      acc += realDt;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        stepGame(game, input, STEP);
        acc -= STEP;
        steps += 1;
      }
      if (steps === 5) acc = 0;
    } else if (game.phase === 'title') {
      acc += realDt;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        stepGame(game, input, STEP);
        acc -= STEP;
        steps += 1;
      }
      if (steps === 5) acc = 0;
    }
    // Menu keys.
    if (wasPressed(input, 'KeyP') || wasPressed(input, 'Escape')) {
      if (game.phase === 'play') game.phase = 'paused';
      else if (game.phase === 'paused') game.phase = 'play';
    }
    if (wasPressed(input, 'KeyR') && (game.phase === 'paused' || game.phase === 'victory' || game.phase === 'defeat')) {
      handleMenuAction(game, input, 'restart');
    }
    if (wasPressed(input, 'KeyC') && game.phase === 'play') {
      game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
    }
    if (wasPressed(input, 'KeyM')) {
      setMuted(game.audio, !game.audio.muted);
    }
    if ((wasPressed(input, 'Enter') || wasPressed(input, 'Space')) && game.phase === 'title' && !game.howto) {
      handleMenuAction(game, input, 'fly');
    }
    if (wasPressed(input, 'Enter') && game.phase === 'victory') handleMenuAction(game, input, 'restart');
    // Mouse clicks on menu buttons.
    if (input.mouse.down && !input._clickHandled) {
      input._clickHandled = true;
      const action = clickButton(input, input.mouse.x, input.mouse.y);
      if (action) handleMenuAction(game, input, action);
    }
    if (!input.mouse.down) input._clickHandled = false;
    clearPressed(input);
    renderFrame(shell);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
