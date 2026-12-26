import { GridPoint } from '../core/types';

export interface PointerViewportAdapter {
  screenToWorld(screenX: number, screenY: number): { x: number; y: number };
  worldToGrid(worldX: number, worldY: number): GridPoint;
  pan(dx: number, dy: number): void;
  zoomAt(screenX: number, screenY: number, factor: number): void;
  zoomAtSmooth?: (screenX: number, screenY: number, factor: number) => void;
  setVelocity(vx: number, vy: number): void;
}

interface ActivePointer {
  id: number;
  button: number;
  pointerType: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
}

interface VelocitySample {
  x: number;
  y: number;
  t: number;
}

export interface PointerCallbacks {
  onHoverTile: (tile: GridPoint | null) => void;
  onHoverWorld?: (worldX: number, worldY: number, tile: GridPoint | null, pointerType: string) => void;
  onTapWorld: (worldX: number, worldY: number, tile: GridPoint, pointerType: string) => void;
  onRightClick?: () => void;
  shouldDragPreview?: (
    worldX: number,
    worldY: number,
    screenX: number,
    screenY: number,
    pointerType: string
  ) => boolean;
  onDragPreviewStart?: (worldX: number, worldY: number, screenX: number, screenY: number) => void;
  onDragPreview?: (worldX: number, worldY: number, screenX: number, screenY: number) => void;
  onDragPreviewEnd?: (worldX: number, worldY: number) => void;
}

const MOUSE_DRAG_THRESHOLD_PX = 4;
const TOUCH_DRAG_THRESHOLD_PX = 6;
const VELOCITY_WINDOW_MS = 85;
const STOP_IDLE_MS = 65;
const PINCH_COOLDOWN_MS = 120;

export class PointerManager {
  private pointers = new Map<number, ActivePointer>();
  private isDragging = false;
  private isDraggingPreview = false;
  private previewDragStarted = false;
  private isPinching = false;
  private rightButtonPanning = false;
  private suppressNextContextMenu = false;
  private pinchCooldownUntil = 0;
  private lastPinchDist = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;
  private samples: VelocitySample[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private viewport: PointerViewportAdapter,
    private callbacks: PointerCallbacks
  ) {
    this.bind();
  }

  private getLocalCoords(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private pushSample(x: number, y: number, t: number): void {
    this.samples.push({ x, y, t });
    const cutoff = t - VELOCITY_WINDOW_MS;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }
  }

  private computeReleaseVelocity(now: number, pointerType: string): { vx: number; vy: number } {
    if (this.samples.length < 2) return { vx: 0, vy: 0 };
    const latest = this.samples[this.samples.length - 1];
    if (now - latest.t > STOP_IDLE_MS) {
      return { vx: 0, vy: 0 };
    }
    const oldest = this.samples[0];
    const dt = (latest.t - oldest.t) / 1000;
    if (dt < 0.01) return { vx: 0, vy: 0 };

    const rawVx = (latest.x - oldest.x) / dt;
    const rawVy = (latest.y - oldest.y) / dt;
    const scale = pointerType === 'touch' ? 0.72 : 0.4;
    const maxVel = pointerType === 'touch' ? 1650 : 1150;
    return {
      vx: Math.max(-maxVel, Math.min(maxVel, rawVx * scale)),
      vy: Math.max(-maxVel, Math.min(maxVel, rawVy * scale)),
    };
  }

