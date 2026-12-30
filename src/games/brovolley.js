// BRO VOLLEY — Classic Arcade 1v1 Slime Volleyball!
// Crisp bouncy arc physics, jump-spikes over the net, first to 5 points!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const FLOOR_Y = 474;
const NET_X = LOGICAL_W / 2;
const NET_W = 14;
const NET_TOP = 342;
const SLIME_R = 40;
const BALL_R = 20;
const GRAVITY_P = 0.72;
const GRAVITY_B = 0.36;
const RUN_SPD = 6.8;
const JUMP_VY = -14.2;
const WINS_NEEDED = 5;

function makeSlime(slot) {
  return {
    slot,
    x: slot === 0 ? 220 : LOGICAL_W - 220,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    grounded: true,
    prevBits: 0
  };
}

export const brovolley = {
  id: 'brovolley',
  name: 'BRO VOLLEY',
  command: 'SPIKE IT!',
  tagline: 'Classic arcade 1v1 volleyball! Jump-spike the ball onto your rival’s sand! First to 5!',
  accent: '#38BDF8',
  controls: [
    { keys: 'A / D', label: 'Move' },
    { keys: 'W / SPACE', label: 'Jump & Spike' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x446688aa) >>> 0,
      tick: 0,
      scores: [0, 0],
      serveSlot: 0,
      roundPause: 0,
      roundMsg: '',
      winner: 0,
      winReason: '',
      slimes: [makeSlime(0), makeSlime(1)],
      ball: { x: 220, y: 200, vx: 0, vy: 0 }
    };
  },

  _resetServe(s, slot) {
    s.roundPause = 0;
    s.roundMsg = '';
    s.slimes = [makeSlime(0), makeSlime(1)];
    s.ball = { x: slot === 0 ? 220 : LOGICAL_W - 220, y: 195, vx: 0, vy: 0 };
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.roundPause > 0) {
      s.roundPause--;
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'BEACH VOLLEYBALL KING!';
          events.push({ id: `bv-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'BEACH VOLLEYBALL KING!';
          events.push({ id: `bv-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetServe(s, s.serveSlot);
        }
      }
      return;
    }

    const inputs = [in0, in1];

    // 1. Update Slimes
    for (let i = 0; i < 2; i++) {
      const p = s.slimes[i];
      const bits = inputs[i].b;
      const prev = p.prevBits;
      p.prevBits = bits;

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const jumpTap = justPressed(bits, prev, BTN.UP | BTN.ACT1);

      if (left && !right) p.vx = -RUN_SPD;
      else if (right && !left) p.vx = RUN_SPD;
      else p.vx = 0;

      if (jumpTap && p.grounded) {
        p.vy = JUMP_VY;
        p.grounded = false;
        events.push({ id: `bv-jp-${s.tick}-${i}`, type: 'jump' });
      }

      const minX = i === 0 ? SLIME_R + 12 : NET_X + NET_W / 2 + SLIME_R + 2;
      const maxX = i === 0 ? NET_X - NET_W / 2 - SLIME_R - 2 : LOGICAL_W - SLIME_R - 12;
      p.x = clamp(p.x + p.vx, minX, maxX);
      p.vy += GRAVITY_P;
      p.y += p.vy;
      if (p.y >= FLOOR_Y) {
        p.y = FLOOR_Y;
        p.vy = 0;
        p.grounded = true;
      }
    }

    // 2. Sub-stepped Ball Physics
    const b = s.ball;
    let scored = 0;

    for (let sub = 0; sub < 3; sub++) {
      b.vy += GRAVITY_B / 3;
      b.x += b.vx / 3;
      b.y += b.vy / 3;

      // Side Walls & Ceiling
      if (b.x - BALL_R < 10) {
        b.x = 10 + BALL_R;
        b.vx = Math.abs(b.vx) * 0.92;
      } else if (b.x + BALL_R > LOGICAL_W - 10) {
        b.x = LOGICAL_W - 10 - BALL_R;
        b.vx = -Math.abs(b.vx) * 0.92;
      }
      if (b.y - BALL_R < 64) {
        b.y = 64 + BALL_R;
        b.vy = Math.abs(b.vy) * 0.85;
      }

      // Net Post Collision
      const netL = NET_X - NET_W / 2;
      const netR = NET_X + NET_W / 2;
      const qx = clamp(b.x, netL, netR);
      const qy = clamp(b.y, NET_TOP, FLOOR_Y);
      const ndx = b.x - qx;
      const ndy = b.y - qy;
      const nd = hypot(ndx, ndy);
      if (nd < BALL_R && nd > 0.001) {
        const nx = ndx / nd;
        const ny = ndy / nd;
        b.x = qx + nx * (BALL_R + 0.5);
        b.y = qy + ny * (BALL_R + 0.5);
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
          b.vx -= 1.85 * dot * nx;
          b.vy -= 1.85 * dot * ny;
          events.push({ id: `bv-nt-${s.tick}`, type: 'puck', speed: 8 });
        }
      }

      // Slime-Ball Collisions
      for (let i = 0; i < 2; i++) {
        const p = s.slimes[i];
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        const d = hypot(dx, dy);
        if (d < SLIME_R + BALL_R && d > 0.001) {
          const nx = dx / d;
          const ny = Math.min(-0.18, dy / d); // Keep volleyball buoyant!
          const nl = hypot(nx, ny) || 1;
          const ux = nx / nl;
          const uy = ny / nl;
          b.x = p.x + ux * (SLIME_R + BALL_R + 1);
          b.y = p.y + uy * (SLIME_R + BALL_R + 1);

          const isSpike = !p.grounded;
          const spd = isSpike ? 13.8 : 11.4;
          b.vx = clamp(ux * spd + p.vx * 0.55, -14.5, 14.5);
          b.vy = clamp(uy * spd + p.vy * 0.3, -14.5, 6);

          events.push({
            id: `bv-ht-${s.tick}-${i}`,
            type: 'bounce',
            power: isSpike ? 1.8 : 1,
            popup: isSpike ? 'SPIKE!' : '',
            x: b.x,
            y: b.y - 24,
            color: P_COLORS[i].main,
            shake: isSpike ? 5 : 0,
            burst: isSpike ? 10 : 5,
            grav: 0.1
          });
        }
      }

      // Floor hit = Point!
      if (b.y + BALL_R >= FLOOR_Y) {
        b.y = FLOOR_Y - BALL_R;
        scored = b.x < NET_X ? 2 : 1;
        break;
      }
    }

    if (scored !== 0) {
      s.scores[scored - 1]++;
      s.serveSlot = scored - 1;
      s.roundPause = 58;
      s.roundMsg = `POINT BRO ${scored}!!`;
      events.push({
        id: `bv-pt-${s.tick}`,
        type: 'goal',
        popup: 'POINT!!',
        x: b.x,
        y: FLOOR_Y - 40,
        color: P_COLORS[scored - 1].main,
        shake: 10,
        burst: 22
      });
    }
  },

  botInput(s, slot) {
    const p = s.slimes[slot];
    const b = s.ball;
    const isRight = slot === 1;
    let bits = 0;

    // Predict where ball will land roughly
    const onMySide = isRight ? b.x > NET_X - 30 : b.x < NET_X + 30;
    const targetX = onMySide ? b.x + (isRight ? 24 : -24) : (isRight ? 700 : 260);
    if (targetX < p.x - 10) bits |= BTN.LEFT;
    else if (targetX > p.x + 10) bits |= BTN.RIGHT;

    if (onMySide && Math.abs(b.x - p.x) < 75 && b.y > 240 && b.y < 430 && p.grounded) {
      bits |= BTN.UP;
    }
    return { b: bits, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // Sunny beach sky
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    sky.addColorStop(0, '#00B4D8');
    sky.addColorStop(1, '#90E0EF');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Sun & Clouds
    ctx.fillStyle = '#FFD600';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(125, 120, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sand court
    ctx.fillStyle = '#F4D35E';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y);
    ctx.lineTo(LOGICAL_W, FLOOR_Y);
    ctx.stroke();

    // Net
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    ctx.fillRect(NET_X - NET_W / 2, NET_TOP, NET_W, FLOOR_Y - NET_TOP);
    ctx.strokeRect(NET_X - NET_W / 2, NET_TOP, NET_W, FLOOR_Y - NET_TOP);

    // Slimes!
    for (let i = 0; i < 2; i++) {
      const p = s.slimes[i];
      const c = P_COLORS[i];
      ctx.save();
      ctx.translate(p.x, p.y);
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, FLOOR_Y - p.y, SLIME_R * 0.9, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Semicircle slime body
      ctx.fillStyle = c.main;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, SLIME_R, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Headband & Eye tracking ball
      const ex = i === 0 ? 14 : -14;
      const ey = -18;
      ctx.fillStyle = '#FFF';
      ctx.beginPath();
      ctx.arc(ex, ey, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const dx = s.ball.x - (p.x + ex);
      const dy = s.ball.y - (p.y + ey);
      const d = hypot(dx, dy) || 1;
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(ex + (dx / d) * 4.5, ey + (dy / d) * 4.5, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Volleyball!
    const b = s.ball;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.x * 0.03);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#FF3B5C';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R - 4, -0.8, 0.8);
    ctx.stroke();
    ctx.strokeStyle = '#00D4FF';
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R - 4, Math.PI - 0.8, Math.PI + 0.8);
    ctx.stroke();
    ctx.restore();

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
