// ai.js — the CPU opponent of TRIPLE CLASH ARENA.
//
// A state-based controller, not a script: it reads the same distance,
// reach and health the player sees and picks one behaviour at a time —
// close the gap, hold its range, strike when in reach, block when the
// foe winds up, retreat when hurt.
//
// Pacing is deliberate (rebalanced in v2): the v1 CPU attacked the
// instant every cooldown expired and melted an idle player for ~68 HP
// in nine seconds. Now it thinks in beats — after every swing it takes
// a visible breather (postAttackRest), its approach pauses to stalk,
// and a fresh attack needs a reaction beat before it can start. A
// player who does nothing still loses, but slowly enough to learn;
// a player who plays is punished on the CPU's reads, not its tempo.

import { longestReach } from './fighters.js';

export function createCpuBrain(difficulty) {
  return {
    difficulty,
    reactionCooldown: 0,
    attackCooldown: 0,
    postAttackRest: 0,
    reactionDelay: 0,
    damageTally: 0,
    lastFoeHealth: null,
    mercy: false,
    plan: 'stalk',
    planFrames: 40,
  };
}

// Returns an input object in the same shape input.js returns for a
// human: { left, right, jump, block, light, heavy, projectile, dash }.
export function decideCpuAction(brain, me, foe, rng) {
  const input = {
    left: false, right: false, jump: false, block: false,
    light: false, heavy: false, projectile: false, dash: false,
  };
  // Mercy pacing, updated even while the CPU itself is mid-swing:
  // the brain watches the foe's health fall and keeps a decaying
  // tally of the damage it has dealt lately. Past the threshold it
  // backs off until the tally cools — sustained pressure is capped
  // no matter which fighter the CPU drives, so an idle player is
  // beaten slowly and a real match breathes.
  if (brain.lastFoeHealth === null) brain.lastFoeHealth = foe.health;
  if (foe.health < brain.lastFoeHealth) {
    brain.damageTally += brain.lastFoeHealth - foe.health;
  }
  brain.lastFoeHealth = foe.health;
  // The decay rate IS the CPU's long-run damage rate: ~2 HP a
  // second, with a burst allowance of one solid hit past the
  // threshold before the mercy rule engages. A big tally cools
  // slower than a small one, so one heavy blow buys a long lockout
  // instead of two heavies per window.
  const decay = brain.damageTally > 12 ? 1 / 40 : 1 / 28;
  brain.damageTally = Math.max(0, brain.damageTally - decay);
  if (brain.damageTally >= 12) brain.mercy = true;
  if (brain.mercy && brain.damageTally < 5) brain.mercy = false;

  if (me.state === 'ko' || me.state === 'attack' || me.hitstun > 0 || me.blockstun > 0) {
    return input;
  }
  if (brain.reactionCooldown > 0) brain.reactionCooldown -= 1;
  if (brain.attackCooldown > 0) brain.attackCooldown -= 1;
  if (brain.postAttackRest > 0) brain.postAttackRest -= 1;
  if (brain.reactionDelay > 0) brain.reactionDelay -= 1;
  if (brain.planFrames > 0) brain.planFrames -= 1;

  const distance = Math.abs(foe.x - me.x);
  const toward = foe.x > me.x ? 'right' : 'left';
  const reach = longestReach(me.def);
  const foeAttacking = foe.state === 'attack';

  // A foe winding up inside our range: block, with a chance that grows
  // with difficulty and shrinks when we are already hurt. The reaction
  // delay means the read is never frame-perfect.
  if (foeAttacking && brain.reactionDelay <= 0 && distance < reach + 60
    && brain.reactionCooldown <= 0) {
    const blockChance = 0.25 + brain.difficulty * 0.45;
    if (rng() < blockChance) {
      input.block = true;
      brain.reactionCooldown = 24 + Math.floor(rng() * 20);
      brain.reactionDelay = 10 + Math.floor(rng() * 14);
      return input;
    }
    brain.reactionDelay = 8 + Math.floor(rng() * 10);
  }

  // Hurt and cornered: back off and breathe. Dealing heavy damage
  // lately: the same — the mercy rule outranks every other plan.
  if (brain.mercy) {
    brain.plan = 'stalk';
    brain.planFrames = Math.max(brain.planFrames, 20);
  } else if (me.health <= 25 && distance < 140 && brain.planFrames <= 0) {
    brain.plan = 'retreat';
    brain.planFrames = 30 + Math.floor(rng() * 30);
  } else if (brain.planFrames <= 0) {
    if (distance > reach * 0.75) {
      // Mostly close in — but sometimes stalk: hold position a beat
      // and let the player make the first mistake.
      brain.plan = rng() < 0.22 ? 'stalk' : 'approach';
      brain.planFrames = brain.plan === 'stalk'
        ? 24 + Math.floor(rng() * 30)
        : 26 + Math.floor(rng() * 30);
    } else {
      brain.plan = 'fight';
      brain.planFrames = 20 + Math.floor(rng() * 25);
    }
  }

  if (brain.plan === 'retreat') {
    input[toward === 'right' ? 'left' : 'right'] = true;
    if (rng() < 0.02) input.jump = true;
    return input;
  }

  if (brain.plan === 'stalk') {
    // In the breather after a swing, or just sizing the player up:
    // no walking, no attacking — a readable pause in the tempo.
    return input;
  }

  if (brain.plan === 'approach') {
    input[toward] = true;
    if (distance > 320 && rng() < 0.05) input.dash = true;
    if (distance > 200 && rng() < 0.015) input.jump = true;
    // Pip throws its spark from far away instead of walking in.
    if (me.def.projectile && distance > 260 && distance < 520
      && me.projectileCooldown <= 0 && rng() < 0.06) {
      input.projectile = true;
      brain.postAttackRest = 40 + Math.floor(rng() * 30);
    }
    return input;
  }

  // In range ('fight'): strike — but only outside the breather after
  // the last swing. Light when close and quick, heavy when the foe
  // just whiffed or stands still.
  if (brain.attackCooldown <= 0 && brain.postAttackRest <= 0) {
    const lightReach = me.def.moves.light.reach;
    const heavyReach = me.def.moves.heavy.reach;
    const breather = () => {
      brain.attackCooldown = 30 + Math.floor(rng() * 26);
      brain.postAttackRest = 60 + Math.floor(rng() * 40);
      brain.plan = 'stalk';
      brain.planFrames = brain.postAttackRest;
    };
    if (distance <= lightReach * 0.9 && rng() < 0.5) {
      input.light = true;
      breather();
    } else if (distance <= heavyReach * 0.9 && rng() < 0.28) {
      input.heavy = true;
      breather();
    } else if (distance <= lightReach && rng() < 0.26) {
      input.light = true;
      breather();
    }
  }
  return input;
}
