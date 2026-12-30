// SMASH BALL — Lethal League-Inspired Accelerating Ricochet Bat Duel!
// Hit the ball to claim it and launch it faster & faster with huge hitstop! Don't get hit by rival's ball!

import { clamp, hypot } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const CAGE_L = 52;
const CAGE_R = LOGICAL_W - 52;
const CAGE_T = 72;
const CAGE_B = LOGICAL_H - 44;
const GRAVITY = 0.65;
const RUN_SPD = 6.0;
const JUMP_VY = -13.6;
const BALL_R = 19;
const WINS_NEEDED = 2;

function makeBatter(slot) {
  return {
    slot,
    x: slot === 0 ? 190 : LOGICAL_W - 190,
    y: CAGE_B,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    grounded: true,
    swingTimer: 0,
    swingCooldown: 0,
    swingType: 'smash', // smash | bunt
    swingUsed: false,
    prevBits: 0
  };
}

export const smashball = {
  id: 'smashball',
  name: 'SMASH BALL',
  command: 'SMASH IT!',
  tagline: 'Bat the ball to accelerate it to Mach 10! Hit your rival with YOUR colored ball!',
  accent: '#FF2E93',
  controls: [
    { keys: 'A / D / W', label: 'Move & Jump' },
    { keys: 'SPACE', label: 'Power Smash (Aim w/ Keys!)' },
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
      ball: { x: LOGICAL_W / 2, y: 240, vx: 0, vy: 2.2, owner: -1, speed: 6, rallies: 0 },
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

    // 1. Update Batters
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      if (b.swingTimer > 0) b.swingTimer--;
      if (b.swingCooldown > 0) b.swingCooldown--;

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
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

      if (upTap && b.grounded) {
        b.vy = JUMP_VY;
        b.grounded = false;
        events.push({ id: `smb-jp-${s.tick}-${i}`, type: 'jump' });
      }

      if ((smashTap || buntTap) && b.swingCooldown <= 0) {
        b.swingTimer = 11;
        b.swingCooldown = 20;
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

      // Check Bat-Hits-Ball! (generous satisfying swing hitbox!)
      if (b.swingTimer > 2 && !b.swingUsed) {
        const sx = b.x + b.facing * 26;
        const sy = b.y - 36;
        if (hypot(ball.x - sx, ball.y - sy) < 64) {
          b.swingUsed = true;
          ball.owner = i;

          if (b.swingType === 'bunt') {
            ball.speed = Math.max(6, ball.speed * 0.65);
            ball.vx = b.facing * 3.2;
            ball.vy = -8.5;
            s.hitstop = 4;
            events.push({
              id: `smb-bn-${s.tick}-${i}`,
              type: 'bounce',
              popup: 'BUNT!',
              x: ball.x,
              y: ball.y - 26,
              color: P_COLORS[i].light,
              shake: 4,
              burst: 10
            });
          } else {
            ball.rallies++;
            ball.speed = Math.min(24, ball.speed === 6 ? 10.5 : ball.speed * 1.2);
            // Aim direction from held keys, default toward opponent!
            let ax = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
            let ay = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);
            if (ax === 0 && ay === 0) {
              ax = i === 0 ? 1 : -1;
              ay = -0.2;
            }
            const len = hypot(ax, ay) || 1;
            ball.vx = (ax / len) * ball.speed;
            ball.vy = (ay / len) * ball.speed;
            s.hitstop = Math.min(16, 4 + Math.floor(ball.speed * 0.5));
            events.push({
              id: `smb-sm-${s.tick}-${i}`,
              type: ball.speed > 15 ? 'bigSlap' : 'kick',
              popup: ball.speed > 18 ? 'MACH 10!!' : ball.speed > 13 ? 'SMASH!!' : 'CRACK!',
              x: ball.x,
              y: ball.y - 28,
              color: P_COLORS[i].main,
              scale: ball.speed > 16 ? 1.3 : 1.0,
              shake: Math.min(16, 5 + ball.speed * 0.5),
              flash: ball.speed > 16 ? 0.35 : 0.15,
              flashColor: P_COLORS[i].main,
              burst: Math.min(32, 12 + Math.floor(ball.speed)),
              grav: 0
            });
          }
        }
      }
    }

    // 2. Sub-stepped Ball Movement & Wall Ricochets
    const SUBS = 4;
    const dt = 1 / SUBS;
    let koVictim = -1;

    for (let k = 0; k < SUBS; k++) {
      // Neutral/bunted slow ball has light gravity; smashed ball flies laser-straight!
      if (ball.owner === -1 || hypot(ball.vx, ball.vy) < 9.5) {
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

      // Check lethal hit on opponent! (Only when owned by other bro & victim isn't actively swinging a counter!)
      if (ball.owner !== -1) {
        const victim = s.bros[1 - ball.owner];
        if (victim.swingTimer <= 2) {
          const dist = hypot(ball.x - victim.x, ball.y - (victim.y - 34));
          if (dist < BALL_R + 22) {
            koVictim = 1 - ball.owner;
            break;
          }
        }
      }
    }

    s.trail.push([Math.round(ball.x), Math.round(ball.y), ball.owner]);
    if (s.trail.length > 10) s.trail.shift();

    if (koVictim !== -1) {
      const killer = 1 - koVictim;
      s.scores[killer]++;
      s.roundPause = 72;
      s.roundMsg = `K.O.! BRO ${killer + 1} SCORES!`;
      events.push({
        id: `smb-ko-${s.tick}`,
        type: 'boom',
        popup: 'OBLITERATED!!',
        x: s.bros[koVictim].x,
        y: s.bros[koVictim].y - 50,
        color: P_COLORS[killer].main,
        scale: 1.35,
        shake: 16,
        flash: 0.45,
        flashColor: '#FFFFFF',
        burst: 36,
        speed: 11
      });
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const ball = s.ball;
    let b = 0;
    const dx = ball.x - me.x;
    const dy = ball.y - (me.y - 36);
    if (dx < -20) b |= BTN.LEFT;
    else if (dx > 20) b |= BTN.RIGHT;
    if (dy < -42 && Math.abs(dx) < 120 && me.grounded) b |= BTN.UP;

    if (hypot(dx, dy) < 74 && me.swingCooldown <= 0 && (ball.owner !== slot || s.tick % 19 === 0)) {
      b |= BTN.ACT1;
      // Aim toward opponent!
      const foe = s.bros[1 - slot];
      if (foe.x > me.x) b |= BTN.RIGHT; else b |= BTN.LEFT;
      if (((s.tick >> 3) + slot) % 2 === 0) b |= BTN.DOWN; else b |= BTN.UP;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    drawComicBg(ctx, '#16112B', '#21193F', s.tick);

    // Steel Neon Cage
    ctx.fillStyle = '#0D0B1A';
    ctx.strokeStyle = '#FF2E93';
    ctx.lineWidth = 6;
    ctx.fillRect(CAGE_L, CAGE_T, CAGE_R - CAGE_L, CAGE_B - CAGE_T);
    ctx.strokeRect(CAGE_L, CAGE_T, CAGE_R - CAGE_L, CAGE_B - CAGE_T);

    // Cage grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (let x = CAGE_L + 60; x < CAGE_R; x += 60) {
      ctx.beginPath(); ctx.moveTo(x, CAGE_T); ctx.lineTo(x, CAGE_B); ctx.stroke();
    }
    for (let y = CAGE_T + 60; y < CAGE_B; y += 60) {
      ctx.beginPath(); ctx.moveTo(CAGE_L, y); ctx.lineTo(CAGE_R, y); ctx.stroke();
    }

    // Ball Speed Meter in center BG
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.font = '900 84px "Impact", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`SPD ${Math.round(s.ball.speed * 10)}`, LOGICAL_W / 2, 275);
    ctx.restore();

    // Draw Batters
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const c = P_COLORS[i];
      ctx.save();
      ctx.translate(b.x, b.y);

      // Swing arc!
      if (b.swingTimer > 2) {
        ctx.fillStyle = b.swingType === 'bunt' ? 'rgba(255,255,255,0.35)' : c.main;
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc(b.facing * 24, -36, 54, b.facing === 1 ? -1.4 : Math.PI - 1.4, b.facing === 1 ? 1.4 : Math.PI + 1.4);
        ctx.lineTo(b.facing * 12, -36);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Body
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-16, -44, 32, 42, 8);
      ctx.fill();
      ctx.stroke();

      drawBroHead(ctx, 0, -56, 18, i, { facing: b.facing, expr: b.swingTimer > 0 ? 'angry' : 'hype' });

      // Bat!
      const batAng = b.swingTimer > 2 ? b.facing * 1.1 : -b.facing * 0.9;
      ctx.save();
      ctx.translate(b.facing * 10, -34);
      ctx.rotate(batAng);
      ctx.fillStyle = '#FFD600';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-5, -48, 10, 48, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    // Ball Trail
    for (let i = 0; i < s.trail.length; i++) {
      const [tx, ty, own] = s.trail[i];
      const col = own === -1 ? '#FFFFFF' : P_COLORS[own].main;
      ctx.save();
      ctx.globalAlpha = ((i + 1) / s.trail.length) * 0.42;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(tx, ty, BALL_R * (0.45 + 0.55 * ((i + 1) / s.trail.length)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Live Ball
    const ball = s.ball;
    const bCol = ball.owner === -1 ? '#FFFFFF' : P_COLORS[ball.owner].main;
    ctx.fillStyle = bCol;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFD600';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R * 0.45, 0, Math.PI * 2);
    ctx.fill();

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
