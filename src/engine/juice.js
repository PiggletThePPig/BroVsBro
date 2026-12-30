// WarioWare Juice Manager (screen shake, comic popups, particles) & Shared Bro Drawing Helpers.
// Purely cosmetic — never feeds back into deterministic game state!

import { LOGICAL_W, LOGICAL_H } from './input.js';

export const P_COLORS = [
  { main: '#00D4FF', dark: '#0077B6', light: '#90F1FF', accent: '#FFE600', name: 'BRO 1' },
  { main: '#FF3B5C', dark: '#A4133C', light: '#FF9EB0', accent: '#FFE600', name: 'BRO 2' }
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
  }

  shake(mag) {
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  flash(color = '#ffffff', alpha = 0.45) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  popup(text, x, y, color = '#FFD600', scale = 1) {
    this.popups.push({
      text,
      x,
      y,
      color,
      scale,
      life: 0,
      maxLife: 42,
      rot: (Math.random() - 0.5) * 0.28
    });
  }

  burst(x, y, color, count = 14, speed = 6, size = 6, gravity = 0.22) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (gravity > 0 ? 1.5 : 0),
        size: size * (0.6 + Math.random() * 0.7),
        color,
        gravity,
        life: 0,
        maxLife: 22 + Math.floor(Math.random() * 18),
        shape: Math.random() > 0.4 ? 'rect' : 'circle'
      });
    }
  }

  handleGameEvents(events) {
    for (const ev of events) {
      if (ev.shake) this.shake(ev.shake);
      if (ev.flash) this.flash(ev.flashColor || '#fff', ev.flash);
      if (ev.popup) {
        this.popup(ev.popup, ev.x ?? 480, ev.y ?? 200, ev.color || '#FFD600', ev.scale || 1);
      }
      if (ev.burst) {
        this.burst(ev.x ?? 480, ev.y ?? 270, ev.color || '#FFD600', ev.burst, ev.speed || 7, ev.size || 6, ev.grav ?? 0.18);
      }
    }
  }

  tick() {
    if (this.shakeMag > 0.2) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeMag *= 0.82;
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.flashAlpha > 0.01) this.flashAlpha *= 0.84;
    else this.flashAlpha = 0;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.96;
      p.life++;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.y -= 0.95;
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
    // Particles
    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 0.2);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }

    // Comic Popups
    for (const pop of this.popups) {
      const t = pop.life / pop.maxLife;
      const bounce = t < 0.18 ? 0.5 + (t / 0.18) * 0.75 : t < 0.3 ? 1.25 - ((t - 0.18) / 0.12) * 0.25 : 1;
      const alpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
      ctx.save();
      ctx.translate(pop.x, pop.y);
      ctx.rotate(pop.rot);
      ctx.scale(bounce * pop.scale, bounce * pop.scale);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '900 32px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#111';
      ctx.lineJoin = 'round';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }

    // Hit Flash
    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(-30, -30, LOGICAL_W + 60, LOGICAL_H + 60);
      ctx.restore();
    }
  }
}

