// render.js — the canvas renderer of TRIPLE CLASH ARENA.
//
// Fighters are drawn as articulated vector figures, not sprites and
// not single flat shapes: head, torso, two-bone arms and legs and a
// weapon, every part with an outline, a two-tone shade and a rim of
// light — warm from the forge side of the yard, cool from the dusk
// side. v3 draws the whole figure FIGHTER_SCALE larger around its
// feet against the painted stage, so the duel fills the frame; the
// simulation underneath is untouched. A pose is built from joint
// angles the state machine drives, so a strike has anticipation (the
// wind back), a snap through the active window and follow-through
// (the overshoot settling) — and the drawing never disagrees with
// the physics. The camera carries the game-feel layer: trauma-based
// shake and a whisper of zoom punch, applied to the world only —
// the HUD never shakes, and no body ever moves because of it.

import { ARENA, FIGHTER_SCALE } from './fighters.js';
import { drawStageBackground, STAGE } from './stages.js';

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

export function easeInQuad(t) {
  return t * t;
}

// Overshoot: shoots ~10% past the target and settles back onto it.
export function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const m = t - 1;
  return 1 + c3 * m * m * m + c1 * m * m;
}

export function renderGame(ctx, match, timeSeconds) {
  ctx.clearRect(0, 0, ARENA.width, ARENA.height);
  ctx.save();
  applyCameraShake(ctx, match, timeSeconds);
  drawStageBackground(ctx, STAGE, ARENA.width, ARENA.height, ARENA.groundY, timeSeconds);
  drawGroundShadow(ctx, match.playerOne);
  drawGroundShadow(ctx, match.playerTwo);
  // The farther fighter draws first so the nearer one overlaps cleanly.
  const [back, front] = match.playerOne.y <= match.playerTwo.y
    ? [match.playerOne, match.playerTwo]
    : [match.playerTwo, match.playerOne];
  drawFighter(ctx, back, timeSeconds);
  drawFighter(ctx, front, timeSeconds);
  drawProjectiles(ctx, match);
  drawImpactRings(ctx, match);
  drawSparks(ctx, match);
  drawDamageNumbers(ctx, match);
  ctx.restore();
}

// Trauma shake, per the game-feel skill: the offset is trauma², so
// light hits barely nudge the frame and heavy ones punch; the axes
// are summed sines at unrelated rates (smooth, never a random buzz);
// trauma itself decays in real time inside combat.js. A breath of
// zoom (≤3%) rides the same curve for the large tier.
export function applyCameraShake(ctx, match, timeSeconds) {
  const trauma = match.trauma ?? 0;
  if (trauma <= 0) return;
  const shake = trauma * trauma;
  const t = timeSeconds * 30;
  const ox = 15 * shake * (0.6 * Math.sin(t * 1.7) + 0.4 * Math.sin(t * 2.3 + 1.3));
  const oy = 11 * shake * (0.6 * Math.sin(t * 2.9 + 0.7) + 0.4 * Math.sin(t * 1.9));
  const zoom = 1 + 0.03 * shake;
  ctx.translate(ARENA.width / 2, ARENA.height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-ARENA.width / 2 + ox, -ARENA.height / 2 + oy);
}

