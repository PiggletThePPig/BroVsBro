// SLAP DOWN — Pure Mario Party Jamboree-Style Slapping Duel!
// Crystal-clear 2-button mind game:
//   HOLD [SPACE] to cock your hand back (you are OPEN!) -> RELEASE to whip a slap across the SLAP LINE!
//   PRESS [S / SHIFT] to DUCK underneath the SLAP LINE! Dodge a slap -> instant counter window on their whiff!

import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawComicBg, drawScoreHeader } from '../engine/juice.js';

const MAX_HP = 5;
const MIN_WINDUP = 13;    // Minimum telegraph before release fires
const MAX_HOLD = 66;      // Auto-fires if held ~1.1s
const SLAP_ACTIVE = 4;    // Active horizontal sweep frames
const SLAP_RECOVER = 10;
const WHIFF_STUN = 36;    // Long unmistakable stun if dodged!
const DUCK_FRAMES = 18;   // Clean duck underneath the slap line
const DUCK_RECOVER = 15;  // Vulnerable stand-up recovery if you ducked too early!

const STAGE_Y = 420;
const SLAP_LINE_Y = 238;  // Exact visual & gameplay height of every slap!

function makeSlapper(slot) {
  return {
    slot,
    hp: MAX_HP,
    phase: 'idle', // idle | windup | slap | recover | whiff | duck | duckRecover | hurt
    timer: 0,
    holdTicks: 0,
    slapHit: false,
    perfectDuck: false,
    cheekFlash: 0,
    prevBits: 0
  };
}

