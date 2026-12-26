import { GameState, isWallBuildingType, SeasonType, TILE_H, TILE_W } from '../core/types';
import { Camera2D } from './Camera2D';

export class MiniMap {
  private terrainCanvas: HTMLCanvasElement;
  private terrainCtx: CanvasRenderingContext2D;
  private lastMapSize = -1;
  private lastSeason: SeasonType | null = null;
  private dirty = true;
  private lastRenderMs = 0;
  private lastCamX = NaN;
  private lastCamY = NaN;
  private lastCamZoom = NaN;

  constructor(private readonly size = 104) {
    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = size;
    this.terrainCanvas.height = size;
    const ctx = this.terrainCanvas.getContext('2d');
    if (!ctx) throw new Error('Failed to create MiniMap 2D context');
    this.terrainCtx = ctx;
  }

  invalidate(): void {
    this.dirty = true;
  }

  private gridToMini(gx: number, gy: number, mapSize: number): { x: number; y: number } {
    return {
      x: ((gx - gy) / (2 * mapSize) + 0.5) * this.size,
      y: ((gx + gy) / (2 * mapSize)) * this.size,
    };
  }

  private rebuildTerrain(state: GameState): void {
    const ctx = this.terrainCtx;
    const n = state.mapSize;
    const winter = state.season === 'winter';
    const autumn = state.season === 'autumn';

    // Deep slate water/ocean backdrop around isometric island diamond
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, this.size, this.size);

    // Fill isometric island base diamond
    ctx.fillStyle = winter ? '#cbd5e1' : autumn ? '#787138' : '#4d7c3f';
    ctx.beginPath();
    ctx.moveTo(this.size * 0.5, 0);
    ctx.lineTo(this.size, this.size * 0.5);
    ctx.lineTo(this.size * 0.5, this.size);
    ctx.lineTo(0, this.size * 0.5);
    ctx.closePath();
    ctx.fill();