export function drawGroundShadow(ctx, fighter) {
  // v3: the shadow stretches with the enlarged figure — wider and
  // softer than v2's, so the bigger body sits IN the painted yard.
  const width = fighter.width * 1.15 * FIGHTER_SCALE;
  const squash = fighter.onGround ? 1 : Math.max(0.4, 1 - (ARENA.groundY - fighter.y) / 260);
  ctx.save();
  ctx.translate(fighter.x, ARENA.groundY + 10);
  ctx.scale(1, 0.2);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, width * squash);
  glow.addColorStop(0, 'rgba(0, 0, 0, 0.46)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, width * squash, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// --- Poses ---------------------------------------------------------------
//
// A pose is joint angles (radians, 0 = hanging straight down,
// positive = swung toward the foe) plus torso lean, crouch and the
// weapon's angle/extension. fighterPose derives it from the state
// machine; the attack branch runs the three animation beats —
// anticipation eases IN, the strike snaps OUT, recovery overshoots
// and settles.

export function fighterPose(fighter, timeSeconds) {
  const pose = {
    lean: 0.05, crouch: 0, headTilt: 0, bob: 0,
    frontArm: [0.25, -0.35], backArm: [-0.2, -0.3],
    frontLeg: [0.1, 0.06], backLeg: [-0.14, 0.1],
    weaponAngle: -0.5, weaponExtend: 0.25,
  };
  const id = fighter.def.id;
  // Resting weapon carry differs per fighter: Sable's spear rests
  // level, Bram's hammer rides his shoulder, Pip's fists stay up.
  if (id === 'SABLE') { pose.weaponAngle = -0.25; pose.weaponExtend = 0.45; }
  if (id === 'BRAM') { pose.weaponAngle = -2.35; pose.weaponExtend = 0.3; }
  if (id === 'PIP') {
    pose.weaponAngle = 0; pose.weaponExtend = 0;
    pose.frontArm = [0.85, -1.05]; pose.backArm = [0.55, -0.95];
  }
  if (fighter.state === 'ko') return pose;
  if (fighter.state === 'idle') {
    pose.bob = Math.sin(timeSeconds * 2.4 + fighter.x) * 2;
    if (id === 'PIP') pose.bob = Math.sin(timeSeconds * 4.2 + fighter.x) * 2.4;
  }
  if (fighter.state === 'walk') {
    const swing = Math.sin(fighter.walkCycle * 0.45);
    pose.frontLeg = [swing * 0.55, Math.max(0, -swing) * 0.5];
    pose.backLeg = [-swing * 0.55, Math.max(0, swing) * 0.5];
    pose.frontArm = [0.25 - swing * 0.22, -0.35];
    pose.backArm = [-0.2 + swing * 0.22, -0.3];
    pose.lean = 0.12;
    pose.bob = Math.abs(Math.sin(fighter.walkCycle * 0.45)) * 2;
  }
  if (fighter.state === 'jump') {
    pose.frontLeg = [0.55, 0.75];
    pose.backLeg = [-0.35, 0.95];
    pose.frontArm = [0.7, -0.5];
    pose.backArm = [-0.6, -0.4];
    pose.lean = 0.1;
  }
  if (fighter.state === 'block') {
    pose.crouch = 0.22;
    pose.lean = -0.07;
    pose.frontArm = [1.95, -1.25];
    pose.backArm = [0.4, -0.7];
    pose.frontLeg = [0.28, 0.3];
    pose.backLeg = [-0.3, 0.25];
    if (id === 'SABLE') pose.weaponAngle = -1.15;
    if (id === 'BRAM') pose.weaponAngle = -1.5;
  }
  if (fighter.state === 'hitstun') {
    pose.lean = -0.34;
    pose.headTilt = -0.3;
    pose.frontArm = [-0.55, -0.25];
    pose.backArm = [-0.85, -0.35];
    pose.frontLeg = [0.3, 0.15];
    pose.backLeg = [-0.38, 0.2];
  }
  if (fighter.state === 'attack') applyAttackPose(fighter, pose);
  return pose;
}

export function applyAttackPose(fighter, pose) {
  const move = fighter.attackKind === 'projectile'
    ? fighter.def.projectile
    : fighter.def.moves[fighter.attackKind];
  if (!move) return;
  const frame = fighter.stateFrame;
  const id = fighter.def.id;
  const kind = fighter.attackKind;
  let extend;
  let phase;
  if (frame < move.startup) {
    const wind = easeInQuad(frame / Math.max(1, move.startup));
    extend = -0.35 * wind;
    phase = { wind, snap: 0, settle: 0 };
  } else if (frame < move.startup + move.active) {
    const actP = (frame - move.startup) / Math.max(1, move.active);
    extend = easeOutCubic(Math.min(1, actP * 2.5));
    phase = { wind: 1, snap: extend, settle: 0 };
  } else {
    const recP = Math.min(1, (frame - move.startup - move.active) / Math.max(1, move.recovery));
    extend = 1.12 - 0.77 * easeOutCubic(recP);
    phase = { wind: 1, snap: 1, settle: recP };
  }
  const settle = easeOutCubic(phase.settle);
  pose.weaponExtend = extend;

  if (id === 'SABLE') {
    // A level thrust: the whole body coils back, then drives through
    // the spear — shoulders square, front arm straight at contact.
    pose.lean = -0.1 * phase.wind + 0.3 * phase.snap - 0.24 * settle;
    pose.crouch = 0.16 * phase.wind;
    pose.weaponAngle = -0.06 - 0.14 * phase.wind + 0.1 * settle;
    pose.frontArm = [0.35 + 1.15 * extend, -0.25 + 0.2 * extend];
    pose.backArm = [-0.3 - 0.5 * extend, -0.4];
    pose.frontLeg = [0.15 + 0.3 * phase.snap, 0.1];
    pose.backLeg = [-0.2 - 0.35 * phase.snap, 0.12];
  } else if (id === 'BRAM') {
    // The hammer goes up before it comes down: raised overhead in
    // the wind-up, swept through a big arc, finishing low and long.
    const raised = kind === 'heavy' ? -2.05 : -1.35;
    const landed = kind === 'heavy' ? 0.95 : 0.6;
    pose.weaponAngle = phase.snap > 0
      ? raised + (landed - raised) * easeOutCubic(Math.min(1, phase.snap * 1.6)) - 0.25 * settle
      : 0.45 + (raised - 0.45) * phase.wind;
    pose.lean = -0.14 * phase.wind + 0.34 * phase.snap - 0.26 * settle;
    pose.crouch = (kind === 'heavy' ? 0.2 : 0.12) * phase.wind + 0.14 * phase.snap;
    pose.frontArm = [0.3 + 1.3 * phase.snap, -0.3 + 0.25 * phase.snap];
    pose.backArm = [-0.25 - 0.4 * phase.snap, -0.35];
    pose.frontLeg = [0.2 + 0.22 * phase.snap, 0.14];
    pose.backLeg = [-0.24 - 0.2 * phase.snap, 0.16];
  } else if (kind === 'heavy') {
    // Pip's spin kick: the FRONT LEG is the weapon — chambered in
    // the wind-up, snapped out high, body leaned away for balance.
    pose.lean = 0.08 * phase.wind - 0.22 * phase.snap + 0.14 * settle;
    pose.frontLeg = [0.4 + 1.15 * extend, 0.85 - 0.8 * Math.max(0, extend)];
    pose.backLeg = [-0.12, 0.08];
    pose.frontArm = [-0.5 - 0.4 * phase.snap, -0.5];
    pose.backArm = [0.7 + 0.4 * phase.snap, -0.6];
    pose.weaponExtend = 0;
  } else if (kind === 'projectile') {
    // Palm out, other hand chambered at the hip, a little crouch.
    pose.lean = -0.06 * phase.wind + 0.18 * phase.snap - 0.12 * settle;
    pose.crouch = 0.14 * phase.wind;
    pose.frontArm = [0.3 + 1.25 * extend, -0.2 + 0.18 * extend];
    pose.backArm = [0.5, -1.15];
  } else {
    // The jab: a short straight line from the guard, shoulder in.
    pose.lean = -0.05 * phase.wind + 0.22 * phase.snap - 0.16 * settle;
    pose.frontArm = [0.5 + 1.05 * extend, -0.9 + 0.85 * extend];
    pose.backArm = [0.55, -0.95];
    pose.frontLeg = [0.18 + 0.2 * phase.snap, 0.1];
  }
}

// --- Drawing -------------------------------------------------------------

export function fighterPalette(fighter) {
  const def = fighter.def;
  if (fighter.flash > 0) {
    return {
      colour: '#ffffff', dark: '#e7e5e4', accent: '#ffffff',
      light: '#ffffff', skin: '#ffffff', outline: '#d6d3d1',
      rim: '#ffffff',
      wood: '#f5f5f4', steel: '#ffffff', steelDark: '#e7e5e4',
    };
  }
  return {
    colour: def.colour, dark: def.dark, accent: def.accent,
    light: def.light, skin: def.skin, outline: def.outline,
    // v3 rim light follows the painted yard: a fighter on the forge
    // side of the frame is rimmed warm by the fire at the left; a
    // fighter on the far side is rimmed cool by the dusk sky.
    rim: (fighter.x ?? 0) <= ARENA.width / 2 ? '#ffd9a0' : '#b8ccf5',
    wood: '#78350f', steel: '#e7e5e4', steelDark: '#57534e',
  };
}

export function limbPoint(x, y, angle, length) {
  return [x + Math.sin(angle) * length, y + Math.cos(angle) * length];
}

// Two-bone IK: the shoulder angles that put the hand on a target —
// used so Sable's back hand truly grips the spear shaft.
export function solveTwoBone(x, y, tx, ty, l1, l2, bend) {
  let dx = tx - x;
  let dy = ty - y;
  let dist = Math.hypot(dx, dy);
  const maxDist = (l1 + l2) * 0.999;
  if (dist > maxDist) { dx *= maxDist / dist; dy *= maxDist / dist; dist = maxDist; }
  if (dist < 0.001) { dx = 0; dy = 0.001; dist = 0.001; }
  const base = Math.atan2(dx, dy);
  const cosElbow = Math.min(1, Math.max(-1, (l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2)));
  const elbow = Math.PI - Math.acos(cosElbow);
  const cosShoulder = Math.min(1, Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
  const shoulder = base - bend * Math.acos(cosShoulder);
  return [shoulder, bend * elbow];
}

// One limb in three passes: outline, body colour, then a shade pass
// low and behind and a rim pass high — the two-tone + rim treatment
// every part of every fighter gets.
export function drawLimb(ctx, x, y, angles, l1, l2, width, pal, colour) {
  const [jx, jy] = limbPoint(x, y, angles[0], l1);
  const [ex, ey] = limbPoint(jx, jy, angles[0] + angles[1], l2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const passes = [
    [width + 4.5, pal.outline, 0, 0, 1],
    [width, colour, 0, 0, 1],
    [width * 0.45, pal.dark, -width * 0.16, width * 0.2, 0.4],
    [Math.max(1.4, width * 0.2), pal.rim, width * 0.1, -width * 0.28, 0.85],
  ];
  for (const [w, c, ox, oy, alpha] of passes) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x + ox, y + oy);
    ctx.lineTo(jx + ox, jy + oy);
    ctx.lineTo(ex + ox, ey + oy);
    ctx.stroke();
    ctx.restore();
  }
  return [ex, ey];
}

export function drawFighter(ctx, fighter, timeSeconds) {
  const def = fighter.def;
  if (fighter.state === 'ko') {
    drawKnockedOutFighter(ctx, fighter, timeSeconds);
    return;
  }
  const pose = fighterPose(fighter, timeSeconds);
  const pal = fighterPalette(fighter);
  const h = def.height;
  const squash = fighter.squash ?? 0;
  const sx = 1 + squash * 0.6;
  const sy = 1 - squash * 0.8;
  const hipY = -h * 0.46 + pose.crouch * h * 0.1;
  ctx.save();
  ctx.translate(fighter.x, fighter.y - pose.bob);
  // v3: the whole figure is drawn FIGHTER_SCALE larger around its
  // feet, so every proportion, pose and weapon length the v2 rig
  // calibrated scales together and the feet stay on the ground line.
  ctx.scale(fighter.facing * sx * FIGHTER_SCALE, sy * FIGHTER_SCALE);
  // Legs stay planted; the upper body leans around the hips.
  drawFighterLegs(ctx, fighter, pose, pal, hipY);
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(pose.lean * 0.4);
  ctx.translate(0, -hipY);
  drawFighterBackArm(ctx, fighter, pose, pal, hipY);
  drawFighterTorso(ctx, fighter, pose, pal, hipY);
  drawFighterHead(ctx, fighter, pose, pal, hipY);
  drawFighterFrontArmAndWeapon(ctx, fighter, pose, pal, hipY, timeSeconds);
  ctx.restore();
  ctx.restore();
  if (fighter.state === 'block') {
    drawGuardEffect(ctx, fighter, timeSeconds);
  }
}

export function drawFighterLegs(ctx, fighter, pose, pal, hipY) {
  const h = fighter.def.height;
  const upper = h * 0.23;
  const lower = h * 0.23;
  const width = fighter.def.id === 'BRAM' ? 12.5 : 9;
  const boot = fighter.def.id === 'PIP' ? pal.accent : pal.dark;
  drawLimb(ctx, -5, hipY, pose.backLeg, upper, lower, width, pal, pal.dark);
  drawLimb(ctx, 5, hipY, pose.frontLeg, upper, lower, width, pal, pal.dark);
  // Boots: a short forward tick at each foot.
  for (const angles of [pose.backLeg, pose.frontLeg]) {
    const [jx, jy] = limbPoint(angles === pose.backLeg ? -5 : 5, hipY, angles[0], upper);
    const [fx, fy] = limbPoint(jx, jy, angles[0] + angles[1], lower);
    ctx.strokeStyle = boot;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx - 2, fy);
    ctx.lineTo(fx + 8, fy);
    ctx.stroke();
  }
}

