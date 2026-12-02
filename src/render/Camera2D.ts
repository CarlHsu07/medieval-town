import { MAP_SIZE, WorldPoint } from '../core/types';
import { gridCenterToWorld } from '../world/IsoMath';

export class Camera2D {
  offsetX = 0;
  offsetY = 0;
  zoom = 1.0;

  private velX = 0;
  private velY = 0;

  readonly minZoom = 0.34;
  readonly maxZoom = 2.2;

  viewportW = 800;
  viewportH = 600;
  mapSize = MAP_SIZE;

  setMapSize(size: number): void {
    this.mapSize = size;
    this.clampBounds();
  }

  resize(w: number, h: number): void {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
  }

  centerOnGrid(gx: number, gy: number, zoom?: number): void {
    if (zoom !== undefined) {
      this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    }
    const world = gridCenterToWorld(gx, gy);
    this.offsetX = this.viewportW * 0.5 - world.x * this.zoom;
    this.offsetY = this.viewportH * 0.5 - world.y * this.zoom;
    this.velX = 0;
    this.velY = 0;
  }

  pan(dx: number, dy: number): void {
    this.offsetX += dx;
    this.offsetY += dy;
    this.clampBounds();
  }

  setVelocity(vx: number, vy: number): void {
    this.velX = vx;
    this.velY = vy;
  }

  updateInertia(dt: number): void {
    if (Math.hypot(this.velX, this.velY) < 5) {
      this.velX = 0;
      this.velY = 0;
      return;
    }
    this.offsetX += this.velX * dt;
    this.offsetY += this.velY * dt;
    const decay = Math.pow(0.08, dt);
    this.velX *= decay;
    this.velY *= decay;
    this.clampBounds();
  }

  zoomAt(screenX: number, screenY: number, factor: number): void {
    const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    const ratio = newZoom / this.zoom;
    this.offsetX = screenX - (screenX - this.offsetX) * ratio;
    this.offsetY = screenY - (screenY - this.offsetY) * ratio;
    this.zoom = newZoom;
    this.clampBounds();
  }

  screenToWorld(sx: number, sy: number): WorldPoint {
    return {
      x: (sx - this.offsetX) / this.zoom,
      y: (sy - this.offsetY) / this.zoom,
    };
  }

  worldToScreen(wx: number, wy: number): WorldPoint {
    return {
      x: wx * this.zoom + this.offsetX,
      y: wy * this.zoom + this.offsetY,
    };
  }

  private clampBounds(): void {
    const center = gridCenterToWorld(this.mapSize * 0.5, this.mapSize * 0.5);
    const maxOffset = this.mapSize * 36 * this.zoom;
    const targetX = this.viewportW * 0.5 - center.x * this.zoom;
    const targetY = this.viewportH * 0.5 - center.y * this.zoom;

    this.offsetX = Math.max(targetX - maxOffset, Math.min(targetX + maxOffset, this.offsetX));
    this.offsetY = Math.max(targetY - maxOffset * 0.75, Math.min(targetY + maxOffset * 0.75, this.offsetY));
  }
}
