// main.js — the bootstrap of TRIPLE CLASH ARENA.
//
// Owns the screen state machine (select → fight → winner), the fixed
// timestep loop, keyboard wiring, the CPU brain, sound triggers and the
// deterministic staged scenes the screenshots are renders of
// (?shot=cover|select|block|winner&seed=7). The game logic itself lives
// in engine.js (loop + physics), combat.js (hits), ai.js (CPU),
// input.js (controls), render.js (fighters), hud.js (bars + banners)
// and stages.js (the arena).

import { ARENA, FIGHTER_ORDER } from './fighters.js';
import {
  advanceAfterRoundEnd, createMatch, easeDisplayedHealth,
  separateFighters, startRound, stepFighter, tickRoundTimer,
} from './engine.js';
import {
  createSeededRng, resolveAttacks, spawnDamageNumber, spawnDustBurst,
  spawnHitSpark, spawnImpactRing, updateCombatEffects,
} from './combat.js';
import { createCpuBrain, decideCpuAction } from './ai.js';
import {
  PLAYER_ONE_KEYS, PLAYER_TWO_KEYS,
  clearPressed, createInputTracker, noteKeyDown, noteKeyUp,
  readPlayerInput,
} from './input.js';
import { renderGame } from './render.js';
import { drawBanner, drawHud, drawSelectScreen } from './hud.js';
import { whenStageReady } from './stages.js';
import {
  createAudio, playBellSound, playBlockSound, playHitSound,
  playKoSound, playWhooshSound, unlockAudio,
} from './audio.js';

void 0;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const hint = document.querySelector('.hint');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 7);

const audio = createAudio();
const tracker = createInputTracker();
const selection = {
  playerOneId: 'SABLE',
  playerTwoId: 'BRAM',
  mode: 'versus',
  index: 0,
};

let screen = 'select';
let match = null;
let cpuBrain = null;
let rng = createSeededRng((Date.now() % 2147483647) || 7);
let timeSeconds = 0;
let lastTimestamp = 0;
let accumulator = 0;

// Test hooks: the headless playtest reads the live state from here.
window.__game = {
  get screen() { return screen; },
  get match() { return match; },
  get selection() { return selection; },
  version: 'triple-clash-arena-v3',
};

function startMatch() {
  clearPressed(tracker);
  const p2Id = selection.mode === 'cpu'
    ? FIGHTER_ORDER[Math.floor(rng() * FIGHTER_ORDER.length)]
    : selection.playerTwoId;
  match = createMatch(selection.playerOneId, p2Id, selection.mode);
  cpuBrain = selection.mode === 'cpu' ? createCpuBrain(0.6) : null;
  screen = 'fight';
  startRound(match);
  playBellSound(audio);
}

function backToSelect() {
  screen = 'select';
  match = null;
  cpuBrain = null;
}

function handleSelectKey(code) {
  if (code === 'Tab') {
    selection.mode = selection.mode === 'versus' ? 'cpu' : 'versus';
  } else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
    selection.index = Number(code.slice(-1)) - 1;
    selection.playerOneId = FIGHTER_ORDER[selection.index];
  } else if (code === 'ArrowLeft') {
    selection.index = (selection.index + FIGHTER_ORDER.length - 1) % FIGHTER_ORDER.length;
    selection.playerOneId = FIGHTER_ORDER[selection.index];
  } else if (code === 'ArrowRight') {
    selection.index = (selection.index + 1) % FIGHTER_ORDER.length;
    selection.playerOneId = FIGHTER_ORDER[selection.index];
  } else if (code === 'Enter') {
    startMatch();
  }
}

window.addEventListener('keydown', (event) => {
  unlockAudio(audio);
  if (event.code === 'Tab') event.preventDefault();
  if (event.code === 'Space') event.preventDefault();
  noteKeyDown(tracker, event.code);
  if (screen === 'select') {
    handleSelectKey(event.code);
  } else if (screen === 'fight' && match) {
    if (event.code === 'KeyR' && match.phase === 'matchEnd') {
      startMatch();
    } else if (event.code === 'Escape') {
      backToSelect();
    }
  }
});
window.addEventListener('keyup', (event) => noteKeyUp(tracker, event.code));
window.addEventListener('mousedown', () => unlockAudio(audio));

// Sound triggers watch the match for changes the loop can hear:
// a swing starting, health dropping, a round ending.
const soundMemory = { p1Health: 100, p2Health: 100, p1State: 'idle', p2State: 'idle' };

