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
    // === SUNNY TOY-DIORAMA TROPICAL ATOLL STYLE ===
    const sea = ctx.createRadialGradient(CX, CY, 150, CX, CY, 560);
    sea.addColorStop(0, '#22D3EE');
    sea.addColorStop(0.55, '#0284C7');
    sea.addColorStop(1, '#0369A1');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Animated frothy white surf rings lapping around the island!
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.lineWidth = 2.5;
    for (let r = 0; r < 4; r++) {
      const rr = s.islandR + 12 + ((s.tick * 0.55 + r * 52) % 208);
      ctx.beginPath();
      ctx.arc(CX, CY, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cute bobbing ocean props: rubber ducky, tiny toy sailboat, striped beach ball & water sparkles!
    const dx = 112 + Math.sin(s.tick * 0.02) * 14;
    const dy = 438 + Math.cos(s.tick * 0.03) * 6;
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.75;
    ctx.beginPath(); ctx.ellipse(dx, dy, 14, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(dx + 8, dy - 8, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#F97316';
    ctx.beginPath(); ctx.moveTo(dx + 14, dy - 9); ctx.lineTo(dx + 21, dy - 7); ctx.lineTo(dx + 14, dy - 5); ctx.closePath(); ctx.fill();

    // Cute miniature wooden sailboat on top-right waves!
    const bx = 838 + Math.cos(s.tick * 0.018) * 16;
    const by = 138 + Math.sin(s.tick * 0.035) * 5;
    ctx.fillStyle = '#B45309';
    ctx.strokeStyle = '#1E293B';
    ctx.beginPath(); ctx.moveTo(bx - 18, by); ctx.lineTo(bx + 18, by); ctx.lineTo(bx + 12, by + 10); ctx.lineTo(bx - 12, by + 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.moveTo(bx, by - 26); ctx.lineTo(bx + 16, by - 2); ctx.lineTo(bx, by - 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FB7185';
    ctx.beginPath(); ctx.moveTo(bx - 2, by - 22); ctx.lineTo(bx - 13, by - 2); ctx.lineTo(bx - 2, by - 2); ctx.closePath(); ctx.fill(); ctx.stroke();

    // Floating colorful beach ball bottom-right
    const bbx = 852 + Math.sin(s.tick * 0.025) * 10;
    const bby = 432 + Math.cos(s.tick * 0.03) * 5;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(bbx, bby, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath(); ctx.arc(bbx, bby, 13, 0, Math.PI * 0.65); ctx.lineTo(bbx, bby); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath(); ctx.arc(bbx, bby, 13, Math.PI, Math.PI * 1.65); ctx.lineTo(bbx, bby); ctx.closePath(); ctx.fill();

    // Twinkling sunlit ocean sparkles
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    for (const [sx, sy, ph] of [[86, 155, 0], [162, 274, 1.4], [810, 290, 2.7], [770, 468, 0.8], [188, 118, 3.5]]) {
      const sz = 2 + Math.sin(s.tick * 0.08 + ph) * 1.8;
      if (sz > 0.5) ctx.fillRect(sx - sz, sy - 0.8, sz * 2, 1.6), ctx.fillRect(sx - 0.8, sy - sz, 1.6, sz * 2);
    }

    // Island depth cliff shadow beneath exact island boundary
    ctx.fillStyle = 'rgba(2, 50, 82, 0.45)';
    ctx.beginPath();
    ctx.arc(CX, CY + 12, s.islandR + 4, 0, Math.PI * 2);
    ctx.fill();

    // Warm Golden Beach Rim (EXACT s.islandR circle!)
    const shrinking = s.roundTick > 540;
    ctx.fillStyle = shrinking && Math.floor(s.tick / 12) % 2 === 0 ? '#FB7185' : '#FDE08D';
    ctx.beginPath();
    ctx.arc(CX, CY, s.islandR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Checkered Emerald Grass Inner Island!
    const innerR = Math.max(20, s.islandR - 24);
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, innerR, 0, Math.PI * 2);
    ctx.fillStyle = '#34D399';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = '#10B981';
    for (let gx = CX - 220; gx < CX + 220; gx += 44) {
      for (let gy = CY - 220; gy < CY + 220; gy += 44) {
        if ((Math.floor(gx / 44) + Math.floor(gy / 44)) % 2 === 0) {
          ctx.fillRect(gx, gy, 44, 44);
        }
      }
    }
    ctx.restore();
    ctx.strokeStyle = '#047857';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CX, CY, innerR, 0, Math.PI * 2);
    ctx.stroke();

    // Decorative center stone compass inlay
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.arc(CX, CY, 26, 0, Math.PI * 2);
    ctx.fill();

    // Draw Glossy Gumball Bumper Balls & Balancing Sunglasses Bros!
    const order = s.bros[0].y < s.bros[1].y ? [0, 1] : [1, 0];
    for (const i of order) {
      this._drawBallBro(ctx, s.bros[i], s.tick);
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (shrinking && s.roundPause === 0) {
      ctx.fillStyle = '#FFE4E6';
      ctx.font = '900 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TIDE RISING · ISLAND SHRINKING!', CX, 68);
    }
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  },

  _drawBallBro(ctx, b, tick) {
    if (b.fallScale <= 0.02) return;
    const ballCol = b.slot === 0 ? '#0284C7' : '#E11D48';
    const stripeCol = b.slot === 0 ? '#7DD3FC' : '#FDA4AF';
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(b.fallScale, b.fallScale);

    // Contact shadow on grass
    if (!b.fallen) {
      ctx.fillStyle = 'rgba(0, 40, 30, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, BALL_R * 0.82, BALL_R * 0.9, BALL_R * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glossy 3D Gumball Sphere (EXACT BALL_R collision circle!)
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = ballCol;
    ctx.fill();
    ctx.clip();

    // Rolling swirling toy stripes!
    const ox = ((b.rotX * 22) % 28 + 28) % 28 - 14;
    const oy = ((b.rotY * 22) % 28 + 28) % 28 - 14;
    ctx.fillStyle = stripeCol;
    ctx.fillRect(ox - 5, -BALL_R, 10, BALL_R * 2);
    ctx.fillRect(-BALL_R, oy - 5, BALL_R * 2, 10);

    // Glossy specular shine spot
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.beginPath();
    ctx.ellipse(-9, -10, 9, 5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.stroke();

    // Cute tiny balancing Bro with sunglasses pedaling on top of the ball!
    const wx = clamp(b.vx * 1.1, -8, 8);
    const wy = -BALL_R - 8 + Math.sin(tick * 0.32 + b.slot) * 2;
    // Little frantic pedaling feet!
    const ped = Math.sin(tick * 0.65) * 4;
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(wx - 6, wy + 13 + ped, 3.5, 0, Math.PI * 2);
    ctx.arc(wx + 6, wy + 13 - ped, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Little round skin head + cool beach shades!
    ctx.fillStyle = '#FDE0C2';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.arc(wx, wy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Swim cap / bandana
    ctx.fillStyle = ballCol;
    ctx.beginPath();
    ctx.arc(wx, wy - 2, 12, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    // Cool dark sunglasses!
    ctx.fillStyle = '#18181B';
    ctx.fillRect(wx - 9, wy - 2, 8, 5);
    ctx.fillRect(wx + 1, wy - 2, 8, 5);
    ctx.fillRect(wx - 1, wy - 1, 2, 2);

    ctx.restore();
  }
};
