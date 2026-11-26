// Keyboard + mouse-steer + clickable buttons, with edge detection and a short
// input buffer for the drop (responsive-canvas-game + game-feel input rules).
// Pointer coordinates are normalised through getBoundingClientRect.
import { VIEW } from './config.js';
import { clamp } from './random.js';

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    pressed: new Set(), // edge-triggered: consumed once per frame
    mouse: { x: VIEW.width / 2, y: VIEW.height / 2, down: false, downAt: 0, downX: 0, downY: 0 },
    buttons: [], // {x,y,w,h,action} in logical 1280x720 space, rebuilt every frame
    dropBuffered: 0, // seconds left on the buffered drop
    throttleDelta: 0,
    pitch: 0,
    bank: 0,
    steer: false, // mouse-steer active while the left button is held
  };

  function toLogical(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) * VIEW.width) / rect.width,
      y: ((ev.clientY - rect.top) * VIEW.height) / rect.height,
    };
  }

  window.addEventListener('keydown', (ev) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) ev.preventDefault();
    if (!ev.repeat) input.pressed.add(ev.code);
    input.keys.add(ev.code);
  });
  window.addEventListener('keyup', (ev) => input.keys.delete(ev.code));
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouse.down = false;
    input.steer = false;
  });
  canvas.addEventListener('pointermove', (ev) => {
    const p = toLogical(ev);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
  });
  canvas.addEventListener('pointerdown', (ev) => {
    const p = toLogical(ev);
    input.mouse.down = true;
    input.mouse.downAt = performance.now();
    input.mouse.downX = p.x;
    input.mouse.downY = p.y;
    input.mouse.x = p.x;
    input.mouse.y = p.y;
    input.steer = true;
  });
  canvas.addEventListener('pointerup', (ev) => {
    const p = toLogical(ev);
    const quick = performance.now() - input.mouse.downAt < 200;
    const moved = Math.abs(p.x - input.mouse.downX) + Math.abs(p.y - input.mouse.downY) < 12;
    input.mouse.down = false;
    input.steer = false;
    // A quick tap is a water drop; a hold is steering.
    if (quick && moved) input.dropBuffered = 0.25;
    input.mouse.x = p.x;
    input.mouse.y = p.y;
  });
  canvas.addEventListener('pointercancel', () => {
    input.mouse.down = false;
    input.steer = false;
  });
  return input;
}

// Read the current frame's control values from keys + mouse-steer.
export function pollInput(input, dt) {
  const k = input.keys;
  let pitch = 0;
  let bank = 0;
  if (k.has('KeyW') || k.has('ArrowUp')) pitch += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) pitch -= 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) bank -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) bank += 1;
  // Mouse-steer: the plane banks and pitches toward the cursor from screen centre.
  if (input.steer) {
    const dx = (input.mouse.x - VIEW.width / 2) / (VIEW.width / 2);
    const dy = (input.mouse.y - VIEW.height / 2) / (VIEW.height / 2);
    bank = clamp(bank + dx * 1.4, -1, 1);
    pitch = clamp(pitch - dy * 1.2, -1, 1);
  }
  let throttleDelta = 0;
  if (k.has('ShiftLeft') || k.has('ShiftRight') || k.has('Equal')) throttleDelta += 1;
  if (k.has('ControlLeft') || k.has('ControlRight') || k.has('Minus')) throttleDelta -= 1;
  if (k.has('Space') && !input._spaceWasDown) input.dropBuffered = 0.25;
  input._spaceWasDown = k.has('Space');
  input.pitch = pitch;
  input.bank = bank;
  input.throttleDelta = throttleDelta * 0.6;
  if (input.dropBuffered > 0) input.dropBuffered -= dt;
  return input;
}

export function wasPressed(input, code) {
  return input.pressed.has(code);
}

export function clearPressed(input) {
  input.pressed.clear();
}

// Hit-test the frame's clickable buttons (menus use real buttons, not keys only).
export function clickButton(input, x, y) {
  for (const b of input.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.action;
  }
  return null;
}

export function registerButton(input, x, y, w, h, action) {
  input.buttons.push({ x, y, w, h, action });
}
