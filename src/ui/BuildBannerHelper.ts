import {
  BuildingType,
  GameState,
  isWallLineBuildingType,
  ToolMode,
} from '../core/types';
import { BUILDINGS } from '../simulation/ResourceDef';
import { checkPlacement, isRoadBuildingType } from '../simulation/BuildingSystem';
import type { BuildPreviewState } from '../render/IsoRenderer';

export interface BuildBannerViewState {
  text: string;
  canConfirm: boolean;
  showConfirm: boolean;
  confirmLabel: string;
  showReset: boolean;
  showNudge: boolean;
}

export function isLineDragBuildingType(type: BuildingType): boolean {
  return isRoadBuildingType(type) || isWallLineBuildingType(type);
}

export function computeBuildBannerState(
  state: GameState,
  toolMode: ToolMode,
  preview: BuildPreviewState
): BuildBannerViewState {
  if (toolMode.kind === 'demolish') {
    return {
      text: '拆除模式：點選建築或道路移除',
      canConfirm: false,
      showConfirm: false,
      confirmLabel: '確認',
      showReset: false,
      showNudge: false,
    };
  }
  if (toolMode.kind !== 'build') {
    return {
      text: '',
      canConfirm: false,
      showConfirm: false,
      confirmLabel: '確認',
      showReset: false,
      showNudge: false,
    };
  }

  if (isLineDragBuildingType(toolMode.buildingType)) {
    const def = BUILDINGS[toolMode.buildingType];
    const isWall = isWallLineBuildingType(toolMode.buildingType);
    if (!preview.roadStart) {
      return {
        text: `${def.icon} 拖曳「起點」準星或點地圖定起點`,
        canConfirm: Boolean(preview.roadCursor),
        showConfirm: Boolean(preview.roadCursor),
        confirmLabel: '📍 設為起點',
        showReset: false,
        showNudge: Boolean(preview.roadCursor),
      };
    }
    if (!preview.roadEnd) {
      return {
        text: `${def.icon} 起點已定，拖曳「終點」或點終點`,
        canConfirm: false,
        showConfirm: false,
        confirmLabel: isWall ? '確認築牆' : '確認鋪設',
        showReset: true,
        showNudge: true,
      };
    }
    const plan = preview.roadPlan;
    if (!plan || !plan.reachable) {
      return {
        text: `${def.icon} 起訖點間有障礙無法連通`,
        canConfirm: false,
        showConfirm: true,
        confirmLabel: isWall ? '✅ 確認築牆' : '✅ 確認鋪設',
        showReset: true,
        showNudge: true,
      };
    }
    if (plan.newTiles.length === 0) {
      return {
        text: `${def.icon} 此線段皆已建造完成`,
        canConfirm: false,
        showConfirm: true,
        confirmLabel: isWall ? '✅ 確認築牆' : '✅ 確認鋪設',
        showReset: true,
        showNudge: true,
      };
    }
    const affordable =
      state.resources.gold >= plan.totalCost &&
      state.resources.log >= plan.logCost &&
      state.resources.stone >= plan.stoneCost;
    const costParts = [`💰${plan.totalCost}`];
    if (plan.logCost > 0) costParts.push(`🪵${plan.logCost}`);
    if (plan.stoneCost > 0) costParts.push(`🪨${plan.stoneCost}`);
    const costText = costParts.join(' ');
    const bridgeName = toolMode.buildingType === 'cobble_road' ? '石橋' : '木橋';
    const bridgeTag = !isWall && plan.bridgeCount > 0 ? ` 含${plan.bridgeCount}${bridgeName}` : '';
    return {
      text: affordable
        ? `${def.icon} 規劃 ${plan.newTiles.length} 格${bridgeTag} (${costText})`
        : `${def.icon} 資源不足${bridgeTag} (需 ${costText})`,
      canConfirm: affordable,
      showConfirm: true,
      confirmLabel: isWall ? '✅ 確認築牆' : '✅ 確認鋪設',
      showReset: true,
      showNudge: true,
    };
  }

  const def = BUILDINGS[toolMode.buildingType];
  if (!preview.buildingAnchor) {
    return {
      text: `${def.icon} 點地圖預覽「${def.name}」位置`,
      canConfirm: false,
      showConfirm: false,
      confirmLabel: '✅ 確認建造',
      showReset: false,
      showNudge: false,
    };
  }

  const check = checkPlacement(
    state,
    toolMode.buildingType,
    preview.buildingAnchor.x,
    preview.buildingAnchor.y
  );
  return {
    text: check.ok
      ? `${def.icon} ${def.name} 可建造`
      : `${def.icon} ${check.reason ?? '地塊受阻'}`,
    canConfirm: check.ok,
    showConfirm: true,
    confirmLabel: '✅ 確認建造',
    showReset: false,
    showNudge: true,
  };
}
