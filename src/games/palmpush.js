// PALM PUSH — Tactile 1-Button Push-Hands Balance Mind-Game!
// Standing arm's-length apart on planted feet; palms only!
//   • Release SPACE = LOOSE (hands yield softly — visually identical to Stiff!)
//   • Hold SPACE = STIFF (firm hands; most vulnerable RIGHT as you stiffen!)
//   • Double-Tap & Hold SPACE = CHARGE PUSH (quick double-tap = token push; 3s+ hold = huge push!)
//   • Both Push = Biggest clash — whoever pushed FIRST has the momentum advantage!
//   • Subtle natural ankle wobble: light pushes finish wobbling rivals; rocking forward boosts your push!

import { clamp, dCos, dSin } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const FLOOR_Y = 434;
const P1_FOOT_X = 362;
const P2_FOOT_X = LOGICAL_W - 362;
const TOPPLE_BACK = -0.68; // Radians backward -> topple over!
const TOPPLE_FWD = 0.68;   // Radians forward -> stumble face-first!
const DOUBLE_TAP_WINDOW = 22; // ~365ms comfortable double-tap window
const FRESH_STIFF_FRAMES = 18; // Prime vulnerability window right when stiffening!
const FULL_CHARGE_TICKS = 185; // ~3.08 seconds for full-power push!
const WINS_NEEDED = 2;

function makePusher(slot) {
  return {
    slot,
    mode: 'loose', // loose | stiff | charge | push | recover | fallen
    lean: 0,       // < 0 = leaning backward (danger!), > 0 = leaning forward (toward rival)
    leanVel: 0,
    freshStiff: 0,
    chargeTicks: 0,
    lastTapTick: -999,
    pushTimer: 0,
    pushStartTick: -999,
    pushPower: 0,
    pushResolved: false,
    recoverTimer: 0,
    handRecoil: 0,
    fallDir: -1,
    prevBits: 0
  };
}

