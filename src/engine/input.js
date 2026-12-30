// Unified low-latency input manager with inter-frame tap latching,
// quantized pointer coords, gamepad support, and Local 2P split bindings.

export const BTN = {
  LEFT: 1 << 0,
  RIGHT: 1 << 1,
  UP: 1 << 2,
  DOWN: 1 << 3,
  ACT1: 1 << 4,
  ACT2: 1 << 5,
  ACT3: 1 << 6,
  AIM: 1 << 7
};

export const LOGICAL_W = 960;
export const LOGICAL_H = 540;

export function emptyInput() {
  return { b: 0, ax: 480, ay: 270 };
}

export function copyInput(inp) {
  return { b: inp.b | 0, ax: inp.ax | 0, ay: inp.ay | 0 };
}

export function inputsEqual(a, b) {
  if (!a || !b) return false;
  return a.b === b.b && a.ax === b.ax && a.ay === b.ay;
}

export function justPressed(currBits, prevBits, mask) {
  return ((currBits & mask) !== 0) && ((prevBits & mask) === 0);
}

const SINGLE_KEY_MAP = {
  KeyA: BTN.LEFT, ArrowLeft: BTN.LEFT,
  KeyD: BTN.RIGHT, ArrowRight: BTN.RIGHT,
  KeyW: BTN.UP, ArrowUp: BTN.UP,
  KeyS: BTN.DOWN, ArrowDown: BTN.DOWN,
  Space: BTN.ACT1, KeyJ: BTN.ACT1, KeyZ: BTN.ACT1, KeyF: BTN.ACT1, Enter: BTN.ACT1,
  ShiftLeft: BTN.ACT2, ShiftRight: BTN.ACT2, KeyK: BTN.ACT2, KeyX: BTN.ACT2, KeyG: BTN.ACT2,
  KeyE: BTN.ACT3, KeyL: BTN.ACT3, KeyC: BTN.ACT3, KeyH: BTN.ACT3
};

const P1_LOCAL_MAP = {
  KeyA: BTN.LEFT,
  KeyD: BTN.RIGHT,
  KeyW: BTN.UP,
  KeyS: BTN.DOWN,
  Space: BTN.ACT1, KeyF: BTN.ACT1,
  ShiftLeft: BTN.ACT2, KeyG: BTN.ACT2,
  KeyE: BTN.ACT3, KeyH: BTN.ACT3
};

const P2_LOCAL_MAP = {
  ArrowLeft: BTN.LEFT,
  ArrowRight: BTN.RIGHT,
  ArrowUp: BTN.UP,
  ArrowDown: BTN.DOWN,
  Enter: BTN.ACT1, KeyJ: BTN.ACT1, Numpad1: BTN.ACT1, Slash: BTN.ACT1,
  ShiftRight: BTN.ACT2, KeyK: BTN.ACT2, Numpad2: BTN.ACT2, Period: BTN.ACT2,
  KeyL: BTN.ACT3, Numpad3: BTN.ACT3, Comma: BTN.ACT3
};

const GAME_KEYS = new Set([
  ...Object.keys(SINGLE_KEY_MAP),
  ...Object.keys(P1_LOCAL_MAP),
  ...Object.keys(P2_LOCAL_MAP)
]);

