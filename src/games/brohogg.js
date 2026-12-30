// BROHOGG — Simplified 3-Screen Nidhogg with 1 Elevation Change per Side!
// Kill -> Gain GO Arrow -> Run Past -> Kill Again -> Reach Enemy Goal -> WIN!

import { clamp, nextRand } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg } from '../engine/juice.js';

const WORLD_W = 2880; // 3 screens of 960px each
const GRAVITY = 0.62;
const RUN_SPEED = 5.4;
const JUMP_VY = -12.4;

// Floor height at any world X:
// Screen 1 (center 960..1920): pit at Y=442 (1180..1700), 1 elevation step up to Y=374 on left & right!
// Screen 0 (left 0..960): lower Y=374 (480..960), 1 elevation step up to Y=306 (0..480) -> P2 Goal!
// Screen 2 (right 1920..2880): lower Y=374 (1920..2400), 1 elevation step up to Y=306 (2400..2880) -> P1 Goal!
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

function makeBro(slot, x, facing) {
  return {
    slot,
    x,
    y: getFloorY(x),
    vx: 0,
    vy: 0,
    facing,
    grounded: true,
    hasSword: true,
    stance: 1, // 1 = HIGH, 0 = LOW (crouch)
    lungeTimer: 0, // >0: active/recovery frames
    lungeTotal: 22,
    hitstun: 0,
    dead: false,
    respawnTimer: 0,
    kills: 0,
    prevBits: 0
  };
}

