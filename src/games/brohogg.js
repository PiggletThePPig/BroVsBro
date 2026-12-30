// BROHOGG — Precision 3-Screen Fencing Duel (1 Elevation Change per Side)
// EXACT SWORD-POINT KILL DETECTION: Only the gleaming sword point hitting the exact body hurtbox kills!

import { clamp } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg } from '../engine/juice.js';

const WORLD_W = 2880;
const GRAVITY = 0.62;
const RUN_SPEED = 5.4;
const JUMP_VY = -12.4;

// Exact hurtbox constants (visual body matches these pixel-for-pixel!)
const BODY_HALF_W = 11;
const STAND_H = 56;
const CROUCH_H = 34;

// Exact sword lengths
const BLADE_IDLE_LEN = 48;
const BLADE_LUNGE_LEN = 72;

function getFloorY(x) {
  if (x < 480) return 306;
  if (x < 1180) return 374;
  if (x < 1700) return 442;
  if (x < 2400) return 374;
  return 306;
}

const LEDGES = [
  { x: 480, dir: -1, highY: 306, lowY: 374 },
  { x: 1180, dir: -1, highY: 374, lowY: 442 },
  { x: 1700, dir: 1, highY: 374, lowY: 442 },
  { x: 2400, dir: 1, highY: 306, lowY: 374 }
];

function getHurtbox(b) {
  const h = b.stance === 0 ? CROUCH_H : STAND_H;
  return { x1: b.x - BODY_HALF_W, x2: b.x + BODY_HALF_W, y1: b.y - h, y2: b.y, h };
}

// Single source of truth for sword hilt & exact lethal point coordinates!
function getSwordGeom(b) {
  const bladeY = b.y - (b.stance === 0 ? 19 : 39);
  let len = BLADE_IDLE_LEN;
  if (b.lungeTimer > 0) {
    // Crisp extension curve: extends fast, holds peak during active frames, retracts cleanly
    const elapsed = b.lungeTotal - b.lungeTimer;
    if (elapsed < 3) len = BLADE_IDLE_LEN + ((BLADE_LUNGE_LEN - BLADE_IDLE_LEN) * (elapsed + 1)) / 3;
    else if (elapsed <= 11) len = BLADE_LUNGE_LEN;
    else len = BLADE_IDLE_LEN + ((BLADE_LUNGE_LEN - BLADE_IDLE_LEN) * (b.lungeTimer / 10));
  }
  const hiltX = b.x + b.facing * 10;
  const tipX = hiltX + b.facing * len;
  return { hiltX, bladeY, tipX, tipY: bladeY, len };
}

function makeBro(slot, x, facing) {
  const b = {
    slot,
    x,
    y: getFloorY(x),
    vx: 0,
    vy: 0,
    facing,
    grounded: true,
    hasSword: true,
    stance: 1, // 1 = HIGH, 0 = LOW
    lungeTimer: 0,
    lungeTotal: 21,
    hitstun: 0,
    dead: false,
    respawnTimer: 0,
    kills: 0,
    prevTipX: x + facing * (10 + BLADE_IDLE_LEN),
    prevTipY: getFloorY(x) - 39,
    prevBits: 0
  };
  return b;
}

