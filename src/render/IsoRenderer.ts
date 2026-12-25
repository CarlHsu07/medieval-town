import {
  BuildingInstance,
  DAYS_PER_SEASON,
  FloatingText,
  GameState,
  GridPoint,
  isHousingBuildingType,
  isWallBuildingType,
  isWallLineBuildingType,
  ProjectileFx,
  SmokeParticle,
  TILE_H,
  TILE_W,
  ToolMode,
  TownieInstance,
} from '../core/types';
import { getFootprintDiamond, gridCenterToWorld, gridToWorld, worldToGrid } from '../world/IsoMath';
import {
  getTile,
  getTileDepositType,
  getTileRoadTier,
  isAdjacentToWater,
  isInBounds,
} from '../world/WorldMap';
import { RoadPlanResult } from '../world/Pathfinder';
import { IsoSortable, sortIsometricItems } from '../world/IsoSort';
import { BUILDINGS } from '../simulation/ResourceDef';
import {
  checkPlacement,
  getFireProtectionRadius,
  hasAllSiteMaterials,
  isRoadBuildingType,
} from '../simulation/BuildingSystem';
import { getWatchtowerRange } from '../simulation/DefenseSystem';
import { Camera2D } from './Camera2D';
import { TerrainCache } from './TerrainCache';
import { SpriteBank } from './SpriteBank';

interface RenderableItem extends IsoSortable {
  draw: (ctx: CanvasRenderingContext2D) => void;
}

interface WeatherParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  color: string;
}

export interface BuildPreviewState {
  buildingAnchor: GridPoint | null;
  roadCursor: GridPoint | null;
  roadStart: GridPoint | null;
  roadEnd: GridPoint | null;
  roadPlan: RoadPlanResult | null;
}

export class IsoRenderer {
  private terrainCache = new TerrainCache();
  private sprites = new SpriteBank();
  private floatingTexts: FloatingText[] = [];
  private smokeParticles: SmokeParticle[] = [];
  private weatherParticles: WeatherParticle[] = [];
  private projectiles: ProjectileFx[] = [];
  private nextFloatId = 1;
  private nextProjId = 1;
  private timeSec = 0;
  private powerSaver = false;
  private seasonFxEnabled = true;
  private cachedBgW = -1;
  private cachedBgH = -1;
  private cachedBgGrad: CanvasGradient | null = null;
  private cachedClearH = -1;
  private cachedClearGrad: CanvasGradient | null = null;
  private cachedHitBuildingsRef: BuildingInstance[] | null = null;
  private cachedHitBuildingsLen = -1;
  private cachedHitLastId = '';
  private cachedHitSorted: BuildingInstance[] = [];

  setPowerSaver(enabled: boolean): void {
    this.powerSaver = enabled;
    if (enabled) {
      this.smokeParticles = [];
      this.weatherParticles = [];
    }
  }

  setSeasonFxEnabled(enabled: boolean): void {
    this.seasonFxEnabled = enabled;
    if (!enabled) {
      this.weatherParticles = [];
    }
  }

  markTerrainDirty(): void {
    this.terrainCache.markDirty();
  }

  spawnProjectile(fromGx: number, fromGy: number, toGx: number, toGy: number, color = '#fde047'): void {
    if (this.powerSaver && this.projectiles.length >= 16) return;
    this.projectiles.push({
      id: this.nextProjId++,
      fromGx,
      fromGy,
      toGx,
      toGy,
      progress: 0,
      color,
    });
  }

  clearFrameResources(): void {
    this.floatingTexts = [];
    this.smokeParticles = [];
    this.weatherParticles = [];
    this.projectiles = [];
    this.cachedBgGrad = null;
    this.cachedBgW = -1;
    this.cachedBgH = -1;
    this.cachedClearGrad = null;
    this.cachedClearH = -1;
    this.cachedHitBuildingsRef = null;
    this.cachedHitBuildingsLen = -1;
    this.cachedHitLastId = '';
    this.cachedHitSorted = [];
    this.terrainCache.dispose();
  }

