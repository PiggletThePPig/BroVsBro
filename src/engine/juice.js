// Precision Esports-Arcade Juice Manager & Crisp Geometric Drawing Helpers.
// Purely cosmetic — never feeds back into deterministic game state!
// Emphasizes sharp 1.5px-2px geometry, exact hitbox alignment, and zero visual clutter.

import { LOGICAL_W, LOGICAL_H } from './input.js';

export const P_COLORS = [
  { main: '#00D4FF', dark: '#025E8A', light: '#A5F3FC', accent: '#FFD600', name: 'BRO 1' },
  { main: '#FF3B5C', dark: '#991B36', light: '#FDA4AF', accent: '#FFD600', name: 'BRO 2' }
];

export class JuiceEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.flashAlpha = 0;
    this.flashColor = '#ffffff';
    this.particles = [];
    this.popups = [];
    this.rings = [];
  }

  shake(mag) {
    this.shakeMag = Math.max(this.shakeMag, mag * 0.75);
  }

  flash(color = '#ffffff', alpha = 0.3) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha * 0.75);
  }

  ring(x, y, maxR, color = '#FFD600') {
    this.rings.push({ x, y, r: 6, maxR, color, life: 0, maxLife: 16 });
  }

  popup(text, x, y, color = '#FFD600', scale = 1) {
    this.popups.push({
      text,
      x,
      y,
      color,
      scale: scale * 0.82,
      life: 0,
      maxLife: 34,
      rot: 0
    });
  }

  burst(x, y, color, count = 10, speed = 5.5, size = 3.5, gravity = 0.16) {
    const capped = Math.min(24, count);
    for (let i = 0; i < capped; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.75) * speed;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (gravity > 0 ? 1.1 : 0),
        size: size * (0.65 + Math.random() * 0.55),
        color,
        gravity,
        life: 0,
        maxLife: 16 + Math.floor(Math.random() * 14)
      });
    }
  }

  handleGameEvents(events) {
    for (const ev of events) {
      if (ev.shake) this.shake(ev.shake);
      if (ev.flash) this.flash(ev.flashColor || '#fff', ev.flash);
      if (ev.ring) this.ring(ev.x ?? 480, ev.y ?? 270, ev.ring, ev.color || '#FFD600');
      if (ev.popup) {
        this.popup(ev.popup, ev.x ?? 480, ev.y ?? 200, ev.color || '#FFD600', ev.scale || 1);
      }
      if (ev.burst) {
        this.burst(ev.x ?? 480, ev.y ?? 270, ev.color || '#FFD600', ev.burst, ev.speed || 6, ev.size || 3.5, ev.grav ?? 0.16);
      }
    }
  }

  tick() {
    if (this.shakeMag > 0.15) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeMag *= 0.78;
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.flashAlpha > 0.01) this.flashAlpha *= 0.8;
    else this.flashAlpha = 0;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.life++;
      rg.r = 6 + (rg.maxR - 6) * (rg.life / rg.maxLife);
      if (rg.life >= rg.maxLife) this.rings.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.94;
      p.life++;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.y -= 0.75;
      pop.life++;
      if (pop.life >= pop.maxLife) this.popups.splice(i, 1);
    }
  }

  applyShake(ctx) {
    if (this.shakeX || this.shakeY) {
      ctx.translate(this.shakeX, this.shakeY);
    }
  }

  renderOverlay(ctx) {
    // Crisp shockwave rings
    for (const rg of this.rings) {
      const alpha = 1 - rg.life / rg.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha * 0.85);
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sharp geometric spark particles (no thick outlines)
    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }

    // Crisp Callout Popups
    for (const pop of this.popups) {
      const t = pop.life / pop.maxLife;
      const bounce = t < 0.16 ? 0.75 + (t / 0.16) * 0.35 : t < 0.28 ? 1.1 - ((t - 0.16) / 0.12) * 0.1 : 1;
      const alpha = t > 0.68 ? 1 - (t - 0.68) / 0.32 : 1;
      ctx.save();
      ctx.translate(pop.x, pop.y);
      ctx.scale(bounce * pop.scale, bounce * pop.scale);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '800 22px "Chakra Petch", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090B14';
      ctx.lineJoin = 'round';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }

    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(-30, -30, LOGICAL_W + 60, LOGICAL_H + 60);
      ctx.restore();
    }
  }
}

