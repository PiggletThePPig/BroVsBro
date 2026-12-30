// SLAP DOWN — Mario Party Jamboree-Style Slapping Mind-Game!
// Winding up leaves you WIDE OPEN; Dodging makes your rival whiff hard; Feinting baits their Dodge!

import { nextRand } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader } from '../engine/juice.js';

const MAX_HP = 5;
const WINDUP_FRAMES = 14;
const SLAP_ACTIVE = 4;
const SLAP_RECOVER = 11;
const WHIFF_FRAMES = 34;
const DODGE_FRAMES = 17;
const DODGE_RECOVER = 16;
const FEINT_FRAMES = 10;

function makeSlapper(slot) {
  return {
    slot,
    hp: MAX_HP,
    phase: 'idle', // idle | windup | slap | recover | whiff | dodge | dodgeRecover | feint | hurt
    timer: 0,
    slapConnected: false,
    perfectDodge: false,
    cheekMark: 0,
    prevBits: 0
  };
}

export const slapdown = {
  id: 'slapdown',
  name: 'SLAP DOWN',
  command: "SLAP 'EM!",
  tagline: 'Slap winds up & leaves you open! Dodge to punish, Feint to bait!',
  accent: '#FF3B5C',
  controls: [
    { keys: 'SPACE', label: 'Slap (Vulnerable Windup!)' },
    { keys: 'S / SHIFT', label: 'Lean-Back Dodge' },
    { keys: 'A / D / E', label: 'Feint / Fakeout' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x55aa33cc) >>> 0,
      tick: 0,
      winner: 0,
      winReason: '',
      hitstop: 0,
      bros: [makeSlapper(0), makeSlapper(1)]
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

    // 1. Advance timers & handle transitions
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;
      if (b.cheekMark > 0) b.cheekMark--;

      if (b.phase !== 'idle') {
        b.timer--;
        if (b.timer <= 0) {
          if (b.phase === 'windup') {
            b.phase = 'slap';
            b.timer = SLAP_ACTIVE;
            b.slapConnected = false;
            events.push({ id: `sd-wh-${s.tick}-${i}`, type: 'whoosh' });
          } else if (b.phase === 'slap') {
            if (!b.slapConnected) {
              // Missed completely (opponent dodged!) -> BIG vulnerable whiff!
              b.phase = 'whiff';
              b.timer = WHIFF_FRAMES;
              events.push({
                id: `sd-wf-${s.tick}-${i}`,
                type: 'fakeout',
                popup: 'WHIFF!!',
                x: i === 0 ? 350 : 610,
                y: 170,
                color: '#FFE600',
                scale: 0.95
              });
            } else {
              b.phase = 'recover';
              b.timer = SLAP_RECOVER;
            }
          } else if (b.phase === 'dodge') {
            if (b.perfectDodge) {
              // Successful dodge skips recovery so you can immediately punish!
              b.perfectDodge = false;
              b.phase = 'idle';
              b.timer = 0;
            } else {
              b.phase = 'dodgeRecover';
              b.timer = DODGE_RECOVER;
            }
          } else {
            b.phase = 'idle';
            b.timer = 0;
          }
        }
      }

      if (b.phase === 'idle') {
        const slapTap = justPressed(bits, prev, BTN.ACT1);
        const dodgeTap = justPressed(bits, prev, BTN.ACT2 | BTN.DOWN);
        const feintTap = justPressed(bits, prev, BTN.ACT3 | BTN.LEFT | BTN.RIGHT);

        if (slapTap) {
          b.phase = 'windup';
          b.timer = WINDUP_FRAMES;
          events.push({ id: `sd-wu-${s.tick}-${i}`, type: 'feint' });
        } else if (dodgeTap) {
          b.phase = 'dodge';
          b.timer = DODGE_FRAMES;
          b.perfectDodge = false;
          events.push({ id: `sd-dg-${s.tick}-${i}`, type: 'whoosh' });
        } else if (feintTap) {
          b.phase = 'feint';
          b.timer = FEINT_FRAMES;
          events.push({ id: `sd-fn-${s.tick}-${i}`, type: 'feint' });
        }
      }
    }

    // 2. Resolve Active Slaps!
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    const s0Active = b0.phase === 'slap' && !b0.slapConnected;
    const s1Active = b1.phase === 'slap' && !b1.slapConnected;

    if (s0Active && s1Active) {
      // Simultaneous slap clash!
      b0.slapConnected = true;
      b1.slapConnected = true;
      b0.phase = 'recover'; b0.timer = 14;
      b1.phase = 'recover'; b1.timer = 14;
      s.hitstop = 7;
      events.push({
        id: `sd-cl-${s.tick}`,
        type: 'clang',
        popup: 'HIGH-FIVE CLASH!',
        x: LOGICAL_W / 2,
        y: 200,
        color: '#FFD600',
        shake: 10,
        burst: 22
      });
    } else {
      for (let i = 0; i < 2; i++) {
        const atk = s.bros[i];
        const def = s.bros[1 - i];
        if (atk.phase === 'slap' && !atk.slapConnected) {
          if (def.phase === 'dodge') {
            // Dodged! Grant instant counter window to defender while attacker whiffs!
            def.perfectDodge = true;
            if (def.timer > 4) def.timer = 4;
            if (atk.timer === SLAP_ACTIVE) {
              events.push({
                id: `sd-mx-${s.tick}-${i}`,
                type: 'dash',
                popup: 'DODGED!!',
                x: def.slot === 0 ? 310 : 650,
                y: 165,
                color: '#00FFAA',
                scale: 1.05
              });
            }
          } else {
            // HIT!
            atk.slapConnected = true;
            const isCounter = def.phase === 'windup' || def.phase === 'whiff' || def.phase === 'dodgeRecover';
            const dmg = isCounter ? 2 : 1;
            const label = def.phase === 'windup'
              ? 'COUNTER SLAP!!'
              : def.phase === 'whiff'
                ? 'WHIFF PUNISH!!'
                : def.phase === 'dodgeRecover'
                  ? 'BAITED!!'
                  : 'SLAP!!';
            def.hp = Math.max(0, def.hp - dmg);
            def.phase = 'hurt';
            def.timer = isCounter ? 26 : 18;
            def.cheekMark = 120;
            s.hitstop = isCounter ? 10 : 6;
            events.push({
              id: `sd-ht-${s.tick}-${i}`,
              type: isCounter ? 'bigSlap' : 'slap',
              popup: label,
              x: def.slot === 0 ? 340 : 620,
              y: 180,
              color: isCounter ? '#FFD600' : P_COLORS[i].main,
              scale: isCounter ? 1.25 : 1.05,
              shake: isCounter ? 15 : 9,
              flash: isCounter ? 0.4 : 0.2,
              flashColor: '#FFFFFF',
              burst: isCounter ? 28 : 16,
              speed: isCounter ? 10 : 7
            });

            if (def.hp <= 0) {
              s.winner = i + 1;
              s.winReason = isCounter ? 'DEVASTATING COUNTER SLAP KO!' : 'SLAPPED INTO NEXT WEEK!';
              events.push({ id: `sd-win-${s.tick}`, type: 'win' });
            }
          }
        }
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const foe = s.bros[1 - slot];
    let b = 0;
    if (me.phase !== 'idle') return { b: 0, ax: 0, ay: 0 };

    // React to opponent windup ONCE at frame 6 (50% read rate, fair & human-like)
    if (foe.phase === 'windup' && foe.timer === 6) {
      if (((s.tick + slot * 13 + s.rng) >>> 0) % 10 < 5) b |= BTN.ACT2;
    } else if (foe.phase === 'whiff' || foe.phase === 'dodgeRecover') {
      // Punish!
      b |= BTN.ACT1;
    } else if (foe.phase === 'idle') {
      const r = ((s.tick * 37 + slot * 53 + s.rng) >>> 0) % 100;
      if (r < 4) b |= BTN.ACT1;
      else if (r === 5 || r === 6) b |= BTN.ACT3; // cheeky feint!
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // Game-show spotlight arena!
    drawComicBg(ctx, '#4B1248', '#5E185A', s.tick);

    // Stage spotlights
    ctx.save();
    for (const sx of [290, 670]) {
      const grad = ctx.createRadialGradient(sx, 290, 20, sx, 290, 240);
      grad.addColorStop(0, 'rgba(255, 240, 150, 0.28)');
      grad.addColorStop(1, 'rgba(255, 240, 150, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }
    ctx.restore();

    // Podium / Boxing Stage
    ctx.fillStyle = '#FF9F1C';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(120, 415, 720, 140, 24);
    ctx.fill();
    ctx.stroke();

    // Center duel line
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(LOGICAL_W / 2, 415);
    ctx.lineTo(LOGICAL_W / 2, 540);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw both slappers (draw slapping player on top!)
    const order = s.bros[0].phase === 'slap' ? [1, 0] : [0, 1];
    for (const i of order) {
      this._drawBroSlapper(ctx, s.bros[i], s.tick);
    }

    // Score & HP hearts header
    drawScoreHeader(ctx, s.bros[0].hp, s.bros[1].hp, 'HP LEFT', names);

    // Visual Heart Bars
    for (let i = 0; i < 2; i++) {
      const hp = s.bros[i].hp;
      for (let h = 0; h < MAX_HP; h++) {
        const hx = i === 0 ? 110 + h * 36 : LOGICAL_W - 110 - h * 36;
        const hy = 92;
        ctx.save();
        ctx.translate(hx, hy);
        ctx.fillStyle = h < hp ? P_COLORS[i].main : '#2A1D35';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (h < hp) {
          ctx.fillStyle = '#FFF';
          ctx.beginPath();
          ctx.arc(-4, -4, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  },

  _drawBroSlapper(ctx, b, tick) {
    const c = P_COLORS[b.slot];
    const dir = b.slot === 0 ? 1 : -1;
    const baseX = b.slot === 0 ? 355 : 605;
    const baseY = 418;

    let lean = 0;
    let xOff = 0;
    let squashX = 1;
    let squashY = 1;
    let expr = 'hype';
    let badge = '';
    let badgeColor = '#FFD600';

    if (b.phase === 'windup' || b.phase === 'feint') {
      lean = -dir * 0.24;
      xOff = -dir * 16;
      expr = 'angry';
      if (b.phase === 'windup') {
        badge = 'OPEN!!';
        badgeColor = '#FF595E';
      }
    } else if (b.phase === 'slap') {
      lean = dir * 0.34;
      xOff = dir * 48;
      squashX = 1.18;
      squashY = 0.9;
      expr = 'angry';
    } else if (b.phase === 'whiff') {
      lean = dir * 0.42;
      xOff = dir * 32;
      expr = 'dizzy';
      badge = 'STUNNED! HIT EM!';
      badgeColor = '#FFD600';
    } else if (b.phase === 'dodge') {
      lean = -dir * 0.52;
      xOff = -dir * 70;
      squashX = 0.9;
      squashY = 1.08;
      expr = 'smug';
    } else if (b.phase === 'dodgeRecover') {
      lean = -dir * 0.22;
      xOff = -dir * 26;
      expr = 'hype';
      badge = 'RECOVERING!';
      badgeColor = '#FF9F1C';
    } else if (b.phase === 'hurt') {
      lean = -dir * 0.44;
      xOff = -dir * 38 + Math.sin(tick * 1.9) * 9;
      squashX = 0.78;
      squashY = 1.24;
      expr = 'hurt';
    }

    ctx.save();
    ctx.translate(baseX + xOff, baseY);
    ctx.rotate(lean);

    // Body torso
    ctx.fillStyle = c.dark;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-42, -135, 84, 138, 26);
    ctx.fill();
    ctx.stroke();

    // Head
    drawBroHead(ctx, 0, -175, 52, b.slot, {
      facing: dir,
      expr,
      squashX,
      squashY
    });

    // Red Slap Handprint on cheek!
    if (b.cheekMark > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.85, b.cheekMark / 60);
      ctx.fillStyle = '#FF1E42';
      ctx.beginPath();
      ctx.ellipse(dir * 16, -158, 16, 12, dir * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dizzy stars on whiff
    if (b.phase === 'whiff') {
      for (let k = 0; k < 3; k++) {
        const ang = tick * 0.16 + k * 2.09;
        const sx = Math.cos(ang) * 48;
        const sy = -242 + Math.sin(ang) * 12;
        ctx.fillStyle = '#FFD600';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Giant Slap Glove!
    let handX = dir * 42;
    let handY = -100;
    let handR = 26;
    if (b.phase === 'windup' || b.phase === 'feint') {
      handX = -dir * 92;
      handY = -158;
      handR = 32;
      // Telegraph gleam!
      if (b.phase === 'windup' && b.timer < 12) {
        ctx.strokeStyle = '#FFD600';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(handX, handY, 42 + (12 - b.timer) * 1.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (b.phase === 'slap') {
      handX = dir * 168;
      handY = -168;
      handR = 44;
      // Motion swoosh arc
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -155, 145, dir === 1 ? -1.1 : Math.PI - 0.1, dir === 1 ? 0.1 : Math.PI + 1.1);
      ctx.stroke();
    } else if (b.phase === 'whiff') {
      handX = dir * 105;
      handY = -80;
    }

    // Arm line
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -108);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 8;
    ctx.stroke();

    // Oversized cartoon slap glove
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(handX, handY, handR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Vulnerability / Status tag above head
    if (badge) {
      ctx.save();
      ctx.font = '900 18px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#111';
      ctx.strokeText(badge, baseX + xOff, 140);
      ctx.fillStyle = badgeColor;
      ctx.fillText(badge, baseX + xOff, 140);
      ctx.restore();
    }
  }
};
