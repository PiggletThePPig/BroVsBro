// STREET BRO — Sleek Precision 1v1 Fighter (Identical Fighters, Zero Special Moves!)
// Articulated sharp silhouettes, ALWAYS-VISIBLE FISTS in fighting guard, ALL LOW HITS ARE KICKS,
// and exact 1:1 visual-to-hitbox alignment!

import { clamp, rectOverlap } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawComicBg, drawRoundBanner } from '../engine/juice.js';

const FLOOR_Y = 448;
const STAGE_L = 82;
const STAGE_R = LOGICAL_W - 82;
const GRAVITY = 0.72;
const WALK_SPD = 5.2;
const JUMP_VY = -14.8;
const MAX_HP = 100;
const ROUND_TICKS = 60 * 45;
const WINS_NEEDED = 2;

const HURT_HALF_W = 20;
const STAND_H = 102;
const CROUCH_H = 66;

// Single source of truth for move frame data & EXACT hitbox geometry!
// Notice: ALL crouching attacks (cLowKick & cSweep) are LOW KICKS!
const MOVES = {
  punch:    { kind: 'punch', startup: 4, active: 4, recover: 8,  dmg: 9,  reach: 70, yOff: -74, h: 16, kb: 6.0,  hitstun: 14, blockstun: 8,  level: 'mid' },
  kick:     { kind: 'kick',  startup: 8, active: 5, recover: 14, dmg: 15, reach: 90, yOff: -52, h: 18, kb: 11.0, hitstun: 20, blockstun: 11, level: 'mid' },
  cLowKick: { kind: 'kick',  startup: 5, active: 4, recover: 10, dmg: 8,  reach: 74, yOff: -14, h: 14, kb: 5.5,  hitstun: 14, blockstun: 8,  level: 'low' },
  cSweep:   { kind: 'kick',  startup: 8, active: 5, recover: 16, dmg: 14, reach: 94, yOff: -14, h: 14, kb: 10.5, hitstun: 21, blockstun: 12, level: 'low' },
  aPunch:   { kind: 'punch', startup: 4, active: 7, recover: 8,  dmg: 9,  reach: 62, yOff: -62, h: 18, kb: 6.0,  hitstun: 15, blockstun: 9,  level: 'high' },
  aKick:    { kind: 'kick',  startup: 6, active: 8, recover: 10, dmg: 14, reach: 78, yOff: -34, h: 20, kb: 9.0,  hitstun: 19, blockstun: 11, level: 'high' }
};

function getAttackBox(f) {
  if (!f.move) return null;
  const spec = MOVES[f.move];
  const isActive = f.moveFrame >= spec.startup && f.moveFrame < spec.startup + spec.active;
  const progress = f.moveFrame < spec.startup
    ? (f.moveFrame / spec.startup) * 0.45
    : isActive
      ? 1.0
      : Math.max(0.2, 1 - (f.moveFrame - spec.startup - spec.active) / spec.recover);
  const ext = 24 + (spec.reach - 24) * progress;
  const tipX = f.x + f.facing * ext;
  const yCenter = f.y + spec.yOff;
  const x1 = f.facing === 1 ? f.x + 14 : tipX - 8;
  const w = Math.abs(tipX - (f.x + f.facing * 14)) + 8;
  return { x: x1, y: yCenter - spec.h / 2, w, h: spec.h, tipX, yCenter, isActive, spec };
}

function makeFighter(slot) {
  return {
    slot,
    x: slot === 0 ? 290 : LOGICAL_W - 290,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    grounded: true,
    crouching: false,
    blocking: false,
    hp: MAX_HP,
    trailHp: MAX_HP,
    guard: 100,
    move: null,
    moveFrame: 0,
    moveHit: false,
    hitstun: 0,
    blockstun: 0,
    prevBits: 0
  };
}

