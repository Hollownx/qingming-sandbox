export interface FrameInput {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump: boolean;
  ascendHeld: boolean;
  descendHeld: boolean;
  dash: boolean;
  toggleFlightPressed: boolean;
  lookX: number;
  lookY: number;
  castHeld: boolean;
  castPressed: boolean;
  castReleased: boolean;
  shieldHeld: boolean;
  rewindHeld: boolean;
  resetPressed: boolean;
  toggleTimePressed: boolean;
  toggleBookPressed: boolean;
  toggleBossPressed: boolean;
  toggleHandsPressed: boolean;
  toggleViewPressed: boolean;
  toggleGuidePressed: boolean;
  toggleMutePressed: boolean;
  selectIndex: number | null;
  wheelStep: number;
}

export class InputController {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private dx = 0;
  private dy = 0;
  private wheel = 0;
  private leftDown = false;
  private prevLeft = false;
  private rightDown = false;
  lockable = true;

  constructor(dom: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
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
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    const keyCodes = [
      'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
      'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0',
      'KeyT', 'KeyQ', 'KeyF', 'KeyZ', 'KeyX', 'KeyU', 'KeyN',
    ];
    let selectIndex: number | null = null;
    for (let i = 0; i < keyCodes.length; i++) {
      if (this.pressed.has(keyCodes[i])) {
        selectIndex = i;
        break;
      }
    }

    const castPressed = this.leftDown && !this.prevLeft;
    const castReleased = !this.leftDown && this.prevLeft;
    this.prevLeft = this.leftDown;

    const out: FrameInput = {
      moveX: mx,
      moveZ: mz,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
      jump: this.pressed.has('Space'),
      ascendHeld: k.has('Space'),
      descendHeld: k.has('KeyC') || k.has('ControlLeft'),
      dash: this.pressed.has('ShiftLeft') || this.pressed.has('ShiftRight'),
      toggleFlightPressed: this.pressed.has('KeyE'),
      lookX: this.dx * 0.0022,
      lookY: this.dy * 0.0022,
      castHeld: this.leftDown,
      castPressed,
      castReleased,
      shieldHeld: this.rightDown || k.has('KeyQ'),
      rewindHeld: k.has('KeyT') && this.leftDown,
      resetPressed: this.pressed.has('KeyR'),
      toggleTimePressed: this.pressed.has('KeyT'),
      toggleBookPressed: this.pressed.has('Tab'),
      toggleBossPressed: this.pressed.has('KeyB'),
      toggleHandsPressed: this.pressed.has('KeyG'),
      toggleViewPressed: this.pressed.has('KeyV'),
      toggleGuidePressed: this.pressed.has('KeyH'),
      toggleMutePressed: this.pressed.has('KeyM'),
      selectIndex,
      wheelStep: this.wheel,
    };

    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.pressed.clear();
    return out;
  }
}
