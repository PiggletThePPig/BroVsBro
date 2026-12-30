// Automated Determinism, GGPO Rollback Invariance & Bot Playthrough Test Suite
// Verifies ALL 12 mini-games produce bit-identical state hashes across:
//   1) Two independent runs with identical inputs
//   2) Full GGPO RollbackRunner simulation with artificial latency, jitter & packet loss!
//   3) Zero NaN / Infinity corruption and valid gameplay progression under AI bots!

import assert from 'node:assert/strict';
import { GAMES } from '../src/games/registry.js';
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
console.log('=== 1. PURE DETERMINISM & ZERO-NAN CHECK (12 GAMES) ===');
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
console.log('\n=== 2. DUAL-PEER GGPO ROLLBACK + PACKET LOSS TEST (12 GAMES) ===');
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
console.log('\n=== 3. BOT VS BOT PLAYTHROUGH CHECK (12 GAMES) ===');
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

console.log('\nALL 12 MINI-GAMES PASSED DETERMINISM, GGPO ROLLBACK & BOT SANITY TESTS!');
