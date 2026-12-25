import { GridPoint } from '../core/types';

export interface PointerViewportAdapter {
  screenToWorld(screenX: number, screenY: number): { x: number; y: number };
  worldToGrid(worldX: number, worldY: number): GridPoint;
  pan(dx: number, dy: number): void;
  zoomAt(screenX: number, screenY: number, factor: number): void;
  setVelocity(vx: number, vy: number): void;
}

interface ActivePointer {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
}

export interface PointerCallbacks {
  onHoverTile: (tile: GridPoint | null) => void;
  onTapWorld: (worldX: number, worldY: number, tile: GridPoint) => void;
  onRightClick?: () => void;
  shouldDragPreview?: (worldX: number, worldY: number) => boolean;
  onDragPreview?: (worldX: number, worldY: number) => void;
}

const DRAG_THRESHOLD_PX = 8;

export class PointerManager {
  private pointers = new Map<number, ActivePointer>();
  private isDragging = false;
  private isDraggingPreview = false;
  private isPinching = false;
  private lastPinchDist = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;
  private velX = 0;
  private velY = 0;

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

  private bind(): void {
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.callbacks.onRightClick?.();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      const { x, y } = this.getLocalCoords(e);
      const now = performance.now();

      this.pointers.set(e.pointerId, {
        id: e.pointerId,
        x,
        y,
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        lastTime: now,
      });

      this.viewport.setVelocity(0, 0);
      this.velX = 0;
      this.velY = 0;

      if (this.pointers.size === 2) {
        this.isPinching = true;
        this.isDragging = true;
        this.isDraggingPreview = false;
        const [p1, p2] = Array.from(this.pointers.values());
        this.lastPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        this.lastPinchMidX = (p1.x + p2.x) * 0.5;
        this.lastPinchMidY = (p1.y + p2.y) * 0.5;
      } else if (this.pointers.size === 1) {
        this.isDragging = false;
        this.isPinching = false;
        const world = this.viewport.screenToWorld(x, y);
        this.isDraggingPreview =
          e.button !== 2 && Boolean(this.callbacks.shouldDragPreview?.(world.x, world.y));
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const { x, y } = this.getLocalCoords(e);
      const world = this.viewport.screenToWorld(x, y);
      this.callbacks.onHoverTile(this.viewport.worldToGrid(world.x, world.y));

      const p = this.pointers.get(e.pointerId);
      if (!p) return;

      const now = performance.now();
      const dt = Math.max(0.001, (now - p.lastTime) / 1000);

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
        const totalDist = Math.hypot(x - p.startX, y - p.startY);
        if (!this.isDragging && totalDist > DRAG_THRESHOLD_PX) {
          this.isDragging = true;
        }
        if (this.isDragging) {
          if (this.isDraggingPreview) {
            this.callbacks.onDragPreview?.(world.x, world.y);
          } else {
            const dx = x - p.lastX;
            const dy = y - p.lastY;
            this.viewport.pan(dx, dy);
            this.velX = dx / dt;
            this.velY = dy / dt;
          }
        }
      }
    });

    const handlePointerUp = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);

      if (!p) return;

      if (this.pointers.size === 0) {
        if (!this.isDragging && !this.isPinching && e.button !== 2) {
          const world = this.viewport.screenToWorld(p.x, p.y);
          const tile = this.viewport.worldToGrid(world.x, world.y);
          this.callbacks.onTapWorld(world.x, world.y, tile);
        } else if (this.isDragging && !this.isPinching && !this.isDraggingPreview) {
          const maxVel = 1200;
          const vx = Math.max(-maxVel, Math.min(maxVel, this.velX * 0.45));
          const vy = Math.max(-maxVel, Math.min(maxVel, this.velY * 0.45));
          this.viewport.setVelocity(vx, vy);
        }
        this.isDragging = false;
        this.isDraggingPreview = false;
        this.isPinching = false;
      } else if (this.pointers.size === 1) {
        this.isPinching = false;
        const [remaining] = Array.from(this.pointers.values());
        remaining.lastX = remaining.x;
        remaining.lastY = remaining.y;
      }
    };

    this.canvas.addEventListener('pointerup', handlePointerUp);
    this.canvas.addEventListener('pointercancel', handlePointerUp);
    this.canvas.addEventListener('pointerleave', () => {
      if (this.pointers.size === 0) {
        this.callbacks.onHoverTile(null);
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const { x, y } = this.getLocalCoords(e);
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.viewport.zoomAt(x, y, factor);
      },
      { passive: false }
    );
  }

  resetPointers(): void {
    this.pointers.clear();
    this.isDragging = false;
    this.isDraggingPreview = false;
    this.isPinching = false;
    this.lastPinchDist = 0;
    this.velX = 0;
    this.velY = 0;
    this.viewport.setVelocity(0, 0);
    this.callbacks.onHoverTile(null);
  }
}
