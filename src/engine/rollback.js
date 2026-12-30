// GGPO-Style Deterministic Rollback Simulation Runner
// Supports: 'online' (symmetrical rollback + clock sync + checksum resync), 'local' (2P), and 'bot' (1P vs AI).

import { cloneState, hashState } from './detMath.js';
import { emptyInput, copyInput, inputsEqual } from './input.js';

export const TICK_RATE = 60;
export const TICK_MS = 1000 / TICK_RATE;
const MAX_ROLLBACK = 18;
const HISTORY_SEND = 12;
const RING_SIZE = 64;

export class RollbackRunner {
  constructor({ game, seed, mode, localSlot, net, inputDelay = 1, onEvents, onComplete, onSyncState }) {
    this.game = game;
    this.seed = seed >>> 0;
    this.mode = mode; // 'online' | 'local' | 'bot'
    this.localSlot = localSlot; // 0 (Host/P1) or 1 (Guest/P2)
    this.net = net;
    this.inputDelay = mode === 'online' ? Math.max(0, Math.min(4, inputDelay)) : 0;
    this.onEvents = onEvents || (() => {});
    this.onComplete = onComplete || (() => {});
    this.onSyncState = onSyncState || (() => {});

    this.frame = 0; // Next frame index to simulate
    this.confirmedFrame = -1; // Highest frame where both inputs are confirmed
    this.remoteHighestReceived = -1;
    this.remoteAdv = 0;
    this.smoothedSyncDrift = 0;
    this.syncing = false;
    this.finished = false;
    this.finishSent = false;
    this.winTick = -1;

    // Ring buffers indexed by frame % RING_SIZE
    this.snapshots = new Array(RING_SIZE).fill(null);
    this.snapFrame = new Int32Array(RING_SIZE).fill(-1);
    this.inputs = [new Array(RING_SIZE).fill(null), new Array(RING_SIZE).fill(null)];
    this.inputFrame = [new Int32Array(RING_SIZE).fill(-1), new Int32Array(RING_SIZE).fill(-1)];
    this.remoteConfirmed = new Uint8Array(RING_SIZE); // 1 if confirmed for that frame

    // Initialize frame 0 pre-state
    this.state = this.game.init(this.seed);
    this._saveSnapshot(-1, this.state);

    // Pre-fill initial delay frames with neutral inputs so both peers match from tick 0
    for (let f = 0; f < this.inputDelay; f++) {
      this._setInput(0, f, emptyInput(), true);
      this._setInput(1, f, emptyInput(), true);
    }

    // Track cosmetic events already played so rollbacks never duplicate SFX/VFX
    this.playedEvents = new Set();

    // Diagnostics
    this.rollbackCount = 0;
    this.maxRollback = 0;
    this.resyncCount = 0;
    this.lastChecksumFrame = 0;
    this.lastSendTime = 0;
    this.accumMs = 0;
    this.lastRafTs = 0;
  }

  _advanceConfirmedFrame() {
    while (
      this.confirmedFrame + 1 < this.frame &&
      this._isRemoteConfirmed(this.confirmedFrame + 1) &&
      this._getInput(this.localSlot, this.confirmedFrame + 1)
    ) {
      this.confirmedFrame++;
    }
  }

  _saveSnapshot(f, st) {
    const idx = ((f % RING_SIZE) + RING_SIZE) % RING_SIZE;
    this.snapshots[idx] = cloneState(st);
    this.snapFrame[idx] = f;
  }

  _getSnapshot(f) {
    const idx = ((f % RING_SIZE) + RING_SIZE) % RING_SIZE;
    return this.snapFrame[idx] === f ? this.snapshots[idx] : null;
  }

  _setInput(slot, f, inp, confirmed) {
    const idx = ((f % RING_SIZE) + RING_SIZE) % RING_SIZE;
    this.inputs[slot][idx] = copyInput(inp);
    this.inputFrame[slot][idx] = f;
    if (slot !== this.localSlot) {
      this.remoteConfirmed[idx] = confirmed ? 1 : 0;
    }
  }

  _getInput(slot, f) {
    const idx = ((f % RING_SIZE) + RING_SIZE) % RING_SIZE;
    if (this.inputFrame[slot][idx] === f && this.inputs[slot][idx]) {
      return this.inputs[slot][idx];
    }
    return null;
  }

  _isRemoteConfirmed(f) {
    const idx = ((f % RING_SIZE) + RING_SIZE) % RING_SIZE;
    return this.inputFrame[1 - this.localSlot][idx] === f && this.remoteConfirmed[idx] === 1;
  }

  _predictRemoteInput(f) {
    const remoteSlot = 1 - this.localSlot;
    for (let k = f - 1; k >= Math.max(0, f - MAX_ROLLBACK - 4); k--) {
      const prev = this._getInput(remoteSlot, k);
      if (prev) return copyInput(prev);
    }
    return emptyInput();
  }

