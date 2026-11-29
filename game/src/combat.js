// combat.js — what happens when a strike lands in TRIPLE CLASH ARENA.
//
// Hitstop freezes both fighters for a few frames on a clean hit, so a
// blow reads as a blow. A spark bursts where the strike connects, a
// damage number floats up, and the defender is knocked back into
// hitstun. A blocking defender takes chip damage instead, plays a guard
// spark and a shorter blockstun. Projectiles are their own little
// fighters: they fly, they can be blocked, and they vanish on impact.

import { ARENA, FIGHTER_SCALE } from './fighters.js';
import { bodyBox, boxesOverlap, getMoveData, moveWindowAt, strikeHitbox } from './moves.js';
import { endRound } from './engine.js';

// A seeded RNG (mulberry32) so sparks and damage-number drift are
// deterministic for a given seed — the staged screenshots render the
// same frame every time.
export function createSeededRng(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function enterHitstop(match, frames) {
  match.hitstop = Math.max(match.hitstop, frames);
}

// Feedback tiers, straight from the game-feel skill: every landed hit
// fires one tier's whole bundle — trauma for the camera shake, a spark
// count, a hit-stop length — so a jab and a hammer blow never feel the
// same weight. Trauma only ever moves the render offset (render.js);
// it never touches a body or the simulation.
export const FEEDBACK_TIERS = {
  small: { trauma: 0.15, sparks: 5, hitstop: 2 },
  medium: { trauma: 0.4, sparks: 10, hitstop: 3 },
  large: { trauma: 0.85, sparks: 28, hitstop: 7 },
  ko: { trauma: 1, sparks: 36, hitstop: 10 },
};

export function tierForDamage(damage) {
  return damage >= 13 ? 'large' : 'medium';
}

export function addTrauma(match, amount) {
  match.trauma = Math.min(1, match.trauma + amount);
}

export function spawnHitSpark(match, x, y, colour, rng, big) {
  const count = big ? FEEDBACK_TIERS.large.sparks : FEEDBACK_TIERS.medium.sparks;
  for (let i = 0; i < count; i += 1) {
    const angle = rng() * Math.PI * 2;
    // v3: bursts spread and print at the enlarged figure's scale.
    const speed = (2 + rng() * (big ? 8 : 5)) * FIGHTER_SCALE;
    match.sparks.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.5 * FIGHTER_SCALE,
      life: 14 + Math.floor(rng() * 10),
      maxLife: 24,
      size: (2 + rng() * (big ? 5 : 3)) * FIGHTER_SCALE,
      colour,
      streak: big && i % 3 === 0,
    });
  }
}

// An expanding ring at the contact point: the large tier's signature,
// gone in a quarter of a second.
export function spawnImpactRing(match, x, y, colour, big) {
  match.rings.push({
    x, y, colour,
    radius: (big ? 10 : 6) * FIGHTER_SCALE,
    growth: (big ? 3.4 : 2.4) * FIGHTER_SCALE,
    life: big ? 16 : 12,
    maxLife: big ? 16 : 12,
    width: (big ? 5 : 3) * FIGHTER_SCALE,
  });
}

// A flat dust burst along the floor: a body hitting the ground, a
// heavy landing, the moment a K.O.'d fighter settles.
export function spawnDustBurst(match, x, y, rng, count) {
  for (let i = 0; i < count; i += 1) {
    const drift = (rng() - 0.5) * 3.4;
    match.sparks.push({
      x: x + (rng() - 0.5) * 30 * FIGHTER_SCALE, y,
      vx: drift,
      vy: -0.4 - rng() * 0.9,
      life: 18 + Math.floor(rng() * 12),
      maxLife: 30,
      size: (3 + rng() * 4) * FIGHTER_SCALE,
      colour: '#a8a29e',
      streak: false,
      dust: true,
    });
  }
}

export function spawnDamageNumber(match, x, y, amount, blocked) {
  match.damageNumbers.push({
    x, y, amount, blocked,
    life: 45,
    age: 0,
    vy: -1.4,
    big: !blocked && amount >= 13,
  });
}

export function updateCombatEffects(match) {
  for (const spark of match.sparks) {
    spark.x += spark.vx;
    spark.y += spark.vy;
    spark.vy += spark.dust ? -0.01 : 0.25;
    spark.life -= 1;
  }
  match.sparks = match.sparks.filter((spark) => spark.life > 0);
  for (const ring of match.rings) {
    ring.radius += ring.growth;
    ring.life -= 1;
  }
  match.rings = match.rings.filter((ring) => ring.life > 0);
  for (const number of match.damageNumbers) {
    number.y += number.vy;
    number.age += 1;
    number.life -= 1;
  }
  match.damageNumbers = match.damageNumbers.filter((n) => n.life > 0);
  // Trauma decays in real time — this runs once per fixed step,
  // including through hitstop steps, so the shake never freezes
  // off-centre while the fighters are frozen.
  if (match.trauma > 0) {
    match.trauma = Math.max(0, match.trauma - 1.5 / 60);
  }
}