export const slapdown = {
  id: 'slapdown',
  name: 'SLAP DOWN',
  command: 'HOLD, SLAP, DUCK!',
  tagline: 'HOLD SPACE to wind up & bait, RELEASE to slap across the line! Press S/SHIFT to DUCK under slaps!',
  accent: '#FF3B5C',
  controls: [
    { keys: 'HOLD / RELEASE SPACE', label: 'Windup & Slap (Open while charging!)' },
    { keys: 'S / SHIFT', label: 'Duck Under Slap Line' }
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

    // 1. Update phases & inputs
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;
      if (b.cheekFlash > 0) b.cheekFlash--;

      const slapHeld = (bits & BTN.ACT1) !== 0;
      const slapTap = justPressed(bits, prev, BTN.ACT1);
      const duckTap = justPressed(bits, prev, BTN.ACT2 | BTN.DOWN);

      if (b.phase === 'idle') {
        if (slapTap) {
          b.phase = 'windup';
          b.holdTicks = 0;
          b.timer = MIN_WINDUP;
          events.push({ id: `sd-wu-${s.tick}-${i}`, type: 'feint' });
        } else if (duckTap) {
          b.phase = 'duck';
          b.timer = DUCK_FRAMES;
          b.perfectDuck = false;
          events.push({ id: `sd-dk-${s.tick}-${i}`, type: 'whoosh' });
        }
      } else if (b.phase === 'windup') {
        b.holdTicks++;
        // Fire slap once minimum windup elapsed AND player released SPACE (or hit max hold!)
        if ((b.holdTicks >= MIN_WINDUP && !slapHeld) || b.holdTicks >= MAX_HOLD) {
          b.phase = 'slap';
          b.timer = SLAP_ACTIVE;
          b.slapHit = false;
          events.push({ id: `sd-sw-${s.tick}-${i}`, type: 'whoosh' });
        }
      } else {
        b.timer--;
        if (b.timer <= 0) {
          if (b.phase === 'slap') {
            if (!b.slapHit) {
              // Missed because opponent ducked underneath! Huge punish window!
              b.phase = 'whiff';
              b.timer = WHIFF_STUN;
              events.push({
                id: `sd-wf-${s.tick}-${i}`,
                type: 'fakeout',
                popup: 'WHIFF! PUNISH!',
                x: i === 0 ? 340 : 620,
                y: 155,
                color: '#FFD600'
              });
            } else {
              b.phase = 'recover';
              b.timer = SLAP_RECOVER;
            }
          } else if (b.phase === 'duck') {
            if (b.perfectDuck) {
              // Dodged a real slap -> instant cancel into idle for counter-slap!
              b.perfectDuck = false;
              b.phase = 'idle';
              b.timer = 0;
            } else {
              // Ducked too early against nothing/hold -> brief vulnerable rise!
              b.phase = 'duckRecover';
              b.timer = DUCK_RECOVER;
            }
          } else {
            b.phase = 'idle';
            b.timer = 0;
          }
        }
      }
    }

    // 2. Resolve Active Slaps along SLAP_LINE_Y!
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    const a0 = b0.phase === 'slap' && !b0.slapHit;
    const a1 = b1.phase === 'slap' && !b1.slapHit;

    if (a0 && a1) {
      b0.slapHit = true; b1.slapHit = true;
      b0.phase = 'recover'; b0.timer = 12;
      b1.phase = 'recover'; b1.timer = 12;
      s.hitstop = 6;
      events.push({
        id: `sd-cl-${s.tick}`,
        type: 'clang',
        popup: 'CLASH!',
        x: LOGICAL_W / 2,
        y: SLAP_LINE_Y - 30,
        color: '#FFD600',
        shake: 7,
        burst: 14,
        ring: 32
      });
    } else {
      for (let i = 0; i < 2; i++) {
        const atk = s.bros[i];
        const def = s.bros[1 - i];
        if (atk.phase === 'slap' && !atk.slapHit) {
          if (def.phase === 'duck') {
            // Slap visibly sails OVER ducking head!
            def.perfectDuck = true;
            if (def.timer > 4) def.timer = 4;
            if (atk.timer === SLAP_ACTIVE) {
              events.push({
                id: `sd-ev-${s.tick}-${i}`,
                type: 'dash',
                popup: 'DUCKED!',
                x: def.slot === 0 ? 330 : 630,
                y: SLAP_LINE_Y - 35,
                color: '#00F5A0'
              });
            }
          } else {
            atk.slapHit = true;
            const isPunish = def.phase === 'windup' || def.phase === 'whiff' || def.phase === 'duckRecover';
            const dmg = isPunish ? 2 : 1;
            const label = def.phase === 'windup'
              ? 'COUNTER! -2'
              : def.phase === 'whiff'
                ? 'PUNISH! -2'
                : def.phase === 'duckRecover'
                  ? 'BAITED! -2'
                  : 'SLAP! -1';
            def.hp = Math.max(0, def.hp - dmg);
            def.phase = 'hurt';
            def.timer = isPunish ? 24 : 16;
            def.cheekFlash = 45;
            s.hitstop = isPunish ? 9 : 5;
            events.push({
              id: `sd-ht-${s.tick}-${i}`,
              type: isPunish ? 'bigSlap' : 'slap',
              popup: label,
              x: def.slot === 0 ? 350 : 610,
              y: SLAP_LINE_Y - 40,
              color: isPunish ? '#FFD600' : P_COLORS[i].main,
              shake: isPunish ? 12 : 7,
              flash: isPunish ? 0.25 : 0.12,
              burst: isPunish ? 20 : 12,
              ring: isPunish ? 46 : 28
            });

            if (def.hp <= 0) {
              s.winner = i + 1;
              s.winReason = isPunish ? 'CLEAN COUNTER-SLAP KO!' : 'SLAP CHAMPION!';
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

    if (me.phase === 'windup') {
      // Vary hold time to bait opponent!
      const desiredHold = MIN_WINDUP + (((s.rng + slot * 19 + me.hp * 11) >>> 0) % 28);
      if (me.holdTicks < desiredHold && foe.phase !== 'whiff' && foe.phase !== 'duckRecover') {
        b |= BTN.ACT1; // keep holding
      }
      return { b, ax: 480, ay: 270 };
    }

    if (me.phase !== 'idle') return { b: 0, ax: 480, ay: 270 };

    // Punish whiff or duck recovery instantly!
    if (foe.phase === 'whiff' || foe.phase === 'duckRecover') {
      b |= BTN.ACT1;
    } else if (foe.phase === 'windup' && foe.holdTicks === 10) {
      // React to windup ~50% of the time
      if (((s.tick + slot * 13 + s.rng) >>> 0) % 10 < 5) b |= BTN.ACT2;
    } else if (foe.phase === 'idle') {
      const r = ((s.tick * 31 + slot * 47 + s.rng) >>> 0) % 90;
      if (r < 3) b |= BTN.ACT1;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    drawComicBg(ctx, '#120F24', 'rgba(255,255,255,0.035)', s.tick);

    // Stage floor
    ctx.fillStyle = '#1E243D';
    ctx.fillRect(100, STAGE_Y, LOGICAL_W - 200, LOGICAL_H - STAGE_Y);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.strokeRect(100, STAGE_Y, LOGICAL_W - 200, LOGICAL_H - STAGE_Y);

    // EXACT HORIZONTAL SLAP LINE (crystal clear visual plane: duck below it to dodge!)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 214, 0, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(150, SLAP_LINE_Y);
    ctx.lineTo(LOGICAL_W - 150, SLAP_LINE_Y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 214, 0, 0.65)';
    ctx.font = '700 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('--- SLAP LINE (DUCK BELOW TO DODGE!) ---', LOGICAL_W / 2, SLAP_LINE_Y - 10);
    ctx.restore();

    // Draw slappers (slapping player on top!)
    const order = s.bros[0].phase === 'slap' ? [1, 0] : [0, 1];
    for (const i of order) {
      this._drawSlapper(ctx, s.bros[i], s.tick);
    }

    drawScoreHeader(ctx, s.bros[0].hp, s.bros[1].hp, 'HP', names);

    // Clean HP Pips
    for (let i = 0; i < 2; i++) {
      const hp = s.bros[i].hp;
      for (let h = 0; h < MAX_HP; h++) {
        const hx = i === 0 ? 130 + h * 30 : LOGICAL_W - 130 - h * 30;
        ctx.fillStyle = h < hp ? P_COLORS[i].main : '#1E243D';
        ctx.strokeStyle = h < hp ? '#FFFFFF' : '#475569';
        ctx.lineWidth = 1.5;
        ctx.fillRect(hx - 10, 68, 20, 10);
        ctx.strokeRect(hx - 10, 68, 20, 10);
      }
    }
  },

  _drawSlapper(ctx, b, tick) {
    const c = P_COLORS[b.slot];
    const dir = b.slot === 0 ? 1 : -1;
    const baseX = b.slot === 0 ? 355 : 605;

    // Head height cleanly drops BELOW SLAP_LINE_Y when ducking!
    let headY = SLAP_LINE_Y;
    let bodyTopY = SLAP_LINE_Y + 34;
    let xOff = 0;
    let expr = 'hype';

    if (b.phase === 'duck') {
      headY = SLAP_LINE_Y + 86; // Unmistakably way below the slap line!
      bodyTopY = headY + 30;
      expr = 'smug';
    } else if (b.phase === 'duckRecover') {
      headY = SLAP_LINE_Y + 26;
      bodyTopY = headY + 32;
    } else if (b.phase === 'windup') {
      xOff = -dir * 18;
      expr = 'angry';
    } else if (b.phase === 'slap') {
      xOff = dir * 32;
      expr = 'angry';
    } else if (b.phase === 'whiff') {
      xOff = dir * 28;
      headY = SLAP_LINE_Y + 12;
      expr = 'dizzy';
    } else if (b.phase === 'hurt') {
      xOff = -dir * 32 + Math.sin(tick * 2.1) * 6;
      expr = 'hurt';
    }

    const cx = baseX + xOff;

    ctx.save();
    // Sleek precision torso
    ctx.fillStyle = c.dark;
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 32, bodyTopY, 64, STAGE_Y - bodyTopY, 6);
    ctx.fill();
    ctx.stroke();

    // Head centered right on SLAP_LINE_Y when standing, way below when ducking!
    drawBroHead(ctx, cx, headY, 32, b.slot, { facing: dir, expr });

    // Impact cheek flash
    if (b.cheekFlash > 0) {
      ctx.fillStyle = `rgba(255, 40, 75, ${b.cheekFlash / 60})`;
      ctx.fillRect(cx + dir * 4, headY - 12, dir * 18, 24);
    }

    // Arm & Slap Hand
    let handX = cx + dir * 40;
    let handY = bodyTopY + 32;
    let handR = 16;

    if (b.phase === 'windup') {
      const chargePct = Math.min(1, b.holdTicks / MAX_HOLD);
      const readyToRelease = b.holdTicks >= MIN_WINDUP;
      handX = cx - dir * (68 + chargePct * 26);
      handY = SLAP_LINE_Y;
      handR = 22;

      // Giant unmistakable Mario Party telegraph ring & ! alert!
      ctx.strokeStyle = readyToRelease ? '#FF3B5C' : '#FFD600';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(handX, handY, 32, -Math.PI / 2, -Math.PI / 2 + chargePct * Math.PI * 2);
      ctx.stroke();

      // Pulsing "!" right above hand so rival clearly sees incoming slap!
      ctx.fillStyle = readyToRelease ? '#FF3B5C' : '#FFD600';
      ctx.font = '900 32px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(readyToRelease ? '!' : '...', handX, handY - 40);
    } else if (b.phase === 'slap') {
      handX = cx + dir * 195;
      handY = SLAP_LINE_Y;
      handR = 24;
      // Exact horizontal slap slash beam right along SLAP_LINE_Y!
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(Math.min(cx, handX), SLAP_LINE_Y - 14, Math.abs(handX - cx), 28);
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, SLAP_LINE_Y);
      ctx.lineTo(handX, SLAP_LINE_Y);
      ctx.stroke();
    } else if (b.phase === 'whiff') {
      handX = cx + dir * 82;
      handY = SLAP_LINE_Y + 42;
    }

    // Crisp articulated arm
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, bodyTopY + 18);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    // Clean precision glove
    ctx.fillStyle = b.phase === 'windup' ? '#FFD600' : '#FFFFFF';
    ctx.strokeStyle = '#090B14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(handX, handY, handR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Clear State Bar above head (ZERO ambiguity!)
    if (b.phase === 'whiff') {
      const pct = b.timer / WHIFF_STUN;
      ctx.fillStyle = '#090B14';
      ctx.fillRect(cx - 44, 154, 88, 10);
      ctx.fillStyle = '#FFD600';
      ctx.fillRect(cx - 44, 154, 88 * pct, 10);
      ctx.strokeStyle = '#FFD600';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 44, 154, 88, 10);
      ctx.fillStyle = '#FFD600';
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STUNNED — HIT NOW!', cx, 146);
    } else if (b.phase === 'windup') {
      ctx.fillStyle = b.holdTicks >= MIN_WINDUP ? '#FF3B5C' : '#FFD600';
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.holdTicks >= MIN_WINDUP ? 'READY TO SLAP! (OPEN)' : 'WINDING UP...', cx, 146);
    } else if (b.phase === 'duck') {
      ctx.fillStyle = '#00F5A0';
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DUCKING (SAFE)', cx, SLAP_LINE_Y + 46);
    }

    ctx.restore();
  }
};