export const palmpush = {
  id: 'palmpush',
  name: 'PALM PUSH',
  command: 'TOPPLE THEM!',
  tagline: 'Loose & Stiff look identical! Double-tap SPACE to token push, double-tap & HOLD (up to 3s) for power!',
  accent: '#F59E0B',
  controls: [
    { keys: 'RELEASE SPACE', label: 'Loose Hands (Yields to Pushes)' },
    { keys: 'HOLD SPACE', label: 'Stiff Hands (Looks Same as Loose!)' },
    { keys: 'DOUBLE-TAP SPACE', label: 'Token Push (Hold 2nd Tap to Charge!)' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x10293847) >>> 0,
      tick: 0,
      scores: [0, 0],
      hitstop: 0,
      roundPause: 0,
      roundMsg: '',
      subMsg: '',
      clashFlash: 0,
      winner: 0,
      winReason: '',
      bros: [makePusher(0), makePusher(1)]
    };
  },

  _resetRound(s) {
    s.roundPause = 0;
    s.roundMsg = '';
    s.subMsg = '';
    s.clashFlash = 0;
    s.bros = [makePusher(0), makePusher(1)];
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    if (s.hitstop > 0) {
      s.hitstop--;
      return;
    }

    if (s.clashFlash > 0) s.clashFlash--;

    if (s.roundPause > 0) {
      s.roundPause--;
      // Animate falling player tipping cleanly onto the tatami mat
      for (const b of s.bros) {
        if (b.mode === 'fallen') {
          b.leanVel += b.fallDir * 0.008;
          b.lean = clamp(b.lean + b.leanVel, -1.52, 1.52);
        } else {
          b.lean *= 0.92;
          b.leanVel *= 0.85;
        }
      }
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'MASTER OF PUSH HANDS!';
          events.push({ id: `pp-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'MASTER OF PUSH HANDS!';
          events.push({ id: `pp-w2-${s.tick}`, type: 'win' });
        } else {
          this._resetRound(s);
        }
      }
      return;
    }

    const inputs = [in0, in1];

    // 1. Process 1-Button State Machine (Loose / Stiff / Double-Tap Charge / Push Release)
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      const bits = inputs[i].b;
      const prev = b.prevBits;
      b.prevBits = bits;

      const held = (bits & BTN.ACT1) !== 0;
      const tapped = justPressed(bits, prev, BTN.ACT1);
      const released = ((prev & BTN.ACT1) !== 0) && !held;

      if (b.freshStiff > 0) b.freshStiff--;
      if (b.handRecoil > 0) b.handRecoil = Math.max(0, b.handRecoil - 0.12);

      if (b.mode === 'recover') {
        b.recoverTimer--;
        if (b.recoverTimer <= 0) {
          b.mode = held ? 'stiff' : 'loose';
          if (held) b.freshStiff = 10;
        }
      } else if (b.mode === 'push') {
        b.pushTimer--;
        if (b.pushTimer <= 0) {
          b.mode = 'recover';
          b.recoverTimer = 8;
        }
      } else if (b.mode === 'charge') {
        if (held) {
          b.chargeTicks = Math.min(240, b.chargeTicks + 1);
        } else {
          // RELEASED CHARGE -> UNLEASH PUSH!
          const rawRatio = clamp(b.chargeTicks / FULL_CHARGE_TICKS, 0, 1);
          // Token double-tap (~0-10 ticks) = 0.25 light push; 3s+ hold = 1.0 massive push!
          let power = 0.25 + 0.75 * Math.pow(rawRatio, 0.82);

          // Subtle Wobble Synergy: Pushing while rocking forward adds natural body momentum!
          if (b.leanVel > 0.002 || b.lean > 0.04) {
            const rockBonus = clamp(Math.max(0, b.leanVel) * 4.5 + Math.max(0, b.lean) * 0.28, 0, 0.24);
            power += rockBonus;
          } else if (b.lean < -0.18) {
            // Pushing while already leaning far back slightly weakens drive
            power *= 0.85;
          }

          b.mode = 'push';
          b.pushPower = power;
          b.pushStartTick = s.tick;
          b.pushTimer = 14;
          b.pushResolved = false;
          b.chargeTicks = 0;
          events.push({ id: `pp-sh-${s.tick}-${i}`, type: 'whoosh' });
        }
      } else {
        // Currently LOOSE or STIFF
        if (tapped) {
          if (s.tick - b.lastTapTick <= DOUBLE_TAP_WINDOW) {
            // DOUBLE TAP -> BEGIN CHARGING PUSH (stiffening makes you vulnerable!)
            b.mode = 'charge';
            b.chargeTicks = 0;
            b.freshStiff = FRESH_STIFF_FRAMES;
            b.lastTapTick = -999;
          } else {
            // FIRST TAP -> STIFFEN HANDS (looks identical to Loose!)
            b.mode = 'stiff';
            b.freshStiff = FRESH_STIFF_FRAMES;
            b.lastTapTick = s.tick;
          }
        } else if (b.mode === 'stiff' && released) {
          b.mode = 'loose';
        }
      }
    }

    // 2. Resolve Hand-to-Hand Momentum Transfer!
    const b0 = s.bros[0];
    const b1 = s.bros[1];
    // Contact occurs cleanly on frames 11..9 of push (3 frames after release!)
    const hit0 = b0.mode === 'push' && !b0.pushResolved && b0.pushTimer <= 11;
    const hit1 = b1.mode === 'push' && !b1.pushResolved && b1.pushTimer <= 11;

    if ((hit0 && b1.mode === 'push' && !b1.pushResolved) || (hit1 && b0.mode === 'push' && !b0.pushResolved)) {
      // === BOTH PLAYERS ARE PUSHING: MAXIMUM IMPACT CLASH! ===
      // Whoever started pushing FIRST holds the momentum advantage!
      b0.pushResolved = true;
      b1.pushResolved = true;
      b0.handRecoil = 1;
      b1.handRecoil = 1;
      s.clashFlash = 14;

      const lead0 = b1.pushStartTick - b0.pushStartTick; // >0 means P0 started FIRST!
      let eff0 = b0.pushPower;
      let eff1 = b1.pushPower;

      // Significant first-mover momentum bonus!
      if (lead0 > 0) {
        eff0 *= 1.38 + Math.min(0.24, lead0 * 0.05);
      } else if (lead0 < 0) {
        eff1 *= 1.38 + Math.min(0.24, (-lead0) * 0.05);
      }

      const diff = eff0 - eff1;
      const totalEnergy = (b0.pushPower + b1.pushPower) * 0.5;

      // Huge impact into the losing side; crisp shock recoil on the winner!
      if (Math.abs(diff) < 0.08) {
        // Dead-even clash -> both rock back hard into tense wobble!
        const shock = 0.026 + totalEnergy * 0.044;
        b0.leanVel -= shock;
        b1.leanVel -= shock;
        s.hitstop = 7;
        events.push({ id: `pp-cl-${s.tick}`, type: 'bigSlap', popup: 'EVEN CLASH!', x: LOGICAL_W / 2, y: 195, color: '#FFD600', shake: 9, burst: 16, ring: 42 });
      } else if (diff > 0) {
        // P0 started first / overpowered P1!
        b1.leanVel -= 0.036 + Math.min(0.085, (diff * 0.068 + totalEnergy * 0.038));
        b0.leanVel -= 0.008 + totalEnergy * 0.012;
        s.hitstop = 8;
        events.push({ id: `pp-c0-${s.tick}`, type: 'bigSlap', popup: lead0 > 0 ? 'FIRST MOMENTUM!' : 'OVERPOWERED!', x: LOGICAL_W / 2, y: 190, color: '#00D4FF', shake: 11, burst: 20, ring: 48 });
      } else {
        b0.leanVel -= 0.036 + Math.min(0.085, ((-diff) * 0.068 + totalEnergy * 0.038));
        b1.leanVel -= 0.008 + totalEnergy * 0.012;
        s.hitstop = 8;
        events.push({ id: `pp-c1-${s.tick}`, type: 'bigSlap', popup: lead0 < 0 ? 'FIRST MOMENTUM!' : 'OVERPOWERED!', x: LOGICAL_W / 2, y: 190, color: '#FF3B5C', shake: 11, burst: 20, ring: 48 });
      }
    } else {
      // === ONE-SIDED PUSH ===
      for (let i = 0; i < 2; i++) {
        const atk = s.bros[i];
        const def = s.bros[1 - i];
        if (atk.mode === 'push' && !atk.pushResolved && atk.pushTimer <= 11) {
          atk.pushResolved = true;
          atk.handRecoil = 0.8;
          def.handRecoil = 0.8;

          const pwr = atk.pushPower; // 0.25 (token) .. 1.24 (full + forward wobble!)
          const baseImpulse = 0.018 + pwr * 0.062;

          if (def.mode === 'loose') {
            // LOOSE HANDS: Yields softly! Minimal knockback to defender, attacker lunges forward!
            def.leanVel -= baseImpulse * 0.14;
            atk.leanVel += 0.01 + pwr * 0.032; // Big whiff into loose hands rocks attacker forward!
            s.hitstop = 2;
            events.push({
              id: `pp-ls-${s.tick}-${i}`,
              type: 'whoosh',
              popup: pwr > 0.65 ? 'SLIPPED!' : '',
              x: LOGICAL_W / 2,
              y: 205,
              color: '#94A3B8',
              burst: 4,
              grav: 0
            });
          } else if (def.freshStiff > 0) {
            // CAUGHT FRESHLY STIFFENING (tapping or double-tapping to charge!) -> HUGE TRANSFER!
            const transfer = baseImpulse * 1.38;
            def.leanVel -= transfer;
            def.mode = 'recover';
            def.recoverTimer = 14;
            def.chargeTicks = 0;
            s.hitstop = pwr > 0.55 ? 8 : 5;
            s.clashFlash = 10;
            events.push({
              id: `pp-fs-${s.tick}-${i}`,
              type: pwr > 0.5 ? 'bigSlap' : 'slap',
              popup: 'CAUGHT STIFF!',
              x: LOGICAL_W / 2,
              y: 195,
              color: '#FFD600',
              shake: 5 + pwr * 8,
              burst: 16,
              ring: 36
            });
          } else if (def.mode === 'charge') {
            // CAUGHT MID-CHARGE -> HEAVY TRANSFER & INTERRUPTS CHARGE!
            def.leanVel -= baseImpulse * 1.15;
            def.mode = 'recover';
            def.recoverTimer = 12;
            def.chargeTicks = 0;
            s.hitstop = 6;
            s.clashFlash = 8;
            events.push({
              id: `pp-cg-${s.tick}-${i}`,
              type: 'slap',
              popup: 'STUFFED!',
              x: LOGICAL_W / 2,
              y: 195,
              color: i === 0 ? '#00D4FF' : '#FF3B5C',
              shake: 4 + pwr * 7,
              burst: 14,
              ring: 30
            });
          } else {
            // SETTLED STIFF (already braced firmly) -> Solid moderate transfer
            def.leanVel -= baseImpulse * 0.78;
            atk.leanVel -= baseImpulse * 0.14;
            s.hitstop = pwr > 0.6 ? 5 : 3;
            events.push({
              id: `pp-st-${s.tick}-${i}`,
              type: 'punch',
              popup: pwr > 0.7 ? 'HEAVY SHOVE!' : '',
              x: LOGICAL_W / 2,
              y: 205,
              color: '#E2E8F0',
              shake: 2 + pwr * 5,
              burst: 9,
              ring: 22
            });
          }
        }
      }
    }

    // 3. Subtle Natural Ankle-Balance & Wobble Physics (Planted Feet!)
    for (let i = 0; i < 2; i++) {
      const b = s.bros[i];
      // Nonlinear restoring torque: firm near upright, weakens smoothly near tipping point!
      const edgeFactor = Math.max(0.18, 1 - (Math.abs(b.lean) / 0.66) * 0.72);
      const springK = 0.0112 * edgeFactor;
      // Gently underdamped -> realistic subtle rock-back-and-forth when pushed!
      const damping = (b.mode === 'stiff' && b.freshStiff === 0) ? 0.056 : 0.036;
      b.leanVel += -springK * b.lean - damping * b.leanVel;
      b.lean += b.leanVel;
    }

    // 4. Check Topple Conditions!
    const f0Back = b0.lean <= TOPPLE_BACK;
    const f0Fwd = b0.lean >= TOPPLE_FWD;
    const f1Back = b1.lean <= TOPPLE_BACK;
    const f1Fwd = b1.lean >= TOPPLE_FWD;
    const fallen0 = f0Back || f0Fwd;
    const fallen1 = f1Back || f1Fwd;

    if (fallen0 || fallen1) {
      s.roundPause = 76;
      if (fallen0) { b0.mode = 'fallen'; b0.fallDir = f0Back ? -1 : 1; }
      if (fallen1) { b1.mode = 'fallen'; b1.fallDir = f1Back ? -1 : 1; }

      if (fallen0 && fallen1) {
        s.roundMsg = 'DOUBLE TOPPLE · REPLAY!';
        s.subMsg = 'BOTH LOST THEIR FOOTING!';
        events.push({ id: `pp-ft2-${s.tick}`, type: 'boom', shake: 8 });
      } else if (fallen0) {
        s.scores[1]++;
        s.roundMsg = 'BRO 1 TOPPLED! BRO 2 SCORES!';
        s.subMsg = f0Fwd ? 'OVEREXTENDED INTO LOOSE HANDS!' : 'KNOCKED OFF THEIR FEET!';
        events.push({ id: `pp-ft0-${s.tick}`, type: 'bigSlap', popup: 'TIMBER!!', x: P1_FOOT_X - 40, y: 240, color: '#FF3B5C', shake: 11, burst: 20 });
      } else {
        s.scores[0]++;
        s.roundMsg = 'BRO 2 TOPPLED! BRO 1 SCORES!';
        s.subMsg = f1Fwd ? 'OVEREXTENDED INTO LOOSE HANDS!' : 'KNOCKED OFF THEIR FEET!';
        events.push({ id: `pp-ft1-${s.tick}`, type: 'bigSlap', popup: 'TIMBER!!', x: P2_FOOT_X + 40, y: 240, color: '#00D4FF', shake: 11, burst: 20 });
      }
    }
  },

  botInput(s, slot) {
    const me = s.bros[slot];
    const foe = s.bros[1 - slot];
    let b = 0;

    // Bot executes authentic double-tap charges, token wobble punishes, and loose baits!
    if (me.mode === 'charge') {
      const targetHold = foe.lean < -0.22
        ? 8 // Quick token push to finish a wobbling rival!
        : 28 + (((s.rng + slot * 31 + s.scores[0] * 17 + s.scores[1] * 23) >>> 0) % 135);
      if (me.chargeTicks < targetHold) b |= BTN.ACT1;
      return { b, ax: 480, ay: 270 };
    }

    // Complete second tap of a double-tap sequence!
    if (me.mode === 'loose' && s.tick - me.lastTapTick >= 3 && s.tick - me.lastTapTick <= 7) {
      b |= BTN.ACT1;
      return { b, ax: 480, ay: 270 };
    }

    // Release first tap quickly to allow double-tap
    if (me.mode === 'stiff' && s.tick - me.lastTapTick === 2 && ((s.rng + s.tick) % 3 !== 0)) {
      return { b: 0, ax: 480, ay: 270 };
    }

    // Decide whether to initiate a push (especially when rival is wobbling backward or we're rocking forward!)
    const goodMoment = foe.lean < -0.18 || me.lean > 0.08;
    const roll = ((s.tick * 29 + slot * 53 + s.rng) >>> 0) % 100;
    if (me.mode === 'loose' && ((goodMoment && roll < 7) || roll < 2)) {
      b |= BTN.ACT1;
    } else if (me.mode === 'stiff' && roll < 92) {
      b |= BTN.ACT1; // Hold steady stiff occasionally
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, localSlot, names, sessionMode = 'bot') {
    // === SUNLIT TATAMI ZEN DOJO STYLE (Warm Woodblock / Rhythm Heaven Charm!) ===
    // Warm cream shoji wall backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    bg.addColorStop(0, '#FDF6E3');
    bg.addColorStop(1, '#F2E4C4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LOGICAL_W, FLOOR_Y);

    // Shoji sliding paper screen lattice behind fighters
    ctx.strokeStyle = '#C9B38C';
    ctx.lineWidth = 2;
    for (let x = 80; x <= LOGICAL_W - 80; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, 60); ctx.lineTo(x, FLOOR_Y); ctx.stroke();
    }
    for (let y = 100; y < FLOOR_Y; y += 64) {
      ctx.beginPath(); ctx.moveTo(80, y); ctx.lineTo(LOGICAL_W - 80, y); ctx.stroke();
    }

    // Soft afternoon diagonal sunbeams pouring across the dojo
    ctx.save();
    ctx.fillStyle = 'rgba(255, 248, 210, 0.34)';
    ctx.beginPath();
    ctx.moveTo(180, 0); ctx.lineTo(380, 0); ctx.lineTo(240, FLOOR_Y); ctx.lineTo(40, FLOOR_Y);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(560, 0); ctx.lineTo(720, 0); ctx.lineTo(580, FLOOR_Y); ctx.lineTo(420, FLOOR_Y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Hanging Zen Calligraphy Scroll in center background ("押" = PUSH!)
    ctx.fillStyle = '#EFE3C8';
    ctx.strokeStyle = '#6B4E37';
    ctx.lineWidth = 2;
    ctx.fillRect(LOGICAL_W / 2 - 44, 72, 88, 124);
    ctx.strokeRect(LOGICAL_W / 2 - 44, 72, 88, 124);
    ctx.fillStyle = '#5C3A21';
    ctx.fillRect(LOGICAL_W / 2 - 50, 68, 100, 7);
    ctx.fillRect(LOGICAL_W / 2 - 50, 194, 100, 7);
    ctx.fillStyle = '#2B221B';
    ctx.font = '700 54px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('押', LOGICAL_W / 2, 136);

    // Cozy wooden tokonoma stand grounded on tatami holding a bonsai & tiny ceramic teapot!
    ctx.fillStyle = '#6B4226';
    ctx.strokeStyle = '#2B1B10';
    ctx.lineWidth = 2;
    ctx.fillRect(88, 360, 108, 12);
    ctx.strokeRect(88, 360, 108, 12);
    ctx.fillRect(96, 372, 10, FLOOR_Y - 372);
    ctx.strokeRect(96, 372, 10, FLOOR_Y - 372);
    ctx.fillRect(178, 372, 10, FLOOR_Y - 372);
    ctx.strokeRect(178, 372, 10, FLOOR_Y - 372);
    // Bonsai pot & gnarled trunk + lush foliage
    ctx.fillStyle = '#9A3412';
    ctx.fillRect(102, 342, 48, 18);
    ctx.strokeRect(102, 342, 48, 18);
    ctx.strokeStyle = '#5C3A21';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(126, 342); ctx.quadraticCurveTo(118, 326, 130, 314); ctx.stroke();
    ctx.fillStyle = '#3F6212';
    ctx.beginPath();
    ctx.arc(116, 316, 19, 0, Math.PI * 2);
    ctx.arc(138, 308, 17, 0, Math.PI * 2);
    ctx.arc(130, 322, 15, 0, Math.PI * 2);
    ctx.fill();
    // Tiny ceramic teapot beside bonsai
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(168, 352, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillRect(164, 341, 8, 3);

    // Woven Golden Tatami Mat Floor
    ctx.fillStyle = '#D7C48B';
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, LOGICAL_H - FLOOR_Y);
    ctx.fillStyle = '#334E3C'; // Dark woven tatami trim border
    ctx.fillRect(0, FLOOR_Y, LOGICAL_W, 10);
    ctx.strokeStyle = 'rgba(120, 100, 55, 0.25)';
    ctx.lineWidth = 1;
    for (let y = FLOOR_Y + 18; y < LOGICAL_H; y += 10) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(LOGICAL_W, y); ctx.stroke();
    }

    // Planted Foot Tape Markers (emphasizing feet CANNOT move!)
    for (const fx of [P1_FOOT_X, P2_FOOT_X]) {
      ctx.fillStyle = '#2D241E';
      ctx.fillRect(fx - 26, FLOOR_Y + 10, 52, 5);
    }

    // Center clash shockwave aura!
    if (s.clashFlash > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(245, 158, 11, ${s.clashFlash / 14})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(LOGICAL_W / 2, FLOOR_Y - 122, 26 + (14 - s.clashFlash) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw Both Push-Hands Fighters!
    // Note: Loose and Stiff look 100% IDENTICAL on the character!
    for (let i = 0; i < 2; i++) {
      this._drawDojoBro(ctx, s.bros[i], s.tick);
    }

    // Private Subtle Self-Only Stance & Charge Readout (NEVER revealed to opponent or couch screen-peek!)
    if (sessionMode !== 'local') {
      this._drawPrivateGauge(ctx, s.bros[localSlot], localSlot);
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.roundPause > 0 && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, s.subMsg, '#FFD600');
    }
  },

  _drawDojoBro(ctx, b, tick) {
    const dir = b.slot === 0 ? 1 : -1;
    const footX = b.slot === 0 ? P1_FOOT_X : P2_FOOT_X;
    const giMain = b.slot === 0 ? '#1D4ED8' : '#BE123C';
    const giTrim = b.slot === 0 ? '#38BDF8' : '#FB7185';
    const skin = '#FCD9B6';

    ctx.save();
    // Pivot ENTIRE body smoothly around the planted feet!
    ctx.translate(footX, FLOOR_Y + 8);
    // Subtle organic balance lean!
    ctx.rotate(dir * b.lean);

    // Shadow stays near base
    ctx.fillStyle = 'rgba(40, 30, 15, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 32, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Planted Tabi Socks / Sandals
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#2B221B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-20, -10, 40, 10, 4);
    ctx.fill();
    ctx.stroke();

    // Crisp Hakama / Dojo Trousers
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(-16, -78);
    ctx.lineTo(16, -78);
    ctx.lineTo(22, -8);
    ctx.lineTo(4, -8);
    ctx.lineTo(0, -48);
    ctx.lineTo(-4, -8);
    ctx.lineTo(-22, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dojo Gi Top with V-collar & black belt!
    ctx.fillStyle = giMain;
    ctx.beginPath();
    ctx.roundRect(-21, -146, 42, 72, 8);
    ctx.fill();
    ctx.stroke();

    // Sash Belt
    ctx.fillStyle = '#18181B';
    ctx.fillRect(-21, -86, 42, 10);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-21, -86, 42, 10);

    // Expressive Quirky Head (calm & unreadable during loose/stiff!)
    ctx.fillStyle = skin;
    ctx.strokeStyle = '#2B221B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -172, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Stylish Hair + Tied Headband
    ctx.fillStyle = '#1F1B18';
    ctx.beginPath();
    ctx.arc(0, -177, 23, Math.PI * 1.02, Math.PI * 1.98);
    ctx.fill();
    // Little topknot bun!
    ctx.beginPath();
    ctx.arc(-dir * 6, -200, 7, 0, Math.PI * 2);
    ctx.fill();

    // Colored Headband with fluttering tail
    ctx.fillStyle = giTrim;
    ctx.fillRect(-23, -183, 46, 7);
    ctx.strokeRect(-23, -183, 46, 7);
    ctx.beginPath();
    ctx.moveTo(-dir * 23, -180);
    ctx.lineTo(-dir * 42, -185 + Math.sin(tick * 0.14 + b.slot) * 3);
    ctx.lineTo(-dir * 38, -174 + Math.sin(tick * 0.14 + b.slot) * 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Calm focused face (only breaks composure when pushing or wobbling hard / falling!)
    const ex = dir * 9;
    ctx.fillStyle = '#1F1B18';
    if (b.mode === 'fallen') {
      // Spiral/X shocked eyes!
      ctx.strokeStyle = '#1F1B18';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ex - 4, -174); ctx.lineTo(ex + 4, -166);
      ctx.moveTo(ex + 4, -174); ctx.lineTo(ex - 4, -166);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex, -158, 5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(ex, -170, 3, 0, Math.PI * 2);
      ctx.fill();
      // Focused flat eyebrow
      ctx.strokeStyle = '#1F1B18';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ex - 6, -177);
      ctx.lineTo(ex + 7, b.mode === 'push' ? -174 : -177);
      ctx.stroke();
      // Mouth (subtle grin/ooh if wobbling strongly)
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (Math.abs(b.lean) > 0.34) {
        ctx.arc(ex, -158, 4, 0, Math.PI * 2);
      } else {
        ctx.moveTo(ex - 4, -159);
        ctx.lineTo(ex + 5, -159);
      }
      ctx.stroke();
    }

    // === ARMS & OPEN PALMS (Reach meets opponent's palms right at center!) ===
    // Loose & Stiff have the EXACT SAME calm resting palm position!
    let handReach = 88;
    let handY = -124;
    if (b.mode === 'push') {
      const thrust = b.pushTimer > 8 ? 1 : b.pushTimer / 8;
      handReach = 88 + thrust * (34 + b.pushPower * 18);
    } else if (b.mode === 'charge') {
      // Barely perceptible micro-pull only at very deep charge (>1.5s) — keeps mind-game razor tense!
      const deep = Math.max(0, (b.chargeTicks - 90) / 110);
      handReach = 88 - deep * 6;
      handY = -124 + Math.sin(tick * 1.4) * deep * 1.5;
    } else if (b.mode === 'fallen') {
      handReach = 55;
      handY = -168;
    }
    handReach -= b.handRecoil * 14;

    // Back arm (slightly offset for natural depth)
    ctx.strokeStyle = giMain;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dir * 6, -132);
    ctx.lineTo(dir * (handReach * 0.52), -114);
    ctx.lineTo(dir * (handReach - 4), handY - 6);
    ctx.stroke();

    // Front arm
    ctx.strokeStyle = '#2B221B';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(dir * 4, -128);
    ctx.lineTo(dir * (handReach * 0.48), -110);
    ctx.lineTo(dir * handReach, handY);
    ctx.stroke();
    ctx.strokeStyle = giMain;
    ctx.lineWidth = 9;
    ctx.stroke();

    // Upright Open Palm (Vertical striking palm!)
    ctx.fillStyle = skin;
    ctx.strokeStyle = '#2B221B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(dir * handReach - (dir === 1 ? 5 : 9), handY - 17, 14, 34, 5);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  },

  _drawPrivateGauge(ctx, me, slot) {
    // Only visible to YOU so you feel your exact loose/stiff/charge timing without telling your opponent!
    const x = slot === 0 ? 32 : LOGICAL_W - 212;
    const y = 78;
    ctx.save();
    ctx.fillStyle = 'rgba(24, 20, 16, 0.84)';
    ctx.strokeStyle = '#D7C48B';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, 180, 48, 8);
    ctx.fill();
    ctx.stroke();

    const stateLabel = me.mode === 'charge'
      ? `CHARGING · ${Math.min(100, Math.round((me.chargeTicks / FULL_CHARGE_TICKS) * 100))}%`
      : me.mode === 'stiff'
        ? (me.freshStiff > 0 ? 'STIFFENING (OPEN!)' : 'STIFF (FIRM)')
        : me.mode === 'push'
          ? 'PUSHING!'
          : 'LOOSE (RELAXED)';

    ctx.fillStyle = me.mode === 'charge' ? '#FFD600' : me.mode === 'stiff' ? '#38BDF8' : '#CBD5E1';
    ctx.font = '700 12px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`YOUR HANDS (SECRET)`, x + 10, y + 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(stateLabel, x + 10, y + 32);

    // Charge fill bar
    ctx.fillStyle = '#332B24';
    ctx.fillRect(x + 10, y + 38, 160, 5);
    if (me.mode === 'charge') {
      const pct = clamp(me.chargeTicks / FULL_CHARGE_TICKS, 0, 1);
      ctx.fillStyle = pct >= 0.95 ? '#FF3B5C' : '#FFD600';
      ctx.fillRect(x + 10, y + 38, 160 * pct, 5);
    }
    ctx.restore();
  }
};
