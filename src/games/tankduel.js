// TANK DUEL — Wii Play / Atari Combat Ricochet Tank Battle!
// Symmetrical cover layouts, 2-bounce bank-shot shells, 1-hit KO! Best of 3!

import { clamp, hypot, dAtan2, dCos, dSin, rectOverlap } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const ARENA_L = 54;
const ARENA_R = LOGICAL_W - 54;
const ARENA_T = 70;
const ARENA_B = LOGICAL_H - 36;
const TANK_R = 20;
const TANK_SPD = 3.8;
const BULLET_R = 6;
const BULLET_SPD = 8.4;
const WINS_NEEDED = 2;

// 3 symmetrical cover maps rotating each round!
const MAPS = [
  [
    { x: 280, y: 150, w: 40, h: 120 },
    { x: 640, y: 150, w: 40, h: 120 },
    { x: 280, y: 340, w: 40, h: 120 },
    { x: 640, y: 340, w: 40, h: 120 },
    { x: 455, y: 245, w: 50, h: 120 }
  ],
  [
    { x: 440, y: 130, w: 80, h: 42 },
    { x: 440, y: 425, w: 80, h: 42 },
    { x: 230, y: 255, w: 120, h: 44 },
    { x: 610, y: 255, w: 120, h: 44 }
  ],
  [
    { x: 340, y: 165, w: 280, h: 36 },
    { x: 340, y: 405, w: 280, h: 36 },
    { x: 460, y: 270, w: 40, h: 66 }
  ]
];

function makeTank(slot) {
  return {
    slot,
    x: slot === 0 ? 135 : LOGICAL_W - 135,
    y: (ARENA_T + ARENA_B) / 2,
    bodyAng: slot === 0 ? 0 : Math.PI,
    aimAng: slot === 0 ? 0 : Math.PI,
    reload: 0,
    alive: true,
    prevBits: 0
  };
}

