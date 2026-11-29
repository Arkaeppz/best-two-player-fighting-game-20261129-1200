// playtest.mjs — headless playtest + screenshot driver for TRIPLE CLASH ARENA.
//
// Drives the real game in headless Chromium over CDP (Node stdlib
// WebSocket only): loads the game from the local static server, plays
// it with real key events on both control schemes, checks the CPU
// mode, forces two round wins through real landed hits, and captures
// the four staged screenshots as JPEGs. Prints PASS/FAIL per check
// and exits non-zero on any failure or console/page error.
//
// Usage: node playtest.mjs [port]   (defaults to 8080)
import { writeFileSync } from 'node:fs';

const PORT = Number(process.argv[2] ?? 8080);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = [
  ['1-cover.jpg', '?shot=cover&seed=7'],
  ['2-select.jpg', '?shot=select&seed=7'],
  ['3-block.jpg', '?shot=block&seed=7'],
  ['4-winner.jpg', '?shot=winner&seed=7'],
];

const results = [];
let failures = 0;
function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

const consoleErrors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- CDP plumbing -------------------------------------------------------
const list = await fetch('http://127.0.0.1:9222/json/list').then((r) => r.json());
const page = list.find((t) => t.type === 'page');
if (!page) throw new Error('no page target on :9222');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
let nextId = 1;
const pending = new Map();
const events = [];
ws.onmessage = (msg) => {
  const data = JSON.parse(msg.data);
  if (data.id && pending.has(data.id)) {
    pending.get(data.id)(data);
    pending.delete(data.id);
  } else if (data.method) {
    events.push(data);
  }
};
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.result?.exceptionDetails) throw new Error(`evaluate failed: ${JSON.stringify(res.result.exceptionDetails)}`);
  return res.result?.result?.value;
}
const KEYCODES = {
  KeyA: 65, KeyD: 68, KeyW: 87, KeyS: 83, KeyF: 70, KeyG: 71, KeyH: 72,
  KeyK: 75, KeyL: 76, KeyR: 82, Enter: 13, Tab: 9,
  ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40, Semicolon: 186,
  Digit1: 49, Digit2: 50, Digit3: 51,
};
async function key(code, keyName, type) {
  await send('Input.dispatchKeyEvent', {
    type,
    code,
    key: keyName ?? code.replace('Key', '').toLowerCase(),
    windowsVirtualKeyCode: KEYCODES[code] ?? 0,
    nativeVirtualKeyCode: KEYCODES[code] ?? 0,
  });
}
async function tap(code, keyName) {
  await key(code, keyName, 'rawKeyDown');
  await sleep(30);
  await key(code, keyName, 'keyUp');
}
async function hold(code, keyName, ms) {
  await key(code, keyName, 'rawKeyDown');
  await sleep(ms);
  await key(code, keyName, 'keyUp');
}
async function navigate(url) {
  await send('Page.navigate', { url });
  for (let i = 0; i < 50; i += 1) {
    await sleep(100);
    try {
      if (await evaluate('window.__game && window.__game.version')) return true;
    } catch { /* not ready yet */ }
  }
  return false;
}

await send('Runtime.enable');
await send('Page.enable');
await send('Log.enable');

// --- 1. Load: select screen, no errors ----------------------------------
function isRealError(e) {
  if (e.method === 'Runtime.exceptionThrown') return true;
  if (e.method === 'Log.entryAdded' && e.params?.entry?.level === 'error') {
    // The browser's own favicon probe is not the game: with a data: icon
    // the game requests no favicon, but a stale profile can still log one.
    if ((e.params.entry.url ?? '').endsWith('/favicon.ico')) return false;
    return true;
  }
  return false;
}

check('game loads', await navigate(`${BASE}/`), 'select screen up');
check('no console/page errors on load',
  !events.some(isRealError),
  `${events.filter((e) => e.method === 'Runtime.exceptionThrown').length} exceptions`);
check('starts on select screen', (await evaluate('window.__game.screen')) === 'select');

// --- 2. Versus 2P: start, walk, both schemes attack ---------------------
await tap('Enter');
await sleep(2200); // intro banner 90 frames
check('fight starts after Enter', (await evaluate('window.__game.match && window.__game.match.phase')) === 'fight');
const xBefore = await evaluate('window.__game.match.playerOne.x');
await hold('KeyD', 'd', 1200);
const xAfter = await evaluate('window.__game.match.playerOne.x');
check('P1 walks right with KeyD', xAfter > xBefore + 50, `x ${xBefore} -> ${xAfter}`);
// Walk P1 into range of P2, then land a light attack with real input.
await hold('KeyD', 'd', 2600);
const dist = await evaluate('Math.abs(window.__game.match.playerTwo.x - window.__game.match.playerOne.x)');
const p2HealthBefore = await evaluate('window.__game.match.playerTwo.health');
for (let i = 0; i < 6; i += 1) {
  await tap('KeyF', 'f');
  await sleep(450);
}
const p2HealthAfter = await evaluate('window.__game.match.playerTwo.health');
check('P1 light attack lands (F)', p2HealthAfter < p2HealthBefore, `P2 HP ${p2HealthBefore} -> ${p2HealthAfter} at dist ${dist}`);
// P2 scheme: move P2 left with ArrowLeft, then K light.
const p2xBefore = await evaluate('window.__game.match.playerTwo.x');
await hold('ArrowLeft', 'ArrowLeft', 600);
const p2xAfter = await evaluate('window.__game.match.playerTwo.x');
check('P2 walks left with ArrowLeft', p2xAfter < p2xBefore, `x ${p2xBefore} -> ${p2xAfter}`);
const p1HealthBefore = await evaluate('window.__game.match.playerOne.health');
for (let i = 0; i < 6; i += 1) {
  await tap('KeyK', 'k');
  await sleep(450);
}
const p1HealthAfter = await evaluate('window.__game.match.playerOne.health');
check('P2 light attack lands (K)', p1HealthAfter < p1HealthBefore, `P1 HP ${p1HealthBefore} -> ${p1HealthAfter}`);

