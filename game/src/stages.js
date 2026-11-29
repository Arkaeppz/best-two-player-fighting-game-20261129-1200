// stages.js — the arena itself: The Old Forge Yard.
//
// v3: the yard is a painting now — assets/forge-yard.jpg, a forge
// yard backdrop held at 2560x960 (twice the frame, so the downscale
// stays sharp): the lit forge mouth breathing smoke at the left, a
// top beam crowded with chains, hooks and lanterns, a weapon rack,
// anvil and water barrel at the right, and a stone floor strewn with
// tools. The painting is the frame's exact 8:3, so its floor is the
// game's floor: the painted standing line (y 804 of the 960) lands
// precisely on ARENA.groundY, and the fighters stand on the painted
// stones. The old vector yard and its mid-frame name banners are
// gone — the painted wall replaced them; the HUD still names the
// fighters.
//
// Over the painting only the living light is drawn, and all of it is
// a pure function of the frame time and seeded tables, so a staged
// screenshot renders the same yard every time: the forge mouth's
// flicker, embers drifting up from the forge side, thin smoke over
// the forge, and the lanterns' breathing glow.

import { createSeededRng } from './combat.js';

export const STAGE = {
  name: 'The Old Forge Yard',
  skyTop: '#1e1b4b',
  floorBottom: '#292524',
  forgeGlow: '#fb923c',
};

// Where the painted forge mouth burns, in frame coordinates (the
// painting's arch sits at the left, its bright core at 330x570 of
// the 2560x960 source — halved here).
export const FORGE_MOUTH = { x: 168, y: 283, radius: 118 };

// The painting's lit lanterns, in frame coordinates: a breathing
// halo over the three that read best at frame size.
export const LANTERNS = [
  { x: 52, y: 54, radius: 42 },
  { x: 297, y: 134, radius: 48 },
  { x: 945, y: 180, radius: 48 },
];

// Seeded ember field: each ember has a home column, a rise speed and
// a phase. Positions are computed from time alone — no state, no
// drift, identical in every render of the same moment.
const emberRng = createSeededRng(20261129);
export const EMBERS = Array.from({ length: 30 }, () => ({
  x: 30 + emberRng() * 420,
  speed: 9 + emberRng() * 16,
  phase: emberRng(),
  size: 1 + emberRng() * 1.8,
  sway: 4 + emberRng() * 9,
}));

export const SMOKE_PUFFS = Array.from({ length: 5 }, (_, i) => ({
  phase: i / 5,
  drift: (emberRng() - 0.5) * 30,
}));

// The painted backdrop, loaded once at module start. Until it
// arrives (a frame or two of live play) the stage falls back to a
// dark warm gradient — never a void. Staged screenshots await
// whenStageReady() so they always render the painting itself.
const stageImage = new Image();
let stageImageLoaded = false;
const stageImageReady = new Promise((resolve) => {
  stageImage.onload = () => { stageImageLoaded = true; resolve(true); };
  stageImage.onerror = () => resolve(false);
});
stageImage.src = './assets/forge-yard.jpg';

export function whenStageReady() {
  return stageImageReady;
}

let stageCache = null;
let stageCacheHasPainting = false;

export function drawStageBackground(ctx, stage, width, height, groundY, timeSeconds) {
  if (!stageCache || (stageImageLoaded && !stageCacheHasPainting)) {
    stageCache = buildStageCache(stage, width, height, groundY);
    stageCacheHasPainting = stageImageLoaded;
  }
  ctx.drawImage(stageCache, 0, 0);
  drawSmoke(ctx, timeSeconds, groundY);
  drawForgeGlow(ctx, stage, groundY, timeSeconds);
  drawLanternGlow(ctx, timeSeconds);
  drawEmbers(ctx, timeSeconds, groundY);
}

// The backdrop, drawn once into an offscreen canvas: the painting
// cover-fit to the frame (same 8:3, so it is an exact fit), or the
// fallback gradient while the file is still loading.
export function buildStageCache(stage, width, height, groundY) {
  const cache = document.createElement('canvas');
  cache.width = width;
  cache.height = height;
  const ctx = cache.getContext('2d');
  if (stageImageLoaded) {
    ctx.drawImage(stageImage, 0, 0, width, height);
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, stage.skyTop);
    sky.addColorStop(1, stage.floorBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
  }
  void groundY;
  return cache;
}

export function drawSmoke(ctx, timeSeconds, groundY) {
  // Thin smoke over the painted forge: puffs rise from the forge's
  // chimney side, swell and thin out on a fixed cycle — a function
  // of time only.
  for (const puff of SMOKE_PUFFS) {
    const cycle = (timeSeconds * 0.055 + puff.phase) % 1;
    const y = 208 - cycle * 158;
    const x = 252 + puff.drift * cycle + Math.sin(timeSeconds * 0.7 + puff.phase * 9) * 5;
    const radius = 10 + cycle * 26;
    ctx.fillStyle = `rgba(214, 211, 209, ${0.12 * (1 - cycle)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  void groundY;
}

export function drawForgeGlow(ctx, stage, groundY, timeSeconds) {
  // The painted forge mouth, breathing: a warm halo over the arch
  // that swells and settles with the fire's flicker.
  const flicker = 0.75 + Math.sin(timeSeconds * 3.1) * 0.12 + Math.sin(timeSeconds * 7.7) * 0.06;
  const { x, y, radius } = FORGE_MOUTH;
  const glow = ctx.createRadialGradient(x, y, 6, x, y, radius);
  glow.addColorStop(0, `rgba(251, 146, 60, ${0.34 * flicker})`);
  glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  void stage;
  void groundY;
}

export function drawLanternGlow(ctx, timeSeconds) {
  const flicker = 0.8 + Math.sin(timeSeconds * 5.3) * 0.08 + Math.sin(timeSeconds * 11.7) * 0.05;
  for (const lantern of LANTERNS) {
    const glow = ctx.createRadialGradient(lantern.x, lantern.y, 2, lantern.x, lantern.y, lantern.radius);
    glow.addColorStop(0, `rgba(252, 211, 77, ${0.20 * flicker})`);
    glow.addColorStop(1, 'rgba(252, 211, 77, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lantern.x - lantern.radius, lantern.y - lantern.radius,
      lantern.radius * 2, lantern.radius * 2);
  }
}

export function drawEmbers(ctx, timeSeconds, groundY) {
  // Embers drifting up from the forge side of the yard, each on its
  // own fixed cycle: rise, sway, fade near the top of its climb.
  for (const ember of EMBERS) {
    const cycle = (timeSeconds * ember.speed / 240 + ember.phase) % 1;
    const y = groundY - 6 - cycle * 235;
    const x = ember.x + Math.sin(timeSeconds * 1.3 + ember.phase * 21) * ember.sway;
    const alpha = 0.75 * (1 - cycle) * (0.7 + 0.3 * Math.sin(timeSeconds * 6 + ember.phase * 31));
    ctx.fillStyle = `rgba(251, 146, 60, ${Math.max(0, alpha)})`;
    ctx.beginPath();
    ctx.arc(x, y, ember.size, 0, Math.PI * 2);
    ctx.fill();
  }
}
