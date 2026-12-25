/**
 * Controls. Every device feeds the same simple state:
 *   move  - a direction with strength 0..1 (from stick, keys, mouse or gamepad)
 *   boost - true for the one frame a boost was asked for
 *   lamp  - true for the one frame the lamp was toggled
 *   scan  - true while the scan control is held down
 *   scanTap - true for the one frame the scan control was pressed (quick ID of known things)
 *   collect - true while the collect control is held down
 *
 * Touch: drag anywhere on the left half of the screen for a floating stick;
 *        the round buttons on the right are Boost, Lamp, Scan (tap or hold)
 *        and Collect (hold; it appears only next to a material).
 * Keyboard: WASD or arrow keys to swim, Shift or Space to boost, L or F for the lamp,
 *           (on foot: Space jumps, hold Shift to sprint),
 *           E or Q to scan (tap or hold), hold C or R to collect.
 * Mouse: hold the left button to swim towards the pointer, right-click to boost.
 * Gamepad: left stick to swim, A to boost, Y for the lamp, B to scan, hold X to collect,
 * Start for the pause menu (milestone 12; panels are driven by src/ui/padnav.ts).
 * KD-1's delivery run (after milestone 12, once its cargo cradle is found): H on the
 * keyboard, d-pad down on a gamepad, the Send button on touch. Deliberately not on
 * Collect, so reaching for a material never sends the drone away.
 * The submersible (milestone 6): the Board / Exit button (touch), V on the
 * keyboard or RB on a gamepad climbs in and out; aboard, the same controls
 * drive it (Boost fires the thrusters, Lamp switches its lights).
 *
 * Mag-boots (Phase 17b): N, the d-pad's up or the Boots button clamps them on and off.
 * Catch net: X, RT or the Net button throws it; hold Down to brace (on foot, in infested wrecks).
 *
 * Build mode (src/ui/build.ts) has its own controls; while it is open this
 * class is `suspended` and reports no swimming input.
 */

export interface InputState {
  moveX: number;
  moveY: number;
  boost: boolean;
  /** Boost is held down: swimming, it kicks again as soon as the thruster is ready. */
  boostHeld: boolean;
  /** After milestone 8 part 2: the boost / jump control is held down (for jumping on foot). */
  jumpHeld: boolean;
  /** On foot: the sprint control is held (Shift, or the pad's left bumper / stick click). */
  sprint: boolean;
  lamp: boolean;
  scan: boolean;
  scanTap: boolean;
  collect: boolean;
  /** P10d: just came through a door on a held Collect; doors wait until it is let go. */
  doorLocked: boolean;
  /** True for the one frame Board / Exit was pressed (the submersible, milestone 6). */
  board: boolean;
  /** After milestone 12: one frame for the flare launcher (Z, LT). */
  flare: boolean;
  /** True for the one frame KD-1 was sent home with the dive bag (H, d-pad down, the Send button). */
  haul: boolean;
  /** Phase 15: one frame each for releasing the jar's creature (J, d-pad left) and the Field kit (I, View). */
  release: boolean;
  kit: boolean;
  /** Phase 17b: one frame when Boots was pressed (N, d-pad up, the Boots button): clamp the mag-boots on or off. */
  boots: boolean;
  /** One frame when Net was pressed (X, RT, the Net button): throw the catch net. */
  net: boolean;
  /** Playable Alien Resonator: one frame when Sing was pressed (P / U, D-pad right, Touch Sing). */
  sing: boolean;
  /** Which kind of control was used last, so on-screen hints can match it. */
  lastDevice: 'touch' | 'keyboard' | 'mouse' | 'gamepad';
}

import { ReleaseLatch } from './controls/latch';
import { isKey, keysFor, padFor, type Action } from './controls/bindings';

const STICK_RADIUS = 56;
const DEADZONE = 0.15;

export class Input {
  readonly state: InputState = { moveX: 0, moveY: 0, boost: false, boostHeld: false, jumpHeld: false, sprint: false, lamp: false, scan: false, scanTap: false, collect: false, doorLocked: false, board: false, flare: false, haul: false, release: false, kit: false, boots: false, net: false, sing: false, lastDevice: 'keyboard' };

  private keys = new Set<string>();
  private boostQueued = false;
  private lampQueued = false;
  private boostButton = false;
  private scanButton = false;
  private scanTapQueued = false;
  private collectButton = false;
  /** Phase 18: a touch on Collect counts for at least one frame, however quick the tap. */
  private collectTapQueued = false;
  private doorLatch = new ReleaseLatch();

