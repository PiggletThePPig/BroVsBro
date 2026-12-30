// CROWN CHASE — Symmetrical Platformer Crown Tag with Inertial SPRINT (No Dash)!
// Normal run turns ON A DIME for sharp jukes; holding SPACE sprints FAST but has heavy braking/skid time!

import { clamp, hypot, sign } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader } from '../engine/juice.js';

const GRAVITY = 0.64;
const WALK_SPD = 5.0;       // Instant turn-on-a-dime juke speed!
const SPRINT_SPD = 8.4;     // Blazing sprint speed, but hard to stop!
const SPRINT_ACCEL = 0.44;
const SPRINT_BRAKE = 0.22;  // Heavy skid stopping time when sprinting -> jukeable!
const JUMP_VY = -12.6;
const FLOOR_Y = 478;
const WIN_CHARGE = 510;

const PLATFORMS = [
  { x: 110, y: 372, w: 200, h: 10 },
  { x: LOGICAL_W - 310, y: 372, w: 200, h: 10 },
  { x: 355, y: 282, w: 250, h: 10 },
  { x: 140, y: 192, w: 180, h: 10 },
  { x: LOGICAL_W - 320, y: 192, w: 180, h: 10 }
];

const JUMP_PADS = [
  { x: 74, y: FLOOR_Y - 8, w: 54 },
  { x: LOGICAL_W - 128, y: FLOOR_Y - 8, w: 54 }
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
    sprinting: false,
    skidding: false,
    stunTimer: 0,
    charge: 0,
    prevBits: 0
  };
}

