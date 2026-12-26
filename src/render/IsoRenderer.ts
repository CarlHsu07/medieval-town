import {
  BuildingInstance,
  GameState,
  GridPoint,
  isWallBuildingType,
  isWallLineBuildingType,
  ToolMode,
  TownieInstance,
  WorldPoint,
} from '../core/types';
import { gridCenterToWorld, gridToWorld, worldToGrid } from '../world/IsoMath';
import {
  getTile,
  getTileDepositType,
  getTileRoadTier,
  isAdjacentToWater,
  isInBounds,
} from '../world/WorldMap';
import { IsoSortable, sortIsometricItems } from '../world/IsoSort';
import { BUILDINGS } from '../simulation/ResourceDef';
import {
  getFireProtectionRadius,
  hasAllSiteMaterials,
  isRoadBuildingType,
} from '../simulation/BuildingSystem';
import { getWatchtowerRange } from '../simulation/DefenseSystem';
import { Camera2D } from './Camera2D';
import { TerrainCache } from './TerrainCache';
import { SpriteBank } from './SpriteBank';
import { IsoParticles } from './IsoParticles';
import {
  BuildPreviewState,
  drawBuildingPlacementPreview,
  drawFootprintBorder,
  drawProtectionRadius,
  drawRoadPlanForegroundOverlay,
  drawRoadPlanGroundOverlay,
  drawTapRipple,
  drawTileOutline,
} from './IsoOverlays';

export type { BuildPreviewState };

interface RenderableItem extends IsoSortable {
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export class IsoRenderer {
  private terrainCache = new TerrainCache();
  private sprites = new SpriteBank();
  private particles = new IsoParticles();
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
  private cachedWallSet = new Set<number>();
  private cachedWallBuildingsRef: BuildingInstance[] | null = null;
  private cachedWallBuildingsLen = -1;
  private cachedWallDirty = true;
  private warmGlowCanvas: HTMLCanvasElement | null = null;
  private tapRipple: { gx: number; gy: number; age: number } | null = null;

  getSpriteBank(): SpriteBank {
    return this.sprites;
  }

  triggerTapRipple(gx: number, gy: number): void {
    this.tapRipple = { gx, gy, age: 0 };
  }

  private getWarmGlowCanvas(): HTMLCanvasElement | null {
    if (this.warmGlowCanvas) return this.warmGlowCanvas;
    if (typeof document === 'undefined') return null;
    const sz = 80;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const gctx = c.getContext('2d');
    if (!gctx) return null;
    const half = sz * 0.5;
    const grad = gctx.createRadialGradient(half, half, 2, half, half, half);
    grad.addColorStop(0, 'rgba(253, 224, 71, 1)');
    grad.addColorStop(0.55, 'rgba(251, 146, 60, 0.42)');
    grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, sz, sz);
    this.warmGlowCanvas = c;
    return c;
  }

  setPowerSaver(enabled: boolean): void {
    this.powerSaver = enabled;
    if (enabled) {
      this.particles.clearSmokeAndWeather();
    }
  }

  setSeasonFxEnabled(enabled: boolean): void {
    this.seasonFxEnabled = enabled;
    if (!enabled) {
      this.particles.clearWeather();
    }
  }

  markTerrainDirty(gx?: number, gy?: number): void {
    this.terrainCache.markDirty(gx, gy);
    this.cachedWallDirty = true;
  }

  spawnProjectile(fromGx: number, fromGy: number, toGx: number, toGy: number, color = '#fde047'): void {
    this.particles.spawnProjectile(fromGx, fromGy, toGx, toGy, color, this.powerSaver);
  }