  private bind(): void {
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.suppressNextContextMenu) {
        this.suppressNextContextMenu = false;
        return;
      }
      this.callbacks.onRightClick?.();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }
      const { x, y } = this.getLocalCoords(e);
      const now = performance.now();

      this.pointers.set(e.pointerId, {
        id: e.pointerId,
        button: e.button,
        pointerType: e.pointerType || 'mouse',
        x,
        y,
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        lastTime: now,
      });

      this.viewport.setVelocity(0, 0);
      this.samples.length = 0;
      this.pushSample(x, y, now);

      if (this.pointers.size === 2) {
        this.isPinching = true;
        this.isDragging = true;
        this.isDraggingPreview = false;
        this.previewDragStarted = false;
        this.rightButtonPanning = false;
        const [p1, p2] = Array.from(this.pointers.values());
        this.lastPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        this.lastPinchMidX = (p1.x + p2.x) * 0.5;
        this.lastPinchMidY = (p1.y + p2.y) * 0.5;
      } else if (this.pointers.size === 1) {
        this.isDragging = false;
        this.isPinching = false;
        this.previewDragStarted = false;
        this.rightButtonPanning = e.button === 2 || e.button === 1;
        const world = this.viewport.screenToWorld(x, y);
        this.isDraggingPreview =
          e.button === 0 &&
          Boolean(this.callbacks.shouldDragPreview?.(world.x, world.y, x, y, e.pointerType || 'mouse'));
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const { x, y } = this.getLocalCoords(e);
      const world = this.viewport.screenToWorld(x, y);
      const tile = this.viewport.worldToGrid(world.x, world.y);
      this.callbacks.onHoverTile(tile);
      this.callbacks.onHoverWorld?.(world.x, world.y, tile, e.pointerType || 'mouse');

      const p = this.pointers.get(e.pointerId);
      if (!p) return;

      const now = performance.now();
      p.lastX = p.x;
      p.lastY = p.y;
      p.x = x;
      p.y = y;
      p.lastTime = now;

      if (this.pointers.size === 2) {
        const [p1, p2] = Array.from(this.pointers.values());
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const midX = (p1.x + p2.x) * 0.5;
        const midY = (p1.y + p2.y) * 0.5;

        if (this.lastPinchDist > 10 && dist > 10) {
          const factor = dist / this.lastPinchDist;
          this.viewport.zoomAt(midX, midY, factor);
        }
        this.viewport.pan(midX - this.lastPinchMidX, midY - this.lastPinchMidY);
        this.lastPinchDist = dist;
        this.lastPinchMidX = midX;
        this.lastPinchMidY = midY;
        return;
      }

      if (this.pointers.size === 1 && !this.isPinching) {
        if (now < this.pinchCooldownUntil) {
          p.startX = x;
          p.startY = y;
          return;
        }
        const threshold = p.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD_PX : MOUSE_DRAG_THRESHOLD_PX;
        const totalDist = Math.hypot(x - p.startX, y - p.startY);
        if (!this.isDragging && totalDist > threshold) {
          this.isDragging = true;
          if (this.isDraggingPreview && !this.previewDragStarted) {
            this.previewDragStarted = true;
            const startWorld = this.viewport.screenToWorld(p.startX, p.startY);
            this.callbacks.onDragPreviewStart?.(startWorld.x, startWorld.y, p.startX, p.startY);
          } else if (!this.isDraggingPreview) {
            // Smooth handoff on threshold crossing: apply accumulated offset instead of jumping/dropping
            const dx0 = x - p.startX;
            const dy0 = y - p.startY;
            this.viewport.pan(dx0, dy0);
            this.samples.length = 0;
            this.pushSample(p.startX, p.startY, now - 16);
            this.pushSample(x, y, now);
            if (p.button === 2) this.suppressNextContextMenu = true;
            return;
          }
        }
        if (this.isDragging) {
          if (this.isDraggingPreview) {
            this.callbacks.onDragPreview?.(world.x, world.y, x, y);
          } else {
            const dx = x - p.lastX;
            const dy = y - p.lastY;
            this.viewport.pan(dx, dy);
            this.pushSample(x, y, now);
            if (p.button === 2) this.suppressNextContextMenu = true;
          }
        }
      }
    });

    const handlePointerUp = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);

      if (!p) return;
      const now = performance.now();

      if (this.pointers.size === 0) {
        if (this.previewDragStarted) {
          const world = this.viewport.screenToWorld(p.x, p.y);
          this.callbacks.onDragPreviewEnd?.(world.x, world.y);
        } else if (
          !this.isDragging &&
          !this.isPinching &&
          !this.rightButtonPanning &&
          e.button === 0 &&
          now >= this.pinchCooldownUntil
        ) {
          const world = this.viewport.screenToWorld(p.x, p.y);
          const tile = this.viewport.worldToGrid(world.x, world.y);
          this.callbacks.onTapWorld(world.x, world.y, tile, p.pointerType);
        } else if (
          this.isDragging &&
          !this.isPinching &&
          !this.isDraggingPreview &&
          now >= this.pinchCooldownUntil
        ) {
          const { vx, vy } = this.computeReleaseVelocity(now, p.pointerType);
          this.viewport.setVelocity(vx, vy);
        }
        this.isDragging = false;
        this.isDraggingPreview = false;
        this.previewDragStarted = false;
        this.isPinching = false;
        this.rightButtonPanning = false;
        this.samples.length = 0;
      } else if (this.pointers.size === 1) {
        this.isPinching = false;
        this.pinchCooldownUntil = now + PINCH_COOLDOWN_MS;
        this.samples.length = 0;
        this.viewport.setVelocity(0, 0);
        const [remaining] = Array.from(this.pointers.values());
        remaining.startX = remaining.x;
        remaining.startY = remaining.y;
        remaining.lastX = remaining.x;
        remaining.lastY = remaining.y;
        remaining.lastTime = now;
      }
    };

    this.canvas.addEventListener('pointerup', handlePointerUp);
    this.canvas.addEventListener('pointercancel', handlePointerUp);
    this.canvas.addEventListener('pointerleave', () => {
      if (this.pointers.size === 0) {
        this.callbacks.onHoverTile(null);
        this.callbacks.onHoverWorld?.(0, 0, null, 'mouse');
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const { x, y } = this.getLocalCoords(e);
        const unit = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 300 : 1;
        const normY = (e.deltaY || 0) * unit;
        const normX = (e.deltaX || 0) * unit;

        // Trackpad two-finger horizontal/diagonal scroll (non-pinch) pans smoothly
        if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(normX) > 2 && Math.abs(normY) < 60) {
          this.viewport.setVelocity(0, 0);
          this.viewport.pan(-normX * 0.9, -normY * 0.9);
          return;
        }

        const clamped = Math.max(-140, Math.min(140, normY));
        const sensitivity = e.ctrlKey ? 0.0045 : 0.0018;
        const factor = Math.exp(-clamped * sensitivity);
        if (this.viewport.zoomAtSmooth) {
          this.viewport.zoomAtSmooth(x, y, factor);
        } else {
          this.viewport.zoomAt(x, y, factor);
        }
      },
      { passive: false }
    );
  }

  resetPointers(): void {
    this.pointers.clear();
    this.isDragging = false;
    this.isDraggingPreview = false;
    this.previewDragStarted = false;
    this.isPinching = false;
    this.rightButtonPanning = false;
    this.suppressNextContextMenu = false;
    this.pinchCooldownUntil = 0;
    this.lastPinchDist = 0;
    this.samples.length = 0;
    this.viewport.setVelocity(0, 0);
    this.callbacks.onHoverTile(null);
    this.callbacks.onHoverWorld?.(0, 0, null, 'mouse');
  }
}
