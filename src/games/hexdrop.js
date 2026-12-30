// HEX DROP — Crumbling Tile Floor + Shove-Dash Spleef!
// Tiles vanish right behind you! Cut off your rival or dash-shove them into the void! Best of 3!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const COLS = 12;
const ROWS = 7;
const TILE = 56;
const GRID_X = (LOGICAL_W - COLS * TILE) / 2;
const GRID_Y = 92;
const TILE_DECAY = 44; // Ticks after stepped on before falling!
const WINS_NEEDED = 2;

function makeRunner(slot) {
  return {
    slot,
    x: GRID_X + (slot === 0 ? 2.5 : COLS - 2.5) * TILE,
    y: GRID_Y + (ROWS / 2) * TILE,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    dashTimer: 0,
    dashCd: 0,
    fallen: false,
    fallScale: 1,
    prevBits: 0
  };
}

export const hexdrop = {
  id: 'hexdrop',
  name: 'HEX DROP',
  command: 'STAY ON!',
  tagline: 'Tiles crumble right behind you! Cut off your rival or SPACE-shove them off!',
  accent: '#A855F7',
  controls: [
    { keys: 'WASD / ARROWS', label: 'Run' },
    { keys: 'SPACE', label: 'Gap-Leap / Shove Dash' }
  ],
  usesPointer: false,

  init(seed) {
    const s = {
      rng: (seed ^ 0x88442211) >>> 0,
      tick: 0,
      scores: [0, 0],
      roundPause: 0,
      roundMsg: '',
      winner: 0,
      winReason: '',
      tiles: [],
      bros: [makeRunner(0), makeRunner(1)]
    };
    this._resetRound(s);
    return s;
  },

  _resetRound(s) {
    s.roundPause = 0;
    s.roundMsg = '';
    s.tiles = new Array(COLS * ROWS).fill(0); // 0 = intact, 1..TILE_DECAY = decaying, -1 = GONE!
    s.bros = [makeRunner(0), makeRunner(1)];
  },

  _tileAt(x, y) {
    const c = Math.floor((x - GRID_X) / TILE);
    const r = Math.floor((y - GRID_Y) / TILE);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
    return r * COLS + c;
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.roundPause > 0) {
      s.roundPause--;
      for (const b of s.bros) {
        if (b.fallen) b.fallScale = Math.max(0, b.fallScale - 0.05);
      }
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'LAST BRO STANDING!';
          events.push({ id: `hd-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'LAST BRO STANDING!';
          events.push({ id: `hd-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetRound(s);
        }
      }
      return;
    }

    // Decay stepped tiles
    for (let idx = 0; idx < s.tiles.length; idx++) {
      if (s.tiles[idx] > 0) {
        s.tiles[idx]++;
        if (s.tiles[idx] > TILE_DECAY) {
          s.tiles[idx] = -1;
        }
      }
    }

    const inputs = [in0, in1];

    // Move runners
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      if (b.dashCd > 0) b.dashCd--;
      if (b.dashTimer > 0) b.dashTimer--;

      let ix = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
      let iy = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);
      if (ix !== 0 && iy !== 0) {
        ix *= 0.70710678;
        iy *= 0.70710678;
      }
      if (ix !== 0) b.facing = ix > 0 ? 1 : -1;

      if (justPressed(bits, prev, BTN.ACT1) && b.dashCd <= 0) {
        const dx = ix === 0 && iy === 0 ? b.facing : ix;
        const dy = ix === 0 && iy === 0 ? 0 : iy;
        b.vx = dx * 11.2;
        b.vy = dy * 11.2;
        b.dashTimer = 11;
        b.dashCd = 66;
        events.push({ id: `hd-ds-${s.tick}-${i}`, type: 'dash', x: b.x, y: b.y, burst: 8, color: P_COLORS[i].accent, grav: 0 });
      }

      if (b.dashTimer <= 0) {
        b.vx = b.vx * 0.72 + ix * 1.45;
        b.vy = b.vy * 0.72 + iy * 1.45;
      } else {
        b.vx *= 0.94;
        b.vy *= 0.94;
      }

      b.x += b.vx;
      b.y += b.vy;
    }

    // Bro-to-bro shove collision!
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    const dx = b1.x - b0.x;
    const dy = b1.y - b0.y;
    const dist = hypot(dx, dy);
    if (dist < 38 && dist > 0.01) {
      const nx = dx / dist;
      const ny = dy / dist;
      const push0 = b1.dashTimer > 0 ? 13 : 4.5;
      const push1 = b0.dashTimer > 0 ? 13 : 4.5;
      b0.vx -= nx * push0;
      b0.vy -= ny * push0;
      b1.vx += nx * push1;
      b1.vy += ny * push1;
      b0.x -= nx * (38 - dist) * 0.5;
      b0.y -= ny * (38 - dist) * 0.5;
      b1.x += nx * (38 - dist) * 0.5;
      b1.y += ny * (38 - dist) * 0.5;
      if (b0.dashTimer > 0 || b1.dashTimer > 0) {
        events.push({ id: `hd-shv-${s.tick}`, type: 'bounce', popup: 'SHOVE!!', x: (b0.x + b1.x) * 0.5, y: (b0.y + b1.y) * 0.5 - 24, color: '#FFD600', shake: 8, burst: 14, grav: 0 });
      }
    }

    // Trigger tiles & check void falls! (Mid-dash lets you leap over 1-tile holes!)
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const tid = this._tileAt(b.x, b.y);
      if (tid === -1 || s.tiles[tid] === -1) {
        if (b.dashTimer <= 0) b.fallen = true;
      } else if (s.tiles[tid] === 0 && b.dashTimer <= 0) {
        s.tiles[tid] = 1;
      }
    }

    if (b0.fallen || b1.fallen) {
      s.roundPause = 64;
      if (b0.fallen && b1.fallen) {
        s.roundMsg = 'DOUBLE DROP! REPLAY!';
        events.push({ id: `hd-f2-${s.tick}`, type: 'splash', shake: 9 });
      } else if (b0.fallen) {
        s.scores[1]++;
        s.roundMsg = 'BRO 1 FELL! BRO 2 SCORES!';
        events.push({ id: `hd-f0-${s.tick}`, type: 'splash', popup: 'DROPPED!', x: clamp(b0.x, 80, LOGICAL_W - 80), y: clamp(b0.y, 100, LOGICAL_H - 60), color: P_COLORS[1].main, shake: 10 });
      } else {
        s.scores[0]++;
        s.roundMsg = 'BRO 2 FELL! BRO 1 SCORES!';
        events.push({ id: `hd-f1-${s.tick}`, type: 'splash', popup: 'DROPPED!', x: clamp(b1.x, 80, LOGICAL_W - 80), y: clamp(b1.y, 100, LOGICAL_H - 60), color: P_COLORS[0].main, shake: 10 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    // Find best intact nearby tile maximizing neighbor safety!
    let bestScore = -9999;
    let bestX = me.x;
    let bestY = me.y;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        if (s.tiles[idx] !== 0) continue;
        const tx = GRID_X + (c + 0.5) * TILE;
        const ty = GRID_Y + (r + 0.5) * TILE;
        const d = hypot(tx - me.x, ty - me.y);
        // Count safe neighbors
        let nbrs = 0;
        if (c > 0 && s.tiles[idx - 1] === 0) nbrs++;
        if (c < COLS - 1 && s.tiles[idx + 1] === 0) nbrs++;
        if (r > 0 && s.tiles[idx - COLS] === 0) nbrs++;
        if (r < ROWS - 1 && s.tiles[idx + COLS] === 0) nbrs++;
        const sc = nbrs * 42 - d;
        if (sc > bestScore) {
          bestScore = sc;
          bestX = tx;
          bestY = ty;
        }
      }
    }
    let b = 0;
    if (bestX < me.x - 8) b |= BTN.LEFT;
    if (bestX > me.x + 8) b |= BTN.RIGHT;
    if (bestY < me.y - 8) b |= BTN.UP;
    if (bestY > me.y + 8) b |= BTN.DOWN;

    const foe = s.bros[1 - slot];
    if (hypot(foe.x - me.x, foe.y - me.y) < 70 && me.dashCd <= 0) b |= BTN.ACT1;
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    drawComicBg(ctx, '#120826', '#1A0D38', s.tick);

    // Draw Tile Grid
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const val = s.tiles[r * COLS + c];
        if (val === -1) continue;
        const x = GRID_X + c * TILE + 3;
        const y = GRID_Y + r * TILE + 3;
        const sz = TILE - 6;

        let fill = (r + c) % 2 === 0 ? '#5C4B99' : '#6F5BB5';
        let wobble = 0;
        if (val > 0) {
          const pct = val / TILE_DECAY;
          fill = pct < 0.5 ? '#FFD600' : '#FF3B5C';
          if (pct > 0.55) wobble = Math.sin(s.tick * 1.8 + r + c) * 3;
        }

        ctx.fillStyle = fill;
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(x + wobble, y, sz, sz, 9);
        ctx.fill();
        ctx.stroke();

        // Subtle gloss
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x + wobble + 6, y + 6, sz - 12, 8);
      }
    }

    // Draw Runners
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      if (b.fallScale <= 0.02) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.fallScale * (b.dashTimer > 0 ? 1.2 : 1), b.fallScale * (b.dashTimer > 0 ? 1.2 : 1));
      if (!b.fallen) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 14, 18, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      drawBroHead(ctx, 0, b.dashTimer > 0 ? -12 : -4, 19, i, {
        facing: b.facing,
        expr: b.fallen ? 'hurt' : b.dashTimer > 0 ? 'angry' : 'hype'
      });
      ctx.restore();
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
