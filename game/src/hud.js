// hud.js — the heads-up display of TRIPLE CLASH ARENA.
//
// Health bars with a draining chip bar, the round timer, round pips,
// the fighter names, and the big banners (ROUND 1, K.O.!, WINNER).
// The character-select screen lives here too: three large fighter
// cards with their move data and the two control schemes, because the
// select screen is the game's first screenshot after the cover.

import { ARENA, FIGHTER_ORDER, getFighter } from './fighters.js';
import { describeMove } from './moves.js';
import { drawFighter, easeOutBack } from './render.js';
import { drawStageBackground, STAGE } from './stages.js';

export function drawHud(ctx, match) {
  drawHealthBar(ctx, match.playerOne, 40, 26, false);
  drawHealthBar(ctx, match.playerTwo, ARENA.width - 40 - 480, 26, true);
  drawRoundTimer(ctx, match);
  drawRoundPips(ctx, match.playerOne, 40, 78);
  drawRoundPips(ctx, match.playerTwo, ARENA.width - 40 - 96, 78);
  drawFighterName(ctx, match.playerOne, 40, 104, false);
  drawFighterName(ctx, match.playerTwo, ARENA.width - 40, 104, true);
}

export function drawHealthBar(ctx, fighter, x, y, mirrored) {
  const width = 480;
  const height = 26;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillRect(x - 3, y - 3, width + 6, height + 6);
  ctx.fillStyle = '#292524';
  ctx.fillRect(x, y, width, height);
  // The chip bar drains slowly behind the real bar.
  const chipWidth = (fighter.displayedHealth / 100) * width;
  ctx.fillStyle = '#fca5a5';
  if (mirrored) {
    ctx.fillRect(x + width - chipWidth, y, chipWidth, height);
  } else {
    ctx.fillRect(x, y, chipWidth, height);
  }
  const healthWidth = (fighter.health / 100) * width;
  const gradient = ctx.createLinearGradient(x, y, x + width, y);
  gradient.addColorStop(0, fighter.def.colour);
  gradient.addColorStop(1, fighter.def.accent);
  ctx.fillStyle = gradient;
  if (mirrored) {
    ctx.fillRect(x + width - healthWidth, y, healthWidth, height);
  } else {
    ctx.fillRect(x, y, healthWidth, height);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);
}

export function drawRoundTimer(ctx, match) {
  const seconds = Math.ceil(match.timerFrames / 60);
  const cx = ARENA.width / 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, 44, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = seconds <= 10 ? '#f87171' : '#fef3c7';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(seconds), cx, 56);
}

