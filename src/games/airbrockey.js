// AIR BRO-CKEY — Ultra-Crisp 4x Sub-Stepped Arcade Air Hockey!
// Supports BOTH Mouse & Keyboard at identical fair max mallet speed! First to 5 Goals!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H } from '../engine/input.js';
import { P_COLORS, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const RINK_L = 56;
const RINK_R = LOGICAL_W - 56;
const RINK_T = 68;
const RINK_B = LOGICAL_H - 36;
const MID_X = LOGICAL_W / 2;
const MID_Y = (RINK_T + RINK_B) / 2;
const GOAL_HALF = 76;
const GOAL_T = MID_Y - GOAL_HALF;
const GOAL_B = MID_Y + GOAL_HALF;

const MALLET_R = 32;
const PUCK_R = 18;
const MAX_MALLET_SPD = 14.5;
const MAX_PUCK_SPD = 25;
const GOALS_TO_WIN = 5;

export const airbrockey = {
  id: 'airbrockey',
  name: 'AIR BRO-CKEY',
  command: 'SCORE 5!',
  tagline: 'Blazing fast air hockey! Mouse or WASD/Arrows — smash bank shots! First to 5!',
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
      serveSide: 0, // 0 = center, 1 = left, 2 = right
      stallTicks: 0,
      winner: 0,
      winReason: '',
      mallets: [
        { x: 185, y: MID_Y, vx: 0, vy: 0 },
        { x: LOGICAL_W - 185, y: MID_Y, vx: 0, vy: 0 }
      ],
      puck: { x: MID_X, y: MID_Y, vx: 0, vy: 0 },
      trail: [] // last 6 puck positions for neon blur
    };
  },

  _resetFaceoff(s, toSlot) {
    s.mallets[0] = { x: 185, y: MID_Y, vx: 0, vy: 0 };
    s.mallets[1] = { x: LOGICAL_W - 185, y: MID_Y, vx: 0, vy: 0 };
    const px = toSlot === 0 ? MID_X - 110 : toSlot === 1 ? MID_X + 110 : MID_X;
    s.puck = { x: px, y: MID_Y, vx: 0, vy: 0 };
    s.trail = [];
    s.stallTicks = 0;
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.goalPause > 0) {
      s.goalPause--;
      if (s.goalPause <= 0) {
        if (s.scores[0] >= GOALS_TO_WIN) {
          s.winner = 1;
          s.winReason = 'AIR HOCKEY LEGEND!';
          events.push({ id: `ah-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= GOALS_TO_WIN) {
          s.winner = 2;
          s.winReason = 'AIR HOCKEY LEGEND!';
          events.push({ id: `ah-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetFaceoff(s, s.serveSide);
          s.goalMsg = '';
        }
      }
      return;
    }

    const inputs = [in0, in1];

    // 1. Compute desired mallet velocity (identical max speed for mouse & keyboard!)
    for (let i = 0; i < 2; i++) {
      const m = s.mallets[i];
      const inp = inputs[i];
      const minX = i === 0 ? RINK_L + MALLET_R : MID_X + MALLET_R + 2;
      const maxX = i === 0 ? MID_X - MALLET_R - 2 : RINK_R - MALLET_R;
      const minY = RINK_T + MALLET_R;
      const maxY = RINK_B - MALLET_R;

      const bits = inp.b;
      let kx = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
      let ky = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);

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

    // 2. Run 4x Sub-Stepped High-Speed Physics!
    const SUBS = 4;
    const dt = 1 / SUBS;
    const p = s.puck;
    let goalScored = 0;

    for (let step = 0; step < SUBS; step++) {
      // Advance mallets clamped to their halves
      for (let i = 0; i < 2; i++) {
        const m = s.mallets[i];
        const minX = i === 0 ? RINK_L + MALLET_R : MID_X + MALLET_R + 2;
        const maxX = i === 0 ? MID_X - MALLET_R - 2 : RINK_R - MALLET_R;
        const nx = clamp(m.x + m.vx * dt, minX, maxX);
        const ny = clamp(m.y + m.vy * dt, RINK_T + MALLET_R, RINK_B - MALLET_R);
        // Record actual clamped step velocity for accurate collision impulse
        m.vx = (nx - m.x) * SUBS;
        m.vy = (ny - m.y) * SUBS;
        m.x = nx;
        m.y = ny;
      }

      // Advance puck
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Mallet-Puck Collisions
      for (let i = 0; i < 2; i++) {
        const m = s.mallets[i];
        const dx = p.x - m.x;
        const dy = p.y - m.y;
        const dist = hypot(dx, dy);
        const minDist = MALLET_R + PUCK_R;

        if (dist < minDist) {
          const nx = dist > 0.001 ? dx / dist : (i === 0 ? 1 : -1);
          const ny = dist > 0.001 ? dy / dist : 0;

          // Push puck cleanly outside mallet
          p.x = m.x + nx * (minDist + 0.5);
          p.y = m.y + ny * (minDist + 0.5);

          // Relative velocity
          const rvx = p.vx - m.vx;
          const rvy = p.vy - m.vy;
          const relN = rvx * nx + rvy * ny;

          if (relN < 0) {
            const restitution = 0.92;
            const j = -(1 + restitution) * relN;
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
                burst: spd > 14 ? 10 : 5,
                grav: 0,
                shake: spd > 17 ? 5 : 0
              });
            }
          }
        }
      }

      // Wall & Goal Collisions
      if (p.y - PUCK_R < RINK_T) {
        p.y = RINK_T + PUCK_R;
        p.vy = Math.abs(p.vy) * 0.95;
        events.push({ id: `ah-wt-${s.tick}`, type: 'puck', speed: Math.abs(p.vy) * 0.8 });
      } else if (p.y + PUCK_R > RINK_B) {
        p.y = RINK_B - PUCK_R;
        p.vy = -Math.abs(p.vy) * 0.95;
        events.push({ id: `ah-wb-${s.tick}`, type: 'puck', speed: Math.abs(p.vy) * 0.8 });
      }

      const inGoalMouth = p.y > GOAL_T + 4 && p.y < GOAL_B - 4;
      if (!inGoalMouth) {
        if (p.x - PUCK_R < RINK_L) {
          p.x = RINK_L + PUCK_R;
          p.vx = Math.abs(p.vx) * 0.95;
          events.push({ id: `ah-wl-${s.tick}`, type: 'puck', speed: Math.abs(p.vx) * 0.8 });
        } else if (p.x + PUCK_R > RINK_R) {
          p.x = RINK_R - PUCK_R;
          p.vx = -Math.abs(p.vx) * 0.95;
          events.push({ id: `ah-wr-${s.tick}`, type: 'puck', speed: Math.abs(p.vx) * 0.8 });
        }
      } else {
        // Goal scored!
        if (p.x < RINK_L - 8) {
          goalScored = 2; // P2 scores in left goal!
          break;
        } else if (p.x > RINK_R + 8) {
          goalScored = 1; // P1 scores in right goal!
          break;
        }
      }
    }

    // Air cushion friction (very low!)
    p.vx *= 0.994;
    p.vy *= 0.994;

    // Anti-corner trap gentle bevel nudge
    const cornerMargin = 38;
    if ((p.x < RINK_L + cornerMargin || p.x > RINK_R - cornerMargin) &&
        (p.y < RINK_T + cornerMargin || p.y > RINK_B - cornerMargin) &&
        hypot(p.vx, p.vy) < 1.5) {
      p.vx += (MID_X - p.x) * 0.008;
      p.vy += (MID_Y - p.y) * 0.008;
    }

    // Trail history
    s.trail.push([Math.round(p.x), Math.round(p.y)]);
    if (s.trail.length > 8) s.trail.shift();

    if (goalScored !== 0) {
      s.scores[goalScored - 1]++;
      s.goalPause = 66;
      s.serveSide = goalScored === 1 ? 1 : 0; // Conceding player gets faceoff!
      s.goalMsg = `GOAL!! BRO ${goalScored} SCORES!`;
      events.push({
        id: `ah-gl-${s.tick}`,
        type: 'goal',
        popup: 'GOOOAL!!',
        x: goalScored === 1 ? RINK_R - 70 : RINK_L + 70,
        y: MID_Y,
        color: P_COLORS[goalScored - 1].main,
        scale: 1.3,
        shake: 14,
        flash: 0.35,
        flashColor: P_COLORS[goalScored - 1].main,
        burst: 32,
        speed: 10,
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
      // Attack puck, making sure we don't hit it into our own goal!
      const behindOffset = isRight ? 26 : -26;
      const inFront = isRight ? (p.x < m.x + 8) : (p.x > m.x - 8);
      if (inFront) {
        // Angle slightly off-center for nasty bank shots!
        const bankOff = (((s.tick >> 4) + slot) % 3 - 1) * 20;
        tx = p.x;
        ty = p.y + bankOff;
      } else {
        tx = clamp(p.x + behindOffset, isRight ? MID_X + 36 : RINK_L + 36, isRight ? RINK_R - 36 : MID_X - 36);
        ty = p.y + (p.y > MID_Y ? -45 : 45);
      }
    } else {
      // Defend goal crease tracking puck Y
      tx = isRight ? RINK_R - 95 : RINK_L + 95;
      ty = clamp(p.y, GOAL_T + 14, GOAL_B - 14);
    }

    return {
      b: BTN.AIM,
      ax: Math.round(tx),
      ay: Math.round(ty)
    };
  },

  render(ctx, s, _localSlot, names) {
    // Arcade cabinet exterior
    ctx.fillStyle = '#0D1321';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Rink Table Surface
    ctx.fillStyle = '#F0F6FC';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(RINK_L, RINK_T, RINK_R - RINK_L, RINK_B - RINK_T, 22);
    ctx.fill();
    ctx.stroke();

    // Rink Markings
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 140, 255, 0.25)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(MID_X, RINK_T + 4);
    ctx.lineTo(MID_X, RINK_B - 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(MID_X, MID_Y, 68, 0, Math.PI * 2);
    ctx.stroke();

    // Goal Creases
    ctx.strokeStyle = P_COLORS[0].main;
    ctx.beginPath();
    ctx.arc(RINK_L, MID_Y, GOAL_HALF + 16, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();

    ctx.strokeStyle = P_COLORS[1].main;
    ctx.beginPath();
    ctx.arc(RINK_R, MID_Y, GOAL_HALF + 16, Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();

    // Glowing Goal Slots
    ctx.fillStyle = '#0D1321';
    ctx.fillRect(RINK_L - 18, GOAL_T, 22, GOAL_B - GOAL_T);
    ctx.fillRect(RINK_R - 4, GOAL_T, 22, GOAL_B - GOAL_T);

    ctx.strokeStyle = P_COLORS[0].main;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(RINK_L, GOAL_T);
    ctx.lineTo(RINK_L, GOAL_B);
    ctx.stroke();

    ctx.strokeStyle = P_COLORS[1].main;
    ctx.beginPath();
    ctx.moveTo(RINK_R, GOAL_T);
    ctx.lineTo(RINK_R, GOAL_B);
    ctx.stroke();
    ctx.restore();

    // Puck Speed Trail
    for (let i = 0; i < s.trail.length; i++) {
      const [tx, ty] = s.trail[i];
      const alpha = ((i + 1) / s.trail.length) * 0.35;
      const rad = PUCK_R * (0.4 + 0.6 * ((i + 1) / s.trail.length));
      ctx.fillStyle = `rgba(255, 195, 0, ${alpha})`;
      ctx.beginPath();
      ctx.arc(tx, ty, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Puck
    const p = s.puck;
    ctx.fillStyle = '#FFD600';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PUCK_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FF9F1C';
    ctx.beginPath();
    ctx.arc(p.x, p.y, PUCK_R * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Mallets
    for (let i = 0; i < 2; i++) {
      const m = s.mallets[i];
      const c = P_COLORS[i];
      // Outer striker
      ctx.fillStyle = c.main;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, MALLET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner handle knob
      ctx.fillStyle = c.dark;
      ctx.beginPath();
      ctx.arc(m.x, m.y, MALLET_R * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(m.x - 5, m.y - 5, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${GOALS_TO_WIN}`, names);

    if (s.goalPause > 0 && s.goalMsg) {
      drawRoundBanner(ctx, s.goalMsg, '', '#FFD600');
    }
  }
};