export const tankduel = {
  id: 'tankduel',
  name: 'TANK DUEL',
  command: 'BLAST EM!',
  tagline: 'Bounce shells off walls for nasty trick shots! 1-hit KO, Best of 3!',
  accent: '#7AE582',
  controls: [
    { keys: 'WASD / ARROWS', label: 'Drive Tank' },
    { keys: 'MOUSE or MOVE', label: 'Aim Turret' },
    { keys: 'SPACE / CLICK', label: 'Fire Bouncing Shell' }
  ],
  usesPointer: true,

  init(seed) {
    return {
      rng: (seed ^ 0x33445566) >>> 0,
      tick: 0,
      round: 0,
      scores: [0, 0],
      roundPause: 0,
      roundMsg: '',
      winner: 0,
      winReason: '',
      tanks: [makeTank(0), makeTank(1)],
      bullets: [] // { x, y, vx, vy, owner, bounces, life }
    };
  },

  _resetRound(s) {
    s.roundPause = 0;
    s.roundMsg = '';
    s.tanks = [makeTank(0), makeTank(1)];
    s.bullets = [];
  },

  _circleHitsRect(cx, cy, r, box) {
    const qx = clamp(cx, box.x, box.x + box.w);
    const qy = clamp(cy, box.y, box.y + box.h);
    const dx = cx - qx;
    const dy = cy - qy;
    return dx * dx + dy * dy < r * r;
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.roundPause > 0) {
      s.roundPause--;
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'TANK COMMANDER SUPREME!';
          events.push({ id: `td-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'TANK COMMANDER SUPREME!';
          events.push({ id: `td-w2-${s.tick}`, type: 'win' });
        } else {
          s.round = (s.round + 1) % MAPS.length;
          this._resetRound(s);
        }
      }
      return;
    }

    const blocks = MAPS[s.round % MAPS.length];
    const inputs = [in0, in1];

    // 1. Update Tanks
    for (let i = 0; i < 2; i++) {
      const t = s.tanks[i];
      if (!t.alive) continue;
      const inp = inputs[i];
      const bits = inp.b;
      const prev = t.prevBits;
      t.prevBits = bits;
      if (t.reload > 0) t.reload--;

      let ix = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
      let iy = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);
      if (ix !== 0 || iy !== 0) {
        const len = hypot(ix, iy);
        const mx = (ix / len) * TANK_SPD;
        const my = (iy / len) * TANK_SPD;
        t.bodyAng = dAtan2(iy, ix);
        if ((bits & BTN.AIM) === 0) t.aimAng = t.bodyAng;

        // Slide X then Y against cover blocks
        const tryX = clamp(t.x + mx, ARENA_L + TANK_R, ARENA_R - TANK_R);
        let blockedX = false;
        for (const box of blocks) if (this._circleHitsRect(tryX, t.y, TANK_R, box)) blockedX = true;
        if (!blockedX) t.x = tryX;

        const tryY = clamp(t.y + my, ARENA_T + TANK_R, ARENA_B - TANK_R);
        let blockedY = false;
        for (const box of blocks) if (this._circleHitsRect(t.x, tryY, TANK_R, box)) blockedY = true;
        if (!blockedY) t.y = tryY;
      }

      // Mouse pointer aim
      if ((bits & BTN.AIM) !== 0) {
        const dx = inp.ax - t.x;
        const dy = inp.ay - t.y;
        if (dx * dx + dy * dy > 16) {
          t.aimAng = dAtan2(dy, dx);
        }
      }

      // Shoot shell!
      const liveOwn = s.bullets.filter((bl) => bl.owner === i).length;
      if (justPressed(bits, prev, BTN.ACT1) && t.reload <= 0 && liveOwn < 3) {
        t.reload = 24;
        const bx = t.x + dCos(t.aimAng) * (TANK_R + 9);
        const by = t.y + dSin(t.aimAng) * (TANK_R + 9);
        s.bullets.push({
          x: bx,
          y: by,
          vx: dCos(t.aimAng) * BULLET_SPD,
          vy: dSin(t.aimAng) * BULLET_SPD,
          owner: i,
          bounces: 2,
          life: 240
        });
        events.push({ id: `td-sh-${s.tick}-${i}`, type: 'punch', x: bx, y: by, burst: 6, color: '#FFD600', grav: 0 });
      }
    }

    // 2. Update Bouncing Shells (2x sub-stepped)
    let dead0 = false;
    let dead1 = false;

    for (let k = s.bullets.length - 1; k >= 0; k--) {
      const bl = s.bullets[k];
      bl.life--;
      if (bl.life <= 0) {
        s.bullets.splice(k, 1);
        continue;
      }

      let destroy = false;
      for (let sub = 0; sub < 2; sub++) {
        const nx = bl.x + bl.vx * 0.5;
        const ny = bl.y + bl.vy * 0.5;

        let hitX = nx - BULLET_R < ARENA_L || nx + BULLET_R > ARENA_R;
        let hitY = ny - BULLET_R < ARENA_T || ny + BULLET_R > ARENA_B;

        for (const box of blocks) {
          if (this._circleHitsRect(nx, bl.y, BULLET_R, box)) hitX = true;
          if (this._circleHitsRect(bl.x, ny, BULLET_R, box)) hitY = true;
        }

        if (hitX || hitY) {
          if (bl.bounces > 0) {
            if (hitX) bl.vx = -bl.vx;
            if (hitY) bl.vy = -bl.vy;
            bl.bounces--;
            events.push({ id: `td-bc-${s.tick}-${k}`, type: 'puck', speed: 12, x: bl.x, y: bl.y, burst: 6, color: '#FFD600', grav: 0 });
          } else {
            destroy = true;
            events.push({ id: `td-pop-${s.tick}-${k}`, type: 'block', x: bl.x, y: bl.y, burst: 8, color: '#FF9F1C', grav: 0 });
            break;
          }
        } else {
          bl.x = nx;
          bl.y = ny;
        }

        // Check tank hits (own bullets only hurt self after 1 bounce!)
        for (let i = 0; i < 2; i++) {
          const t = s.tanks[i];
          if (!t.alive) continue;
          if (bl.owner === i && bl.bounces === 2) continue;
          if (hypot(bl.x - t.x, bl.y - t.y) < TANK_R + BULLET_R) {
            t.alive = false;
            destroy = true;
            if (i === 0) dead0 = true;
            else dead1 = true;
            events.push({
              id: `td-exp-${s.tick}-${i}`,
              type: 'boom',
              popup: 'KA-BOOM!!',
              x: t.x,
              y: t.y - 24,
              color: P_COLORS[1 - i].main,
              scale: 1.25,
              shake: 14,
              flash: 0.35,
              burst: 30,
              speed: 9,
              grav: 0
            });
            break;
          }
        }
        if (destroy) break;
      }

      if (destroy) s.bullets.splice(k, 1);
    }

    if (dead0 || dead1) {
      s.roundPause = 74;
      if (dead0 && dead1) {
        s.roundMsg = 'MUTUAL DESTRUCTION! REPLAY!';
      } else if (dead0) {
        s.scores[1]++;
        s.roundMsg = 'BRO 2 BLOWS UP BRO 1!';
      } else {
        s.scores[0]++;
        s.roundMsg = 'BRO 1 BLOWS UP BRO 2!';
      }
    }
  },

  botInput(s, slot) {
    const me = s.tanks[slot];
    const foe = s.tanks[1 - slot];
    let b = BTN.AIM;
    const ax = Math.round(foe.x);
    const ay = Math.round(foe.y);

    // Strafe around cover while aiming at opponent
    const phase = Math.floor(s.tick / 50) % 4;
    if (phase === 0) b |= BTN.UP;
    else if (phase === 1) b |= slot === 1 ? BTN.LEFT : BTN.RIGHT;
    else if (phase === 2) b |= BTN.DOWN;
    else b |= slot === 1 ? BTN.RIGHT : BTN.LEFT;

    if (me.reload <= 0 && s.tick % 29 === 0) b |= BTN.ACT1;
    return { b, ax, ay };
  },

  render(ctx, s, _localSlot, names) {
    ctx.fillStyle = '#2B241B';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Tabletop plywood floor
    ctx.fillStyle = '#E8CFA8';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 8;
    ctx.fillRect(ARENA_L, ARENA_T, ARENA_R - ARENA_L, ARENA_B - ARENA_T);
    ctx.strokeRect(ARENA_L, ARENA_T, ARENA_R - ARENA_L, ARENA_B - ARENA_T);

    // Subtle grid
    ctx.strokeStyle = 'rgba(120, 88, 52, 0.14)';
    ctx.lineWidth = 2;
    for (let x = ARENA_L + 48; x < ARENA_R; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, ARENA_T); ctx.lineTo(x, ARENA_B); ctx.stroke();
    }
    for (let y = ARENA_T + 48; y < ARENA_B; y += 48) {
      ctx.beginPath(); ctx.moveTo(ARENA_L, y); ctx.lineTo(ARENA_R, y); ctx.stroke();
    }

    // Cover blocks
    const blocks = MAPS[s.round % MAPS.length];
    for (const box of blocks) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(box.x + 6, box.y + 6, box.w, box.h);
      ctx.fillStyle = '#8D5B4C';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.fillStyle = '#A66F5E';
      ctx.fillRect(box.x + 5, box.y + 5, box.w - 10, box.h - 10);
    }

    // Shells
    for (const bl of s.bullets) {
      ctx.fillStyle = bl.bounces < 2 ? '#FFD600' : P_COLORS[bl.owner].main;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bl.x, bl.y, BULLET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Tanks
    for (let i = 0; i < 2; i++) {
      const t = s.tanks[i];
      if (!t.alive) continue;
      const c = P_COLORS[i];
      ctx.save();
      ctx.translate(t.x, t.y);

      // Tank hull
      ctx.save();
      ctx.rotate(t.bodyAng);
      ctx.fillStyle = '#222';
      ctx.fillRect(-20, -22, 40, 8);
      ctx.fillRect(-20, 14, 40, 8);
      ctx.fillStyle = c.main;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-18, -16, 36, 32, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Turret + Barrel
      ctx.save();
      ctx.rotate(t.aimAng);
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.fillRect(4, -5, 24, 10);
      ctx.strokeRect(4, -5, 24, 10);
      ctx.fillStyle = c.accent;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
