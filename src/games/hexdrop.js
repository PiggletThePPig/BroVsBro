// HEX DROP — Large Circular Grid of Small Square Tiles!
// Smaller players on a big circular square-tile board for huge tactical weaving & cutoffs! Best of 3!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const COLS = 19;
const ROWS = 15;
const TILE = 28;
const CX = LOGICAL_W / 2;
const CY = 290;
const CIRCLE_R = 206; // Overall circular boundary containing small square tiles!
const GRID_X = CX - (COLS * TILE) / 2;
const GRID_Y = CY - (ROWS * TILE) / 2;
const PLAYER_R = 9;
const TILE_DECAY = 40;
const WINS_NEEDED = 2;

// Precompute exact circular mask of square tiles
const IN_CIRCLE = new Uint8Array(COLS * ROWS);
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const tx = GRID_X + (c + 0.5) * TILE;
    const ty = GRID_Y + (r + 0.5) * TILE;
    IN_CIRCLE[r * COLS + c] = hypot(tx - CX, ty - CY) <= CIRCLE_R ? 1 : 0;
  }
}

function makeRunner(slot) {
  return {
    slot,
    x: CX + (slot === 0 ? -112 : 112),
    y: CY,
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
  tagline: 'Big circular tile floor! Squares vanish behind you — cut off your rival or SPACE-leap gaps!',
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
    // -2 = outside circle, 0 = intact square, 1..TILE_DECAY = decaying, -1 = fallen hole
    s.tiles = new Array(COLS * ROWS);
    for (let i = 0; i < COLS * ROWS; i++) {
      s.tiles[i] = IN_CIRCLE[i] ? 0 : -2;
    }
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
        if (b.fallen) b.fallScale = Math.max(0, b.fallScale - 0.055);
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

    for (let idx = 0; idx < s.tiles.length; idx++) {
      if (s.tiles[idx] > 0) {
        s.tiles[idx]++;
        if (s.tiles[idx] > TILE_DECAY) s.tiles[idx] = -1;
      }
    }

    const inputs = [in0, in1];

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
        b.vx = dx * 8.2;
        b.vy = dy * 8.2;
        b.dashTimer = 10;
        b.dashCd = 68;
        events.push({ id: `hd-ds-${s.tick}-${i}`, type: 'dash', x: b.x, y: b.y, burst: 6, color: P_COLORS[i].accent, grav: 0 });
      }

      if (b.dashTimer <= 0) {
        b.vx = b.vx * 0.68 + ix * 1.18;
        b.vy = b.vy * 0.68 + iy * 1.18;
      } else {
        b.vx *= 0.94;
        b.vy *= 0.94;
      }

      b.x += b.vx;
      b.y += b.vy;
    }

    // Exact Player-to-Player Shove Collision (PLAYER_R * 2 = 18px!)
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    const dx = b1.x - b0.x;
    const dy = b1.y - b0.y;
    const dist = hypot(dx, dy);
    const minSep = PLAYER_R * 2;
    if (dist < minSep && dist > 0.01) {
      const nx = dx / dist;
      const ny = dy / dist;
      const push0 = b1.dashTimer > 0 ? 9.5 : 3.2;
      const push1 = b0.dashTimer > 0 ? 9.5 : 3.2;
      b0.vx -= nx * push0; b0.vy -= ny * push0;
      b1.vx += nx * push1; b1.vy += ny * push1;
      b0.x -= nx * (minSep - dist) * 0.5; b0.y -= ny * (minSep - dist) * 0.5;
      b1.x += nx * (minSep - dist) * 0.5; b1.y += ny * (minSep - dist) * 0.5;
      if (b0.dashTimer > 0 || b1.dashTimer > 0) {
        events.push({ id: `hd-shv-${s.tick}`, type: 'bounce', popup: 'SHOVE', x: (b0.x + b1.x) * 0.5, y: (b0.y + b1.y) * 0.5 - 18, color: '#FFD600', shake: 5, burst: 8, grav: 0 });
      }
    }

    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const tid = this._tileAt(b.x, b.y);
      if (tid === -1 || s.tiles[tid] < 0) {
        if (b.dashTimer <= 0) b.fallen = true;
      } else if (s.tiles[tid] === 0 && b.dashTimer <= 0) {
        s.tiles[tid] = 1;
      }
    }

    if (b0.fallen || b1.fallen) {
      s.roundPause = 62;
      if (b0.fallen && b1.fallen) {
        s.roundMsg = 'DOUBLE DROP · REPLAY';
        events.push({ id: `hd-f2-${s.tick}`, type: 'splash', shake: 6 });
      } else if (b0.fallen) {
        s.scores[1]++;
        s.roundMsg = 'BRO 1 FELL · BRO 2 SCORES';
        events.push({ id: `hd-f0-${s.tick}`, type: 'splash', popup: 'DROPPED', x: clamp(b0.x, 80, LOGICAL_W - 80), y: clamp(b0.y, 100, LOGICAL_H - 60), color: P_COLORS[1].main, shake: 7, ring: 28 });
      } else {
        s.scores[0]++;
        s.roundMsg = 'BRO 2 FELL · BRO 1 SCORES';
        events.push({ id: `hd-f1-${s.tick}`, type: 'splash', popup: 'DROPPED', x: clamp(b1.x, 80, LOGICAL_W - 80), y: clamp(b1.y, 100, LOGICAL_H - 60), color: P_COLORS[0].main, shake: 7, ring: 28 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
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
        let nbrs = 0;
        if (c > 0 && s.tiles[idx - 1] === 0) nbrs++;
        if (c < COLS - 1 && s.tiles[idx + 1] === 0) nbrs++;
        if (r > 0 && s.tiles[idx - COLS] === 0) nbrs++;
        if (r < ROWS - 1 && s.tiles[idx + COLS] === 0) nbrs++;
        const sc = nbrs * 28 - d;
        if (sc > bestScore) {
          bestScore = sc;
          bestX = tx;
          bestY = ty;
        }
      }
    }
    let b = 0;
    if (bestX < me.x - 5) b |= BTN.LEFT;
    if (bestX > me.x + 5) b |= BTN.RIGHT;
    if (bestY < me.y - 5) b |= BTN.UP;
    if (bestY > me.y + 5) b |= BTN.DOWN;

    const foe = s.bros[1 - slot];
    if (hypot(foe.x - me.x, foe.y - me.y) < 44 && me.dashCd <= 0) b |= BTN.ACT1;
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // === DREAMY FLOATING PASTEL CLOUD-SKY WAFFLE ISLAND ===
    const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    sky.addColorStop(0, '#7DD3FC');
    sky.addColorStop(0.55, '#BAE6FD');
    sky.addColorStop(1, '#FDE68A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Smooth Fluffy Flat-Bottom Cumulus Clouds far below the floating tiles (zero notch artifacts!)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
    for (let cl = 0; cl < 7; cl++) {
      const cx = ((cl * 175 + s.tick * (0.25 + (cl % 3) * 0.12)) % (LOGICAL_W + 200)) - 100;
      const cy = 96 + (cl * 73) % 385;
      ctx.beginPath(); ctx.roundRect(cx - 40, cy - 8, 80, 22, 11); ctx.fill();
      ctx.beginPath(); ctx.arc(cx - 16, cy - 6, 18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 8, cy - 12, 22, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 26, cy - 4, 15, 0, Math.PI * 2); ctx.fill();
    }

    // Soft Floating Cloud-Shadow Rim underneath the circular board
    ctx.fillStyle = 'rgba(14, 116, 144, 0.14)';
    ctx.beginPath();
    ctx.arc(CX, CY + 12, CIRCLE_R + 10, 0, Math.PI * 2);
    ctx.fill();

    // Small Pastel Ceramic/Waffle Square Tiles in Circular Layout!
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const val = s.tiles[r * COLS + c];
        if (val < 0) continue;
        const x = GRID_X + c * TILE + 1.5;
        const y = GRID_Y + r * TILE + 1.5;
        const sz = TILE - 3;

        let fill = (r + c) % 2 === 0 ? '#FEFCE8' : '#E0F2FE';
        let stroke = '#38BDF8';
        let wobble = 0;
        if (val > 0) {
          const pct = val / TILE_DECAY;
          fill = pct < 0.5 ? '#FDE047' : '#FB7185';
          stroke = pct < 0.5 ? '#CA8A04' : '#BE123C';
          if (pct > 0.55) wobble = Math.sin(s.tick * 1.9 + r + c) * 1.8;
        }

        // Cute 3D tile thickness lip
        ctx.fillStyle = val > 0 ? '#9F1239' : '#7DD3FC';
        ctx.beginPath();
        ctx.roundRect(x + wobble, y + 3, sz, sz, 4);
        ctx.fill();

        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x + wobble, y, sz, sz, 4);
        ctx.fill();
        ctx.stroke();

        // Jagged crack lines when about to tumble away!
        if (val > TILE_DECAY * 0.45) {
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(x + wobble + 5, y + 5);
          ctx.lineTo(x + wobble + sz * 0.5, y + sz * 0.55);
          ctx.lineTo(x + wobble + sz - 5, y + sz - 6);
          ctx.stroke();
        }
      }
    }

    // Cute Tiny Marshmallow/Jellybean Runner Bros with Fluttering Mini-Capes!
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      if (b.fallScale <= 0.02) continue;
      const col = i === 0 ? '#0284C7' : '#E11D48';
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.fallScale * (b.dashTimer > 0 ? 1.24 : 1), b.fallScale * (b.dashTimer > 0 ? 1.24 : 1));

      if (b.dashCd > 0) {
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, PLAYER_R + 4, -Math.PI / 2, -Math.PI / 2 + (1 - b.dashCd / 68) * Math.PI * 2);
        ctx.stroke();
      }

      // Mini fluttering cape!
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-b.facing * 12, -5 + Math.sin(s.tick * 0.4) * 2);
      ctx.lineTo(-b.facing * 12, 5 + Math.sin(s.tick * 0.4) * 2);
      ctx.closePath();
      ctx.fill();

      // Exact PLAYER_R cute bean body + bright eyes!
      ctx.fillStyle = col;
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 1.75;
      ctx.beginPath(); ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(b.facing * 3, -2, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#18181B';
      ctx.beginPath(); ctx.arc(b.facing * 3.8, -2, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
