import type { GameSettings, InputContext, InputIntent } from './types';

export interface InputActionHandlers {
  getContext: () => InputContext;
  onToggleMap: () => void;
  onToggleMute: () => void;
  onPauseOrResume: () => void;
  onCloseModal?: () => void;
  onSkipTutorialOrCinematic: () => void;
  onLookDelta: (yawDelta: number, pitchDelta: number) => void;
  onPointerLockChange: (locked: boolean) => void;
  onTabHidden: () => void;
  onUserGesture: () => void;
  isSoftwareGl: () => boolean;
}

function applyDeadzone(val: number, deadzone: number): number {
  const abs = Math.abs(val);
  if (abs < deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.sign(val) * scaled * scaled;
}

/**
 * Context-Aware Input Manager (Keyboard + Mouse Pointer Lock / Drag-Look + Xbox Gamepad).
 * - Fixes D32: routes all keys/mouse strictly by explicit InputContext (Menu | Gameplay | Map | Cinematic | Paused)
 * - Buffers discrete ability presses cleanly into a pure InputIntent consumed inside the 120 Hz fixed step!
 */
export class InputManager {
  private domElement: HTMLElement;
  private handlers: InputActionHandlers;
  private settings: GameSettings;

  private heldKeys = new Set<string>();
  private justPressedKeys = new Set<string>();
  private justReleasedKeys = new Set<string>();

  // Discrete gameplay intents latched until consumed by the next 120 Hz fixed step
  private pendingBluePortal = false;
  private pendingOrangePortal = false;
  private pendingReload = false;
  private pendingSwingStart = false;
  private pendingSwingRelease = false;
  private pendingShootPress = false;
  private accumYawDelta = 0;
  private accumPitchDelta = 0;

  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private pointerLocked = false;
  private dragLookActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Gamepad previous-frame button states for edge detection
  private prevGpButtons: boolean[] = new Array(17).fill(false);
  private gpSwingActive = false;
  private gpSprintToggle = false;
  private gpShootHeld = false;
  private gamepadConnected = false;

  constructor(
    domElement: HTMLElement,
    settings: GameSettings,
    handlers: InputActionHandlers,
  ) {
    this.domElement = domElement;
    this.settings = settings;
    this.handlers = handlers;
    this.bind();
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public isGamepadConnected(): boolean {
    return this.gamepadConnected;
  }

  public requestPointerLock(): void {
    if (this.handlers.isSoftwareGl()) return;
    if (this.handlers.getContext() !== 'Gameplay') return;
    try {
      if (
        document.pointerLockElement !== this.domElement &&
        typeof this.domElement.requestPointerLock === 'function'
      ) {
        const res = this.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Ignore pointer lock denial
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
        document.exitPointerLock();
      }
    } catch {
      // Ignore
    }
  }

  public clearAll(): void {
    this.heldKeys.clear();
    this.justPressedKeys.clear();
    this.justReleasedKeys.clear();
    this.pendingBluePortal = false;
    this.pendingOrangePortal = false;
    this.pendingReload = false;
    this.pendingSwingStart = false;
    this.pendingSwingRelease = false;
    this.pendingShootPress = false;
    this.accumYawDelta = 0;
    this.accumPitchDelta = 0;
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.dragLookActive = false;
    this.gpSwingActive = false;
    this.gpSprintToggle = false;
    this.gpShootHeld = false;
  }

  public pollMenuButtons(): void {
    const pads =
      typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads()
        : null;
    const gp = pads ? Array.from(pads).find((p) => p && p.connected) ?? null : null;
    this.gamepadConnected = gp !== null;
    if (!gp) return;

    const btn = (idx: number): boolean => Boolean(gp.buttons[idx]?.pressed);
    const justPressed = (idx: number): boolean => btn(idx) && !this.prevGpButtons[idx];
    const ctx = this.handlers.getContext();

    if (ctx === 'Cinematic') {
      if (justPressed(0) || justPressed(3)) {
        this.handlers.onSkipTutorialOrCinematic();
      }
    } else if (ctx === 'Map') {
      if (justPressed(8) || justPressed(1) || justPressed(9)) {
        this.handlers.onToggleMap();
      }
    } else if (ctx === 'Paused') {
      if (justPressed(9) || justPressed(1)) {
        this.handlers.onPauseOrResume();
      }
    } else if (ctx === 'Menu') {
      if (justPressed(1)) {
        this.handlers.onCloseModal?.();
      }
    }

    for (let i = 0; i < Math.min(17, gp.buttons.length); i++) {
      this.prevGpButtons[i] = btn(i);
    }
  }

  /**
   * Produces a pure InputIntent for one 120 Hz fixed step and consumes latched edge triggers.
   */
  public pollIntent(dt: number): InputIntent {
    const ctx = this.handlers.getContext();
    if (ctx !== 'Gameplay') {
      this.consumeLatched();
      return {
        forward: 0,
        right: 0,
        turnDeltaYaw: 0,
        turnDeltaPitch: 0,
        sprintHeld: false,
        jumpPressed: false,
        jumpHeld: false,
        jumpJustReleased: false,
        slideHeld: false,
        slideJustPressed: false,
        shootHeld: false,
        shootPressed: false,
        reloadPressed: false,
        swingStartPressed: false,
        swingReleasePressed: false,
        bluePortalPressed: false,
        orangePortalPressed: false,
      };
    }

    let forward =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    let right =
      (this.heldKeys.has('KeyD') ? 1 : 0) - (this.heldKeys.has('KeyA') ? 1 : 0);

    const kbTurnSpeed = 2.25;
    let turnDeltaYaw =
      this.accumYawDelta +
      ((this.heldKeys.has('ArrowLeft') ? 1 : 0) -
        (this.heldKeys.has('ArrowRight') ? 1 : 0)) *
        kbTurnSpeed *
        dt;
    let turnDeltaPitch = this.accumPitchDelta;

    let sprintHeld =
      this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.gpSprintToggle;
    let jumpPressed = this.justPressedKeys.has('Space');
    let jumpHeld = this.heldKeys.has('Space');
    let jumpJustReleased = this.justReleasedKeys.has('Space');
    let slideHeld =
      this.heldKeys.has('KeyC') ||
      this.heldKeys.has('ControlLeft') ||
      this.heldKeys.has('ControlRight');
    let slideJustPressed =
      this.justPressedKeys.has('KeyC') ||
      this.justPressedKeys.has('ControlLeft') ||
      this.justPressedKeys.has('ControlRight');
    let shootHeld = this.mouseLeftHeld || this.heldKeys.has('KeyJ') || this.gpShootHeld;
    let shootPressed = this.pendingShootPress;
    let reloadPressed = this.pendingReload;
    let swingStartPressed = this.pendingSwingStart;
    let swingReleasePressed = this.pendingSwingRelease;
    let bluePortalPressed = this.pendingBluePortal;
    let orangePortalPressed = this.pendingOrangePortal;

    // Poll standard Xbox-layout Gamepad if connected
    const pads =
      typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads()
        : null;
    const gp = pads ? Array.from(pads).find((p) => p && p.connected) ?? null : null;
    this.gamepadConnected = gp !== null;
    if (!gp) {
      this.gpShootHeld = false;
    }

    if (gp) {
      const dz = this.settings.gamepadDeadzone;
      const lx = applyDeadzone(gp.axes[0] ?? 0, dz);
      const ly = applyDeadzone(gp.axes[1] ?? 0, dz);
      const rx = applyDeadzone(gp.axes[2] ?? 0, dz);
      const ry = applyDeadzone(gp.axes[3] ?? 0, dz);

      if (Math.abs(ly) > 0.01) forward = Math.max(-1, Math.min(1, forward - ly));
      if (Math.abs(lx) > 0.01) right = Math.max(-1, Math.min(1, right + lx));

      const lookRate = 2.4 * this.settings.gamepadSensitivity;
      if (Math.abs(rx) > 0.001) turnDeltaYaw -= rx * lookRate * dt;
      if (Math.abs(ry) > 0.001) {
        const ySign = this.settings.invertY ? 1 : -1;
        turnDeltaPitch += ry * ySign * lookRate * 0.8 * dt;
      }

      const btn = (idx: number): boolean => Boolean(gp.buttons[idx]?.pressed);
      const val = (idx: number): number => gp.buttons[idx]?.value ?? 0;
      const justPressed = (idx: number): boolean => btn(idx) && !this.prevGpButtons[idx];
      const justReleased = (idx: number): boolean => !btn(idx) && this.prevGpButtons[idx];

      if (justPressed(0)) jumpPressed = true;
      if (btn(0)) jumpHeld = true;
      if (justReleased(0)) jumpJustReleased = true;

      if (btn(1)) slideHeld = true;
      if (justPressed(1)) slideJustPressed = true;
      if (justPressed(2)) reloadPressed = true;
      if (justPressed(3)) this.handlers.onSkipTutorialOrCinematic();
      if (justPressed(4)) bluePortalPressed = true;
      if (justPressed(5)) orangePortalPressed = true;

      const ltDown = val(6) > 0.35 || btn(6);
      if (ltDown && !this.gpSwingActive) {
        this.gpSwingActive = true;
        swingStartPressed = true;
      } else if (!ltDown && this.gpSwingActive) {
        this.gpSwingActive = false;
        swingReleasePressed = true;
      }

      const rtDown = val(7) > 0.35 || btn(7);
      this.gpShootHeld = rtDown;
      if (rtDown) {
        shootHeld = true;
        if (!this.prevGpButtons[7]) {
          this.handlers.onUserGesture();
          shootPressed = true;
        }
      }

      if (justPressed(8)) this.handlers.onToggleMap();
      if (justPressed(9)) this.handlers.onPauseOrResume();
      if (justPressed(10)) this.gpSprintToggle = !this.gpSprintToggle;
      if (forward < 0.25) this.gpSprintToggle = false;
      if (this.gpSprintToggle) sprintHeld = true;

      for (let i = 0; i < Math.min(17, gp.buttons.length); i++) {
        this.prevGpButtons[i] = i === 6 ? ltDown : i === 7 ? rtDown : btn(i);
      }
    }

    this.consumeLatched();

    return {
      forward,
      right,
      turnDeltaYaw,
      turnDeltaPitch,
      sprintHeld,
      jumpPressed,
      jumpHeld,
      jumpJustReleased,
      slideHeld,
      slideJustPressed,
      shootHeld,
      shootPressed,
      reloadPressed,
      swingStartPressed,
      swingReleasePressed,
      bluePortalPressed,
      orangePortalPressed,
    };
  }

  private consumeLatched(): void {
    this.justPressedKeys.clear();
    this.justReleasedKeys.clear();
    this.pendingBluePortal = false;
    this.pendingOrangePortal = false;
    this.pendingReload = false;
    this.pendingSwingStart = false;
    this.pendingSwingRelease = false;
    this.pendingShootPress = false;
    this.accumYawDelta = 0;
    this.accumPitchDelta = 0;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const ctx = this.handlers.getContext();

    if (
      ctx === 'Gameplay' &&
      (code === 'Space' ||
        code === 'Tab' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight')
    ) {
      e.preventDefault();
    } else if (ctx === 'Map' && code === 'Tab') {
      e.preventDefault();
    }

    if (!this.heldKeys.has(code)) {
      this.justPressedKeys.add(code);
    }
    this.heldKeys.add(code);

    if (e.repeat) return;

    if (code === 'KeyM' && ctx !== 'Menu') {
      this.handlers.onToggleMute();
      return;
    }

    if (ctx === 'Menu') {
      if (code === 'Escape') {
        this.handlers.onCloseModal?.();
      }
      return;
    }

    if (ctx === 'Cinematic') {
      if (code === 'Space' || code === 'KeyT' || code === 'Enter' || code === 'Escape') {
        this.handlers.onSkipTutorialOrCinematic();
      }
      return;
    }

    if (ctx === 'Map') {
      if (code === 'Tab' || code === 'KeyP' || code === 'Escape') {
        this.handlers.onToggleMap();
      }
      return;
    }

    if (ctx === 'Paused') {
      if (code === 'KeyP' || code === 'Escape') {
        this.handlers.onPauseOrResume();
      }
      return;
    }

    // Gameplay context
    if (code === 'Tab') {
      this.handlers.onToggleMap();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      this.handlers.onPauseOrResume();
      return;
    }
    if (code === 'KeyT') {
      this.handlers.onSkipTutorialOrCinematic();
      return;
    }
    if (code === 'KeyQ') this.pendingBluePortal = true;
    else if (code === 'KeyF') this.pendingOrangePortal = true;
    else if (code === 'KeyR') this.pendingReload = true;
    else if (code === 'KeyE') this.pendingSwingStart = true;
    else if (code === 'KeyJ') {
      this.handlers.onUserGesture();
      this.pendingShootPress = true;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.heldKeys.delete(code);
    this.justReleasedKeys.add(code);
    if (code === 'KeyE') {
      this.pendingSwingRelease = true;
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    const ctx = this.handlers.getContext();
    if (e.target !== this.domElement) return;

    if (ctx === 'Cinematic') {
      this.handlers.onUserGesture();
      this.handlers.onSkipTutorialOrCinematic();
      return;
    }
    if (ctx !== 'Gameplay') return;

    this.handlers.onUserGesture();
    if (e.button === 0) {
      this.mouseLeftHeld = true;
      if (!this.pointerLocked && !this.handlers.isSoftwareGl()) {
        this.requestPointerLock();
      }
      this.dragLookActive = !this.pointerLocked;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pendingShootPress = true;
    } else if (e.button === 2) {
      this.mouseRightHeld = true;
      this.pendingSwingStart = true;
    } else if (e.button === 1) {
      e.preventDefault();
      this.pendingOrangePortal = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
      this.dragLookActive = false;
    } else if (e.button === 2) {
      this.mouseRightHeld = false;
      this.pendingSwingRelease = true;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.handlers.getContext() !== 'Gameplay') return;
    const baseSens = 0.0022 * this.settings.mouseSensitivity;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = Math.max(-240, Math.min(240, e.movementX));
      dy = Math.max(-240, Math.min(240, e.movementY));
    } else if (this.dragLookActive) {
      dx = (e.clientX - this.lastPointerX) * 1.25;
      dy = (e.clientY - this.lastPointerY) * 1.25;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else {
      return;
    }

    const ySign = this.settings.invertY ? -1 : 1;
    const yawDelta = -dx * baseSens;
    const pitchDelta = -dy * baseSens * ySign;
    this.accumYawDelta += yawDelta;
    this.accumPitchDelta += pitchDelta;
    this.handlers.onLookDelta(-yawDelta, -pitchDelta);
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.domElement) {
      e.preventDefault();
    }
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.domElement;
    this.handlers.onPointerLockChange(this.pointerLocked);
  };

  private onWindowBlur = (): void => {
    this.clearAll();
    this.pendingSwingRelease = true;
    if (this.handlers.getContext() === 'Gameplay') {
      this.handlers.onTabHidden();
    }
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearAll();
      this.pendingSwingRelease = true;
      this.handlers.onTabHidden();
    }
  };

  private onGamepadConnected = (): void => {
    this.gamepadConnected = true;
  };

  private onGamepadDisconnected = (): void => {
    this.gamepadConnected = false;
  };

  private bind(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('gamepadconnected', this.onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('gamepadconnected', this.onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
