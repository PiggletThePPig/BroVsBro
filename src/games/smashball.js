// SMASH BALL — Precision Ricochet Bat Duel with Progressive Speed-Scaled VFX!
// Slow volleys are razor-clean for maximum clarity; high speeds ramp up into intense trails, rings & hitstop!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const CAGE_L = 52;
const CAGE_R = LOGICAL_W - 52;
const CAGE_T = 70;
const CAGE_B = LOGICAL_H - 42;
const GRAVITY = 0.65;
const RUN_SPD = 6.0;
const JUMP_VY = -13.6;
const BALL_R = 17;
const SWING_R = 56;
const HURT_R = 20;
const WINS_NEEDED = 2;

function makeBatter(slot) {
  return {
    slot,
    x: slot === 0 ? 190 : LOGICAL_W - 190,
    y: CAGE_B,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    aimX: slot === 0 ? 1 : -1,
    aimY: 0,
    grounded: true,
    swingTimer: 0,
    swingCooldown: 0,
    swingType: 'smash',
    swingUsed: false,
    prevBits: 0
  };
}

export const smashball = {
  id: 'smashball',
  name: 'SMASH BALL',
  command: 'SMASH IT!',
  tagline: 'Bat the ball to claim & accelerate it! Aim with WASD — effects intensify with ball speed!',
  accent: '#FF2E93',
  controls: [
    { keys: 'A / D / W', label: 'Move & Jump' },
    { keys: 'SPACE + DIR', label: 'Aimed Power Smash' },
    { keys: 'SHIFT', label: 'Slow Pop-Up Bunt' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x1122aabb) >>> 0,
      tick: 0,
      scores: [0, 0],
      hitstop: 0,
      roundPause: 0,
      roundMsg: '',
      winner: 0,
      winReason: '',
      bros: [makeBatter(0), makeBatter(1)],
      ball: { x: LOGICAL_W / 2, y: 230, vx: 0, vy: 2.2, owner: -1, speed: 6, rallies: 0 },
      trail: []
    };
  },

  _resetRound(s) {
    s.roundPause = 0;
    s.roundMsg = '';
    s.hitstop = 0;
    s.bros = [makeBatter(0), makeBatter(1)];
    s.ball = { x: LOGICAL_W / 2, y: 220, vx: 0, vy: 2.2, owner: -1, speed: 6, rallies: 0 };
    s.trail = [];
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
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'SUPERSONIC SLUGGER!';
          events.push({ id: `smb-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'SUPERSONIC SLUGGER!';
          events.push({ id: `smb-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetRound(s);
        }
      }
      return;
    }

    const inputs = [in0, in1];
    const ball = s.ball;

    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      if (b.swingTimer > 0) b.swingTimer--;
      if (b.swingCooldown > 0) b.swingCooldown--;

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const up = (bits & BTN.UP) !== 0;
      const down = (bits & BTN.DOWN) !== 0;
      const upTap = justPressed(bits, prev, BTN.UP);
      const smashTap = justPressed(bits, prev, BTN.ACT1);
      const buntTap = justPressed(bits, prev, BTN.ACT2);

      if (left && !right) {
        b.vx = -RUN_SPD;
        b.facing = -1;
      } else if (right && !left) {
        b.vx = RUN_SPD;
        b.facing = 1;
      } else {
        b.vx *= 0.72;
      }

      // Live visual aim vector for clarity
      const axRaw = (right ? 1 : 0) - (left ? 1 : 0);
      const ayRaw = (down ? 1 : 0) - (up ? 1 : 0);
      if (axRaw !== 0 || ayRaw !== 0) {
        const l = hypot(axRaw, ayRaw) || 1;
        b.aimX = axRaw / l;
        b.aimY = ayRaw / l;
      } else {
        b.aimX = i === 0 ? 1 : -1;
        b.aimY = -0.15;
      }

      if (upTap && b.grounded) {
        b.vy = JUMP_VY;
        b.grounded = false;
        events.push({ id: `smb-jp-${s.tick}-${i}`, type: 'jump' });
      }

      if ((smashTap || buntTap) && b.swingCooldown <= 0) {
        b.swingTimer = 10;
        b.swingCooldown = 19;
        b.swingType = buntTap && !smashTap ? 'bunt' : 'smash';
        b.swingUsed = false;
        events.push({ id: `smb-sw-${s.tick}-${i}`, type: 'whoosh' });
      }

      b.x = clamp(b.x + b.vx, CAGE_L + 22, CAGE_R - 22);
      b.vy += GRAVITY;
      b.y += b.vy;
      if (b.y >= CAGE_B) {
        b.y = CAGE_B;
        b.vy = 0;
        b.grounded = true;
      }

      // Exact Bat-Swing Circle Check (matches drawn swing arc 1:1!)
      if (b.swingTimer > 2 && !b.swingUsed) {
        const sx = b.x + b.facing * 22;
        const sy = b.y - 32;
        if (hypot(ball.x - sx, ball.y - sy) <= SWING_R + BALL_R * 0.5) {
          b.swingUsed = true;
          ball.owner = i;

          if (b.swingType === 'bunt') {
            ball.speed = Math.max(6, ball.speed * 0.62);
            ball.vx = b.facing * 3.0;
            ball.vy = -8.4;
            s.hitstop = 3;
            events.push({ id: `smb-bn-${s.tick}-${i}`, type: 'bounce', x: ball.x, y: ball.y, color: P_COLORS[i].light, burst: 4, grav: 0 });
          } else {
            ball.rallies++;
            ball.speed = Math.min(24, ball.speed === 6 ? 9.5 : ball.speed * 1.19);
            const len = hypot(b.aimX, b.aimY) || 1;
            ball.vx = (b.aimX / len) * ball.speed;
            ball.vy = (b.aimY / len) * ball.speed;

            // Progressive VFX Intensity: CLEAN at low speed -> INTENSE at high speed!
            const intensity = clamp((ball.speed - 9) / 15, 0, 1);
            s.hitstop = Math.round(2 + intensity * 13);
            events.push({
              id: `smb-sm-${s.tick}-${i}`,
              type: intensity > 0.55 ? 'bigSlap' : 'kick',
              popup: intensity > 0.78 ? 'MACH!!' : intensity > 0.45 ? 'SMASH!' : '',
              x: ball.x,
              y: ball.y - 22,
              color: P_COLORS[i].main,
              shake: intensity > 0.15 ? Math.round(intensity * 13) : 0,
              flash: intensity > 0.65 ? (intensity - 0.55) * 0.65 : 0,
              flashColor: P_COLORS[i].main,
              burst: Math.round(3 + intensity * 20),
              ring: intensity > 0.2 ? Math.round(18 + intensity * 46) : 0,
              grav: 0
            });
          }
        }
      }
    }

    // 4x Sub-stepped Ball Movement
    const SUBS = 4;
    const dt = 1 / SUBS;
    let koVictim = -1;

    for (let k = 0; k < SUBS; k++) {
      if (ball.owner === -1 || hypot(ball.vx, ball.vy) < 9.0) {
        ball.vy += 0.18 * dt;
      }
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (ball.x - BALL_R < CAGE_L) {
        ball.x = CAGE_L + BALL_R;
        ball.vx = Math.abs(ball.vx);
        events.push({ id: `smb-wl-${s.tick}`, type: 'puck', speed: ball.speed });
      } else if (ball.x + BALL_R > CAGE_R) {
        ball.x = CAGE_R - BALL_R;
        ball.vx = -Math.abs(ball.vx);
        events.push({ id: `smb-wr-${s.tick}`, type: 'puck', speed: ball.speed });
      }

      if (ball.y - BALL_R < CAGE_T) {
        ball.y = CAGE_T + BALL_R;
        ball.vy = Math.abs(ball.vy);
        events.push({ id: `smb-wt-${s.tick}`, type: 'puck', speed: ball.speed });
      } else if (ball.y + BALL_R > CAGE_B) {
        ball.y = CAGE_B - BALL_R;
        ball.vy = -Math.max(4, Math.abs(ball.vy) * 0.92);
        events.push({ id: `smb-wb-${s.tick}`, type: 'puck', speed: ball.speed });
      }

      if (ball.owner !== -1) {
        const victim = s.bros[1 - ball.owner];
        if (victim.swingTimer <= 2) {
          if (hypot(ball.x - victim.x, ball.y - (victim.y - 30)) < BALL_R + HURT_R) {
            koVictim = 1 - ball.owner;
            break;
          }
        }
      }
    }

    // Progressive trail length: 0-2 when slow, up to 14 blazing tail when fast!
    const maxTrail = ball.speed < 10 ? 2 : Math.min(14, Math.round((ball.speed - 8) * 0.9));
    s.trail.push([Math.round(ball.x), Math.round(ball.y), ball.owner]);
    while (s.trail.length > maxTrail) s.trail.shift();

    if (koVictim !== -1) {
      const killer = 1 - koVictim;
      s.scores[killer]++;
      s.roundPause = 68;
      s.roundMsg = `K.O. · BRO ${killer + 1} SCORES`;
      events.push({
        id: `smb-ko-${s.tick}`,
        type: 'boom',
        popup: 'K.O.!',
        x: s.bros[koVictim].x,
        y: s.bros[koVictim].y - 46,
        color: P_COLORS[killer].main,
        shake: 13,
        flash: 0.3,
        burst: 24,
        ring: 52
      });
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const ball = s.ball;
    let b = 0;
    const dx = ball.x - me.x;
    const dy = ball.y - (me.y - 32);
    if (dx < -20) b |= BTN.LEFT;
    else if (dx > 20) b |= BTN.RIGHT;
    if (dy < -42 && Math.abs(dx) < 120 && me.grounded) b |= BTN.UP;

    if (hypot(dx, dy) < 68 && me.swingCooldown <= 0 && (ball.owner !== slot || s.tick % 19 === 0)) {
      b |= BTN.ACT1;
      const foe = s.bros[1 - slot];
      if (foe.x > me.x) b |= BTN.RIGHT; else b |= BTN.LEFT;
      if (((s.tick >> 3) + slot) % 2 === 0) b |= BTN.DOWN; else b |= BTN.UP;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    const ball = s.ball;
    const intensity = clamp((ball.speed - 9.5) / 14.5, 0, 1);

    drawComicBg(ctx, '#0C0F1D', 'rgba(255,255,255,0.03)', s.tick);

    // High-speed subtle energy border glow ONLY as speed intensifies!
    ctx.fillStyle = '#090B16';
    ctx.fillRect(CAGE_L, CAGE_T, CAGE_R - CAGE_L, CAGE_B - CAGE_T);
    const borderCol = intensity > 0.45 && ball.owner !== -1 ? P_COLORS[ball.owner].main : '#475569';
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 2 + intensity * 2.5;
    ctx.strokeRect(CAGE_L, CAGE_T, CAGE_R - CAGE_L, CAGE_B - CAGE_T);

    // Clean Speed Readout
    ctx.fillStyle = `rgba(255,255,255,${0.06 + intensity * 0.14})`;
    ctx.font = '900 54px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`SPD ${Math.round(ball.speed * 10)}`, LOGICAL_W / 2, 274);

    // Batters
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const c = P_COLORS[i];
      ctx.save();
      ctx.translate(b.x, b.y);

      // Subtle exact swing reach ring when swinging!
      if (b.swingTimer > 2) {
        ctx.strokeStyle = b.swingType === 'bunt' ? 'rgba(255,255,255,0.5)' : c.main;
        ctx.fillStyle = b.swingType === 'bunt' ? 'rgba(255,255,255,0.08)' : `${c.main}22`;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.arc(b.facing * 22, -32, SWING_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Aim direction chevron (crystal clear launch vector!)
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.aimX * 26, -32 + b.aimY * 26);
      ctx.lineTo(b.aimX * 38, -32 + b.aimY * 38);
      ctx.stroke();

      // Exact hurtbox torso silhouette
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 2;
      ctx.fillRect(-13, -44, 26, 44);
      ctx.strokeRect(-13, -44, 26, 44);

      drawBroHead(ctx, 0, -54, 12, i, { facing: b.facing });

      // Crisp thin bat
      const batAng = b.swingTimer > 2 ? b.facing * 1.15 : -b.facing * 0.85;
      ctx.save();
      ctx.translate(b.facing * 10, -32);
      ctx.rotate(batAng);
      ctx.fillStyle = '#FFD600';
      ctx.strokeStyle = '#090B14';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-3, -42, 6, 42);
      ctx.strokeRect(-3, -42, 6, 42);
      ctx.restore();

      ctx.restore();
    }

    // Progressive Speed-Scaled Ball Trail & Streaks!
    if (s.trail.length > 1 && intensity > 0.05) {
      for (let i = 0; i < s.trail.length; i++) {
        const [tx, ty, own] = s.trail[i];
        const col = own === -1 ? '#FFFFFF' : P_COLORS[own].main;
        const frac = (i + 1) / s.trail.length;
        ctx.save();
        ctx.globalAlpha = frac * (0.14 + intensity * 0.42);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(tx, ty, BALL_R * (0.35 + 0.65 * frac), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // High-speed directional streaks behind ball!
    if (intensity > 0.45 && hypot(ball.vx, ball.vy) > 1) {
      const spd = hypot(ball.vx, ball.vy);
      const nx = -ball.vx / spd;
      const ny = -ball.vy / spd;
      const col = ball.owner === -1 ? '#FFF' : P_COLORS[ball.owner].main;
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = intensity * 0.75;
      ctx.lineWidth = 1.75;
      for (const off of [-10, 0, 10]) {
        const px = -ny * off;
        const py = nx * off;
        ctx.beginPath();
        ctx.moveTo(ball.x + px, ball.y + py);
        ctx.lineTo(ball.x + px + nx * (22 + intensity * 48), ball.y + py + ny * (22 + intensity * 48));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Exact Ball Circle with crisp ownership clarity!
    const bCol = ball.owner === -1 ? '#FFFFFF' : P_COLORS[ball.owner].main;
    if (intensity > 0.55) {
      ctx.strokeStyle = bCol;
      ctx.globalAlpha = intensity * 0.55;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, BALL_R + 5 + Math.sin(s.tick * 0.7) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = bCol;
    ctx.strokeStyle = '#090B14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp inner core + owner text clarity
    ctx.fillStyle = '#090B14';
    ctx.font = '900 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ball.owner === -1 ? '•' : `P${ball.owner + 1}`, ball.x, ball.y + 0.5);

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
