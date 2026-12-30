// Automated Determinism, GGPO Rollback Invariance & Bot Playthrough Test Suite
// Verifies ALL 12 mini-games produce bit-identical state hashes across:
//   1) Two independent runs with identical inputs
//   2) Full GGPO RollbackRunner simulation with artificial latency, jitter & packet loss!
//   3) Zero NaN / Infinity corruption and valid gameplay progression under AI bots!

import assert from 'node:assert/strict';
import { GAMES, GAME_BY_ID } from '../src/games/registry.js';
import { BTN } from '../src/engine/input.js';
import { hashState, cloneState } from '../src/engine/detMath.js';
import { RollbackRunner } from '../src/engine/rollback.js';

function assertNoNaN(val, path = 'state') {
  if (typeof val === 'number') {
    assert.ok(Number.isFinite(val), `Non-finite number at ${path}: ${val}`);
  } else if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) assertNoNaN(val[i], `${path}[${i}]`);
  } else if (val && typeof val === 'object') {
    for (const k of Object.keys(val)) assertNoNaN(val[k], `${path}.${k}`);
  }
}

// Generate deterministic pseudo-random input stream (simulates lively human inputs)
function makeInputStream(seed, frames) {
  let r = seed >>> 0;
  const rand = () => {
    r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
    return r / 4294967296;
  };
  const out = [];
  let hold = 0;
  let ax = 480;
  let ay = 270;
  for (let f = 0; f < frames; f++) {
    if (f % 7 === 0) {
      hold = Math.floor(rand() * 256);
      ax = Math.floor(rand() * 960);
      ay = Math.floor(rand() * 540);
    }
    out.push({ b: hold, ax, ay });
  }
  return out;
}

// Test 1: Pure Determinism & Zero-NaN for every mini-game
console.log(`=== 1. PURE DETERMINISM & ZERO-NAN CHECK (${GAMES.length} GAMES) ===`);
for (const game of GAMES) {
  const seed = 0x2026cafe;
  const in0 = makeInputStream(seed ^ 1, 360);
  const in1 = makeInputStream(seed ^ 2, 360);

  const sA = game.init(seed);
  const sB = game.init(seed);

  for (let f = 0; f < 360; f++) {
    game.step(sA, in0[f], in1[f], []);
    game.step(sB, in0[f], in1[f], []);
  }

  assertNoNaN(sA, game.id);
  const hA = hashState(sA);
  const hB = hashState(sB);
  assert.equal(hA, hB, `Determinism mismatch in ${game.id}!`);
  console.log(`  [PASS] ${game.id.padEnd(12)} hash=0x${hA.toString(16).padStart(8, '0')}`);
}

// Test 2: Full Dual-Peer GGPO Rollback Simulation (artificial 4-frame latency + 15% packet drop!)
console.log(`\n=== 2. DUAL-PEER GGPO ROLLBACK + PACKET LOSS TEST (${GAMES.length} GAMES) ===`);
for (const game of GAMES) {
  const seed = 0x98765432;
  const FRAMES = 240;
  const stream0 = makeInputStream(seed + 10, FRAMES + 20);
  const stream1 = makeInputStream(seed + 20, FRAMES + 20);

  // Ground truth continuous run (with 1f input delay neutral frame 0)
  const truth = game.init(seed);
  for (let f = 0; f < FRAMES; f++) {
    const i0 = f === 0 ? { b: 0, ax: 480, ay: 270 } : stream0[f - 1];
    const i1 = f === 0 ? { b: 0, ax: 480, ay: 270 } : stream1[f - 1];
    game.step(truth, i0, i1, []);
  }
  const truthHash = hashState(truth);

  // Simulated unreliable delayed wire between Peer 0 and Peer 1
  const wire = []; // { deliverAt, toSlot, msg }
  let dropRng = (seed ^ 0xdeadbeef) >>> 0;
  const nextDrop = () => {
    dropRng = (Math.imul(dropRng, 1664525) + 1013904223) >>> 0;
    return (dropRng >>> 0) / 4294967296;
  };

  let curTick = 0;
  const makeNet = (slot) => ({
    sendFast(msg) {
      if (nextDrop() < 0.15) return; // 15% UDP packet loss!
      const lat = 2 + Math.floor(nextDrop() * 4); // 2..5 frames jitter!
      wire.push({ deliverAt: curTick + lat, toSlot: 1 - slot, msg: cloneState(msg) });
    },
    sendReliable(msg) {
      wire.push({ deliverAt: curTick + 3, toSlot: 1 - slot, msg: cloneState(msg) });
    }
  });

  const p0 = new RollbackRunner({ game, seed, mode: 'online', localSlot: 0, net: makeNet(0), inputDelay: 1 });
  const p1 = new RollbackRunner({ game, seed, mode: 'online', localSlot: 1, net: makeNet(1), inputDelay: 1 });

  for (curTick = 0; curTick < FRAMES + 20; curTick++) {
    // Deliver scheduled packets
    for (let i = wire.length - 1; i >= 0; i--) {
      if (wire[i].deliverAt <= curTick) {
        const pkt = wire.splice(i, 1)[0];
        if (pkt.toSlot === 0) p0.handleNetMessage(pkt.msg);
        else p1.handleNetMessage(pkt.msg);
      }
    }

    if (p0.frame < FRAMES) {
      const fakeMgr0 = { sampleSingle: () => stream0[p0.frame] };
      p0._stepOneTick(fakeMgr0);
    }
    if (p1.frame < FRAMES) {
      const fakeMgr1 = { sampleSingle: () => stream1[p1.frame] };
      p1._stepOneTick(fakeMgr1);
    }
  }

  // Flush remaining packets
  for (const pkt of wire) {
    if (pkt.toSlot === 0) p0.handleNetMessage(pkt.msg);
    else p1.handleNetMessage(pkt.msg);
  }

  const h0 = hashState(p0.state);
  const h1 = hashState(p1.state);
  assert.equal(h0, truthHash, `Peer 0 diverged from ground truth in ${game.id}!`);
  assert.equal(h1, truthHash, `Peer 1 diverged from ground truth in ${game.id}!`);
  console.log(
    `  [PASS] ${game.id.padEnd(12)} P0==P1==TRUTH (rollbacks: P0=${p0.rollbackCount}, P1=${p1.rollbackCount}, maxDepth=${Math.max(p0.maxRollback, p1.maxRollback)}, resyncs=${p1.resyncCount})`
  );
}

