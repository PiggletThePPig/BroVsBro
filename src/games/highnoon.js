// HIGH NOON — Razor-Sharp Precision Western Quick Draw w/ Cheeky Fakeouts!
// Wait for DRAW!! First frame-accurate press wins; early press = FALSE START! Best of 3!

import { randInt, nextRand } from '../engine/detMath.js';
import { BTN, LOGICAL_W, LOGICAL_H, justPressed } from '../engine/input.js';
import { P_COLORS, drawBroHead, drawScoreHeader, drawRoundBanner } from '../engine/juice.js';

const WINS_NEEDED = 2;

export const highnoon = {
  id: 'highnoon',
  name: 'HIGH NOON',
  command: 'WAIT... DRAW!',
  tagline: 'Wait for the DRAW! signal and strike first! Ignore fakeouts — early press loses!',
  accent: '#FFD600',
  controls: [
    { keys: 'SPACE / CLICK', label: 'DRAW & STRIKE!' }
  ],
  usesPointer: true,

  init(seed) {
    const s = {
      rng: (seed ^ 0x77112233) >>> 0,
      tick: 0,
      scores: [0, 0],
      phase: 'wait',
      phaseTick: 0,
      drawDelay: 150,
      fakeoutAt: -1,
      fakeoutText: '',
      fakeoutShow: 0,
      roundPause: 0,
      roundMsg: '',
      subMsg: '',
      lastVictor: 0,
      foulPlayer: 0,
      winner: 0,
      winReason: '',
      prevBits: [0, 0],
      tumbleX: -40
    };
    this._setupRound(s);
    return s;
  },

  _setupRound(s) {
    s.phase = 'wait';
    s.phaseTick = 0;
    s.drawDelay = randInt(s, 115, 255);
    s.fakeoutAt = nextRand(s) < 0.52 ? randInt(s, 55, s.drawDelay - 42) : -1;
    const fakes = ['HOLD...', 'WAIT!', 'BLINK!', 'NOPE!'];
    s.fakeoutText = fakes[randInt(s, 0, fakes.length - 1)];
    s.fakeoutShow = 0;
    s.roundPause = 0;
    s.roundMsg = '';
    s.subMsg = '';
    s.lastVictor = 0;
    s.foulPlayer = 0;
    s.tumbleX = -40;
  },

  step(s, in0, in1, events) {
    s.tick++;
    if (s.winner !== 0) return;

    const tap0 = justPressed(in0.b, s.prevBits[0], BTN.ACT1);
    const tap1 = justPressed(in1.b, s.prevBits[1], BTN.ACT1);
    s.prevBits[0] = in0.b;
    s.prevBits[1] = in1.b;

    if (s.phase === 'resolved') {
      s.roundPause--;
      if (s.roundPause <= 0) {
        if (s.scores[0] >= WINS_NEEDED) {
          s.winner = 1;
          s.winReason = 'FASTEST DRAW IN THE WEST!';
          events.push({ id: `hn-w1-${s.tick}`, type: 'win' });
        } else if (s.scores[1] >= WINS_NEEDED) {
          s.winner = 2;
          s.winReason = 'FASTEST DRAW IN THE WEST!';
          events.push({ id: `hn-w2-${s.tick}`, type: 'win' });
        } else {
          this._setupRound(s);
        }
      }
      return;
    }

    s.phaseTick++;
    s.tumbleX += 2.0;
    if (s.tumbleX > LOGICAL_W + 60) s.tumbleX = -60;
    if (s.fakeoutShow > 0) s.fakeoutShow--;

    if (s.phase === 'wait') {
      if (s.fakeoutAt > 0 && s.phaseTick === s.fakeoutAt) {
        s.fakeoutShow = 30;
        events.push({ id: `hn-fk-${s.tick}`, type: 'fakeout', popup: s.fakeoutText, x: LOGICAL_W / 2, y: 185, color: '#FF9F1C' });
      }

      if (tap0 || tap1) {
        s.phase = 'resolved';
        s.roundPause = 82;
        if (tap0 && tap1) {
          s.roundMsg = 'DOUBLE FALSE START';
          s.subMsg = 'WAIT FOR THE SIGNAL';
          events.push({ id: `hn-df-${s.tick}`, type: 'fakeout', shake: 6 });
        } else if (tap0) {
          s.scores[1]++;
          s.foulPlayer = 1;
          s.lastVictor = 2;
          s.roundMsg = 'FALSE START · BRO 1 FOUL';
          s.subMsg = 'POINT TO BRO 2';
          events.push({ id: `hn-f0-${s.tick}`, type: 'slap', popup: 'TOO EARLY', x: 240, y: 240, color: '#FF3B5C', shake: 7 });
        } else {
          s.scores[0]++;
          s.foulPlayer = 2;
          s.lastVictor = 1;
          s.roundMsg = 'FALSE START · BRO 2 FOUL';
          s.subMsg = 'POINT TO BRO 1';
          events.push({ id: `hn-f1-${s.tick}`, type: 'slap', popup: 'TOO EARLY', x: 720, y: 240, color: '#FF3B5C', shake: 7 });
        }
        return;
      }

      if (s.phaseTick >= s.drawDelay) {
        s.phase = 'draw';
        s.phaseTick = 0;
        events.push({ id: `hn-go-${s.tick}`, type: 'go', flash: 0.35, flashColor: '#FFD600', shake: 5 });
      }
      return;
    }

    if (s.phase === 'draw') {
      if (tap0 || tap1) {
        const ms = Math.max(16, Math.round((s.phaseTick / 60) * 1000));
        s.phase = 'resolved';
        s.roundPause = 88;
        if (tap0 && tap1) {
          s.roundMsg = `FRAME TIE (${ms}ms)`;
          s.subMsg = 'RUN IT BACK';
          events.push({ id: `hn-tie-${s.tick}`, type: 'clang', popup: 'TIE!', x: LOGICAL_W / 2, y: 240, color: '#FFD600', shake: 8, ring: 38 });
        } else if (tap0) {
          s.scores[0]++;
          s.lastVictor = 1;
          s.roundMsg = `BRO 1 DRAWS FIRST · ${ms}ms`;
          s.subMsg = ms < 200 ? 'GODLIKE REFLEXES' : 'CLEAN SHOT';
          events.push({ id: `hn-s0-${s.tick}`, type: 'gunshot', popup: `${ms}ms`, x: 350, y: 250, color: P_COLORS[0].main, shake: 11, flash: 0.3, burst: 18, ring: 42 });
        } else {
          s.scores[1]++;
          s.lastVictor = 2;
          s.roundMsg = `BRO 2 DRAWS FIRST · ${ms}ms`;
          s.subMsg = ms < 200 ? 'GODLIKE REFLEXES' : 'CLEAN SHOT';
          events.push({ id: `hn-s1-${s.tick}`, type: 'gunshot', popup: `${ms}ms`, x: 610, y: 250, color: P_COLORS[1].main, shake: 11, flash: 0.3, burst: 18, ring: 42 });
        }
      } else if (s.phaseTick > 180) {
        s.phase = 'resolved';
        s.roundPause = 56;
        s.roundMsg = 'TOO SLOW · RETRY';
        s.subMsg = '';
      }
    }
  },

  botInput(s, slot) {
    let b = 0;
    const reactFrames = 14 + ((s.rng + s.scores[0] * 5 + s.scores[1] * 3 + slot * 7) % 8);
    if (s.phase === 'draw' && s.phaseTick >= reactFrames) {
      b |= BTN.ACT1;
    } else if (s.phase === 'wait' && s.fakeoutShow === 20 && ((s.rng >>> 3) % 7 === 0)) {
      b |= BTN.ACT1;
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // === SPAGHETTI-WESTERN PULP PAPER-CUTOUT SALOON STYLE ===
    const sky = ctx.createLinearGradient(0, 0, 0, 405);
    if (s.phase === 'draw') {
      sky.addColorStop(0, '#DC2626');
      sky.addColorStop(0.6, '#F97316');
      sky.addColorStop(1, '#FDE047');
    } else {
      sky.addColorStop(0, '#C2410C');
      sky.addColorStop(0.55, '#EA580C');
      sky.addColorStop(1, '#FDBA74');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Blazing Vintage Western Pulp Sun
    ctx.fillStyle = s.phase === 'draw' ? '#FFFFFF' : '#FEF08A';
    ctx.beginPath();
    ctx.arc(LOGICAL_W / 2, 235, s.phase === 'draw' ? 124 : 92, 0, Math.PI * 2);
    ctx.fill();

    // Layered Paper-Cutout Red Canyon Mesas
    ctx.fillStyle = '#9A3412';
    ctx.beginPath();
    ctx.moveTo(0, 400); ctx.lineTo(75, 295); ctx.lineTo(245, 295); ctx.lineTo(310, 400);
    ctx.lineTo(650, 400); ctx.lineTo(720, 275); ctx.lineTo(885, 275); ctx.lineTo(960, 400);
    ctx.closePath();
    ctx.fill();

    // Wooden Saloon Facade Silhouette in center distance
    ctx.fillStyle = '#5C2C1D';
    ctx.fillRect(390, 278, 180, 122);
    ctx.fillRect(410, 250, 140, 28);
    ctx.fillStyle = '#FDBA74';
    ctx.font = '900 13px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BRO SALOON', 480, 269);
    // Swinging saloon doors
    ctx.fillStyle = '#3B1A11';
    ctx.fillRect(458, 344, 44, 56);
    ctx.fillStyle = '#8C4329';
    ctx.fillRect(460, 354, 19, 36);
    ctx.fillRect(481, 354, 19, 36);

    // Saguaro Cacti with tiny pink blossoms!
    for (const [cx, cy, sc] of [[92, 400, 1], [865, 400, 0.9]]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      ctx.fillStyle = '#3F6212';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-10, -110, 20, 110, 10);
      ctx.roundRect(-34, -84, 24, 14, 7);
      ctx.roundRect(-34, -106, 14, 34, 7);
      ctx.roundRect(10, -70, 24, 14, 7);
      ctx.roundRect(20, -96, 14, 36, 7);
      ctx.fill();
      ctx.stroke();
      // Little cactus blossom
      ctx.fillStyle = '#FB7185';
      ctx.beginPath(); ctx.arc(0, -112, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Grumpy Perched Crow (flies squawking across on fakeout!)
    const crowX = s.fakeoutShow > 0 ? 340 + (30 - s.fakeoutShow) * 14 : 398;
    const crowY = s.fakeoutShow > 0 ? 220 - Math.sin(s.tick * 0.6) * 18 : 244;
    ctx.fillStyle = '#18181B';
    ctx.beginPath();
    ctx.ellipse(crowX, crowY, 11, 7, 0, 0, Math.PI * 2);
    ctx.arc(crowX + 10, crowY - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath(); ctx.moveTo(crowX + 15, crowY - 6); ctx.lineTo(crowX + 22, crowY - 4); ctx.lineTo(crowX + 15, crowY - 2); ctx.closePath(); ctx.fill();

    // Dusty Desert Street Ground
    ctx.fillStyle = '#B45309';
    ctx.fillRect(0, 400, LOGICAL_W, LOGICAL_H - 400);
    ctx.fillStyle = '#D97706';
    ctx.fillRect(0, 400, LOGICAL_W, 12);
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 400); ctx.lineTo(LOGICAL_W, 400); ctx.stroke();

    // Rolling Spiky Tumbleweed!
    ctx.save();
    ctx.translate(s.tumbleX, 384 - Math.abs(Math.sin(s.tick * 0.14)) * 16);
    ctx.rotate(s.tick * 0.12);
    ctx.strokeStyle = '#5C3A21';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
    for (let a = 0; a < 6; a++) {
      const ang = (a / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 4, Math.sin(ang) * 4);
      ctx.lineTo(Math.cos(ang) * 15, Math.sin(ang) * 15);
      ctx.stroke();
    }
    ctx.restore();

    // Quirky Mustachioed Outlaw Bros in Striped Ponchos!
    for (let i = 0; i < 2; i++) {
      const bx = i === 0 ? 225 : LOGICAL_W - 225;
      const dir = i === 0 ? 1 : -1;
      const won = s.lastVictor === i + 1;
      const lost = s.lastVictor !== 0 && s.lastVictor !== i + 1;
      const fouled = s.foulPlayer === i + 1;
      const ponchoA = i === 0 ? '#0284C7' : '#BE123C';
      const ponchoB = '#FDE047';

      ctx.save();
      ctx.translate(bx, 402);
      if (lost) ctx.rotate(-dir * 0.42);

      // Cowboy Boots
      ctx.fillStyle = '#451A03';
      ctx.fillRect(-16, -16, 12, 16);
      ctx.fillRect(4, -16, 12, 16);

      // Striped Serape Poncho!
      ctx.fillStyle = ponchoA;
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-30, -14); ctx.lineTo(-20, -96); ctx.lineTo(20, -96); ctx.lineTo(30, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ponchoB;
      ctx.fillRect(-24, -44, 48, 8);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-22, -62, 44, 5);

      // Head + Squinty Eyes + Glorious Handlebar Mustache!
      ctx.fillStyle = '#FCD9B6';
      ctx.beginPath(); ctx.arc(0, -118, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Intense squinty eyes
      ctx.fillStyle = '#1C1917';
      ctx.fillRect(dir * 4 - 4, -121, 9, 2.5);
      // Quirky curled mustache!
      ctx.fillStyle = '#3B1A11';
      ctx.beginPath();
      ctx.ellipse(dir * 4 - 5, -110, 9, 4, -0.2, 0, Math.PI * 2);
      ctx.ellipse(dir * 4 + 9, -110, 9, 4, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Wide-Brimmed Outlaw Hat (pops spinning off on foul/loss!)
      const hatOffY = (lost || fouled) ? -42 : 0;
      const hatRot = (lost || fouled) ? -dir * 0.4 : 0;
      ctx.save();
      ctx.translate(0, -134 + hatOffY);
      ctx.rotate(hatRot);
      ctx.fillStyle = '#451A03';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 38, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(-18, -22, 36, 22, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = ponchoA;
      ctx.fillRect(-18, -6, 36, 5);
      ctx.restore();

      if (won && !s.foulPlayer) {
        ctx.strokeStyle = '#1C1917';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(dir * 18, -74); ctx.lineTo(dir * 66, -74); ctx.stroke();
        if (s.roundPause > 74) {
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(dir * 70, -74); ctx.lineTo(dir * 520, -74); ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (s.phase === 'wait') {
      ctx.fillStyle = '#FEF3C7';
      ctx.font = '900 22px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HANDS ON HOLSTERS... WAIT FOR IT...', LOGICAL_W / 2, 108);
    } else if (s.phase === 'draw') {
      ctx.fillStyle = '#1C1917';
      ctx.font = '900 92px "Bangers", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DRAW!!', LOGICAL_W / 2, 235);
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.phase === 'resolved' && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, s.subMsg, '#FFD600');
    }
  }
};