export function drawFighterBackArm(ctx, fighter, pose, pal, hipY) {
  const h = fighter.def.height;
  // Sable's back hand grips the spear shaft behind the front hand:
  // solve for it once the weapon line is known.
  if (fighter.def.id === 'SABLE' && fighter.state !== 'block') {
    const shoulder = [-5, hipY - h * 0.38];
    const front = frontHandPoint(fighter, pose, hipY);
    const dir = [Math.cos(pose.weaponAngle), Math.sin(pose.weaponAngle)];
    const grip = [front[0] - dir[0] * 44, front[1] - dir[1] * 44];
    const angles = solveTwoBone(shoulder[0], shoulder[1], grip[0], grip[1], h * 0.19, h * 0.18, -1);
    drawLimb(ctx, shoulder[0], shoulder[1], angles, h * 0.19, h * 0.18, 7.5, pal, pal.dark);
    return;
  }
  drawLimb(ctx, -5, hipY - h * 0.38, pose.backArm, h * 0.19, h * 0.18, 7.5, pal, pal.dark);
}

export function frontHandPoint(fighter, pose, hipY) {
  const h = fighter.def.height;
  const shoulder = [6, hipY - h * 0.38];
  const [jx, jy] = limbPoint(shoulder[0], shoulder[1], pose.frontArm[0], h * 0.2);
  return limbPoint(jx, jy, pose.frontArm[0] + pose.frontArm[1], h * 0.19);
}