// Comic striped / halftone background helper
export function drawComicBg(ctx, baseColor, stripeColor, tick = 0) {
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  ctx.save();
  ctx.fillStyle = stripeColor;
  const step = 48;
  const offset = (tick * 0.6) % step;
  for (let x = -LOGICAL_H; x < LOGICAL_W + LOGICAL_H; x += step) {
    ctx.beginPath();
    ctx.moveTo(x + offset, 0);
    ctx.lineTo(x + 22 + offset, 0);
    ctx.lineTo(x - LOGICAL_H * 0.45 + 22 + offset, LOGICAL_H);
    ctx.lineTo(x - LOGICAL_H * 0.45 + offset, LOGICAL_H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// Expressive WarioWare-style Bro Character Head/Body Sprite
export function drawBroHead(ctx, x, y, radius, slot, opts = {}) {
  const c = P_COLORS[slot];
  const facing = opts.facing ?? (slot === 0 ? 1 : -1);
  const expr = opts.expr || 'hype'; // 'hype' | 'angry' | 'hurt' | 'smug' | 'dizzy'
  const squashX = opts.squashX ?? 1;
  const squashY = opts.squashY ?? 1;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(squashX, squashY);

  // Main head
  ctx.fillStyle = c.main;
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = Math.max(3, radius * 0.14);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Headband / visor accent
  ctx.fillStyle = slot === 0 ? '#FFE600' : '#FFFFFF';
  ctx.beginPath();
  ctx.rect(-radius * 0.92, -radius * 0.56, radius * 1.84, radius * 0.28);
  ctx.fill();
  ctx.stroke();

  // Headband tail fluttering behind
  ctx.fillStyle = slot === 0 ? '#FFE600' : '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(-facing * radius * 0.9, -radius * 0.42);
  ctx.lineTo(-facing * radius * 1.45, -radius * 0.58);
  ctx.lineTo(-facing * radius * 1.32, -radius * 0.25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Eyes
  const ex = facing * radius * 0.24;
  const ey = -radius * 0.04;
  const es = radius * 0.22;

  if (expr === 'hurt' || expr === 'dizzy') {
    ctx.strokeStyle = '#111';
    ctx.lineWidth = Math.max(2.5, radius * 0.11);
    for (const dx of [-es * 0.8, es * 0.9]) {
      ctx.beginPath();
      ctx.moveTo(ex + dx - 5, ey - 5);
      ctx.lineTo(ex + dx + 5, ey + 5);
      ctx.moveTo(ex + dx + 5, ey - 5);
      ctx.lineTo(ex + dx - 5, ey + 5);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2.5;
    for (const dx of [-es * 0.75, es * 0.85]) {
      ctx.beginPath();
      ctx.arc(ex + dx, ey, es * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(ex + dx + facing * es * 0.18, ey, es * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
    }
    if (expr === 'angry') {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(ex - es * 1.3, ey - es * 0.9);
      ctx.lineTo(ex + es * 0.05, ey - es * 0.45);
      ctx.moveTo(ex + es * 1.4, ey - es * 0.9);
      ctx.lineTo(ex + es * 0.15, ey - es * 0.45);
      ctx.stroke();
    }
  }

  // Mouth
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (expr === 'hurt') {
    ctx.fillStyle = '#111';
    ctx.arc(ex + facing * 2, radius * 0.44, radius * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (expr === 'smug') {
    ctx.arc(ex + facing * 2, radius * 0.3, radius * 0.28, 0.15, Math.PI - 0.15);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#fff';
    ctx.arc(ex + facing * 2, radius * 0.32, radius * 0.26, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function drawScoreHeader(ctx, s0, s1, targetLabel, names = ['BRO 1', 'BRO 2']) {
  ctx.save();
  // Top sleek arcade scoreboard strip
  ctx.fillStyle = 'rgba(14, 16, 28, 0.85)';
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(LOGICAL_W / 2 - 210, 10, 420, 46, 12);
  ctx.fill();
  ctx.stroke();

  // P1 side
  ctx.fillStyle = P_COLORS[0].main;
  ctx.font = '900 18px "Arial Black", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(names[0].slice(0, 9), LOGICAL_W / 2 - 194, 33);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 28px "Impact", "Arial Black", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(s0), LOGICAL_W / 2 - 58, 34);

  // Center badge
  ctx.fillStyle = '#FFD600';
  ctx.font = '900 13px "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(targetLabel, LOGICAL_W / 2, 33);

  // P2 side
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 28px "Impact", "Arial Black", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(s1), LOGICAL_W / 2 + 58, 34);

  ctx.fillStyle = P_COLORS[1].main;
  ctx.font = '900 18px "Arial Black", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(names[1].slice(0, 9), LOGICAL_W / 2 + 194, 33);

  ctx.restore();
}

export function drawRoundBanner(ctx, text, subText = '', color = '#FFD600') {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.52)';
  ctx.fillRect(0, LOGICAL_H / 2 - 64, LOGICAL_W, 128);
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 8;
  ctx.font = '900 56px "Impact", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(text, LOGICAL_W / 2, LOGICAL_H / 2 - (subText ? 12 : 0));
  ctx.fillStyle = color;
  ctx.fillText(text, LOGICAL_W / 2, LOGICAL_H / 2 - (subText ? 12 : 0));
  if (subText) {
    ctx.font = '900 20px "Arial Black", sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeText(subText, LOGICAL_W / 2, LOGICAL_H / 2 + 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(subText, LOGICAL_W / 2, LOGICAL_H / 2 + 34);
  }
  ctx.restore();
}