function triggerSounds() {
  if (!match) return;
  const p1 = match.playerOne;
  const p2 = match.playerTwo;
  if (p1.state === 'attack' && soundMemory.p1State !== 'attack') playWhooshSound(audio);
  if (p2.state === 'attack' && soundMemory.p2State !== 'attack') playWhooshSound(audio);
  if (p1.health < soundMemory.p1Health) {
    const latest = match.damageNumbers[match.damageNumbers.length - 1];
    if (latest && latest.blocked) playBlockSound(audio);
    else playHitSound(audio, soundMemory.p1Health - p1.health >= 13, p2.def.id);
  }
  if (p2.health < soundMemory.p2Health) {
    const latest = match.damageNumbers[match.damageNumbers.length - 1];
    if (latest && latest.blocked) playBlockSound(audio);
    else playHitSound(audio, soundMemory.p2Health - p2.health >= 13, p1.def.id);
  }
  if (match.phase === 'roundEnd' && match.phaseFrame === 1) playKoSound(audio);
  soundMemory.p1Health = p1.health;
  soundMemory.p2Health = p2.health;
  soundMemory.p1State = p1.state;
  soundMemory.p2State = p2.state;
}

function stepMatch() {
  if (!match) return;
  if (match.phase === 'intro') {
    match.phaseFrame += 1;
    if (match.phaseFrame >= 90) {
      match.phase = 'fight';
      match.phaseFrame = 0;
    }
    return;
  }
  if (match.phase === 'roundEnd') {
    match.phaseFrame += 1;
    // K.O. slow-motion: for the first half-second after the fall,
    // effects advance one step in three — sparks hang, dust drifts —
    // while the banner slams in at full speed.
    if (match.slowmo > 0) {
      match.slowmo -= 1;
      if (match.phaseFrame % 3 === 0) updateCombatEffects(match);
    } else {
      updateCombatEffects(match);
    }
    if (match.phaseFrame >= 150) advanceAfterRoundEnd(match);
    return;
  }
  if (match.phase === 'matchEnd') {
    match.phaseFrame += 1;
    updateCombatEffects(match);
    return;
  }
  if (match.phase !== 'fight') return;

  // Hitstop freezes the fighters; sparks keep flying.
  if (match.hitstop > 0) {
    match.hitstop -= 1;
    updateCombatEffects(match);
    return;
  }

  const p1Input = readPlayerInput(tracker, PLAYER_ONE_KEYS);
  const p2Input = match.mode === 'cpu' && cpuBrain
    ? decideCpuAction(cpuBrain, match.playerTwo, match.playerOne, rng)
    : readPlayerInput(tracker, PLAYER_TWO_KEYS);
  stepFighter(match.playerOne, match.playerTwo, p1Input, match);
  stepFighter(match.playerTwo, match.playerOne, p2Input, match);
  separateFighters(match.playerOne, match.playerTwo);
  resolveAttacks(match, rng);
  updateCombatEffects(match);
  easeDisplayedHealth(match.playerOne);
  easeDisplayedHealth(match.playerTwo);
  tickRoundTimer(match);
  triggerSounds();
}

function renderFrame() {
  if (screen === 'select') {
    // The select screen prints its own footer; the page hint would
    // collide with it at the bottom edge.
    if (hint) hint.style.display = 'none';
    drawSelectScreen(ctx, selection, timeSeconds);
    return;
  }
  if (hint) hint.style.display = '';
  if (!match) return;
  renderGame(ctx, match, timeSeconds);
  drawHud(ctx, match);
  drawBanner(ctx, match);
}

function frame(timestamp) {
  if (!lastTimestamp) lastTimestamp = timestamp;
  const delta = Math.min(100, timestamp - lastTimestamp);
  lastTimestamp = timestamp;
  accumulator += delta;
  const stepMs = 1000 / 60;
  while (accumulator >= stepMs) {
    accumulator -= stepMs;
    timeSeconds += 1 / 60;
    stepMatch();
    // Edge-triggered presses live for exactly one fixed step.
    clearPressed(tracker);
  }
  renderFrame();
  requestAnimationFrame(frame);
}

// --- Deterministic staged scenes for the screenshots --------------------
//
// ?shot=cover|select|block|winner&seed=7 freezes one exact frame of the
// game and renders it once, so every screenshot is a real render of the
// game's own code with no hand editing.

