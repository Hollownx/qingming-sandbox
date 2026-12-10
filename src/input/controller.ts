/**
 * Keyboard, mouse and gamepad, folded into one `FrameInput` per frame.
 *
 * Keys: WASD/arrows move, mouse look, Space jump, Shift dash (edge) + sprint
 * (held), Q drop and blast (edge), left mouse cast, right mouse secondary,
 * F wall, E frost, 1-9 slots (1/2 pick the Shrine's speed while casting),
 * wheel cycles slots, Tab book, V view, M mute, P/Escape pause, R reset.
 *
 * Pad: two sticks, bottom button jump, right trigger cast, left trigger
 * secondary, right shoulder dash, left shoulder frost, B drop, X wall, Y blast,
 * d-pad left/right pick, Start pause, View/touchpad book.
 */
export interface FrameInput {
  moveX: number;
  moveZ: number;
  lookX: number;
  lookY: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  dashPressed: boolean;
  sprintHeld: boolean;
  dropPressed: boolean;
  castHeld: boolean;
  castPressed: boolean;
  castReleased: boolean;
  secondaryHeld: boolean;
  secondaryPressed: boolean;
  pick: 1 | 2 | null;
  wallPressed: boolean;
  blastPressed: boolean;
  frostHeld: boolean;
  selectSlot: number | null;
  wheelStep: number;
  pausePressed: boolean;
  bookPressed: boolean;
  viewPressed: boolean;
  mutePressed: boolean;
  resetPressed: boolean;
  device: 'keys' | 'pad';
}

/** Radians per pixel of mouse travel at sensitivity 1. */
const MOUSE_LOOK = 0.0022;
/** Radians per second at full right-stick deflection, sensitivity 1. */
const PAD_LOOK = 2.6;
const STICK_DEADZONE = 0.18;
/** A trigger counts as held past this. */
const TRIGGER_ON = 0.35;

// Standard-mapping button indices.
const PAD_JUMP = 0;
const PAD_DROP = 1;
const PAD_WALL = 2;
const PAD_BLAST = 3;
const PAD_FROST = 4;
const PAD_DASH = 5;
const PAD_SECONDARY = 6;
const PAD_CAST = 7;
const PAD_BOOK = 8;
const PAD_PAUSE = 9;
const PAD_PICK_SLOW = 14;
const PAD_PICK_FAST = 15;

interface PadFrame {
  /** Anything at all came from the pad this frame. */
  active: boolean;
  mx: number;
  my: number;
  lx: number;
  ly: number;
  down: boolean[];
  edge: boolean[];
}

export class InputController {
  lockable = true;

  private readonly sensitivity: () => number;
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private dx = 0;
  private dy = 0;
  private wheel = 0;
  private leftDown = false;
  private rightDown = false;
  private prevCast = false;
  private prevSecondary = false;
  private prevPad: boolean[] = [];
  private lastRead = 0;
  private usedPad = false;