export const streetbro = {
  id: 'streetbro',
  name: 'STREET BRO',
  command: 'CLEAN FIGHT!',
  tagline: 'Exact hitboxes, identical fighters! Standing Punch/Kick, Crouching Low Kicks, Block!',
  accent: '#FF9F1C',
  controls: [
    { keys: 'A / D', label: 'Walk (Back = Block)' },
    { keys: 'W / S', label: 'Jump / Crouch' },
    { keys: 'SPACE', label: 'Punch (Low = Quick Kick)' },
    { keys: 'SHIFT', label: 'Heavy Kick (Low = Sweep)' },
    { keys: 'E', label: 'Guard Button' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x42424242) >>> 0,
      tick: 0,
      roundTimer: ROUND_TICKS,
      round: 1,
      scores: [0, 0],
      roundPause: 0,
      roundMsg: '',
      hitstop: 0,
      winner: 0,
      winReason: '',
      fighters: [makeFighter(0), makeFighter(1)]
    };
  },

  _resetRound(s) {
    s.roundTimer = ROUND_TICKS;
    s.roundPause = 0;
    s.roundMsg = '';
    s.fighters = [makeFighter(0), makeFighter(1)];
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
          s.winReason = 'UNDISPUTED FIGHTING CHAMP!';
          events.push({ id: `sb-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'UNDISPUTED FIGHTING CHAMP!';
          events.push({ id: `sb-w2-${s.tick}`, type: 'win' });
        } else {
          s.round++;
          this._resetRound(s);
        }
      }
      return;
    }

    s.roundTimer = Math.max(0, s.roundTimer - 1);
    const inputs = [in0, in1];

    for (let i = 0; i < 2; i++) {
      const f = s.fighters[i];
      const other = s.fighters[1 - i];
      const bits = inputs[i].b;
      const prev = f.prevBits;
      f.prevBits = bits;

      if (f.trailHp > f.hp) f.trailHp = Math.max(f.hp, f.trailHp - 0.8);
      if (f.guard < 100 && !f.blocking) f.guard = Math.min(100, f.guard + 0.35);

      if (f.grounded && !f.move && f.hitstun <= 0 && f.blockstun <= 0) {
        if (Math.abs(other.x - f.x) > 4) f.facing = other.x > f.x ? 1 : -1;
      }

      const left = (bits & BTN.LEFT) !== 0;
      const right = (bits & BTN.RIGHT) !== 0;
      const upTap = justPressed(bits, prev, BTN.UP);
      const down = (bits & BTN.DOWN) !== 0;
      const punchTap = justPressed(bits, prev, BTN.ACT1);
      const kickTap = justPressed(bits, prev, BTN.ACT2);
      const guardBtn = (bits & BTN.ACT3) !== 0;
      const holdingBack = (f.facing === 1 && left && !right) || (f.facing === -1 && right && !left);

      f.blocking = false;

      if (f.hitstun > 0) {
        f.hitstun--;
        f.vx *= 0.84;
      } else if (f.blockstun > 0) {
        f.blockstun--;
        f.blocking = true;
        f.vx *= 0.82;
      } else if (f.move) {
        const spec = MOVES[f.move];
        f.moveFrame++;
        if (f.grounded) f.vx *= 0.78;
        if (f.moveFrame >= spec.startup + spec.active + spec.recover) {
          f.move = null;
          f.moveFrame = 0;
          f.moveHit = false;
        }
      } else {
        f.crouching = down && f.grounded;
        if (f.grounded && (guardBtn || holdingBack) && f.guard > 0) {
          f.blocking = true;
        }

        if (punchTap) {
          // Low hits are ALWAYS kicks!
          f.move = !f.grounded ? 'aPunch' : f.crouching ? 'cLowKick' : 'punch';
          f.moveFrame = 0;
          f.moveHit = false;
          f.blocking = false;
          events.push({ id: `sb-wp-${s.tick}-${i}`, type: 'whoosh' });
        } else if (kickTap) {
          f.move = !f.grounded ? 'aKick' : f.crouching ? 'cSweep' : 'kick';
          f.moveFrame = 0;
          f.moveHit = false;
          f.blocking = false;
          events.push({ id: `sb-wk-${s.tick}-${i}`, type: 'whoosh' });
        } else if (f.grounded) {
          if (upTap) {
            f.vy = JUMP_VY;
            f.grounded = false;
            f.crouching = false;
            f.blocking = false;
            f.vx = left && !right ? -WALK_SPD * 1.05 : right && !left ? WALK_SPD * 1.05 : 0;
            events.push({ id: `sb-jp-${s.tick}-${i}`, type: 'jump' });
          } else if (f.crouching || guardBtn) {
            f.vx *= 0.65;
          } else if (left && !right) {
            f.vx = -WALK_SPD * (holdingBack ? 0.86 : 1);
          } else if (right && !left) {
            f.vx = WALK_SPD * (holdingBack ? 0.86 : 1);
          } else {
            f.vx *= 0.68;
          }
        }
      }

      f.x = clamp(f.x + f.vx, STAGE_L, STAGE_R);
      f.vy += GRAVITY;
      f.y += f.vy;
      if (f.y >= FLOOR_Y) {
        f.y = FLOOR_Y;
        f.vy = 0;
        if (!f.grounded) {
          f.grounded = true;
          if (f.move === 'aPunch' || f.move === 'aKick') {
            f.move = null;
            f.moveFrame = 0;
          }
        }
      }
    }

    // Pushbox separation
    const f0 = s.fighters[0];
    const f1 = s.fighters[1];
    const minSep = HURT_HALF_W * 2 + 8;
    const dx = f1.x - f0.x;
    if (Math.abs(dx) < minSep && Math.abs(f0.y - f1.y) < 74) {
      const push = (minSep - Math.abs(dx)) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      f0.x = clamp(f0.x - dir * push, STAGE_L, STAGE_R);
      f1.x = clamp(f1.x + dir * push, STAGE_L, STAGE_R);
    }

    // Exact Hitbox vs Hurtbox Resolution!
    for (let i = 0; i < 2; i++) {
      const atk = s.fighters[i];
      const def = s.fighters[1 - i];
      if (!atk.move || atk.moveHit) continue;
      const box = getAttackBox(atk);
      if (!box || !box.isActive) continue;

      const defH = def.crouching ? CROUCH_H : STAND_H;
      const dxBox = def.x - HURT_HALF_W;
      const dyBox = def.y - defH;

      if (rectOverlap(box.x, box.y, box.w, box.h, dxBox, dyBox, HURT_HALF_W * 2, defH)) {
        atk.moveHit = true;
        const spec = box.spec;

        let blocked = false;
        if (def.blocking && def.grounded) {
          if (spec.level === 'mid') blocked = true;
          else if (spec.level === 'high' && !def.crouching) blocked = true;
          else if (spec.level === 'low' && def.crouching) blocked = true;
        }

        const pushDir = atk.facing;
        if (blocked) {
          def.guard = Math.max(0, def.guard - (spec.dmg >= 14 ? 22 : 12));
          if (def.guard <= 0) {
            def.hitstun = 32;
            def.blocking = false;
            def.vx = pushDir * 10;
            def.guard = 100;
            s.hitstop = 7;
            events.push({ id: `sb-gc-${s.tick}-${i}`, type: 'kick', popup: 'GUARD BREAK', x: def.x, y: def.y - 110, color: '#FFD600', shake: 8, burst: 14, ring: 30 });
          } else {
            def.blockstun = spec.blockstun;
            def.vx = pushDir * spec.kb * 0.65;
            s.hitstop = 3;
            events.push({ id: `sb-bk-${s.tick}-${i}`, type: 'block', x: box.tipX, y: box.yCenter, color: '#A5F3FC', shake: 2, burst: 6, ring: 18, grav: 0 });
          }
        } else {
          def.hp = Math.max(0, def.hp - spec.dmg);
          def.move = null;
          def.hitstun = spec.hitstun;
          def.vx = pushDir * spec.kb;
          if (!def.grounded) def.vy = -5.5;
          const isHeavy = spec.dmg >= 13;
          s.hitstop = isHeavy ? 6 : 4;
          events.push({
            id: `sb-ht-${s.tick}-${i}`,
            type: spec.kind === 'kick' ? 'kick' : 'punch',
            popup: isHeavy ? 'CLEAN!' : '',
            x: box.tipX,
            y: box.yCenter,
            color: isHeavy ? '#FFD600' : P_COLORS[i].main,
            shake: isHeavy ? 8 : 4,
            burst: isHeavy ? 14 : 8,
            ring: isHeavy ? 32 : 20
          });
        }
      }
    }

    if (f0.hp <= 0 || f1.hp <= 0 || s.roundTimer <= 0) {
      s.roundPause = 80;
      if (f0.hp <= 0 && f1.hp <= 0) {
        s.roundMsg = 'DOUBLE K.O.';
      } else if (f0.hp <= 0 || (s.roundTimer <= 0 && f1.hp > f0.hp)) {
        s.scores[1]++;
        s.roundMsg = f0.hp <= 0 ? 'K.O. · BRO 2 WINS ROUND' : 'TIME · BRO 2 WINS ROUND';
        events.push({ id: `sb-ko1-${s.tick}`, type: 'bigSlap', shake: 10, flash: 0.28 });
      } else if (f1.hp <= 0 || (s.roundTimer <= 0 && f0.hp > f1.hp)) {
        s.scores[0]++;
        s.roundMsg = f1.hp <= 0 ? 'K.O. · BRO 1 WINS ROUND' : 'TIME · BRO 1 WINS ROUND';
        events.push({ id: `sb-ko0-${s.tick}`, type: 'bigSlap', shake: 10, flash: 0.28 });
      } else {
        s.roundMsg = 'TIME DRAW';
      }
    }
  },

  botInput(s, slot) {
    const me = s.fighters[slot];
    const foe = s.fighters[1 - slot];
    let b = 0;
    const dx = foe.x - me.x;
    const dist = Math.abs(dx);

    if (foe.move && dist < 108 && (s.tick + slot) % 5 !== 0) {
      b |= BTN.ACT3;
      if (foe.move === 'cLowKick' || foe.move === 'cSweep') b |= BTN.DOWN;
      return { b, ax: 480, ay: 270 };
    }

    if (dist > 84) {
      b |= dx > 0 ? BTN.RIGHT : BTN.LEFT;
      if (dist > 140 && s.tick % 67 === 0 && me.grounded) b |= BTN.UP;
    } else if (dist < 48) {
      b |= dx > 0 ? BTN.LEFT : BTN.RIGHT;
    } else {
      const pick = (s.tick * 13 + slot * 7) % 24;
      if (pick === 0) b |= BTN.ACT1;
      else if (pick === 6) b |= BTN.ACT2;
      else if (pick === 12) b |= BTN.DOWN | BTN.ACT2;
      else if (pick === 18) b |= BTN.DOWN | BTN.ACT1;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // === GOLDEN-HOUR NEON CHINATOWN 90s ARCADE ALLEY ===
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    sky.addColorStop(0, '#2B193D');
    sky.addColorStop(0.5, '#7A2E4D');
    sky.addColorStop(1, '#D96B43');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_W, FLOOR_Y);

    // Warm brick alleyway tenement silhouettes (low-contrast warm depth!)
    const buildings = [
      [0, 120, 155, '#3A1D35'], [155, 165, 130, '#2E162B'], [285, 140, 160, '#3D2038'],
      [515, 135, 155, '#3D2038'], [670, 175, 145, '#2E162B'], [815, 115, 145, '#3A1D35']
    ];
    for (const [bx, by, bw, col] of buildings) {
      ctx.fillStyle = col;
      ctx.fillRect(bx, by, bw, FLOOR_Y - by);
      // Organic varied lit/unlit apartment windows
      for (let wy = by + 24; wy < FLOOR_Y - 70; wy += 36) {
        for (let wx = bx + 18; wx < bx + bw - 22; wx += 34) {
          const lit = ((wx * 7 + wy * 13) % 5) < 2;
          ctx.fillStyle = lit ? 'rgba(255, 220, 130, 0.28)' : 'rgba(18, 10, 22, 0.35)';
          ctx.fillRect(wx, wy, 15, 20);
        }
      }
    }
    // Rooftop water tower silhouette for urban depth
    ctx.fillStyle = '#251224';
    ctx.fillRect(202, 128, 36, 28);
    ctx.beginPath(); ctx.moveTo(198, 128); ctx.lineTo(220, 112); ctx.lineTo(242, 128); ctx.closePath(); ctx.fill();
    ctx.fillRect(208, 156, 4, 14); ctx.fillRect(228, 156, 4, 14);

    // Glowing Vertical 90s Neon Street Signs ("BRO", "DOJO", "KO")
    const signs = [
      { x: 112, y: 155, txt: 'DOJO', col: '#00F5D4' },
      { x: 822, y: 155, txt: 'RAMEN', col: '#FF5C8A' }
    ];
    for (const sg of signs) {
      ctx.fillStyle = 'rgba(18, 12, 26, 0.78)';
      ctx.strokeStyle = sg.col;
      ctx.lineWidth = 1.75;
      ctx.fillRect(sg.x, sg.y, 32, 112);
      ctx.strokeRect(sg.x, sg.y, 32, 112);
      ctx.fillStyle = sg.col;
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      for (let c = 0; c < sg.txt.length; c++) {
        ctx.fillText(sg.txt[c], sg.x + 16, sg.y + 22 + c * 20);
      }
    }

    // Overhead Lantern Cable draping across alley
    ctx.strokeStyle = 'rgba(20, 14, 24, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(80, 126);
    ctx.quadraticCurveTo(LOGICAL_W / 2, 186, LOGICAL_W - 80, 126);
    ctx.stroke();
    for (let lx = 200; lx <= 760; lx += 140) {
      const ly = 136 + Math.sin(((lx - 80) / 800) * Math.PI) * 32;
      ctx.fillStyle = '#FB923C';
      ctx.beginPath(); ctx.ellipse(lx, ly + 8, 8, 10, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Asphalt Street Sidewalk Floor
    ctx.fillStyle = '#2B2838';
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.fillStyle = '#4A4458';
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, 8);
    ctx.strokeStyle = '#181420';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, FLOOR_Y); ctx.lineTo(LOGICAL_W, FLOOR_Y); ctx.stroke();

    // Street curb cracks / spacing marks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    for (let x = 120; x <= LOGICAL_W - 120; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, FLOOR_Y + 8); ctx.lineTo(x + (x - LOGICAL_W / 2) * 0.2, LOGICAL_H); ctx.stroke();
    }

    // Draw Stylish 90s Street Fighters (actively attacking fighter renders cleanly ON TOP!)
    const fOrder = s.fighters[0].move ? [1, 0] : [0, 1];
    for (const i of fOrder) {
      this._drawPrecisionFighter(ctx, s.fighters[i], s.tick);
    }

    this._drawFightHud(ctx, s, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  },

  _drawPrecisionFighter(ctx, f, tick) {
    const dir = f.facing;
    const h = f.crouching ? CROUCH_H : STAND_H;
    const box = getAttackBox(f);
    const isPunching = box && box.spec.kind === 'punch';
    const isKicking = box && box.spec.kind === 'kick';

    const giMain = f.slot === 0 ? '#0284C7' : '#E11D48';
    const giLight = f.slot === 0 ? '#38BDF8' : '#FB7185';
    const pants = f.slot === 0 ? '#1E293B' : '#3F1D2B';
    const skin = '#FCD9B6';

    const hipY = f.y - (f.crouching ? 24 : 44);
    const shoulderY = f.y - (f.crouching ? 50 : 78);
    const headY = f.y - h + 13;
    const idleBob = f.grounded && !f.move ? Math.sin(tick * 0.15 + f.slot) * 2 : 0;
    const stride = Math.abs(f.vx) > 0.5 && f.grounded ? Math.sin(tick * 0.38) * 10 : 0;

    ctx.save();

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(f.x, FLOOR_Y + 3, 25, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // --- BACK LEG (Tapered Martial Arts Trousers + Sneaker) ---
    ctx.strokeStyle = pants;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(f.x - dir * 5, hipY);
    ctx.lineTo(f.x - dir * 13 - stride, (hipY + f.y) * 0.5);
    ctx.lineTo(f.x - dir * 16 - stride, f.y - 4);
    ctx.stroke();

    // --- FRONT LEG (or EXTENDED KICK matching EXACT hitbox!) ---
    ctx.strokeStyle = isKicking && box.isActive ? '#FFD600' : pants;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(f.x + dir * 5, hipY);
    if (isKicking) {
      ctx.lineTo((f.x + box.tipX) * 0.5, (hipY + box.yCenter) * 0.5);
      ctx.lineTo(box.tipX, box.yCenter);
    } else {
      ctx.lineTo(f.x + dir * 13 + stride, (hipY + f.y) * 0.5);
      ctx.lineTo(f.x + dir * 16 + stride, f.y - 4);
    }
    ctx.stroke();

    // Street Sneaker Cap (exact kick strike tip!)
    const footX = isKicking ? box.tipX : f.x + dir * 16 + stride;
    const footY = isKicking ? box.yCenter : f.y - 4;
    ctx.fillStyle = isKicking && box.isActive ? '#FFD600' : '#FFFFFF';
    ctx.strokeStyle = '#141016';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.ellipse(footX, footY, 9, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // --- SLEEVELESS STREET FIGHTER GI TORSO + BELT ---
    ctx.fillStyle = giMain;
    ctx.strokeStyle = '#141016';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(f.x - 15, shoulderY + idleBob);
    ctx.lineTo(f.x + 15, shoulderY + idleBob);
    ctx.lineTo(f.x + 12, hipY + 4);
    ctx.lineTo(f.x - 12, hipY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Black Belt with hanging sash end
    ctx.fillStyle = '#18181B';
    ctx.fillRect(f.x - 12, hipY - 5, 24, 6);

    // --- STYLISH HEAD + SPIKY HAIR + FLOWING HEADBAND! ---
    const hx = f.x + (f.hitstun > 0 ? -dir * 5 : 0);
    const hy = headY + idleBob;
    // Fluttering headband tails
    ctx.fillStyle = '#FFD600';
    ctx.beginPath();
    ctx.moveTo(hx - dir * 10, hy - 4);
    ctx.lineTo(hx - dir * 26, hy - 8 + Math.sin(tick * 0.25 + f.slot) * 3);
    ctx.lineTo(hx - dir * 22, hy + 1 + Math.sin(tick * 0.25 + f.slot) * 3);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = f.hitstun > 0 ? '#FFE66D' : skin;
    ctx.strokeStyle = '#141016';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.arc(hx, hy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spiky Fighter Hair
    ctx.fillStyle = f.slot === 0 ? '#1E293B' : '#451A03';
    ctx.beginPath();
    ctx.arc(hx - dir * 2, hy - 4, 12, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    // Yellow headband wrap
    ctx.fillStyle = '#FFD600';
    ctx.fillRect(hx - 12, hy - 7, 24, 4);
    // Sharp eye
    ctx.fillStyle = '#141016';
    ctx.fillRect(hx + dir * 5, hy - 2, 3, 3);

    // --- REAR GUARD ARM & ALWAYS-VISIBLE TAPED FIST ---
    const rearFistX = f.blocking ? f.x + dir * 20 : f.x + dir * 14;
    const rearFistY = f.blocking ? shoulderY + 4 : shoulderY + 14 + idleBob;
    ctx.strokeStyle = skin;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(f.x - dir * 8, shoulderY + 4 + idleBob);
    ctx.lineTo(f.x - dir * 2, shoulderY + 20 + idleBob);
    ctx.lineTo(rearFistX, rearFistY);
    ctx.stroke();
    this._drawGlovedFist(ctx, rearFistX, rearFistY, 7.5, f.blocking ? '#A5F3FC' : giLight);

    // --- LEAD ARM & ALWAYS-VISIBLE TAPED FIST (EXACT Punch Hitbox!) ---
    let leadFistX = f.blocking ? f.x + dir * 24 : f.x + dir * 25;
    let leadFistY = f.blocking ? shoulderY - 2 : shoulderY + 6 + idleBob;
    if (isPunching) {
      leadFistX = box.tipX;
      leadFistY = box.yCenter;
    }

    ctx.strokeStyle = skin;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(f.x + dir * 6, shoulderY + 4 + idleBob);
    if (isPunching) ctx.lineTo(leadFistX, leadFistY);
    else {
      ctx.lineTo(f.x + dir * 14, shoulderY + 20 + idleBob);
      ctx.lineTo(leadFistX, leadFistY);
    }
    ctx.stroke();

    // Crisp kinetic white smear on active punches & kicks!
    if (box && box.isActive) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(f.x + dir * 20, box.yCenter);
      ctx.lineTo(box.tipX, box.yCenter);
      ctx.stroke();
    }

    this._drawGlovedFist(
      ctx,
      leadFistX,
      leadFistY,
      isPunching && box.isActive ? 9.5 : 8,
      isPunching && box.isActive ? '#FFD600' : f.blocking ? '#A5F3FC' : '#FFFFFF'
    );

    if (f.blocking) {
      ctx.strokeStyle = '#A5F3FC';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(f.x + dir * 31, f.y - h + 6);
      ctx.lineTo(f.x + dir * 31, f.y - 6);
      ctx.stroke();
    }

    ctx.restore();
  },

  _drawGlovedFist(ctx, x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#090B14';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  },

  _drawFightHud(ctx, s, names) {
    const barW = 350;
    const barH = 22;
    const y = 20;

    // Timer
    ctx.fillStyle = '#0A0D18';
    ctx.strokeStyle = '#FFD600';
    ctx.lineWidth = 2;
    ctx.fillRect(LOGICAL_W / 2 - 30, 12, 60, 38);
    ctx.strokeRect(LOGICAL_W / 2 - 30, 12, 60, 38);
    ctx.fillStyle = '#FFD600';
    ctx.font = '900 24px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.ceil(s.roundTimer / 60)), LOGICAL_W / 2, 32);

    for (let i = 0; i < 2; i++) {
      const f = s.fighters[i];
      const bx = i === 0 ? LOGICAL_W / 2 - 40 - barW : LOGICAL_W / 2 + 40;

      ctx.fillStyle = '#181E34';
      ctx.fillRect(bx, y, barW, barH);

      const tw = (f.trailHp / MAX_HP) * barW;
      const hw = (f.hp / MAX_HP) * barW;
      ctx.fillStyle = '#FFD600';
      if (i === 0) ctx.fillRect(bx + (barW - tw), y, tw, barH);
      else ctx.fillRect(bx, y, tw, barH);

      ctx.fillStyle = P_COLORS[i].main;
      if (i === 0) ctx.fillRect(bx + (barW - hw), y, hw, barH);
      else ctx.fillRect(bx, y, hw, barH);

      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, y, barW, barH);

      // Guard bar right underneath HP
      const gw = (f.guard / 100) * (barW * 0.45);
      ctx.fillStyle = 'rgba(165, 243, 252, 0.7)';
      if (i === 0) ctx.fillRect(bx + barW - gw, y + barH + 3, gw, 4);
      else ctx.fillRect(bx, y + barH + 3, gw, 4);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.fillText(names[i].slice(0, 11), i === 0 ? bx : bx + barW, y + 38);

      for (let w = 0; w < WINS_NEEDED; w++) {
        const px = i === 0 ? bx + barW - 10 - w * 18 : bx + 10 + w * 18;
        ctx.fillStyle = w < s.scores[i] ? '#FFD600' : '#1E293B';
        ctx.strokeStyle = '#FFD600';
        ctx.lineWidth = 1.5;
        ctx.fillRect(px - 5, y + 33, 10, 10);
        ctx.strokeRect(px - 5, y + 33, 10, 10);
      }
    }
  }
};