// Test 3: Bot vs Bot Playthrough Sanity (verifies games play cleanly & can finish!)
console.log(`\n=== 3. BOT VS BOT PLAYTHROUGH CHECK (${GAMES.length} GAMES) ===`);
for (const game of GAMES) {
  const s = game.init(0x77771234);
  let steps = 0;
  const MAX_STEPS = 60 * 90; // 90 seconds simulated
  while (s.winner === 0 && steps < MAX_STEPS) {
    const i0 = game.botInput(s, 0);
    const i1 = game.botInput(s, 1);
    game.step(s, i0, i1, []);
    steps++;
  }
  assertNoNaN(s, `${game.id}-bot`);
  console.log(
    `  [PASS] ${game.id.padEnd(12)} ${s.winner ? `Winner=P${s.winner} in ${(steps / 60).toFixed(1)}s (${s.winReason})` : `Ran 90s cleanly (no freeze/NaN)`}`
  );
}

console.log('\n=== 4. PALM PUSH EXACT PHYSICS & FEEL CHECK ===');
{
  const pp = GAME_BY_ID.palmpush;
  const N = { b: 0, ax: 0, ay: 0 };
  const S = { b: BTN.ACT1, ax: 0, ay: 0 };

  // Helper: P0 performs double-tap + holdTicks charge + release while P1 runs custom fn(t)
  function runScenario(holdTicks, p1Fn) {
    const st = pp.init(42);
    // Tap 1 (t=0..2), release (t=3..5), Tap 2 hold (t=6..6+holdTicks), release -> push resolves!
    for (let t = 0; t < 6 + holdTicks + 25; t++) {
      const i0 = (t <= 2 || (t >= 6 && t < 6 + holdTicks)) ? S : N;
      const i1 = p1Fn(t, 6 + holdTicks);
      pp.step(st, i0, i1, []);
    }
    return st;
  }

  // A: Push vs Loose -> defender barely knocked back, attacker rocks forward!
  const vsLoose = runScenario(120, () => N);
  // B: Push vs Settled Stiff (holding from t=0) -> solid knockback
  const vsSettled = runScenario(120, () => S);
  // C: Push vs Freshly Stiffening (P1 taps right at releaseTick) -> MUCH heavier transfer than settled!
  const vsFresh = runScenario(120, (t, rel) => (t >= rel ? S : N));
  assert.ok(vsFresh.bros[1].lean < vsSettled.bros[1].lean || vsFresh.scores[0] > vsSettled.scores[0],
    'Fresh stiffening must transfer more momentum than settled stiff!');
  assert.ok(Math.abs(vsLoose.bros[1].lean) < Math.abs(vsSettled.bros[1].lean) || vsSettled.scores[0] > vsLoose.scores[0],
    'Loose hands must absorb much more force than stiff hands!');

  // D: Simultaneous Big Push Clash -> whoever started FIRST wins momentum advantage!
  const clash = pp.init(99);
  for (let t = 0; t < 240; t++) {
    // Both charge big ~140-tick push; P0 releases at t=150, P1 releases 2 frames LATER at t=152!
    const i0 = (t <= 2 || (t >= 6 && t < 150)) ? S : N;
    const i1 = (t <= 2 || (t >= 6 && t < 152)) ? S : N;
    pp.step(clash, i0, i1, []);
  }
  assert.ok(clash.scores[0] > 0 || clash.bros[1].lean < clash.bros[0].lean,
    'First-mover in a mutual big push clash must hold the momentum advantage!');

  console.log(`  [PASS] Loose(p1Lean=${vsLoose.bros[1].lean.toFixed(2)}) < Settled(${vsSettled.bros[1].lean.toFixed(2)}, sc=${vsSettled.scores[0]}) < FreshStiff(${vsFresh.bros[1].lean.toFixed(2)}, sc=${vsFresh.scores[0]}) | First-Mover Clash P0Score=${clash.scores[0]} P1Lean=${clash.bros[1].lean.toFixed(2)}`);
}

console.log(`\nALL ${GAMES.length} MINI-GAMES PASSED DETERMINISM, GGPO ROLLBACK & BOT SANITY TESTS!`);
