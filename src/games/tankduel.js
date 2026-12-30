// TANK DUEL — Tactical Ricochet Tank Shootout!
// Slower deliberate reload (~1.2s) & max 2 live shells -> pick your bank shots carefully!

import { clamp, hypot, dAtan2, dCos, dSin } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const ARENA_L = 54;
const ARENA_R = LOGICAL_W - 54;
const ARENA_T = 68;
const ARENA_B = LOGICAL_H - 34;
const TANK_R = 18;
const TANK_SPD = 3.6;
const BULLET_R = 5;
const BULLET_SPD = 8.4;
const RELOAD_TICKS = 74; // ~1.23 seconds -> deliberate tactical shots, not spam!
const MAX_SHELLS = 2;
const WINS_NEEDED = 2;

const MAPS = [
  [
    { x: 280, y: 148, w: 38, h: 120 },
    { x: 642, y: 148, w: 38, h: 120 },
    { x: 280, y: 338, w: 38, h: 120 },
    { x: 642, y: 338, w: 38, h: 120 },
    { x: 458, y: 244, w: 44, h: 120 }
  ],
  [
    { x: 440, y: 128, w: 80, h: 40 },
    { x: 440, y: 426, w: 80, h: 40 },
    { x: 230, y: 256, w: 120, h: 40 },
    { x: 610, y: 256, w: 120, h: 40 }
  ],
  [
    { x: 340, y: 164, w: 280, h: 34 },
    { x: 340, y: 406, w: 280, h: 34 },
    { x: 462, y: 270, w: 36, h: 66 }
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
  command: 'PICK YOUR SHOT!',
  tagline: 'Deliberate tactical ricochets! Slow reload — bounce shells off cover for 1-hit KOs!',
  accent: '#7AE582',
  controls: [
    { keys: 'WASD / ARROWS', label: 'Drive Tank' },
    { keys: 'MOUSE or MOVE', label: 'Aim Turret' },
    { keys: 'SPACE / CLICK', label: 'Fire Shell (1.2s Reload)' }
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
      bullets: []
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
          s.winReason = 'TACTICAL TANK COMMANDER!';
          events.push({ id: `td-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'TACTICAL TANK COMMANDER!';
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

    for (let i = 0; i < 2; i++) {
      const t = s.tanks[i];
      if (!t.alive) continue;
      const inp = inputs[i];
      const bits = inp.b;
      const prev = t.prevBits;
      t.prevBits = bits;
      if (t.reload > 0) t.reload--;

      const ix = ((bits & BTN.RIGHT) ? 1 : 0) - ((bits & BTN.LEFT) ? 1 : 0);
      const iy = ((bits & BTN.DOWN) ? 1 : 0) - ((bits & BTN.UP) ? 1 : 0);
      if (ix !== 0 || iy !== 0) {
        const len = hypot(ix, iy);
        const mx = (ix / len) * TANK_SPD;
        const my = (iy / len) * TANK_SPD;
        t.bodyAng = dAtan2(iy, ix);
        if ((bits & BTN.AIM) === 0) t.aimAng = t.bodyAng;

        const tryX = clamp(t.x + mx, ARENA_L + TANK_R, ARENA_R - TANK_R);
        let blockedX = false;
        for (const box of blocks) if (this._circleHitsRect(tryX, t.y, TANK_R, box)) blockedX = true;
        if (!blockedX) t.x = tryX;

        const tryY = clamp(t.y + my, ARENA_T + TANK_R, ARENA_B - TANK_R);
        let blockedY = false;
        for (const box of blocks) if (this._circleHitsRect(t.x, tryY, TANK_R, box)) blockedY = true;
        if (!blockedY) t.y = tryY;
      }

      if ((bits & BTN.AIM) !== 0) {
        const dx = inp.ax - t.x;
        const dy = inp.ay - t.y;
        if (dx * dx + dy * dy > 16) t.aimAng = dAtan2(dy, dx);
      }

      const liveOwn = s.bullets.filter((bl) => bl.owner === i).length;
      if (justPressed(bits, prev, BTN.ACT1) && t.reload <= 0 && liveOwn < MAX_SHELLS) {
        t.reload = RELOAD_TICKS;
        const bx = t.x + dCos(t.aimAng) * (TANK_R + 9);
        const by = t.y + dSin(t.aimAng) * (TANK_R + 9);
        s.bullets.push({
          x: bx,
          y: by,
          vx: dCos(t.aimAng) * BULLET_SPD,
          vy: dSin(t.aimAng) * BULLET_SPD,
          owner: i,
          bounces: 2,
          life: 250
        });
        events.push({ id: `td-sh-${s.tick}-${i}`, type: 'punch', x: bx, y: by, burst: 5, color: '#FFD600', grav: 0 });
      }
    }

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
            events.push({ id: `td-bc-${s.tick}-${k}`, type: 'puck', speed: 12, x: bl.x, y: bl.y, burst: 5, color: '#FFD600', grav: 0 });
          } else {
            destroy = true;
            events.push({ id: `td-pop-${s.tick}-${k}`, type: 'block', x: bl.x, y: bl.y, burst: 6, color: '#FF9F1C', grav: 0 });
            break;
          }
        } else {
          bl.x = nx;
          bl.y = ny;
        }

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
              popup: 'DIRECT HIT!',
              x: t.x,
              y: t.y - 22,
              color: P_COLORS[1 - i].main,
              shake: 10,
              flash: 0.24,
              burst: 20,
              ring: 42,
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
      s.roundPause = 70;
      if (dead0 && dead1) s.roundMsg = 'MUTUAL DESTRUCTION · REPLAY';
      else if (dead0) { s.scores[1]++; s.roundMsg = 'BRO 2 DESTROYS BRO 1'; }
      else { s.scores[0]++; s.roundMsg = 'BRO 1 DESTROYS BRO 2'; }
    }
  },

  botInput(s, slot) {
    const me = s.tanks[slot];
    const foe = s.tanks[1 - slot];
    let b = BTN.AIM;
    const ax = Math.round(foe.x);
    const ay = Math.round(foe.y);

    const phase = Math.floor(s.tick / 50) % 4;
    if (phase === 0) b |= BTN.UP;
    else if (phase === 1) b |= slot === 1 ? BTN.LEFT : BTN.RIGHT;
    else if (phase === 2) b |= BTN.DOWN;
    else b |= slot === 1 ? BTN.RIGHT : BTN.LEFT;

    if (me.reload <= 0 && s.tick % 37 === 0) b |= BTN.ACT1;
    return { b, ax, ay };
  },

  render(ctx, s, _localSlot, names) {
    ctx.fillStyle = '#0B0F1A';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Clean Blueprint Tactical Arena
    ctx.fillStyle = '#131A2B';
    ctx.fillRect(ARENA_L, ARENA_T, ARENA_R - ARENA_L, ARENA_B - ARENA_T);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.strokeRect(ARENA_L, ARENA_T, ARENA_R - ARENA_L, ARENA_B - ARENA_T);

    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let x = ARENA_L + 40; x < ARENA_R; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, ARENA_T); ctx.lineTo(x, ARENA_B); ctx.stroke();
    }
    for (let y = ARENA_T + 40; y < ARENA_B; y += 40) {
      ctx.beginPath(); ctx.moveTo(ARENA_L, y); ctx.lineTo(ARENA_R, y); ctx.stroke();
    }

    // Exact Architectural Cover Blocks
    const blocks = MAPS[s.round % MAPS.length];
    for (const box of blocks) {
      ctx.fillStyle = '#26324A';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.strokeRect(box.x, box.y, box.w, box.h);
    }

    // Shells
    for (const bl of s.bullets) {
      ctx.fillStyle = bl.bounces < 2 ? '#FFD600' : P_COLORS[bl.owner].main;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bl.x, bl.y, BULLET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Precision Tanks
    for (let i = 0; i < 2; i++) {
      const t = s.tanks[i];
      if (!t.alive) continue;
      const c = P_COLORS[i];
      ctx.save();
      ctx.translate(t.x, t.y);

      // Reload ring around exact tank boundary!
      if (t.reload > 0) {
        const pct = 1 - t.reload / RELOAD_TICKS;
        ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, TANK_R + 6, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#FFD600';
        ctx.beginPath(); ctx.arc(0, 0, TANK_R + 6, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke();
      } else {
        // Subtle dotted aim sightline when loaded & ready!
        ctx.save();
        ctx.rotate(t.aimAng);
        ctx.strokeStyle = `${c.main}66`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.moveTo(TANK_R + 8, 0);
        ctx.lineTo(TANK_R + 82, 0);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Hull matching exact collision circle TANK_R
      ctx.save();
      ctx.rotate(t.bodyAng);
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 2;
      ctx.fillRect(-15, -14, 30, 28);
      ctx.strokeRect(-15, -14, 30, 28);
      ctx.restore();

      // Turret & Barrel
      ctx.save();
      ctx.rotate(t.aimAng);
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#090B14';
      ctx.lineWidth = 1.5;
      ctx.fillRect(4, -3.5, 22, 7);
      ctx.strokeRect(4, -3.5, 22, 7);
      ctx.fillStyle = t.reload <= 0 ? c.main : '#475569';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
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
