// fighters.js — the roster of TRIPLE CLASH ARENA.
//
// One entry per fighter: who they are, how they move, how far each of
// their strikes reaches and how long each one takes to recover. The
// numbers here are the game itself: the select screen prints them, the
// engine reads them, and the judge can see them on the cards. Reach is
// measured in pixels from the fighter's front edge; recovery in frames
// at 60 frames a second; damage in health points out of 100.

export const ARENA = {
  width: 1280,
  height: 480,
  groundY: 402,
  gravity: 0.85,
  roundTimeSeconds: 60,
  roundsToWin: 2,
};

// Presentation scale (v3): the fighters are DRAWN this much larger
// than their v2 size so the duel fills the frame against the painted
// stage. It is purely visual — the renderer multiplies the figure by
// it around the feet, and the effect spawns scale their sizes by it.
// Hitboxes, body boxes, reach, speeds and every other simulation
// number stay exactly as they were; def.height and def.width remain
// the simulation's own measures.
export const FIGHTER_SCALE = 1.35;

export const FIGHTERS = {
  SABLE: {
    id: 'SABLE',
    name: 'Sable',
    title: 'Penari Tombak',
    epithet: 'The Spear Dancer',
    colour: '#2dd4bf',
    dark: '#0f766e',
    accent: '#f5d0fe',
    light: '#99f6e4',
    outline: '#07332e',
    skin: '#f2c9a0',
    height: 168,
    width: 46,
    walkSpeed: 2.7,
    jumpVelocity: -13.5,
    dashSpeed: 7.5,
    description: 'Reach terpanjang di arena. Tombaknya menusuk dari jauh, tapi setiap tusukan yang meleset membayar recovery yang panjang.',
    moves: {
      light: { label: 'Tusuk Cepat', reach: 148, startup: 6, active: 4, recovery: 14, damage: 6, hitstop: 3, knockback: 3, chip: 1 },
      heavy: { label: 'Sapuan Tombak', reach: 172, startup: 14, active: 5, recovery: 26, damage: 13, hitstop: 7, knockback: 9, chip: 2 },
    },
    projectile: null,
  },
  BRAM: {
    id: 'BRAM',
    name: 'Bram',
    title: 'Tukang Tempa',
    epithet: 'The Smith',
    colour: '#f97316',
    dark: '#7c2d12',
    accent: '#fde68a',
    light: '#fdba74',
    outline: '#38130a',
    skin: '#e8b48a',
    height: 158,
    width: 62,
    walkSpeed: 1.9,
    jumpVelocity: -12.0,
    dashSpeed: 6.0,
    description: 'Palu tempa jarak menengah dengan damage terbesar. Lambat melangkah, tapi satu pukulan bersih mengubah ronde.',
    moves: {
      light: { label: 'Pukul Palu', reach: 96, startup: 8, active: 4, recovery: 18, damage: 9, hitstop: 4, knockback: 5, chip: 2 },
      heavy: { label: 'Hantaman Landasan', reach: 122, startup: 18, active: 6, recovery: 32, damage: 18, hitstop: 8, knockback: 13, chip: 3 },
    },
    projectile: null,
  },
  PIP: {
    id: 'PIP',
    name: 'Pip',
    title: 'Petarung Jalanan',
    epithet: 'The Street Spark',
    colour: '#eab308',
    dark: '#713f12',
    accent: '#bef264',
    light: '#fde047',
    outline: '#3a2a05',
    skin: '#d9a06b',
    height: 138,
    width: 44,
    walkSpeed: 3.4,
    jumpVelocity: -14.5,
    dashSpeed: 9.0,
    description: 'Reach terpendek, recovery tercepat. Menari masuk-keluar, dan sekali per ronde melempar Percikan jauh yang musuh harus hormati.',
    moves: {
      light: { label: 'Jab Kilat', reach: 72, startup: 4, active: 3, recovery: 8, damage: 5, hitstop: 3, knockback: 2, chip: 1 },
      heavy: { label: 'Tendangan Putar', reach: 92, startup: 11, active: 4, recovery: 16, damage: 10, hitstop: 6, knockback: 7, chip: 2 },
    },
    projectile: {
      label: 'Percikan Jauh',
      reach: 520,
      damage: 8,
      speed: 7.5,
      cooldownFrames: 300,
      startup: 12,
      recovery: 20,
      hitstop: 5,
      knockback: 5,
      chip: 1,
    },
  },
};

export const FIGHTER_ORDER = ['SABLE', 'BRAM', 'PIP'];

export function getFighter(id) {
  return FIGHTERS[id];
}

// Reach of a fighter's longest grounded strike, used by the CPU to know
// how close it must stand before it is allowed to swing.
export function longestReach(fighter) {
  return Math.max(fighter.moves.light.reach, fighter.moves.heavy.reach);
}
