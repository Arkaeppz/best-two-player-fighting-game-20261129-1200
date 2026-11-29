// moves.js — frame data for every strike in TRIPLE CLASH ARENA.
//
// A move is three windows: startup (the wind-up, no hitbox yet),
// active (the hitbox is out) and recovery (the fighter cannot act).
// The select screen prints these numbers beside each move so a match-up
// can be learned before the first round, and the engine steps through
// the same windows frame by frame.

export function getMoveData(fighter, kind) {
  if (kind === 'projectile') return fighter.projectile;
  return fighter.moves[kind];
}

export function moveTotalFrames(move) {
  return move.startup + move.active + move.recovery;
}

// Which window a move is in at a given frame of its animation, or null
// once the move is over. The combat code only tests a hitbox while the
// window is 'active'.
export function moveWindowAt(move, frame) {
  if (frame < move.startup) return 'startup';
  if (frame < move.startup + move.active) return 'active';
  if (frame < moveTotalFrames(move)) return 'recovery';
  return null;
}

// One line of frame data for the select-screen cards, e.g.
// "Tusuk Cepat — reach 148 · 6/4/14 · 6 dmg".
export function describeMove(move) {
  return `${move.label} — reach ${move.reach} · ${move.startup}/${move.active}/${move.recovery} · ${move.damage} dmg`;
}

// The hitbox of a grounded strike: a rectangle reaching forward from
// the attacker's front edge for the move's reach, covering the torso.
// Returned in arena coordinates; the caller decides whether it overlaps
// the defender's body box.
export function strikeHitbox(attacker, move) {
  const front = attacker.facing > 0
    ? attacker.x + attacker.width / 2
    : attacker.x - attacker.width / 2;
  const left = attacker.facing > 0 ? front : front - move.reach;
  return {
    x: left,
    y: attacker.y - attacker.height * 0.82,
    width: move.reach,
    height: attacker.height * 0.62,
  };
}

export function boxesOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x
    && a.y < b.y + b.height && a.y + a.height > b.y;
}

// The body box a strike must overlap: slightly narrower than the drawn
// sprite so near misses read as misses.
export function bodyBox(fighter) {
  return {
    x: fighter.x - fighter.width * 0.42,
    y: fighter.y - fighter.height,
    width: fighter.width * 0.84,
    height: fighter.height,
  };
}
