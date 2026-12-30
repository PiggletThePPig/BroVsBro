// TRON BROS — Crisp Neon Light-Cycle Trail Battle w/ 1-Turn Buffer & Turbo Boost!
// Cut off your opponent, leave solid neon walls, don't crash! Best of 3!

import { BTN, LOGICAL_W, LOGICAL_H } from '../engine/input.js';
import { P_COLORS, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const CELL = 12;
const GW = 72;
const GH = 36;
const OX = (LOGICAL_W - GW * CELL) / 2;
const OY = 76;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // 0:R, 1:D, 2:L, 3:U
const WINS_NEEDED = 2;

function makeCycle(slot) {
  return {
    slot,
    x: slot === 0 ? 14 : GW - 15,
    y: Math.floor(GH / 2),
    dir: slot === 0 ? 0 : 2,
    queuedDir: -1,
    boost: 100,
    boosting: false,
    stepAccum: 0,
    alive: true,
    prevBits: 0
  };
}

export const tronbros = {
  id: 'tronbros',
  name: 'TRON BROS',
  command: 'CUT EM OFF!',
  tagline: 'Leave neon light walls & trap your rival! Hold SPACE for Turbo Boost! Best of 3!',
  accent: '#00F5D4',
  controls: [
    { keys: 'WASD / ARROWS', label: 'Sharp 90° Turn' },
    { keys: 'SPACE (HOLD)', label: 'Turbo Boost' }
  ],
  usesPointer: false,

  init(seed) {
    const s = {
      rng: (seed ^ 0x55667788) >>> 0,
      tick: 0,
      scores: [0, 0],
      roundPause: 0,
      roundMsg: '',
      winner: 0,
      winReason: '',
      grid: [],
      cycles: [makeCycle(0), makeCycle(1)]
    };
    this._resetRound(s);
    return s;
  },

  _resetRound(s) {
    s.roundPause = 0;
    s.roundMsg = '';
    s.grid = new Array(GW * GH).fill(0);
    s.cycles = [makeCycle(0), makeCycle(1)];
    for (let i = 0; i < 2; i++) {
      const c = s.cycles[i];
      s.grid[c.y * GW + c.x] = i + 1;
    }
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.roundPause > 0) {
      s.roundPause--;
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'GRID CHAMPION!';
          events.push({ id: `tr-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'GRID CHAMPION!';
          events.push({ id: `tr-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetRound(s);
        }
      }
      return;
    }

    const inputs = [in0, in1];

    // Read crisp directional input with 1-turn buffer (prevents 180 self-crash & drops!)
    for (let i = 0; i < 2; i++) {
      const c = s.cycles[i];
      const bits = inputs[i].b;
      const newBits = bits & ~c.prevBits;
      c.prevBits = bits;

      // Prefer newly pressed direction, else held direction
      const checkDir = (mask) => {
        if (mask & BTN.RIGHT) return 0;
        if (mask & BTN.DOWN) return 1;
        if (mask & BTN.LEFT) return 2;
        if (mask & BTN.UP) return 3;
        return -1;
      };
      let req = checkDir(newBits);
      if (req === -1) req = checkDir(bits);
      if (req !== -1 && req !== c.dir && (req + 2) % 4 !== c.dir) {
        c.queuedDir = req;
      }

      const wantBoost = (bits & BTN.ACT1) !== 0;
      if (wantBoost && c.boost > 4) {
        c.boosting = true;
        c.boost = Math.max(0, c.boost - 2.2);
      } else {
        c.boosting = false;
        c.boost = Math.min(100, c.boost + 0.65);
      }
    }

    // Advance cycles on grid (normal: 1 cell per 2 ticks = 30 cells/s, boost: 1 cell per tick = 60 cells/s!)
    const moves = [0, 0];
    for (let i = 0; i < 2; i++) {
      const c = s.cycles[i];
      c.stepAccum += c.boosting ? 2 : 1;
      while (c.stepAccum >= 2) {
        c.stepAccum -= 2;
        moves[i]++;
      }
    }

    const maxMoves = Math.max(moves[0], moves[1]);
    for (let m = 0; m < maxMoves; m++) {
      const nextPos = [null, null];
      for (let i = 0; i < 2; i++) {
        if (m >= moves[i]) continue;
        const c = s.cycles[i];
        if (c.queuedDir !== -1 && (c.queuedDir + 2) % 4 !== c.dir) {
          c.dir = c.queuedDir;
          c.queuedDir = -1;
        }
        nextPos[i] = [c.x + DIRS[c.dir][0], c.y + DIRS[c.dir][1]];
      }

      // Check head-on same-cell collision
      if (nextPos[0] && nextPos[1] && nextPos[0][0] === nextPos[1][0] && nextPos[0][1] === nextPos[1][1]) {
        s.cycles[0].alive = false;
        s.cycles[1].alive = false;
      } else {
        for (let i = 0; i < 2; i++) {
          if (!nextPos[i]) continue;
          const [nx, ny] = nextPos[i];
          if (nx < 0 || nx >= GW || ny < 0 || ny >= GH || s.grid[ny * GW + nx] !== 0) {
            s.cycles[i].alive = false;
          } else {
            s.cycles[i].x = nx;
            s.cycles[i].y = ny;
            s.grid[ny * GW + nx] = i + 1;
          }
        }
      }

      if (!s.cycles[0].alive || !s.cycles[1].alive) break;
    }

    const a0 = s.cycles[0].alive;
    const a1 = s.cycles[1].alive;
    if (!a0 || !a1) {
      s.roundPause = 66;
      if (!a0 && !a1) {
        s.roundMsg = 'HEAD-ON CRASH! REPLAY!';
        events.push({ id: `tr-d2-${s.tick}`, type: 'boom', shake: 12, burst: 28, x: OX + s.cycles[0].x * CELL, y: OY + s.cycles[0].y * CELL, color: '#FFD600', grav: 0 });
      } else if (!a0) {
        s.scores[1]++;
        s.roundMsg = 'BRO 1 DEREZZED! BRO 2 SCORES!';
        events.push({ id: `tr-d0-${s.tick}`, type: 'boom', popup: 'DEREZZED!', x: OX + s.cycles[0].x * CELL, y: OY + s.cycles[0].y * CELL, color: P_COLORS[0].main, shake: 12, burst: 26, grav: 0 });
      } else {
        s.scores[0]++;
        s.roundMsg = 'BRO 2 DEREZZED! BRO 1 SCORES!';
        events.push({ id: `tr-d1-${s.tick}`, type: 'boom', popup: 'DEREZZED!', x: OX + s.cycles[1].x * CELL, y: OY + s.cycles[1].y * CELL, color: P_COLORS[1].main, shake: 12, burst: 26, grav: 0 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.cycles[slot];
    const dirToBtn = [BTN.RIGHT, BTN.DOWN, BTN.LEFT, BTN.UP];

    // Look ahead in 3 legal directions (straight, left, right) and pick the one with most free cells!
    const candidates = [me.dir, (me.dir + 1) % 4, (me.dir + 3) % 4];
    let bestDir = me.dir;
    let bestScore = -1;

    for (const d of candidates) {
      let open = 0;
      let cx = me.x;
      let cy = me.y;
      for (let step = 1; step <= 18; step++) {
        cx += DIRS[d][0];
        cy += DIRS[d][1];
        if (cx < 0 || cx >= GW || cy < 0 || cy >= GH || s.grid[cy * GW + cx] !== 0) break;
        open++;
      }
      // Slight preference to continue straight, plus aggressive intercepting toward foe
      const foe = s.cycles[1 - slot];
      const nextX = me.x + DIRS[d][0];
      const nextY = me.y + DIRS[d][1];
      const closer = Math.abs(nextX - foe.x) + Math.abs(nextY - foe.y) < Math.abs(me.x - foe.x) + Math.abs(me.y - foe.y);
      const score = open * 10 + (d === me.dir ? 4 : 0) + (closer && open > 5 ? 6 : 0) + ((s.tick + slot * 11) % 3);
      if (score > bestScore) {
        bestScore = score;
        bestDir = d;
      }
    }
    let b = dirToBtn[bestDir];
    if (bestScore > 120 && me.boost > 55 && s.tick % 40 < 12) b |= BTN.ACT1;
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    ctx.fillStyle = '#070A16';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Neon Grid Arena
    ctx.fillStyle = '#0B1024';
    ctx.strokeStyle = '#00F5D4';
    ctx.lineWidth = 4;
    ctx.fillRect(OX, OY, GW * CELL, GH * CELL);
    ctx.strokeRect(OX, OY, GW * CELL, GH * CELL);

    ctx.strokeStyle = 'rgba(0, 245, 212, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= GW; x += 4) {
      ctx.beginPath(); ctx.moveTo(OX + x * CELL, OY); ctx.lineTo(OX + x * CELL, OY + GH * CELL); ctx.stroke();
    }
    for (let y = 0; y <= GH; y += 4) {
      ctx.beginPath(); ctx.moveTo(OX, OY + y * CELL); ctx.lineTo(OX + GW * CELL, OY + y * CELL); ctx.stroke();
    }

    // Light Trails
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const v = s.grid[y * GW + x];
        if (v === 0) continue;
        ctx.fillStyle = P_COLORS[v - 1].main;
        ctx.fillRect(OX + x * CELL + 1, OY + y * CELL + 1, CELL - 2, CELL - 2);
      }
    }

    // Cycle Heads
    for (let i = 0; i < 2; i++) {
      const c = s.cycles[i];
      if (!c.alive) continue;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = P_COLORS[i].main;
      ctx.lineWidth = 3;
      ctx.fillRect(OX + c.x * CELL - 2, OY + c.y * CELL - 2, CELL + 4, CELL + 4);
      ctx.strokeRect(OX + c.x * CELL - 2, OY + c.y * CELL - 2, CELL + 4, CELL + 4);

      // Boost Bar in bottom corners
      const bx = i === 0 ? OX : OX + GW * CELL - 140;
      ctx.fillStyle = '#1D2542';
      ctx.fillRect(bx, OY + GH * CELL + 8, 140, 10);
      ctx.fillStyle = P_COLORS[i].accent;
      ctx.fillRect(bx, OY + GH * CELL + 8, 140 * (c.boost / 100), 10);
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
