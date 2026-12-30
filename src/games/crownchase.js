// CROWN CHASE — Symmetrical 2D Platformer King-of-the-Crown!
// Grab the Golden Crown at center & hold it to reach 100%! Chaser gets speed boost + Dash-Steal!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader } from '../engine/juice.js';

const GRAVITY = 0.64;
const BASE_SPD = 5.4;
const CHASER_SPD = 6.2;
const JUMP_VY = -12.6;
const FLOOR_Y = 478;
const WIN_CHARGE = 510; // ~8.5 seconds of crown hold

// 100% symmetrical platforms
const PLATFORMS = [
  { x: 110, y: 372, w: 200, h: 16 },
  { x: LOGICAL_W - 310, y: 372, w: 200, h: 16 },
  { x: 355, y: 282, w: 250, h: 16 },
  { x: 140, y: 192, w: 180, h: 16 },
  { x: LOGICAL_W - 320, y: 192, w: 180, h: 16 }
];

const JUMP_PADS = [
  { x: 74, y: FLOOR_Y - 12, w: 54 },
  { x: LOGICAL_W - 128, y: FLOOR_Y - 12, w: 54 }
];

function makeChaser(slot) {
  return {
    slot,
    x: slot === 0 ? 180 : LOGICAL_W - 180,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    grounded: true,
    jumpsLeft: 2,
    dashTimer: 0,
    dashCd: 0,
    stunTimer: 0,
    charge: 0,
    prevBits: 0
  };
}

