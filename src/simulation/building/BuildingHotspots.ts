import {
  BuildingInstance,
  BuildingType,
  GameState,
  isWallBuildingType,
  ResourceType,
} from '../../core/types';
import { BUILDINGS } from '../ResourceDef';
import { getActiveRecipe } from './BuildingRecipesAndStorage';
import { isRoadBuildingType, hasAllSiteMaterials } from './BuildingPlacement';

export type HotspotKind =
  | 'fire'
  | 'damaged'
  | 'aging'
  | 'blocked_carrier'
  | 'missing_input'
  | 'output_full'
  | 'unreachable';

export interface BuildingHotspot {
  buildingId: string;
  type: BuildingType;
  name: string;
  icon: string;
  gx: number;
  gy: number;
  kind: HotspotKind;
  priority: number;
  detail: string;
}

export function scanBuildingHotspots(state: GameState): BuildingHotspot[] {
  const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
  const freeCarriers = workers.filter((t) => t.workBuildingId === null).length;
  const list: BuildingHotspot[] = [];

  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    const gx = b.x + b.width * 0.5;
    const gy = b.y + b.height * 0.5;
    const base = { buildingId: b.id, type: b.type, name: def.name, icon: def.icon, gx, gy };

    if (b.isOnFire) {
      list.push({ ...base, kind: 'fire', priority: 1, detail: '🔥 失火中！急需滅火' });
      continue;
    }
    if (b.isDamaged) {
      list.push({ ...base, kind: 'damaged', priority: 2, detail: '🛠️ 受損停工（待修繕）' });
      continue;
    }
    if (
      b.isConstructed &&
      isWallBuildingType(b.type) &&
      typeof b.wallMaxHp === 'number' &&
      b.wallMaxHp > 0 &&
      (b.wallHp ?? b.wallMaxHp) < b.wallMaxHp * 0.75
    ) {
      list.push({
        ...base,
        kind: 'damaged',
        priority: 2,
        detail: `🧱 防線受損（${Math.round(b.wallHp ?? 0)}/${b.wallMaxHp} HP）`,
      });
      continue;
    }
    if (
      b.isConstructed &&
      !isRoadBuildingType(b.type) &&
      !def.isDecor &&
      (b.condition ?? 100) < 45
    ) {
      list.push({
        ...base,
        kind: 'aging',
        priority: 3,
        detail: `🏚️ 耐久度 ${Math.round(b.condition ?? 100)}%（年久失修）`,
      });
      continue;
    }
    if (b.isConstructed && (b.pestDaysLeft ?? 0) > 0) {
      list.push({
        ...base,
        kind: 'aging',
        priority: 3,
        detail: `🐛 農田發生病蟲害（剩 ${b.pestDaysLeft} 天 · 可用藥草驅蟲）`,
      });
      continue;
    }
    if (
      (!b.isConstructed || b.isUpgrading) &&
      !hasAllSiteMaterials(b) &&
      freeCarriers === 0 &&
      (!b.isConstructed || b.assignedWorkerIds.length === 0)
    ) {
      list.push({
        ...base,
        kind: 'blocked_carrier',
        priority: 4,
        detail: '📦 待運建材卡關（無自由搬運工）',
      });
      continue;
    }
    if (
      b.isConstructed &&
      (b.type === 'watchtower' || b.type === 'border_outpost') &&
      b.garrisonMode !== 'paused' &&
      (b.assignedSoldierIds?.length ?? 0) === 0 &&
      !state.defense?.peaceMode
    ) {
      list.push({
        ...base,
        kind: 'missing_input',
        priority: 5,
        detail:
          b.type === 'border_outpost'
            ? '🚩 邊境哨站尚無駐軍（請至兵營訓練士兵）'
            : '🗼 哨塔尚無駐軍（請至兵營訓練士兵）',
      });
      continue;
    }
    if (b.unreachableCooldown > 0) {
      list.push({ ...base, kind: 'unreachable', priority: 5, detail: '🚫 無法抵達（請檢查道路）' });
      continue;
    }
    if (b.isConstructed && b.statusText.includes('枯竭')) {
      list.push({ ...base, kind: 'missing_input', priority: 5, detail: b.statusText });
      continue;
    }
    if (b.isConstructed && (b.statusText.includes('等待原料') || b.statusText.includes('缺'))) {
      list.push({ ...base, kind: 'missing_input', priority: 6, detail: b.statusText });
      continue;
    }
    if (b.isConstructed && b.statusText.includes('已滿')) {
      list.push({ ...base, kind: 'output_full', priority: 7, detail: b.statusText });
    }
  }

  list.sort((a, b) => a.priority - b.priority);
  return list;
}

