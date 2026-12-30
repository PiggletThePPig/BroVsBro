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
    // === 90s JAPANESE VARIETY GAME SHOW TV STUDIO STYLE ===
    // Striped crimson & velvet-plum studio curtains
    for (let x = 0; x < LOGICAL_W; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? '#7A1C3A' : '#5E132B';
      ctx.fillRect(x, 0, 64, STAGE_Y);
    }

    // Soft overhead studio spotlight beams!
    ctx.save();
    for (const sx of [330, 630]) {
      const grad = ctx.createRadialGradient(sx, 260, 15, sx, 260, 230);
      grad.addColorStop(0, 'rgba(255, 244, 195, 0.34)');
      grad.addColorStop(1, 'rgba(255, 244, 195, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOGICAL_W, STAGE_Y);
    }
    ctx.restore();

    // Glowing Theater Marquee Bulbs along the top arch!
    ctx.fillStyle = '#2B0D18';
    ctx.fillRect(0, 54, LOGICAL_W, 18);
    for (let bx = 24; bx < LOGICAL_W; bx += 36) {
      const lit = (Math.floor(s.tick / 12) + Math.floor(bx / 36)) % 2 === 0;
      ctx.fillStyle = lit ? '#FFE66D' : '#8A6B29';
      ctx.beginPath();
      ctx.arc(bx, 63, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Live Illuminated Glowing "ON AIR" TV Tally Sign + Overhead Studio Boom Mics!
    const blink = Math.floor(s.tick / 18) % 2 === 0;
    ctx.save();
    ctx.fillStyle = blink ? '#DC2626' : '#991B1B';
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(22, 82, 92, 26, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(36, 95, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.font = '900 13px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('ON AIR', 47, 96);
    ctx.restore();

    // Overhead Studio Boom Mic silhouettes
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(260, 72); ctx.lineTo(315, 118);
    ctx.moveTo(700, 72); ctx.lineTo(645, 118);
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.beginPath(); ctx.ellipse(320, 122, 12, 6, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(640, 122, 12, 6, -0.5, 0, Math.PI * 2); ctx.fill();

    // Polished Game-Show Desk & Stage Floor
    ctx.fillStyle = '#D97706';
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(120, STAGE_Y, LOGICAL_W - 240, 140, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(130, STAGE_Y + 4, LOGICAL_W - 260, 14);

    // Exact Chrome Studio Posts holding the Horizontal SLAP LINE!
    for (const px of [155, LOGICAL_W - 155]) {
      ctx.fillStyle = '#94A3B8';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 1.75;
      ctx.fillRect(px - 4, SLAP_LINE_Y - 10, 8, STAGE_Y - SLAP_LINE_Y + 10);
      ctx.strokeRect(px - 4, SLAP_LINE_Y - 10, 8, STAGE_Y - SLAP_LINE_Y + 10);
      ctx.fillStyle = '#FFE66D';
      ctx.beginPath(); ctx.arc(px, SLAP_LINE_Y - 10, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 230, 109, 0.72)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(155, SLAP_LINE_Y);
    ctx.lineTo(LOGICAL_W - 155, SLAP_LINE_Y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#FFE66D';
    ctx.font = '700 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SLAP LINE · DUCK BELOW TO DODGE', LOGICAL_W / 2, SLAP_LINE_Y - 11);
    ctx.restore();

    // Draw Quirky TV-Show Contestants (slapping player on top!)
    const order = s.bros[0].phase === 'slap' ? [1, 0] : [0, 1];
    for (const i of order) {
      this._drawSlapper(ctx, s.bros[i], s.tick);
    }

    // Bobbing Studio Audience Silhouettes along very bottom edge!
    ctx.fillStyle = '#1D0912';
    for (let ax = 30; ax < LOGICAL_W; ax += 54) {
      const bob = Math.abs(Math.sin(s.tick * 0.08 + ax)) * 5;
      ctx.beginPath();
      ctx.arc(ax, LOGICAL_H - 12 - bob, 14, 0, Math.PI * 2);
      ctx.arc(ax, LOGICAL_H + 10 - bob, 22, Math.PI, 0);
      ctx.fill();
    }

    drawScoreHeader(ctx, s.bros[0].hp, s.bros[1].hp, 'HEARTS', names);

    // Cute Heart Life Icons
    for (let i = 0; i < 2; i++) {
      const hp = s.bros[i].hp;
      for (let h = 0; h < MAX_HP; h++) {
        const hx = i === 0 ? 132 + h * 28 : LOGICAL_W - 132 - h * 28;
        ctx.fillStyle = h < hp ? (i === 0 ? '#00D4FF' : '#FF3B5C') : '#381322';
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.arc(hx, 88, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  },

  _drawSlapper(ctx, b, tick) {
    const dir = b.slot === 0 ? 1 : -1;
    const baseX = b.slot === 0 ? 355 : 605;
    const suit = b.slot === 0 ? '#0284C7' : '#E11D48';
    const bowtie = '#FFD600';
    const skin = '#FDE0C2';

    let headY = SLAP_LINE_Y;
    let bodyTopY = SLAP_LINE_Y + 34;
    let xOff = 0;

    if (b.phase === 'duck') {
      headY = SLAP_LINE_Y + 86;
      bodyTopY = headY + 28;
    } else if (b.phase === 'duckRecover') {
      headY = SLAP_LINE_Y + 26;
      bodyTopY = headY + 32;
    } else if (b.phase === 'windup') {
      xOff = -dir * 20;
    } else if (b.phase === 'slap') {
      xOff = dir * 32;
    } else if (b.phase === 'whiff') {
      xOff = dir * 30;
      headY = SLAP_LINE_Y + 14;
    } else if (b.phase === 'hurt') {
      xOff = -dir * 34 + Math.sin(tick * 2.1) * 7;
    }

    const cx = baseX + xOff;
    ctx.save();

    // Snappy Game-Show Tuxedo Blazer + White Shirt V + Bowtie!
    ctx.fillStyle = suit;
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 34, bodyTopY, 68, STAGE_Y - bodyTopY, 10);
    ctx.fill();
    ctx.stroke();

    // White shirt collar & quirky bowtie
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(cx - 12, bodyTopY); ctx.lineTo(cx + 12, bodyTopY); ctx.lineTo(cx, bodyTopY + 26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = bowtie;
    ctx.beginPath();
    ctx.moveTo(cx - 10, bodyTopY + 2); ctx.lineTo(cx, bodyTopY + 8); ctx.lineTo(cx - 10, bodyTopY + 14);
    ctx.moveTo(cx + 10, bodyTopY + 2); ctx.lineTo(cx, bodyTopY + 8); ctx.lineTo(cx + 10, bodyTopY + 14);
    ctx.fill();

    // Expressive Contestant Head right on SLAP_LINE_Y (or cleanly under when ducking!)
    ctx.fillStyle = skin;
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, headY, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Quirky Hair: P1 gets a bouncy retro pompadour, P2 gets cool anime spikes!
    ctx.fillStyle = b.slot === 0 ? '#1E293B' : '#451A03';
    if (b.slot === 0) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * 4, headY - 28, 30, 14, dir * -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 28, headY - 14);
      ctx.lineTo(cx - 20, headY - 40); ctx.lineTo(cx - 6, headY - 26);
      ctx.lineTo(cx + 4, headY - 44); ctx.lineTo(cx + 14, headY - 24);
      ctx.lineTo(cx + 28, headY - 34); ctx.lineTo(cx + 28, headY - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Glowing red slap mark on cheek when hit!
    if (b.cheekFlash > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${Math.min(0.8, b.cheekFlash / 35)})`;
      ctx.beginPath();
      ctx.ellipse(cx + dir * 10, headY + 10, 13, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Funny Expressive Eyes & Mouth
    const ex = cx + dir * 11;
    if (b.phase === 'hurt' || b.phase === 'whiff') {
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ex - 6, headY - 8); ctx.lineTo(ex + 6, headY + 4);
      ctx.moveTo(ex + 6, headY - 8); ctx.lineTo(ex - 6, headY + 4);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(ex, headY + 14, 6, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(ex, headY - 4, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1C1917';
      ctx.beginPath(); ctx.arc(ex + dir * 2.5, headY - 4, 4, 0, Math.PI * 2); ctx.fill();
      // Determined eyebrow when winding up, smug smile when ducking!
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      if (b.phase === 'duck') {
        ctx.arc(ex - dir * 2, headY + 11, 7, 0.2, Math.PI - 0.2);
      } else {
        ctx.moveTo(ex - 6, headY + 13); ctx.lineTo(ex + 6, headY + 13);
      }
      ctx.stroke();
    }

    // Spinning dizzy stars on whiff!
    if (b.phase === 'whiff') {
      for (let k = 0; k < 3; k++) {
        const a = tick * 0.16 + k * 2.09;
        ctx.fillStyle = '#FFE66D';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 32, headY - 42 + Math.sin(a) * 8, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Arm & Crisp White Game-Show Slap Glove
    let handX = cx + dir * 40;
    let handY = bodyTopY + 34;
    let handR = 16;

    if (b.phase === 'windup') {
      const chargePct = Math.min(1, b.holdTicks / MAX_HOLD);
      const readyToRelease = b.holdTicks >= MIN_WINDUP;
      handX = cx - dir * (68 + chargePct * 26);
      handY = SLAP_LINE_Y;
      handR = 22;

      ctx.strokeStyle = readyToRelease ? '#FF3B5C' : '#FFE66D';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(handX, handY, 31, -Math.PI / 2, -Math.PI / 2 + chargePct * Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = readyToRelease ? '#FF3B5C' : '#FFE66D';
      ctx.font = '900 32px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(readyToRelease ? '!' : '...', handX, handY - 38);
    } else if (b.phase === 'slap') {
      handX = cx + dir * 195;
      handY = SLAP_LINE_Y;
      handR = 24;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(Math.min(cx, handX), SLAP_LINE_Y - 14, Math.abs(handX - cx), 28);
    } else if (b.phase === 'whiff') {
      handX = cx + dir * 82;
      handY = SLAP_LINE_Y + 42;
    }

    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, bodyTopY + 18); ctx.lineTo(handX, handY); ctx.stroke();
    ctx.strokeStyle = suit;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = b.phase === 'windup' ? '#FFE66D' : '#FFFFFF';
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(handX, handY, handR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Unmistakable State Bar
    if (b.phase === 'whiff') {
      const pct = b.timer / WHIFF_STUN;
      ctx.fillStyle = '#1C1917';
      ctx.fillRect(cx - 44, 154, 88, 10);
      ctx.fillStyle = '#FFE66D';
      ctx.fillRect(cx - 44, 154, 88 * pct, 10);
      ctx.fillStyle = '#FFE66D';
      ctx.font = '900 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STUNNED! SLAP EM!', cx, 146);
    } else if (b.phase === 'windup') {
      ctx.fillStyle = b.holdTicks >= MIN_WINDUP ? '#FFE66D' : '#FFFFFF';
      ctx.font = '900 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.holdTicks >= MIN_WINDUP ? 'INCOMING! (OPEN!)' : 'WINDING UP...', cx, 146);
    } else if (b.phase === 'duck') {
      ctx.fillStyle = '#00F5A0';
      ctx.font = '900 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DUCKING!', cx, SLAP_LINE_Y + 46);
    }

    ctx.restore();
  }
};
