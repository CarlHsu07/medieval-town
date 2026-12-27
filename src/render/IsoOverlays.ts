import {
  BuildingInstance,
  BuildingType,
  GameState,
  GridPoint,
  isWallBuildingType,
  isWallLineBuildingType,
  TILE_H,
  TILE_W,
  ToolMode,
  WorldPoint,
} from '../core/types';
import {
  getFootprintDiamond,
  gridCenterToWorld,
  gridToWorld,
  resolvePlacementAnchor,
} from '../world/IsoMath';
import { getTile, getTileRoadTier, isInBounds } from '../world/WorldMap';
import { RoadPlanResult } from '../world/Pathfinder';
import { BUILDINGS } from '../simulation/ResourceDef';
import { checkPlacement, isRoadBuildingType } from '../simulation/BuildingSystem';
import { SpriteBank } from './SpriteBank';
import { drawBakedSprite } from './sprites/SpritePrimitives';

export interface BuildPreviewState {
  buildingAnchor: GridPoint | null;
  roadCursor: GridPoint | null;
  roadStart: GridPoint | null;
  roadEnd: GridPoint | null;
  roadPlan: RoadPlanResult | null;
}

function getUiScale(cameraZoom: number): number {
  return Math.max(0.75, Math.min(2.35, 1 / Math.max(0.28, cameraZoom)));
}

