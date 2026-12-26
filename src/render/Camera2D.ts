import { MAP_SIZE, TILE_H, TILE_W, WorldPoint } from '../core/types';
import { gridCenterToWorld } from '../world/IsoMath';

export class Camera2D {
  offsetX = 0;
  offsetY = 0;
  zoom = 1.0;

  private targetZoom = 1.0;
  private zoomPivotX = 0;
  private zoomPivotY = 0;
  private hasZoomTarget = false;

  private velX = 0;
  private velY = 0;

  readonly minZoom = 0.2;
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
    this.clampBounds();
  }

  centerOnGrid(gx: number, gy: number, zoom?: number): void {
    if (zoom !== undefined) {
      this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    }
    this.targetZoom = this.zoom;
    this.hasZoomTarget = false;
    const world = gridCenterToWorld(gx, gy);
    this.offsetX = this.viewportW * 0.5 - world.x * this.zoom;
    this.offsetY = this.viewportH * 0.5 - world.y * this.zoom;
    this.velX = 0;
    this.velY = 0;
    this.clampBounds();
  }

  pan(dx: number, dy: number): void {
    this.offsetX += dx;
    this.offsetY += dy;
    this.clampBounds();
  }

  setVelocity(vx: number, vy: number): void {
    this.velX = Number.isFinite(vx) ? vx : 0;
    this.velY = Number.isFinite(vy) ? vy : 0;
  }

  updateInertia(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    let changed = false;

    if (this.hasZoomTarget) {
      const diff = this.targetZoom - this.zoom;
      if (Math.abs(diff) < 0.0008) {
        this.applyZoomAt(this.zoomPivotX, this.zoomPivotY, this.targetZoom);
        this.hasZoomTarget = false;
      } else {
        const lerp = 1 - Math.exp(-16 * safeDt);
        this.applyZoomAt(this.zoomPivotX, this.zoomPivotY, this.zoom + diff * lerp);
      }
      changed = true;
    }

    const speed = Math.hypot(this.velX, this.velY);
    if (speed >= 8) {
      this.offsetX += this.velX * safeDt;
      this.offsetY += this.velY * safeDt;
      const decay = Math.exp(-5.0 * safeDt);
      this.velX *= decay;
      this.velY *= decay;
      changed = true;
    } else if (this.velX !== 0 || this.velY !== 0) {
      this.velX = 0;
      this.velY = 0;
    }

    if (changed) {
      this.clampBounds();
    }
  }

  zoomAt(screenX: number, screenY: number, factor: number): void {
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    this.targetZoom = nextZoom;
    this.hasZoomTarget = false;
    this.applyZoomAt(screenX, screenY, nextZoom);
    this.clampBounds();
  }

  zoomAtSmooth(screenX: number, screenY: number, factor: number): void {
    const base = this.hasZoomTarget ? this.targetZoom : this.zoom;
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, base * factor));
    this.targetZoom = nextZoom;
    this.zoomPivotX = screenX;
    this.zoomPivotY = screenY;
    this.hasZoomTarget = true;
  }

  private applyZoomAt(screenX: number, screenY: number, nextZoom: number): void {
    if (this.zoom <= 0) return;
    const ratio = nextZoom / this.zoom;
    this.offsetX = screenX - (screenX - this.offsetX) * ratio;
    this.offsetY = screenY - (screenY - this.offsetY) * ratio;
    this.zoom = nextZoom;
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
    // Keep viewport center within the isometric map diamond's world bounds + comfortable margin
    const halfW = this.mapSize * (TILE_W * 0.5);
    const fullH = this.mapSize * TILE_H;
    const marginX = TILE_W * 4;
    const marginY = TILE_H * 5;

    const minCenterWX = -halfW - marginX;
    const maxCenterWX = halfW + marginX;
    const minCenterWY = -marginY;
    const maxCenterWY = fullH + marginY;

    const minOffsetX = this.viewportW * 0.5 - maxCenterWX * this.zoom;
    const maxOffsetX = this.viewportW * 0.5 - minCenterWX * this.zoom;
    const minOffsetY = this.viewportH * 0.5 - maxCenterWY * this.zoom;
    const maxOffsetY = this.viewportH * 0.5 - minCenterWY * this.zoom;

    this.offsetX = Math.max(minOffsetX, Math.min(maxOffsetX, this.offsetX));
    this.offsetY = Math.max(minOffsetY, Math.min(maxOffsetY, this.offsetY));
  }
}