export function drawFighterTorso(ctx, fighter, pose, pal, hipY) {
  const def = fighter.def;
  const h = def.height;
  const top = hipY - h * 0.46;
  ctx.lineJoin = 'round';
  if (def.id === 'SABLE') {
    // Long teal cloak, flaring to the ground, a pale front stripe.
    ctx.beginPath();
    ctx.moveTo(-12, top);
    ctx.lineTo(13, top);
    ctx.lineTo(19, hipY + h * 0.34);
    ctx.lineTo(23, 0);
    ctx.lineTo(-21, 0);
    ctx.lineTo(-17, hipY + h * 0.3);
    ctx.closePath();
    ctx.fillStyle = pal.colour;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Shade: the back half of the cloak, a tone down.
    ctx.beginPath();
    ctx.moveTo(-12, top);
    ctx.lineTo(0, top);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-21, 0);
    ctx.lineTo(-17, hipY + h * 0.3);
    ctx.closePath();
    ctx.fillStyle = pal.dark;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Rim light down the front edge.
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(13, top + 3);
    ctx.lineTo(19, hipY + h * 0.34);
    ctx.lineTo(22, -2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Belt and front stripe.
    ctx.fillStyle = pal.dark;
    ctx.fillRect(-13, top + 2, 27, 7);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, top + 12, 4, hipY - top - 6);
  } else if (def.id === 'BRAM') {
    // Barrel chest in a smith's shirt, leather apron over it.
    const midY = (top + hipY) / 2;
    ctx.beginPath();
    ctx.ellipse(0, midY, 27, (hipY - top) / 2 + 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.colour;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-8, midY + 6, 16, (hipY - top) / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.dark;
    ctx.globalAlpha = 0.45;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Apron.
    ctx.beginPath();
    ctx.moveTo(-17, top + 16);
    ctx.lineTo(19, top + 16);
    ctx.lineTo(15, hipY + 8);
    ctx.lineTo(-14, hipY + 8);
    ctx.closePath();
    ctx.fillStyle = '#8a5a2b';
    if (fighter.flash > 0) ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Apron straps and the belt line.
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-12, top + 4);
    ctx.lineTo(-6, top + 16);
    ctx.moveTo(13, top + 4);
    ctx.lineTo(7, top + 16);
    ctx.stroke();
    ctx.fillStyle = pal.accent;
    ctx.fillRect(-15, top + 24, 31, 4);
    // Rim light on the chest's front curve.
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, midY, 27, (hipY - top) / 2 + 8, 0, -0.7, 0.7);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else {
    // Pip's cropped yellow hoodie, pocket and hem band.
    ctx.beginPath();
    ctx.moveTo(-14, top);
    ctx.lineTo(15, top);
    ctx.lineTo(18, hipY + 4);
    ctx.lineTo(-17, hipY + 4);
    ctx.closePath();
    ctx.fillStyle = pal.colour;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-14, top);
    ctx.lineTo(-2, top);
    ctx.lineTo(-5, hipY + 4);
    ctx.lineTo(-17, hipY + 4);
    ctx.closePath();
    ctx.fillStyle = pal.dark;
    ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(15, top + 3);
    ctx.lineTo(17.5, hipY);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Zipper, pocket, hem.
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(2, top + 4);
    ctx.lineTo(2, hipY - 6);
    ctx.stroke();
    ctx.strokeRect(-9, hipY - 14, 15, 9);
    ctx.fillStyle = pal.dark;
    ctx.fillRect(-16, hipY - 2, 33, 6);
    // The scarf, trailing behind with a life of its own.
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    const sway = Math.sin(fighter.walkCycle * 0.3 + fighter.x * 0.05) * 4;
    ctx.beginPath();
    ctx.moveTo(-11, top + 5);
    ctx.quadraticCurveTo(-30, top + sway, -42, top + 10 + sway);
    ctx.stroke();
  }
  void pose;
}

