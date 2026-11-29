// audio.js — synthesized sound effects for TRIPLE CLASH ARENA.
//
// No audio files: every sound is a small WebAudio oscillator or noise
// burst built at run time. The context is created on the first user
// gesture (a key press or click), so the game stays silent — and
// error-free — in a headless screenshot run.

export function createAudio() {
  return { context: null, enabled: true };
}

export function unlockAudio(audio) {
  if (audio.context || typeof window === 'undefined') return;
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    audio.context = new Ctor();
  } catch {
    audio.context = null;
  }
}

function tone(audio, frequency, duration, type, volume, slideTo) {
  if (!audio.context || !audio.enabled) return;
  try {
    const ctx = audio.context;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Sound is garnish: a failed blip never breaks the match.
  }
}

function noiseBurst(audio, duration, volume, lowpass) {
  if (!audio.context || !audio.enabled) return;
  try {
    const ctx = audio.context;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  } catch {
    // See tone(): sound never breaks the match.
  }
}

// A landed hit is two sounds at once (audio-design: layer, don't
// solo): a noise crack for the impact's attack and a pitched thump
// for its body. The thump's pitch is the attacker's signature —
// Sable's spear rings high, Bram's hammer booms low, Pip's spark
// zaps — so a hit can be told apart with eyes closed. A slowly
// rotating detune keeps repeated hits from machine-gunning.
const HIT_SIGNATURES = {
  SABLE: { crack: 2400, thump: 210, thumpSlide: 90, ring: 2500 },
  BRAM: { crack: 700, thump: 105, thumpSlide: 42, ring: 0 },
  PIP: { crack: 3200, thump: 320, thumpSlide: 140, ring: 1500 },
};
let hitDetuneStep = 0;

export function playHitSound(audio, heavy, attackerId) {
  const sig = HIT_SIGNATURES[attackerId] ?? HIT_SIGNATURES.BRAM;
  hitDetuneStep = (hitDetuneStep + 1) % 4;
  const detune = 1 + (hitDetuneStep - 1.5) * 0.03;
  noiseBurst(audio, heavy ? 0.16 : 0.1, heavy ? 0.5 : 0.35, sig.crack);
  tone(audio, sig.thump * detune, heavy ? 0.2 : 0.12, 'triangle',
    heavy ? 0.5 : 0.38, sig.thumpSlide);
  if (sig.ring) {
    tone(audio, sig.ring * detune, 0.07, 'sine', 0.1, sig.ring * 0.5);
  }
}

export function playBlockSound(audio) {
  tone(audio, 1240, 0.09, 'square', 0.16, 880);
  noiseBurst(audio, 0.06, 0.18, 3200);
}

export function playWhooshSound(audio) {
  noiseBurst(audio, 0.12, 0.2, 900);
}

export function playBellSound(audio) {
  tone(audio, 880, 0.5, 'sine', 0.3);
  tone(audio, 1320, 0.4, 'sine', 0.18);
}

export function playKoSound(audio) {
  noiseBurst(audio, 0.5, 0.5, 500);
  tone(audio, 90, 0.5, 'sawtooth', 0.35, 40);
  // A low bell under the boom: the round is over, let it ring.
  tone(audio, 196, 0.7, 'sine', 0.22, 130);
}