// --- 3. Block: P1 holds S, damage becomes chip -------------------------
await evaluate('window.__game.match.playerOne.health = 100');
await evaluate('window.__game.match.playerOne.displayedHealth = 100');
await key('KeyS', 's', 'rawKeyDown');
await sleep(200);
const blocking = await evaluate('window.__game.match.playerOne.blocking');
await hold('ArrowLeft', 'ArrowLeft', 300);
for (let i = 0; i < 4; i += 1) {
  await tap('KeyK', 'k');
  await sleep(400);
}
await key('KeyS', 's', 'keyUp');
const p1BlockedHealth = await evaluate('window.__game.match.playerOne.health');
check('block reads (P1 blocking, chip only)', blocking === true && p1BlockedHealth >= 90,
  `blocking=${blocking} P1 HP after blocked hits: ${p1BlockedHealth}`);

// --- 4. Round ends with a winner, then the match ------------------------
// Land the deciding blow with a real key press on a weakened foe.
await evaluate('window.__game.match.playerTwo.health = 5');
await evaluate('window.__game.match.playerTwo.displayedHealth = 5');
for (let i = 0; i < 8; i += 1) {
  await tap('KeyF', 'f');
  await sleep(400);
  if ((await evaluate('window.__game.match.phase')) === 'roundEnd') break;
}
check('round ends with a winner', (await evaluate('window.__game.match.phase')) === 'roundEnd');
check('round winner recorded', (await evaluate('window.__game.match.roundWinner && window.__game.match.roundWinner.id')) === 'SABLE');
await sleep(3000); // round-end pause, next round starts
check('round 2 starts', (await evaluate('window.__game.match && window.__game.match.roundNumber')) === 2
  && (await evaluate('window.__game.match.phase')) !== 'matchEnd');
// Win round 2 the same way for the match: walk back into range first.
await evaluate('window.__game.match.playerTwo.health = 5');
await evaluate('window.__game.match.playerTwo.displayedHealth = 5');
await sleep(1800); // let the intro finish
await hold('KeyD', 'd', 2800);
for (let i = 0; i < 10; i += 1) {
  await tap('KeyF', 'f');
  await sleep(400);
  if ((await evaluate('window.__game.match.phase')) === 'roundEnd') break;
}
await sleep(3200);
check('match ends with WINNER banner', (await evaluate('window.__game.match.phase')) === 'matchEnd'
  && (await evaluate('window.__game.match.banner')).startsWith('WINNER'));
check('match winner is Sable', (await evaluate('window.__game.match.matchWinner && window.__game.match.matchWinner.id')) === 'SABLE');
// Rematch with R.
await tap('KeyR', 'r');
await sleep(500);
check('rematch restarts round 1', (await evaluate('window.__game.match.roundNumber')) === 1
  && (await evaluate('window.__game.match.playerOne.health')) === 100);

// --- 5. CPU mode: P2 acts on its own ------------------------------------
await send('Page.navigate', { url: `${BASE}/` });
await sleep(800);
await tap('Tab');
await tap('Enter');
await sleep(2200);
const cpuMode = await evaluate('window.__game.match && window.__game.match.mode');
const cpuX1 = await evaluate('window.__game.match.playerTwo.x');
await sleep(4000);
const cpuX2 = await evaluate('window.__game.match.playerTwo.x');
const cpuState = await evaluate('window.__game.match.playerTwo.state');
check('CPU mode starts', cpuMode === 'cpu');
check('CPU moves / acts on its own', cpuX1 !== cpuX2 || cpuState !== 'idle',
  `P2 x ${cpuX1} -> ${cpuX2}, state ${cpuState}`);
await evaluate('window.__game.match.playerOne.health = 100');
await sleep(9000);
const cpuDealt = await evaluate('window.__game.match.playerOne.health');
check('CPU lands hits on the player', cpuDealt < 100, `P1 HP after 9s vs CPU: ${cpuDealt}`);
// v2 pacing gate: the rebalanced CPU must NOT melt a completely idle
// player — v1 took ~68 HP in these same nine seconds. The player who
// does nothing still gets hit, but keeps at least 70 HP.
check('idle player survives CPU pacing (v2)', cpuDealt >= 70,
  `P1 HP after 9s idle vs CPU: ${cpuDealt} (v1 was ~32)`);

// --- 6. Staged screenshots ------------------------------------------------
for (const [name, query] of SHOTS) {
  const ok = await navigate(`${BASE}/${query}`);
  await sleep(600);
  const ready = await evaluate('window.__shotReady === true');
  const shot = await send('Page.captureScreenshot', {
    format: 'jpeg', quality: 88, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: 1280, height: 480, scale: 1 },
  });
  const bytes = Buffer.from(shot.result.data, 'base64');
  writeFileSync(`screenshots/${name}`, bytes);
  check(`screenshot ${name}`, ok && ready === true && bytes.length <= 262144,
    `${bytes.length} bytes${bytes.length > 262144 ? ' OVER 256 KiB' : ''}`);
}

// --- 7. Final error sweep --------------------------------------------------
const errors = events.filter(isRealError);
check('zero console/page errors overall', errors.length === 0,
  errors.length ? JSON.stringify(errors.slice(0, 2)) : '');

console.log(results.join('\n'));
console.log(failures === 0 ? 'PLAYTEST: ALL PASS' : `PLAYTEST: ${failures} FAILURES`);
ws.close();
process.exit(failures === 0 ? 0 : 1);
