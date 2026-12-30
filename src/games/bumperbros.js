// BUMPER BROS — Pure Momentum Ball-Bouncing Arena (NO Power Charge!)
// Pure rolling speed, angles, and elastic collisions on a shrinking circular island! Best of 3!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const CX = 480;
const CY = 290;
const START_ISLAND_R = 208;
const MIN_ISLAND_R = 104;
const BALL_R = 28;
const ACCEL = 0.52;
const FRICTION = 0.946;
const MAX_SPEED = 9.0;
const WINS_NEEDED = 2;

function makeBallBro(slot) {
  return {
    slot,
    x: slot === 0 ? CX - 104 : CX + 104,
    y: CY,
    vx: 0,
    vy: 0,
    rotX: 0,
    rotY: 0,
    fallen: false,
    fallScale: 1
  };
}

export const bumperbros = {
  id: 'bumperbros',
  name: 'BUMPER BROS',
  command: "BUMP 'EM OFF!",
  tagline: 'Pure momentum ball bouncing! Build speed and knock your rival off the island! Best of 3!',
  accent: '#00E5A0',
  controls: [
    { keys: 'WASD / ARROWS', label: 'Roll & Bump' }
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
      for (const b of s.bros) {
        if (b.fallen) {
          b.x += b.vx * 0.45;
          b.y += b.vy * 0.45;
          b.fallScale = Math.max(0, b.fallScale - 0.048);
        }
      }
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'KING OF THE RING!';
          events.push({ id: `bb-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'KING OF THE RING!';
          events.push({ id: `bb-w2-${s.tick}`, type: 'win' });
        } else {
          s.round++;
          this._resetRound(s);
        }
      }
      return;
    }

    s.roundTick++;
    if (s.roundTick > 540 && s.islandR > MIN_ISLAND_R) {
      s.islandR = Math.max(MIN_ISLAND_R, s.islandR - 0.14);
    }

    const inputs = [in0, in1];

    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;

      let ix = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
      let iy = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);
      if (ix !== 0 && iy !== 0) {
        ix *= 0.70710678;
        iy *= 0.70710678;
      }

      b.vx += ix * ACCEL;
      b.vy += iy * ACCEL;

      // Subtle outer-rim slope pull
      const distC = hypot(b.x - CX, b.y - CY);
      if (distC > s.islandR - 32 && distC > 1) {
        const edgePull = ((distC - (s.islandR - 32)) / 32) * 0.2;
        b.vx += ((b.x - CX) / distC) * edgePull;
        b.vy += ((b.y - CY) / distC) * edgePull;
      }

      b.vx *= FRICTION;
      b.vy *= FRICTION;

      const spd = hypot(b.vx, b.vy);
      if (spd > MAX_SPEED) {
        b.vx = (b.vx / spd) * MAX_SPEED;
        b.vy = (b.vy / spd) * MAX_SPEED;
      }

      b.x += b.vx;
      b.y += b.vy;
      b.rotX += b.vx * 0.04;
      b.rotY += b.vy * 0.04;
    }

    // Pure Elastic Ball-to-Ball Bumper Collision (exact BALL_R * 2 distance!)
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

      // Velocity components along collision normal (pure elastic momentum exchange + bouncy multiplier!)
      const v0n = b0.vx * nx + b0.vy * ny;
      const v1n = b1.vx * nx + b1.vy * ny;
      const relN = v1n - v0n;

      if (relN < 0) {
        const impact = -relN;
        // Pure elastic momentum swap + crisp spring pop so faster ball decisively sends slower ball flying!
        const impulse = Math.max(4.4, impact * 1.38);
        const speedBias0 = Math.max(0.75, hypot(b0.vx, b0.vy) / 5.5);
        const speedBias1 = Math.max(0.75, hypot(b1.vx, b1.vy) / 5.5);

        b0.vx -= nx * impulse * speedBias1;
        b0.vy -= ny * impulse * speedBias1;
        b1.vx += nx * impulse * speedBias0;
        b1.vy += ny * impulse * speedBias0;

        s.hitstop = impact > 6 ? 4 : 2;
        const mx = (b0.x + b1.x) * 0.5;
        const my = (b0.y + b1.y) * 0.5;
        events.push({
          id: `bb-hit-${s.tick}`,
          type: 'bounce',
          power: impact * 0.35,
          x: mx,
          y: my,
          color: '#FFD600',
          shake: Math.min(9, 2 + impact * 0.7),
          burst: 10,
          ring: 22 + impact * 2,
          grav: 0
        });
      }
    }

    // Exact Ring-out check (ball center crosses exact island boundary)
    const f0 = hypot(b0.x - CX, b0.y - CY) > s.islandR;
    const f1 = hypot(b1.x - CX, b1.y - CY) > s.islandR;

    if (f0 || f1) {
      b0.fallen = f0;
      b1.fallen = f1;
      s.roundPause = 62;
      if (f0 && f1) {
        s.roundMsg = 'DOUBLE RING OUT! REPLAY';
        events.push({ id: `bb-sp2-${s.tick}`, type: 'splash', x: CX, y: CY, color: '#00E5FF', shake: 7, burst: 16 });
      } else if (f0) {
        s.scores[1]++;
        s.roundMsg = 'RING OUT · BRO 2 SCORES';
        events.push({ id: `bb-sp0-${s.tick}`, type: 'splash', popup: 'RING OUT', x: b0.x, y: b0.y, color: P_COLORS[1].main, shake: 8, burst: 18, ring: 38 });
      } else {
        s.scores[0]++;
        s.roundMsg = 'RING OUT · BRO 1 SCORES';
        events.push({ id: `bb-sp1-${s.tick}`, type: 'splash', popup: 'RING OUT', x: b1.x, y: b1.y, color: P_COLORS[0].main, shake: 8, burst: 18, ring: 38 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const foe = s.bros[1 - slot];
    let b = 0;
    const distC = hypot(me.x - CX, me.y - CY);
    let tx, ty;
    if (distC > s.islandR * 0.68) {
      tx = CX;
      ty = CY;
    } else {
      const flank = ((s.tick >> 5) + slot) % 2 === 0 ? 18 : -18;
      tx = foe.x + (foe.x - CX) * 0.16;
      ty = foe.y + (foe.y - CY) * 0.16 + flank;
    }
    if (tx < me.x - 8) b |= BTN.LEFT;
    if (tx > me.x + 8) b |= BTN.RIGHT;
    if (ty < me.y - 8) b |= BTN.UP;
    if (ty > me.y + 8) b |= BTN.DOWN;
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // Clean deep-water geometric backdrop
    ctx.fillStyle = '#09182D';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Subtle concentric radar/water rings
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.12)';
    ctx.lineWidth = 1.5;
    for (let r = 0; r < 4; r++) {
      const rr = s.islandR + 28 + ((s.tick * 0.6 + r * 54) % 216);
      ctx.beginPath();
      ctx.arc(CX, CY, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Exact Island Arena Circle (matches collision radius s.islandR pixel-for-pixel!)
    const shrinking = s.roundTick > 540;
    ctx.fillStyle = '#182A3E';
    ctx.beginPath();
    ctx.arc(CX, CY, s.islandR, 0, Math.PI * 2);
    ctx.fill();

    // Inner safe zone circle
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(CX, CY, Math.max(20, s.islandR - 32), 0, Math.PI * 2);
    ctx.stroke();

    // Center crosshair
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.moveTo(CX - s.islandR, CY); ctx.lineTo(CX + s.islandR, CY);
    ctx.moveTo(CX, CY - s.islandR); ctx.lineTo(CX, CY + s.islandR);
    ctx.stroke();

    // Razor-sharp exact boundary ring (pulses coral when shrinking!)
    ctx.strokeStyle = shrinking && Math.floor(s.tick / 12) % 2 === 0 ? '#FF3B5C' : '#00E5A0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(CX, CY, s.islandR, 0, Math.PI * 2);
    ctx.stroke();

    // Draw Balls (exact BALL_R circle!)
    const order = s.bros[0].y < s.bros[1].y ? [0, 1] : [1, 0];
    for (const i of order) {
      this._drawBallBro(ctx, s.bros[i]);
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);

    if (shrinking && s.roundPause === 0) {
      ctx.fillStyle = '#FF3B5C';
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ARENA SHRINKING', CX, 68);
    }

    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  },

  _drawBallBro(ctx, b) {
    if (b.fallScale <= 0.02) return;
    const c = P_COLORS[b.slot];
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(b.fallScale, b.fallScale);

    // Exact collision circle ball
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = c.dark;
    ctx.fill();
    ctx.clip();

    // Crisp rolling latitude/longitude lines showing exact spin
    const ox = ((b.rotX * 22) % 28 + 28) % 28 - 14;
    const oy = ((b.rotY * 22) % 28 + 28) % 28 - 14;
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox, -BALL_R); ctx.lineTo(ox, BALL_R);
    ctx.moveTo(-BALL_R, oy); ctx.lineTo(BALL_R, oy);
    ctx.stroke();
    ctx.restore();

    // Exact crisp 2px rim
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.stroke();

    // Momentum vector tick
    const spd = hypot(b.vx, b.vy);
    if (spd > 1.2) {
      ctx.strokeStyle = '#FFD600';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo((b.vx / spd) * BALL_R, (b.vy / spd) * BALL_R);
      ctx.lineTo((b.vx / spd) * (BALL_R + spd * 2.2), (b.vy / spd) * (BALL_R + spd * 2.2));
      ctx.stroke();
    }

    // Precision Bro visor marker centered cleanly on ball
    drawBroHead(ctx, clamp(b.vx * 0.9, -6, 6), clamp(b.vy * 0.9, -6, 6), 11, b.slot, {
      facing: b.vx >= 0 ? 1 : -1,
      expr: b.fallen ? 'hurt' : 'hype'
    });

    ctx.restore();
  }
};
