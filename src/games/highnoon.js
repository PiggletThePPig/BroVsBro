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
    // Sleek high-contrast desert horizon silhouette
    const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    if (s.phase === 'draw') {
      grad.addColorStop(0, '#4C0D1E');
      grad.addColorStop(1, '#B45309');
    } else {
      grad.addColorStop(0, '#131628');
      grad.addColorStop(0.68, '#43203A');
      grad.addColorStop(1, '#1F1422');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Crisp sun disc
    ctx.fillStyle = s.phase === 'draw' ? '#FFD600' : 'rgba(255, 214, 0, 0.16)';
    ctx.strokeStyle = '#FFD600';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(LOGICAL_W / 2, 260, s.phase === 'draw' ? 116 : 86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Horizon line & ground
    ctx.fillStyle = '#0D0F1A';
    ctx.fillRect(0, 400, LOGICAL_W, LOGICAL_H - 400);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 400); ctx.lineTo(LOGICAL_W, 400); ctx.stroke();

    // Precision Duelists
    for (let i = 0; i < 2; i++) {
      const bx = i === 0 ? 220 : LOGICAL_W - 220;
      const dir = i === 0 ? 1 : -1;
      const won = s.lastVictor === i + 1;
      const lost = s.lastVictor !== 0 && s.lastVictor !== i + 1;
      const fouled = s.foulPlayer === i + 1;
      const c = P_COLORS[i];

      ctx.save();
      ctx.translate(bx, 400);
      if (lost) ctx.rotate(-dir * 0.35);

      // Sharp cloak silhouette
      ctx.fillStyle = c.dark;
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-26, 0); ctx.lineTo(-18, -96); ctx.lineTo(18, -96); ctx.lineTo(26, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      drawBroHead(ctx, 0, -116, 18, i, { facing: dir, expr: lost || fouled ? 'hurt' : 'hype' });

      // Crisp cowboy brim
      const hatOffY = (lost || fouled) ? -34 : 0;
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 1.75;
      ctx.fillRect(-34, -138 + hatOffY, 68, 7);
      ctx.strokeRect(-34, -138 + hatOffY, 68, 7);
      ctx.fillRect(-16, -154 + hatOffY, 32, 16);
      ctx.strokeRect(-16, -154 + hatOffY, 32, 16);

      if (won && !s.foulPlayer) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(dir * 16, -74); ctx.lineTo(dir * 66, -74); ctx.stroke();
        if (s.roundPause > 74) {
          ctx.strokeStyle = '#FFD600';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(dir * 68, -74); ctx.lineTo(dir * 520, -74); ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (s.phase === 'wait') {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '700 20px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HOLD STEADY...', LOGICAL_W / 2, 118);
    } else if (s.phase === 'draw') {
      ctx.fillStyle = '#090B14';
      ctx.font = '900 84px "Chakra Petch", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DRAW!', LOGICAL_W / 2, 260);
    }

    drawScoreHeader(ctx, s.scores[0], s.scores[1], `FIRST TO ${WINS_NEEDED}`, names);
    if (s.phase === 'resolved' && s.roundMsg) {
      drawRoundBanner(ctx, s.roundMsg, s.subMsg, '#FFD600');
    }
  }
};