export const brohogg = {
  id: 'brohogg',
  name: 'BROHOGG',
  command: 'STAB & RUN!',
  tagline: 'Kill your rival, follow the GO arrow across 3 screens, reach the gate!',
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
      priority: 0, // 0 = neutral, 1 = P1 push right, 2 = P2 push left
      camX: 960, // Starts centered on Screen 1
      bros: [makeBro(0, 1270, 1), makeBro(1, 1610, -1)],
      swords: [] // { x, y, vx, vy, owner, lethal, grounded }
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

    // Step bros
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const other = s.bros[1 - i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      if (b.dead) {
        b.respawnTimer--;
        if (b.respawnTimer <= 0) {
          // Respawn ahead of opponent so defender always gets a fair clash!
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
          events.push({ id: `bh-rsp-${s.tick}-${i}`, type: 'jump', x: b.x - s.camX, y: b.y - 25, burst: 10, color: P_COLORS[i].main });
        }
        continue;
      }

      if (b.hitstun > 0) {
        b.hitstun--;
      }

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const down = (bits & BTN.DOWN) !== 0;
      const jumpTap = justPressed(bits, prev, BTN.UP);
      const act1Tap = justPressed(bits, prev, BTN.ACT1);
      const act2Tap = justPressed(bits, prev, BTN.ACT2);

      b.stance = (down && b.grounded) ? 0 : 1;

      if (b.lungeTimer > 0) {
        b.lungeTimer--;
        b.vx *= 0.86;
      } else if (b.hitstun <= 0) {
        const spd = b.hasSword ? (b.stance === 0 ? RUN_SPEED * 0.55 : RUN_SPEED) : RUN_SPEED * 1.18;
        if (left && !right) {
          b.vx = -spd;
          b.facing = -1;
        } else if (right && !left) {
          b.vx = spd;
          b.facing = 1;
        } else {
          b.vx *= 0.72;
          if (Math.abs(b.vx) < 0.2) b.vx = 0;
        }

        if (jumpTap && b.grounded) {
          b.vy = JUMP_VY;
          b.grounded = false;
          events.push({ id: `bh-jmp-${s.tick}-${i}`, type: 'jump' });
        }

        // Lunge Stab (or Unarmed Dive Kick!)
        if (act1Tap) {
          b.lungeTimer = b.hasSword ? 22 : 20;
          b.lungeTotal = b.lungeTimer;
          b.vx = b.facing * (b.hasSword ? 9.6 : 11.2);
          if (!b.hasSword && b.grounded) {
            b.vy = -5.5;
            b.grounded = false;
          }
          events.push({ id: `bh-lng-${s.tick}-${i}`, type: b.hasSword ? 'whoosh' : 'dash' });
        }

        // Throw Sword!
        if (act2Tap && b.hasSword) {
          b.hasSword = false;
          b.lungeTimer = 10;
          b.lungeTotal = 10;
          s.swords.push({
            x: b.x + b.facing * 26,
            y: b.y - (b.stance === 0 ? 22 : 42),
            vx: b.facing * 15.5,
            vy: -1.4,
            owner: i,
            lethal: true,
            grounded: false,
            rot: 0
          });
          events.push({ id: `bh-thr-${s.tick}-${i}`, type: 'whoosh' });
        }
      }

      // Apply velocity & ledge wall collision
      const prevX = b.x;
      let nextX = clamp(b.x + b.vx, 24, WORLD_W - 24);

      // Block walking straight INTO a higher step without jumping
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

      // Camera leash: cannot run off-screen WITHOUT priority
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

    // Update thrown/dropped swords
    for (let k = s.swords.length - 1; k >= 0; k--) {
      const sw = s.swords[k];
      if (!sw.grounded) {
        sw.x += sw.vx;
        sw.y += sw.vy;
        sw.vy += 0.22;
        sw.rot += sw.vx * 0.04;

        // Check hit on enemy bro
        for (let i = 0; i < 2; i++) {
          const target = s.bros[i];
          if (target.dead || (sw.owner === i && sw.lethal)) continue;
          const bodyTop = target.y - (target.stance === 0 ? 34 : 58);
          if (Math.abs(sw.x - target.x) < 22 && sw.y >= bodyTop && sw.y <= target.y) {
            if (sw.lethal) {
              // Blocked if target has sword at matching height facing the throw!
              const facingShot = (sw.vx > 0 && target.facing === -1) || (sw.vx < 0 && target.facing === 1);
              const tipY = target.y - (target.stance === 0 ? 22 : 42);
              if (target.hasSword && facingShot && Math.abs(sw.y - tipY) < 18) {
                sw.vx = -sw.vx * 0.45;
                sw.vy = -5.5;
                sw.lethal = false;
                events.push({ id: `bh-def-${s.tick}-${k}`, type: 'clang', popup: 'DEFLECT!', x: target.x - s.camX, y: tipY - 20, color: '#FFD600', shake: 6, burst: 12 });
              } else {
                this._killBro(s, i, 1 - i, events, 'SNIPED!');
                s.swords.splice(k, 1);
                break;
              }
            }
          }
        }

        const fy = getFloorY(clamp(sw.x, 10, WORLD_W - 10));
        if (sw.y >= fy - 4) {
          sw.y = fy - 4;
          sw.vx = 0;
          sw.vy = 0;
          sw.lethal = false;
          sw.grounded = true;
        }
        if (sw.x < 10 || sw.x > WORLD_W - 10) {
          s.swords.splice(k, 1);
        }
      } else {
        // Pick up dropped sword
        for (let i = 0; i < 2; i++) {
          const b = s.bros[i];
          if (!b.dead && !b.hasSword && Math.abs(b.x - sw.x) < 28 && Math.abs(b.y - sw.y) < 34) {
            b.hasSword = true;
            s.swords.splice(k, 1);
            events.push({ id: `bh-pck-${s.tick}-${i}`, type: 'click' });
            break;
          }
        }
      }
    }

    // Melee & Blade Clash checks when both alive
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    if (!b0.dead && !b1.dead) {
      const a0 = b0.lungeTimer > 8 && b0.lungeTimer <= b0.lungeTotal - 3;
      const a1 = b1.lungeTimer > 8 && b1.lungeTimer <= b1.lungeTotal - 3;
      const tipY0 = b0.y - (b0.stance === 0 ? 22 : 42);
      const tipY1 = b1.y - (b1.stance === 0 ? 22 : 42);
      const reach0 = b0.hasSword ? (a0 ? 66 : 44) : (a0 ? 38 : 0);
      const reach1 = b1.hasSword ? (a1 ? 66 : 44) : (a1 ? 38 : 0);
      const tipX0 = b0.x + b0.facing * reach0;
      const tipX1 = b1.x + b1.facing * reach1;
      const dx = Math.abs(b0.x - b1.x);

      // Blade-to-blade clash if both have swords, facing each other, same stance height, tips cross
      const facingEachOther = (b0.x < b1.x && b0.facing === 1 && b1.facing === -1) ||
                              (b1.x < b0.x && b1.facing === 1 && b0.facing === -1);
      let clashed = false;
      if (b0.hasSword && b1.hasSword && facingEachOther && Math.abs(tipY0 - tipY1) < 18 && dx < reach0 + reach1 - 6 && (a0 || a1)) {
        // Simultaneous parry/clang!
        const pushDir = b0.x < b1.x ? -1 : 1;
        b0.vx = pushDir * 7.5;
        b1.vx = -pushDir * 7.5;
        b0.hitstun = 10;
        b1.hitstun = 10;
        b0.lungeTimer = 0;
        b1.lungeTimer = 0;
        s.hitstop = 4;
        clashed = true;
        const mx = (b0.x + b1.x) * 0.5 - s.camX;
        const my = (tipY0 + tipY1) * 0.5;
        events.push({ id: `bh-clg-${s.tick}`, type: 'clang', popup: 'CLANG!', x: mx, y: my - 26, color: '#FFD600', shake: 6, burst: 14 });
      }

      if (!clashed) {
        const hit1 = this._checkMeleeHit(b0, b1, a0, tipX0, tipY0);
        const hit0 = this._checkMeleeHit(b1, b0, a1, tipX1, tipY1);

        if (hit1 && hit0) {
          // Double KO clash -> bounce apart!
          const pushDir = b0.x < b1.x ? -1 : 1;
          b0.vx = pushDir * 8;
          b1.vx = -pushDir * 8;
          b0.lungeTimer = 0;
          b1.lungeTimer = 0;
          s.hitstop = 5;
          events.push({ id: `bh-dbl-${s.tick}`, type: 'clang', popup: 'CLASH!', x: (b0.x + b1.x) * 0.5 - s.camX, y: b0.y - 60, color: '#FFF', shake: 7, burst: 16 });
        } else if (hit1) {
          if (b0.hasSword) {
            this._killBro(s, 1, 0, events, 'SKEWERED!');
          } else {
            // Disarm kick!
            b1.vx = b0.facing * 9;
            b1.vy = -5;
            b1.hitstun = 24;
            if (b1.hasSword) {
              b1.hasSword = false;
              s.swords.push({ x: b1.x, y: b1.y - 45, vx: b0.facing * 4, vy: -7, owner: -1, lethal: false, grounded: false, rot: 0 });
            }
            s.hitstop = 5;
            events.push({ id: `bh-dsm0-${s.tick}`, type: 'kick', popup: 'DISARM!', x: b1.x - s.camX, y: b1.y - 65, color: P_COLORS[0].main, shake: 8, burst: 14 });
          }
        } else if (hit0) {
          if (b1.hasSword) {
            this._killBro(s, 0, 1, events, 'SKEWERED!');
          } else {
            b0.vx = b1.facing * 9;
            b0.vy = -5;
            b0.hitstun = 24;
            if (b0.hasSword) {
              b0.hasSword = false;
              s.swords.push({ x: b0.x, y: b0.y - 45, vx: b1.facing * 4, vy: -7, owner: -1, lethal: false, grounded: false, rot: 0 });
            }
            s.hitstop = 5;
            events.push({ id: `bh-dsm1-${s.tick}`, type: 'kick', popup: 'DISARM!', x: b0.x - s.camX, y: b0.y - 65, color: P_COLORS[1].main, shake: 8, burst: 14 });
          }
        }
      }
    }

    // Update Camera smoothly following Priority player or midpoint
    let desiredCam = ((b0.x + b1.x) * 0.5) - LOGICAL_W * 0.5;
    if (s.priority === 1 && !b0.dead) {
      desiredCam = b0.x - LOGICAL_W * 0.36;
    } else if (s.priority === 2 && !b1.dead) {
      desiredCam = b1.x - LOGICAL_W * 0.64;
    }
    desiredCam = clamp(desiredCam, 0, WORLD_W - LOGICAL_W);
    s.camX += (desiredCam - s.camX) * 0.14;

    // Check Victory Gates!
    if (!b0.dead && s.priority === 1 && b0.x >= WORLD_W - 76) {
      s.winner = 1;
      s.winReason = 'BREACHED THE RIGHT GATE!';
      events.push({ id: `bh-win1-${s.tick}`, type: 'win', popup: 'BRO 1 ESCAPES!', x: LOGICAL_W - 140, y: 200, color: P_COLORS[0].main, shake: 12, burst: 30 });
    } else if (!b1.dead && s.priority === 2 && b1.x <= 76) {
      s.winner = 2;
      s.winReason = 'BREACHED THE LEFT GATE!';
      events.push({ id: `bh-win2-${s.tick}`, type: 'win', popup: 'BRO 2 ESCAPES!', x: 140, y: 200, color: P_COLORS[1].main, shake: 12, burst: 30 });
    }
  },

  _checkMeleeHit(atk, def, isActive, tipX, tipY) {
    if (!isActive) return false;
    const between = atk.facing === 1 ? (def.x >= atk.x - 4 && def.x <= tipX + 12) : (def.x <= atk.x + 4 && def.x >= tipX - 12);
    if (!between) return false;
    const bodyTop = def.y - (def.stance === 0 ? 36 : 60);
    return tipY >= bodyTop - 6 && tipY <= def.y + 4;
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
      shake: 11,
      flash: 0.35,
      flashColor: P_COLORS[killerIdx].main,
      burst: 24,
      speed: 9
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
      // Sprint toward victory gate!
      b |= goalDir === 1 ? BTN.RIGHT : BTN.LEFT;
      // Jump up ledges
      const aheadFloor = getFloorY(clamp(me.x + goalDir * 44, 10, WORLD_W - 10));
      if (aheadFloor < me.y - 10 && me.grounded) b |= BTN.UP;
    } else {
      const dx = foe.x - me.x;
      const dist = Math.abs(dx);
      if (dist > 64) {
        b |= dx > 0 ? BTN.RIGHT : BTN.LEFT;
        const aheadFloor = getFloorY(clamp(me.x + (dx > 0 ? 38 : -38), 10, WORLD_W - 10));
        if (aheadFloor < me.y - 10 && me.grounded) b |= BTN.UP;
      } else if (dist < 38) {
        b |= dx > 0 ? BTN.LEFT : BTN.RIGHT;
      }
      // Vary guard stance
      if (((s.tick >> 4) + slot) % 3 === 0) b |= BTN.DOWN;
      if (dist < 76 && s.tick % 17 === 0) b |= BTN.ACT1;
      if (dist > 140 && dist < 260 && me.hasSword && s.tick % 83 === 0 && Math.abs(foe.y - me.y) < 18) {
        b |= BTN.ACT2;
      }
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // Vibrant sunset temple backdrop
    drawComicBg(ctx, '#241538', '#2E1B47', s.tick);

    ctx.save();
    ctx.translate(-Math.round(s.camX), 0);

    // Background pillars & screen markers
    const screenNames = ['LEFT TERRACE (P2 GOAL)', 'CENTER BRIDGE', 'RIGHT TERRACE (P1 GOAL)'];
    for (let sc = 0; sc < 3; sc++) {
      const sx = sc * 960;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.font = '900 32px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(screenNames[sc], sx + 480, 145);

      if (sc > 0) {
        ctx.strokeStyle = 'rgba(255,214,0,0.35)';
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(sx, 70);
        ctx.lineTo(sx, 480);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Victory Portals at far left & far right
    this._drawGoalGate(ctx, 22, 306, P_COLORS[1].main, 'P2 WIN', s.tick);
    this._drawGoalGate(ctx, WORLD_W - 78, 306, P_COLORS[0].main, 'P1 WIN', s.tick);

    // Draw stepped stone floor geometry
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
    ctx.fillStyle = '#3B2859';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#111';
    ctx.stroke();

    // Bright comic top trim on ledges
    const segments = [
      [0, 480, 306], [480, 1180, 374], [1180, 1700, 442], [1700, 2400, 374], [2400, WORLD_W, 306]
    ];
    for (const [x1, x2, y] of segments) {
      ctx.fillStyle = '#FF9F1C';
      ctx.fillRect(x1, y, x2 - x1, 12);
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.strokeRect(x1, y, x2 - x1, 12);
    }

    // Draw dropped/flying swords
    for (const sw of s.swords) {
      ctx.save();
      ctx.translate(sw.x, sw.y);
      ctx.rotate(sw.grounded ? 0 : sw.rot);
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(24, 0);
      ctx.stroke();
      ctx.strokeStyle = '#FFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(22, 0);
      ctx.stroke();
      ctx.fillStyle = '#FFD600';
      ctx.fillRect(-14, -7, 5, 14);
      ctx.restore();
    }

    // Draw Bros
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      if (b.dead) continue;
      const c = P_COLORS[i];
      const isLow = b.stance === 0;
      const isLunging = b.lungeTimer > 8;
      const bodyH = isLow ? 22 : 34;

      ctx.save();
      ctx.translate(b.x, b.y);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      const stride = Math.abs(b.vx) > 0.5 && b.grounded ? Math.sin(s.tick * 0.45) * 10 : (isLunging ? 12 : 4);
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -18);
      ctx.lineTo(-4 - stride, -3);
      ctx.moveTo(4, -18);
      ctx.lineTo(4 + stride, -3);
      ctx.stroke();

      // Torso
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-12, -16 - bodyH, 24, bodyH, 6);
      ctx.fill();
      ctx.stroke();

      // Head
      drawBroHead(ctx, 0, -22 - bodyH, 16, i, {
        facing: b.facing,
        expr: b.hitstun > 0 ? 'hurt' : isLunging ? 'angry' : 'hype'
      });

      // Sword
      if (b.hasSword) {
        const sy = isLow ? -22 : -42;
        const len = isLunging ? 66 : 44;
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(b.facing * 8, sy);
        ctx.lineTo(b.facing * len, sy);
        ctx.stroke();

        ctx.strokeStyle = isLunging ? '#FFD600' : '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(b.facing * 10, sy);
        ctx.lineTo(b.facing * (len - 2), sy);
        ctx.stroke();

        // Guard hilt
        ctx.fillStyle = c.accent;
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2.5;
        ctx.fillRect(b.facing * 14 - 3, sy - 9, 6, 18);
        ctx.strokeRect(b.facing * 14 - 3, sy - 9, 6, 18);
      }

      ctx.restore();
    }

    ctx.restore();

    // HUD: Mini-map of 3 screens + GO ARROW!
    this._drawHud(ctx, s, names);
  },

  _drawGoalGate(ctx, x, floorY, color, label, tick) {
    ctx.save();
    const pulse = 0.75 + Math.sin(tick * 0.15) * 0.25;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.28 * pulse;
    ctx.fillRect(x, floorY - 125, 56, 125);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 5;
    ctx.strokeRect(x, floorY - 125, 56, 125);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 4, floorY - 121, 48, 117);
    ctx.fillStyle = '#FFD600';
    ctx.font = '900 13px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 28, floorY - 134);
    ctx.restore();
  },

  _drawHud(ctx, s, names) {
    // 3-screen mini bar at top
    const barW = 360;
    const bx = LOGICAL_W / 2 - barW / 2;
    const by = 14;
    ctx.save();
    ctx.fillStyle = 'rgba(12,12,24,0.86)';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, 28, 8);
    ctx.fill();
    ctx.stroke();

    // Screen dividers
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + barW / 3, by + 3);
    ctx.lineTo(bx + barW / 3, by + 25);
    ctx.moveTo(bx + (2 * barW) / 3, by + 3);
    ctx.lineTo(bx + (2 * barW) / 3, by + 25);
    ctx.stroke();

    // Goal ends
    ctx.fillStyle = P_COLORS[1].main;
    ctx.fillRect(bx + 3, by + 3, 12, 22);
    ctx.fillStyle = P_COLORS[0].main;
    ctx.fillRect(bx + barW - 15, by + 3, 12, 22);

    // Bro pips on minimap
    for (let i = 0; i < 2; i++) {
      if (s.bros[i].dead) continue;
      const px = bx + (s.bros[i].x / WORLD_W) * barW;
      ctx.fillStyle = P_COLORS[i].main;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, by + 14, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Flashing GO Arrow!
    if (s.priority !== 0 && Math.floor(s.tick / 12) % 2 === 0) {
      const pIdx = s.priority - 1;
      const txt = pIdx === 0 ? `${names[0].slice(0, 8)} GO >>>` : `<<< GO ${names[1].slice(0, 8)}`;
      ctx.font = '900 32px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#111';
      ctx.strokeText(txt, LOGICAL_W / 2, 74);
      ctx.fillStyle = P_COLORS[pIdx].main;
      ctx.fillText(txt, LOGICAL_W / 2, 74);
    } else if (s.priority === 0) {
      ctx.font = '900 18px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFD600';
      ctx.fillText('DRAW FIRST BLOOD TO UNLOCK GO ARROW!', LOGICAL_W / 2, 64);
    }
    ctx.restore();
  }
};