export const crownchase = {
  id: 'crownchase',
  name: 'CROWN CHASE',
  command: 'SPRINT OR JUKE!',
  tagline: 'Hold SPACE to SPRINT fast — but stopping takes time! Walk to turn on a dime and break ankles!',
  accent: '#FFD600',
  controls: [
    { keys: 'A / D', label: 'Run (Instant Turn / Juke!)' },
    { keys: 'W', label: 'Double Jump' },
    { keys: 'HOLD SPACE / SHIFT', label: 'Sprint (Fast, Slow Stop!)' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x99117733) >>> 0,
      tick: 0,
      winner: 0,
      winReason: '',
      crownHolder: -1,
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

      if (b.stunTimer > 0) b.stunTimer--;

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const down = (bits & BTN.DOWN) !== 0;
      const jumpTap = justPressed(bits, prev, BTN.UP);
      const sprintHeld = (bits & (BTN.ACT1 | BTN.ACT2)) !== 0;

      const moveDir = (right ? 1 : 0) - (left ? 1 : 0);
      const isHolder = s.crownHolder === i;
      const walkCap = isHolder ? WALK_SPD : WALK_SPD + 0.35;
      const sprintCap = isHolder ? SPRINT_SPD - 0.35 : SPRINT_SPD;

      b.sprinting = false;
      b.skidding = false;

      if (b.stunTimer <= 0) {
        const atSprintSpeed = Math.abs(b.vx) > walkCap + 0.35;

        if (atSprintSpeed && (moveDir === 0 || moveDir !== sign(b.vx) || !sprintHeld)) {
          // SPRINT MOMENTUM PENALTY: Heavy skid braking when trying to stop or reverse from sprint!
          b.skidding = moveDir !== 0 && moveDir !== sign(b.vx);
          const brake = b.skidding ? SPRINT_BRAKE * 1.15 : SPRINT_BRAKE;
          if (b.vx > 0) b.vx = Math.max(0, b.vx - brake);
          else if (b.vx < 0) b.vx = Math.min(0, b.vx + brake);
          if (b.skidding && b.grounded && s.tick % 4 === 0) {
            events.push({ id: `cc-sk-${s.tick}-${i}`, type: 'click', x: b.x, y: b.y - 2, color: '#FFD600', burst: 2, speed: 3 });
          }
        } else if (sprintHeld && moveDir !== 0) {
          // Accelerating up into high-speed sprint!
          b.sprinting = true;
          b.facing = moveDir;
          if (Math.abs(b.vx) < walkCap) {
            b.vx = moveDir * walkCap;
          } else {
            b.vx = clamp(b.vx + moveDir * SPRINT_ACCEL, -sprintCap, sprintCap);
          }
        } else {
          // NORMAL RUN: Turn on a dime! Crisp instant direction change & instant stop for jukes!
          if (moveDir !== 0) {
            b.facing = moveDir;
            b.vx = moveDir * walkCap;
          } else {
            b.vx = 0;
          }
        }

        if (jumpTap && b.jumpsLeft > 0) {
          b.vy = JUMP_VY;
          b.grounded = false;
          b.jumpsLeft--;
          events.push({ id: `cc-jp-${s.tick}-${i}`, type: 'jump' });
        }
      } else {
        b.vx *= 0.88;
      }

      const prevY = b.y;
      b.x = clamp(b.x + b.vx, 24, LOGICAL_W - 24);
      // Hitting arena walls cancels sprint momentum cleanly
      if (b.x <= 24 || b.x >= LOGICAL_W - 24) b.vx = 0;

      b.vy += GRAVITY;
      b.y += b.vy;
      b.grounded = false;

      if (b.vy >= 0 && !down) {
        for (const p of PLATFORMS) {
          if (b.x > p.x - 10 && b.x < p.x + p.w + 10 && prevY <= p.y + 4 && b.y >= p.y) {
            b.y = p.y;
            b.vy = 0;
            b.grounded = true;
            b.jumpsLeft = 2;
            break;
          }
        }
      }

      if (b.y >= FLOOR_Y) {
        b.y = FLOOR_Y;
        b.vy = 0;
        b.grounded = true;
        b.jumpsLeft = 2;
      }

      for (const pad of JUMP_PADS) {
        if (b.x >= pad.x && b.x <= pad.x + pad.w && b.y >= pad.y - 6 && b.vy >= 0) {
          b.vy = -17.5;
          b.grounded = false;
          b.jumpsLeft = 1;
          events.push({ id: `cc-pd-${s.tick}-${i}`, type: 'bounce', power: 1.4, x: pad.x + pad.w / 2, y: pad.y, burst: 8, color: '#00F5D4' });
        }
      }
    }

    // Grab loose crown
    if (s.crownHolder === -1) {
      for (let i = 0; i < 2; i++) {
        const b = s.bros[i];
        if (hypot(b.x - s.crownX, (b.y - 26) - s.crownY) < 38) {
          s.crownHolder = i;
          s.stealImmunity = 30;
          events.push({ id: `cc-gr-${s.tick}`, type: 'crown', popup: 'CROWNED', x: b.x, y: b.y - 58, color: '#FFD600', burst: 12, ring: 28 });
          break;
        }
      }
    } else {
      const holder = s.bros[s.crownHolder];
      const chaser = s.bros[1 - s.crownHolder];
      if (s.stealImmunity <= 0) {
        if (hypot(holder.x - chaser.x, (holder.y - 26) - (chaser.y - 26)) < 34) {
          s.crownHolder = chaser.slot;
          s.stealImmunity = 42;
          holder.stunTimer = 18;
          holder.vx = (holder.x >= chaser.x ? 1 : -1) * 6.5;
          holder.vy = -5;
          events.push({
            id: `cc-st-${s.tick}`,
            type: 'crown',
            popup: 'STOLEN!',
            x: chaser.x,
            y: chaser.y - 58,
            color: P_COLORS[chaser.slot].main,
            shake: 7,
            burst: 14,
            ring: 30
          });
        }
      }

      const curr = s.bros[s.crownHolder];
      curr.charge++;
      s.crownX = curr.x;
      s.crownY = curr.y - 60;
      if (curr.charge >= WIN_CHARGE) {
        s.winner = curr.slot + 1;
        s.winReason = 'CROWN CHAMPION!';
        events.push({ id: `cc-win-${s.tick}`, type: 'win', popup: 'CROWN WIN!', x: curr.x, y: curr.y - 72, color: '#FFD600', shake: 9, burst: 22 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const foe = s.bros[1 - slot];
    let b = 0;

    if (s.crownHolder === slot) {
      const dist = hypot(foe.x - me.x, foe.y - me.y);
      const awayDir = me.x >= foe.x ? 1 : -1;
      if (me.x < 120) b |= BTN.RIGHT;
      else if (me.x > LOGICAL_W - 120) b |= BTN.LEFT;
      else b |= awayDir > 0 ? BTN.RIGHT : BTN.LEFT;

      // Sprint on open straightaways, walk to juke when rival gets close!
      if (dist > 170 && me.x > 160 && me.x < LOGICAL_W - 160) b |= BTN.ACT1;
      if (dist < 140 && (me.grounded || (me.vy > 0 && me.jumpsLeft > 0))) b |= BTN.UP;
    } else {
      const tx = s.crownHolder === -1 ? s.crownX : foe.x;
      const ty = s.crownHolder === -1 ? s.crownY : foe.y;
      if (tx < me.x - 10) b |= BTN.LEFT;
      else if (tx > me.x + 10) b |= BTN.RIGHT;
      if (Math.abs(tx - me.x) > 110) b |= BTN.ACT1; // Sprint to catch up!
      if (ty < me.y - 45 && (me.grounded || (me.vy > 2 && me.jumpsLeft > 0))) b |= BTN.UP;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    drawComicBg(ctx, '#0D1322', 'rgba(255,255,255,0.03)', s.tick);

    // Main Floor
    ctx.fillStyle = '#182235';
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, FLOOR_Y); ctx.lineTo(LOGICAL_W, FLOOR_Y); ctx.stroke();

    // Precision Platforms
    for (const p of PLATFORMS) {
      ctx.fillStyle = '#26354F';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.75;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.strokeRect(p.x, p.y, p.w, p.h);
    }

    // Jump Pads
    for (const pad of JUMP_PADS) {
      ctx.fillStyle = '#00F5D4';
      ctx.fillRect(pad.x, pad.y, pad.w, 8);
    }

    // Bros with clear Sprint lean & Skid feedback!
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const c = P_COLORS[i];
      const fast = Math.abs(b.vx) > WALK_SPD + 0.4;

      ctx.save();
      ctx.translate(b.x, b.y);

      // Speed lines behind sprinter or skid sparks when braking!
      if (b.skidding) {
        ctx.strokeStyle = '#FFD600';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sign(b.vx) * 14, -4); ctx.lineTo(sign(b.vx) * 28, -10);
        ctx.moveTo(sign(b.vx) * 12, -2); ctx.lineTo(sign(b.vx) * 24, -2);
        ctx.stroke();
      } else if (fast) {
        ctx.strokeStyle = `${c.main}88`;
        ctx.lineWidth = 1.5;
        const back = -sign(b.vx);
        ctx.beginPath();
        ctx.moveTo(back * 14, -34); ctx.lineTo(back * 32, -34);
        ctx.moveTo(back * 14, -18); ctx.lineTo(back * 28, -18);
        ctx.stroke();
      }

      const lean = b.skidding ? -sign(b.vx) * 0.22 : fast ? sign(b.vx) * 0.16 : 0;
      ctx.rotate(lean);

      ctx.fillStyle = c.dark;
      ctx.strokeStyle = fast ? '#FFD600' : c.main;
      ctx.lineWidth = 2;
      ctx.fillRect(-12, -36, 24, 36);
      ctx.strokeRect(-12, -36, 24, 36);

      drawBroHead(ctx, 0, -46, 12, i, {
        facing: b.facing,
        expr: b.stunTimer > 0 ? 'hurt' : b.skidding ? 'angry' : 'hype'
      });
      ctx.restore();
    }

    // Crisp Golden Crown
    const bob = s.crownHolder === -1 ? Math.sin(s.tick * 0.14) * 5 : 0;
    ctx.save();
    ctx.translate(s.crownX, s.crownY + bob);
    ctx.fillStyle = '#FFD600';
    ctx.strokeStyle = '#090B14';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(-14, 8); ctx.lineTo(-16, -8); ctx.lineTo(-6, 0); ctx.lineTo(0, -11); ctx.lineTo(6, 0); ctx.lineTo(16, -8); ctx.lineTo(14, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const p0Pct = Math.min(100, Math.round((s.bros[0].charge / WIN_CHARGE) * 100));
    const p1Pct = Math.min(100, Math.round((s.bros[1].charge / WIN_CHARGE) * 100));
    drawScoreHeader(ctx, `${p0Pct}%`, `${p1Pct}%`, 'TO 100%', names);
  }
};
