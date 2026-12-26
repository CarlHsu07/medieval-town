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
        text: `${def.name}：按住拖曳拉線，或點起點與終點（右鍵/雙指移圖）`,
        canConfirm: false,
        showConfirm: false,
        confirmLabel: isWall ? '✅ 確認築牆' : '✅ 確認鋪設',
        showReset: false,
        showNudge: false,
      };
    }
    const plan = preview.roadPlan;
    if (!plan || !plan.reachable) {
      return {
        text: `${def.name}：起訖點間有障礙無法連通`,
        canConfirm: false,
        showConfirm: true,
        confirmLabel: isWall ? '✅ 確認築牆' : '✅ 確認鋪設',
        showReset: true,
        showNudge: true,
      };
    }
    if (plan.newTiles.length === 0) {
      return {
        text: `${def.name}：此線段皆已建造完成`,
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
    const costParts: string[] = [];
    if (plan.totalCost > 0) costParts.push(`金${plan.totalCost}`);
    if (plan.logCost > 0) costParts.push(`木${plan.logCost}`);
    if (plan.stoneCost > 0) costParts.push(`石${plan.stoneCost}`);
    const costText = costParts.join(' ') || '免費';
    const bridgeName = toolMode.buildingType === 'cobble_road' ? '石橋' : '木橋';
    const bridgeTag = !isWall && plan.bridgeCount > 0 ? ` 含${plan.bridgeCount}${bridgeName}` : '';
    const stepHint = !preview.roadEnd ? '（可點終點延伸或直接鋪設）' : '';
    return {
      text: affordable
        ? `${def.name} ${plan.newTiles.length} 格${bridgeTag} · ${costText}${stepHint}`
        : `${def.name} 資源不足${bridgeTag}（需 ${costText}）`,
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
      text: `${def.name}（${def.width}×${def.height}）：點地圖選址，再點同處或按確認建造`,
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
      ? `${def.name} 可建造（點同處或按確認）`
      : `${def.name}：${check.reason ?? '地塊受阻'}`,
    canConfirm: check.ok,
    showConfirm: true,
    confirmLabel: '✅ 確認建造',
    showReset: false,
    showNudge: true,
  };
}

export interface QuickConfirmViewport {
  viewportW: number;
  viewportH: number;
  worldToScreen: (wx: number, wy: number) => { x: number; y: number };
}

export function createMapQuickConfirmUpdater(
  gridCenterToWorldFn: (gx: number, gy: number) => { x: number; y: number }
): (
  isPlaying: boolean,
  state: GameState,
  toolMode: ToolMode,
  preview: BuildPreviewState,
  viewport: QuickConfirmViewport
) => void {
  const quickConfirmEl = document.getElementById('map-quick-confirm');
  const quickOkBtn = document.getElementById('btn-map-quick-ok') as HTMLButtonElement | null;
  let lastVisible = false;
  let lastX = -9999;
  let lastY = -9999;
  let lastLabel = '';
  let lastDisabled = false;

  return (isPlaying, state, toolMode, preview, viewport) => {
    if (!quickConfirmEl || !quickOkBtn) return;
    let anchorGrid: { x: number; y: number } | null = null;
    let show = false;
    let canOk = false;
    let label = '✓ 鋪設';

    if (isPlaying && toolMode.kind === 'build') {
      if (isLineDragBuildingType(toolMode.buildingType)) {
        const pt = preview.roadEnd ?? preview.roadStart;
        if (pt && preview.roadPlan) {
          anchorGrid = pt;
          show = true;
          const banner = computeBuildBannerState(state, toolMode, preview);
          canOk = banner.canConfirm;
          label = isWallLineBuildingType(toolMode.buildingType)
            ? `✓ 築牆 (${preview.roadPlan.newTiles.length})`
            : `✓ 鋪設 (${preview.roadPlan.newTiles.length})`;
        }
      } else if (preview.buildingAnchor) {
        const def = BUILDINGS[toolMode.buildingType];
        anchorGrid = {
          x: preview.buildingAnchor.x + (def.width - 1) * 0.5,
          y: preview.buildingAnchor.y + (def.height - 1) * 0.5,
        };
        show = true;
        const banner = computeBuildBannerState(state, toolMode, preview);
        canOk = banner.canConfirm;
        label = '✓ 建造';
      }
    }

    if (!show || !anchorGrid) {
      if (lastVisible) {
        quickConfirmEl.classList.add('hidden');
        lastVisible = false;
      }
      return;
    }

    if (!lastVisible) {
      quickConfirmEl.classList.remove('hidden');
      lastVisible = true;
    }
    if (lastLabel !== label) {
      quickOkBtn.textContent = label;
      lastLabel = label;
    }
    if (lastDisabled !== !canOk) {
      quickOkBtn.disabled = !canOk;
      lastDisabled = !canOk;
    }

    const wPt = gridCenterToWorldFn(anchorGrid.x, anchorGrid.y);
    const sPt = viewport.worldToScreen(wPt.x, wPt.y);
    const px = Math.round(Math.max(76, Math.min(viewport.viewportW - 76, sPt.x)));
    const py = Math.round(Math.max(88, Math.min(viewport.viewportH - 134, sPt.y + 42)));
    if (px !== lastX || py !== lastY) {
      quickConfirmEl.style.transform = `translate3d(${px}px, ${py}px, 0) translateX(-50%)`;
      lastX = px;
      lastY = py;
    }
  };
}