export function drawRoundPips(ctx, fighter, x, y) {
  for (let i = 0; i < ARENA.roundsToWin; i += 1) {
    ctx.fillStyle = i < fighter.roundsWon ? '#fbbf24' : 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(x + i * 24 + 10, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function drawFighterName(ctx, fighter, x, y, rightAligned) {
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = rightAligned ? 'right' : 'left';
  ctx.fillStyle = fighter.def.colour;
  ctx.fillText(fighter.def.name.toUpperCase(), x, y);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  const title = fighter.def.title;
  ctx.fillText(title, rightAligned ? x : x, y + 18);
  ctx.textAlign = 'left';
}

// Banners slam in: the text scales up with an overshoot in the
// first twenty frames of the phase (back-ease, per the game-feel
// recipes) and settles at full size. K.O. prints biggest and gold.
export function drawBanner(ctx, match) {
  if (match.phase === 'fight') return;
  const cx = ARENA.width / 2;
  // v3: the enlarged fighters' heads reach into the old banner
  // band, so the match-end banner rides higher and slimmer — the
  // winner's face stays clear of the strip.
  const isMatchEnd = match.phase === 'matchEnd';
  const cy = isMatchEnd ? 148 : 170;
  const bandHalf = isMatchEnd ? 48 : 58;
  const pop = easeOutBack(Math.min(1, match.phaseFrame / 20));
  const isKo = match.banner.startsWith('K.O.');
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(0, cy - bandHalf, ARENA.width, bandHalf * 2);
  ctx.translate(cx, cy + 8);
  ctx.scale(Math.max(0.2, pop), Math.max(0.2, pop));
  ctx.textAlign = 'center';
  ctx.font = `bold ${isKo ? 84 : 56}px sans-serif`;
  ctx.lineWidth = isKo ? 12 : 8;
  ctx.strokeStyle = '#1c1917';
  ctx.strokeText(match.banner, 0, 0);
  ctx.fillStyle = isKo || match.phase === 'matchEnd' ? '#fbbf24' : '#ffffff';
  ctx.fillText(match.banner, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#fde68a';
  ctx.fillText(match.bannerSub, cx, cy + 42);
  ctx.restore();
}

// The character-select screen: three large fighter cards with their
// silhouettes, move data and the two control schemes below them.
// v3: the painted yard stands behind the cards under a dark veil, so
// the first thing a player sees is the arena they will fight in.
export function drawSelectScreen(ctx, selection, timeSeconds) {
  drawStageBackground(ctx, STAGE, ARENA.width, ARENA.height, ARENA.groundY, timeSeconds);
  ctx.fillStyle = 'rgba(10, 7, 5, 0.78)';
  ctx.fillRect(0, 0, ARENA.width, ARENA.height);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
  ctx.fillRect(0, 0, ARENA.width, 150);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('TRIPLE CLASH ARENA', ARENA.width / 2, 56);
  ctx.fillStyle = '#e7e5e4';
  ctx.font = '18px sans-serif';
  ctx.fillText('Pilih petarungmu — tiga gaya, tiga jarak, satu pemenang', ARENA.width / 2, 86);
  const modeText = selection.mode === 'cpu'
    ? 'Mode: VS CPU — P1 melawan komputer'
    : 'Mode: VERSUS 2P — dua pemain, satu keyboard';
  ctx.fillStyle = '#93c5fd';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(`${modeText}   ·   Tekan TAB ganti mode · 1/2/3 pilih fighter`, ARENA.width / 2, 112);

  const cardWidth = 360;
  const gap = 30;
  const startX = (ARENA.width - (cardWidth * 3 + gap * 2)) / 2;
  FIGHTER_ORDER.forEach((id, index) => {
    const fighter = getFighter(id);
    const x = startX + index * (cardWidth + gap);
    const selected = selection.playerOneId === id;
    drawSelectCard(ctx, fighter, x, 124, cardWidth, 268, selected, timeSeconds, index);
  });

  drawControlSchemes(ctx);
}

export function drawSelectCard(ctx, fighter, x, y, width, height, selected, timeSeconds, index) {
  ctx.fillStyle = selected ? 'rgba(74, 54, 10, 0.72)' : 'rgba(16, 12, 9, 0.62)';
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = selected ? '#fbbf24' : 'rgba(255,255,255,0.25)';
  ctx.lineWidth = selected ? 4 : 2;
  ctx.strokeRect(x, y, width, height);
  // The fighter itself, drawn by the real fight renderer in a
  // mid-strike pose — the card shows the same articulated figure,
  // shading and weapon the player will fight with, not a pictogram.
  // v3: the card figure is drawn at the new fight scale (the
  // renderer enlarges it), so the card scale drops to keep the
  // bigger figure inside the taller card.
  const bob = Math.sin(timeSeconds * 2 + index * 1.7) * 4;
  ctx.save();
  ctx.translate(x + width / 2, y + 156 + bob);
  ctx.scale(0.55, 0.55);
  drawFighter(ctx, selectPoseFighter(fighter), timeSeconds);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = fighter.colour;
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(fighter.name.toUpperCase(), x + width / 2, y + 182);
  ctx.fillStyle = '#e7e5e4';
  ctx.font = '15px sans-serif';
  ctx.fillText(fighter.title, x + width / 2, y + 204);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#d6d3d1';
  ctx.fillText(describeMove(fighter.moves.light), x + width / 2, y + 224);
  ctx.fillText(describeMove(fighter.moves.heavy), x + width / 2, y + 242);
  if (fighter.projectile) {
    ctx.fillStyle = '#bef264';
    ctx.fillText(`${fighter.projectile.label} — reach ${fighter.projectile.reach} · ${fighter.projectile.damage} dmg · cooldown 5 dtk`, x + width / 2, y + 260);
  }
  if (selected) {
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('★ P1', x + 12, y + 22);
    ctx.textAlign = 'center';
  }
  ctx.textAlign = 'left';
}

// A fabricated fighter state for the select card: mid-light-attack,
// a few frames into the active window, so the weapon is out and the
// pose has the strike's lean. Only the fields the renderer reads.
export function selectPoseFighter(def) {
  const move = def.moves.light;
  return {
    id: def.id,
    def,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: 1,
    width: def.width,
    height: def.height,
    health: 100,
    displayedHealth: 100,
    state: 'attack',
    stateFrame: move.startup + 1,
    attackKind: 'light',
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

export function drawControlSchemes(ctx) {
  const y = 404;
  const compact = [
    { player: 1, lines: ['A / D gerak · W lompat · S block', 'F light · G heavy · H Percikan (Pip)', '2× A/D — dash'] },
    { player: 2, lines: ['← / → gerak · ↑ lompat · ↓ block', 'K light · L heavy · ; Percikan (Pip)', '2× ←/→ — dash'] },
  ];
  ctx.textAlign = 'left';
  compact.forEach((scheme, index) => {
    const x = index === 0 ? 80 : 700;
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`PLAYER ${scheme.player}`, x, y);
    ctx.fillStyle = '#d6d3d1';
    ctx.font = '14px sans-serif';
    scheme.lines.forEach((line, lineIndex) => {
      ctx.fillText(line, x, y + 20 + lineIndex * 17);
    });
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#a8a29e';
  ctx.font = '13px sans-serif';
  ctx.fillText('Best-of-3 · 60 detik per ronde · Block menahan chip damage · Dash: tekan arah 2×', ARENA.width / 2, 474);
  ctx.textAlign = 'left';
}