  clearScreen(ctx: CanvasRenderingContext2D, canvasW: number, canvasH: number): void {
    if (!this.cachedClearGrad || this.cachedClearH !== canvasH) {
      const bg = ctx.createLinearGradient(0, 0, 0, canvasH);
      bg.addColorStop(0, '#142331');
      bg.addColorStop(1, '#0b141e');
      this.cachedClearGrad = bg;
      this.cachedClearH = canvasH;
    }
    ctx.fillStyle = this.cachedClearGrad;
    ctx.fillRect(0, 0, canvasW, canvasH);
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
    const lod: 'full' | 'medium' | 'overview' =
      camera.zoom >= 0.52 ? 'full' : camera.zoom >= 0.32 ? 'medium' : 'overview';

    this.timeSec += realDt;
    this.updateParticles(state, realDt, canvasW, canvasH, lod);

    // Enforce crisp micro-pixel rendering (no bilinear blur)
    ctx.imageSmoothingEnabled = false;

    // 1. Background gradient (cached across frames)
    if (!this.cachedBgGrad || this.cachedBgW !== canvasW || this.cachedBgH !== canvasH) {
      const bg = ctx.createLinearGradient(0, 0, 0, canvasH);
      bg.addColorStop(0, '#234459');
      bg.addColorStop(1, '#182f3f');
      this.cachedBgGrad = bg;
      this.cachedBgW = canvasW;
      this.cachedBgH = canvasH;
    }
    ctx.fillStyle = this.cachedBgGrad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    ctx.save();
    // Snap camera translation to integer pixels to eliminate sub-pixel shimmering
    ctx.translate(Math.round(camera.offsetX), Math.round(camera.offsetY));
    ctx.scale(camera.zoom, camera.zoom);
    ctx.imageSmoothingEnabled = false;

    // Compute camera world & grid bounds once for chunked terrain + entity culling (O(visible))
    const viewTL = camera.screenToWorld(-140, -170);
    const viewTR = camera.screenToWorld(camera.viewportW + 140, -170);
    const viewBL = camera.screenToWorld(-140, camera.viewportH + 190);
    const viewBR = camera.screenToWorld(camera.viewportW + 140, camera.viewportH + 190);
    const minWX = Math.min(viewTL.x, viewTR.x, viewBL.x, viewBR.x);
    const maxWX = Math.max(viewTL.x, viewTR.x, viewBL.x, viewBR.x);
    const minWY = Math.min(viewTL.y, viewTR.y, viewBL.y, viewBR.y);
    const maxWY = Math.max(viewTL.y, viewTR.y, viewBL.y, viewBR.y);
    const inView = (wx: number, wy: number): boolean =>
      wx >= minWX && wx <= maxWX && wy >= minWY && wy <= maxWY;

    const gTL = worldToGrid(viewTL.x, viewTL.y);
    const gTR = worldToGrid(viewTR.x, viewTR.y);
    const gBL = worldToGrid(viewBL.x, viewBL.y);
    const gBR = worldToGrid(viewBR.x, viewBR.y);
    const minGx = Math.max(0, Math.min(gTL.x, gTR.x, gBL.x, gBR.x) - 3);
    const maxGx = Math.min(state.mapSize - 1, Math.max(gTL.x, gTR.x, gBL.x, gBR.x) + 3);
    const minGy = Math.max(0, Math.min(gTL.y, gTR.y, gBL.y, gBR.y) - 3);
    const maxGy = Math.min(state.mapSize - 1, Math.max(gTL.y, gTR.y, gBL.y, gBR.y) + 3);

    // 2. Blit Offscreen Chunked Micro-Pixel Terrain Cache (with 2.8s smooth seasonal cross-fade)
    this.terrainCache.renderToContext(
      ctx,
      state,
      realDt,
      !this.powerSaver && this.seasonFxEnabled,
      { minWX, maxWX, minWY, maxWY }
    );

    // 2.5 Highlight matching mineral veins or shoreline tiles during specialized placement preview
    if (toolMode.kind === 'build') {
      const def = BUILDINGS[toolMode.buildingType];
      if (def.requiresDeposit || def.requiresWaterAdjacent) {
        const pulse = 0.2 + Math.sin(this.timeSec * 4) * 0.08;
        const deps = def.requiresDeposit
          ? Array.isArray(def.requiresDeposit)
            ? def.requiresDeposit
            : [def.requiresDeposit]
          : [];
        for (let y = minGy; y <= maxGy; y++) {
          for (let x = minGx; x <= maxGx; x++) {
            const t = getTile(state, x, y);
            if (!t) continue;
            if (def.requiresDeposit) {
              const dep = getTileDepositType(t);
              if (dep && deps.includes(dep) && (t.depositAmount ?? 1) > 0) {
                this.drawTileOutline(
                  ctx,
                  t.x,
                  t.y,
                  `rgba(250, 204, 21, ${pulse.toFixed(2)})`,
                  '#facc15'
                );
              }
            } else if (
              def.requiresWaterAdjacent &&
              t.terrain !== 'water' &&
              t.terrain !== 'stone' &&
              t.terrain !== 'clay' &&
              t.buildingId === null &&
              isAdjacentToWater(state, t.x, t.y, 1, 1)
            ) {
              this.drawTileOutline(
                ctx,
                t.x,
                t.y,
                `rgba(56, 189, 248, ${(pulse * 0.9).toFixed(2)})`,
                '#38bdf8'
              );
            }
          }
        }
      }
    }

    // 3. Road / Wall Line Start-to-End Plan Overlay or Demolish/Hover outline
    if (
      toolMode.kind === 'build' &&
      (isRoadBuildingType(toolMode.buildingType) || isWallLineBuildingType(toolMode.buildingType))
    ) {
      this.drawRoadPlanOverlay(
        ctx,
        state,
        preview,
        hoverTile,
        toolMode.buildingType === 'cobble_road' ? 2 : 1
      );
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

    // 4. Collect all dynamic micro-pixel sprites with viewport culling and topological Z-sort
    const items: RenderableItem[] = [];
    const season = state.season ?? 'spring';

    // Forest trees & rocky stone veins (O(visible) viewport grid culling)
    for (let ty = minGy; ty <= maxGy; ty++) {
      for (let tx = minGx; tx <= maxGx; tx++) {
        const tile = getTile(state, tx, ty);
        if (!tile || tile.buildingId !== null) continue;
        if (tile.terrain === 'forest') {
          const c = gridCenterToWorld(tx, ty);
          if (!inView(c.x, c.y)) continue;
          const sprite = this.sprites.getTree(tile.variant, tile.treeHealth, season);
          const dx = Math.round(c.x - sprite.anchorX);
          const dy = Math.round(c.y - sprite.anchorY);
          items.push({
            minX: tx,
            maxX: tx + 1,
            minY: ty,
            maxY: ty + 1,
            depth: tx + ty + 1.5,
            draw: (ctx2) => {
              ctx2.drawImage(sprite.canvas, dx, dy);
            },
          });
        }
        const dep = lod === 'full' ? getTileDepositType(tile) : null;
        if (dep && getTileRoadTier(tile) === 0) {
          const c = gridCenterToWorld(tx, ty);
          if (!inView(c.x, c.y)) continue;
          const sprite = this.sprites.getDepositVein(tile.variant, dep);
          const dx = Math.round(c.x - sprite.anchorX);
          const dy = Math.round(c.y - sprite.anchorY);
          items.push({
            minX: tx,
            maxX: tx + 1,
            minY: ty,
            maxY: ty + 1,
            depth: tx + ty + 0.35,
            draw: (ctx2) => {
              ctx2.save();
              ctx2.globalAlpha = 0.85;
              ctx2.drawImage(sprite.canvas, dx, dy);
              ctx2.restore();
            },
          });
        }
      }
    }

    // Buildings (pre-baked Hi-Bit sprites -> 1 drawImage per building!)
    const windmillFrame = Math.floor(this.timeSec * 2.5) % 2;
    const fountainFrame = Math.floor(this.timeSec * 3.2) % 2;
    const flameFrame = Math.floor(this.timeSec * 6) % 2;
    const wallTileSet = new Set<number>();
    for (const wb of state.buildings) {
      if (isWallBuildingType(wb.type)) {
        wallTileSet.add((wb.x << 10) | wb.y);
      }
    }
    for (const b of state.buildings) {
      if (
        lod === 'overview' &&
        (b.type === 'flower_bed' || b.type === 'hedge' || b.type === 'street_lamp')
      ) {
        continue;
      }
      const anchor = gridToWorld(b.x, b.y);
      if (!inView(anchor.x, anchor.y + 32)) continue;
      const selected = b.id === selectedBuildingId;
      let sprite;
      if (!b.isConstructed) {
        sprite = this.sprites.getConstructionSite(b.width, b.height);
      } else if (isWallLineBuildingType(b.type)) {
        const mask =
          (wallTileSet.has((b.x << 10) | (b.y - 1)) ? 1 : 0) |
          (wallTileSet.has(((b.x + 1) << 10) | b.y) ? 2 : 0) |
          (wallTileSet.has((b.x << 10) | (b.y + 1)) ? 4 : 0) |
          (wallTileSet.has(((b.x - 1) << 10) | b.y) ? 8 : 0);
        sprite = this.sprites.getWall(b.type === 'stone_wall' ? 'stone_wall' : 'palisade', mask);
      } else {
        const anim = b.type === 'stone_fountain' ? fountainFrame : b.isWorking ? windmillFrame : 0;
        sprite = this.sprites.getBuilding(b.type, b.isWorking, anim);
      }
      if (!sprite) continue;
      const dx = Math.round(anchor.x - sprite.anchorX);
      const dy = Math.round(anchor.y - sprite.anchorY);
      const bDef = BUILDINGS[b.type];

      if (selected && b.type === 'fire_tower') {
        this.drawProtectionRadius(
          ctx,
          b.x + b.width * 0.5,
          b.y + b.height * 0.5,
          getFireProtectionRadius(b)
        );
      } else if (selected && (b.type === 'watchtower' || b.type === 'barracks')) {
        this.drawProtectionRadius(
          ctx,
          b.x + b.width * 0.5,
          b.y + b.height * 0.5,
          b.type === 'watchtower' ? getWatchtowerRange(b) : 10
        );
      } else if (selected && bDef.appealRadius) {
        this.drawProtectionRadius(
          ctx,
          b.x + b.width * 0.5,
          b.y + b.height * 0.5,
          bDef.appealRadius
        );
      }

      items.push({
        minX: b.x,
        maxX: b.x + b.width,
        minY: b.y,
        maxY: b.y + b.height,
        depth: b.x + b.width + b.y + b.height - 0.5,
        draw: (ctx2) => {
          if (selected) {
            this.drawFootprintBorder(ctx2, b.x, b.y, b.width, b.height, '#fde047');
          }
          if (b.isConstructed && bDef.emitsWarmGlow && lod === 'full' && !this.powerSaver) {
            const gCenter = gridCenterToWorld(b.x + b.width * 0.5 - 0.5, b.y + b.height * 0.5 - 0.5);
            const pulse = 0.22 + Math.sin(this.timeSec * 2.6 + b.x * 1.7 + b.y * 2.3) * 0.04;
            const radius = b.type === 'banner_arch' ? 38 : 30;
            const glow = ctx2.createRadialGradient(
              gCenter.x,
              gCenter.y - 4,
              2,
              gCenter.x,
              gCenter.y - 4,
              radius
            );
            glow.addColorStop(0, `rgba(253, 224, 71, ${pulse.toFixed(3)})`);
            glow.addColorStop(0.55, `rgba(251, 146, 60, ${(pulse * 0.42).toFixed(3)})`);
            glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
            ctx2.save();
            ctx2.fillStyle = glow;
            ctx2.beginPath();
            ctx2.arc(gCenter.x, gCenter.y - 4, radius, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.restore();
          }
          const cond = b.condition ?? 100;
          if (b.isDamaged) {
            if (lod === 'full') {
              ctx2.save();
              ctx2.filter = 'brightness(0.62) sepia(0.45)';
              ctx2.drawImage(sprite.canvas, dx, dy);
              ctx2.restore();
            } else {
              ctx2.save();
              ctx2.globalAlpha = 0.62;
              ctx2.drawImage(sprite.canvas, dx, dy);
              ctx2.restore();
            }
          } else if (b.isConstructed && cond < 45 && lod === 'full') {
            ctx2.save();
            ctx2.filter = cond < 20 ? 'brightness(0.72) sepia(0.45)' : 'brightness(0.84) sepia(0.26)';
            ctx2.drawImage(sprite.canvas, dx, dy);
            ctx2.restore();
          } else {
            ctx2.drawImage(sprite.canvas, dx, dy);
          }

          if (!b.isConstructed) {
            const barW = 42;
            const bx = Math.round(anchor.x - barW * 0.5);
            const by = Math.round(anchor.y - 28);
            const ready = hasAllSiteMaterials(b);
            ctx2.fillStyle = '#1f140c';
            ctx2.fillRect(bx, by, barW, 6);
            ctx2.fillStyle = ready ? '#38bdf8' : '#fbbf24';
            ctx2.fillRect(bx + 1, by + 1, Math.round((barW - 2) * b.constructionProgress), 4);
            if (lod === 'full') {
              ctx2.fillStyle = ready ? '#e0f2fe' : '#fef08a';
              ctx2.font = 'bold 9px system-ui, sans-serif';
              ctx2.textAlign = 'center';
              ctx2.fillText(
                ready ? `🏗️ ${Math.floor(b.constructionProgress * 100)}%` : '📦 待料',
                Math.round(anchor.x),
                Math.round(by - 3)
              );
            }
            return;
          }

          if (b.isOnFire) {
            const flame = this.sprites.getFireFlame(flameFrame);
            const fCenter = gridCenterToWorld(b.x + b.width * 0.5 - 0.5, b.y + b.height * 0.5 - 0.5);
            ctx2.drawImage(
              flame.canvas,
              Math.round(fCenter.x - flame.anchorX),
              Math.round(fCenter.y - flame.anchorY - 6)
            );
            if (lod === 'full' && b.width > 1) {
              const flame2 = this.sprites.getFireFlame((flameFrame + 1) % 2);
              ctx2.drawImage(
                flame2.canvas,
                Math.round(fCenter.x - flame2.anchorX + 12),
                Math.round(fCenter.y - flame2.anchorY + 2)
              );
            }
            const barW = 38;
            const bx = Math.round(anchor.x - barW * 0.5);
            const by = Math.round(anchor.y - 38);
            ctx2.fillStyle = '#1f140c';
            ctx2.fillRect(bx, by, barW, 6);
            ctx2.fillStyle = '#ef4444';
            ctx2.fillRect(
              bx + 1,
              by + 1,
              Math.round(((barW - 2) * Math.min(100, b.fireProgress ?? 0)) / 100),
              4
            );
            if (lod === 'full') {
              ctx2.fillStyle = '#fecaca';
              ctx2.font = 'bold 9px system-ui, sans-serif';
              ctx2.textAlign = 'center';
              ctx2.fillText('🔥 失火', Math.round(anchor.x), Math.round(by - 3));
            }
            return;
          }

          if (b.isDamaged) {
            if (lod !== 'overview') {
              const barW = 46;
              const bx = Math.round(anchor.x - barW * 0.5);
              const by = Math.round(anchor.y - 38);
              ctx2.fillStyle = 'rgba(124, 45, 18, 0.92)';
              ctx2.fillRect(bx, by, barW, 13);
              if (lod === 'full') {
                ctx2.fillStyle = '#fed7aa';
                ctx2.font = 'bold 9px system-ui, sans-serif';
                ctx2.textAlign = 'center';
                ctx2.fillText(
                  (b.repairProgress ?? 0) > 0 ? `🛠️ ${Math.floor(b.repairProgress ?? 0)}%` : '🛠️ 受損待修',
                  Math.round(anchor.x),
                  Math.round(by + 10)
                );
              }
            }
            return;
          }

          if (b.isUpgrading) {
            const barW = 44;
            const bx = Math.round(anchor.x - barW * 0.5);
            const by = Math.round(anchor.y - 38);
            const ready = hasAllSiteMaterials(b);
            ctx2.fillStyle = '#1f140c';
            ctx2.fillRect(bx, by, barW, 6);
            ctx2.fillStyle = ready ? '#a855f7' : '#fbbf24';
            ctx2.fillRect(
              bx + 1,
              by + 1,
              Math.round((barW - 2) * (b.upgradeProgress ?? 0)),
              4
            );
            if (lod === 'full') {
              ctx2.fillStyle = '#e9d5ff';
              ctx2.font = 'bold 9px system-ui, sans-serif';
              ctx2.textAlign = 'center';
              ctx2.fillText(
                ready ? `⬆️ ${Math.floor((b.upgradeProgress ?? 0) * 100)}%` : '⬆️ 待料',
                Math.round(anchor.x),
                Math.round(by - 3)
              );
            }
            return;
          }

          if (lod === 'full') {
            if ((b.level ?? 1) > 1) {
              const lvl = b.level ?? 2;
              const stars = lvl >= 3 ? '★★' : '★';
              const badgeW = lvl >= 3 ? 34 : 28;
              ctx2.fillStyle = lvl >= 3 ? 'rgba(92, 45, 12, 0.92)' : 'rgba(36, 22, 10, 0.88)';
              ctx2.fillRect(Math.round(anchor.x + 10), Math.round(anchor.y - 35), badgeW, 12);
              ctx2.strokeStyle = lvl >= 3 ? '#facc15' : '#ca8a04';
              ctx2.lineWidth = 1;
              ctx2.strokeRect(Math.round(anchor.x + 10.5), Math.round(anchor.y - 34.5), badgeW - 1, 11);
              ctx2.fillStyle = '#fde047';
              ctx2.font = 'bold 8px system-ui, sans-serif';
              ctx2.textAlign = 'center';
              ctx2.fillText(
                `${stars}Lv${lvl}`,
                Math.round(anchor.x + 10 + badgeW * 0.5),
                Math.round(anchor.y - 26)
              );
            }
            if (cond < 45) {
              ctx2.fillStyle = cond < 20 ? 'rgba(153, 27, 27, 0.9)' : 'rgba(146, 64, 14, 0.9)';
              ctx2.fillRect(Math.round(anchor.x - 24), Math.round(anchor.y - 38), 22, 11);
              ctx2.fillStyle = '#fef3c7';
              ctx2.font = 'bold 8px system-ui, sans-serif';
              ctx2.textAlign = 'center';
              ctx2.fillText(cond < 20 ? '🏚️危' : '⚠️舊', Math.round(anchor.x - 13), Math.round(anchor.y - 29.5));
            }
            if ((b.targetWorkers ?? 1) === 0 && BUILDINGS[b.type].workersNeeded > 0) {
              ctx2.fillStyle = 'rgba(120, 30, 30, 0.88)';
              ctx2.fillRect(Math.round(anchor.x - 10), Math.round(anchor.y - 38), 20, 12);
              ctx2.fillStyle = '#fecaca';
              ctx2.font = 'bold 9px system-ui, sans-serif';
              ctx2.textAlign = 'center';
              ctx2.fillText('⏸', Math.round(anchor.x), Math.round(anchor.y - 29));
            }
            if (isWallBuildingType(b.type) && b.wallMaxHp && (b.wallHp ?? b.wallMaxHp) < b.wallMaxHp) {
              const barW = 24;
              const bx = Math.round(anchor.x - barW * 0.5);
              const by = Math.round(anchor.y - 24);
              ctx2.fillStyle = '#1f140c';
              ctx2.fillRect(bx, by, barW, 4);
              ctx2.fillStyle = '#93c5fd';
              ctx2.fillRect(
                bx + 1,
                by + 1,
                Math.round(((barW - 2) * Math.max(0, b.wallHp ?? 0)) / b.wallMaxHp),
                2
              );
            }
            if (b.isWorking && b.productionProgress > 0) {
              const barW = 34;
              const bx = Math.round(anchor.x - barW * 0.5);
              const by = Math.round(anchor.y - 34);
              ctx2.fillStyle = '#1f140c';
              ctx2.fillRect(bx, by, barW, 5);
              ctx2.fillStyle = '#facc15';
              ctx2.fillRect(bx + 1, by + 1, Math.round((barW - 2) * b.productionProgress), 3);
            }
          }
        },
      });
    }

    // Townies (hidden in overview LOD zoom < 0.32; bundles/emojis hidden in medium LOD)
    if (lod !== 'overview') {
      for (const t of state.townies) {
        const ix = t.prevX + (t.x - t.prevX) * alpha;
        const iy = t.prevY + (t.y - t.prevY) * alpha;
        const pos = gridCenterToWorld(ix, iy);
        if (!inView(pos.x, pos.y)) continue;
        const selected = t.id === selectedTownieId;
        const isWalking =
          t.state === 'WALK_TO_PICKUP' ||
          t.state === 'WALK_TO_DELIVER' ||
          t.state === 'WALK_TO_WORK' ||
          t.state === 'WALK_TO_CHOP' ||
          t.state === 'WALK_TO_HUNT' ||
          t.state === 'WALK_TO_EAT' ||
          t.state === 'WALK_TO_BUILD' ||
          t.state === 'WALK_TO_EXTINGUISH' ||
          t.state === 'WALK_TO_REPAIR' ||
          t.state === 'WALK_TO_REST' ||
          t.state === 'WALK_TO_LEISURE' ||
          t.state === 'WALK_TO_HEAL' ||
          t.state === 'WALK_TO_HERBARY' ||
          t.state === 'WALK_TO_SHELTER';
        const stepFrame = isWalking ? Math.floor(t.walkPhase * 0.65) % 2 : 0;
        const sprite = this.sprites.getTownie(t.tunicColor, stepFrame);
        const px = Math.round(pos.x);
        const py = Math.round(pos.y);

        items.push({
          minX: ix + 0.35,
          maxX: ix + 0.65,
          minY: iy + 0.35,
          maxY: iy + 0.65,
          depth: ix + iy + 1.0,
          draw: (ctx2) => {
            if (selected) {
              ctx2.strokeStyle = '#fde047';
              ctx2.lineWidth = 1.5;
              ctx2.beginPath();
              ctx2.ellipse(px, py, 8, 4, 0, 0, Math.PI * 2);
              ctx2.stroke();
            }
            ctx2.drawImage(sprite.canvas, px - sprite.anchorX, py - sprite.anchorY);
            if (lod === 'full') {
              if (t.carrying) {
                const bundle = this.sprites.getBundle(t.carrying.resource);
                ctx2.drawImage(
                  bundle.canvas,
                  px - bundle.anchorX,
                  py - 18 - (stepFrame === 1 ? 1 : 0) - bundle.anchorY
                );
              } else if (t.isSick) {
                ctx2.font = '9px system-ui, sans-serif';
                ctx2.textAlign = 'center';
                ctx2.fillText('🤒', px, py - 21);
              } else if (t.state === 'LEISURING') {
                ctx2.font = '9px system-ui, sans-serif';
                ctx2.textAlign = 'center';
                ctx2.fillText('🍻', px, py - 21);
              }
            }
          },
        });
      }
    }

    // Roaming forest wildlife (deer & boars - rendered only in full close-up LOD)
    if (lod === 'full') {
      for (const w of state.wildlife ?? []) {
        const ix = w.prevX + (w.x - w.prevX) * alpha;
        const iy = w.prevY + (w.y - w.prevY) * alpha;
        const pos = gridCenterToWorld(ix, iy);
        if (!inView(pos.x, pos.y)) continue;
        const isMoving = Math.hypot(w.targetX - w.x, w.targetY - w.y) > 0.05;
        const stepFrame = isMoving ? Math.floor(this.timeSec * 5) % 2 : 0;
        const sprite = this.sprites.getWildlife(w.species, stepFrame);
        const px = Math.round(pos.x);
        const py = Math.round(pos.y);

        items.push({
          minX: ix + 0.35,
          maxX: ix + 0.65,
          minY: iy + 0.35,
          maxY: iy + 0.65,
          depth: ix + iy + 0.9,
          draw: (ctx2) => {
            ctx2.drawImage(sprite.canvas, px - sprite.anchorX, py - sprite.anchorY);
          },
        });
      }
    }

    // Garrisoned & Patrol Soldiers
    for (const s of state.defense?.soldiers ?? []) {
      const ix = s.prevX + (s.x - s.prevX) * alpha;
      const iy = s.prevY + (s.y - s.prevY) * alpha;
      const pos = gridCenterToWorld(ix, iy);
      if (!inView(pos.x, pos.y)) continue;
      const isMoving = s.path.length > 0;
      const stepFrame = isMoving ? Math.floor(s.walkPhase) % 2 : 0;
      const sprite = this.sprites.getSoldier(s.soldierClass, stepFrame);
      const px = Math.round(pos.x);
      const py = Math.round(pos.y);

      items.push({
        minX: ix + 0.35,
        maxX: ix + 0.65,
        minY: iy + 0.35,
        maxY: iy + 0.65,
        depth: ix + iy + 1.05,
        draw: (ctx2) => {
          ctx2.drawImage(sprite.canvas, px - sprite.anchorX, py - sprite.anchorY);
          if (s.hp < s.maxHp) {
            ctx2.fillStyle = '#1f140c';
            ctx2.fillRect(px - 8, py - 24, 16, 3);
            ctx2.fillStyle = s.state === 'WOUNDED' || s.state === 'HEALING' ? '#fbbf24' : '#38bdf8';
            ctx2.fillRect(px - 7, py - 23, Math.round((14 * Math.max(0, s.hp)) / s.maxHp), 1.5);
          }
        },
      });
    }

    // Active Raiders
    for (const rd of state.defense?.raiders ?? []) {
      const ix = rd.prevX + (rd.x - rd.prevX) * alpha;
      const iy = rd.prevY + (rd.y - rd.prevY) * alpha;
      const pos = gridCenterToWorld(ix, iy);
      if (!inView(pos.x, pos.y)) continue;
      const isMoving = rd.path.length > 0;
      const stepFrame = isMoving ? Math.floor(rd.walkPhase) % 2 : 0;
      const sprite = this.sprites.getRaider(rd.raiderClass, stepFrame);
      const px = Math.round(pos.x);
      const py = Math.round(pos.y);

      items.push({
        minX: ix + 0.35,
        maxX: ix + 0.65,
        minY: iy + 0.35,
        maxY: iy + 0.65,
        depth: ix + iy + 1.1,
        draw: (ctx2) => {
          ctx2.drawImage(sprite.canvas, px - sprite.anchorX, py - sprite.anchorY);
          ctx2.fillStyle = '#1f140c';
          ctx2.fillRect(px - 9, py - 25, 18, 3.5);
          ctx2.fillStyle = '#ef4444';
          ctx2.fillRect(px - 8, py - 24, Math.round((16 * Math.max(0, rd.hp)) / rd.maxHp), 1.8);
        },
      });
    }

    // Cycle-free topological isometric depth sort
    const sortedItems = sortIsometricItems(items);
    for (const item of sortedItems) {
      item.draw(ctx);
    }

    // 5. Building Placement Ghost Preview (with per-tile validity grid + center crosshair + pre-baked sprite)
    if (
      toolMode.kind === 'build' &&
      !isRoadBuildingType(toolMode.buildingType) &&
      !isWallLineBuildingType(toolMode.buildingType)
    ) {
      const def = BUILDINGS[toolMode.buildingType];
      const anchorPt =
        preview.buildingAnchor ??
        (hoverTile
          ? {
              x: Math.max(0, Math.min(state.mapSize - def.width, hoverTile.x - Math.floor((def.width - 1) / 2))),
              y: Math.max(0, Math.min(state.mapSize - def.height, hoverTile.y - Math.floor((def.height - 1) / 2))),
            }
          : null);
      if (anchorPt && isInBounds(anchorPt.x, anchorPt.y, state.mapSize)) {
        const check = checkPlacement(state, toolMode.buildingType, anchorPt.x, anchorPt.y);

        if (toolMode.buildingType === 'fire_tower' && def.fireProtectionRadius) {
          this.drawProtectionRadius(
            ctx,
            anchorPt.x + def.width * 0.5,
            anchorPt.y + def.height * 0.5,
            def.fireProtectionRadius
          );
        } else if ((toolMode.buildingType === 'watchtower' || toolMode.buildingType === 'barracks') && def.defenseRadius) {
          this.drawProtectionRadius(
            ctx,
            anchorPt.x + def.width * 0.5,
            anchorPt.y + def.height * 0.5,
            def.defenseRadius
          );
        } else if (def.appealRadius) {
          this.drawProtectionRadius(
            ctx,
            anchorPt.x + def.width * 0.5,
            anchorPt.y + def.height * 0.5,
            def.appealRadius
          );
        }

        const buildingById = new Map<string, BuildingInstance>();
        for (const wb of state.buildings) buildingById.set(wb.id, wb);

        for (let dy = 0; dy < def.height; dy++) {
          for (let dx = 0; dx < def.width; dx++) {
            const tx = anchorPt.x + dx;
            const ty = anchorPt.y + dy;
            const t = getTile(state, tx, ty);
            const existingB = t?.buildingId ? (buildingById.get(t.buildingId) ?? null) : null;
            const allowReplaceWall =
              (toolMode.buildingType === 'gatehouse' &&
                existingB !== undefined &&
                existingB !== null &&
                isWallBuildingType(existingB.type) &&
                existingB.type !== 'gatehouse') ||
              (toolMode.buildingType === 'stone_wall' && existingB?.type === 'palisade');
            const allowRoadUnder = toolMode.buildingType === 'gatehouse';
            const cellOk =
              t !== null &&
              t.terrain !== 'water' &&
              (t.buildingId === null || allowReplaceWall) &&
              (getTileRoadTier(t) === 0 || allowRoadUnder);
            this.drawTileOutline(
              ctx,
              tx,
              ty,
              cellOk ? 'rgba(74, 222, 128, 0.44)' : 'rgba(248, 113, 113, 0.54)',
              cellOk ? '#86efac' : '#fca5a5'
            );
          }
        }
        this.drawFootprintBorder(
          ctx,
          anchorPt.x,
          anchorPt.y,
          def.width,
          def.height,
          check.ok ? '#fde047' : '#ef4444'
        );

        const ghostSprite = this.sprites.getBuilding(toolMode.buildingType, false);
        if (ghostSprite) {
          const wPos = gridToWorld(anchorPt.x, anchorPt.y);
          ctx.save();
          ctx.globalAlpha = 0.72;
          ctx.drawImage(
            ghostSprite.canvas,
            Math.round(wPos.x - ghostSprite.anchorX),
            Math.round(wPos.y - ghostSprite.anchorY)
          );
          ctx.restore();
        }

        // Crisp footprint center marker so ground position is unmistakable beneath tall roofs
        const centerWorld = gridCenterToWorld(
          anchorPt.x + (def.width - 1) * 0.5,
          anchorPt.y + (def.height - 1) * 0.5
        );
        const cx = Math.round(centerWorld.x);
        const cy = Math.round(centerWorld.y);
        ctx.fillStyle = '#24140a';
        ctx.fillRect(cx - 3, cy - 3, 6, 6);
        ctx.fillStyle = check.ok ? '#fde047' : '#f87171';
        ctx.fillRect(cx - 2, cy - 2, 4, 4);
      }
    }

    // 6. Micro-pixel square smoke puffs (Bakery & Townhouse chimneys - full LOD only)
    if (lod === 'full') {
      for (const p of this.smokeParticles) {
        const pos = gridCenterToWorld(p.gx, p.gy);
        const life = 1 - p.age / p.maxAge;
        const sz = Math.max(2, Math.round(p.size * (1 + p.age * 0.5)));
        ctx.fillStyle = `rgba(240, 236, 228, ${life * 0.5})`;
        ctx.fillRect(
          Math.round(pos.x + p.offsetX - sz * 0.5),
          Math.round(pos.y + p.offsetY - sz * 0.5),
          sz,
          sz
        );
      }
    }

    // 6.5 Combat projectiles (arrows & bolts)
    for (const pr of this.projectiles) {
      const p0 = gridCenterToWorld(pr.fromGx - 0.5, pr.fromGy - 0.5);
      const p1 = gridCenterToWorld(pr.toGx - 0.5, pr.toGy - 0.5);
      const t = pr.progress;
      const arc = Math.sin(t * Math.PI) * 18;
      const cx = p0.x + (p1.x - p0.x) * t;
      const cy = p0.y - 14 + (p1.y - 10 - (p0.y - 14)) * t - arc;
      ctx.save();
      ctx.fillStyle = pr.color;
      ctx.fillRect(Math.round(cx) - 2, Math.round(cy) - 2, 4, 4);
      ctx.restore();
    }

    // 7. Floating feedback texts
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const pos = gridCenterToWorld(ft.gx, ft.gy);
      const progress = ft.age / ft.maxAge;
      const rise = Math.round(progress * 32);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress * progress);
      ctx.fillStyle = 'rgba(20, 12, 6, 0.85)';
      ctx.fillText(ft.text, Math.round(pos.x) + 1, Math.round(pos.y) - 26 - rise + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(pos.x), Math.round(pos.y) - 26 - rise);
      ctx.restore();
    }

    ctx.restore();

    // 8. Seasonal atmosphere micro-particles (screen-space, off in powerSaver / seasonFxEnabled=false)
    if (!this.powerSaver && this.seasonFxEnabled && this.weatherParticles.length > 0) {
      for (const wp of this.weatherParticles) {
        ctx.save();
        ctx.globalAlpha = wp.alpha;
        ctx.fillStyle = wp.color;
        ctx.fillRect(Math.round(wp.x), Math.round(wp.y), wp.size, wp.size);
        ctx.restore();
      }
    }
  }

