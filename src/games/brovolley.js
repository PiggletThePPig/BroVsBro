// BRO VOLLEY — Precision Arcade Volleyball with Articulated Palm-Up Bump & SPACE Forward Swipe Spike!
// Hand rests PALM-UP to cleanly bump/set the ball; press [SPACE] to SWIPE FORWARD and spike down over the net!

import { clamp, hypot, dCos, dSin } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const FLOOR_Y = 476;
const NET_X = LOGICAL_W / 2;
const NET_W = 10;
const NET_TOP = 326;
const BALL_R = 17;
const GRAVITY_P = 0.7;
const GRAVITY_B = 0.34;
const RUN_SPD = 6.6;
const JUMP_VY = -14.8;
const WINS_NEEDED = 5;

// Single source of truth for articulated hand position & orientation!
function getHandGeom(p) {
  const dir = p.slot === 0 ? 1 : -1;
  const shoulderX = p.x + dir * 6;
  const shoulderY = p.y - 48;

  if (p.swipeTimer > 0) {
    // Active forward swipe arc from high-back -> crisp forward-downward spike!
    const t = 1 - p.swipeTimer / 11; // 0..1
    const arcAng = dir === 1
      ? -1.65 + t * 2.15     // sweeps cleanly over-the-top forward & down!
      : Math.PI + 1.65 - t * 2.15;
    const reach = 42;
    const hx = shoulderX + dCos(arcAng) * reach;
    const hy = shoulderY + dSin(arcAng) * reach;
    return { shoulderX, shoulderY, hx, hy, palmAng: arcAng, isSwipe: true, hitR: 20 };
  }

  // Default PALM-UP bump posture cleanly held in front of player!
  const hx = p.x + dir * 24;
  const hy = p.y - 54;
  const palmAng = dir === 1 ? -0.18 : Math.PI + 0.18;
  return { shoulderX, shoulderY, hx, hy, palmAng, isSwipe: false, hitR: 22 };
}

function makePlayer(slot) {
  return {
    slot,
    x: slot === 0 ? 225 : LOGICAL_W - 225,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    grounded: true,
    swipeTimer: 0,
    swipeCd: 0,
    hitCd: 0,
    prevBits: 0
  };
}

