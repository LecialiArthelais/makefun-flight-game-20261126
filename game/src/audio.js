// WebAudio, fully synthesised — no audio files, no network.
// Buses: Master <- Music, SFX, Ambience. Sliders map to gain squared (audio-design).
// Nothing sounds before the first user gesture (autoplay policy).
import { clamp } from './random.js';

export function createAudio() {
  return {
    ctx: null,
    master: null,
    musicBus: null,
    sfxBus: null,
    ambBus: null,
    engine: null,
    wind: null,
    crackleTimer: 0,
    musicTimer: 0,
    musicStep: 0,
    muted: false,
    started: false,
    wave: 1,
  };
}

function makeBus(ctx, parent) {
  const g = ctx.createGain();
  g.gain.value = 1;
  g.connect(parent);
  return g;
}

function noiseBuffer(ctx, seconds) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02; // brown-ish
    data[i] = last * 3.5;
  }
  return buf;
}

export function startAudio(audio) {
  if (audio.started) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    audio.ctx = ctx;
    audio.master = ctx.createGain();
    audio.master.gain.value = 0.9;
    audio.master.connect(ctx.destination);
    audio.musicBus = makeBus(ctx, audio.master);
    audio.sfxBus = makeBus(ctx, audio.master);
    audio.ambBus = makeBus(ctx, audio.master);
    audio.musicBus.gain.value = 0.32;
    audio.sfxBus.gain.value = 0.9;
    audio.ambBus.gain.value = 0.5;
    // Engine hum: saw + sub oscillator through a lowpass, pitch follows throttle.
    const eng = ctx.createGain();
    eng.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = 55;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 28;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(eng);
    eng.connect(audio.sfxBus);
    o1.start();
    o2.start();
    audio.engine = { gain: eng, o1, o2, lp };
    // Wind: looped noise through a bandpass, loudness follows airspeed.
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer(ctx, 2);
    windSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500;
    bp.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(bp);
    bp.connect(windGain);
    windGain.connect(audio.ambBus);
    windSrc.start();
    audio.wind = { gain: windGain, bp };
    audio.started = true;
  } catch (err) {
    audio.started = false;
  }
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.9;
}

export function duckMusic(audio, active) {
  if (!audio.musicBus) return;
  const t = audio.ctx.currentTime;
  audio.musicBus.gain.cancelScheduledValues(t);
  audio.musicBus.gain.setTargetAtTime(active ? 0.12 : 0.32, t, 0.25);
}

// Continuous layers, called every frame from the main loop.
export function updateAudio(audio, plane, nearFire, dt) {
  if (!audio.started || audio.muted) return;
  const t = audio.ctx.currentTime;
  const thr = plane.throttle;
  audio.engine.o1.frequency.setTargetAtTime(48 + thr * 70, t, 0.1);
  audio.engine.o2.frequency.setTargetAtTime(24 + thr * 34, t, 0.1);
  audio.engine.lp.frequency.setTargetAtTime(280 + thr * 700, t, 0.1);
  audio.engine.gain.gain.setTargetAtTime(plane.onGround && thr < 0.05 ? 0.02 : 0.05 + thr * 0.11, t, 0.1);
  const windLevel = clamp((plane.speed - 8) / 50, 0, 1);
  audio.wind.gain.gain.setTargetAtTime(windLevel * 0.16, t, 0.15);
  audio.wind.bp.frequency.setTargetAtTime(380 + windLevel * 900, t, 0.15);
  // Fire crackle: soft rhythmic noise pops when close to a front.
  audio.crackleTimer -= dt;
  if (nearFire && audio.crackleTimer <= 0) {
    audio.crackleTimer = 0.08 + Math.random() * 0.22;
    playNoiseBurst(audio, 0.05, 1400, 0.05);
  }
  // Music: slow pentatonic-minor pad, 8 steps, intensity rises per wave.
  audio.musicTimer -= dt;
  if (audio.musicTimer <= 0) {
    audio.musicTimer = 0.62;
    const scale = [0, 3, 5, 7, 10, 12, 15, 12];
    const note = scale[audio.musicStep % 8];
    audio.musicStep += 1;
    const root = 110;
    const freq = root * Math.pow(2, note / 12);
    playTone(audio, freq, 0.55, 'sine', 0.05 + audio.wave * 0.008);
    if (audio.musicStep % 4 === 0) playTone(audio, root / 2, 1.1, 'triangle', 0.05);
  }
}

export function playTone(audio, freq, dur, type, vol) {
  if (!audio.started || audio.muted) return;
  const ctx = audio.ctx;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type || 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol || 0.12, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(audio.sfxBus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function playNoiseBurst(audio, dur, freq, vol) {
  if (!audio.started || audio.muted) return;
  const ctx = audio.ctx;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, Math.max(0.1, dur));
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol || 0.1, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp);
  bp.connect(g);
  g.connect(audio.sfxBus);
  src.start(t);
  src.stop(t + dur + 0.05);
}

export function playSplash(audio) {
  playNoiseBurst(audio, 0.35, 900, 0.22);
  playTone(audio, 320, 0.2, 'sine', 0.06);
}

export function playDrop(audio) {
  playNoiseBurst(audio, 0.5, 500, 0.2);
}

export function playChime(audio) {
  playTone(audio, 523.25, 0.4, 'sine', 0.12);
  setTimeout(() => playTone(audio, 783.99, 0.5, 'sine', 0.1), 110);
}

export function playAlarm(audio) {
  playTone(audio, 880, 0.12, 'square', 0.06);
  setTimeout(() => playTone(audio, 880, 0.12, 'square', 0.06), 180);
}

export function playThud(audio) {
  playNoiseBurst(audio, 0.18, 180, 0.3);
  playTone(audio, 70, 0.25, 'sine', 0.2);
}

export function playBoom(audio) {
  playNoiseBurst(audio, 0.9, 120, 0.4);
  playTone(audio, 45, 0.8, 'sine', 0.3);
}

export function playStinger(audio, victory) {
  const notes = victory ? [220, 261.63, 329.63, 440] : [220, 207.65, 174.61, 146.83];
  notes.forEach((f, i) => setTimeout(() => playTone(audio, f, 0.7, 'triangle', 0.12), i * 160));
}