  _dispatchEvents(events) {
    if (!events || events.length === 0) return;
    const fresh = [];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const key = ev.id !== undefined ? ev.id : `${this.frame}:${ev.type}:${i}`;
      if (!this.playedEvents.has(key)) {
        this.playedEvents.add(key);
        fresh.push(ev);
      }
    }
    if (this.playedEvents.size > 600) {
      let drop = 200;
      for (const k of this.playedEvents) {
        this.playedEvents.delete(k);
        if (--drop <= 0) break;
      }
    }
    if (fresh.length > 0) this.onEvents(fresh);
  }

  // Receive network packet during active match
  handleNetMessage(msg) {
    if (this.mode !== 'online') return;

    if (msg.t === 'in') {
      const remoteSlot = 1 - this.localSlot;
      if (typeof msg.adv === 'number') {
        this.remoteAdv = msg.adv;
      }
      const hist = msg.h;
      if (!Array.isArray(hist)) return;

      let earliestMispred = Infinity;

      for (let i = 0; i < hist.length; i++) {
        const tuple = hist[i];
        const f = tuple[0];
        if (f < 0 || f <= this.confirmedFrame) continue;
        if (f > this.frame + MAX_ROLLBACK + 8) continue;

        const actual = { b: tuple[1] | 0, ax: tuple[2] | 0, ay: tuple[3] | 0 };
        if (f > this.remoteHighestReceived) this.remoteHighestReceived = f;

        const alreadyConfirmed = this._isRemoteConfirmed(f);
        if (alreadyConfirmed) continue;

        const existing = this._getInput(remoteSlot, f);
        if (f < this.frame && (!existing || !inputsEqual(existing, actual))) {
          if (f < earliestMispred) earliestMispred = f;
        }
        this._setInput(remoteSlot, f, actual, true);
      }

      // Advance confirmedFrame monotonically
      this._advanceConfirmedFrame();

      // Rollback & resimulate if a past frame was mispredicted
      if (earliestMispred < this.frame) {
        this._rollbackFrom(earliestMispred);
      }

      // Host sends periodic checksum of confirmed state
      if (this.localSlot === 0 && this.confirmedFrame >= this.lastChecksumFrame + 30) {
        const chkF = this.confirmedFrame;
        const snap = this._getSnapshot(chkF);
        if (snap) {
          this.lastChecksumFrame = chkF;
          this.net.sendFast({ t: 'chk', f: chkF, h: hashState(snap) });
        }
      }
      return;
    }

    if (msg.t === 'chk' && this.localSlot === 1) {
      const snap = this._getSnapshot(msg.f);
      if (snap) {
        const localH = hashState(snap);
        if (localH !== msg.h) {
          this.net.sendReliable({ t: 'req_sync', f: msg.f });
        }
      }
      return;
    }

    if (msg.t === 'req_sync' && this.localSlot === 0) {
      const targetF = Math.min(this.confirmedFrame, this.frame - 1);
      const snap = this._getSnapshot(targetF);
      if (snap) {
        this.net.sendReliable({ t: 'resync', f: targetF, s: snap });
      }
      return;
    }

    if (msg.t === 'resync' && this.localSlot === 1) {
      if (msg.f >= 0 && msg.s) {
        this.resyncCount++;
        this._saveSnapshot(msg.f, msg.s);
        this.state = cloneState(msg.s);
        const endF = this.frame;
        this.frame = msg.f + 1;
        while (this.frame < endF) {
          const i0 = this._getInput(0, this.frame) || this._predictRemoteInput(this.frame);
          const i1 = this._getInput(1, this.frame) || this._predictRemoteInput(this.frame);
          this.game.step(this.state, i0, i1, []);
          this._saveSnapshot(this.frame, this.state);
          this.frame++;
        }
      }
    }
  }

  _rollbackFrom(startFrame) {
    const baseSnap = this._getSnapshot(startFrame - 1);
    if (!baseSnap) return;

    const depth = this.frame - startFrame;
    this.rollbackCount++;
    if (depth > this.maxRollback) this.maxRollback = depth;

    this.state = cloneState(baseSnap);
    if (this.state.winner === 0) this.winTick = -1;
    const targetEnd = this.frame;

    for (let f = startFrame; f < targetEnd; f++) {
      let in0 = this._getInput(0, f);
      let in1 = this._getInput(1, f);
      if (!in0) {
        in0 = this.localSlot === 0 ? emptyInput() : this._predictRemoteInput(f);
        this._setInput(0, f, in0, false);
      }
      if (!in1) {
        in1 = this.localSlot === 1 ? emptyInput() : this._predictRemoteInput(f);
        this._setInput(1, f, in1, false);
      }
      const events = [];
      this.game.step(this.state, in0, in1, events);
      if (this.state.winner !== 0 && this.winTick === -1) {
        this.winTick = f;
      }
      this._saveSnapshot(f, this.state);
      this._dispatchEvents(events);
    }
  }

  _sendInputPacket(latestLocalFrame) {
    const hist = [];
    const start = Math.max(0, latestLocalFrame - HISTORY_SEND + 1);
    for (let f = latestLocalFrame; f >= start; f--) {
      const inp = this._getInput(this.localSlot, f);
      if (inp) hist.push([f, inp.b, inp.ax, inp.ay]);
    }
    const localAdv = this.frame - this.remoteHighestReceived;
    this.net.sendFast({
      t: 'in',
      f: latestLocalFrame,
      adv: localAdv,
      h: hist
    });
    this.lastSendTime = performance.now();
  }

  // Advance simulation cleanly from requestAnimationFrame timestamp
  update(nowTs, inputManager) {
    if (this.finished) return;

    if (this.lastRafTs === 0) {
      this.lastRafTs = nowTs;
      return;
    }
    const rawDt = Math.min(80, Math.max(0, nowTs - this.lastRafTs));
    this.lastRafTs = nowTs;

    // GGPO Clock Synchronization: gently stretch tick interval if we're ahead of remote
    let effectiveTickMs = TICK_MS;
    if (this.mode === 'online' && this.remoteHighestReceived >= 0) {
      const localAdv = this.frame - this.remoteHighestReceived;
      const drift = (localAdv - this.remoteAdv) * 0.5;
      this.smoothedSyncDrift = this.smoothedSyncDrift * 0.85 + drift * 0.15;
      if (this.smoothedSyncDrift > 0.75) {
        effectiveTickMs = TICK_MS + Math.min(2.5, this.smoothedSyncDrift * 0.9);
      }
    }

    this.accumMs += rawDt;

    // Cap ticks per frame to prevent spiral of death
    let steps = 0;
    while (this.accumMs >= effectiveTickMs && steps < 4) {
      if (this.mode === 'online') {
        // Stall guard if too far ahead of confirmed remote input
        const unconfirmedGap = this.frame - this.confirmedFrame;
        if (unconfirmedGap >= MAX_ROLLBACK - 1) {
          if (!this.syncing) {
            this.syncing = true;
            this.onSyncState(true);
          }
          // Re-send latest inputs every 45ms while waiting
          if (nowTs - this.lastSendTime > 45) {
            this._sendInputPacket(this.frame + this.inputDelay - 1);
          }
          this.accumMs = 0;
          break;
        }
        if (this.syncing) {
          this.syncing = false;
          this.onSyncState(false);
        }
      }

      this.accumMs -= effectiveTickMs;
      this._stepOneTick(inputManager);
      steps++;

      // Check win condition (in online mode, wait until winning frame is confirmed OR 18 frames past win so no rollback flips winner!)
      if (this.state.winner !== 0 && !this.finishSent) {
        const winConfirmed = this.mode !== 'online' || this.confirmedFrame >= this.frame - 1 || (this.winTick >= 0 && this.frame - this.winTick >= 18);
        if (winConfirmed) {
          this.finished = true;
          this.finishSent = true;
          this.onComplete(this.state.winner, this.state.winReason || '');
          break;
        }
      }
    }
  }

  _stepOneTick(inputManager) {
    let in0, in1;

    if (this.mode === 'local') {
      const pair = inputManager.sampleLocalPair();
      in0 = pair[0];
      in1 = pair[1];
    } else if (this.mode === 'bot') {
      in0 = inputManager.sampleSingle(Boolean(this.game.usesPointer));
      in1 = this.game.botInput ? this.game.botInput(this.state, 1) : emptyInput();
    } else {
      // Online GGPO rollback
      const sampled = inputManager.sampleSingle(Boolean(this.game.usesPointer));
      const targetFrame = this.frame + this.inputDelay;
      this._setInput(this.localSlot, targetFrame, sampled, true);
      this._sendInputPacket(targetFrame);

      in0 = this._getInput(0, this.frame);
      in1 = this._getInput(1, this.frame);
      if (this.localSlot === 0) {
        if (!in0) in0 = emptyInput();
        if (!in1) {
          in1 = this._predictRemoteInput(this.frame);
          this._setInput(1, this.frame, in1, false);
        }
      } else {
        if (!in1) in1 = emptyInput();
        if (!in0) {
          in0 = this._predictRemoteInput(this.frame);
          this._setInput(0, this.frame, in0, false);
        }
      }
    }

    const events = [];
    this.game.step(this.state, in0, in1, events);
    if (this.state.winner !== 0 && this.winTick === -1) {
      this.winTick = this.frame;
    }
    this._saveSnapshot(this.frame, this.state);
    this._dispatchEvents(events);
    this.frame++;
    if (this.mode === 'online') {
      this._advanceConfirmedFrame();
    }
  }
}