export const brovolley = {
  id: 'brovolley',
  name: 'BRO VOLLEY',
  command: 'BUMP & SPIKE!',
  tagline: 'Hand stays palm-up to cleanly bump & set! Jump + press SPACE to SWIPE-SPIKE over the net!',
  accent: '#38BDF8',
  controls: [
    { keys: 'A / D', label: 'Move' },
    { keys: 'W / UP', label: 'Jump' },
    { keys: 'SPACE', label: 'Forward Swipe Spike!' }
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
      hitstop: 0,
      winner: 0,
      winReason: '',
      players: [makePlayer(0), makePlayer(1)],
      ball: { x: 245, y: 195, vx: 0, vy: 0, spiked: false }
    };
  },

  _resetServe(s, slot) {
    s.roundPause = 0;
    s.roundMsg = '';
    s.players = [makePlayer(0), makePlayer(1)];
    s.ball = { x: slot === 0 ? 245 : LOGICAL_W - 245, y: 190, vx: 0, vy: 0, spiked: false };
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
          s.winReason = 'SPIKE CHAMPION!';
          events.push({ id: `bv-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'SPIKE CHAMPION!';
          events.push({ id: `bv-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetServe(s, s.serveSlot);
        }
      }
      return;
    }

    const inputs = [in0, in1];

    // 1. Update Players & Articulated Hands
    for (let i = 0; i < 2; i++) {
      const p = s.players[i];
      const bits = inputs[i].b;
      const prev = p.prevBits;
      p.prevBits = bits;

      if (p.swipeTimer > 0) p.swipeTimer--;
      if (p.swipeCd > 0) p.swipeCd--;
      if (p.hitCd > 0) p.hitCd--;

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const jumpTap = justPressed(bits, prev, BTN.UP);
      const swipeTap = justPressed(bits, prev, BTN.ACT1);

      if (left && !right) p.vx = -RUN_SPD;
      else if (right && !left) p.vx = RUN_SPD;
      else p.vx = 0;

      if (jumpTap && p.grounded) {
        p.vy = JUMP_VY;
        p.grounded = false;
        events.push({ id: `bv-jp-${s.tick}-${i}`, type: 'jump' });
      }

      if (swipeTap && p.swipeCd <= 0) {
        p.swipeTimer = 11;
        p.swipeCd = 20;
        events.push({ id: `bv-sw-${s.tick}-${i}`, type: 'whoosh' });
      }

      const minX = i === 0 ? 28 : NET_X + NET_W / 2 + 28;
      const maxX = i === 0 ? NET_X - NET_W / 2 - 28 : LOGICAL_W - 28;
      p.x = clamp(p.x + p.vx, minX, maxX);
      p.vy += GRAVITY_P;
      p.y += p.vy;
      if (p.y >= FLOOR_Y) {
        p.y = FLOOR_Y;
        p.vy = 0;
        p.grounded = true;
      }
    }

    // 2. 3x Sub-Stepped Ball Physics
    const b = s.ball;
    let scored = 0;

    for (let sub = 0; sub < 3; sub++) {
      b.vy += GRAVITY_B / 3;
      b.x += b.vx / 3;
      b.y += b.vy / 3;

      // Walls & Ceiling
      if (b.x - BALL_R < 10) {
        b.x = 10 + BALL_R;
        b.vx = Math.abs(b.vx) * 0.92;
      } else if (b.x + BALL_R > LOGICAL_W - 10) {
        b.x = LOGICAL_W - 10 - BALL_R;
        b.vx = -Math.abs(b.vx) * 0.92;
      }
      if (b.y - BALL_R < 60) {
        b.y = 60 + BALL_R;
        b.vy = Math.abs(b.vy) * 0.85;
      }

      // Exact Net Collision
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
          b.spiked = false;
          events.push({ id: `bv-nt-${s.tick}`, type: 'puck', speed: 8 });
        }
      }

      // Hand & Body Collisions!
      for (let i = 0; i < 2; i++) {
        const p = s.players[i];
        if (p.hitCd > 0) continue;
        const dir = i === 0 ? 1 : -1;
        const hg = getHandGeom(p);

        // Priority 1: EXACT HAND CONTACT (Palm-Up Bump vs Forward Swipe Spike!)
        const hdx = b.x - hg.hx;
        const hdy = b.y - hg.hy;
        const hd = hypot(hdx, hdy);
        if (hd < hg.hitR + BALL_R) {
          p.hitCd = 8;
          if (hg.isSwipe) {
            // REAL FORWARD SWIPE SPIKE!
            const highAboveNet = b.y < NET_TOP + 26;
            b.vx = dir * (highAboveNet ? 13.8 : 11.8) + p.vx * 0.25;
            b.vy = highAboveNet ? 4.4 : -4.8;
            b.spiked = true;
            s.hitstop = highAboveNet ? 4 : 2;
            events.push({
              id: `bv-sp-${s.tick}-${i}`,
              type: 'kick',
              popup: highAboveNet ? 'SPIKE!!' : 'DRIVE!',
              x: b.x,
              y: b.y - 22,
              color: P_COLORS[i].main,
              shake: highAboveNet ? 7 : 3,
              burst: highAboveNet ? 12 : 6,
              ring: highAboveNet ? 34 : 20,
              grav: 0
            });
          } else {
            // CLEAN PALM-UP BUMP / SET!
            const offset = clamp((b.x - hg.hx) / 28, -1, 1);
            b.vx = clamp(offset * 4.5 + p.vx * 0.52 + dir * 1.4, -7.8, 7.8);
            b.vy = -12.2;
            b.y = Math.min(b.y, hg.hy - BALL_R - 2);
            b.spiked = false;
            events.push({
              id: `bv-bm-${s.tick}-${i}`,
              type: 'bounce',
              power: 0.9,
              x: hg.hx,
              y: hg.hy,
              color: P_COLORS[i].light,
              burst: 5,
              grav: 0
            });
          }
          continue;
        }

        // Fallback: Head/Body graze (gentle bump so ball never passes straight through torso)
        const bdx = b.x - p.x;
        const bdy = b.y - (p.y - 36);
        const bd = hypot(bdx, bdy);
        if (bd < 22 + BALL_R && bd > 0.001) {
          p.hitCd = 8;
          const nx = bdx / bd;
          b.vx = clamp(nx * 6.5 + p.vx * 0.4, -9, 9);
          b.vy = -10.5;
          b.spiked = false;
          events.push({ id: `bv-bd-${s.tick}-${i}`, type: 'bounce', power: 0.7 });
        }
      }

      if (b.y + BALL_R >= FLOOR_Y) {
        b.y = FLOOR_Y - BALL_R;
        scored = b.x < NET_X ? 2 : 1;
        break;
      }
    }

    if (scored !== 0) {
      s.scores[scored - 1]++;
      s.serveSlot = scored - 1;
      s.roundPause = 56;
      s.roundMsg = `POINT · BRO ${scored}`;
      events.push({
        id: `bv-pt-${s.tick}`,
        type: 'goal',
        popup: 'POINT!',
        x: b.x,
        y: FLOOR_Y - 34,
        color: P_COLORS[scored - 1].main,
        shake: 8,
        burst: 16,
        ring: 34
      });
    }
  },

  botInput(s, slot) {
    const p = s.players[slot];
    const b = s.ball;
    const isRight = slot === 1;
    const dir = isRight ? -1 : 1;
    let bits = 0;

    const onMySide = isRight ? b.x > NET_X - 24 : b.x < NET_X + 24;
    // Align hand directly under ball!
    const targetX = onMySide ? b.x - dir * 24 : (isRight ? 700 : 260);
    if (targetX < p.x - 10) bits |= BTN.LEFT;
    else if (targetX > p.x + 10) bits |= BTN.RIGHT;

    // Jump & Spike when ball is near the net at jump height!
    const nearNet = Math.abs(b.x - NET_X) < 190;
    if (onMySide && nearNet && Math.abs(b.x - (p.x + dir * 24)) < 58 && b.y < 360 && b.y > 190 && p.grounded) {
      bits |= BTN.UP;
    }
    if (!p.grounded && hypot(b.x - (p.x + dir * 32), b.y - (p.y - 54)) < 56 && p.swipeCd <= 0) {
      bits |= BTN.ACT1;
    }
    return { b: bits, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // === RETRO 70s CALIFORNIA SURF POSTCARD BEACH ===
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    sky.addColorStop(0, '#0EA5E9');
    sky.addColorStop(0.58, '#7DD3FC');
    sky.addColorStop(1, '#FEF08A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_W, FLOOR_Y);

    // Vintage 70s Striped Postcard Sun + Soft Stylized Clouds!
    ctx.save();
    ctx.beginPath(); ctx.arc(165, 148, 52, 0, Math.PI * 2); ctx.clip();
    const sunStripes = ['#FDE047', '#FACC15', '#FB923C', '#F43F5E'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = sunStripes[i];
      ctx.fillRect(110, 96 + i * 26, 115, 26);
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    for (const [cx, cy] of [[680, 128], [810, 174], [340, 112]]) {
      ctx.beginPath(); ctx.roundRect(cx - 34, cy, 68, 16, 8); ctx.fill();
      ctx.beginPath(); ctx.arc(cx - 8, cy, 14, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 12, cy - 3, 16, 0, Math.PI * 2); ctx.fill();
    }

    // Sparkling Ocean Horizon Band
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(0, 412, LOGICAL_W, 64);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (let wx = 20; wx < LOGICAL_W; wx += 90) {
      const off = Math.sin(s.tick * 0.05 + wx) * 10;
      ctx.fillRect(wx + off, 426, 36, 3);
      ctx.fillRect(wx - off + 24, 444, 24, 2);
    }

    // Swaying Retro Palm Trees framing left & right edges!
    for (const [px, lean] of [[56, 18], [LOGICAL_W - 56, -18]]) {
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(px, FLOOR_Y); ctx.quadraticCurveTo(px + lean * 0.5, 310, px + lean, 210); ctx.stroke();
      ctx.fillStyle = '#15803D';
      for (const ang of [-2.4, -1.7, -0.8, -0.2, 0.4]) {
        ctx.beginPath();
        ctx.ellipse(px + lean + Math.cos(ang) * 28, 210 + Math.sin(ang) * 18, 28, 8, ang, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Warm Golden Sand Beach Court
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, 5);

    // Bamboo Post & Woven Rope Volleyball Net!
    ctx.fillStyle = '#92400E';
    ctx.fillRect(NET_X - NET_W / 2, NET_TOP, NET_W, FLOOR_Y - NET_TOP);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    for (let ny = NET_TOP + 12; ny < FLOOR_Y; ny += 14) {
      ctx.beginPath(); ctx.moveTo(NET_X - NET_W / 2, ny); ctx.lineTo(NET_X + NET_W / 2, ny); ctx.stroke();
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 1.75;
    ctx.fillRect(NET_X - NET_W / 2 - 2, NET_TOP - 4, NET_W + 4, 8);
    ctx.strokeRect(NET_X - NET_W / 2 - 2, NET_TOP - 4, NET_W + 4, 8);

    // Sun-Kissed Beach Bros WITH Articulated Palm-Up / Swiping Hand!
    for (let i = 0; i < 2; i++) {
      const p = s.players[i];
      const dir = i === 0 ? 1 : -1;
      const hg = getHandGeom(p);
      const shorts = i === 0 ? '#0284C7' : '#E11D48';
      const skin = '#F6C296';

      ctx.save();
      // Sand shadow
      ctx.fillStyle = 'rgba(120, 53, 15, 0.24)';
      ctx.beginPath(); ctx.ellipse(p.x, FLOOR_Y + 3, 20, 4.5, 0, 0, Math.PI * 2); ctx.fill();

      // Legs
      const stride = Math.abs(p.vx) > 0.5 && p.grounded ? Math.sin(s.tick * 0.4) * 8 : 5;
      ctx.strokeStyle = skin;
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x - 5, p.y - 24); ctx.lineTo(p.x - 6 - stride, p.y - 2);
      ctx.moveTo(p.x + 5, p.y - 24); ctx.lineTo(p.x + 6 + stride, p.y - 2);
      ctx.stroke();

      // Retro Beach Tank & Boardshorts
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 1.75;
      ctx.fillRect(p.x - 11, p.y - 54, 22, 18);
      ctx.strokeRect(p.x - 11, p.y - 54, 22, 18);
      ctx.fillStyle = shorts;
      ctx.fillRect(p.x - 12, p.y - 36, 24, 14);
      ctx.strokeRect(p.x - 12, p.y - 36, 24, 14);

      // Cool Sun-Shades Beach Head!
      ctx.fillStyle = skin;
      ctx.beginPath(); ctx.arc(p.x, p.y - 66, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = i === 0 ? '#FACC15' : '#451A03';
      ctx.beginPath(); ctx.arc(p.x, p.y - 70, 12, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#18181B';
      ctx.fillRect(p.x + (dir === 1 ? 1 : -11), p.y - 69, 10, 5);

      // Golden Sunburst Swipe Arc when Spiking!
      if (hg.isSwipe) {
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(hg.shoulderX, hg.shoulderY, 42, dir === 1 ? -1.6 : Math.PI - 0.5, dir === 1 ? 0.5 : Math.PI + 1.6);
        ctx.stroke();
      }

      // Articulated Arm
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(hg.shoulderX, hg.shoulderY); ctx.lineTo(hg.hx, hg.hy); ctx.stroke();
      ctx.strokeStyle = skin;
      ctx.lineWidth = 4.5;
      ctx.stroke();

      // Clear Palm-Up Hand vs Forward-Swipe Spike Hand!
      ctx.save();
      ctx.translate(hg.hx, hg.hy);
      if (hg.isSwipe) {
        ctx.rotate(hg.palmAng + (dir === 1 ? Math.PI / 2 : -Math.PI / 2));
        ctx.fillStyle = '#FDE047';
        ctx.strokeStyle = '#1C1917';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(-16, -5, 32, 10, 4); ctx.fill(); ctx.stroke();
      } else {
        ctx.rotate(dir * -0.14);
        ctx.fillStyle = skin;
        ctx.strokeStyle = '#1C1917';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(-17, -4, 34, 8, 4); ctx.fill(); ctx.stroke();
        // Little thumb & crisp wrist band showing palm faces UP!
        ctx.fillStyle = shorts;
        ctx.fillRect(dir === 1 ? -17 : 10, -4, 7, 8);
      }
      ctx.restore();

      ctx.restore();
    }

    // Classic Colorful Panelled Beach Volleyball!
    const b = s.ball;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.x * 0.035);
    ctx.fillStyle = b.spiked ? '#FDE047' : '#FFFFFF';
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, BALL_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#E11D48';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, BALL_R - 3, -0.7, 0.7); ctx.stroke();
    ctx.strokeStyle = '#0284C7';
    ctx.beginPath(); ctx.arc(0, 0, BALL_R - 3, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke();
    ctx.restore();

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  }
};