    const dot = Math.max(1.6, this.size / n + 0.7);
    const dotFloor = Math.ceil(dot);
    for (let y = 0; y < n; y++) {
      const rowOffset = y * n;
      for (let x = 0; x < n; x++) {
        const t = state.tiles[rowOffset + x];
        if (!t) continue;
        const roadTier = t.roadTier ?? (t.hasRoad ? 1 : 0);
        if (roadTier > 0) {
          const p = this.gridToMini(x + 0.5, y + 0.5, n);
          ctx.fillStyle = roadTier === 2 ? '#e2e8f0' : '#d6b384';
          ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2);
          continue;
        }
        if (t.terrain === 'water') {
          ctx.fillStyle = winter ? '#1e40af' : '#2563eb';
        } else if (t.terrain === 'clay' || t.depositType === 'clay') {
          ctx.fillStyle = winter ? '#a87654' : '#b45309';
        } else if (t.terrain === 'stone') {
          ctx.fillStyle =
            t.depositType === 'gold'
              ? '#eab308'
              : t.depositType === 'iron'
                ? '#9a3412'
                : winter
                  ? '#94a3b8'
                  : '#6b7280';
        } else if (t.terrain === 'forest') {
          if (t.treeHealth < 25) {
            ctx.fillStyle = winter ? '#9ca3af' : '#6b7038';
          } else {
            ctx.fillStyle = winter ? '#475569' : autumn ? '#854d0e' : '#1e4d2b';
          }
        } else {
          continue;
        }
        const p = this.gridToMini(x + 0.5, y + 0.5, n);
        ctx.fillRect(Math.floor(p.x - dot * 0.5), Math.floor(p.y - dot * 0.5), dotFloor, dotFloor);
      }
    }

    // Crisp subtle diamond border
    ctx.strokeStyle = 'rgba(214, 178, 122, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(this.size * 0.5, 0.5);
    ctx.lineTo(this.size - 0.5, this.size * 0.5);
    ctx.lineTo(this.size * 0.5, this.size - 0.5);
    ctx.lineTo(0.5, this.size * 0.5);
    ctx.closePath();
    ctx.stroke();

    this.lastMapSize = n;
    this.lastSeason = state.season;
    this.dirty = false;
  }

  render(canvas: HTMLCanvasElement, state: GameState, camera: Camera2D): void {
    const needsTerrainRebuild =
      this.dirty || this.lastMapSize !== state.mapSize || this.lastSeason !== state.season;
    const camMoved =
      camera.offsetX !== this.lastCamX ||
      camera.offsetY !== this.lastCamY ||
      camera.zoom !== this.lastCamZoom;
    const now = performance.now();
    // Skip redundant 60fps redraws when camera is stationary and terrain unchanged (~12fps refresh for fire/raider pulses)
    if (!needsTerrainRebuild && !camMoved && now - this.lastRenderMs < 80) {
      return;
    }
    this.lastRenderMs = now;
    this.lastCamX = camera.offsetX;
    this.lastCamY = camera.offsetY;
    this.lastCamZoom = camera.zoom;

    if (canvas.width !== this.size || canvas.height !== this.size) {
      canvas.width = this.size;
      canvas.height = this.size;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (needsTerrainRebuild) {
      this.rebuildTerrain(state);
    }

    ctx.clearRect(0, 0, this.size, this.size);
    ctx.drawImage(this.terrainCanvas, 0, 0);

    const n = state.mapSize;
    const scale = this.size / n;

    for (const b of state.buildings) {
      if (
        b.type === 'flower_bed' ||
        b.type === 'hedge' ||
        b.type === 'street_lamp' ||
        b.type === 'banner_arch'
      ) {
        continue;
      }
      const p = this.gridToMini(b.x + b.width * 0.5, b.y + b.height * 0.5, n);
      const sz = Math.max(2.5, Math.max(b.width, b.height) * scale * 1.15);

      if (b.isOnFire) {
        const pulse = Math.floor(Date.now() / 200) % 2 === 0;
        ctx.fillStyle = pulse ? '#ef4444' : '#fde047';
        ctx.fillRect(p.x - sz * 0.8, p.y - sz * 0.8, sz * 1.6, sz * 1.6);
      } else if (b.isDamaged) {
        ctx.fillStyle = '#f97316';
        ctx.fillRect(p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
      } else if (isWallBuildingType(b.type)) {
        ctx.fillStyle = b.type === 'gatehouse' ? '#eab308' : '#cbd5e1';
        ctx.fillRect(p.x - sz * 0.45, p.y - sz * 0.45, sz * 0.9, sz * 0.9);
      } else if (b.type === 'stone_fountain' || b.type === 'statue') {
        ctx.fillStyle = '#6ee7b7';
        ctx.fillRect(p.x - sz * 0.45, p.y - sz * 0.45, sz * 0.9, sz * 0.9);
      } else if (
        b.type === 'barracks' ||
        b.type === 'watchtower' ||
        b.type === 'mountain_beacon' ||
        b.type === 'border_outpost'
      ) {
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(p.x - sz * 0.65, p.y - sz * 0.65, sz * 1.3, sz * 1.3);
      } else if (
        b.type === 'fire_tower' ||
        b.type === 'repair_workshop' ||
        b.type === 'infirmary' ||
        b.type === 'wind_pump'
      ) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(p.x - sz * 0.6, p.y - sz * 0.6, sz * 1.2, sz * 1.2);
      } else if (
        b.type === 'town_hall' ||
        b.type === 'warehouse' ||
        b.type === 'market' ||
        b.type === 'trading_post' ||
        b.type === 'river_dock'
      ) {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(p.x - sz * 0.6, p.y - sz * 0.6, sz * 1.2, sz * 1.2);
      } else {
        ctx.fillStyle = b.isConstructed ? '#f59e0b' : '#94a3b8';
        ctx.fillRect(p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
      }
    }

    // Active raiders pulse markers
    const raiders = state.defense?.raiders ?? [];
    if (raiders.length > 0) {
      const pulse = Math.floor(Date.now() / 220) % 2 === 0;
      ctx.fillStyle = pulse ? '#ef4444' : '#fca5a5';
      for (const rd of raiders) {
        const rp = this.gridToMini(rd.x + 0.5, rd.y + 0.5, n);
        ctx.fillRect(rp.x - 2, rp.y - 2, 4, 4);
      }
    }

    // Upright axis-aligned camera viewport rectangle (matches screen perspective, never skews!)
    const tl = camera.screenToWorld(0, 0);
    const br = camera.screenToWorld(camera.viewportW, camera.viewportH);
    const rx = (tl.x / (n * TILE_W) + 0.5) * this.size;
    const ry = (tl.y / (n * TILE_H)) * this.size;
    const rw = ((br.x - tl.x) / (n * TILE_W)) * this.size;
    const rh = ((br.y - tl.y) / (n * TILE_H)) * this.size;

    const clampedX = Math.max(1, Math.min(this.size - 8, rx));
    const clampedY = Math.max(1, Math.min(this.size - 8, ry));
    const clampedW = Math.max(6, Math.min(this.size - clampedX - 1, rw - Math.max(0, 1 - rx)));
    const clampedH = Math.max(6, Math.min(this.size - clampedY - 1, rh - Math.max(0, 1 - ry)));

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(clampedX, clampedY, clampedW, clampedH);
  }

  clientToGrid(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
    mapSize: number
  ): { gx: number; gy: number } {
    const rect = canvas.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const ry = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const rawGx = (ry + (rx - 0.5)) * mapSize;
    const rawGy = (ry - (rx - 0.5)) * mapSize;
    return {
      gx: Math.max(0, Math.min(mapSize - 1, rawGx)),
      gy: Math.max(0, Math.min(mapSize - 1, rawGy)),
    };
  }
}