  constructor(dom: HTMLElement, sensitivity: () => number) {
    this.sensitivity = sensitivity;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.usedPad = false;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.leftDown = false;
      this.rightDown = false;
    });

    dom.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        if (this.lockable && document.pointerLockElement !== dom) {
          dom.requestPointerLock?.();
        }
        this.leftDown = true;
      }
      if (e.button === 2) this.rightDown = true;
      this.usedPad = false;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.leftDown = false;
      if (e.button === 2) this.rightDown = false;
    });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === dom) {
        this.dx += e.movementX;
        this.dy += e.movementY;
        this.usedPad = false;
      }
    });
    dom.addEventListener(
      'wheel',
      (e) => {
        this.wheel += Math.sign(e.deltaY);
        e.preventDefault();
      },
      { passive: false }
    );
  }

  read(): FrameInput {
    const k = this.keys;
    const now = performance.now();
    // The pad reports a rate, not a delta, so it needs the time since the last read.
    const dt = this.lastRead > 0 ? Math.min(0.1, Math.max(0, (now - this.lastRead) / 1000)) : 0;
    this.lastRead = now;

    const pad = this.readPad();
    if (pad.active) this.usedPad = true;

    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + pad.mx;
    let mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - pad.my;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }

    const sens = this.sensitivity();
    const lookX = this.dx * MOUSE_LOOK * sens + pad.lx * PAD_LOOK * dt * sens;
    const lookY = this.dy * MOUSE_LOOK * sens + pad.ly * PAD_LOOK * dt * sens;

    const castHeld = this.leftDown || pad.down[PAD_CAST] === true;
    const castPressed = castHeld && !this.prevCast;
    const castReleased = !castHeld && this.prevCast;
    this.prevCast = castHeld;

    const secondaryHeld = this.rightDown || pad.down[PAD_SECONDARY] === true;
    const secondaryPressed = secondaryHeld && !this.prevSecondary;
    this.prevSecondary = secondaryHeld;

    // Digit1/Digit2 while casting pick the Shrine's speed; the same keypress must
    // not also switch the bar slot.
    let selectSlot: number | null = null;
    let pick: 1 | 2 | null = null;
    if (castHeld) {
      if (this.pressed.has('Digit1') || pad.edge[PAD_PICK_SLOW] === true) pick = 1;
      else if (this.pressed.has('Digit2') || pad.edge[PAD_PICK_FAST] === true) pick = 2;
    } else {
      for (let i = 1; i <= 9; i++) {
        if (this.pressed.has(`Digit${i}`)) {
          selectSlot = i - 1;
          break;
        }
      }
    }

    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    const out: FrameInput = {
      moveX: mx,
      moveZ: mz,
      lookX,
      lookY,
      jumpPressed: this.pressed.has('Space') || pad.edge[PAD_JUMP] === true,
      jumpHeld: k.has('Space') || pad.down[PAD_JUMP] === true,
      dashPressed: this.pressed.has('ShiftLeft') || this.pressed.has('ShiftRight') || pad.edge[PAD_DASH] === true,
      sprintHeld: shift,
      dropPressed: this.pressed.has('KeyQ') || pad.edge[PAD_DROP] === true,
      castHeld,
      castPressed,
      castReleased,
      secondaryHeld,
      secondaryPressed,
      pick,
      wallPressed: this.pressed.has('KeyF') || pad.edge[PAD_WALL] === true,
      blastPressed: this.pressed.has('KeyQ') || pad.edge[PAD_BLAST] === true,
      frostHeld: k.has('KeyE') || pad.down[PAD_FROST] === true,
      selectSlot,
      wheelStep: this.wheel,
      pausePressed: this.pressed.has('KeyP') || this.pressed.has('Escape') || pad.edge[PAD_PAUSE] === true,
      bookPressed: this.pressed.has('Tab') || pad.edge[PAD_BOOK] === true,
      viewPressed: this.pressed.has('KeyV'),
      mutePressed: this.pressed.has('KeyM'),
      resetPressed: this.pressed.has('KeyR'),
      device: this.usedPad ? 'pad' : 'keys',
    };

    this.prevPad = pad.down;
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.pressed.clear();
    return out;
  }

  /** Drop key edges a modal already consumed, so the game does not act on them too. */
  clearPressed(): void {
    this.pressed.clear();
  }

  private readPad(): PadFrame {
    const down: boolean[] = [];
    const edge: boolean[] = [];
    const out: PadFrame = { active: false, mx: 0, my: 0, lx: 0, ly: 0, down, edge };

    const pads = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : null;
    if (!pads) return out;
    let gp: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected) {
        gp = p;
        break;
      }
    }
    if (!gp) return out;

    for (let i = 0; i < gp.buttons.length; i++) {
      const b = gp.buttons[i];
      const held = Boolean(b && (b.pressed || b.value > TRIGGER_ON));
      down[i] = held;
      edge[i] = held && this.prevPad[i] !== true;
      if (held) out.active = true;
    }

    const dz = (v: number): number =>
      Math.abs(v) < STICK_DEADZONE ? 0 : (v - Math.sign(v) * STICK_DEADZONE) / (1 - STICK_DEADZONE);
    out.mx = dz(gp.axes[0] ?? 0);
    out.my = dz(gp.axes[1] ?? 0);
    out.lx = dz(gp.axes[2] ?? 0);
    out.ly = dz(gp.axes[3] ?? 0);
    if (out.mx !== 0 || out.my !== 0 || out.lx !== 0 || out.ly !== 0) out.active = true;
    return out;
  }
}
