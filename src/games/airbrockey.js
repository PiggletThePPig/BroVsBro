// AIR BRO-CKEY — Precision 4x Sub-Stepped Air Hockey with 45° Angled Corners!
// Zero 90° corners -> impossible for the puck to ever get trapped! First to 5 Goals!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H } from '../engine/input.js';
import { P_COLORS, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const RINK_L = 56;
const RINK_R = LOGICAL_W - 56;
const RINK_T = 66;
const RINK_B = LOGICAL_H - 34;
const CHAMFER = 72; // Exact 45° corner bevel size!
const MID_X = LOGICAL_W / 2;
const MID_Y = (RINK_T + RINK_B) / 2;
const GOAL_HALF = 76;
const GOAL_T = MID_Y - GOAL_HALF;
const GOAL_B = MID_Y + GOAL_HALF;

const MALLET_R = 30;
const PUCK_R = 17;
const MAX_MALLET_SPD = 14.5;
const MAX_PUCK_SPD = 25;
const GOALS_TO_WIN = 5;
const INV_SQRT2 = 0.7071067811865476;

// Exact 45° corner inward normal planes:
// A point (x, y) is inside if (x - px)*nx + (y - py)*ny >= radius
const CORNER_PLANES = [
  { px: RINK_L + CHAMFER, py: RINK_T, nx: INV_SQRT2,  ny: INV_SQRT2 },  // Top-Left
  { px: RINK_R - CHAMFER, py: RINK_T, nx: -INV_SQRT2, ny: INV_SQRT2 },  // Top-Right
  { px: RINK_L + CHAMFER, py: RINK_B, nx: INV_SQRT2,  ny: -INV_SQRT2 }, // Bottom-Left
  { px: RINK_R - CHAMFER, py: RINK_B, nx: -INV_SQRT2, ny: -INV_SQRT2 }  // Bottom-Right
];

function clampToCorners(obj, radius, bounce) {
  let hit = false;
  for (let i = 0; i < 4; i++) {
    const pl = CORNER_PLANES[i];
    const d = (obj.x - pl.px) * pl.nx + (obj.y - pl.py) * pl.ny;
    if (d < radius) {
      const push = radius - d;
      obj.x += pl.nx * push;
      obj.y += pl.ny * push;
      if (bounce) {
        const vn = obj.vx * pl.nx + obj.vy * pl.ny;
        if (vn < 0) {
          obj.vx -= 1.96 * vn * pl.nx;
          obj.vy -= 1.96 * vn * pl.ny;
          hit = true;
        }
      }
    }
  }
  return hit;
}

export const airbrockey = {
  id: 'airbrockey',
  name: 'AIR BRO-CKEY',
  command: 'SCORE 5!',
  tagline: 'Precision air hockey with 45° bank corners! Mouse or WASD/Arrows — First to 5!',
  accent: '#00D4FF',
  controls: [
    { keys: 'MOUSE or WASD', label: 'Move Mallet' }
  ],
  usesPointer: true,

  init(seed) {
    return {
      rng: (seed ^ 0xabcdef12) >>> 0,
      tick: 0,
      scores: [0, 0],
      goalPause: 0,
      goalMsg: '',
      serveSide: 0,
      winner: 0,
      winReason: '',
      mallets: [
        { x: 185, y: MID_Y, vx: 0, vy: 0 },
        { x: LOGICAL_W - 185, y: MID_Y, vx: 0, vy: 0 }
      ],
      puck: { x: MID_X, y: MID_Y, vx: 0, vy: 0 },
      trail: []
    };
  },

  _resetFaceoff(s, toSlot) {
    s.mallets[0] = { x: 185, y: MID_Y, vx: 0, vy: 0 };
    s.mallets[1] = { x: LOGICAL_W - 185, y: MID_Y, vx: 0, vy: 0 };
    const px = toSlot === 0 ? MID_X - 110 : toSlot === 1 ? MID_X + 110 : MID_X;
    s.puck = { x: px, y: MID_Y, vx: 0, vy: 0 };
    s.trail = [];
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.goalPause > 0) {
      s.goalPause--;
      if (s.goalPause <= 0) {
        if (s.scores[0] >= GOALS_TO_WIN) {
          s.winner = 1;
          s.winReason = 'AIR HOCKEY CHAMPION!';
          events.push({ id: `ah-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= GOALS_TO_WIN) {
          s.winner = 2;
          s.winReason = 'AIR HOCKEY CHAMPION!';
          events.push({ id: `ah-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetFaceoff(s, s.serveSide);
          s.goalMsg = '';
        }
      }
      return;
    }

    const inputs = [in0, in1];

    for (let i = 0; i < 2; i++) {
      const m = s.mallets[i];
      const inp = inputs[i];
      const minX = i === 0 ? RINK_L + MALLET_R : MID_X + MALLET_R + 2;
      const maxX = i === 0 ? MID_X - MALLET_R - 2 : RINK_R - MALLET_R;
      const minY = RINK_T + MALLET_R;
      const maxY = RINK_B - MALLET_R;

      const bits = inp.b;
      const kx = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
      const ky = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);

      let dvx = 0;
      let dvy = 0;

      if (kx !== 0 || ky !== 0) {
        const len = hypot(kx, ky) || 1;
        dvx = (kx / len) * MAX_MALLET_SPD;
        dvy = (ky / len) * MAX_MALLET_SPD;
      } else if ((bits & BTN.AIM) !== 0) {
        const tx = clamp(inp.ax, minX, maxX);
        const ty = clamp(inp.ay, minY, maxY);
        const dx = tx - m.x;
        const dy = ty - m.y;
        const d = hypot(dx, dy);
        if (d > 0.5) {
          const spd = Math.min(d, MAX_MALLET_SPD);
          dvx = (dx / d) * spd;
          dvy = (dy / d) * spd;
        }
      }

      m.vx = dvx;
      m.vy = dvy;
    }

    // 4x Sub-Stepped High-Speed Physics with exact 45° corners!
    const SUBS = 4;
    const dt = 1 / SUBS;
    const p = s.puck;
    let goalScored = 0;

    for (let step = 0; step < SUBS; step++) {
      for (let i = 0; i < 2; i++) {
        const m = s.mallets[i];
        const minX = i === 0 ? RINK_L + MALLET_R : MID_X + MALLET_R + 2;
        const maxX = i === 0 ? MID_X - MALLET_R - 2 : RINK_R - MALLET_R;
        const oldX = m.x;
        const oldY = m.y;
        m.x = clamp(m.x + m.vx * dt, minX, maxX);
        m.y = clamp(m.y + m.vy * dt, RINK_T + MALLET_R, RINK_B - MALLET_R);
        clampToCorners(m, MALLET_R, false);
        m.vx = (m.x - oldX) * SUBS;
        m.vy = (m.y - oldY) * SUBS;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Exact Mallet-Puck Collisions
      for (let i = 0; i < 2; i++) {
        const m = s.mallets[i];
        const dx = p.x - m.x;
        const dy = p.y - m.y;
        const dist = hypot(dx, dy);
        const minDist = MALLET_R + PUCK_R;

        if (dist < minDist) {
          const nx = dist > 0.001 ? dx / dist : (i === 0 ? 1 : -1);
          const ny = dist > 0.001 ? dy / dist : 0;

          p.x = m.x + nx * (minDist + 0.4);
          p.y = m.y + ny * (minDist + 0.4);

          const rvx = p.vx - m.vx;
          const rvy = p.vy - m.vy;
          const relN = rvx * nx + rvy * ny;

          if (relN < 0) {
            const j = -1.94 * relN;
            p.vx += nx * j + m.vx * 0.35;
            p.vy += ny * j + m.vy * 0.35;

            const spd = hypot(p.vx, p.vy);
            if (spd < 4.5) {
              p.vx = nx * 5.5;
              p.vy = ny * 5.5;
            } else if (spd > MAX_PUCK_SPD) {
              p.vx = (p.vx / spd) * MAX_PUCK_SPD;
              p.vy = (p.vy / spd) * MAX_PUCK_SPD;
            }

            if (step === 0 || spd > 8) {
              events.push({
                id: `ah-mh-${s.tick}-${i}`,
                type: 'puck',
                speed: spd,
                x: m.x + nx * MALLET_R,
                y: m.y + ny * MALLET_R,
                color: P_COLORS[i].main,
                burst: spd > 15 ? 8 : 4,
                ring: spd > 16 ? 24 : 0,
                grav: 0,
                shake: spd > 18 ? 4 : 0
              });
            }
          }
        }
      }

      // Exact 45° Corner Bevel Reflection!
      if (clampToCorners(p, PUCK_R, true)) {
        events.push({ id: `ah-cn-${s.tick}`, type: 'puck', speed: hypot(p.vx, p.vy) * 0.9, x: p.x, y: p.y, color: '#FFD600', burst: 4, grav: 0 });
      }

      // Top & Bottom Walls
      if (p.y - PUCK_R < RINK_T) {
        p.y = RINK_T + PUCK_R;
        p.vy = Math.abs(p.vy) * 0.97;
        events.push({ id: `ah-wt-${s.tick}`, type: 'puck', speed: Math.abs(p.vy) * 0.8 });
      } else if (p.y + PUCK_R > RINK_B) {
        p.y = RINK_B - PUCK_R;
        p.vy = -Math.abs(p.vy) * 0.97;
        events.push({ id: `ah-wb-${s.tick}`, type: 'puck', speed: Math.abs(p.vy) * 0.8 });
      }

      // Side Walls & Goal Mouths
      const inGoalMouth = p.y > GOAL_T + 3 && p.y < GOAL_B - 3;
      if (!inGoalMouth) {
        if (p.x - PUCK_R < RINK_L) {
          p.x = RINK_L + PUCK_R;
          p.vx = Math.abs(p.vx) * 0.97;
          events.push({ id: `ah-wl-${s.tick}`, type: 'puck', speed: Math.abs(p.vx) * 0.8 });
        } else if (p.x + PUCK_R > RINK_R) {
          p.x = RINK_R - PUCK_R;
          p.vx = -Math.abs(p.vx) * 0.97;
          events.push({ id: `ah-wr-${s.tick}`, type: 'puck', speed: Math.abs(p.vx) * 0.8 });
        }
      } else {
        if (p.x < RINK_L - 8) {
          goalScored = 2;
          break;
        } else if (p.x > RINK_R + 8) {
          goalScored = 1;
          break;
        }
      }
    }

    p.vx *= 0.995;
    p.vy *= 0.995;

    s.trail.push([Math.round(p.x), Math.round(p.y)]);
    if (s.trail.length > 7) s.trail.shift();

    if (goalScored !== 0) {
      s.scores[goalScored - 1]++;
      s.goalPause = 62;
      s.serveSide = goalScored === 1 ? 1 : 0;
      s.goalMsg = `GOAL · BRO ${goalScored} SCORES`;
      events.push({
        id: `ah-gl-${s.tick}`,
        type: 'goal',
        popup: 'GOAL!',
        x: goalScored === 1 ? RINK_R - 70 : RINK_L + 70,
        y: MID_Y,
        color: P_COLORS[goalScored - 1].main,
        shake: 10,
        flash: 0.25,
        flashColor: P_COLORS[goalScored - 1].main,
        burst: 22,
        ring: 44,
        grav: 0
      });
    }
  },

  botInput(s, slot) {
    const m = s.mallets[slot];
    const p = s.puck;
    const isRight = slot === 1;
    const onMySide = isRight ? p.x > MID_X - 10 : p.x < MID_X + 10;

    let tx, ty;
    if (onMySide) {
      const behindOffset = isRight ? 26 : -26;
      const inFront = isRight ? (p.x < m.x + 8) : (p.x > m.x - 8);
      if (inFront) {
        const bankOff = (((s.tick >> 4) + slot) % 3 - 1) * 20;
        tx = p.x;
        ty = p.y + bankOff;
      } else {
        tx = clamp(p.x + behindOffset, isRight ? MID_X + 36 : RINK_L + 36, isRight ? RINK_R - 36 : MID_X - 36);
        ty = p.y + (p.y > MID_Y ? -45 : 45);
      }
    } else {
      tx = isRight ? RINK_R - 95 : RINK_L + 95;
      ty = clamp(p.y, GOAL_T + 14, GOAL_B - 14);
    }

    return { b: BTN.AIM, ax: Math.round(tx), ay: Math.round(ty) };
  },

  render(ctx, s, _localSlot, names) {
    // === 80s ROLLER-RINK / RETRO CHROME ARCADE AIR HOCKEY CABINET ===
    // Funky retro bowling-alley / arcade carpet floor pattern around table!
    ctx.fillStyle = '#18102B';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.fillStyle = 'rgba(236, 72, 153, 0.12)';
    for (let cx = 20; cx < LOGICAL_W; cx += 64) {
      for (let cy = 20; cy < LOGICAL_H; cy += 64) {
        ctx.fillRect(cx, cy, 8, 3);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.12)';
        ctx.fillRect(cx + 26, cy + 20, 6, 6);
        ctx.fillStyle = 'rgba(236, 72, 153, 0.12)';
      }
    }

    // Brushed Metallic Chrome Outer Frame
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(RINK_L + CHAMFER - 6, RINK_T - 12);
    ctx.lineTo(RINK_R - CHAMFER + 6, RINK_T - 12);
    ctx.lineTo(RINK_R + 12, RINK_T + CHAMFER - 6);
    ctx.lineTo(RINK_R + 12, RINK_B - CHAMFER + 6);
    ctx.lineTo(RINK_R - CHAMFER + 6, RINK_B + 12);
    ctx.lineTo(RINK_L + CHAMFER - 6, RINK_B + 12);
    ctx.lineTo(RINK_L - 12, RINK_B - CHAMFER + 6);
    ctx.lineTo(RINK_L - 12, RINK_T + CHAMFER - 6);
    ctx.closePath();
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Glossy Ice-White Acrylic Octagonal Playing Surface (EXACT 45° corners!)
    ctx.beginPath();
    ctx.moveTo(RINK_L + CHAMFER, RINK_T);
    ctx.lineTo(RINK_R - CHAMFER, RINK_T);
    ctx.lineTo(RINK_R, RINK_T + CHAMFER);
    ctx.lineTo(RINK_R, RINK_B - CHAMFER);
    ctx.lineTo(RINK_R - CHAMFER, RINK_B);
    ctx.lineTo(RINK_L + CHAMFER, RINK_B);
    ctx.lineTo(RINK_L, RINK_B - CHAMFER);
    ctx.lineTo(RINK_L, RINK_T + CHAMFER);
    ctx.closePath();
    const iceGrad = ctx.createLinearGradient(0, RINK_T, 0, RINK_B);
    iceGrad.addColorStop(0, '#F0F9FF');
    iceGrad.addColorStop(1, '#E0F2FE');
    ctx.fillStyle = iceGrad;
    ctx.fill();

    // Subtle micro air-vent perforation dots across table surface!
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(14, 116, 144, 0.11)';
    for (let x = RINK_L + 24; x < RINK_R; x += 28) {
      for (let y = RINK_T + 20; y < RINK_B; y += 28) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    // Retro Arcade Stripe Markings
    ctx.fillStyle = 'rgba(236, 72, 153, 0.16)';
    ctx.fillRect(MID_X - 3, RINK_T, 6, RINK_B - RINK_T);
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(MID_X, MID_Y, 64, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(2, 132, 199, 0.12)';
    ctx.beginPath(); ctx.arc(MID_X, MID_Y, 16, 0, Math.PI * 2); ctx.fill();

    // Goal Creases
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(RINK_L, MID_Y, GOAL_HALF + 14, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.45)';
    ctx.beginPath(); ctx.arc(RINK_R, MID_Y, GOAL_HALF + 14, Math.PI / 2, Math.PI * 1.5); ctx.stroke();
    ctx.restore();

    // Crisp Table Rim & Vibrant Neon 45° Arcade Bank Bumpers!
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = '#F43F5E';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(RINK_L + 3, RINK_T + CHAMFER - 3); ctx.lineTo(RINK_L + CHAMFER - 3, RINK_T + 3);
    ctx.moveTo(RINK_R - CHAMFER + 3, RINK_T + 3); ctx.lineTo(RINK_R - 3, RINK_T + CHAMFER - 3);
    ctx.moveTo(RINK_R - 3, RINK_B - CHAMFER + 3); ctx.lineTo(RINK_R - CHAMFER + 3, RINK_B - 3);
    ctx.moveTo(RINK_L + CHAMFER - 3, RINK_B - 3); ctx.lineTo(RINK_L + 3, RINK_B - CHAMFER + 3);
    ctx.stroke();

    // Recessed Dark Goal Pockets
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(RINK_L - 16, GOAL_T, 18, GOAL_B - GOAL_T);
    ctx.fillRect(RINK_R - 2, GOAL_T, 18, GOAL_B - GOAL_T);
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(RINK_L, GOAL_T); ctx.lineTo(RINK_L, GOAL_B); ctx.stroke();
    ctx.strokeStyle = '#E11D48';
    ctx.beginPath(); ctx.moveTo(RINK_R, GOAL_T); ctx.lineTo(RINK_R, GOAL_B); ctx.stroke();

    // Puck Speed Trail
    for (let i = 0; i < s.trail.length; i++) {
      const [tx, ty] = s.trail[i];
      ctx.fillStyle = `rgba(245, 158, 11, ${((i + 1) / s.trail.length) * 0.28})`;
      ctx.beginPath();
      ctx.arc(tx, ty, PUCK_R * (0.45 + 0.55 * ((i + 1) / s.trail.length)), 0, Math.PI * 2);
      ctx.fill();
    }

    // Weighted Arcade Puck with 3D drop shadow!
    const p = s.puck;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, PUCK_R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, PUCK_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath(); ctx.arc(p.x - 2, p.y - 2, PUCK_R * 0.55, 0, Math.PI * 2); ctx.fill();

    // Tactile 3D Molded Arcade Pushers / Mallets!
    for (let i = 0; i < 2; i++) {
      const m = s.mallets[i];
      const base = i === 0 ? '#0284C7' : '#E11D48';
      const rim = i === 0 ? '#38BDF8' : '#FB7185';
      // Drop shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath(); ctx.arc(m.x + 3, m.y + 4, MALLET_R, 0, Math.PI * 2); ctx.fill();
      // Base skirt
      ctx.fillStyle = base;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(m.x, m.y, MALLET_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Inner recessed dish
      ctx.fillStyle = rim;
      ctx.beginPath(); ctx.arc(m.x, m.y, MALLET_R * 0.72, 0, Math.PI * 2); ctx.fill();
      // Raised center grip knob
      ctx.fillStyle = base;
      ctx.beginPath(); ctx.arc(m.x, m.y, MALLET_R * 0.42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(m.x - 4, m.y - 4, 4, 0, Math.PI * 2); ctx.fill();
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${GOALS_TO_WIN}`, names);
    if (s.goalPause > 0 && s.goalMsg) {
      drawRoundBanner(ctx, s.goalMsg, '', '#FFD600');
    }
  }
};
