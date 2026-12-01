import {
  BuildingInstance,
  FloatingText,
  GameState,
  GridPoint,
  SmokeParticle,
  ToolMode,
  TownieInstance,
} from '../core/types';
import { getFootprintDiamond, gridCenterToWorld } from '../world/IsoMath';
import { BUILDINGS } from '../simulation/ResourceDef';
import { checkPlacement } from '../simulation/BuildingSystem';
import { Camera2D } from './Camera2D';
import { TerrainCache } from './TerrainCache';
import { drawBuilding, drawForestTree, drawGhostBuilding, drawTownie } from './ProceduralArt';

interface RenderableItem {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  depth: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export class IsoRenderer {
  private terrainCache = new TerrainCache();
  private floatingTexts: FloatingText[] = [];
  private smokeParticles: SmokeParticle[] = [];
  private nextFloatId = 1;
  private timeSec = 0;
  private powerSaver = false;

  setPowerSaver(enabled: boolean): void {
    this.powerSaver = enabled;
    if (enabled) {
      this.smokeParticles = [];
    }
  }

  markTerrainDirty(): void {
    this.terrainCache.markDirty();
  }

  spawnFloatingText(gx: number, gy: number, text: string, color: string): void {
    this.floatingTexts.push({
      id: this.nextFloatId++,
      gx,
      gy,
      text,
      color,
      age: 0,
      maxAge: 2.0,
    });
  }

