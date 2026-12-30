// Deterministic math, seeded PRNG, cross-browser trig LUT, fast state clone & FNV-1a checksum.
// NEVER use Math.random(), Date.now(), Math.sin(), or Math.cos() inside game.step().

const LUT_SIZE = 4096;
const LUT_MASK = LUT_SIZE - 1;
const TWO_PI = 6.283185307179586476925286766559;
const HALF_PI = 1.5707963267948966192313216916398;
const INV_TWO_PI = 1 / TWO_PI;

// Pure-JS minimax polynomial sin(x) for x in [-PI/2, PI/2] so LUT is 100% bit-identical across all JS engines.
function polySin(x) {
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 - x2 / 39916800)))));
}

const SIN_LUT = new Float64Array(LUT_SIZE);
for (let i = 0; i < LUT_SIZE; i++) {
  let a = (i / LUT_SIZE) * TWO_PI;
  // Fold angle into [-PI/2, PI/2]
  if (a > 3 * HALF_PI) a -= TWO_PI;
  else if (a > HALF_PI) a = Math.PI - a;
  // Quantize to 1e-6 precision for guaranteed identical representation
  SIN_LUT[i] = Math.round(polySin(a) * 1000000) / 1000000;
}

export function dSin(rad) {
  const idx = Math.floor(rad * INV_TWO_PI * LUT_SIZE) & LUT_MASK;
  return SIN_LUT[idx];
}

export function dCos(rad) {
  const idx = (Math.floor(rad * INV_TWO_PI * LUT_SIZE) + (LUT_SIZE >> 2)) & LUT_MASK;
  return SIN_LUT[idx];
}

// Deterministic atan2 using rational approximation (max error < 0.004 rad, bit-identical everywhere)
export function dAtan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  const a = (ax < ay ? ax / ay : ay / ax);
  const s = a * a;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = HALF_PI - r;
  if (x < 0) r = Math.PI - r;
  if (y < 0) r = -r;
  return Math.round(r * 10000) / 10000;
}

// Mulberry32 deterministic PRNG stored directly inside game state.rng
export function nextRand(state) {
  let t = (state.rng = (state.rng + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randInt(state, min, maxInclusive) {
  return min + Math.floor(nextRand(state) * (maxInclusive - min + 1));
}

export function randRange(state, min, max) {
  return min + nextRand(state) * (max - min);
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function distSq(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

export function hypot(dx, dy) {
  return Math.sqrt(dx * dx + dy * dy);
}

export function sign(v) {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

export function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

// Ultra-fast deep clone for plain JSON-like deterministic game state objects
export function cloneState(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    const len = val.length;
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      const item = val[i];
      out[i] = item !== null && typeof item === 'object' ? cloneState(item) : item;
    }
    return out;
  }
  const out = {};
  for (const k in val) {
    const item = val[k];
    out[k] = item !== null && typeof item === 'object' ? cloneState(item) : item;
  }
  return out;
}

// Fast 32-bit FNV-1a checksum of plain game state for rollback desync detection
export function hashState(state) {
  let h = 0x811c9dc5;
  const feedNum = (n) => {
    // Round floats to 4 decimals to avoid -0 vs +0 or tiny display quirks
    const v = Number.isFinite(n) ? Math.round(n * 10000) : 0;
    h ^= v & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  };
  const walk = (val) => {
    if (val === null || val === undefined) {
      feedNum(0);
    } else if (typeof val === 'number') {
      feedNum(val);
    } else if (typeof val === 'boolean') {
      feedNum(val ? 1 : 2);
    } else if (typeof val === 'string') {
      for (let i = 0; i < val.length; i++) {
        h ^= val.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
    } else if (Array.isArray(val)) {
      feedNum(val.length);
      for (let i = 0; i < val.length; i++) walk(val[i]);
    } else if (typeof val === 'object') {
      for (const k in val) {
        walk(val[k]);
      }
    }
  };
  walk(state);
  return h >>> 0;
}