// Clean precision grid / subtle arena background
export function drawComicBg(ctx, baseColor, gridColor, _tick = 0) {
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  ctx.save();
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  const step = 40;
  for (let x = 0; x <= LOGICAL_W; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, LOGICAL_H);
    ctx.stroke();
  }
  for (let y = 0; y <= LOGICAL_H; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LOGICAL_W, y);
    ctx.stroke();
  }
  ctx.restore();
}

// Sleek, Razor-Sharp Precision Head / Visor Sprite (1.5px-2px crisp lines, zero cartoony bloat)
export function drawBroHead(ctx, x, y, radius, slot, opts = {}) {
  const c = P_COLORS[slot];
  const facing = opts.facing ?? (slot === 0 ? 1 : -1);
  const expr = opts.expr || 'hype';
  const squashX = opts.squashX ?? 1;
  const squashY = opts.squashY ?? 1;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(squashX, squashY);

  // Clean head circle
  ctx.fillStyle = c.main;
  ctx.strokeStyle = '#090B14';
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sharp directional visor bar (instantly shows exact facing!)
  const vw = radius * 1.15;
  const vh = Math.max(4, radius * 0.36);
  const vx = facing === 1 ? -radius * 0.15 : -radius * 1.0;
  const vy = -vh * 0.65;
  ctx.fillStyle = expr === 'hurt' ? '#FFE600' : '#0B1020';
  ctx.fillRect(vx, vy, vw, vh);

  // Crisp glowing eye slit inside visor
  ctx.fillStyle = expr === 'hurt' ? '#FF1E42' : expr === 'dizzy' ? '#FFD600' : '#FFFFFF';
  const ex = facing === 1 ? radius * 0.35 : -radius * 0.72;
  ctx.fillRect(ex, vy + vh * 0.25, radius * 0.36, Math.max(2, vh * 0.45));

  ctx.restore();
}

export function drawScoreHeader(ctx, s0, s1, targetLabel, names = ['BRO 1', 'BRO 2']) {
  ctx.save();
  const w = 400;
  const x = LOGICAL_W / 2 - w / 2;
  ctx.fillStyle = 'rgba(10, 13, 24, 0.9)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, 10, w, 40, 6);
  ctx.fill();
  ctx.stroke();

  // Left accent bar
  ctx.fillStyle = P_COLORS[0].main;
  ctx.fillRect(x, 10, 4, 40);
  // Right accent bar
  ctx.fillStyle = P_COLORS[1].main;
  ctx.fillRect(x + w - 4, 10, 4, 40);

  ctx.font = '700 14px "Chakra Petch", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = P_COLORS[0].main;
  ctx.textAlign = 'left';
  ctx.fillText(names[0].slice(0, 10), x + 14, 30);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 24px "Chakra Petch", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(s0), LOGICAL_W / 2 - 54, 31);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 11px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(targetLabel, LOGICAL_W / 2, 30);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 24px "Chakra Petch", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(s1), LOGICAL_W / 2 + 54, 31);

  ctx.fillStyle = P_COLORS[1].main;
  ctx.font = '700 14px "Chakra Petch", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(names[1].slice(0, 10), x + w - 14, 30);

  ctx.restore();
}

export function drawRoundBanner(ctx, text, subText = '', color = '#FFD600') {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 20, 0.82)';
  ctx.fillRect(0, LOGICAL_H / 2 - 48, LOGICAL_W, 96);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, LOGICAL_H / 2 - 48);
  ctx.lineTo(LOGICAL_W, LOGICAL_H / 2 - 48);
  ctx.moveTo(0, LOGICAL_H / 2 + 48);
  ctx.lineTo(LOGICAL_W, LOGICAL_H / 2 + 48);
  ctx.stroke();

  ctx.font = '900 40px "Chakra Petch", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, LOGICAL_W / 2, LOGICAL_H / 2 - (subText ? 12 : 0));
  if (subText) {
    ctx.font = '700 16px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(subText, LOGICAL_W / 2, LOGICAL_H / 2 + 24);
  }
  ctx.restore();
}