  render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    state: GameState,
    camera: Camera2D,
    alpha: number,
    realDt: number,
    toolMode: ToolMode,
    hoverTile: GridPoint | null,
    selectedBuildingId: string | null,
    selectedTownieId: string | null
  ): void {
    this.timeSec += realDt;
    this.updateParticles(state, realDt);

    // 1. Background gradient (deep medieval ocean / parchment sky framing)
    const bg = ctx.createLinearGradient(0, 0, 0, canvasH);
    bg.addColorStop(0, '#234459');
    bg.addColorStop(1, '#182f3f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvasW, canvasH);

    ctx.save();
    ctx.translate(camera.offsetX, camera.offsetY);
    ctx.scale(camera.zoom, camera.zoom);

    // 2. Blit Offscreen Terrain Cache
    const terrainImg = this.terrainCache.ensureBuilt(state);
    ctx.drawImage(terrainImg, -this.terrainCache.originX, -this.terrainCache.originY);

    // 3. Hover tile highlight or build placement preview
    if (hoverTile && hoverTile.x >= 0 && hoverTile.y >= 0 && hoverTile.x < state.mapSize && hoverTile.y < state.mapSize) {
      if (toolMode.kind === 'build') {
        const def = BUILDINGS[toolMode.buildingType];
        const check = checkPlacement(state, toolMode.buildingType, hoverTile.x, hoverTile.y);
        drawGhostBuilding(
          ctx,
          toolMode.buildingType,
          hoverTile.x,
          hoverTile.y,
          def.width,
          def.height,
          check.ok
        );
      } else if (toolMode.kind === 'demolish') {
        this.drawTileOutline(ctx, hoverTile.x, hoverTile.y, 'rgba(248, 113, 113, 0.45)', '#ef4444');
      } else {
        this.drawTileOutline(ctx, hoverTile.x, hoverTile.y, 'rgba(255, 255, 255, 0.14)', 'rgba(255,255,255,0.45)');
      }
    }

    // 4. Collect all dynamic renderables (trees, buildings, townies) and Z-sort accurately
    const items: RenderableItem[] = [];

    // Forest trees
    for (const tile of state.tiles) {
      if (tile.terrain === 'forest' && tile.buildingId === null) {
        const tx = tile.x;
        const ty = tile.y;
        const variant = tile.variant;
        const health = tile.treeHealth;
        items.push({
          minX: tx,
          maxX: tx + 1,
          minY: ty,
          maxY: ty + 1,
          depth: tx + ty + 1.5,
          draw: (c) => drawForestTree(c, tx, ty, variant, health, this.timeSec),
        });
      }
    }

    // Buildings
    for (const b of state.buildings) {
      const selected = b.id === selectedBuildingId;
      items.push({
        minX: b.x,
        maxX: b.x + b.width,
        minY: b.y,
        maxY: b.y + b.height,
        depth: b.x + b.width + b.y + b.height - 0.5,
        draw: (c) => drawBuilding(c, b, this.timeSec, selected),
      });
    }

    // Townies with smooth fixed-timestep interpolation
    for (const t of state.townies) {
      const ix = t.prevX + (t.x - t.prevX) * alpha;
      const iy = t.prevY + (t.y - t.prevY) * alpha;
      const selected = t.id === selectedTownieId;
      items.push({
        minX: ix + 0.35,
        maxX: ix + 0.65,
        minY: iy + 0.35,
        maxY: iy + 0.65,
        depth: ix + iy + 1.0,
        draw: (c) => drawTownie(c, t, ix, iy, selected),
      });
    }

    // Footprint-aware isometric depth sort (handles multi-tile buildings vs moving townies)
    items.sort((a, b) => {
      if (a.maxX <= b.minX || a.maxY <= b.minY) return -1;
      if (b.maxX <= a.minX || b.maxY <= a.minY) return 1;
      return a.depth - b.depth;
    });

    for (const item of items) {
      item.draw(ctx);
    }

    // 5. Smoke particles (Bakery & Townhouse chimneys)
    for (const p of this.smokeParticles) {
      const pos = gridCenterToWorld(p.gx, p.gy);
      const life = 1 - p.age / p.maxAge;
      ctx.fillStyle = `rgba(240, 236, 228, ${life * 0.45})`;
      ctx.beginPath();
      ctx.arc(pos.x + p.offsetX, pos.y + p.offsetY, p.size * (1 + p.age * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Floating feedback texts (+12g, +2 🪵, etc.)
    ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const pos = gridCenterToWorld(ft.gx, ft.gy);
      const progress = ft.age / ft.maxAge;
      const rise = progress * 34;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress * progress);
      ctx.fillStyle = 'rgba(20, 12, 6, 0.75)';
      ctx.fillText(ft.text, pos.x + 1, pos.y - 26 - rise + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pos.x, pos.y - 26 - rise);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Accurate hit-testing for buildings & townies at world coordinates.
   */
  pickEntityAt(
    state: GameState,
    worldX: number,
    worldY: number,
    gridTile: GridPoint
  ): { building: BuildingInstance | null; townie: TownieInstance | null } {
    // First check townies within small screen radius
    for (let i = state.townies.length - 1; i >= 0; i--) {
      const t = state.townies[i];
      const pos = gridCenterToWorld(t.x, t.y);
      if (Math.hypot(worldX - pos.x, worldY - (pos.y - 8)) < 14) {
        return { building: null, townie: t };
      }
    }

    // Next check direct footprint tile
    for (const b of state.buildings) {
      if (
        gridTile.x >= b.x &&
        gridTile.x < b.x + b.width &&
        gridTile.y >= b.y &&
        gridTile.y < b.y + b.height
      ) {
        return { building: b, townie: null };
      }
    }

    // Also allow clicking upper roof area of buildings (front-to-back)
    const sorted = [...state.buildings].sort(
      (a, b) => b.x + b.width + b.y + b.height - (a.x + a.width + a.y + a.height)
    );
    for (const b of sorted) {
      const center = gridCenterToWorld(b.x + b.width * 0.5 - 0.5, b.y + b.height * 0.5 - 0.5);
      const halfW = b.width * 24;
      if (
        worldX >= center.x - halfW &&
        worldX <= center.x + halfW &&
        worldY >= center.y - 48 &&
        worldY <= center.y + 8
      ) {
        return { building: b, townie: null };
      }
    }

    return { building: null, townie: null };
  }

  private drawTileOutline(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    fill: string,
    stroke: string
  ): void {
    const [top, right, bottom, left] = getFootprintDiamond(gx, gy, 1, 1);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(left.x, left.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  private updateParticles(state: GameState, dt: number): void {
    // Update floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      this.floatingTexts[i].age += dt;
      if (this.floatingTexts[i].age >= this.floatingTexts[i].maxAge) {
        this.floatingTexts.splice(i, 1);
      }
    }

    // Spawn chimney smoke for active bakeries & townhouses (disabled in power saver mode)
    if (!this.powerSaver && Math.random() < dt * 4.5 && this.smokeParticles.length < 40) {
      const smokers = state.buildings.filter(
        (b) => (b.type === 'bakery' && b.isWorking) || b.type === 'townhouse'
      );
      if (smokers.length > 0) {
        const b = smokers[Math.floor(Math.random() * smokers.length)];
        this.smokeParticles.push({
          gx: b.x + 0.7,
          gy: b.y + 0.5,
          offsetX: (Math.random() - 0.5) * 4,
          offsetY: -44,
          vx: 4 + Math.random() * 4,
          vy: -16 - Math.random() * 6,
          age: 0,
          maxAge: 1.8 + Math.random() * 0.6,
          size: 3.2,
        });
      }
    }

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const p = this.smokeParticles[i];
      p.age += dt;
      p.offsetX += p.vx * dt;
      p.offsetY += p.vy * dt;
      if (p.age >= p.maxAge) {
        this.smokeParticles.splice(i, 1);
      }
    }
  }
}