export function drawTileOutline(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  fill: string,
  stroke: string,
  lineWidth = 1.5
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
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

export function drawFootprintBorder(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  w: number,
  h: number,
  color: string,
  lineWidth = 2.2
): void {
  const [top, right, bottom, left] = getFootprintDiamond(gx, gy, w, h);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(28, 16, 8, 0.78)';
  ctx.lineWidth = lineWidth + 2;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

export function drawTapRipple(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  progress: number
): void {
  if (progress <= 0 || progress >= 1) return;
  const c = gridCenterToWorld(gx, gy);
  const scale = 0.72 + progress * 0.62;
  const alpha = (1 - progress) * 0.85;
  const hw = TILE_W * 0.5 * scale;
  const hh = TILE_H * 0.5 * scale;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - hh);
  ctx.lineTo(c.x + hw, c.y);
  ctx.lineTo(c.x, c.y + hh);
  ctx.lineTo(c.x - hw, c.y);
  ctx.closePath();
  ctx.strokeStyle = `rgba(253, 224, 71, ${alpha.toFixed(3)})`;
  ctx.lineWidth = 2.4 * (1 - progress * 0.45);
  ctx.stroke();
  ctx.restore();
}

/**
 * Soft fading isometric alignment grid shown around the cursor during build/road/wall modes.
 */
export function drawBuildAlignmentGrid(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  center: GridPoint | null,
  radius = 5
): void {
  if (!center) return;
  const minX = Math.max(0, center.x - radius);
  const maxX = Math.min(state.mapSize - 1, center.x + radius);
  const minY = Math.max(0, center.y - radius);
  const maxY = Math.min(state.mapSize - 1, center.y + radius);

  ctx.save();
  ctx.lineWidth = 0.9;
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const dist = Math.hypot(tx - center.x, ty - center.y);
      if (dist > radius + 0.5) continue;
      const t = getTile(state, tx, ty);
      if (!t || t.terrain === 'water') continue;
      const fade = Math.max(0, 1 - dist / (radius + 0.6));
      const alpha = 0.28 * fade * fade;
      if (alpha < 0.02) continue;
      const [top, right, bottom, left] = getFootprintDiamond(tx, ty, 1, 1);
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(left.x, left.y);
      ctx.closePath();
      ctx.strokeStyle = `rgba(255, 250, 224, ${alpha.toFixed(3)})`;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawProtectionRadius(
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

/**
 * Draws a medieval wooden banner pin whose sharp tip anchors directly at tile center (zero parallax).
 * Automatically inverse-scales with camera zoom so it stays large and tappable even when zoomed out.
 */
export function drawRoadPin(
  ctx: CanvasRenderingContext2D,
  pt: GridPoint,
  label: string,
  color: string,
  cameraZoom = 1,
  isActive = false
): void {
  const c = gridCenterToWorld(pt.x, pt.y);
  const s = getUiScale(cameraZoom);
  const x = c.x;
  const y = c.y;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // Ground anchor bullseye dot directly at tile center
  ctx.fillStyle = 'rgba(24, 14, 6, 0.85)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 6, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.6, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sharp pointer stem down to exact center
  ctx.strokeStyle = '#1f1208';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.lineTo(0, -16);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.lineTo(0, -16);
  ctx.stroke();

  // Large medieval circular emblem badge (32px diameter in screen space)
  const r = isActive ? 15 : 13.5;
  const cy = -16 - r + 2;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 4;
  ctx.fillStyle = '#29170b';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Inner brass ring
  ctx.strokeStyle = 'rgba(255, 244, 214, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, cy, r - 3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, cy + 0.5);
  ctx.restore();
}

/**
 * Large high-contrast precision diamond reticle centered directly on the target tile.
 */
function drawPrecisionReticle(
  ctx: CanvasRenderingContext2D,
  pt: GridPoint,
  mapSize: number,
  ok: boolean,
  cameraZoom: number
): void {
  const c = gridCenterToWorld(pt.x, pt.y);
  const s = getUiScale(cameraZoom);
  const accent = ok ? '#fde047' : '#f87171';
  const fill = ok ? 'rgba(250, 204, 21, 0.28)' : 'rgba(248, 113, 113, 0.34)';

  // 3-tile dashed isometric alignment guide axes for easy straight-line road planning
  const ax0 = gridCenterToWorld(Math.max(0, pt.x - 3), pt.y);
  const ax1 = gridCenterToWorld(Math.min(mapSize - 1, pt.x + 3), pt.y);
  const ay0 = gridCenterToWorld(pt.x, Math.max(0, pt.y - 3));
  const ay1 = gridCenterToWorld(pt.x, Math.min(mapSize - 1, pt.y + 3));
  ctx.save();
  ctx.strokeStyle = ok ? 'rgba(253, 224, 71, 0.48)' : 'rgba(248, 113, 113, 0.48)';
  ctx.lineWidth = Math.max(1.2, 1.4 * s);
  ctx.setLineDash([5 * s, 4 * s]);
  ctx.beginPath();
  ctx.moveTo(ax0.x, ax0.y);
  ctx.lineTo(ax1.x, ax1.y);
  ctx.moveTo(ay0.x, ay0.y);
  ctx.lineTo(ay1.x, ay1.y);
  ctx.stroke();
  ctx.restore();

  // Double-stroked tile diamond
  const [top, right, bottom, left] = getFootprintDiamond(pt.x, pt.y, 1, 1);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(24, 14, 6, 0.88)';
  ctx.lineWidth = Math.max(3.6, 3.6 * s);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, 2 * s);
  ctx.stroke();

  // Corner lock brackets slightly outside the tile vertices
  const padX = 5 * s;
  const padY = 2.5 * s;
  const tick = 7 * s;
  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = Math.max(1.8, 1.8 * s);
  ctx.beginPath();
  // Top chevron
  ctx.moveTo(top.x - tick, top.y - padY + tick * 0.5);
  ctx.lineTo(top.x, top.y - padY);
  ctx.lineTo(top.x + tick, top.y - padY + tick * 0.5);
  // Bottom chevron
  ctx.moveTo(bottom.x - tick, bottom.y + padY - tick * 0.5);
  ctx.lineTo(bottom.x, bottom.y + padY);
  ctx.lineTo(bottom.x + tick, bottom.y + padY - tick * 0.5);
  // Left chevron
  ctx.moveTo(left.x - padX + tick * 0.7, left.y - tick * 0.35);
  ctx.lineTo(left.x - padX, left.y);
  ctx.lineTo(left.x - padX + tick * 0.7, left.y + tick * 0.35);
  // Right chevron
  ctx.moveTo(right.x + padX - tick * 0.7, right.y - tick * 0.35);
  ctx.lineTo(right.x + padX, right.y);
  ctx.lineTo(right.x + padX - tick * 0.7, right.y + tick * 0.35);
  ctx.stroke();

  // Crisp inner center crosshair right on tile center
  const ch = 6.5 * s;
  ctx.strokeStyle = '#1f1208';
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(c.x - ch, c.y);
  ctx.lineTo(c.x + ch, c.y);
  ctx.moveTo(c.x, c.y - ch * 0.55);
  ctx.lineTo(c.x, c.y + ch * 0.55);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(c.x - ch, c.y);
  ctx.lineTo(c.x + ch, c.y);
  ctx.moveTo(c.x, c.y - ch * 0.55);
  ctx.lineTo(c.x, c.y + ch * 0.55);
  ctx.stroke();
  ctx.restore();
}

function drawPreviewRoadTileMaterial(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  buildingType: BuildingType,
  isBridge: boolean
): void {
  const c = gridCenterToWorld(gx, gy);
  ctx.save();
  ctx.globalAlpha = 0.76;
  if (buildingType === 'palisade' || buildingType === 'stone_wall') {
    // Mini isometric parapet preview bar
    ctx.fillStyle = buildingType === 'stone_wall' ? '#94a3b8' : '#a16207';
    ctx.strokeStyle = '#29170b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 12);
    ctx.lineTo(c.x + 14, c.y - 5);
    ctx.lineTo(c.x + 14, c.y + 4);
    ctx.lineTo(c.x, c.y + 11);
    ctx.lineTo(c.x - 14, c.y + 4);
    ctx.lineTo(c.x - 14, c.y - 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (isBridge) {
    // Wooden or stone bridge deck preview
    const [top, right, bottom, left] = getFootprintDiamond(gx, gy, 1, 1);
    ctx.fillStyle = buildingType === 'cobble_road' ? '#cbd5e1' : '#c4935a';
    ctx.beginPath();
    ctx.moveTo(c.x + (top.x - c.x) * 0.72, c.y + (top.y - c.y) * 0.72);
    ctx.lineTo(c.x + (right.x - c.x) * 0.72, c.y + (right.y - c.y) * 0.72);
    ctx.lineTo(c.x + (bottom.x - c.x) * 0.72, c.y + (bottom.y - c.y) * 0.72);
    ctx.lineTo(c.x + (left.x - c.x) * 0.72, c.y + (left.y - c.y) * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    // Dirt road or cobblestone inner diamond ribbon
    const [top, right, bottom, left] = getFootprintDiamond(gx, gy, 1, 1);
    const inset = 0.62;
    ctx.fillStyle = buildingType === 'cobble_road' ? '#a8a29e' : '#b89462';
    ctx.beginPath();
    ctx.moveTo(c.x + (top.x - c.x) * inset, c.y + (top.y - c.y) * inset);
    ctx.lineTo(c.x + (right.x - c.x) * inset, c.y + (right.y - c.y) * inset);
    ctx.lineTo(c.x + (bottom.x - c.x) * inset, c.y + (bottom.y - c.y) * inset);
    ctx.lineTo(c.x + (left.x - c.x) * inset, c.y + (left.y - c.y) * inset);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Ground-layer road/wall preview (drawn directly on terrain beneath buildings).
 */
export function drawRoadPlanGroundOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  preview: BuildPreviewState,
  hoverTile: GridPoint | null,
  buildingType: BuildingType
): void {
  const targetTier: 1 | 2 = buildingType === 'cobble_road' ? 2 : 1;
  const isWall = isWallLineBuildingType(buildingType);
  const plan = preview.roadPlan;

  if (plan && plan.tiles.length > 0) {
    const affordable =
      state.resources.gold >= plan.totalCost &&
      state.resources.log >= plan.logCost &&
      state.resources.stone >= plan.stoneCost;
    for (const pt of plan.tiles) {
      const tile = getTile(state, pt.x, pt.y);
      const alreadyDone = !isWall && getTileRoadTier(tile) >= targetTier;
      const isBridge = !isWall && tile?.terrain === 'water';
      if (!plan.reachable) {
        drawTileOutline(ctx, pt.x, pt.y, 'rgba(248, 113, 113, 0.5)', '#ef4444');
      } else if (alreadyDone) {
        drawTileOutline(ctx, pt.x, pt.y, 'rgba(148, 163, 184, 0.32)', '#cbd5e1');
      } else if (affordable) {
        drawTileOutline(
          ctx,
          pt.x,
          pt.y,
          isBridge ? 'rgba(56, 189, 248, 0.42)' : 'rgba(74, 222, 128, 0.34)',
          isBridge ? '#38bdf8' : '#4ade80'
        );
        drawPreviewRoadTileMaterial(ctx, pt.x, pt.y, buildingType, isBridge);
      } else {
        drawTileOutline(ctx, pt.x, pt.y, 'rgba(251, 146, 60, 0.44)', '#fb923c');
      }
    }

    // Smooth center spine linking consecutive tiles so path direction is unmistakable
    if (plan.tiles.length >= 2) {
      ctx.save();
      ctx.strokeStyle = plan.reachable ? 'rgba(254, 240, 138, 0.9)' : 'rgba(252, 165, 165, 0.9)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      plan.tiles.forEach((pt, idx) => {
        const c = gridCenterToWorld(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(c.x, c.y);
        else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
      ctx.restore();
    }
  } else if (hoverTile && isInBounds(hoverTile.x, hoverTile.y, state.mapSize)) {
    const tile = getTile(state, hoverTile.x, hoverTile.y);
    const ok =
      tile !== null &&
      (tile.buildingId === null || (isWall && tile.terrain !== 'water'));
    if (ok) {
      drawPreviewRoadTileMaterial(
        ctx,
        hoverTile.x,
        hoverTile.y,
        buildingType,
        !isWall && tile.terrain === 'water'
      );
    }
  }
}

/**
 * Foreground-layer road/wall reticle, Start/End pins, and floating cost badge (drawn ABOVE buildings).
 */
export function drawRoadPlanForegroundOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  preview: BuildPreviewState,
  hoverTile: GridPoint | null,
  buildingType: BuildingType,
  cameraZoom = 1
): void {
  const isWall = isWallLineBuildingType(buildingType);
  const activeCursor = preview.roadCursor ?? hoverTile;

  // Draw crisp precision reticle on active hover/aim tile when selecting start or aiming end
  if (
    activeCursor &&
    isInBounds(activeCursor.x, activeCursor.y, state.mapSize) &&
    (!preview.roadStart || !preview.roadEnd)
  ) {
    const t = getTile(state, activeCursor.x, activeCursor.y);
    const ok = t !== null && (t.buildingId === null || (isWall && t.terrain !== 'water'));
    drawPrecisionReticle(ctx, activeCursor, state.mapSize, ok, cameraZoom);
  }

  if (preview.roadStart) {
    drawRoadPin(ctx, preview.roadStart, '起', '#facc15', cameraZoom, !preview.roadEnd);
  }
  if (preview.roadEnd) {
    drawRoadPin(ctx, preview.roadEnd, '終', '#4ade80', cameraZoom, true);
  }

  // Floating cost pill right near the end/cursor tile (inverse-scaled for legibility)
  const plan = preview.roadPlan;
  const badgeAnchor = preview.roadEnd ?? (preview.roadStart ? activeCursor : null);
  if (plan && plan.tiles.length > 0 && badgeAnchor && isInBounds(badgeAnchor.x, badgeAnchor.y, state.mapSize)) {
    const c = gridCenterToWorld(badgeAnchor.x, badgeAnchor.y);
    const s = getUiScale(cameraZoom);
    const affordable =
      state.resources.gold >= plan.totalCost &&
      state.resources.log >= plan.logCost &&
      state.resources.stone >= plan.stoneCost;
    const costParts: string[] = [];
    if (plan.totalCost > 0) costParts.push(`金${plan.totalCost}`);
    if (plan.logCost > 0) costParts.push(`木${plan.logCost}`);
    if (plan.stoneCost > 0) costParts.push(`石${plan.stoneCost}`);
    const label = !plan.reachable
      ? '受阻無法連通'
      : plan.newTiles.length === 0
      ? '已建造'
      : `${plan.newTiles.length}格 · ${costParts.join(' ') || '免費'}`;

    ctx.save();
    ctx.translate(c.x, c.y + 18 * s);
    ctx.scale(s, s);
    ctx.font = 'bold 11px system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const boxW = Math.max(66, textW + 16);
    const boxH = 22;

    ctx.fillStyle = 'rgba(28, 17, 9, 0.94)';
    ctx.strokeStyle = !plan.reachable ? '#ef4444' : affordable ? '#facc15' : '#fb923c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-boxW * 0.5, 0, boxW, boxH, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = !plan.reachable ? '#fecaca' : affordable ? '#fef08a' : '#fed7aa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, boxH * 0.5 + 0.5);
    ctx.restore();
  }
}

/**
 * Combined convenience wrapper (kept for backwards compatibility).
 */
export function drawRoadPlanOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  preview: BuildPreviewState,
  hoverTile: GridPoint | null,
  targetTier: 1 | 2,
  cameraZoom = 1
): void {
  const bType: BuildingType = targetTier === 2 ? 'cobble_road' : 'road';
  drawRoadPlanGroundOverlay(ctx, state, preview, hoverTile, bType);
  drawRoadPlanForegroundOverlay(ctx, state, preview, hoverTile, bType, cameraZoom);
}

export function drawBuildingPlacementPreview(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  toolMode: ToolMode,
  hoverTile: GridPoint | null,
  preview: BuildPreviewState,
  sprites: SpriteBank,
  hoverWorld: WorldPoint | null = null,
  cameraZoom = 1
): void {
  if (
    toolMode.kind !== 'build' ||
    isRoadBuildingType(toolMode.buildingType) ||
    isWallLineBuildingType(toolMode.buildingType)
  ) {
    return;
  }

  const def = BUILDINGS[toolMode.buildingType];
  const anchorPt =
    preview.buildingAnchor ??
    (hoverWorld
      ? resolvePlacementAnchor(hoverWorld.x, hoverWorld.y, def.width, def.height, state.mapSize)
      : hoverTile
      ? {
          x: Math.max(0, Math.min(state.mapSize - def.width, hoverTile.x - Math.floor((def.width - 1) / 2))),
          y: Math.max(0, Math.min(state.mapSize - def.height, hoverTile.y - Math.floor((def.height - 1) / 2))),
        }
      : null);
  if (!anchorPt || !isInBounds(anchorPt.x, anchorPt.y, state.mapSize)) return;

  const check = checkPlacement(state, toolMode.buildingType, anchorPt.x, anchorPt.y);

  if (toolMode.buildingType === 'fire_tower' && def.fireProtectionRadius) {
    drawProtectionRadius(
      ctx,
      anchorPt.x + def.width * 0.5,
      anchorPt.y + def.height * 0.5,
      def.fireProtectionRadius
    );
  } else if (
    (toolMode.buildingType === 'watchtower' ||
      toolMode.buildingType === 'barracks' ||
      toolMode.buildingType === 'border_outpost') &&
    def.defenseRadius
  ) {
    drawProtectionRadius(
      ctx,
      anchorPt.x + def.width * 0.5,
      anchorPt.y + def.height * 0.5,
      def.defenseRadius
    );
  } else if (toolMode.buildingType === 'wind_pump' && def.irrigationRadius) {
    drawProtectionRadius(
      ctx,
      anchorPt.x + def.width * 0.5,
      anchorPt.y + def.height * 0.5,
      def.irrigationRadius
    );
  } else if (def.appealRadius) {
    drawProtectionRadius(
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
      drawTileOutline(
        ctx,
        tx,
        ty,
        cellOk ? 'rgba(74, 222, 128, 0.44)' : 'rgba(248, 113, 113, 0.54)',
        cellOk ? '#86efac' : '#fca5a5'
      );
    }
  }
  drawFootprintBorder(
    ctx,
    anchorPt.x,
    anchorPt.y,
    def.width,
    def.height,
    check.ok ? '#fde047' : '#ef4444'
  );

  const ghostSprite = sprites.getBuilding(toolMode.buildingType, false);
  if (ghostSprite) {
    const wPos = gridToWorld(anchorPt.x, anchorPt.y);
    ctx.save();
    ctx.globalAlpha = check.ok ? 0.78 : 0.52;
    drawBakedSprite(ctx, ghostSprite, wPos.x, wPos.y);
    ctx.restore();
  }

  // Crisp inverse-scaled center anchor pip
  const s = getUiScale(cameraZoom);
  const centerWorld = gridCenterToWorld(
    anchorPt.x + (def.width - 1) * 0.5,
    anchorPt.y + (def.height - 1) * 0.5
  );
  const cx = Math.round(centerWorld.x);
  const cy = Math.round(centerWorld.y);
  ctx.save();
  ctx.fillStyle = '#1f1208';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = check.ok ? '#fde047' : '#f87171';
  ctx.beginPath();
  ctx.arc(cx, cy, 2.8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
