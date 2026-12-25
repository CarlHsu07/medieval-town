import {
  BuildingInstance,
  GameState,
  GridPoint,
  isWallBuildingType,
  isWallLineBuildingType,
  TILE_H,
  TILE_W,
  ToolMode,
} from '../core/types';
import { getFootprintDiamond, gridCenterToWorld, gridToWorld } from '../world/IsoMath';
import { getTile, getTileRoadTier, isInBounds } from '../world/WorldMap';
import { RoadPlanResult } from '../world/Pathfinder';
import { BUILDINGS } from '../simulation/ResourceDef';
import { checkPlacement, isRoadBuildingType } from '../simulation/BuildingSystem';
import { SpriteBank } from './SpriteBank';

export interface BuildPreviewState {
  buildingAnchor: GridPoint | null;
  roadCursor: GridPoint | null;
  roadStart: GridPoint | null;
  roadEnd: GridPoint | null;
  roadPlan: RoadPlanResult | null;
}

export function drawTileOutline(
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

export function drawFootprintBorder(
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

export function drawRoadPin(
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

export function drawRoadPlanOverlay(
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
        drawTileOutline(ctx, pt.x, pt.y, 'rgba(248, 113, 113, 0.5)', '#ef4444');
      } else if (alreadyDone) {
        drawTileOutline(ctx, pt.x, pt.y, 'rgba(148, 163, 184, 0.35)', '#cbd5e1');
      } else if (affordable) {
        if (isBridge) {
          drawTileOutline(ctx, pt.x, pt.y, 'rgba(56, 189, 248, 0.48)', '#38bdf8');
        } else {
          drawTileOutline(ctx, pt.x, pt.y, 'rgba(74, 222, 128, 0.45)', '#4ade80');
        }
      } else {
        drawTileOutline(ctx, pt.x, pt.y, 'rgba(251, 146, 60, 0.45)', '#fb923c');
      }
    }
  } else if (hoverTile && isInBounds(hoverTile.x, hoverTile.y, state.mapSize)) {
    const tile = getTile(state, hoverTile.x, hoverTile.y);
    const ok = tile !== null && tile.buildingId === null;
    drawTileOutline(
      ctx,
      hoverTile.x,
      hoverTile.y,
      ok ? 'rgba(74, 222, 128, 0.38)' : 'rgba(248, 113, 113, 0.48)',
      ok ? '#4ade80' : '#ef4444'
    );
  }

  if (preview.roadStart) {
    drawRoadPin(ctx, preview.roadStart, '起', '#facc15');
  }
  if (preview.roadEnd) {
    drawRoadPin(ctx, preview.roadEnd, '終', '#4ade80');
  }
  if (preview.roadCursor && (!preview.roadStart || !preview.roadEnd)) {
    const label = !preview.roadStart ? '起?' : '終?';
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

    drawTileOutline(ctx, preview.roadCursor.x, preview.roadCursor.y, 'rgba(250, 204, 21, 0.3)', '#fde047');
    drawRoadPin(ctx, preview.roadCursor, label, '#fef08a');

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

export function drawBuildingPlacementPreview(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  toolMode: ToolMode,
  hoverTile: GridPoint | null,
  preview: BuildPreviewState,
  sprites: SpriteBank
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
    (hoverTile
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
    ctx.globalAlpha = 0.72;
    ctx.drawImage(
      ghostSprite.canvas,
      Math.round(wPos.x - ghostSprite.anchorX),
      Math.round(wPos.y - ghostSprite.anchorY)
    );
    ctx.restore();
  }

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
