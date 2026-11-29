// input.js — the two keyboard schemes of TRIPLE CLASH ARENA.
//
// Player 1: A/D move, W jump, S block, F light, G heavy, H spark
// (Pip only). Player 2: arrow keys, K light, L heavy, ; spark.
// A double-tap of a direction dashes. Input is read as held keys plus
// edge-triggered presses, so an attack comes out on the frame the key
// goes down, not while it is held.

export const PLAYER_ONE_KEYS = {
  left: 'KeyA', right: 'KeyD', jump: 'KeyW', block: 'KeyS',
  light: 'KeyF', heavy: 'KeyG', projectile: 'KeyH',
};

export const PLAYER_TWO_KEYS = {
  left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', block: 'ArrowDown',
  light: 'KeyK', heavy: 'KeyL', projectile: 'Semicolon',
};

export const CONTROL_SCHEMES = [
  {
    player: 1,
    lines: ['A / D — gerak', 'W — lompat', 'S — block', 'F — light', 'G — heavy', 'H — Percikan (Pip)', '2× A/D — dash'],
  },
  {
    player: 2,
    lines: ['← / → — gerak', '↑ — lompat', '↓ — block', 'K — light', 'L — heavy', '; — Percikan (Pip)', '2× ←/→ — dash'],
  },
];

export function createInputTracker() {
  return {
    held: new Set(),
    pressed: new Set(),
    lastTap: {},
  };
}

// Feed every keydown / keyup here. Pressed keys are edge-triggered:
// readPlayerInput consumes them, so one tap is one swing.
export function noteKeyDown(tracker, code) {
  if (code === 'Space') return;
  if (!tracker.held.has(code)) {
    tracker.pressed.add(code);
    const now = performance.now();
    const last = tracker.lastTap[code];
    tracker.lastTap[code] = now;
    if (last !== undefined && now - last < 260) {
      tracker.pressed.add(`dash:${code}`);
    }
  }
  tracker.held.add(code);
}

export function noteKeyUp(tracker, code) {
  tracker.held.delete(code);
}

export function readPlayerInput(tracker, scheme) {
  const input = {
    left: tracker.held.has(scheme.left),
    right: tracker.held.has(scheme.right),
    jump: tracker.pressed.has(scheme.jump),
    block: tracker.held.has(scheme.block),
    light: tracker.pressed.has(scheme.light),
    heavy: tracker.pressed.has(scheme.heavy),
    projectile: tracker.pressed.has(scheme.projectile),
    dash: tracker.pressed.has(`dash:${scheme.left}`)
      || tracker.pressed.has(`dash:${scheme.right}`),
  };
  return input;
}

// Clear the edge-triggered presses after the step that consumed them.
export function clearPressed(tracker) {
  tracker.pressed.clear();
}

// A synthetic input for tests and scripted demos, in the same shape.
export function emptyInput() {
  return {
    left: false, right: false, jump: false, block: false,
    light: false, heavy: false, projectile: false, dash: false,
  };
}
