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
    // === WII PLAY HAND-CRAFTED WOODEN TOYBOX DESK DIORAMA ===
    ctx.fillStyle = '#6B4423';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Warm Honey-Oak Wooden Tabletop Surface
    ctx.fillStyle = '#EBD3A7';
    ctx.fillRect(ARENA_L, ARENA_T, ARENA_R - ARENA_L, ARENA_B - ARENA_T);

    // Subtle Plank Joinery & Wood Grain Lines
    ctx.strokeStyle = 'rgba(139, 90, 43, 0.16)';
    ctx.lineWidth = 1.5;
    for (let y = ARENA_T + 56; y < ARENA_B; y += 56) {
      ctx.beginPath(); ctx.moveTo(ARENA_L, y); ctx.lineTo(ARENA_R, y); ctx.stroke();
    }

    // Wooden Drafting Ruler Border Rim with inch tick marks!
    ctx.strokeStyle = '#5C3A21';
    ctx.lineWidth = 5;
    ctx.strokeRect(ARENA_L, ARENA_T, ARENA_R - ARENA_L, ARENA_B - ARENA_T);
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.35)';
    ctx.lineWidth = 1.5;
    for (let x = ARENA_L + 24; x < ARENA_R; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, ARENA_T - 2); ctx.lineTo(x, ARENA_T - 9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, ARENA_B + 2); ctx.lineTo(x, ARENA_B + 9); ctx.stroke();
    }

    // Cute yellow wooden #2 pencil resting along top wooden border!
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#29170B';
    ctx.lineWidth = 1.5;
    ctx.fillRect(92, 52, 136, 9);
    ctx.strokeRect(92, 52, 136, 9);
    ctx.fillStyle = '#FDA4AF'; // eraser
    ctx.fillRect(80, 52, 12, 9); ctx.strokeRect(80, 52, 12, 9);
    ctx.fillStyle = '#FDE68A'; // sharpened wood cone
    ctx.beginPath(); ctx.moveTo(228, 52); ctx.lineTo(242, 56.5); ctx.lineTo(228, 61); ctx.closePath(); ctx.fill(); ctx.stroke();

    // Hand-Crafted Painted Wooden Toy Blocks with Recessed Bevels & Painted Toy Accents!
    const blocks = MAPS[s.round % MAPS.length];
    const blockColors = ['#D97706', '#059669', '#B45309', '#4F46E5', '#C2410C'];
    for (let idx = 0; idx < blocks.length; idx++) {
      const box = blocks[idx];
      const bCol = blockColors[idx % blockColors.length];
      ctx.fillStyle = 'rgba(69, 36, 12, 0.25)';
      ctx.fillRect(box.x + 6, box.y + 7, box.w, box.h);
      ctx.fillStyle = bCol;
      ctx.strokeStyle = '#29170B';
      ctx.lineWidth = 2;
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      // Recessed wooden toy panel frame
      ctx.strokeStyle = 'rgba(255, 245, 220, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(box.x + 5, box.y + 5, box.w - 10, box.h - 10);
      // Subtle painted toy chevron/dot stripe
      ctx.fillStyle = 'rgba(255, 245, 220, 0.28)';
      ctx.beginPath();
      ctx.arc(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gleaming Brass Bouncing Toy Marbles / Shells!
    for (const bl of s.bullets) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.arc(bl.x + 2, bl.y + 3, BULLET_R, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bl.bounces < 2 ? '#FACC15' : (bl.owner === 0 ? '#0284C7' : '#E11D48');
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 1.75;
      ctx.beginPath(); ctx.arc(bl.x, bl.y, BULLET_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Adorable Painted Tin/Wooden Toy Tanks!
    for (let i = 0; i < 2; i++) {
      const t = s.tanks[i];
      if (!t.alive) continue;
      const paint = i === 0 ? '#0284C7' : '#DC2626';
      const light = i === 0 ? '#38BDF8' : '#F87171';
      ctx.save();
      ctx.translate(t.x, t.y);

      if (t.reload > 0) {
        const pct = 1 - t.reload / RELOAD_TICKS;
        ctx.strokeStyle = 'rgba(41, 23, 11, 0.24)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, TANK_R + 7, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#D97706';
        ctx.beginPath(); ctx.arc(0, 0, TANK_R + 7, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke();
      } else {
        ctx.save();
        ctx.rotate(t.aimAng);
        ctx.strokeStyle = `${paint}88`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(TANK_R + 8, 0); ctx.lineTo(TANK_R + 84, 0); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Drop shadow
      ctx.fillStyle = 'rgba(41, 23, 11, 0.24)';
      ctx.beginPath(); ctx.arc(3, 4, TANK_R, 0, Math.PI * 2); ctx.fill();

      // Rubber Treads + Painted Hull
      ctx.save();
      ctx.rotate(t.bodyAng);
      ctx.fillStyle = '#27272A';
      ctx.fillRect(-16, -18, 32, 6);
      ctx.fillRect(-16, 12, 32, 6);
      ctx.fillStyle = paint;
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-15, -13, 30, 26, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = light;
      ctx.fillRect(-11, -9, 22, 6);
      ctx.restore();

      // Cute Rounded Turret & Cannon Barrel
      ctx.save();
      ctx.rotate(t.aimAng);
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 1.75;
      ctx.fillRect(5, -4, 21, 8);
      ctx.strokeRect(5, -4, 21, 8);
      ctx.fillStyle = t.reload <= 0 ? '#FDE047' : light;
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
