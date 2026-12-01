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
import { getTile, isInBounds } from '../world/WorldMap';
import { RoadPlanResult } from '../world/Pathfinder';
import { IsoSortable, sortIsometricItems } from '../world/IsoSort';
import { BUILDINGS } from '../simulation/ResourceDef';
import { checkPlacement } from '../simulation/BuildingSystem';
import { Camera2D } from './Camera2D';
import { TerrainCache } from './TerrainCache';
import { drawBuilding, drawForestTree, drawGhostBuilding, drawTownie } from './ProceduralArt';

interface RenderableItem extends IsoSortable {
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export interface BuildPreviewState {
  buildingAnchor: GridPoint | null;
  roadStart: GridPoint | null;
  roadEnd: GridPoint | null;
  roadPlan: RoadPlanResult | null;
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
    preview: BuildPreviewState,
    selectedBuildingId: string | null,
    selectedTownieId: string | null
  ): void {
    this.timeSec += realDt;
    this.updateParticles(state, realDt);

    // 1. Background gradient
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

    // 3. Road Start-to-End Plan Preview (drawn directly on ground layer)
    if (toolMode.kind === 'build' && toolMode.buildingType === 'road') {
      this.drawRoadPlanOverlay(ctx, state, preview, hoverTile);
    } else if (
      hoverTile &&
      isInBounds(hoverTile.x, hoverTile.y, state.mapSize) &&
      toolMode.kind !== 'build'
    ) {
      if (toolMode.kind === 'demolish') {
        this.drawTileOutline(ctx, hoverTile.x, hoverTile.y, 'rgba(248, 113, 113, 0.45)', '#ef4444');
      } else {
        this.drawTileOutline(
          ctx,
          hoverTile.x,
          hoverTile.y,
          'rgba(255, 255, 255, 0.14)',
          'rgba(255,255,255,0.45)'
        );
      }
    }

    // 4. Collect all dynamic renderables (trees, buildings, townies) and topologically Z-sort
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

    // Cycle-free topological isometric depth sort (eliminates adjacent building clipping!)
    const sortedItems = sortIsometricItems(items);
    for (const item of sortedItems) {
      item.draw(ctx);
    }

    // 5. Building Placement Ghost Preview (drawn clearly on top so user sees exact range)
    if (toolMode.kind === 'build' && toolMode.buildingType !== 'road') {
      const anchor = preview.buildingAnchor ?? hoverTile;
      if (anchor && isInBounds(anchor.x, anchor.y, state.mapSize)) {
        const def = BUILDINGS[toolMode.buildingType];
        const check = checkPlacement(state, toolMode.buildingType, anchor.x, anchor.y);
        const tileValidity: boolean[][] = [];
        for (let dy = 0; dy < def.height; dy++) {
          const row: boolean[] = [];
          for (let dx = 0; dx < def.width; dx++) {
            const tx = anchor.x + dx;
            const ty = anchor.y + dy;
            const t = getTile(state, tx, ty);
            const cellOk =
              t !== null && t.terrain !== 'water' && t.buildingId === null && !t.hasRoad;
            row.push(cellOk);
          }
          tileValidity.push(row);
        }
        drawGhostBuilding(
          ctx,
          toolMode.buildingType,
          anchor.x,
          anchor.y,
          def.width,
          def.height,
          check.ok,
          tileValidity
        );
      }
    }

    // 6. Smoke particles (Bakery & Townhouse chimneys)
    for (const p of this.smokeParticles) {
      const pos = gridCenterToWorld(p.gx, p.gy);
      const life = 1 - p.age / p.maxAge;
      ctx.fillStyle = `rgba(240, 236, 228, ${life * 0.45})`;
      ctx.beginPath();
      ctx.arc(pos.x + p.offsetX, pos.y + p.offsetY, p.size * (1 + p.age * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Floating feedback texts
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

  private drawRoadPlanOverlay(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    preview: BuildPreviewState,
    hoverTile: GridPoint | null
  ): void {
    const plan = preview.roadPlan;
    if (plan && plan.tiles.length > 0) {
      const affordable = state.resources.gold >= plan.totalCost;
      for (const pt of plan.tiles) {
        const tile = getTile(state, pt.x, pt.y);
        const alreadyRoad = tile?.hasRoad ?? false;
        if (!plan.reachable) {
          this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(248, 113, 113, 0.5)', '#ef4444');
        } else if (alreadyRoad) {
          this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(148, 163, 184, 0.35)', '#cbd5e1');
        } else if (affordable) {
          this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(74, 222, 128, 0.45)', '#4ade80');
        } else {
          this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(251, 146, 60, 0.45)', '#fb923c');
        }
      }
    } else if (hoverTile && isInBounds(hoverTile.x, hoverTile.y, state.mapSize)) {
      const tile = getTile(state, hoverTile.x, hoverTile.y);
      const ok = tile !== null && tile.terrain !== 'water' && tile.buildingId === null;
      this.drawTileOutline(
        ctx,
        hoverTile.x,
        hoverTile.y,
        ok ? 'rgba(74, 222, 128, 0.38)' : 'rgba(248, 113, 113, 0.48)',
        ok ? '#4ade80' : '#ef4444'
      );
    }

    if (preview.roadStart) {
      this.drawRoadPin(ctx, preview.roadStart, '起', '#facc15');
    }
    if (preview.roadEnd) {
      this.drawRoadPin(ctx, preview.roadEnd, '終', '#4ade80');
    }
  }

  private drawRoadPin(
    ctx: CanvasRenderingContext2D,
    pt: GridPoint,
    label: string,
    color: string
  ): void {
    const c = gridCenterToWorld(pt.x, pt.y);
    ctx.save();
    ctx.fillStyle = '#24160a';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y - 12, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, c.x, c.y - 11.5);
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
    for (let i = state.townies.length - 1; i >= 0; i--) {
      const t = state.townies[i];
      const pos = gridCenterToWorld(t.x, t.y);
      if (Math.hypot(worldX - pos.x, worldY - (pos.y - 8)) < 14) {
        return { building: null, townie: t };
      }
    }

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
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      this.floatingTexts[i].age += dt;
      if (this.floatingTexts[i].age >= this.floatingTexts[i].maxAge) {
        this.floatingTexts.splice(i, 1);
      }
    }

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
