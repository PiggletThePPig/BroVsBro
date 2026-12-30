// BUMPER BROS — Mario Party GOAT Bumper Balls!
// Roll on giant bouncy balls, charge-ram your rival off the shrinking tropical island!

import { clamp, hypot, dCos, dSin } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const CX = 480;
const CY = 290;
const START_ISLAND_R = 212;
const MIN_ISLAND_R = 104;
const BALL_R = 30;
const ACCEL = 0.56;
const FRICTION = 0.942;
const MAX_SPEED = 9.2;
const CHARGE_CD = 68;
const WINS_NEEDED = 2;

function makeBallBro(slot) {
  return {
    slot,
    x: slot === 0 ? CX - 108 : CX + 108,
    y: CY,
    vx: 0,
    vy: 0,
    rotX: 0,
    rotY: 0,
    chargeTimer: 0,
    chargeCd: 0,
    fallen: false,
    fallScale: 1,
    prevBits: 0
  };
}

export const bumperbros = {
  id: 'bumperbros',
  name: 'BUMPER BROS',
  command: "KNOCK 'EM OFF!",
  tagline: 'Roll on giant balls and bump your rival into the ocean! Best of 3!',
  accent: '#00E5A0',
  controls: [
    { keys: 'WASD / ARROWS', label: 'Roll Ball' },
    { keys: 'SPACE', label: 'Power Ram Boost' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x99887766) >>> 0,
      tick: 0,
      roundTick: 0,
      round: 1,
      scores: [0, 0],
      islandR: START_ISLAND_R,
      roundPause: 0,
      roundMsg: '',
      hitstop: 0,
      winner: 0,
      winReason: '',
      bros: [makeBallBro(0), makeBallBro(1)]
    };
  },

  _resetRound(s) {
    s.roundTick = 0;
    s.islandR = START_ISLAND_R;
    s.roundPause = 0;
    s.roundMsg = '';
    s.bros = [makeBallBro(0), makeBallBro(1)];
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.hitstop > 0) {
      s.hitstop--;
      return;
    }

    if (s.roundPause > 0) {
      s.roundPause--;
      // Animate falling balls into water
      for (const b of s.bros) {
        if (b.fallen) {
          b.x += b.vx * 0.5;
          b.y += b.vy * 0.5;
          b.fallScale = Math.max(0, b.fallScale - 0.045);
        }
      }
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'KING OF THE ISLAND!';
          events.push({ id: `bb-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'KING OF THE ISLAND!';
          events.push({ id: `bb-w2-${s.tick}`, type: 'win' });
        } else {
          s.round++;
          this._resetRound(s);
        }
      }
      return;
    }

    s.roundTick++;

    // Shrinking island after 10 seconds so rounds stay explosive!
    if (s.roundTick > 600 && s.islandR > MIN_ISLAND_R) {
      s.islandR = Math.max(MIN_ISLAND_R, s.islandR - 0.14);
    }

    const inputs = [in0, in1];

    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      if (b.chargeCd > 0) b.chargeCd--;
      if (b.chargeTimer > 0) b.chargeTimer--;

      let ix = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
      let iy = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);
      if (ix !== 0 && iy !== 0) {
        ix *= 0.70710678;
        iy *= 0.70710678;
      }

      // Power ram boost!
      if (justPressed(bits, prev, BTN.ACT1) && b.chargeCd <= 0) {
        let cx = ix;
        let cy = iy;
        if (cx === 0 && cy === 0) {
          const foe = s.bros[1 - i];
          const d = hypot(foe.x - b.x, foe.y - b.y) || 1;
          cx = (foe.x - b.x) / d;
          cy = (foe.y - b.y) / d;
        }
        b.vx += cx * 6.8;
        b.vy += cy * 6.8;
        b.chargeTimer = 14;
        b.chargeCd = CHARGE_CD;
        events.push({ id: `bb-ch-${s.tick}-${i}`, type: 'dash', x: b.x, y: b.y, burst: 8, color: P_COLORS[i].accent, grav: 0 });
      }

      b.vx += ix * ACCEL;
      b.vy += iy * ACCEL;

      // Gentle slope drag near very outer rim (authentic Bumper Balls danger!)
      const distC = hypot(b.x - CX, b.y - CY);
      if (distC > s.islandR - 36 && distC > 1) {
        const edgePull = ((distC - (s.islandR - 36)) / 36) * 0.22;
        b.vx += ((b.x - CX) / distC) * edgePull;
        b.vy += ((b.y - CY) / distC) * edgePull;
      }

      b.vx *= FRICTION;
      b.vy *= FRICTION;

      const spd = hypot(b.vx, b.vy);
      const cap = b.chargeTimer > 0 ? MAX_SPEED * 1.45 : MAX_SPEED;
      if (spd > cap) {
        b.vx = (b.vx / spd) * cap;
        b.vy = (b.vy / spd) * cap;
      }

      b.x += b.vx;
      b.y += b.vy;
      b.rotX += b.vx * 0.04;
      b.rotY += b.vy * 0.04;
    }

    // Elastic Ball-to-Ball Bumper Collision!
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    const dx = b1.x - b0.x;
    const dy = b1.y - b0.y;
    const dist = hypot(dx, dy);
    const minDist = BALL_R * 2;

    if (dist < minDist && dist > 0.0001) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      b0.x -= nx * overlap * 0.52;
      b0.y -= ny * overlap * 0.52;
      b1.x += nx * overlap * 0.52;
      b1.y += ny * overlap * 0.52;

      // Relative velocity along normal
      const rvx = b1.vx - b0.vx;
      const rvy = b1.vy - b0.vy;
      const velAlongNormal = rvx * nx + rvy * ny;

      if (velAlongNormal < 0) {
        const impact = -velAlongNormal;
        const p0Boost = b0.chargeTimer > 0 ? 1.55 : 1.0;
        const p1Boost = b1.chargeTimer > 0 ? 1.55 : 1.0;
        const baseBounce = Math.max(4.6, impact * 1.45);

        // Apply amplified knockback!
        b0.vx -= nx * baseBounce * p1Boost;
        b0.vy -= ny * baseBounce * p1Boost;
        b1.vx += nx * baseBounce * p0Boost;
        b1.vy += ny * baseBounce * p0Boost;

        s.hitstop = impact > 6 ? 5 : 3;
        const mx = (b0.x + b1.x) * 0.5;
        const my = (b0.y + b1.y) * 0.5;
        events.push({
          id: `bb-hit-${s.tick}`,
          type: 'bounce',
          power: impact * 0.35,
          popup: impact > 6.5 ? 'MEGA BOING!!' : 'BOING!',
          x: mx,
          y: my - 30,
          color: '#FFD600',
          shake: Math.min(14, 4 + impact * 1.1),
          burst: 16,
          speed: 7,
          grav: 0
        });
      }
    }

    // Ring-out check!
    const f0 = hypot(b0.x - CX, b0.y - CY) > s.islandR + 8;
    const f1 = hypot(b1.x - CX, b1.y - CY) > s.islandR + 8;

    if (f0 || f1) {
      b0.fallen = f0;
      b1.fallen = f1;
      s.roundPause = 66;
      if (f0 && f1) {
        s.roundMsg = 'DOUBLE SPLASH! REPLAY!';
        events.push({ id: `bb-sp2-${s.tick}`, type: 'splash', popup: 'DOUBLE SPLASH!', x: CX, y: CY, color: '#00E5FF', shake: 10, burst: 26 });
      } else if (f0) {
        s.scores[1]++;
        s.roundMsg = 'RING OUT! BRO 2 SCORES!';
        events.push({ id: `bb-sp0-${s.tick}`, type: 'splash', popup: 'SPLASH!!', x: b0.x, y: b0.y, color: '#90F1FF', shake: 12, burst: 28, speed: 9 });
      } else {
        s.scores[0]++;
        s.roundMsg = 'RING OUT! BRO 1 SCORES!';
        events.push({ id: `bb-sp1-${s.tick}`, type: 'splash', popup: 'SPLASH!!', x: b1.x, y: b1.y, color: '#90F1FF', shake: 12, burst: 28, speed: 9 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const foe = s.bros[1 - slot];
    let b = 0;
    const distC = hypot(me.x - CX, me.y - CY);
    let tx, ty;
    // If dangerously close to edge, steer firmly toward center!
    if (distC > s.islandR * 0.66) {
      tx = CX;
      ty = CY;
    } else {
      // Flank slightly to send opponent off-axis toward edge
      const flank = ((s.tick >> 5) + slot) % 2 === 0 ? 18 : -18;
      tx = foe.x + (foe.x - CX) * 0.15;
      ty = foe.y + (foe.y - CY) * 0.15 + flank;
    }
    const dx = tx - me.x;
    const dy = ty - me.y;
    if (dx < -10) b |= BTN.LEFT;
    if (dx > 10) b |= BTN.RIGHT;
    if (dy < -10) b |= BTN.UP;
    if (dy > 10) b |= BTN.DOWN;

    const foeDist = hypot(foe.x - me.x, foe.y - me.y);
    if (foeDist < 125 && distC < s.islandR * 0.7 && me.chargeCd <= 0) {
      b |= BTN.ACT1;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // Sparkling animated ocean
    ctx.fillStyle = '#0077B6';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Animated water ripples
    ctx.strokeStyle = 'rgba(144, 241, 255, 0.25)';
    ctx.lineWidth = 4;
    for (let r = 0; r < 5; r++) {
      const rr = s.islandR + 24 + ((s.tick * 0.9 + r * 48) % 240);
      ctx.beginPath();
      ctx.arc(CX, CY, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Island cliff shadow
    ctx.fillStyle = '#023E8A';
    ctx.beginPath();
    ctx.arc(CX, CY + 14, s.islandR + 6, 0, Math.PI * 2);
    ctx.fill();

    // Sandy danger rim
    const shrinking = s.roundTick > 600;
    ctx.fillStyle = shrinking && Math.floor(s.tick / 10) % 2 === 0 ? '#FF595E' : '#F4D35E';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(CX, CY, s.islandR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Lush green inner turf
    ctx.fillStyle = '#52B788';
    ctx.beginPath();
    ctx.arc(CX, CY, Math.max(20, s.islandR - 22), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2D6A4F';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Center X emblem
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(CX, CY, 44, 0, Math.PI * 2);
    ctx.stroke();

    // Draw both Bumper Ball Bros (depth sorted by Y)
    const order = s.bros[0].y < s.bros[1].y ? [0, 1] : [1, 0];
    for (const i of order) {
      this._drawBallBro(ctx, s.bros[i], s.tick);
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);

    if (shrinking && s.roundPause === 0) {
      ctx.save();
      ctx.font = '900 18px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#111';
      ctx.strokeText('ISLAND SHRINKING!!', CX, 78);
      ctx.fillStyle = '#FF595E';
      ctx.fillText('ISLAND SHRINKING!!', CX, 78);
      ctx.restore();
    }

    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  },

  _drawBallBro(ctx, b, tick) {
    if (b.fallScale <= 0.02) return;
    const c = P_COLORS[b.slot];
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(b.fallScale, b.fallScale);

    // Shadow under ball
    if (!b.fallen) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, BALL_R * 0.85, BALL_R * 0.95, BALL_R * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Charge ready aura
    if (b.chargeTimer > 0) {
      ctx.strokeStyle = '#FFD600';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, BALL_R + 8 + Math.sin(tick * 0.9) * 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (b.chargeCd > 0) {
      const pct = 1 - b.chargeCd / CHARGE_CD;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, BALL_R + 7, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Giant Bumper Ball
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = c.main;
    ctx.fill();
    ctx.clip();

    // Rolling stripes inside ball
    const stripeOffX = ((b.rotX * 20) % 28 + 28) % 28 - 14;
    const stripeOffY = ((b.rotY * 20) % 28 + 28) % 28 - 14;
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.42;
    ctx.fillRect(stripeOffX - 6, -BALL_R, 12, BALL_R * 2);
    ctx.fillRect(-BALL_R, stripeOffY - 6, BALL_R * 2, 12);
    ctx.globalAlpha = 1;

    // Specular highlight
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(-10, -11, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp ball outline
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.stroke();

    // Wobbly Bro balancing on top of the ball!
    const wobbleX = clamp(b.vx * 1.4, -10, 10);
    const wobbleY = -BALL_R - 12 + Math.sin(tick * 0.25 + b.slot) * 2;
    drawBroHead(ctx, wobbleX, wobbleY, 17, b.slot, {
      facing: b.vx >= 0 ? 1 : -1,
      expr: b.fallen ? 'hurt' : b.chargeTimer > 0 ? 'angry' : 'hype'
    });

    ctx.restore();
  }
};
