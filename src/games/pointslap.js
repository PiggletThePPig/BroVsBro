// POINT SLAP — Rock-Paper-Scissors -> 3, 2, 1 POINT! -> BOOM SLAP! (Acchi Muite Hoi!)
// Win RPS to go first! Match your rival's direction to SLAP them & go again; miss and turns SWAP!
// Keep slapping until someone's face turns RED RED RED (3 Slaps)!

import { BTN, LOGICAL_W, LOGICAL_H } from '../engine/input.js';
import { drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const RPS_COUNT_TICKS = 110; // ~1.8s crisp "ROCK... PAPER... SCISSORS!"
const POINT_COUNT_TICKS = 105; // ~1.75s crisp "3... 2... 1... POINT!"
const REVEAL_TICKS = 64;
const SLAPS_TO_WIN = 3;

const DIR_LABELS = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
const RPS_LABELS = ['ROCK', 'PAPER', 'SCISSORS'];

export const pointslap = {
  id: 'pointslap',
  name: 'POINT SLAP',
  command: 'POINT & SLAP!',
  tagline: 'Win RPS to attack! On 3-2-1 pick a direction — match your rival to BOOM SLAP & go again! 3 slaps = RED FACE KO!',
  accent: '#FF2E63',
  controls: [
    { keys: 'A / W / D', label: 'RPS: Rock / Paper / Scissors' },
    { keys: 'W / A / S / D', label: 'Point / Look (Up, Left, Down, Right)' }
  ],
  usesPointer: false,

  init(seed) {
    return {
      rng: (seed ^ 0x6789abcd) >>> 0,
      tick: 0,
      phase: 'rps_pick', // rps_pick | rps_reveal | point_pick | point_reveal
      phaseTick: 0,
      attacker: 0, // 0 = P1, 1 = P2
      slapsTaken: [0, 0], // 0..3 -> face gets redder and redder!
      rpsChoice: [0, 0],  // 0=Rock, 1=Paper, 2=Scissors
      dirChoice: [0, 0],  // 0=UP, 1=DOWN, 2=LEFT, 3=RIGHT
      lastMatched: false,
      bannerMsg: '',
      subMsg: '',
      slapAnim: 0,
      winner: 0,
      winReason: ''
    };
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    const inputs = [in0, in1];
    s.phaseTick++;
    if (s.slapAnim > 0) s.slapAnim--;

    // === PHASE 1: ROCK PAPER SCISSORS (Determine First Attacker!) ===
    if (s.phase === 'rps_pick') {
      // Secretly record latest held choice (A=Rock, W=Paper, D=Scissors)
      for (let i = 0; i < 2; i++) {
        const b = inputs[i].b;
        if (b & BTN.LEFT) s.rpsChoice[i] = 0;
        else if (b & BTN.UP) s.rpsChoice[i] = 1;
        else if (b & BTN.RIGHT) s.rpsChoice[i] = 2;
      }

      if (s.phaseTick === 1 || s.phaseTick === 36 || s.phaseTick === 72) {
        events.push({ id: `ps-rb-${s.tick}`, type: 'tick' });
      }

      if (s.phaseTick >= RPS_COUNT_TICKS) {
        s.phase = 'rps_reveal';
        s.phaseTick = 0;
        const c0 = s.rpsChoice[0];
        const c1 = s.rpsChoice[1];
        if (c0 === c1) {
          s.bannerMsg = `TIE! (${RPS_LABELS[c0]})`;
          s.subMsg = 'SHOOT AGAIN!';
          events.push({ id: `ps-rt-${s.tick}`, type: 'clang', shake: 4 });
        } else if ((c0 === 0 && c1 === 2) || (c0 === 1 && c1 === 0) || (c0 === 2 && c1 === 1)) {
          s.attacker = 0;
          s.bannerMsg = 'BRO 1 WINS RPS!';
          s.subMsg = 'BRO 1 POINTS FIRST!';
          events.push({ id: `ps-r0-${s.tick}`, type: 'go', popup: 'P1 TURN!', x: 280, y: 170, color: '#00D4FF', shake: 6 });
        } else {
          s.attacker = 1;
          s.bannerMsg = 'BRO 2 WINS RPS!';
          s.subMsg = 'BRO 2 POINTS FIRST!';
          events.push({ id: `ps-r1-${s.tick}`, type: 'go', popup: 'P2 TURN!', x: 680, y: 170, color: '#FF3B5C', shake: 6 });
        }
      }
      return;
    }

    if (s.phase === 'rps_reveal') {
      if (s.phaseTick >= 56) {
        if (s.rpsChoice[0] === s.rpsChoice[1]) {
          s.phase = 'rps_pick';
          s.phaseTick = 0;
        } else {
          s.phase = 'point_pick';
          s.phaseTick = 0;
          s.dirChoice = [0, 1]; // Default opposite directions if untouched
        }
      }
      return;
    }

    // === PHASE 2: 3, 2, 1 — BOTH PLAYERS POINT / LOOK! ===
    if (s.phase === 'point_pick') {
      for (let i = 0; i < 2; i++) {
        const b = inputs[i].b;
        if (b & BTN.UP) s.dirChoice[i] = 0;
        else if (b & BTN.DOWN) s.dirChoice[i] = 1;
        else if (b & BTN.LEFT) s.dirChoice[i] = 2;
        else if (b & BTN.RIGHT) s.dirChoice[i] = 3;
      }

      if (s.phaseTick === 1 || s.phaseTick === 34 || s.phaseTick === 68) {
        events.push({ id: `ps-pb-${s.tick}`, type: 'tick' });
      }

      if (s.phaseTick >= POINT_COUNT_TICKS) {
        s.phase = 'point_reveal';
        s.phaseTick = 0;
        const atk = s.attacker;
        const def = 1 - atk;
        const matched = s.dirChoice[atk] === s.dirChoice[def];
        s.lastMatched = matched;

        if (matched) {
          // BOOM!! SLAP!! Attacker goes AGAIN!
          s.slapsTaken[def]++;
          s.slapAnim = 42;
          const level = s.slapsTaken[def];
          s.bannerMsg = level >= SLAPS_TO_WIN ? 'RED RED RED!! K.O.!!' : `BOOM SLAP!! (${level}/${SLAPS_TO_WIN})`;
          s.subMsg = level >= SLAPS_TO_WIN ? `BRO ${atk + 1} READS THEIR SOUL!` : `BRO ${atk + 1} GOES AGAIN!!`;
          events.push({
            id: `ps-slp-${s.tick}`,
            type: 'bigSlap',
            popup: level >= SLAPS_TO_WIN ? 'TOMATO KO!!' : 'BOOM SLAP!!',
            x: def === 0 ? 275 : 685,
            y: 220,
            color: '#FF2E63',
            scale: 1.25,
            shake: 14,
            flash: 0.35,
            flashColor: '#FF2E63',
            burst: 24,
            ring: 50
          });
        } else {
          // MISSED! SWAP TURNS!
          s.bannerMsg = 'DODGED! SWAP TURNS!';
          s.subMsg = `NOW IT'S BRO ${def + 1}'S TURN TO POINT!`;
          events.push({
            id: `ps-ms-${s.tick}`,
            type: 'whoosh',
            popup: 'SAFE!',
            x: def === 0 ? 275 : 685,
            y: 210,
            color: '#00F5A0',
            burst: 10
          });
        }
      }
      return;
    }

    if (s.phase === 'point_reveal') {
      if (s.phaseTick >= REVEAL_TICKS) {
        const atk = s.attacker;
        const def = 1 - atk;
        if (s.slapsTaken[def] >= SLAPS_TO_WIN) {
          s.winner = atk + 1;
          s.winReason = 'LEFT THEIR FACE RED RED RED!';
          events.push({ id: `ps-win-${s.tick}`, type: 'win' });
        } else {
          if (!s.lastMatched) {
            s.attacker = def; // Swap turns!
          }
          s.phase = 'point_pick';
          s.phaseTick = 0;
          s.dirChoice = [0, 1];
        }
      }
    }
  },

  botInput(s, slot) {
    let b = 0;
    let h = (s.rng ^ (slot === 0 ? 0x27d4eb2d : 0x85ebca6b) ^ Math.imul(s.tick + 17, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    if (s.phase === 'rps_pick' && s.phaseTick === 20) {
      const pick = h % 3;
      b = pick === 0 ? BTN.LEFT : pick === 1 ? BTN.UP : BTN.RIGHT;
    } else if (s.phase === 'point_pick' && s.phaseTick === 24) {
      const dir = h % 4;
      b = dir === 0 ? BTN.UP : dir === 1 ? BTN.DOWN : dir === 2 ? BTN.LEFT : BTN.RIGHT;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, localSlot, names, sessionMode = 'bot') {
    // === POP-ART WARIOWARE / RHYTHM HEAVEN SUNBURST ARENA ===
    const isRps = s.phase === 'rps_pick' || s.phase === 'rps_reveal';
    const bgA = isRps ? '#FFF3B0' : s.attacker === 0 ? '#CCFBF1' : '#FFE4E6';
    const bgB = isRps ? '#FDE047' : s.attacker === 0 ? '#99F6E4' : '#FECDD3';

    ctx.fillStyle = bgA;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Rotating retro comic sunburst rays behind the showdown!
    ctx.save();
    ctx.translate(LOGICAL_W / 2, 290);
    ctx.rotate(s.tick * 0.004);
    ctx.fillStyle = bgB;
    const rays = 16;
    for (let r = 0; r < rays; r++) {
      const a0 = (r / rays) * Math.PI * 2;
      const a1 = ((r + 0.5) / rays) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 680, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Comic frame border
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 58, LOGICAL_W - 28, LOGICAL_H - 72);

    // Draw Both Expressive Close-Up Bros!
    for (let i = 0; i < 2; i++) {
      this._drawCharacter(ctx, s, i, localSlot, sessionMode);
    }

    // Center Beat Callout ("ROCK! PAPER! SCISSORS!" or "3... 2... 1... POINT!")
    if (s.phase === 'rps_pick') {
      const beat = s.phaseTick < 36 ? 'ROCK...' : s.phaseTick < 72 ? 'PAPER...' : 'SCISSORS!';
      this._drawCenterCallout(ctx, beat, 'A=ROCK · W=PAPER · D=SCISSORS', '#18181B', '#FFFFFF');
    } else if (s.phase === 'point_pick') {
      const beat = s.phaseTick < 34 ? '3...' : s.phaseTick < 68 ? '2...' : '1... PICK!';
      const roleNote = `BRO ${s.attacker + 1} POINTS · BRO ${2 - s.attacker} LOOKS AWAY!`;
      this._drawCenterCallout(ctx, beat, roleNote, s.attacker === 0 ? '#0284C7' : '#E11D48', '#FFFFFF');
    }

    // Top Score Header (Slaps landed out of 3!)
    drawScoreHeader(ctx, s.slapsTaken[1], s.slapsTaken[0], `FIRST TO ${SLAPS_TO_WIN} SLAPS`, names);

    if ((s.phase === 'rps_reveal' || s.phase === 'point_reveal') && s.bannerMsg) {
      drawRoundBanner(ctx, s.bannerMsg, s.subMsg, s.lastMatched && s.phase === 'point_reveal' ? '#FF2E63' : '#FFD600');
    }
  },

  _drawCharacter(ctx, s, slot, localSlot, sessionMode) {
    const cx = slot === 0 ? 245 : LOGICAL_W - 245;
    const cy = 325;
    const dir = slot === 0 ? 1 : -1;
    const slaps = s.slapsTaken[slot];
    const isAttacker = s.phase.startsWith('point') && s.attacker === slot;
    const isDefender = s.phase.startsWith('point') && s.attacker !== slot;
    const revealed = s.phase === 'point_reveal';
    const rpsRev = s.phase === 'rps_reveal';
    const hitShake = s.slapAnim > 12 && isDefender && s.lastMatched ? Math.sin(s.tick * 2.4) * 10 : 0;

    // Progressive Face Redness! Normal -> Rosy -> Crimson -> BLAZING RED RED RED!
    const skinTones = ['#FDE0C2', '#FCA5A5', '#EF4444', '#B91C1C'];
    const faceCol = skinTones[Math.min(3, slaps)];
    const outfitCol = slot === 0 ? '#0284C7' : '#E11D48';

    ctx.save();
    ctx.translate(cx + hitShake, cy);

    // Role Badge above head
    if (s.phase.startsWith('point')) {
      ctx.fillStyle = isAttacker ? '#FFD600' : '#18181B';
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-78, -196, 156, 26, 13);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isAttacker ? '#18181B' : '#FFFFFF';
      ctx.font = '900 12px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isAttacker ? '👆 YOUR TURN: POINT!' : '👀 LOOK AWAY!', 0, -183);
    }

    // Stylish Varsity Jacket Shoulders + Crisp Collar Lapels + Star Pin!
    ctx.fillStyle = outfitCol;
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-84, 62, 168, 136, 36);
    ctx.fill();
    ctx.stroke();
    // Cream varsity sleeves & crisp V-neck undershirt
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.moveTo(-26, 62); ctx.lineTo(26, 62); ctx.lineTo(0, 108);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Gold lapel pin
    ctx.fillStyle = '#FACC15';
    ctx.beginPath(); ctx.arc(dir * 38, 96, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Neck with subtle chin shadow
    ctx.fillStyle = faceCol;
    ctx.fillRect(-18, 50, 36, 22);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(-18, 50, 36, 8);

    // Ears
    ctx.fillStyle = faceCol;
    ctx.beginPath();
    ctx.arc(-70, 0, 16, 0, Math.PI * 2);
    ctx.arc(70, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Steaming kettle puffs out of ears at 2+ slaps!!
    if (slaps >= 2) {
      const puff = (s.tick * 1.4) % 28;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * (88 + puff), -8 - puff * 0.5, 8 + (slaps === 3 ? 4 : 0), 0, Math.PI * 2);
        ctx.fill();
        if (slaps === 3) {
          ctx.beginPath();
          ctx.arc(side * (104 + puff * 0.8), -20 - puff * 0.7, 11, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Head! Shifts cleanly toward looked direction when Defender reveals!
    let lookX = 0;
    let lookY = 0;
    if (revealed && isDefender) {
      const d = s.dirChoice[slot];
      if (d === 0) lookY = -22;
      else if (d === 1) lookY = 22;
      else if (d === 2) lookX = -26;
      else if (d === 3) lookX = 26;
    }

    ctx.fillStyle = faceCol;
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Expressive Character Hairstyles (P1: Spiky Anime + Headband, P2: Wild Retro Pompadour!)
    ctx.fillStyle = slot === 0 ? '#1E293B' : '#451A03';
    if (slot === 0) {
      ctx.beginPath();
      ctx.moveTo(-72, -14);
      ctx.lineTo(-56, -86); ctx.lineTo(-26, -64);
      ctx.lineTo(-4, -96); ctx.lineTo(18, -64);
      ctx.lineTo(48, -88); ctx.lineTo(72, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Snappy yellow headband!
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(-70, -40, 140, 12);
      ctx.strokeRect(-70, -40, 140, 12);
    } else {
      ctx.beginPath();
      ctx.ellipse(-6, -66, 74, 30, -0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Hair highlight sheen
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath(); ctx.ellipse(-18, -74, 34, 8, -0.14, 0, Math.PI * 2); ctx.fill();
    }

    // Cheek Blush Marks (grow bigger & deeper red with each slap!)
    if (slaps >= 1) {
      ctx.fillStyle = slaps >= 3 ? '#7F1D1D' : '#DC2626';
      ctx.globalAlpha = 0.38 + slaps * 0.16;
      ctx.beginPath();
      ctx.ellipse(-36 + lookX * 0.5, 22 + lookY * 0.4, 17 + slaps * 3, 11 + slaps * 2, 0, 0, Math.PI * 2);
      ctx.ellipse(36 + lookX * 0.5, 22 + lookY * 0.4, 17 + slaps * 3, 11 + slaps * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Expressive Quirky Eyes, Bolder Eyebrows & Nose!
    const eyeY = -6 + lookY * 0.85;
    const eyeBaseX = lookX * 0.9;
    const gotSlapped = s.slapAnim > 0 && isDefender && s.lastMatched;

    for (const exOff of [-22, 22]) {
      if (gotSlapped || slaps >= 3) {
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(eyeBaseX + exOff - 8, eyeY - 7);
        ctx.lineTo(eyeBaseX + exOff + 6, eyeY);
        ctx.lineTo(eyeBaseX + exOff - 8, eyeY + 7);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 2.25;
        ctx.beginPath();
        ctx.ellipse(eyeBaseX + exOff, eyeY, 13, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#18181B';
        ctx.beginPath();
        ctx.arc(eyeBaseX + exOff + lookX * 0.25, eyeY + lookY * 0.25, 6.5, 0, Math.PI * 2);
        ctx.fill();
        // Cute anime eye sparkle!
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(eyeBaseX + exOff + lookX * 0.25 - 2, eyeY + lookY * 0.25 - 3, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Bold Expressive Eyebrow!
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const browTilt = isAttacker ? (exOff < 0 ? 5 : -5) : (exOff < 0 ? -4 : 4);
        ctx.moveTo(eyeBaseX + exOff - 12, eyeY - 22 - browTilt * 0.5);
        ctx.lineTo(eyeBaseX + exOff + 12, eyeY - 22 + browTilt * 0.5);
        ctx.stroke();
      }
    }

    // Little Cartoon Nose
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(eyeBaseX, 12 + lookY * 0.7, 4, 0, Math.PI);
    ctx.stroke();

    // Mouth
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (gotSlapped) {
      ctx.fillStyle = '#7F1D1D';
      ctx.ellipse(eyeBaseX, 34 + lookY * 0.5, 16, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (revealed && isDefender && !s.lastMatched) {
      // Smug relief grin!
      ctx.arc(eyeBaseX, 26 + lookY * 0.5, 16, 0.15, Math.PI - 0.15);
      ctx.stroke();
    } else {
      ctx.moveTo(eyeBaseX - 12, 32 + lookY * 0.5);
      ctx.lineTo(eyeBaseX + 12, 32 + lookY * 0.5);
      ctx.stroke();
    }

    // === RPS HAND REVEAL ===
    if (rpsRev) {
      const icons = ['✊ ROCK', '✋ PAPER', '✌️ SCISSORS'];
      this._drawBubble(ctx, dir * 96, -12, icons[s.rpsChoice[slot]], '#FFFFFF', '#18181B');
    } else if (s.phase === 'rps_pick' && sessionMode !== 'local' && slot === localSlot) {
      const icons = ['✊ ROCK', '✋ PAPER', '✌️ SCISSORS'];
      this._drawBubble(ctx, 0, 126, `LOCKED: ${icons[s.rpsChoice[slot]]}`, '#18181B', '#FFD600');
    }

    // === POINTING HAND & DIRECTION REVEAL ===
    if (revealed) {
      const d = s.dirChoice[slot];
      const arrows = ['⬆️ UP', '⬇️ DOWN', '⬅️ LEFT', '➡️ RIGHT'];
      if (isAttacker) {
        this._drawGiantPointHand(ctx, dir * 110, 6, d, outfitCol);
        this._drawBubble(ctx, 0, 126, `POINTED ${arrows[d]}`, '#FFD600', '#18181B');
      } else {
        this._drawBubble(ctx, 0, 126, `LOOKED ${arrows[d]}`, s.lastMatched ? '#FF2E63' : '#00F5A0', '#18181B');
      }
    } else if (s.phase === 'point_pick' && sessionMode !== 'local' && slot === localSlot) {
      const arrows = ['⬆️ UP', '⬇️ DOWN', '⬅️ LEFT', '➡️ RIGHT'];
      this._drawBubble(ctx, 0, 126, `YOUR PICK: ${arrows[s.dirChoice[slot]]}`, '#18181B', '#FFD600');
    }

    ctx.restore();
  },

  _drawGiantPointHand(ctx, x, y, dirIdx, accent) {
    const angles = [-Math.PI / 2, Math.PI / 2, Math.PI, 0]; // UP, DOWN, LEFT, RIGHT
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angles[dirIdx]);

    // Sleek cartoon/pop-art pointing gloved hand!
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    // Palm fist base
    ctx.beginPath();
    ctx.roundRect(-24, -20, 34, 40, 12);
    ctx.fill();
    ctx.stroke();
    // Long pointing index finger!
    ctx.fillStyle = '#FFD600';
    ctx.beginPath();
    ctx.roundRect(4, -10, 44, 18, 9);
    ctx.fill();
    ctx.stroke();
    // Cuff
    ctx.fillStyle = accent;
    ctx.fillRect(-34, -18, 12, 36);
    ctx.strokeRect(-34, -18, 12, 36);
    ctx.restore();
  },

  _drawBubble(ctx, x, y, text, bg, fg) {
    ctx.save();
    ctx.font = '900 15px "Chakra Petch", sans-serif';
    const w = Math.max(126, ctx.measureText(text).width + 26);
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 16, w, 32, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
    ctx.restore();
  },

  _drawCenterCallout(ctx, big, sub, bg, fg) {
    ctx.save();
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_W / 2 - 170, 74, 340, 62, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.font = '900 28px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(big, LOGICAL_W / 2, 98);
    ctx.fillStyle = '#FFD600';
    ctx.font = '700 11px "Chakra Petch", sans-serif';
    ctx.fillText(sub, LOGICAL_W / 2, 123);
    ctx.restore();
  }
};