export const crownchase = {
  id: 'crownchase',
  name: 'CROWN CHASE',
  command: 'HOLD CROWN!',
  tagline: 'Grab the Golden Crown & fill to 100%! Chaser moves faster — SPACE to Dash-Steal!',
  accent: '#FFD600',
  controls: [
    { keys: 'A / D', label: 'Run' },
    { keys: 'W', label: 'Double Jump' },
    { keys: 'SPACE', label: 'Dash / Steal Crown' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x99117733) >>> 0,
      tick: 0,
      winner: 0,
      winReason: '',
      crownHolder: -1, // -1 = free at crownX/Y, 0 = P1, 1 = P2
      crownX: LOGICAL_W / 2,
      crownY: 256,
      stealImmunity: 0,
      bros: [makeChaser(0), makeChaser(1)]
    };
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.stealImmunity > 0) s.stealImmunity--;

    const inputs = [in0, in1];

    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      if (b.dashTimer > 0) b.dashTimer--;
      if (b.dashCd > 0) b.dashCd--;
      if (b.stunTimer > 0) b.stunTimer--;

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const down = (bits & BTN.DOWN) !== 0;
      const jumpTap = justPressed(bits, prev, BTN.UP);
      const dashTap = justPressed(bits, prev, BTN.ACT1);

      const isHolder = s.crownHolder === i;
      const maxSpd = isHolder ? BASE_SPD : CHASER_SPD;

      if (b.stunTimer <= 0 && b.dashTimer <= 0) {
        if (left && !right) {
          b.vx = -maxSpd;
          b.facing = -1;
        } else if (right && !left) {
          b.vx = maxSpd;
          b.facing = 1;
        } else {
          b.vx *= 0.72;
        }

        if (jumpTap && b.jumpsLeft > 0) {
          b.vy = JUMP_VY;
          b.grounded = false;
          b.jumpsLeft--;
          events.push({ id: `cc-jp-${s.tick}-${i}`, type: 'jump' });
        }

        if (dashTap && b.dashCd <= 0) {
          b.dashTimer = 10;
          b.dashCd = 54;
          b.vx = b.facing * 12.8;
          b.vy = Math.min(b.vy, -1.5);
          events.push({ id: `cc-ds-${s.tick}-${i}`, type: 'dash', x: b.x, y: b.y - 24, burst: 8, color: P_COLORS[i].accent, grav: 0 });
        }
      } else if (b.stunTimer > 0) {
        b.vx *= 0.88;
      }

      const prevY = b.y;
      b.x = clamp(b.x + b.vx, 28, LOGICAL_W - 28);
      b.vy += GRAVITY;
      b.y += b.vy;
      b.grounded = false;

      // One-way platform landings (hold S to drop through!)
      if (b.vy >= 0 && !down) {
        for (const p of PLATFORMS) {
          if (b.x > p.x - 12 && b.x < p.x + p.w + 12 && prevY <= p.y + 4 && b.y >= p.y) {
            b.y = p.y;
            b.vy = 0;
            b.grounded = true;
            b.jumpsLeft = 2;
            break;
          }
        }
      }

      // Main floor
      if (b.y >= FLOOR_Y) {
        b.y = FLOOR_Y;
        b.vy = 0;
        b.grounded = true;
        b.jumpsLeft = 2;
      }

      // Spring Jump Pads!
      for (const pad of JUMP_PADS) {
        if (b.x >= pad.x && b.x <= pad.x + pad.w && b.y >= pad.y - 6 && b.vy >= 0) {
          b.vy = -17.5;
          b.grounded = false;
          b.jumpsLeft = 1;
          events.push({ id: `cc-pd-${s.tick}-${i}`, type: 'bounce', power: 1.4, x: pad.x + pad.w / 2, y: pad.y, burst: 10, color: '#FFD600' });
        }
      }
    }

    // Grab loose crown
    if (s.crownHolder === -1) {
      for (let i = 0; i < 2; i++) {
        const b = s.bros[i];
        if (hypot(b.x - s.crownX, (b.y - 28) - s.crownY) < 42) {
          s.crownHolder = i;
          s.stealImmunity = 28;
          events.push({ id: `cc-gr-${s.tick}`, type: 'crown', popup: 'CROWNED!', x: b.x, y: b.y - 64, color: '#FFD600', burst: 16 });
          break;
        }
      }
    } else {
      // Check Steal!
      const holder = s.bros[s.crownHolder];
      const chaser = s.bros[1 - s.crownHolder];
      if (s.stealImmunity <= 0) {
        const hitDist = chaser.dashTimer > 0 ? 52 : 36;
        if (hypot(holder.x - chaser.x, (holder.y - 28) - (chaser.y - 28)) < hitDist) {
          s.crownHolder = chaser.slot;
          s.stealImmunity = 40;
          holder.stunTimer = 20;
          holder.vx = (holder.x >= chaser.x ? 1 : -1) * 8.5;
          holder.vy = -6;
          events.push({
            id: `cc-st-${s.tick}`,
            type: 'crown',
            popup: 'YOINK!!',
            x: chaser.x,
            y: chaser.y - 64,
            color: P_COLORS[chaser.slot].main,
            shake: 9,
            burst: 20
          });
        }
      }

      // Charge crown meter!
      const curr = s.bros[s.crownHolder];
      curr.charge++;
      s.crownX = curr.x;
      s.crownY = curr.y - 66;
      if (curr.charge >= WIN_CHARGE) {
        s.winner = curr.slot + 1;
        s.winReason = 'TRUE KING OF THE BROS!';
        events.push({ id: `cc-win-${s.tick}`, type: 'win', popup: 'HAIL THE KING!', x: curr.x, y: curr.y - 80, color: '#FFD600', shake: 12, burst: 32 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const foe = s.bros[1 - slot];
    let b = 0;

    if (s.crownHolder === slot) {
      // Evade chaser! Run away and jump onto high platforms
      const awayDir = me.x >= foe.x ? 1 : -1;
      // Don't corner self
      if (me.x < 120) b |= BTN.RIGHT;
      else if (me.x > LOGICAL_W - 120) b |= BTN.LEFT;
      else b |= awayDir > 0 ? BTN.RIGHT : BTN.LEFT;

      if (hypot(foe.x - me.x, foe.y - me.y) < 150) {
        if (me.grounded || (me.vy > 0 && me.jumpsLeft > 0)) b |= BTN.UP;
        if (me.dashCd <= 0 && s.tick % 25 === 0) b |= BTN.ACT1;
      }
    } else {
      // Chase crown or holder!
      const tx = s.crownHolder === -1 ? s.crownX : foe.x;
      const ty = s.crownHolder === -1 ? s.crownY : foe.y;
      if (tx < me.x - 12) b |= BTN.LEFT;
      else if (tx > me.x + 12) b |= BTN.RIGHT;
      if (ty < me.y - 45 && (me.grounded || (me.vy > 2 && me.jumpsLeft > 0))) b |= BTN.UP;
      if (hypot(tx - me.x, ty - me.y) < 130 && Math.abs(ty - me.y) < 55 && me.dashCd <= 0) b |= BTN.ACT1;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    drawComicBg(ctx, '#1E293B', '#273549', s.tick);

    // Main Floor
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y);
    ctx.lineTo(LOGICAL_W, FLOOR_Y);
    ctx.stroke();

    // Symmetrical Platforms
    for (const p of PLATFORMS) {
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 8);
      ctx.fill();
      ctx.stroke();
    }

    // Jump Pads
    for (const pad of JUMP_PADS) {
      ctx.fillStyle = '#00F5D4';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(pad.x, pad.y, pad.w, 12, 5);
      ctx.fill();
      ctx.stroke();
    }

    // Bros
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const c = P_COLORS[i];
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-15, -36, 30, 34, 8);
      ctx.fill();
      ctx.stroke();

      drawBroHead(ctx, 0, -48, 17, i, {
        facing: b.facing,
        expr: b.stunTimer > 0 ? 'hurt' : s.crownHolder === i ? 'smug' : 'angry'
      });
      ctx.restore();
    }

    // Golden Crown!
    const bob = s.crownHolder === -1 ? Math.sin(s.tick * 0.14) * 6 : 0;
    ctx.save();
    ctx.translate(s.crownX, s.crownY + bob);
    ctx.fillStyle = '#FFD600';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-18, 10);
    ctx.lineTo(-20, -10);
    ctx.lineTo(-8, 0);
    ctx.lineTo(0, -14);
    ctx.lineTo(8, 0);
    ctx.lineTo(20, -10);
    ctx.lineTo(18, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const p0Pct = Math.min(100, Math.round((s.bros[0].charge / WIN_CHARGE) * 100));
    const p1Pct = Math.min(100, Math.round((s.bros[1].charge / WIN_CHARGE) * 100));
    drawScoreHeader(ctx, `${p0Pct}%`, `${p1Pct}%`, 'TO 100%', names);
  }
};