  /** P10d: call on going through an airlock or hatch. One hold opens one door. */
  lockDoors(): void {
    this.doorLatch.arm();
    this.state.doorLocked = true;
  }
  private boardQueued = false;
  private flareQueued = false;
  private haulQueued = false;
  private releaseQueued = false;
  private kitQueued = false;
  private bootsQueued = false;
  private netQueued = false;
  private singQueued = false;

  // Touch stick.
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private stickVec = { x: 0, y: 0 };
  /** Touch: the thumb dragged well past the stick's rim (sprints on foot). */
  private stickFar = false;
  private stickBase: HTMLElement;
  private stickKnob: HTMLElement;

  // Mouse steering.
  private mouseDown = false;
  private mouse = { x: 0, y: 0 };

  // Gamepad buttons from the last frame, to detect presses.
  private padPrev: boolean[] = [];

  /** Where the diver is on screen (CSS px), so the mouse can steer towards it. */
  diverScreen = { x: 0, y: 0 };

  private _suspended = false;
  /** While building, the pointer and keys belong to build mode, so swimming controls are ignored. */
  get suspended(): boolean {
    return this._suspended;
  }
  set suspended(v: boolean) {
    if (v === this._suspended) return;
    this._suspended = v;
    if (v) {
      this.releaseStick();
      this.mouseDown = false;
      this.scanButton = false;
      this.collectButton = false;
    }
  }

