export interface KeyboardShortcutsCallbacks {
  isPlaying: () => boolean;
  getSpeed: () => number;
  setSpeed: (speed: number) => void;
  onEscape: () => void;
  onEnter?: () => void;
  onToggleBuildCatalog: () => void;
  onToggleMinimap: () => void;
  onCenterCamera: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Desktop keyboard shortcuts and continuous WASD / arrow camera pan state.
 * Pure input module with zero render/world dependencies.
 */
export class KeyboardShortcuts {
  private heldKeys = new Set<string>();
  private lastActiveSpeed = 1;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;

  constructor(private cb: KeyboardShortcutsCallbacks) {
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onBlurBound = () => this.heldKeys.clear();
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDownBound);
      window.addEventListener('keyup', this.onKeyUpBound);
      window.addEventListener('blur', this.onBlurBound);
    }
  }

  dispose(): void {
    this.heldKeys.clear();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDownBound);
      window.removeEventListener('keyup', this.onKeyUpBound);
      window.removeEventListener('blur', this.onBlurBound);
    }
  }

  clearHeld(): void {
    this.heldKeys.clear();
  }

  getPanVector(): { x: number; y: number } {
    if (!this.cb.isPlaying() || this.heldKeys.size === 0) return { x: 0, y: 0 };
    let x = 0;
    let y = 0;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) x += 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) x -= 1;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) y += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) y -= 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target)) return;

    if (e.key === 'Escape') {
      this.cb.onEscape();
      return;
    }

    if (!this.cb.isPlaying()) return;

    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      this.heldKeys.add(e.code);
      return;
    }

    if (e.repeat) return;

    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
      const cur = this.cb.getSpeed();
      if (cur > 0) {
        this.lastActiveSpeed = cur;
        this.cb.setSpeed(0);
      } else {
        this.cb.setSpeed(this.lastActiveSpeed || 1);
      }
    } else if (e.key === '0') {
      this.cb.setSpeed(0);
    } else if (e.key === '1') {
      this.lastActiveSpeed = 1;
      this.cb.setSpeed(1);
    } else if (e.key === '2') {
      this.lastActiveSpeed = 2;
      this.cb.setSpeed(2);
    } else if (e.key === '3') {
      this.lastActiveSpeed = 3;
      this.cb.setSpeed(3);
    } else if (e.key === 'b' || e.key === 'B') {
      this.cb.onToggleBuildCatalog();
    } else if (e.key === 'm' || e.key === 'M') {
      this.cb.onToggleMinimap();
    } else if (e.key === 'h' || e.key === 'H') {
      this.cb.onCenterCamera();
    } else if (e.key === 'Enter' && this.cb.onEnter) {
      this.cb.onEnter();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
    if ((e.code === 'Space' || e.key === ' ') && this.cb.isPlaying() && !isEditableTarget(e.target)) {
      e.preventDefault();
    }
  }
}