export class InputManager {
  constructor() {
    this.downCodes = new Set();
    this.latchSingle = 0;
    this.latchP1 = 0;
    this.latchP2 = 0;

    this.canvas = null;
    this.mouseX = 480;
    this.mouseY = 270;
    this.mouseActive = false;
    this.mouseDownL = false;
    this.mouseDownR = false;
    this.mouseLatchL = false;
    this.mouseLatchR = false;
    this.captureGameplayKeys = false;

    this._onKeyDown = (e) => {
      if (this._isTypingInInput(e)) return;
      if (this.captureGameplayKeys && GAME_KEYS.has(e.code)) {
        e.preventDefault();
      }
      this.downCodes.add(e.code);
      if (SINGLE_KEY_MAP[e.code]) this.latchSingle |= SINGLE_KEY_MAP[e.code];
      if (P1_LOCAL_MAP[e.code]) this.latchP1 |= P1_LOCAL_MAP[e.code];
      if (P2_LOCAL_MAP[e.code]) this.latchP2 |= P2_LOCAL_MAP[e.code];
      // Keyboard movement temporarily clears mouse aim active only when explicit directional pressed in non-mouse games
    };

    this._onKeyUp = (e) => {
      this.downCodes.delete(e.code);
    };

    this._onBlur = () => {
      this.downCodes.clear();
      this.mouseDownL = false;
      this.mouseDownR = false;
    };

    this._onPointerMove = (e) => {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
      const ny = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
      this.mouseX = Math.max(0, Math.min(LOGICAL_W, Math.round(nx)));
      this.mouseY = Math.max(0, Math.min(LOGICAL_H, Math.round(ny)));
      this.mouseActive = true;
    };

    this._onPointerDown = (e) => {
      this._onPointerMove(e);
      if (e.button === 0) {
        this.mouseDownL = true;
        this.mouseLatchL = true;
      } else if (e.button === 2) {
        this.mouseDownR = true;
        this.mouseLatchR = true;
      }
    };

    this._onPointerUp = (e) => {
      if (e.button === 0) this.mouseDownL = false;
      else if (e.button === 2) this.mouseDownR = false;
    };

    this._onContextMenu = (e) => {
      if (this.captureGameplayKeys) e.preventDefault();
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  attachCanvas(canvas) {
    if (this.canvas) {
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('contextmenu', this._onContextMenu);
      window.removeEventListener('pointerup', this._onPointerUp);
    }
    this.canvas = canvas;
    if (canvas) {
      canvas.addEventListener('pointermove', this._onPointerMove);
      canvas.addEventListener('pointerdown', this._onPointerDown);
      canvas.addEventListener('contextmenu', this._onContextMenu);
      window.addEventListener('pointerup', this._onPointerUp);
    }
  }

  setCaptureGameplay(enabled) {
    this.captureGameplayKeys = enabled;
    if (!enabled) {
      this.latchSingle = 0;
      this.latchP1 = 0;
      this.latchP2 = 0;
      this.mouseLatchL = false;
      this.mouseLatchR = false;
    }
  }

  _isTypingInInput(e) {
    const tag = e.target && e.target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  _pollGamepad(index) {
    if (!navigator.getGamepads) return 0;
    const pads = navigator.getGamepads();
    const gp = pads && pads[index];
    if (!gp) return 0;
    let b = 0;
    const ax0 = gp.axes[0] || 0;
    const ax1 = gp.axes[1] || 0;
    if (ax0 < -0.35 || (gp.buttons[14] && gp.buttons[14].pressed)) b |= BTN.LEFT;
    if (ax0 > 0.35 || (gp.buttons[15] && gp.buttons[15].pressed)) b |= BTN.RIGHT;
    if (ax1 < -0.35 || (gp.buttons[12] && gp.buttons[12].pressed)) b |= BTN.UP;
    if (ax1 > 0.35 || (gp.buttons[13] && gp.buttons[13].pressed)) b |= BTN.DOWN;
    if (gp.buttons[0] && gp.buttons[0].pressed) b |= BTN.ACT1;
    if ((gp.buttons[1] && gp.buttons[1].pressed) || (gp.buttons[2] && gp.buttons[2].pressed)) b |= BTN.ACT2;
    if ((gp.buttons[3] && gp.buttons[3].pressed) || (gp.buttons[5] && gp.buttons[5].pressed)) b |= BTN.ACT3;
    return b;
  }

  sampleSingle(allowPointer = true) {
    let b = this.latchSingle;
    this.latchSingle = 0;
    for (const code of this.downCodes) {
      const m = SINGLE_KEY_MAP[code];
      if (m) b |= m;
    }
    b |= this._pollGamepad(0);

    // If directional keys are pressed, disable mouse-override flag so keyboard beats stale cursor
    const hasDir = (b & (BTN.LEFT | BTN.RIGHT | BTN.UP | BTN.DOWN)) !== 0;
    if (hasDir) this.mouseActive = false;

    if (allowPointer) {
      if (this.mouseDownL || this.mouseLatchL) b |= BTN.ACT1;
      if (this.mouseDownR || this.mouseLatchR) b |= BTN.ACT2;
      if (this.mouseActive) b |= BTN.AIM;
    }
    this.mouseLatchL = false;
    this.mouseLatchR = false;

    return {
      b: b | 0,
      ax: this.mouseX | 0,
      ay: this.mouseY | 0
    };
  }

  sampleLocalPair() {
    let b1 = this.latchP1;
    let b2 = this.latchP2;
    this.latchP1 = 0;
    this.latchP2 = 0;

    for (const code of this.downCodes) {
      if (P1_LOCAL_MAP[code]) b1 |= P1_LOCAL_MAP[code];
      if (P2_LOCAL_MAP[code]) b2 |= P2_LOCAL_MAP[code];
    }
    b1 |= this._pollGamepad(0);
    b2 |= this._pollGamepad(1);

    // Allow mouse for P2 in local air hockey/tank only if mouse moved & P2 not pressing arrows
    const p2HasDir = (b2 & (BTN.LEFT | BTN.RIGHT | BTN.UP | BTN.DOWN)) !== 0;
    if (p2HasDir) this.mouseActive = false;
    if (this.mouseDownL || this.mouseLatchL) b2 |= BTN.ACT1;
    if (this.mouseDownR || this.mouseLatchR) b2 |= BTN.ACT2;
    if (this.mouseActive) b2 |= BTN.AIM;
    this.mouseLatchL = false;
    this.mouseLatchR = false;

    return [
      { b: b1 | 0, ax: 240, ay: 270 },
      { b: b2 | 0, ax: this.mouseX | 0, ay: this.mouseY | 0 }
    ];
  }
}