export function drawFighterHead(ctx, fighter, pose, pal, hipY) {
  const def = fighter.def;
  const h = def.height;
  const headY = hipY - h * 0.52;
  ctx.save();
  ctx.translate(3, headY);
  ctx.rotate(pose.headTilt * 0.5);
  // Face: skin, a shade crescent low, an outline, one eye on the foe.
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fillStyle = pal.skin;
  ctx.fill();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-2, 3, 10.5, 0.35, 2.2);
  ctx.strokeStyle = pal.dark;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  if (fighter.flash > 0) ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(6.5, -2, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(7.6, -2, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // Determined brow.
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(3, -7);
  ctx.lineTo(10, -5.5);
  ctx.stroke();
  if (def.id === 'SABLE') {
    // Pointed teal hood over the head, jewel at its tip.
    ctx.beginPath();
    ctx.moveTo(-12, 3);
    ctx.quadraticCurveTo(-15, -20, 2, -27);
    ctx.quadraticCurveTo(17, -21, 14, 1);
    ctx.quadraticCurveTo(5, -9, -12, 3);
    ctx.closePath();
    ctx.fillStyle = pal.colour;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(13, -2);
    ctx.quadraticCurveTo(15, -16, 5, -24);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(2, -27, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (def.id === 'BRAM') {
    // Smith's bandana and a full beard.
    ctx.fillStyle = pal.dark;
    ctx.fillRect(-12, -13, 27, 8);
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-12, -13, 27, 8);
    ctx.beginPath();
    ctx.moveTo(-11, -9);
    ctx.lineTo(-19, -14);
    ctx.lineTo(-12, -3);
    ctx.closePath();
    ctx.fillStyle = pal.dark;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-9, 5);
    ctx.lineTo(12, 5);
    ctx.lineTo(5, 23);
    ctx.lineTo(-3, 21);
    ctx.closePath();
    ctx.fillStyle = fighter.flash > 0 ? '#ffffff' : '#92400e';
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    // Pip's hood up with the peak forward, a tuft of hair escaping.
    ctx.beginPath();
    ctx.arc(0, -2, 15.5, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fillStyle = pal.dark;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9, -13);
    ctx.lineTo(27, -7);
    ctx.lineTo(10, -2);
    ctx.closePath();
    ctx.fillStyle = pal.colour;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.stroke();
    ctx.strokeStyle = fighter.flash > 0 ? '#ffffff' : '#92400e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-2, -13);
    ctx.quadraticCurveTo(2, -19, 6, -13);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawFighterFrontArmAndWeapon(ctx, fighter, pose, pal, hipY, timeSeconds) {
  const def = fighter.def;
  const h = def.height;
  const shoulder = [6, hipY - h * 0.38];
  // Sleeved arms for Sable and Bram (cloak sleeve, work shirt);
  // Pip's bare forearm is skin.
  const armColour = def.id === 'PIP' ? pal.skin : pal.colour;
  const hand = drawLimb(ctx, shoulder[0], shoulder[1], pose.frontArm,
    h * 0.2, h * 0.19, 8, pal, armColour);
  const angle = pose.weaponAngle;
  const dir = [Math.cos(angle), Math.sin(angle)];
  if (def.id === 'SABLE') {
    // The spear: shaft through the front hand, butt behind it where
    // the back hand grips, head at the reach the pose extends to.
    // The drawn length matches the move's real reach, so the tip
    // stops inside the foe it hits — never out of their back.
    const fullReach = 24 + pose.weaponExtend * 80;
    const butt = [hand[0] - dir[0] * 46, hand[1] - dir[1] * 46];
    const tip = [hand[0] + dir[0] * fullReach, hand[1] + dir[1] * fullReach];
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(butt[0], butt[1]);
    ctx.lineTo(tip[0], tip[1]);
    ctx.stroke();
    ctx.strokeStyle = pal.wood;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(butt[0], butt[1]);
    ctx.lineTo(tip[0], tip[1]);
    ctx.stroke();
    // Spearhead and its accent tassel.
    const perp = [-dir[1], dir[0]];
    ctx.beginPath();
    ctx.moveTo(tip[0] + dir[0] * 15, tip[1] + dir[1] * 15);
    ctx.lineTo(tip[0] - perp[0] * 5, tip[1] - perp[1] * 5);
    ctx.lineTo(tip[0] + dir[0] * 3, tip[1] + dir[1] * 3);
    ctx.lineTo(tip[0] + perp[0] * 5, tip[1] + perp[1] * 5);
    ctx.closePath();
    ctx.fillStyle = pal.steel;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(tip[0] - dir[0] * 4, tip[1] - dir[1] * 4 + 5, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (def.id === 'BRAM') {
    // The hammer: handle along the weapon angle, a two-tone head
    // across its end. At rest it rides the shoulder (angle ≈ -2.35).
    const handleLen = 40;
    const end = [hand[0] + dir[0] * handleLen, hand[1] + dir[1] * handleLen];
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(hand[0] - dir[0] * 8, hand[1] - dir[1] * 8);
    ctx.lineTo(end[0], end[1]);
    ctx.stroke();
    ctx.strokeStyle = pal.wood;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(hand[0] - dir[0] * 8, hand[1] - dir[1] * 8);
    ctx.lineTo(end[0], end[1]);
    ctx.stroke();
    ctx.save();
    ctx.translate(end[0], end[1]);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillStyle = pal.steelDark;
    ctx.fillRect(-7, -15, 30, 26);
    ctx.fillStyle = pal.steel;
    ctx.fillRect(-7, -15, 30, 6);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(-7, -4, 30, 4);
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2;
    ctx.strokeRect(-7, -15, 30, 26);
    ctx.restore();
  } else {
    // Pip's wrapped fist; mid-jab it carries a spark, and the
    // projectile pose opens the palm around a charged orb.
    ctx.beginPath();
    ctx.arc(hand[0], hand[1], 7.5, 0, Math.PI * 2);
    ctx.fillStyle = pal.accent;
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(hand[0] - 6, hand[1] - 2);
    ctx.lineTo(hand[0] + 6, hand[1] + 1);
    ctx.moveTo(hand[0] - 5, hand[1] + 3);
    ctx.lineTo(hand[0] + 5, hand[1] - 4);
    ctx.stroke();
    const charging = fighter.state === 'attack' && fighter.attackKind === 'projectile';
    if (charging || pose.weaponExtend > 0.85) {
      const orbR = charging ? 6 + Math.sin(timeSeconds * 18) * 1.2 : 5;
      const glow = ctx.createRadialGradient(hand[0] + 10, hand[1], 1, hand[0] + 10, hand[1], 16);
      glow.addColorStop(0, 'rgba(254, 252, 232, 0.95)');
      glow.addColorStop(0.5, 'rgba(190, 242, 100, 0.75)');
      glow.addColorStop(1, 'rgba(190, 242, 100, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(hand[0] + 10, hand[1], 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fefce8';
      ctx.beginPath();
      ctx.arc(hand[0] + 10, hand[1], orbR * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawGuardEffect(ctx, fighter, timeSeconds) {
  // A blue guard arc in front of the blocker, pulsing while held.
  // v3: the arc rides at the enlarged figure's front edge.
  const pulse = 0.55 + Math.sin(timeSeconds * 9) * 0.15;
  const gx = fighter.x + fighter.facing * (fighter.width / 2 + 14) * FIGHTER_SCALE;
  const gy = fighter.y - fighter.height * FIGHTER_SCALE * 0.72;
  const radius = 34 * FIGHTER_SCALE;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 5 * FIGHTER_SCALE;
  ctx.beginPath();
  ctx.arc(gx, gy, radius, -Math.PI / 2.4, Math.PI / 2.4);
  ctx.stroke();
  ctx.fillStyle = 'rgba(147, 197, 253, 0.25)';
  ctx.beginPath();
  ctx.arc(gx, gy, radius, -Math.PI / 2.4, Math.PI / 2.4);
  ctx.lineTo(gx, gy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// The K.O. pose: a body on the floor with its parts still readable —
// legs sprawled with boots up, torso flat, an arm flung out, the head
// at the far end with a spiral eye, and the weapon dropped beside
// them. Not an ellipse: a fighter, beaten.
export function drawKnockedOutFighter(ctx, fighter, timeSeconds) {
  const def = fighter.def;
  const pal = fighterPalette({ ...fighter, flash: 0 });
  const h = def.height;
  ctx.save();
  ctx.translate(fighter.x, ARENA.groundY + 6);
  ctx.scale(fighter.facing * FIGHTER_SCALE, FIGHTER_SCALE);
  // Sprawled legs, boots toward the foe's side of the fall.
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-h * 0.1, -6);
  ctx.lineTo(-h * 0.34, -3);
  ctx.lineTo(-h * 0.52, -9);
  ctx.stroke();
  ctx.strokeStyle = pal.dark;
  ctx.lineWidth = 8.5;
  ctx.beginPath();
  ctx.moveTo(-h * 0.1, -6);
  ctx.lineTo(-h * 0.34, -3);
  ctx.lineTo(-h * 0.52, -9);
  ctx.stroke();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(-h * 0.08, -4);
  ctx.lineTo(-h * 0.3, -12);
  ctx.lineTo(-h * 0.44, -20);
  ctx.stroke();
  ctx.strokeStyle = pal.dark;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-h * 0.08, -4);
  ctx.lineTo(-h * 0.3, -12);
  ctx.lineTo(-h * 0.44, -20);
  ctx.stroke();
  // Boots.
  ctx.fillStyle = def.id === 'PIP' ? pal.accent : pal.dark;
  ctx.fillRect(-h * 0.52 - 9, -15, 11, 6);
  ctx.fillRect(-h * 0.44 - 8, -27, 11, 6);
  // Torso flat on the boards.
  ctx.beginPath();
  ctx.ellipse(-h * 0.02, -10, h * 0.3, 13.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.colour;
  ctx.fill();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-h * 0.1, -5, h * 0.2, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.dark;
  ctx.globalAlpha = 0.5;
  ctx.fill();
  ctx.globalAlpha = 1;
  // One arm flung out over the head end.
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 10.5;
  ctx.beginPath();
  ctx.moveTo(h * 0.14, -12);
  ctx.lineTo(h * 0.3, -18);
  ctx.lineTo(h * 0.44, -10);
  ctx.stroke();
  ctx.strokeStyle = pal.skin;
  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.moveTo(h * 0.14, -12);
  ctx.lineTo(h * 0.3, -18);
  ctx.lineTo(h * 0.44, -10);
  ctx.stroke();
  // Head at the far end, spiral eye, tongue of effort spent.
  const headX = h * 0.36;
  ctx.beginPath();
  ctx.arc(headX, -10, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.skin;
  ctx.fill();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 4.4; a += 0.35) {
    const r = 0.8 + a * 0.62;
    const px = headX + 4 + Math.cos(a) * r;
    const py = -13 + Math.sin(a) * r;
    if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Dropped weapon beside the body.
  drawDroppedWeapon(ctx, def, pal, h);
  // Dizzy stars circling the head.
  ctx.fillStyle = '#fde68a';
  for (let i = 0; i < 3; i += 1) {
    const angle = timeSeconds * 2.6 + i * 2.1;
    ctx.beginPath();
    ctx.arc(
      headX + Math.cos(angle) * 21,
      -30 + Math.sin(angle) * 7, 3, 0, Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

export function drawDroppedWeapon(ctx, def, pal, h) {
  ctx.lineCap = 'round';
  if (def.id === 'SABLE') {
    ctx.strokeStyle = pal.wood;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(h * 0.2, 2);
    ctx.lineTo(h * 0.78, -3);
    ctx.stroke();
    ctx.fillStyle = pal.steel;
    ctx.beginPath();
    ctx.moveTo(h * 0.78, -3);
    ctx.lineTo(h * 0.9, -6);
    ctx.lineTo(h * 0.8, 1);
    ctx.closePath();
    ctx.fill();
  } else if (def.id === 'BRAM') {
    ctx.strokeStyle = pal.wood;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(h * 0.3, 0);
    ctx.lineTo(h * 0.52, -8);
    ctx.stroke();
    ctx.fillStyle = pal.steelDark;
    ctx.fillRect(h * 0.5, -20, 26, 15);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(h * 0.5, -13, 26, 4);
  } else {
    // Pip's last spark, guttering out beside the hand.
    const glow = ctx.createRadialGradient(h * 0.5, -4, 1, h * 0.5, -4, 13);
    glow.addColorStop(0, 'rgba(190, 242, 100, 0.8)');
    glow.addColorStop(1, 'rgba(190, 242, 100, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(h * 0.5, -4, 13, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawProjectiles(ctx, match) {
  for (const bolt of match.projectiles) {
    // v3: the bolt is drawn at the enlarged scale around its own
    // centre; its flight path (the simulation) is untouched.
    ctx.save();
    ctx.translate(bolt.x, bolt.y);
    ctx.scale(FIGHTER_SCALE, FIGHTER_SCALE);
    // A short fading trail behind the bolt.
    for (let i = 1; i <= 3; i += 1) {
      ctx.fillStyle = `rgba(190, 242, 100, ${0.16 - i * 0.04})`;
      ctx.beginPath();
      ctx.arc(-Math.sign(bolt.vx) * i * 11, 0, 9 - i * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    const gradient = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
    gradient.addColorStop(0, '#fefce8');
    gradient.addColorStop(0.5, '#bef264');
    gradient.addColorStop(1, 'rgba(190, 242, 100, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#713f12';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawImpactRings(ctx, match) {
  for (const ring of match.rings ?? []) {
    const fade = Math.max(0, ring.life / ring.maxLife);
    ctx.globalAlpha = fade * 0.85;
    ctx.strokeStyle = ring.colour;
    ctx.lineWidth = Math.max(1, ring.width * fade);
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function drawSparks(ctx, match) {
  for (const spark of match.sparks) {
    const fade = Math.max(0, spark.life / spark.maxLife);
    ctx.globalAlpha = spark.dust ? fade * 0.5 : fade;
    ctx.fillStyle = spark.colour;
    if (spark.streak) {
      ctx.strokeStyle = spark.colour;
      ctx.lineWidth = Math.max(1.2, spark.size * 0.55);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(spark.x, spark.y);
      ctx.lineTo(spark.x - spark.vx * 2.4, spark.y - spark.vy * 2.4);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, spark.size * (spark.dust ? 1 + (1 - fade) * 0.8 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// Damage numbers pop: they scale in with an overshoot (back-ease) in
// the first nine frames, big hits print bigger, then rise and fade.
export function drawDamageNumbers(ctx, match) {
  ctx.textAlign = 'center';
  for (const number of match.damageNumbers) {
    const age = number.age ?? 0;
    const alpha = Math.max(0, Math.min(1, number.life / 20));
    const pop = number.blocked ? 0.92 : easeOutBack(Math.min(1, age / 9));
    const size = (number.big ? 34 : 25) * FIGHTER_SCALE * Math.max(0.2, pop);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(number.x, number.y);
    if (number.big) ctx.rotate(Math.sin(age * 0.18) * 0.05);
    ctx.font = `bold ${size.toFixed(1)}px sans-serif`;
    ctx.lineWidth = 4.5 * FIGHTER_SCALE;
    ctx.strokeStyle = '#1c1917';
    const text = number.blocked ? `${number.amount} BLOCK` : `-${number.amount}`;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = number.blocked ? '#93c5fd' : number.big ? '#fca5a5' : '#fde68a';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