  constructor(surface: HTMLElement) {
    this.stickBase = document.getElementById('stick-base')!;
    this.stickKnob = document.getElementById('stick-knob')!;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      this.state.lastDevice = 'keyboard';
      // Phase 13: every key comes from src/controls/bindings.ts (what the control helper shows).
      if (isKey('boost', k)) this.boostQueued = true;
      if (isKey('lamp', k)) this.lampQueued = true;
      if (isKey('scan', k)) this.scanTapQueued = true;
      if (isKey('board', k)) this.boardQueued = true;
      if (isKey('flare', k)) this.flareQueued = true;
      if (isKey('haul', k)) this.haulQueued = true;
      if (isKey('release', k)) this.releaseQueued = true;
      if (isKey('kit', k)) this.kitQueued = true;
      if (isKey('boots', k)) this.bootsQueued = true;
      if (isKey('net', k)) this.netQueued = true;
      if (isKey('sing', k)) this.singQueued = true;
      if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.scanButton = false;
      this.collectButton = false;
      this.mouseDown = false;
      this.releaseStick();
    });

    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        this.state.lastDevice = 'touch';
        document.body.classList.add('touch');
        // A new touch on the left always takes the stick, even if an old one is still on record: if
        // that finger's lift was never heard (Colin, Nov 29, 2026: the stick stuck after the Great
        // Creature case on a phone), the stick would otherwise never start again.
        if (this.stickId !== null && this.stickId !== e.pointerId && !this._suspended && e.clientX < window.innerWidth * 0.55) this.releaseStick();
        if (this.stickId === null && !this._suspended && e.clientX < window.innerWidth * 0.55) {
          this.stickId = e.pointerId;
          // Keep the stick fully on screen even if the thumb lands at the very edge.
          const m = STICK_RADIUS + 12;
          this.stickOrigin = {
            x: Math.max(m, Math.min(window.innerWidth - m, e.clientX)),
            y: Math.max(m, Math.min(window.innerHeight - m, e.clientY)),
          };
          this.stickVec = { x: 0, y: 0 };
          this.stickBase.style.transform = `translate(${this.stickOrigin.x}px, ${this.stickOrigin.y}px)`;
          this.stickKnob.style.transform = `translate(${this.stickOrigin.x}px, ${this.stickOrigin.y}px)`;
          this.stickBase.classList.add('active');
          this.stickKnob.classList.add('active');
          try {
            surface.setPointerCapture(e.pointerId);
          } catch {
            /* capture is a nicety; the window listeners still hear the lift */
          }
        }
      } else if (e.pointerType === 'mouse') {
        this.state.lastDevice = 'mouse';
        document.body.classList.remove('touch');
        if (this._suspended) return;
        if (e.button === 0) this.mouseDown = true;
        if (e.button === 2) this.boostQueued = true;
        this.mouse = { x: e.clientX, y: e.clientY };
      }
    });
    surface.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) {
        let dx = e.clientX - this.stickOrigin.x;
        let dy = e.clientY - this.stickOrigin.y;
        const len = Math.hypot(dx, dy);
        this.stickFar = len > STICK_RADIUS * 1.5;
        if (len > STICK_RADIUS) {
          dx *= STICK_RADIUS / len;
          dy *= STICK_RADIUS / len;
        }
        this.stickVec = { x: dx / STICK_RADIUS, y: dy / STICK_RADIUS };
        this.stickKnob.style.transform = `translate(${this.stickOrigin.x + dx}px, ${this.stickOrigin.y + dy}px)`;
      } else if (e.pointerType === 'mouse') {
        this.mouse = { x: e.clientX, y: e.clientY };
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) this.releaseStick();
      if (e.pointerType === 'mouse' && e.button === 0) this.mouseDown = false;
    };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
    // The stick's finger can be lifted where the surface doesn't hear it (a panel opened or closed under
    // it, or the capture was lost): listen on the window too, so the stick never stays stuck.
    surface.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === this.stickId) this.releaseStick();
    });
    for (const ev of ['pointerup', 'pointercancel'] as const)
      window.addEventListener(ev, (e) => {
        if (e.pointerId === this.stickId) this.releaseStick();
      }, true);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());

    // Many buttons act the moment they are touched, so a panel can open under the finger. The click that ends that
    // same tap must not land on whatever is now there (it closed the Field kit again): a press only clicks what it began on.
    let began: Element | null = null;
    window.addEventListener('pointerdown', (e) => (began = e.target instanceof Element ? e.target : null), true);
    window.addEventListener(
      'click',
      (e) => {
        const on = e.target;
        // Keys and scripts click with no press before them, and a control redrawn mid-press still counts.
        if (!e.detail || !began?.isConnected || !(on instanceof Element) || on.contains(began) || began.contains(on)) return;
        const whole = (n: Element) => n.closest('button, a, label, summary, [role="button"]');
        if (whole(began) && whole(began) === whole(on)) return;
        // A label clicks its own box.
        if (began.closest('label')?.control === on) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );

    // Touch buttons. pointerdown (not click) so they respond instantly.
    const press = (id: string, fn: () => void) => {
      const el = document.getElementById(id)!;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('pressed');
        fn();
      });
      const up = () => el.classList.remove('pressed');
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    };
    press('btn-boost', () => {
      this.boostQueued = true;
      this.boostButton = true;
    });
    const boostEl = document.getElementById('btn-boost')!;
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) boostEl.addEventListener(ev, () => (this.boostButton = false));
    press('btn-lamp', () => (this.lampQueued = true));
    press('btn-sub', () => (this.boardQueued = true));
    press('btn-flare', () => (this.flareQueued = true));
    press('btn-haul', () => (this.haulQueued = true));
    press('btn-release', () => (this.releaseQueued = true));
    press('kit-btn', () => (this.kitQueued = true));
    press('btn-boots', () => (this.bootsQueued = true));
    press('btn-sing', () => (this.singQueued = true));
    press('btn-net', () => {
      this.netQueued = true;
    });
    // Scan is held, not tapped.
    const scanEl = document.getElementById('btn-scan')!;
    scanEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        scanEl.setPointerCapture(e.pointerId);
      } catch {
        /* capture is a nicety; the button works without it */
      }
      scanEl.classList.add('pressed');
      this.scanButton = true;
      this.scanTapQueued = true;
    });
    const scanUp = () => {
      scanEl.classList.remove('pressed');
      this.scanButton = false;
      this.collectButton = false;
    };
    scanEl.addEventListener('pointerup', scanUp);
    scanEl.addEventListener('pointercancel', scanUp);
    scanEl.addEventListener('lostpointercapture', scanUp);
    const colEl = document.getElementById('btn-collect')!;
    colEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        colEl.setPointerCapture(e.pointerId);
      } catch {
        /* capture is a nicety */
      }
      colEl.classList.add('pressed');
      this.collectButton = true;
      this.collectTapQueued = true;
    });
    const colUp = () => {
      colEl.classList.remove('pressed');
      this.collectButton = false;
    };
    colEl.addEventListener('pointerup', colUp);
    colEl.addEventListener('pointercancel', colUp);
    colEl.addEventListener('lostpointercapture', colUp);

    if (window.matchMedia?.('(pointer: coarse)').matches) {
      document.body.classList.add('touch');
      this.state.lastDevice = 'touch';
    }
  }

  private releaseStick(): void {
    this.stickId = null;
    this.stickVec = { x: 0, y: 0 };
    this.stickFar = false;
    this.stickBase.classList.remove('active');
    this.stickKnob.classList.remove('active');
  }

  /** Call once per frame before reading `state`. */
  update(): void {
    let x = 0;
    let y = 0;
    const held = (a: Action) => keysFor(a).some((key) => this.keys.has(key));
    if (held('left')) x -= 1;
    if (held('right')) x += 1;
    if (held('up')) y -= 1;
    if (held('down')) y += 1;
    if (x || y) {
      const l = Math.hypot(x, y);
      x /= l;
      y /= l;
    }

    if (this.stickId !== null) {
      x = this.stickVec.x;
      y = this.stickVec.y;
    } else if (this.mouseDown) {
      const dx = this.mouse.x - this.diverScreen.x;
      const dy = this.mouse.y - this.diverScreen.y;
      const len = Math.hypot(dx, dy);
      const strength = Math.min(1, Math.max(0, (len - 20) / 160));
      if (len > 1) {
        x = (dx / len) * strength;
        y = (dy / len) * strength;
      }
    }

    let scan = this.scanButton || held('scan');
    let collect = this.collectButton || this.collectTapQueued || held('collect');
    this.collectTapQueued = false;
    // On foot, Space jumps and Shift sprints (Colin, after the terrain pass). In the water both still boost.
    let jumpHeld = this.boostButton || held('jump');
    let boostHeld = this.boostButton || held('boost');
    let sprint = held('sprint') || (this.stickId !== null && this.stickFar);

    // Gamepad (first connected pad).
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const len = Math.hypot(ax, ay);
      if (len > DEADZONE) {
        const s = Math.min(1, (len - DEADZONE) / (1 - DEADZONE)) / len;
        x = ax * s;
        y = ay * s;
        this.state.lastDevice = 'gamepad';
      }
      const btn = (a: Action) => padFor(a).some((i) => !!pad.buttons[i]?.pressed);
      const pressed = (a: Action) => padFor(a).some((i) => !!pad.buttons[i]?.pressed && !this.padPrev[i]);
      if (pressed('boost')) this.boostQueued = true;
      if (btn('boost')) boostHeld = true;
      if (pressed('board')) this.boardQueued = true;
      if (pressed('flare')) this.flareQueued = true;
      if (pressed('haul')) this.haulQueued = true;
      if (pressed('release')) this.releaseQueued = true;
      if (pressed('kit')) this.kitQueued = true;
      if (pressed('boots')) this.bootsQueued = true;
      if (pressed('net')) this.netQueued = true;
      if (pressed('sing')) this.singQueued = true;
      if (pressed('lamp')) this.lampQueued = true;
      if (btn('scan')) scan = true;
      if (pressed('scan')) this.scanTapQueued = true;
      if (btn('collect')) collect = true;
      if (btn('jump')) jumpHeld = true;
      if (btn('sprint')) sprint = true;
      if (pad.buttons.some((b, i) => b.pressed && !this.padPrev[i])) this.state.lastDevice = 'gamepad';
      this.padPrev = pad.buttons.map((b) => b.pressed);
      break;
    }

    // Read before suspension zeroes it: a panel opening is not the finger letting go.
    this.state.doorLocked = this.doorLatch.read(collect);

    if (this._suspended) {
      x = y = 0;
      scan = collect = false;
      this.boostQueued = this.lampQueued = this.scanTapQueued = this.boardQueued = this.flareQueued = this.haulQueued = this.releaseQueued = this.bootsQueued = this.netQueued = false;
    }
    this.state.moveX = x;
    this.state.moveY = y;
    this.state.boost = this.boostQueued;
    this.state.boostHeld = boostHeld;
    this.state.jumpHeld = jumpHeld && !this._suspended;
    this.state.sprint = sprint && !this._suspended;
    this.state.lamp = this.lampQueued;
    this.state.scan = scan;
    this.state.scanTap = this.scanTapQueued;
    this.state.collect = collect;
    this.state.board = this.boardQueued;
    this.boardQueued = false;
    this.state.flare = this.flareQueued;
    this.state.haul = this.haulQueued;
    this.state.release = this.releaseQueued;
    this.state.boots = this.bootsQueued;
    this.bootsQueued = false;
    this.state.net = this.netQueued;
    this.netQueued = false;
    // The Field kit and Resonator toggle even while panels suspend play (so I / P closes them again).
    this.state.kit = this.kitQueued;
    this.state.sing = this.singQueued;
    this.flareQueued = this.haulQueued = this.releaseQueued = this.kitQueued = this.singQueued = false;
    this.scanTapQueued = false;
    this.boostQueued = false;
    this.lampQueued = false;
  }
}
