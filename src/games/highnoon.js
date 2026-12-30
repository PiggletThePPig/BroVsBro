// HIGH NOON — Frame-Accurate Western Quick Draw w/ Cheeky Fakeouts!
// Wait for DRAW!! First press wins; early press = FALSE START FOUL! Best of 3!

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
      phase: 'wait', // wait | draw | resolved
      phaseTick: 0,
      drawDelay: 150,
      fakeoutAt: -1,
      fakeoutText: '',
      fakeoutShow: 0,
      roundPause: 0,
      roundMsg: '',
      subMsg: '',
      lastVictor: 0, // 0, 1, 2
      foulPlayer: 0, // 0, 1, 2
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
    const fakes = ['CAW!!', 'WAIT...', 'BLINK!', 'NOPE!'];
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
    s.tumbleX += 2.2;
    if (s.tumbleX > LOGICAL_W + 60) s.tumbleX = -60;
    if (s.fakeoutShow > 0) s.fakeoutShow--;

    if (s.phase === 'wait') {
      // Trigger fakeout crow/distraction!
      if (s.fakeoutAt > 0 && s.phaseTick === s.fakeoutAt) {
        s.fakeoutShow = 32;
        events.push({ id: `hn-fk-${s.tick}`, type: 'fakeout', popup: s.fakeoutText, x: LOGICAL_W / 2, y: 170, color: '#FF9F1C', scale: 1.1 });
      }

      // Check early foul!
      if (tap0 || tap1) {
        s.phase = 'resolved';
        s.roundPause = 84;
        if (tap0 && tap1) {
          s.roundMsg = 'DOUBLE FALSE START!';
          s.subMsg = 'WAIT FOR THE SIGNAL!';
          events.push({ id: `hn-df-${s.tick}`, type: 'fakeout', shake: 8 });
        } else if (tap0) {
          s.scores[1]++;
          s.foulPlayer = 1;
          s.lastVictor = 2;
          s.roundMsg = 'FALSE START! BRO 1 FOULED!';
          s.subMsg = 'POINT TO BRO 2!';
          events.push({ id: `hn-f0-${s.tick}`, type: 'slap', popup: 'TOO EARLY!', x: 240, y: 240, color: '#FF595E', shake: 10 });
        } else {
          s.scores[0]++;
          s.foulPlayer = 2;
          s.lastVictor = 1;
          s.roundMsg = 'FALSE START! BRO 2 FOULED!';
          s.subMsg = 'POINT TO BRO 1!';
          events.push({ id: `hn-f1-${s.tick}`, type: 'slap', popup: 'TOO EARLY!', x: 720, y: 240, color: '#FF595E', shake: 10 });
        }
        return;
      }

      // Switch to DRAW!
      if (s.phaseTick >= s.drawDelay) {
        s.phase = 'draw';
        s.phaseTick = 0;
        events.push({ id: `hn-go-${s.tick}`, type: 'go', flash: 0.45, flashColor: '#FFD600', shake: 7 });
      }
      return;
    }

    if (s.phase === 'draw') {
      if (tap0 || tap1) {
        const ms = Math.max(16, Math.round((s.phaseTick / 60) * 1000));
        s.phase = 'resolved';
        s.roundPause = 92;
        if (tap0 && tap1) {
          s.roundMsg = `FRAME-TIE!! (${ms}ms)`;
          s.subMsg = 'RUN IT BACK!';
          events.push({ id: `hn-tie-${s.tick}`, type: 'clang', popup: 'CLASH!!', x: LOGICAL_W / 2, y: 240, color: '#FFD600', shake: 12, burst: 24 });
        } else if (tap0) {
          s.scores[0]++;
          s.lastVictor = 1;
          s.roundMsg = `BRO 1 DRAWS FIRST! (${ms}ms)`;
          s.subMsg = ms < 200 ? 'GODLIKE REFLEXES!' : 'CLEAN SHOT!';
          events.push({ id: `hn-s0-${s.tick}`, type: 'gunshot', popup: 'BANG!!', x: 350, y: 250, color: P_COLORS[0].main, scale: 1.35, shake: 15, flash: 0.45, burst: 26 });
        } else {
          s.scores[1]++;
          s.lastVictor = 2;
          s.roundMsg = `BRO 2 DRAWS FIRST! (${ms}ms)`;
          s.subMsg = ms < 200 ? 'GODLIKE REFLEXES!' : 'CLEAN SHOT!';
          events.push({ id: `hn-s1-${s.tick}`, type: 'gunshot', popup: 'BANG!!', x: 610, y: 250, color: P_COLORS[1].main, scale: 1.35, shake: 15, flash: 0.45, burst: 26 });
        }
      } else if (s.phaseTick > 180) {
        s.phase = 'resolved';
        s.roundPause = 60;
        s.roundMsg = 'TOO SLOW! BOTH ASLEEP!';
        s.subMsg = 'TRY AGAIN!';
      }
    }
  },

  botInput(s, slot) {
    let b = 0;
    // Bot reacts in ~15-21 frames (250-350ms), and occasionally falls for fakeout!
    const reactFrames = 14 + ((s.rng + s.scores[0] * 5 + s.scores[1] * 3 + slot * 7) % 8);
    if (s.phase === 'draw' && s.phaseTick >= reactFrames) {
      b |= BTN.ACT1;
    } else if (s.phase === 'wait' && s.fakeoutShow === 20 && ((s.rng >>> 3) % 7 === 0)) {
      b |= BTN.ACT1; // Bot got baited!
    }
    return { b, ax: 480, ay: 270 };
  },

  render(ctx, s, _localSlot, names) {
    // Blazing desert sunset gradient
    const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    if (s.phase === 'draw') {
      grad.addColorStop(0, '#FF3B5C');
      grad.addColorStop(1, '#FFD600');
    } else {
      grad.addColorStop(0, '#FF6B35');
      grad.addColorStop(0.65, '#F7B801');
      grad.addColorStop(1, '#7F2F1D');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Huge blazing sun
    ctx.fillStyle = s.phase === 'draw' ? '#FFFFFF' : '#FFF3B0';
    ctx.beginPath();
    ctx.arc(LOGICAL_W / 2, 265, s.phase === 'draw' ? 140 : 108, 0, Math.PI * 2);
    ctx.fill();

    // Distant mesas
    ctx.fillStyle = '#8C3B2B';
    ctx.beginPath();
    ctx.moveTo(0, 390);
    ctx.lineTo(140, 310);
    ctx.lineTo(290, 310);
    ctx.lineTo(360, 390);
    ctx.lineTo(620, 390);
    ctx.lineTo(700, 295);
    ctx.lineTo(860, 295);
    ctx.lineTo(960, 390);
    ctx.lineTo(960, 420);
    ctx.lineTo(0, 420);
    ctx.closePath();
    ctx.fill();

    // Desert ground
    ctx.fillStyle = '#C97B3A';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    ctx.fillRect(0, 395, LOGICAL_W, LOGICAL_H - 395);
    ctx.beginPath();
    ctx.moveTo(0, 395);
    ctx.lineTo(LOGICAL_W, 395);
    ctx.stroke();

    // Rolling tumbleweed
    ctx.save();
    ctx.translate(s.tumbleX, 378 - Math.abs(Math.sin(s.tick * 0.14)) * 18);
    ctx.rotate(s.tick * 0.1);
    ctx.strokeStyle = '#5C3A21';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-14, 0); ctx.lineTo(14, 0);
    ctx.moveTo(0, -14); ctx.lineTo(0, 14);
    ctx.stroke();
    ctx.restore();

    // Cowboy Bros!
    for (let i = 0; i < 2; i++) {
      const bx = i === 0 ? 220 : LOGICAL_W - 220;
      const dir = i === 0 ? 1 : -1;
      const won = s.lastVictor === i + 1;
      const lost = s.lastVictor !== 0 && s.lastVictor !== i + 1;
      const fouled = s.foulPlayer === i + 1;

      ctx.save();
      ctx.translate(bx, 395);
      if (lost) ctx.rotate(-dir * 0.45);

      // Poncho torso
      ctx.fillStyle = P_COLORS[i].dark;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.lineTo(-24, -105);
      ctx.lineTo(24, -105);
      ctx.lineTo(36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Head
      drawBroHead(ctx, 0, -135, 34, i, {
        facing: dir,
        expr: lost || fouled ? 'hurt' : won ? 'smug' : 'angry'
      });

      // Cowboy hat! (flies off on foul/loss!)
      const hatOffY = (lost || fouled) ? -45 : 0;
      ctx.fillStyle = '#4A2C1D';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-52, -170 + hatOffY, 104, 14, 6);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-28, -198 + hatOffY, 56, 30, 8);
      ctx.fill();
      ctx.stroke();

      // Quick-draw blaster arm when victor shoots!
      if (won && !s.foulPlayer) {
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(dir * 18, -82);
        ctx.lineTo(dir * 86, -82);
        ctx.stroke();
        // Muzzle flash beam across screen
        if (s.roundPause > 74) {
          ctx.strokeStyle = '#FFD600';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(dir * 90, -82);
          ctx.lineTo(dir * 520, -82);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Center Signal!
    if (s.phase === 'wait') {
      ctx.save();
      ctx.font = '900 32px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#111';
      ctx.strokeText('HOLD STEADY...', LOGICAL_W / 2, 130);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('HOLD STEADY...', LOGICAL_W / 2, 130);
      ctx.restore();
    } else if (s.phase === 'draw') {
      ctx.save();
      const pulse = 1 + Math.sin(s.tick * 0.7) * 0.1;
      ctx.translate(LOGICAL_W / 2, 235);
      ctx.scale(pulse, pulse);
      ctx.font = '900 112px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#111';
      ctx.strokeText('DRAW!!', 0, 0);
      ctx.fillStyle = '#FFD600';
      ctx.fillText('DRAW!!', 0, 0);
      ctx.restore();
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);

    if (s.phase === 'resolved' && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, s.subMsg, '#FFD600');
    }
  }
};
