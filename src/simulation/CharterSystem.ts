import {
  CharterId,
  CharterState,
  DecreeId,
  GameState,
  isWallBuildingType,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import {
  CHARTERS,
  CHARTER_LIST,
  DECREES,
  DECREE_COOLDOWN_DAYS,
  DECREE_LIST,
  DecreeDef,
} from '../data/charters';
import { BUILDINGS } from './ResourceDef';

export { CHARTERS, CHARTER_LIST, DECREES, DECREE_COOLDOWN_DAYS, DECREE_LIST };

const VALID_CHARTER_IDS = new Set<string>(CHARTER_LIST);
const VALID_DECREE_IDS = new Set<string>(DECREE_LIST);

export function createDefaultCharterState(): CharterState {
  return {
    unlockedIds: [],
    activeDecreeId: null,
    decreeCooldownDays: 0,
  };
}

export function ensureCharterState(state: GameState): CharterState {
  if (!state.charters) {
    state.charters = createDefaultCharterState();
  }
  state.charters.unlockedIds = Array.isArray(state.charters.unlockedIds)
    ? Array.from(
        new Set(
          state.charters.unlockedIds.filter(
            (id): id is CharterId => typeof id === 'string' && VALID_CHARTER_IDS.has(id)
          )
        )
      )
    : [];
  if (
    state.charters.activeDecreeId !== null &&
    state.charters.activeDecreeId !== undefined &&
    !VALID_DECREE_IDS.has(state.charters.activeDecreeId)
  ) {
    state.charters.activeDecreeId = null;
  }
  if (state.charters.activeDecreeId === undefined) {
    state.charters.activeDecreeId = null;
  }
  const cd = state.charters.decreeCooldownDays;
  state.charters.decreeCooldownDays =
    typeof cd === 'number' && Number.isFinite(cd) && cd > 0 ? Math.floor(cd) : 0;
  return state.charters;
}

export function hasCharter(state: GameState, id: CharterId): boolean {
  return Boolean(state.charters?.unlockedIds?.includes(id));
}

export function getActiveDecreeId(state: GameState): DecreeId | null {
  const id = state.charters?.activeDecreeId;
  return id && VALID_DECREE_IDS.has(id) ? id : null;
}

export function getActiveDecree(state: GameState): DecreeDef | null {
  const id = getActiveDecreeId(state);
  return id ? DECREES[id] : null;
}

export function getDecreeCooldownDays(state: GameState): number {
  const cd = state.charters?.decreeCooldownDays ?? 0;
  return Number.isFinite(cd) && cd > 0 ? Math.floor(cd) : 0;
}

export function getCharterWallHpMult(state?: GameState): number {
  return state && hasCharter(state, 'stone_masonry') ? 1.25 : 1.0;
}

export function getCharterWallRepairCostMult(state?: GameState): number {
  return state && hasCharter(state, 'stone_masonry') ? 0.8 : 1.0;
}

export function getCharterCropWearMult(state: GameState): number {
  return hasCharter(state, 'crop_rotation') ? 0.7 : 1.0;
}

export function getCharterCraftSpeedMult(state: GameState): number {
  return hasCharter(state, 'guild_charter') ? 1.12 : 1.0;
}

export function getCharterUpgradeDurationMult(state?: GameState): number {
  return state && hasCharter(state, 'master_builders') ? 0.8 : 1.0;
}

export function getCharterExpeditionCargoBonus(state: GameState): number {
  return hasCharter(state, 'royal_passport') ? 25 : 0;
}

export function getCharterExpeditionDays(state: GameState): number {
  return hasCharter(state, 'royal_passport') ? 1 : 2;
}

export function getCharterSanitationSickMult(state: GameState): number {
  return hasCharter(state, 'sanitation_act') ? 0.75 : 1.0;
}

export function getCharterBathCleanMult(state: GameState): number {
  return hasCharter(state, 'sanitation_act') ? 1.2 : 1.0;
}

export function getCharterSoldierSalaryMult(state: GameState): number {
  return hasCharter(state, 'standing_militia') ? 0.85 : 1.0;
}

export function shouldSkipSoldierRationToday(state: GameState): boolean {
  return hasCharter(state, 'standing_militia') && state.day > 0 && state.day % 7 === 0;
}

export function getCharterWishlistBonus(state: GameState): number {
  return hasCharter(state, 'double_courier') ? 2 : 0;
}

export function getCharterMerchantSellMult(state: GameState): number {
  return hasCharter(state, 'double_courier') ? 1.05 : 1.0;
}

export function getDecreeBuildSpeedMult(state: GameState): number {
  return getActiveDecreeId(state) === 'corvee_drive' ? 1.15 : 1.0;
}

export function getDecreeWorkSpeedMult(state: GameState): number {
  return getActiveDecreeId(state) === 'corvee_drive' ? 1.15 : 1.0;
}

export function getDecreeDefenseMult(state: GameState): number {
  return getActiveDecreeId(state) === 'martial_austerity' ? 1.15 : 1.0;
}

export function getDecreeTaxMult(state: GameState): number {
  return getActiveDecreeId(state) === 'martial_austerity' ? 0.9 : 1.0;
}

export function isReliefEdictFunded(state: GameState): boolean {
  if (getActiveDecreeId(state) !== 'relief_edict') return false;
  return !state.charters?.reliefSuspended;
}

export function getDecreeMoraleDelta(state: GameState): number {
  const id = getActiveDecreeId(state);
  if (id === 'relief_edict') {
    return isReliefEdictFunded(state) ? 6 : 0;
  }
  if (id === 'corvee_drive') {
    return -6;
  }
  return 0;
}

export function syncWallMaxHpWithCharter(state: GameState): void {
  const mult = getCharterWallHpMult(state);
  for (const b of state.buildings) {
    if (!isWallBuildingType(b.type)) continue;
    const baseHp = BUILDINGS[b.type].wallHp;
    if (!baseHp) continue;
    const nextMax = Math.round(baseHp * (1 + Math.max(0, (b.level ?? 1) - 1) * 0.5) * mult);
    const prevMax = b.wallMaxHp ?? baseHp;
    const curHp = b.wallHp ?? prevMax;
    const ratio = prevMax > 0 ? Math.min(1, Math.max(0, curHp / prevMax)) : 1;
    b.wallMaxHp = nextMax;
    b.wallHp = Math.min(nextMax, Math.max(curHp > 0 ? 1 : 0, Math.round(nextMax * ratio)));
  }
}

export interface CharterUnlockStatus {
  unlocked: boolean;
  canUnlock: boolean;
  goldOk: boolean;
  goldBarOk: boolean;
  missingReasons: string[];
}

export function checkCharterUnlockStatus(
  state: GameState,
  id: CharterId
): CharterUnlockStatus {
  const def = CHARTERS[id];
  if (hasCharter(state, id)) {
    return {
      unlocked: true,
      canUnlock: false,
      goldOk: true,
      goldBarOk: true,
      missingReasons: [],
    };
  }

  const missingReasons: string[] = [];
  const req = def.requires;
  const pop = state.townies.length;
  const built = state.buildings.filter((b) => b.isConstructed);

  if (req.minPop !== undefined && pop < req.minPop) {
    missingReasons.push(`人口需達 ${req.minPop}（目前 ${pop}）`);
  }
  if (req.minWalls !== undefined) {
    const walls = built.filter((b) => isWallBuildingType(b.type)).length;
    if (walls < req.minWalls) {
      missingReasons.push(`已竣工城牆／城門需 ≥ ${req.minWalls}（目前 ${walls}）`);
    }
  }
  if (req.minFarms !== undefined) {
    const farms = built.filter(
      (b) => b.type === 'farm' || b.type === 'vineyard' || b.type === 'herb_garden'
    ).length;
    if (farms < req.minFarms) {
      missingReasons.push(`農田／葡萄園／藥草園需 ≥ ${req.minFarms}（目前 ${farms}）`);
    }
  }
  if (req.minLv2Buildings !== undefined) {
    const lv2 = built.filter((b) => (b.level ?? 1) >= 2).length;
    if (lv2 < req.minLv2Buildings) {
      missingReasons.push(`Lv.2 以上建築需 ≥ ${req.minLv2Buildings}（目前 ${lv2}）`);
    }
  }
  if (req.requiresTradingPost) {
    const posts = built.filter((b) => b.type === 'trading_post' && !b.isDamaged);
    if (posts.length === 0) {
      missingReasons.push('須先建成「🐎 馬車驛站」');
    } else if (req.minTradingPostLevel !== undefined) {
      const maxLvl = Math.max(...posts.map((p) => p.level ?? 1));
      if (maxLvl < req.minTradingPostLevel) {
        missingReasons.push(`馬車驛站需升至 Lv.${req.minTradingPostLevel}（目前 Lv.${maxLvl}）`);
      }
    }
  }
  if (req.minTradeGold !== undefined) {
    const tradeGold = state.economy.totalTradeGold ?? 0;
    if (tradeGold < req.minTradeGold) {
      missingReasons.push(`累計貿易額需達 ${req.minTradeGold}（目前 ${Math.floor(tradeGold)}）`);
    }
  }
  if (req.requiresBathhouse) {
    const ok = built.some((b) => b.type === 'bathhouse' && !b.isDamaged);
    if (!ok) missingReasons.push('須先建成「🛁 公共澡堂」');
  }
  if (req.requiresBarracks) {
    const ok = built.some((b) => b.type === 'barracks' && !b.isDamaged);
    if (!ok) missingReasons.push('須先建成「⚔️ 兵營」');
  }
  if (req.minSoldiers !== undefined) {
    const soldiers = state.defense?.soldiers?.length ?? 0;
    if (soldiers < req.minSoldiers) {
      missingReasons.push(`駐防士兵需 ≥ ${req.minSoldiers}（目前 ${soldiers}）`);
    }
  }

  const goldOk = state.resources.gold >= def.goldCost;
  const goldBarOk = (state.resources.gold_bar ?? 0) >= def.goldBarCost;
  if (!goldOk) {
    missingReasons.push(`金幣不足（需 ${def.goldCost}💰，目前 ${Math.floor(state.resources.gold)}）`);
  }
  if (!goldBarOk) {
    missingReasons.push(`金條不足（需 ${def.goldBarCost}🟨，目前 ${state.resources.gold_bar ?? 0}）`);
  }

  return {
    unlocked: false,
    canUnlock: missingReasons.length === 0,
    goldOk,
    goldBarOk,
    missingReasons,
  };
}

export function unlockCharter(
  state: GameState,
  bus: EventBus,
  id: CharterId
): boolean {
  const charters = ensureCharterState(state);
  const status = checkCharterUnlockStatus(state, id);
  const def = CHARTERS[id];
  if (status.unlocked) return false;
  if (!status.canUnlock) {
    bus.emit('log:message', {
      message: `👑 無法頒布「${def.name}」：${status.missingReasons[0] ?? '條件未達成'}`,
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
    return false;
  }

  state.resources.gold = Math.max(0, state.resources.gold - def.goldCost);
  state.resources.gold_bar = Math.max(0, (state.resources.gold_bar ?? 0) - def.goldBarCost);
  charters.unlockedIds.push(id);

  if (id === 'stone_masonry') {
    syncWallMaxHpWithCharter(state);
  }

  bus.emit('sound:play', 'coin');
  bus.emit('log:message', {
    message: `👑 已頒布領主典章「${def.icon} ${def.name}」：${def.shortEffect}（-${def.goldCost}💰 / -${def.goldBarCost}🟨）`,
    category: 'economy',
  });
  bus.emit('hud:update');
  return true;
}

export function setActiveDecree(
  state: GameState,
  bus: EventBus,
  decreeId: DecreeId | null
): boolean {
  const charters = ensureCharterState(state);
  const curId = charters.activeDecreeId ?? null;
  if (curId === decreeId) return false;

  const cd = getDecreeCooldownDays(state);
  if (cd > 0) {
    bus.emit('log:message', {
      message: `📜 政令調整冷卻中（尚餘 ${cd} 天方可切換或撤銷）`,
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
    return false;
  }

  charters.activeDecreeId = decreeId;
  charters.decreeCooldownDays = DECREE_COOLDOWN_DAYS;
  charters.reliefSuspended = false;

  if (decreeId) {
    const def = DECREES[decreeId];
    bus.emit('log:message', {
      message: `📜 已頒行城鎮政令「${def.icon} ${def.name}」：${def.buffText}（${def.tradeoffText}）· ${DECREE_COOLDOWN_DAYS} 天冷卻`,
      category: 'economy',
    });
  } else {
    bus.emit('log:message', {
      message: `📜 已撤銷現行城鎮政令，進入 ${DECREE_COOLDOWN_DAYS} 天冷卻期`,
      category: 'info',
    });
  }

  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export function tickChartersDaily(state: GameState, bus: EventBus): void {
  const charters = ensureCharterState(state);
  if ((charters.decreeCooldownDays ?? 0) > 0) {
    charters.decreeCooldownDays = Math.max(0, (charters.decreeCooldownDays ?? 0) - 1);
  }

  if (charters.activeDecreeId === 'relief_edict') {
    const upkeep = DECREES.relief_edict.dailyGoldCost ?? 12;
    if (state.resources.gold >= upkeep) {
      state.resources.gold -= upkeep;
      charters.reliefSuspended = false;
      bus.emit('log:message', {
        message: `🕊️ 賑濟安民政令支出 -${upkeep}💰（民心 +6 維持中）`,
        category: 'economy',
      });
    } else {
      charters.reliefSuspended = true;
      bus.emit('log:message', {
        message: `⚠️ 國庫不足支付「賑濟安民」每日 ${upkeep}💰，今日加成暫停！`,
        category: 'alert',
      });
    }
  } else {
    charters.reliefSuspended = false;
  }
}
