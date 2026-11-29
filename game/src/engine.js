// engine.js — the duel loop and the physics of TRIPLE CLASH ARENA.
//
// Fixed timestep at 60 steps a second, so a match plays the same way on
// any machine. Fighters are state machines: idle, walk, jump, attack,
// block, hitstun, ko. The engine owns positions, facing, gravity, the
// round timer and the best-of-3 score; combat.js owns what happens when
// a strike lands.

import { ARENA, getFighter } from './fighters.js';
import { moveTotalFrames, moveWindowAt } from './moves.js';

export const STEP = 1 / 60;

export function createFighterState(fighterId, x, facing) {
  const def = getFighter(fighterId);
  return {
    id: fighterId,
    def,
    x,
    y: ARENA.groundY,
    vx: 0,
    vy: 0,
    facing,
    width: def.width,
    height: def.height,
    health: 100,
    displayedHealth: 100,
    state: 'idle',
    stateFrame: 0,
    attackKind: null,
    attackHasHit: false,
    blocking: false,
    hitstun: 0,
    blockstun: 0,
    onGround: true,
    walkCycle: 0,
    dashCooldown: 0,
    projectileCooldown: 0,
    roundsWon: 0,
    flash: 0,
    squash: 0,
    squashVelocity: 0,
  };
}

export function createMatch(playerOneId, playerTwoId, mode) {
  return {
    mode,
    playerOne: createFighterState(playerOneId, 400, 1),
    playerTwo: createFighterState(playerTwoId, 880, -1),
    phase: 'intro',
    phaseFrame: 0,
    roundNumber: 1,
    timerFrames: ARENA.roundTimeSeconds * 60,
    hitstop: 0,
    trauma: 0,
    slowmo: 0,
    sparks: [],
    rings: [],
    damageNumbers: [],
    projectiles: [],
    winner: null,
    matchWinner: null,
    roundWinner: null,
    banner: 'ROUND 1',
    bannerSub: 'FIGHT!',
  };
}

export function startRound(match) {
  const p1 = match.playerOne;
  const p2 = match.playerTwo;
  p1.x = 400; p1.y = ARENA.groundY; p1.vx = 0; p1.vy = 0;
  p2.x = 880; p2.y = ARENA.groundY; p2.vx = 0; p2.vy = 0;
  for (const f of [p1, p2]) {
    f.health = 100;
    f.displayedHealth = 100;
    f.state = 'idle';
    f.stateFrame = 0;
    f.attackKind = null;
    f.hitstun = 0;
    f.blockstun = 0;
    f.blocking = false;
    f.projectileCooldown = 0;
    f.flash = 0;
    f.squash = 0;
    f.squashVelocity = 0;
  }
  match.phase = 'intro';
  match.phaseFrame = 0;
  match.timerFrames = ARENA.roundTimeSeconds * 60;
  match.hitstop = 0;
  match.trauma = 0;
  match.slowmo = 0;
  match.sparks = [];
  match.rings = [];
  match.damageNumbers = [];
  match.projectiles = [];
  match.roundWinner = null;
  match.banner = `ROUND ${match.roundNumber}`;
  match.bannerSub = 'FIGHT!';
}

// One fixed step of a fighter's movement and state, from one input.
// Attack startup/active/recovery and hitstun are counted down here;
// combat.js decides whether the active frames connect.
export function stepFighter(fighter, foe, input, match) {
  fighter.stateFrame += 1;
  if (fighter.flash > 0) fighter.flash -= 1;
  stepSquashSpring(fighter);
  if (fighter.dashCooldown > 0) fighter.dashCooldown -= 1;
  if (fighter.projectileCooldown > 0) fighter.projectileCooldown -= 1;

  if (fighter.state === 'ko') {
    fighter.vx = 0;
    applyFighterPhysics(fighter);
    return;
  }

  if (fighter.hitstun > 0) {
    fighter.hitstun -= 1;
    fighter.state = 'hitstun';
    applyFighterPhysics(fighter);
    return;
  }
  if (fighter.blockstun > 0) {
    fighter.blockstun -= 1;
    fighter.state = 'block';
    fighter.blocking = true;
    applyFighterPhysics(fighter);
    return;
  }

  if (fighter.state === 'attack') {
    const move = fighter.attackKind === 'projectile'
      ? fighter.def.projectile
      : fighter.def.moves[fighter.attackKind];
    if (move && moveWindowAt(move, fighter.stateFrame) === null) {
      fighter.state = 'idle';
      fighter.stateFrame = 0;
      fighter.attackKind = null;
    }
    applyFighterPhysics(fighter);
    return;
  }

  fighter.blocking = Boolean(input.block) && fighter.onGround;

  if (input.light && fighter.onGround && !fighter.blocking) {
    beginAttack(fighter, 'light');
  } else if (input.heavy && fighter.onGround && !fighter.blocking) {
    beginAttack(fighter, 'heavy');
  } else if (input.projectile && fighter.def.projectile
    && fighter.projectileCooldown <= 0 && fighter.onGround && !fighter.blocking) {
    beginAttack(fighter, 'projectile');
    fighter.projectileCooldown = fighter.def.projectile.cooldownFrames;
  } else if (input.jump && fighter.onGround) {
    fighter.vy = fighter.def.jumpVelocity;
    fighter.onGround = false;
    fighter.state = 'jump';
    fighter.stateFrame = 0;
    fighter.squash = -0.16;
    fighter.squashVelocity = 0;
  }

  if (fighter.state !== 'attack') {
    const speed = fighter.def.walkSpeed * (input.dash ? 2.6 : 1);
    let move = 0;
    if (input.left) move -= 1;
    if (input.right) move += 1;
    fighter.vx = move * speed;
    if (move !== 0 && fighter.onGround) {
      fighter.state = 'walk';
      fighter.walkCycle += 1;
    } else if (fighter.onGround) {
      fighter.state = fighter.blocking ? 'block' : 'idle';
    }
  }

  // Face the foe whenever both fighters are standing.
  if (foe && fighter.onGround && fighter.state !== 'attack') {
    fighter.facing = foe.x >= fighter.x ? 1 : -1;
  }

  applyFighterPhysics(fighter);
}