function stageScreenshot(name) {
  const shotRng = createSeededRng(seed);
  if (name === 'select') {
    selection.playerOneId = 'SABLE';
    selection.mode = 'versus';
    screen = 'select';
    if (hint) hint.style.display = 'none';
    drawSelectScreen(ctx, selection, 1.6);
    return;
  }
  const staged = createMatch('SABLE', 'BRAM', 'versus');
  staged.phase = 'fight';
  staged.phaseFrame = 30;
  staged.timerFrames = 47 * 60;
  const sable = staged.playerOne;
  const bram = staged.playerTwo;
  sable.roundsWon = 1;
  if (name === 'cover') {
    // Mid-action: Sable's spear thrust at maximum reach, spark landing
    // on Bram, Bram's bar chipped, timer and round pips showing.
    // v3 framing: the figures are drawn 1.35x larger, so Sable starts
    // farther back — the spear tip (which grows with the figure) then
    // stops on Bram's chest instead of punching through it.
    sable.x = 463;
    bram.x = 712;
    sable.state = 'attack';
    sable.attackKind = 'light';
    sable.stateFrame = 7;
    sable.attackHasHit = true;
    bram.health = 82;
    bram.displayedHealth = 90;
    bram.squash = 0.22;
    // The burst sits exactly where the drawn tip touches Bram's
    // upper chest, so shaft, spark and ring all tell one story.
    spawnHitSpark(staged, 684, 216, '#fbbf24', shotRng, true);
    spawnHitSpark(staged, 700, 238, '#fde68a', shotRng, false);
    spawnImpactRing(staged, 686, 220, '#fde68a', true);
    spawnDamageNumber(staged, 712, 148, 6, false);
    // Let the burst fly for a few steps so it reads as a starburst,
    // not a solid ball sitting on Bram's chest.
    for (let i = 0; i < 5; i += 1) updateCombatEffects(staged);
    staged.damageNumbers[0].age = 7;
    staged.trauma = 0.5;
    staged.hitstop = 3;
  } else if (name === 'block') {
    // Bram holds a guard: blue guard arc up, Sable frozen in hitstop
    // with a spark and a BLOCK damage number. Sable stands so the
    // enlarged spear tip stops at the enlarged guard arc.
    sable.x = 457;
    bram.x = 700;
    sable.state = 'attack';
    sable.attackKind = 'light';
    sable.stateFrame = 7;
    sable.attackHasHit = true;
    bram.state = 'block';
    bram.blocking = true;
    bram.health = 96;
    bram.displayedHealth = 99;
    spawnHitSpark(staged, 655, 210, '#93c5fd', shotRng, false);
    spawnDamageNumber(staged, 700, 148, 1, true);
    for (let i = 0; i < 4; i += 1) updateCombatEffects(staged);
    staged.damageNumbers[0].age = 7;
    staged.trauma = 0.3;
    staged.hitstop = 3;
  } else if (name === 'winner') {
    // Round over: WINNER banner, Bram down on the floor, 2–0.
    sable.x = 480;
    bram.x = 760;
    bram.state = 'ko';
    bram.health = 0;
    bram.displayedHealth = 0;
    sable.roundsWon = 2;
    staged.phase = 'matchEnd';
    staged.phaseFrame = 10;
    staged.matchWinner = sable;
    staged.banner = 'WINNER — SABLE';
    staged.bannerSub = 'Sable takes the match 2–0 · Press R for a rematch';
    staged.timerFrames = 31 * 60;
    // The fall's traces: a dust burst settled around the body and
    // the last impact ring still fading over it.
    spawnDustBurst(staged, bram.x, ARENA.groundY + 4, shotRng, 12);
    spawnImpactRing(staged, bram.x - 18, 384, '#fca5a5', true);
    staged.trauma = 0.22;
  } else {
    return;
  }
  match = staged;
  screen = 'fight';
  renderGame(ctx, match, 1.6);
  drawHud(ctx, match);
  drawBanner(ctx, match);
}

if (shotName) {
  // Staged scenes render once — and only once the painted backdrop
  // has actually loaded, so a screenshot can never catch the stage
  // still wearing its fallback gradient.
  whenStageReady().then(() => {
    stageScreenshot(shotName);
    window.__shotReady = true;
  });
} else {
  requestAnimationFrame(frame);
}