  clearFrameResources(): void {
    this.particles.clearAll();
    this.cachedBgGrad = null;
    this.cachedBgW = -1;
    this.cachedBgH = -1;
    this.cachedClearGrad = null;
    this.cachedClearH = -1;
    this.cachedHitBuildingsRef = null;
    this.cachedHitBuildingsLen = -1;
    this.cachedHitLastId = '';
    this.cachedHitSorted = [];
    this.cachedWallSet.clear();
    this.cachedWallBuildingsRef = null;
    this.cachedWallBuildingsLen = -1;
    this.cachedWallDirty = true;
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
    this.particles.spawnFloatingText(gx, gy, text, color);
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
    selectedTownieId: string | null,
    hoverWorld: WorldPoint | null = null
  ): void {
    const lod: 'full' | 'medium' | 'overview' =
      camera.zoom >= 0.52 ? 'full' : camera.zoom >= 0.32 ? 'medium' : 'overview';

    this.timeSec += realDt;
    if (this.tapRipple) {
      this.tapRipple.age += realDt;
      if (this.tapRipple.age >= 0.3) this.tapRipple = null;
    }
    this.particles.update(
      state,
      realDt,
      canvasW,
      canvasH,
      lod,
      this.powerSaver,
      this.seasonFxEnabled
    );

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
                drawTileOutline(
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
              drawTileOutline(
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

    // 3. Ground-layer Road / Wall Line Plan Overlay or Demolish/Hover outline
    const isLineBuild =
      toolMode.kind === 'build' &&
      (isRoadBuildingType(toolMode.buildingType) || isWallLineBuildingType(toolMode.buildingType));
    if (isLineBuild && toolMode.kind === 'build') {
      drawRoadPlanGroundOverlay(ctx, state, preview, hoverTile, toolMode.buildingType);
    } else if (
      hoverTile &&
      isInBounds(hoverTile.x, hoverTile.y, state.mapSize) &&
      toolMode.kind !== 'build'
    ) {
      if (toolMode.kind === 'demolish') {
        drawTileOutline(ctx, hoverTile.x, hoverTile.y, 'rgba(248, 113, 113, 0.45)', '#ef4444');
      } else {
        drawTileOutline(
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
    if (
      this.cachedWallDirty ||
      this.cachedWallBuildingsRef !== state.buildings ||
      this.cachedWallBuildingsLen !== state.buildings.length
    ) {
      this.cachedWallSet.clear();
      for (const wb of state.buildings) {
        if (isWallBuildingType(wb.type)) {
          this.cachedWallSet.add((wb.x << 10) | wb.y);
        }
      }
      this.cachedWallBuildingsRef = state.buildings;
      this.cachedWallBuildingsLen = state.buildings.length;
      this.cachedWallDirty = false;
    }
    const wallTileSet = this.cachedWallSet;
    const glowSprite = lod === 'full' && !this.powerSaver ? this.getWarmGlowCanvas() : null;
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
        drawProtectionRadius(
          ctx,
          b.x + b.width * 0.5,
          b.y + b.height * 0.5,
          getFireProtectionRadius(b)
        );
      } else if (
        selected &&
        (b.type === 'watchtower' || b.type === 'barracks' || b.type === 'border_outpost')
      ) {
        drawProtectionRadius(
          ctx,
          b.x + b.width * 0.5,
          b.y + b.height * 0.5,
          b.type === 'barracks' ? 10 : getWatchtowerRange(b)
        );
      } else if (selected && b.type === 'wind_pump') {
        const pumpRad = (bDef.irrigationRadius ?? 10) + Math.max(0, (b.level ?? 1) - 1) * 3;
        drawProtectionRadius(ctx, b.x + b.width * 0.5, b.y + b.height * 0.5, pumpRad);
      } else if (selected && bDef.appealRadius) {
        drawProtectionRadius(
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
            drawFootprintBorder(ctx2, b.x, b.y, b.width, b.height, '#fde047');
          }
          if (b.isConstructed && bDef.emitsWarmGlow && glowSprite) {
            const gCenter = gridCenterToWorld(b.x + b.width * 0.5 - 0.5, b.y + b.height * 0.5 - 0.5);
            const pulse = 0.22 + Math.sin(this.timeSec * 2.6 + b.x * 1.7 + b.y * 2.3) * 0.04;
            const radius = b.type === 'banner_arch' ? 38 : 30;
            ctx2.save();
            ctx2.globalAlpha = pulse;
            ctx2.drawImage(
              glowSprite,
              Math.round(gCenter.x - radius),
              Math.round(gCenter.y - 4 - radius),
              radius * 2,
              radius * 2
            );
            ctx2.restore();
          }
          const cond = b.condition ?? 100;
          if (b.isDamaged) {
            ctx2.save();
            ctx2.globalAlpha = 0.64;
            ctx2.drawImage(sprite.canvas, dx, dy);
            ctx2.restore();
          } else if (b.isConstructed && cond < 45 && lod === 'full') {
            ctx2.save();
            ctx2.globalAlpha = cond < 20 ? 0.74 : 0.86;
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

    // 5. Foreground Placement Overlays (drawn ABOVE buildings & trees for zero occlusion)
    if (isLineBuild && toolMode.kind === 'build') {
      drawRoadPlanForegroundOverlay(
        ctx,
        state,
        preview,
        hoverTile,
        toolMode.buildingType,
        camera.zoom
      );
    } else {
      drawBuildingPlacementPreview(
        ctx,
        state,
        toolMode,
        hoverTile,
        preview,
        this.sprites,
        hoverWorld,
        camera.zoom
      );
    }
    if (this.tapRipple) {
      drawTapRipple(ctx, this.tapRipple.gx, this.tapRipple.gy, this.tapRipple.age / 0.3);
    }

    // 6. World-space particles (smoke, combat projectiles, floating texts)
    this.particles.drawWorldSpace(ctx, lod);

    ctx.restore();

    // 7. Screen-space seasonal atmosphere particles
    this.particles.drawScreenSpace(ctx, this.powerSaver, this.seasonFxEnabled);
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
}