// Squash & stretch spring: a value set by an event (a hit, a jump, a
// landing) springs back to exactly zero — the snap at the end matters,
// because a scale that never quite returns to rest drifts the drawing.
export function stepSquashSpring(fighter) {
  if (fighter.squash === 0 && fighter.squashVelocity === 0) return;
  fighter.squashVelocity += -fighter.squash * 0.3 - fighter.squashVelocity * 0.34;
  fighter.squash += fighter.squashVelocity;
  if (Math.abs(fighter.squash) < 0.002 && Math.abs(fighter.squashVelocity) < 0.002) {
    fighter.squash = 0;
    fighter.squashVelocity = 0;
  }
}

export function beginAttack(fighter, kind) {
  fighter.state = 'attack';
  fighter.stateFrame = 0;
  fighter.attackKind = kind;
  fighter.attackHasHit = false;
  fighter.vx = 0;
}

export function applyFighterPhysics(fighter) {
  // Knockback slides and decays while the fighter cannot act.
  if (fighter.state === 'hitstun' || fighter.state === 'ko' || fighter.blockstun > 0) {
    fighter.vx *= 0.82;
    if (Math.abs(fighter.vx) < 0.05) fighter.vx = 0;
  }
  fighter.vy += ARENA.gravity;
  fighter.x += fighter.vx;
  fighter.y += fighter.vy;
  if (fighter.y >= ARENA.groundY) {
    fighter.y = ARENA.groundY;
    fighter.vy = 0;
    if (!fighter.onGround) {
      fighter.onGround = true;
      fighter.squash = 0.2;
      fighter.squashVelocity = 0;
      if (fighter.state === 'jump') {
        fighter.state = 'idle';
        fighter.stateFrame = 0;
      }
    }
  }
  const half = fighter.width / 2;
  if (fighter.x < 40 + half) fighter.x = 40 + half;
  if (fighter.x > ARENA.width - 40 - half) fighter.x = ARENA.width - 40 - half;
}

// Keep the two fighters from walking through each other: push them
// apart so their bodies stay separated by a few pixels.
export function separateFighters(a, b) {
  const minGap = (a.width + b.width) / 2 + 4;
  const gap = b.x - a.x;
  if (Math.abs(gap) >= minGap || Math.abs(a.y - b.y) > 40) return;
  const push = (minGap - Math.abs(gap)) / 2;
  const direction = gap >= 0 ? 1 : -1;
  a.x -= push * direction;
  b.x += push * direction;
}

// The displayed health bar trails the real one so damage reads as a
// draining bar instead of a snap.
export function easeDisplayedHealth(fighter) {
  if (fighter.displayedHealth > fighter.health) {
    fighter.displayedHealth = Math.max(
      fighter.health, fighter.displayedHealth - 0.6);
  }
}

// The round timer ticks once a second; at zero the healthier fighter
// takes the round, and a dead-even timer is a draw that replays.
export function tickRoundTimer(match) {
  if (match.phase !== 'fight') return;
  match.timerFrames -= 1;
  if (match.timerFrames > 0) return;
  match.timerFrames = 0;
  const p1 = match.playerOne;
  const p2 = match.playerTwo;
  if (p1.health === p2.health) {
    match.roundWinner = 'draw';
  } else {
    match.roundWinner = p1.health > p2.health ? p1 : p2;
  }
  endRound(match);
}

export function endRound(match) {
  const winner = match.roundWinner;
  match.phase = 'roundEnd';
  match.phaseFrame = 0;
  if (winner && winner !== 'draw') {
    winner.roundsWon += 1;
    if (match.timerFrames <= 0) {
      match.banner = 'TIME UP!';
    } else {
      match.banner = 'K.O.!';
    }
    match.bannerSub = `${winner.def.name} takes Round ${match.roundNumber}`;
    if (winner.roundsWon >= ARENA.roundsToWin) {
      match.matchWinner = winner;
    }
  } else {
    match.banner = 'DRAW';
    match.bannerSub = 'The round is replayed';
  }
}

// After the round-end pause, either start the next round or end the
// match with the winner's banner.
export function advanceAfterRoundEnd(match) {
  if (match.matchWinner) {
    match.phase = 'matchEnd';
    match.phaseFrame = 0;
    match.banner = `WINNER — ${match.matchWinner.def.name.toUpperCase()}`;
    match.bannerSub = 'Press R for a rematch';
    return;
  }
  if (match.roundWinner === 'draw') {
    startRound(match);
    return;
  }
  match.roundNumber += 1;
  startRound(match);
}
