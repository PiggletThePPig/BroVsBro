// STREET BRO — Simple, Crisp, Fair 1v1 Fighting Game (Identical Fighters, NO Special Moves!)
// Punch (fast jab), Kick (long heavy / low sweep / jump kick), Block (hold Back or E)!

import { clamp, rectOverlap } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawRoundBanner } from '../engine/juice.js';

const FLOOR_Y = 446;
const STAGE_L = 78;
const STAGE_R = LOGICAL_W - 78;
const GRAVITY = 0.72;
const WALK_SPD = 5.2;
const JUMP_VY = -14.8;
const MAX_HP = 100;
const ROUND_TICKS = 60 * 45;
const WINS_NEEDED = 2;

const MOVES = {
  punch:     { startup: 4, active: 4, recover: 9,  dmg: 9,  reach: 74, hOff: -68, hH: 26, kb: 6.5, hitstun: 14, blockstun: 8,  level: 'mid' },
  cPunch:    { startup: 4, active: 4, recover: 8,  dmg: 8,  reach: 68, hOff: -42, hH: 24, kb: 5.5, hitstun: 13, blockstun: 7,  level: 'mid' },
  aPunch:    { startup: 4, active: 7, recover: 8,  dmg: 9,  reach: 66, hOff: -52, hH: 30, kb: 6.5, hitstun: 15, blockstun: 9,  level: 'high' },
  kick:      { startup: 8, active: 5, recover: 15, dmg: 16, reach: 96, hOff: -60, hH: 30, kb: 11.5, hitstun: 21, blockstun: 12, level: 'mid' },
  cKick:     { startup: 7, active: 5, recover: 16, dmg: 13, reach: 92, hOff: -24, hH: 24, kb: 9.5, hitstun: 20, blockstun: 11, level: 'low' },
  aKick:     { startup: 6, active: 8, recover: 10, dmg: 14, reach: 78, hOff: -36, hH: 34, kb: 9.0, hitstun: 19, blockstun: 11, level: 'high' }
};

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
    move: null, // key in MOVES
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
  command: 'FIGHT!!',
  tagline: 'Identical fighters, zero gimmicks! Punch, Kick, Low Sweep & Block! Best of 3!',
  accent: '#FF9F1C',
  controls: [
    { keys: 'A / D', label: 'Walk (Back = Block)' },
    { keys: 'W / S', label: 'Jump / Crouch' },
    { keys: 'SPACE', label: 'Punch (Fast)' },
    { keys: 'SHIFT', label: 'Kick (Heavy / Low)' },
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

    // 1. Update fighters
    for (let i = 0; i < 2; i++) {
      const f = s.fighters[i];
      const other = s.fighters[1 - i];
      const bits = inputs[i].b;
      const prev = f.prevBits;
      f.prevBits = bits;

      if (f.trailHp > f.hp) f.trailHp = Math.max(f.hp, f.trailHp - 0.8);
      if (f.guard < 100 && !f.blocking) f.guard = Math.min(100, f.guard + 0.35);

      // Auto-face opponent when idle & grounded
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
        // Free action state!
        f.crouching = down && f.grounded;
        if (f.grounded && (guardBtn || holdingBack) && f.guard > 0) {
          f.blocking = true;
        }

        if (punchTap) {
          f.move = !f.grounded ? 'aPunch' : f.crouching ? 'cPunch' : 'punch';
          f.moveFrame = 0;
          f.moveHit = false;
          f.blocking = false;
          events.push({ id: `sb-wp-${s.tick}-${i}`, type: 'whoosh' });
        } else if (kickTap) {
          f.move = !f.grounded ? 'aKick' : f.crouching ? 'cKick' : 'kick';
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

      // Physics
      f.x = clamp(f.x + f.vx, STAGE_L, STAGE_R);
      f.vy += GRAVITY;
      f.y += f.vy;
      if (f.y >= FLOOR_Y) {
        f.y = FLOOR_Y;
        f.vy = 0;
        if (!f.grounded) {
          f.grounded = true;
          // Landing cancels air attack recovery cleanly
          if (f.move === 'aPunch' || f.move === 'aKick') {
            f.move = null;
            f.moveFrame = 0;
          }
        }
      }
    }

    // 2. Pushbox separation so fighters don't stand inside each other
    const f0 = s.fighters[0];
    const f1 = s.fighters[1];
    const minSep = 54;
    const dx = f1.x - f0.x;
    if (Math.abs(dx) < minSep && Math.abs(f0.y - f1.y) < 70) {
      const push = (minSep - Math.abs(dx)) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      f0.x = clamp(f0.x - dir * push, STAGE_L, STAGE_R);
      f1.x = clamp(f1.x + dir * push, STAGE_L, STAGE_R);
    }

    // 3. Hitbox vs Hurtbox Combat Resolution!
    for (let i = 0; i < 2; i++) {
      const atk = s.fighters[i];
      const def = s.fighters[1 - i];
      if (!atk.move || atk.moveHit) continue;
      const spec = MOVES[atk.move];
      if (atk.moveFrame < spec.startup || atk.moveFrame >= spec.startup + spec.active) continue;

      const hx = atk.facing === 1 ? atk.x + 12 : atk.x - 12 - spec.reach;
      const hy = atk.y + spec.hOff;
      const hw = spec.reach;
      const hh = spec.hH;

      const defH = def.crouching ? 62 : 96;
      const dxBox = def.x - 24;
      const dyBox = def.y - defH;

      if (rectOverlap(hx, hy, hw, hh, dxBox, dyBox, 48, defH)) {
        atk.moveHit = true;

        // Check block rules (standing blocks mid/high; crouching blocks mid/low!)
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
            // GUARD CRUSH!
            def.hitstun = 34;
            def.blocking = false;
            def.vx = pushDir * 10;
            def.guard = 100;
            s.hitstop = 8;
            events.push({
              id: `sb-gc-${s.tick}-${i}`,
              type: 'kick',
              popup: 'GUARD BREAK!!',
              x: def.x,
              y: def.y - 108,
              color: '#FFD600',
              shake: 11,
              burst: 20
            });
          } else {
            def.blockstun = spec.blockstun;
            def.vx = pushDir * spec.kb * 0.65;
            s.hitstop = 3;
            events.push({
              id: `sb-bk-${s.tick}-${i}`,
              type: 'block',
              popup: 'BLOCK!',
              x: def.x,
              y: def.y - 84,
              color: '#90F1FF',
              shake: 3,
              burst: 8,
              grav: 0
            });
          }
        } else {
          // CLEAN HIT!
          def.hp = Math.max(0, def.hp - spec.dmg);
          def.move = null;
          def.hitstun = spec.hitstun;
          def.vx = pushDir * spec.kb;
          if (!def.grounded) def.vy = -5.5;
          const isHeavy = spec.dmg >= 13;
          s.hitstop = isHeavy ? 7 : 4;
          events.push({
            id: `sb-ht-${s.tick}-${i}`,
            type: isHeavy ? 'kick' : 'punch',
            popup: isHeavy ? 'WHAM!!' : 'POW!',
            x: (atk.x + def.x) * 0.5,
            y: hy,
            color: isHeavy ? '#FFD600' : P_COLORS[i].main,
            scale: isHeavy ? 1.15 : 0.9,
            shake: isHeavy ? 10 : 5,
            burst: isHeavy ? 18 : 10,
            speed: isHeavy ? 8 : 6
          });
        }
      }
    }

    // 4. Round KO / Timeout Check!
    if (f0.hp <= 0 || f1.hp <= 0 || s.roundTimer <= 0) {
      s.roundPause = 84;
      if (f0.hp <= 0 && f1.hp <= 0) {
        s.roundMsg = 'DOUBLE KO!';
      } else if (f0.hp <= 0 || (s.roundTimer <= 0 && f1.hp > f0.hp)) {
        s.scores[1]++;
        s.roundMsg = f0.hp <= 0 ? 'K.O.! BRO 2 WINS ROUND!' : 'TIME! BRO 2 WINS ROUND!';
        events.push({ id: `sb-ko1-${s.tick}`, type: 'bigSlap', shake: 14, flash: 0.4 });
      } else if (f1.hp <= 0 || (s.roundTimer <= 0 && f0.hp > f1.hp)) {
        s.scores[0]++;
        s.roundMsg = f1.hp <= 0 ? 'K.O.! BRO 1 WINS ROUND!' : 'TIME! BRO 1 WINS ROUND!';
        events.push({ id: `sb-ko0-${s.tick}`, type: 'bigSlap', shake: 14, flash: 0.4 });
      } else {
        s.roundMsg = 'TIME DRAW!';
      }
    }
  },

  botInput(s, slot) {
    const me = s.fighters[slot];
    const foe = s.fighters[1 - slot];
    let b = 0;
    const dx = foe.x - me.x;
    const dist = Math.abs(dx);

    // Block incoming attacks
    if (foe.move && dist < 115 && (s.tick + slot) % 5 !== 0) {
      b |= BTN.ACT3;
      if (foe.move === 'cKick') b |= BTN.DOWN;
      return { b, ax: 480, ay: 270 };
    }

    if (dist > 90) {
      b |= dx > 0 ? BTN.RIGHT : BTN.LEFT;
      if (dist > 140 && s.tick % 67 === 0 && me.grounded) b |= BTN.UP;
    } else if (dist < 46) {
      b |= dx > 0 ? BTN.LEFT : BTN.RIGHT;
    } else {
      const pick = (s.tick * 13 + slot * 7) % 24;
      if (pick === 0) b |= BTN.ACT1;
      else if (pick === 6) b |= BTN.ACT2;
      else if (pick === 12) b |= BTN.DOWN | BTN.ACT2;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // Sunset rooftop arcade dojo!
    drawComicBg(ctx, '#1B1F3B', '#252B4F', s.tick);

    // City skyline silhouettes
    ctx.fillStyle = '#121528';
    const bldgs = [[30, 180, 90], [130, 230, 80], [230, 150, 110], [380, 200, 90], [520, 160, 100], [660, 210, 90], [780, 170, 130]];
    for (const [bx, bh, bw] of bldgs) {
      ctx.fillRect(bx, FLOOR_Y - bh, bw, bh);
    }

    // Dojo wooden rooftop floor
    ctx.fillStyle = '#C97B3A';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y);
    ctx.lineTo(LOGICAL_W, FLOOR_Y);
    ctx.stroke();

    // Floor planks perspective lines
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 3;
    for (let x = 60; x < LOGICAL_W; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, FLOOR_Y);
      ctx.lineTo(x + (x - LOGICAL_W / 2) * 0.35, LOGICAL_H);
      ctx.stroke();
    }

    // Draw Fighters
    for (let i = 0; i < 2; i++) {
      this._drawFighter(ctx, s.fighters[i], s.tick);
    }

    // Classic Arcade Fighting Game Health Bars!
    this._drawFightHud(ctx, s, names);

    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, '', '#FFD600');
    }
  },

  _drawFighter(ctx, f, tick) {
    const c = P_COLORS[f.slot];
    const isAttacking = Boolean(f.move);
    const spec = isAttacking ? MOVES[f.move] : null;
    const isActive = isAttacking && f.moveFrame >= spec.startup && f.moveFrame < spec.startup + spec.active;
    const h = f.crouching ? 62 : 92;

    ctx.save();
    ctx.translate(f.x, f.y);

    // Shadow on floor
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(0, FLOOR_Y - f.y, 30, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    const step = Math.abs(f.vx) > 0.5 && f.grounded ? Math.sin(tick * 0.4) * 12 : 10;
    ctx.beginPath();
    ctx.moveTo(-8, -34);
    ctx.lineTo(-10 - step * 0.6, -4);
    ctx.moveTo(8, -34);
    ctx.lineTo(10 + step * 0.6, -4);
    ctx.stroke();

    // Karate Gi Torso
    ctx.fillStyle = '#F7F7F7';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-22, -h + 22, 44, h - 46, 10);
    ctx.fill();
    ctx.stroke();

    // Belt in bro color
    ctx.fillStyle = c.main;
    ctx.fillRect(-22, -40, 44, 10);
    ctx.strokeRect(-22, -40, 44, 10);

    // Head
    drawBroHead(ctx, f.hitstun > 0 ? -f.facing * 8 : 0, -h + 6, 22, f.slot, {
      facing: f.facing,
      expr: f.hitstun > 0 ? 'hurt' : isAttacking ? 'angry' : f.blocking ? 'smug' : 'hype'
    });

    // Block Shield Aura
    if (f.blocking) {
      ctx.strokeStyle = '#90F1FF';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(f.facing * 26, -h * 0.5, 34, f.facing === 1 ? -1.1 : Math.PI - 1.1, f.facing === 1 ? 1.1 : Math.PI + 1.1);
      ctx.stroke();
    }

    // Punch / Kick Strike Limb!
    if (isAttacking) {
      const ext = isActive ? spec.reach : spec.reach * 0.45;
      const limbY = spec.hOff + spec.hH * 0.5;
      const isKick = f.move.toLowerCase().includes('kick');
      ctx.strokeStyle = '#111';
      ctx.lineWidth = isKick ? 18 : 14;
      ctx.beginPath();
      ctx.moveTo(f.facing * 8, limbY);
      ctx.lineTo(f.facing * ext, limbY);
      ctx.stroke();
      ctx.strokeStyle = isActive ? '#FFD600' : c.main;
      ctx.lineWidth = isKick ? 10 : 7;
      ctx.stroke();

      // Fist / Foot impact cap
      ctx.fillStyle = isActive ? '#FFD600' : '#FFFFFF';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(f.facing * ext, limbY, isKick ? 14 : 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  },

  _drawFightHud(ctx, s, names) {
    const barW = 345;
    const barH = 28;
    const y = 20;

    // Timer box in center
    ctx.fillStyle = '#111';
    ctx.strokeStyle = '#FFD600';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_W / 2 - 36, 12, 72, 46, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFD600';
    ctx.font = '900 30px "Impact", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.ceil(s.roundTimer / 60)), LOGICAL_W / 2, 36);

    for (let i = 0; i < 2; i++) {
      const f = s.fighters[i];
      const bx = i === 0 ? LOGICAL_W / 2 - 46 - barW : LOGICAL_W / 2 + 46;

      // Bar background
      ctx.fillStyle = '#2A1624';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 5;
      ctx.fillRect(bx, y, barW, barH);
      ctx.strokeRect(bx, y, barW, barH);

      // Trailing yellow damage
      const tw = (f.trailHp / MAX_HP) * barW;
      const hw = (f.hp / MAX_HP) * barW;
      ctx.fillStyle = '#FFD600';
      if (i === 0) ctx.fillRect(bx + (barW - tw), y, tw, barH);
      else ctx.fillRect(bx, y, tw, barH);

      // Live HP
      ctx.fillStyle = P_COLORS[i].main;
      if (i === 0) ctx.fillRect(bx + (barW - hw), y, hw, barH);
      else ctx.fillRect(bx, y, hw, barH);

      // Crisp border
      ctx.strokeRect(bx, y, barW, barH);

      // Name + Round Win Pips
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 15px "Arial Black", sans-serif';
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.fillText(names[i].slice(0, 11), i === 0 ? bx : bx + barW, y + 46);

      for (let w = 0; w < WINS_NEEDED; w++) {
        const px = i === 0 ? bx + barW - 14 - w * 24 : bx + 14 + w * 24;
        ctx.fillStyle = w < s.scores[i] ? '#FFD600' : '#333';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px, y + 45, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
};