// Resolve one frame of attacks: while an attacker's move is in its
// active window and has not hit yet, test its hitbox against the
// defender's body box.
export function resolveAttacks(match, rng) {
  const pairs = [
    [match.playerOne, match.playerTwo],
    [match.playerTwo, match.playerOne],
  ];
  for (const [attacker, defender] of pairs) {
    if (attacker.state !== 'attack' || attacker.attackHasHit) continue;
    if (attacker.attackKind === 'projectile') {
      if (moveWindowAt(attacker.def.projectile, attacker.stateFrame) === 'startup') continue;
      if (attacker.stateFrame === attacker.def.projectile.startup) {
        launchProjectile(match, attacker);
      }
      continue;
    }
    const move = getMoveData(attacker.def, attacker.attackKind);
    if (moveWindowAt(move, attacker.stateFrame) !== 'active') continue;
    const hitbox = strikeHitbox(attacker, move);
    if (!boxesOverlap(hitbox, bodyBox(defender))) continue;
    attacker.attackHasHit = true;
    applyStrike(match, attacker, defender, move, hitbox, rng);
  }
  updateProjectiles(match, rng);
}

export function launchProjectile(match, owner) {
  const move = owner.def.projectile;
  match.projectiles.push({
    owner,
    x: owner.x + owner.facing * (owner.width / 2 + 8),
    y: owner.y - owner.height * 0.62,
    vx: owner.facing * move.speed,
    damage: move.damage,
    chip: move.chip,
    hitstop: move.hitstop,
    knockback: move.knockback,
    life: 90,
  });
}

export function updateProjectiles(match, rng) {
  for (const bolt of match.projectiles) {
    bolt.x += bolt.vx;
    bolt.life -= 1;
    const foe = bolt.owner === match.playerOne ? match.playerTwo : match.playerOne;
    if (foe.state !== 'ko' && boxesOverlap(
      { x: bolt.x - 10, y: bolt.y - 8, width: 20, height: 16 },
      bodyBox(foe),
    )) {
      bolt.life = 0;
      applyStrike(match, bolt.owner, foe, bolt.owner.def.projectile, {
        x: bolt.x - 10, y: bolt.y - 8, width: 20, height: 16,
      }, rng, true);
    }
  }
  match.projectiles = match.projectiles.filter(
    (bolt) => bolt.life > 0 && bolt.x > 20 && bolt.x < ARENA.width - 20,
  );
}

// Apply one landed strike: chip or full damage, hitstop, spark, damage
// number, knockback and stun — and a K.O. when health runs out.
export function applyStrike(match, attacker, defender, move, hitbox, rng, isProjectile) {
  const blocked = defender.blocking && defender.onGround
    && Math.sign(attacker.x - defender.x) === defender.facing;
  const hitX = defender.facing > 0
    ? defender.x - defender.width / 2
    : defender.x + defender.width / 2;
  const hitY = hitbox.y + hitbox.height / 2;
  if (blocked) {
    defender.health = Math.max(0, defender.health - move.chip);
    defender.blockstun = 10;
    defender.vx = -defender.facing * 1.5;
    defender.squash = 0.12;
    defender.squashVelocity = 0;
    spawnHitSpark(match, hitX, hitY, '#93c5fd', rng, false);
    spawnDamageNumber(match, defender.x, defender.y - defender.height * FIGHTER_SCALE - 30, move.chip, true);
    addTrauma(match, FEEDBACK_TIERS.small.trauma);
    enterHitstop(match, FEEDBACK_TIERS.small.hitstop);
    return;
  }
  const tier = FEEDBACK_TIERS[tierForDamage(move.damage)];
  const large = tier === FEEDBACK_TIERS.large;
  defender.health = Math.max(0, defender.health - move.damage);
  defender.hitstun = 10 + move.damage;
  defender.vx = -defender.facing * move.knockback * (large ? 0.55 : 0.4);
  defender.flash = 6;
  defender.squash = large ? 0.3 : 0.2;
  defender.squashVelocity = 0;
  spawnHitSpark(match, hitX, hitY, isProjectile ? '#bef264' : '#fbbf24', rng, large);
  if (large) spawnImpactRing(match, hitX, hitY, '#fde68a', true);
  spawnDamageNumber(match, defender.x, defender.y - defender.height * FIGHTER_SCALE - 30, move.damage, false);
  addTrauma(match, tier.trauma);
  enterHitstop(match, move.hitstop);
  if (defender.health <= 0) {
    defender.state = 'ko';
    defender.stateFrame = 0;
    defender.vx = 0;
    addTrauma(match, FEEDBACK_TIERS.ko.trauma);
    enterHitstop(match, FEEDBACK_TIERS.ko.hitstop);
    match.slowmo = 30;
    spawnImpactRing(match, hitX, hitY, '#fca5a5', true);
    spawnDustBurst(match, defender.x, ARENA.groundY + 4, rng, 14);
    match.roundWinner = attacker;
    endRound(match);
  }
}