/**
 * Automatically rotates seasonal entertainment & festival venues (and tavern side-dish pairings)
 * cleanly by season when season transitions or when the active recipe lacks ingredients while another is stocked.
 */
export function syncSeasonalFestivalRotation(
  state: GameState,
  forceSeasonAlign = false
): void {
  const hasStock = (r: ResourceType, amt: number, b: BuildingInstance) =>
    (state.resources[r] ?? 0) + (b.inputBuffer[r] ?? 0) >= amt;

  const currentReady = (b: BuildingInstance): boolean => {
    const rec = getActiveRecipe(b);
    if (!rec) return true;
    if (rec.inputs && rec.inputs.length > 0) {
      return rec.inputs.every((ing) => hasStock(ing.resource, ing.amount, b));
    }
    if (rec.input) {
      if (hasStock(rec.input.resource, rec.input.amount, b)) return true;
      if (rec.altInput && hasStock(rec.altInput.resource, rec.altInput.amount, b)) return true;
      return false;
    }
    return true;
  };

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const prevId = b.selectedRecipeId;
    if (b.type === 'arena') {
      const joustOk =
        hasStock('sword', 1, b) && hasStock('armor', 1, b) && hasStock('ale', 1, b);
      const archeryOk = hasStock('arrows', 3, b) && hasStock('sausage', 1, b);
      if (forceSeasonAlign) {
        b.selectedRecipeId =
          state.season === 'summer'
            ? joustOk || !archeryOk
              ? 'arena_joust'
              : 'arena_archery'
            : archeryOk || !joustOk
              ? 'arena_archery'
              : 'arena_joust';
      } else if (!currentReady(b)) {
        if (b.selectedRecipeId === 'arena_joust' && archeryOk) b.selectedRecipeId = 'arena_archery';
        else if (b.selectedRecipeId === 'arena_archery' && joustOk) b.selectedRecipeId = 'arena_joust';
      }
    } else if (b.type === 'grand_plaza') {
      const feastOk =
        hasStock('bread', 2, b) && hasStock('ale', 1, b) && hasStock('pottery', 1, b);
      const galaOk =
        hasStock('sausage', 2, b) && hasStock('clothes', 1, b) && hasStock('jewelry', 1, b);
      if (forceSeasonAlign) {
        b.selectedRecipeId =
          state.season === 'winter' || state.season === 'spring'
            ? galaOk || !feastOk
              ? 'plaza_gala'
              : 'plaza_feast'
            : feastOk || !galaOk
              ? 'plaza_feast'
              : 'plaza_gala';
      } else if (!currentReady(b)) {
        if (b.selectedRecipeId === 'plaza_feast' && galaOk) b.selectedRecipeId = 'plaza_gala';
        else if (b.selectedRecipeId === 'plaza_gala' && feastOk) b.selectedRecipeId = 'plaza_feast';
      }
    } else if (b.type === 'tavern') {
      const sausOk = hasStock('ale', 1, b) && hasStock('sausage', 1, b);
      const curedOk = hasStock('ale', 1, b) && hasStock('cured_meat', 1, b);
      const aleOrWheatOk = hasStock('ale', 1, b) || hasStock('wheat', 1, b);
      if (forceSeasonAlign || !currentReady(b)) {
        b.selectedRecipeId = sausOk
          ? 'tavern_sausage'
          : curedOk
            ? 'tavern_cured_meat'
            : aleOrWheatOk
              ? 'tavern_ale'
              : b.selectedRecipeId ?? 'tavern_ale';
      }
    } else if (b.type === 'bathhouse') {
      const soapOk =
        hasStock('soap', 1, b) && (hasStock('charcoal', 1, b) || hasStock('log', 2, b));
      const basicOk = hasStock('log', 2, b);
      if (forceSeasonAlign || !currentReady(b)) {
        b.selectedRecipeId = soapOk
          ? 'bath_soap'
          : basicOk
            ? 'bath_basic'
            : b.selectedRecipeId ?? 'bath_soap';
      }
    }
    if (b.selectedRecipeId && b.selectedRecipeId !== prevId && b.slotRecipes) {
      b.slotRecipes = b.slotRecipes.map(() => b.selectedRecipeId!);
    }
  }
}