export const brohogg = {
  id: 'brohogg',
  name: 'BROHOGG',
  command: 'STAB & RUN!',
  tagline: 'Exact sword-point kills! Match blade height to clang/parry, kill, then follow the GO arrow!',
  accent: '#FFD600',
  controls: [
    { keys: 'A / D', label: 'Run' },
    { keys: 'W', label: 'Jump' },
    { keys: 'S', label: 'Low Guard' },
    { keys: 'SPACE', label: 'Lunge / Kick' },
    { keys: 'SHIFT', label: 'Throw Sword' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x13579bdf) >>> 0,
      tick: 0,
      winner: 0,
      winReason: '',
      hitstop: 0,
      priority: 0,
      camX: 960,
      bros: [makeBro(0, 1270, 1), makeBro(1, 1610, -1)],
      swords: []
    };
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.hitstop > 0) {
      s.hitstop--;
      return;
    }

    const inputs = [in0, in1];

    // Record exact previous tip positions before movement for continuous swept point detection
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      if (!b.dead && b.hasSword) {
        const g = getSwordGeom(b);
        b.prevTipX = g.tipX;
        b.prevTipY = g.tipY;
      }
    }

    // 1. Update Bros
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const other = s.bros[1 - i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      if (b.dead) {
        b.respawnTimer--;
        if (b.respawnTimer <= 0) {
          const dir = i === 0 ? -1 : 1;
          const targetX = clamp(other.x + dir * 320, 150, WORLD_W - 150);
          b.x = targetX;
          b.y = getFloorY(targetX) - 60;
          b.vx = 0;
          b.vy = 0;
          b.facing = other.x >= b.x ? 1 : -1;
          b.grounded = false;
          b.hasSword = true;
          b.stance = 1;
          b.lungeTimer = 0;
          b.hitstun = 0;
          b.dead = false;
          const g = getSwordGeom(b);
          b.prevTipX = g.tipX;
          b.prevTipY = g.tipY;
          events.push({ id: `bh-rsp-${s.tick}-${i}`, type: 'jump', x: b.x - s.camX, y: b.y - 25, burst: 8, color: P_COLORS[i].main });
        }
        continue;
      }

      if (b.hitstun > 0) b.hitstun--;

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const down = (bits & BTN.DOWN) !== 0;
      const jumpTap = justPressed(bits, prev, BTN.UP);
      const act1Tap = justPressed(bits, prev, BTN.ACT1);
      const act2Tap = justPressed(bits, prev, BTN.ACT2);

      b.stance = (down && b.grounded) ? 0 : 1;

      if (b.lungeTimer > 0) {
        b.lungeTimer--;
        b.vx *= 0.85;
      } else if (b.hitstun <= 0) {
        const spd = b.hasSword ? (b.stance === 0 ? RUN_SPEED * 0.56 : RUN_SPEED) : RUN_SPEED * 1.18;
        if (left && !right) {
          b.vx = -spd;
          b.facing = -1;
        } else if (right && !left) {
          b.vx = spd;
          b.facing = 1;
        } else {
          b.vx *= 0.7;
          if (Math.abs(b.vx) < 0.2) b.vx = 0;
        }

        if (jumpTap && b.grounded) {
          b.vy = JUMP_VY;
          b.grounded = false;
          events.push({ id: `bh-jmp-${s.tick}-${i}`, type: 'jump' });
        }

        if (act1Tap) {
          b.lungeTimer = b.hasSword ? 21 : 19;
          b.lungeTotal = b.lungeTimer;
          b.vx = b.facing * (b.hasSword ? 8.8 : 10.6);
          if (!b.hasSword && b.grounded) {
            b.vy = -5.5;
            b.grounded = false;
          }
          events.push({ id: `bh-lng-${s.tick}-${i}`, type: b.hasSword ? 'whoosh' : 'dash' });
        }

        if (act2Tap && b.hasSword) {
          const g = getSwordGeom(b);
          b.hasSword = false;
          b.lungeTimer = 10;
          b.lungeTotal = 10;
          s.swords.push({
            x: g.hiltX + b.facing * 20,
            y: g.bladeY,
            vx: b.facing * 15.2,
            vy: -0.9,
            dir: b.facing,
            owner: i,
            lethal: true,
            grounded: false
          });
          events.push({ id: `bh-thr-${s.tick}-${i}`, type: 'whoosh' });
        }
      }

      const prevX = b.x;
      let nextX = clamp(b.x + b.vx, 24, WORLD_W - 24);

      for (const ledge of LEDGES) {
        if (ledge.dir === -1 && prevX >= ledge.x && nextX < ledge.x && b.y > ledge.highY + 8) {
          nextX = ledge.x;
          b.vx = 0;
        }
        if (ledge.dir === 1 && prevX <= ledge.x && nextX > ledge.x && b.y > ledge.highY + 8) {
          nextX = ledge.x;
          b.vx = 0;
        }
      }

      const minX = s.priority === 2 ? 20 : Math.max(24, s.camX + 24);
      const maxX = s.priority === 1 ? WORLD_W - 20 : Math.min(WORLD_W - 24, s.camX + LOGICAL_W - 24);
      nextX = clamp(nextX, minX, maxX);

      b.x = nextX;
      b.vy += GRAVITY;
      b.y += b.vy;

      const floorY = getFloorY(b.x);
      if (b.y >= floorY) {
        b.y = floorY;
        b.vy = 0;
        b.grounded = true;
      } else {
        b.grounded = false;
      }
    }

    // 2. Thrown / Dropped Swords (EXACT sword point check!)
    for (let k = s.swords.length - 1; k >= 0; k--) {
      const sw = s.swords[k];
      if (!sw.grounded) {
        const oldTipX = sw.x + sw.dir * 24;
        sw.x += sw.vx;
        sw.y += sw.vy;
        sw.vy += 0.16;
        const newTipX = sw.x + sw.dir * 24;

        for (let i = 0; i < 2; i++) {
          const target = s.bros[i];
          if (target.dead || (sw.owner === i && sw.lethal)) continue;
          const hb = getHurtbox(target);
          const minTX = Math.min(oldTipX, newTipX);
          const maxTX = Math.max(oldTipX, newTipX);

          // Check blade deflection first if target's sword intercepts thrown tip
          if (sw.lethal && target.hasSword) {
            const tg = getSwordGeom(target);
            const facingShot = (sw.vx > 0 && target.facing === -1) || (sw.vx < 0 && target.facing === 1);
            const bMin = Math.min(tg.hiltX, tg.tipX);
            const bMax = Math.max(tg.hiltX, tg.tipX);
            if (facingShot && maxTX >= bMin && minTX <= bMax && Math.abs(sw.y - tg.bladeY) <= 10) {
              sw.vx = -sw.vx * 0.4;
              sw.vy = -5.5;
              sw.lethal = false;
              events.push({ id: `bh-def-${s.tick}-${k}`, type: 'clang', popup: 'PARRY!', x: newTipX - s.camX, y: sw.y - 18, color: '#FFD600', shake: 5, burst: 10, ring: 24 });
              break;
            }
          }

          if (sw.lethal && maxTX >= hb.x1 && minTX <= hb.x2 && sw.y >= hb.y1 && sw.y <= hb.y2) {
            this._killBro(s, i, 1 - i, events, 'IMPALED!');
            s.swords.splice(k, 1);
            break;
          }
        }

        const fy = getFloorY(clamp(sw.x, 10, WORLD_W - 10));
        if (sw.y >= fy - 3) {
          sw.y = fy - 3;
          sw.vx = 0;
          sw.vy = 0;
          sw.lethal = false;
          sw.grounded = true;
        }
        if (sw.x < 10 || sw.x > WORLD_W - 10) s.swords.splice(k, 1);
      } else {
        for (let i = 0; i < 2; i++) {
          const b = s.bros[i];
          if (!b.dead && !b.hasSword && Math.abs(b.x - sw.x) < 24 && Math.abs(b.y - sw.y) < 32) {
            b.hasSword = true;
            const g = getSwordGeom(b);
            b.prevTipX = g.tipX;
            b.prevTipY = g.tipY;
            s.swords.splice(k, 1);
            events.push({ id: `bh-pck-${s.tick}-${i}`, type: 'click' });
            break;
          }
        }
      }
    }

    // 3. EXACT Blade-Clash & EXACT Sword-Point Kill Resolution!
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    if (!b0.dead && !b1.dead) {
      const g0 = b0.hasSword ? getSwordGeom(b0) : null;
      const g1 = b1.hasSword ? getSwordGeom(b1) : null;
      const hb0 = getHurtbox(b0);
      const hb1 = getHurtbox(b1);

      let clashed = false;

      // Exact Blade-to-Blade Clash check FIRST (if both blades occupy same height & overlap horizontally!)
      if (g0 && g1 && Math.abs(g0.bladeY - g1.bladeY) <= 9) {
        const min0 = Math.min(g0.hiltX, g0.tipX);
        const max0 = Math.max(g0.hiltX, g0.tipX);
        const min1 = Math.min(g1.hiltX, g1.tipX);
        const max1 = Math.max(g1.hiltX, g1.tipX);
        if (max0 >= min1 && max1 >= min0) {
          const pushDir = b0.x <= b1.x ? -1 : 1;
          b0.x = clamp(b0.x + pushDir * 6, 24, WORLD_W - 24);
          b1.x = clamp(b1.x - pushDir * 6, 24, WORLD_W - 24);
          b0.vx = pushDir * 6.8;
          b1.vx = -pushDir * 6.8;
          b0.hitstun = 9;
          b1.hitstun = 9;
          b0.lungeTimer = 0;
          b1.lungeTimer = 0;
          s.hitstop = 4;
          clashed = true;
          const cx = (Math.max(min0, min1) + Math.min(max0, max1)) * 0.5;
          const cy = (g0.bladeY + g1.bladeY) * 0.5;
          events.push({ id: `bh-clg-${s.tick}`, type: 'clang', popup: 'CLANG', x: cx - s.camX, y: cy - 22, color: '#FFD600', shake: 5, burst: 10, ring: 22 });
        }
      }

      if (!clashed) {
        // EXACT SWORD POINT check: swept point segment [prevTipX .. tipX] at exact tipY against opponent's exact hurtbox!
        const p0Pierced1 = g0 ? this._pointHitsHurtbox(b0.prevTipX, g0.tipX, g0.tipY, hb1) : false;
        const p1Pierced0 = g1 ? this._pointHitsHurtbox(b1.prevTipX, g1.tipX, g1.tipY, hb0) : false;

        // Unarmed Dive-Kick Disarm check
        const kick0 = !b0.hasSword && b0.lungeTimer > 6 && Math.abs((b0.x + b0.facing * 24) - b1.x) < BODY_HALF_W + 14 && Math.abs(b0.y - b1.y) < 36;
        const kick1 = !b1.hasSword && b1.lungeTimer > 6 && Math.abs((b1.x + b1.facing * 24) - b0.x) < BODY_HALF_W + 14 && Math.abs(b1.y - b0.y) < 36;

        if (p0Pierced1 && p1Pierced0) {
          const pushDir = b0.x <= b1.x ? -1 : 1;
          b0.vx = pushDir * 7.5;
          b1.vx = -pushDir * 7.5;
          b0.lungeTimer = 0;
          b1.lungeTimer = 0;
          s.hitstop = 5;
          events.push({ id: `bh-dbl-${s.tick}`, type: 'clang', popup: 'TRADE', x: (b0.x + b1.x) * 0.5 - s.camX, y: b0.y - 54, color: '#FFF', shake: 6, burst: 12, ring: 26 });
        } else if (p0Pierced1) {
          this._killBro(s, 1, 0, events, 'PIERCED!');
        } else if (p1Pierced0) {
          this._killBro(s, 0, 1, events, 'PIERCED!');
        } else if (kick0) {
          b1.vx = b0.facing * 9;
          b1.vy = -5;
          b1.hitstun = 22;
          if (b1.hasSword) {
            b1.hasSword = false;
            s.swords.push({ x: b1.x, y: b1.y - 42, vx: b0.facing * 4, vy: -7, dir: b1.facing, owner: -1, lethal: false, grounded: false });
          }
          s.hitstop = 4;
          events.push({ id: `bh-dsm0-${s.tick}`, type: 'kick', popup: 'DISARM', x: b1.x - s.camX, y: b1.y - 60, color: P_COLORS[0].main, shake: 6, burst: 10 });
        } else if (kick1) {
          b0.vx = b1.facing * 9;
          b0.vy = -5;
          b0.hitstun = 22;
          if (b0.hasSword) {
            b0.hasSword = false;
            s.swords.push({ x: b0.x, y: b0.y - 42, vx: b1.facing * 4, vy: -7, dir: b0.facing, owner: -1, lethal: false, grounded: false });
          }
          s.hitstop = 4;
          events.push({ id: `bh-dsm1-${s.tick}`, type: 'kick', popup: 'DISARM', x: b0.x - s.camX, y: b0.y - 60, color: P_COLORS[1].main, shake: 6, burst: 10 });
        }
      }
    }

    // 4. Camera follow
    let desiredCam = ((b0.x + b1.x) * 0.5) - LOGICAL_W * 0.5;
    if (s.priority === 1 && !b0.dead) desiredCam = b0.x - LOGICAL_W * 0.36;
    else if (s.priority === 2 && !b1.dead) desiredCam = b1.x - LOGICAL_W * 0.64;
    desiredCam = clamp(desiredCam, 0, WORLD_W - LOGICAL_W);
    s.camX += (desiredCam - s.camX) * 0.15;

    // 5. Victory Gates
    if (!b0.dead && s.priority === 1 && b0.x >= WORLD_W - 74) {
      s.winner = 1;
      s.winReason = 'BREACHED THE RIGHT GATE!';
      events.push({ id: `bh-win1-${s.tick}`, type: 'win', popup: 'P1 BREACH!', x: LOGICAL_W - 140, y: 200, color: P_COLORS[0].main, shake: 9, burst: 22 });
    } else if (!b1.dead && s.priority === 2 && b1.x <= 74) {
      s.winner = 2;
      s.winReason = 'BREACHED THE LEFT GATE!';
      events.push({ id: `bh-win2-${s.tick}`, type: 'win', popup: 'P2 BREACH!', x: 140, y: 200, color: P_COLORS[1].main, shake: 9, burst: 22 });
    }
  },

  // ONLY the exact sword point (swept from prevTipX -> tipX, plus 6px lethal tip needle) touching exact body hurtbox kills!
  _pointHitsHurtbox(prevTipX, tipX, tipY, hb) {
    if (tipY < hb.y1 || tipY > hb.y2) return false;
    const lo = Math.min(prevTipX, tipX) - 3;
    const hi = Math.max(prevTipX, tipX) + 3;
    return hi >= hb.x1 && lo <= hb.x2;
  },

  _killBro(s, victimIdx, killerIdx, events, label) {
    const v = s.bros[victimIdx];
    const k = s.bros[killerIdx];
    v.dead = true;
    v.respawnTimer = 76;
    v.lungeTimer = 0;
    k.kills++;
    s.priority = killerIdx + 1;
    s.hitstop = 7;
    events.push({
      id: `bh-kil-${s.tick}-${victimIdx}`,
      type: 'stab',
      popup: label,
      x: clamp(v.x - s.camX, 80, LOGICAL_W - 80),
      y: v.y - 60,
      color: P_COLORS[killerIdx].main,
      shake: 9,
      flash: 0.25,
      flashColor: P_COLORS[killerIdx].main,
      burst: 18,
      ring: 34
    });
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const foe = s.bros[1 - slot];
    let b = 0;
    if (me.dead) return { b: 0, ax: 0, ay: 0 };

    const goalDir = slot === 0 ? 1 : -1;
    const hasPrio = s.priority === slot + 1;

    if (foe.dead || (hasPrio && ((slot === 0 && foe.x < me.x - 40) || (slot === 1 && foe.x > me.x + 40)))) {
      b |= goalDir === 1 ? BTN.RIGHT : BTN.LEFT;
      const aheadFloor = getFloorY(clamp(me.x + goalDir * 44, 10, WORLD_W - 10));
      if (aheadFloor < me.y - 10 && me.grounded) b |= BTN.UP;
    } else {
      const dx = foe.x - me.x;
      const dist = Math.abs(dx);
      if (dist > 78) {
        b |= dx > 0 ? BTN.RIGHT : BTN.LEFT;
        const aheadFloor = getFloorY(clamp(me.x + (dx > 0 ? 38 : -38), 10, WORLD_W - 10));
        if (aheadFloor < me.y - 10 && me.grounded) b |= BTN.UP;
      } else if (dist < 52) {
        b |= dx > 0 ? BTN.LEFT : BTN.RIGHT;
      }
      if (((s.tick >> 4) + slot) % 3 === 0) b |= BTN.DOWN;
      if (dist < 88 && s.tick % 17 === 0) b |= BTN.ACT1;
      if (dist > 140 && dist < 250 && me.hasSword && s.tick % 83 === 0 && Math.abs(foe.y - me.y) < 18) {
        b |= BTN.ACT2;
      }
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    drawComicBg(ctx, '#0D1020', 'rgba(255,255,255,0.035)', s.tick);

    ctx.save();
    ctx.translate(-Math.round(s.camX), 0);

    const screenNames = ['LEFT TERRACE · P2 GOAL', 'CENTER BRIDGE', 'RIGHT TERRACE · P1 GOAL'];
    for (let sc = 0; sc < 3; sc++) {
      const sx = sc * 960;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.font = '700 18px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(screenNames[sc], sx + 480, 124);

      if (sc > 0) {
        ctx.strokeStyle = 'rgba(255,214,0,0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(sx, 72);
        ctx.lineTo(sx, 480);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    this._drawGoalGate(ctx, 20, 306, P_COLORS[1].main, 'P2 WIN');
    this._drawGoalGate(ctx, WORLD_W - 74, 306, P_COLORS[0].main, 'P1 WIN');

    // Architectural stepped terrain (exact floor coordinates, sharp 2px edges!)
    ctx.beginPath();
    ctx.moveTo(0, LOGICAL_H + 20);
    ctx.lineTo(0, 306);
    ctx.lineTo(480, 306);
    ctx.lineTo(480, 374);
    ctx.lineTo(1180, 374);
    ctx.lineTo(1180, 442);
    ctx.lineTo(1700, 442);
    ctx.lineTo(1700, 374);
    ctx.lineTo(2400, 374);
    ctx.lineTo(2400, 306);
    ctx.lineTo(WORLD_W, 306);
    ctx.lineTo(WORLD_W, LOGICAL_H + 20);
    ctx.closePath();
    ctx.fillStyle = '#181E34';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#64748B';
    ctx.stroke();

    // Crisp top walking surface line
    const segments = [
      [0, 480, 306], [480, 1180, 374], [1180, 1700, 442], [1700, 2400, 374], [2400, WORLD_W, 306]
    ];
    ctx.fillStyle = '#F59E0B';
    for (const [x1, x2, y] of segments) {
      ctx.fillRect(x1, y, x2 - x1, 4);
    }

    // Thrown/dropped swords with glowing lethal point
    for (const sw of s.swords) {
      const tipX = sw.x + sw.dir * 24;
      const hiltX = sw.x - sw.dir * 24;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(hiltX, sw.y);
      ctx.lineTo(tipX, sw.y);
      ctx.stroke();
      // Exact glowing diamond point!
      if (sw.lethal) {
        this._drawSwordPoint(ctx, tipX, sw.y, sw.dir, '#FFD600');
      }
    }

    // Draw Precision Fencers (body matches exact hurtbox pixel-for-pixel!)
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      if (b.dead) continue;
      const c = P_COLORS[i];
      const hb = getHurtbox(b);

      ctx.save();
      // Exact body hurtbox silhouette
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 2;
      ctx.fillRect(hb.x1, hb.y1 + 16, BODY_HALF_W * 2, hb.h - 16);
      ctx.strokeRect(hb.x1, hb.y1 + 16, BODY_HALF_W * 2, hb.h - 16);

      // Crisp legs inside hurtbox width
      const stride = Math.abs(b.vx) > 0.5 && b.grounded ? Math.sin(s.tick * 0.45) * 7 : 4;
      ctx.strokeStyle = c.light;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(b.x - 4, b.y - 16);
      ctx.lineTo(b.x - 4 - stride, b.y);
      ctx.moveTo(b.x + 4, b.y - 16);
      ctx.lineTo(b.x + 4 + stride, b.y);
      ctx.stroke();

      // Head cleanly aligned to top of exact hurtbox
      drawBroHead(ctx, b.x, hb.y1 + 10, 10, i, { facing: b.facing, expr: b.hitstun > 0 ? 'hurt' : 'hype' });

      // Exact Precision Sword & Glowing Lethal Point!
      if (b.hasSword) {
        const g = getSwordGeom(b);
        // Hilt & guard
        ctx.strokeStyle = c.main;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(b.x + b.facing * 4, g.bladeY);
        ctx.lineTo(g.hiltX, g.bladeY);
        ctx.stroke();

        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(g.hiltX, g.bladeY - 7);
        ctx.lineTo(g.hiltX, g.bladeY + 7);
        ctx.stroke();

        // Thin razor-sharp steel blade (2px!)
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(g.hiltX, g.bladeY);
        ctx.lineTo(g.tipX, g.tipY);
        ctx.stroke();

        // Unmistakable Glowing Diamond SWORD POINT at EXACT lethal (tipX, tipY)!
        this._drawSwordPoint(ctx, g.tipX, g.tipY, b.facing, b.lungeTimer > 8 ? '#FFD600' : c.main);
      }

      ctx.restore();
    }

    ctx.restore();
    this._drawHud(ctx, s, names);
  },

  _drawSwordPoint(ctx, tx, ty, dir, color) {
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(tx + dir * 4, ty);
    ctx.lineTo(tx - dir * 5, ty - 4);
    ctx.lineTo(tx - dir * 2, ty);
    ctx.lineTo(tx - dir * 5, ty + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  },

  _drawGoalGate(ctx, x, floorY, color, label) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(x, floorY - 120, 54, 120);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, floorY - 120, 54, 120);
    ctx.fillStyle = color;
    ctx.font = '700 12px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 27, floorY - 130);
    ctx.restore();
  },

  _drawHud(ctx, s, names) {
    const barW = 360;
    const bx = LOGICAL_W / 2 - barW / 2;
    const by = 12;
    ctx.save();
    ctx.fillStyle = 'rgba(10,13,24,0.9)';
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx, by, barW, 24);
    ctx.strokeRect(bx, by, barW, 24);

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bx + barW / 3, by); ctx.lineTo(bx + barW / 3, by + 24);
    ctx.moveTo(bx + (2 * barW) / 3, by); ctx.lineTo(bx + (2 * barW) / 3, by + 24);
    ctx.stroke();

    ctx.fillStyle = P_COLORS[1].main;
    ctx.fillRect(bx + 2, by + 2, 8, 20);
    ctx.fillStyle = P_COLORS[0].main;
    ctx.fillRect(bx + barW - 10, by + 2, 8, 20);

    for (let i = 0; i < 2; i++) {
      if (s.bros[i].dead) continue;
      const px = bx + (s.bros[i].x / WORLD_W) * barW;
      ctx.fillStyle = P_COLORS[i].main;
      ctx.fillRect(px - 3, by + 4, 6, 16);
    }

    if (s.priority !== 0) {
      const pIdx = s.priority - 1;
      const txt = pIdx === 0 ? `${names[0].slice(0, 8)}  GO >>>` : `<<< GO  ${names[1].slice(0, 8)}`;
      ctx.font = '900 22px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = P_COLORS[pIdx].main;
      ctx.fillText(txt, LOGICAL_W / 2, 60);
    } else {
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('LAND A POINT-STAB TO UNLOCK GO ARROW', LOGICAL_W / 2, 54);
    }
    ctx.restore();
  }
};