  private drawProtectionRadius(
    ctx: CanvasRenderingContext2D,
    centerGx: number,
    centerGy: number,
    radiusTiles: number
  ): void {
    const c = gridCenterToWorld(centerGx - 0.5, centerGy - 0.5);
    const rx = radiusTiles * (TILE_W * 0.5);
    const ry = radiusTiles * (TILE_H * 0.5);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fill();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  private drawFootprintBorder(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    w: number,
    h: number,
    color: string
  ): void {
    const [top, right, bottom, left] = getFootprintDiamond(gx, gy, w, h);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(left.x, left.y);
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawRoadPlanOverlay(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    preview: BuildPreviewState,
    hoverTile: GridPoint | null,
    targetTier: 1 | 2
  ): void {
    const plan = preview.roadPlan;
    if (plan && plan.tiles.length > 0) {
      const affordable =
        state.resources.gold >= plan.totalCost &&
        state.resources.log >= plan.logCost &&
        state.resources.stone >= plan.stoneCost;
      for (const pt of plan.tiles) {
        const tile = getTile(state, pt.x, pt.y);
        const alreadyDone = getTileRoadTier(tile) >= targetTier;
        const isBridge = tile?.terrain === 'water';
        if (!plan.reachable) {
          this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(248, 113, 113, 0.5)', '#ef4444');
        } else if (alreadyDone) {
          this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(148, 163, 184, 0.35)', '#cbd5e1');
        } else if (affordable) {
          if (isBridge) {
            this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(56, 189, 248, 0.48)', '#38bdf8');
          } else {
            this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(74, 222, 128, 0.45)', '#4ade80');
          }
        } else {
          this.drawTileOutline(ctx, pt.x, pt.y, 'rgba(251, 146, 60, 0.45)', '#fb923c');
        }
      }
    } else if (hoverTile && isInBounds(hoverTile.x, hoverTile.y, state.mapSize)) {
      const tile = getTile(state, hoverTile.x, hoverTile.y);
      const ok = tile !== null && tile.buildingId === null;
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
    if (preview.roadCursor && (!preview.roadStart || !preview.roadEnd)) {
      const label = !preview.roadStart ? '起?' : '終?';
      // Isometric axis guide crosshairs so player can align roads cleanly along grid axes
      const cx0 = gridCenterToWorld(Math.max(0, preview.roadCursor.x - 1.8), preview.roadCursor.y);
      const cx1 = gridCenterToWorld(Math.min(state.mapSize - 1, preview.roadCursor.x + 1.8), preview.roadCursor.y);
      const cy0 = gridCenterToWorld(preview.roadCursor.x, Math.max(0, preview.roadCursor.y - 1.8));
      const cy1 = gridCenterToWorld(preview.roadCursor.x, Math.min(state.mapSize - 1, preview.roadCursor.y + 1.8));
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx0.x, cx0.y);
      ctx.lineTo(cx1.x, cx1.y);
      ctx.moveTo(cy0.x, cy0.y);
      ctx.lineTo(cy1.x, cy1.y);
      ctx.stroke();
      ctx.restore();

      this.drawTileOutline(ctx, preview.roadCursor.x, preview.roadCursor.y, 'rgba(250, 204, 21, 0.3)', '#fde047');
      this.drawRoadPin(ctx, preview.roadCursor, label, '#fef08a');

      // Offset lower aiming drag handle so fingers never obscure the target tile
      const cc = gridCenterToWorld(preview.roadCursor.x, preview.roadCursor.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.round(cc.x), Math.round(cc.y) + 2);
      ctx.lineTo(Math.round(cc.x), Math.round(cc.y) + 19);
      ctx.stroke();
      ctx.fillStyle = 'rgba(36, 22, 10, 0.92)';
      ctx.strokeStyle = '#facc15';
      ctx.beginPath();
      ctx.roundRect(Math.round(cc.x) - 18, Math.round(cc.y) + 17, 36, 13, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✥ 瞄準', Math.round(cc.x), Math.round(cc.y) + 23.5);
      ctx.restore();
    }
  }

  private drawRoadPin(
    ctx: CanvasRenderingContext2D,
    pt: GridPoint,
    label: string,
    color: string
  ): void {
    const c = gridCenterToWorld(pt.x, pt.y);
    const x = Math.round(c.x);
    const y = Math.round(c.y) - 12;
    ctx.save();
    ctx.fillStyle = '#24160a';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }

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

    const lastId =
      state.buildings.length > 0 ? state.buildings[state.buildings.length - 1].id : '';
    if (
      this.cachedHitBuildingsRef !== state.buildings ||
      this.cachedHitBuildingsLen !== state.buildings.length ||
      this.cachedHitLastId !== lastId
    ) {
      this.cachedHitSorted = [...state.buildings].sort(
        (a, b) => b.x + b.width + b.y + b.height - (a.x + a.width + a.y + a.height)
      );
      this.cachedHitBuildingsRef = state.buildings;
      this.cachedHitBuildingsLen = state.buildings.length;
      this.cachedHitLastId = lastId;
    }
    for (const b of this.cachedHitSorted) {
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

  private updateParticles(
    state: GameState,
    dt: number,
    canvasW: number,
    canvasH: number,
    lod: 'full' | 'medium' | 'overview'
  ): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      this.projectiles[i].progress += dt * 4.5;
      if (this.projectiles[i].progress >= 1) {
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      this.floatingTexts[i].age += dt;
      if (this.floatingTexts[i].age >= this.floatingTexts[i].maxAge) {
        this.floatingTexts.splice(i, 1);
      }
    }

    if (lod === 'full' && !this.powerSaver && Math.random() < dt * 4.5 && this.smokeParticles.length < 40 && state.buildings.length > 0) {
      for (let probe = 0; probe < 5; probe++) {
        const b = state.buildings[Math.floor(Math.random() * state.buildings.length)];
        if ((b.type === 'bakery' && b.isWorking) || isHousingBuildingType(b.type)) {
          this.smokeParticles.push({
            gx: b.x + 0.7,
            gy: b.y + 0.5,
            offsetX: (Math.random() - 0.5) * 3,
            offsetY: -42,
            vx: 4 + Math.random() * 4,
            vy: -15 - Math.random() * 5,
            age: 0,
            maxAge: 1.8 + Math.random() * 0.6,
            size: 3,
          });
          break;
        }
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

    if (!this.powerSaver && this.seasonFxEnabled && canvasW > 0 && canvasH > 0) {
      const dayInSeason = ((Math.max(1, state.day) - 1) % DAYS_PER_SEASON) + 1;
      const isLateTransition = dayInSeason >= DAYS_PER_SEASON;
      const effectiveSeason = isLateTransition
        ? state.season === 'spring'
          ? 'summer'
          : state.season === 'summer'
            ? 'autumn'
            : state.season === 'autumn'
              ? 'winter'
              : 'spring'
        : state.season;

      const targetCount = effectiveSeason === 'winter' ? 32 : 18;
      if (this.weatherParticles.length < targetCount && Math.random() < dt * 10) {
        const palette =
          effectiveSeason === 'spring'
            ? ['#fbcfe8', '#fda4af', '#f9a8d4']
            : effectiveSeason === 'summer'
              ? ['#fef08a', '#fde047', '#fef9c3']
              : effectiveSeason === 'autumn'
                ? ['#fb923c', '#f59e0b', '#dc2626']
                : ['#f8fafc', '#e2e8f0', '#dbeafe'];
        const isFloatUp = effectiveSeason === 'summer';
        this.weatherParticles.push({
          x: Math.random() * canvasW,
          y: isFloatUp ? canvasH * (0.25 + Math.random() * 0.7) : -8,
          vx: (Math.random() - 0.35) * (effectiveSeason === 'autumn' ? 28 : 16),
          vy: isFloatUp
            ? -(6 + Math.random() * 10)
            : effectiveSeason === 'winter'
              ? 24 + Math.random() * 18
              : 18 + Math.random() * 14,
          size: effectiveSeason === 'winter' ? (Math.random() < 0.5 ? 2 : 3) : 3,
          alpha: effectiveSeason === 'summer' ? 0.55 : 0.68,
          phase: Math.random() * Math.PI * 2,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }

      for (let i = this.weatherParticles.length - 1; i >= 0; i--) {
        const wp = this.weatherParticles[i];
        wp.phase += dt * 2.4;
        wp.x += (wp.vx + Math.sin(wp.phase) * 8) * dt;
        wp.y += wp.vy * dt;
        if (wp.y > canvasH + 10 || wp.y < -20 || wp.x < -20 || wp.x > canvasW + 20) {
          this.weatherParticles.splice(i, 1);
        }
      }
    }
  }
}
