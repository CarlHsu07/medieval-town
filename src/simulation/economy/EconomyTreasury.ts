import { GameState } from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { canStoreResource, getGoldCapacity, getStoragePoolBreakdown } from '../BuildingSystem';
import { BUILDINGS } from '../ResourceDef';
import { SOLDIER_SPECS } from '../../data/buildings/military';
import { COIN_RECAST_COST } from './EconomyWeatherAndTax';
import { recalculateTargetHappiness } from './EconomyMorale';
import { getCharterSoldierSalaryMult } from '../CharterSystem';

export function hasActiveExchequer(state: GameState): boolean {
  if ((state.economy.unpaidSalaryDays ?? 0) > 0) return false;
  return state.buildings.some(
    (b) =>
      b.type === 'exchequer' &&
      b.isConstructed &&
      !b.isDamaged &&
      !b.isOnFire &&
      b.assignedWorkerIds.length > 0 &&
      (b.targetWorkers ?? 1) > 0
  );
}

export function hasActiveTreasuryVault(state: GameState): boolean {
  return state.buildings.some(
    (b) => b.type === 'treasury_vault' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
}

export function getEffectiveInflationMult(state: GameState): number {
  const inf = Math.max(0, state.economy.inflationPct ?? 0);
  const mitigated = hasActiveExchequer(state) ? inf * 0.5 : inf;
  return 1 + mitigated / 100;
}

export interface DailySalaryLine {
  buildingId: string;
  type: keyof typeof BUILDINGS;
  name: string;
  icon: string;
  staffedWorkers: number;
  dailyPerWorker: number;
  subtotal: number;
}

export interface DailySalarySummary {
  totalDailySalary: number;
  staffedCount: number;
  lines: DailySalaryLine[];
}

export function computeDailySalariesSummary(state: GameState): DailySalarySummary {
  const lines: DailySalaryLine[] = [];
  let totalDailySalary = 0;
  let staffedCount = 0;

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const def = BUILDINGS[b.type];
    if (!def.dailySalaryPerWorker) continue;
    const staffed = Math.min(b.assignedWorkerIds.length, b.targetWorkers ?? def.workersNeeded);
    if (staffed <= 0) continue;
    const dailyPerWorker = def.dailySalaryPerWorker + Math.max(0, (b.level ?? 1) - 1);
    const subtotal = staffed * dailyPerWorker;
    totalDailySalary += subtotal;
    staffedCount += staffed;
    lines.push({
      buildingId: b.id,
      type: b.type,
      name: def.name,
      icon: def.icon,
      staffedWorkers: staffed,
      dailyPerWorker,
      subtotal,
    });
  }

  const soldiers = state.defense?.soldiers ?? [];
  if (soldiers.length > 0) {
    let rawSoldierPay = 0;
    for (const s of soldiers) {
      rawSoldierPay += SOLDIER_SPECS[s.soldierClass].dailySalary;
    }
    const soldierPay = Math.max(
      1,
      Math.round(rawSoldierPay * getCharterSoldierSalaryMult(state))
    );
    totalDailySalary += soldierPay;
    staffedCount += soldiers.length;
    lines.push({
      buildingId: 'defense_soldiers',
      type: 'barracks',
      name:
        getCharterSoldierSalaryMult(state) < 1
          ? '駐防軍餉（常備軍制 -15%）'
          : '駐防軍餉（兵營／哨塔）',
      icon: '🛡️',
      staffedWorkers: soldiers.length,
      dailyPerWorker: Math.round((soldierPay / soldiers.length) * 10) / 10,
      subtotal: soldierPay,
    });
  }

  return { totalDailySalary, staffedCount, lines };
}

export function getTownHallTaxMult(state: GameState): number {
  if ((state.economy.unpaidSalaryDays ?? 0) > 0) return 1.0;
  const hall = state.buildings.find(
    (b) => b.type === 'town_hall' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
  if (!hall) return 1.0;
  const def = BUILDINGS.town_hall;
  const staffed = Math.min(hall.assignedWorkerIds.length, hall.targetWorkers ?? def.workersNeeded);
  const ratio = Math.min(1, staffed / Math.max(1, def.workersNeeded));
  return 1 + 0.25 * ratio;
}

export function setRecastBatchCount(state: GameState, bus: EventBus, count: number): void {
  state.economy.recastBatchCount = Math.max(1, Math.min(20, Math.round(count)));
  bus.emit('hud:update');
}

export function getGoldBarAvailableSpace(state: GameState): number {
  const capPerRes = Math.min(
    Math.max(80, Math.floor(getStoragePoolBreakdown(state).totalCap * 0.35)),
    state.resourceCaps?.gold_bar ?? Infinity
  );
  const roomByRes = Math.max(0, capPerRes - (state.resources.gold_bar ?? 0));
  const pools = getStoragePoolBreakdown(state);
  const roomByVault =
    Math.max(0, pools.metal.cap - pools.metal.used) +
    Math.max(0, pools.general.cap - pools.general.used);
  return Math.max(0, Math.min(roomByRes, roomByVault));
}

export function recastGoldToBar(
  state: GameState,
  bus: EventBus,
  count = 1
): boolean {
  const bars = Math.max(1, Math.floor(count));
  if (!hasActiveExchequer(state)) {
    bus.emit('log:message', {
      message: '🏛️ 須有「度支財政署」竣工並指派支薪官員駐守，方能授權回收金幣重鑄金條！',
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
    return false;
  }
  if (!hasActiveTreasuryVault(state)) {
    bus.emit('log:message', {
      message: '🏦 須有已竣工且正常運作的「皇家金庫」方能安全鑄儲實體金條！',
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
    return false;
  }
  const costGold = COIN_RECAST_COST * bars;
  if (state.resources.gold < costGold) {
    bus.emit('log:message', {
      message: `💰 金幣不足（重鑄 ${bars} 根金條需 ${costGold} 💰）`,
      category: 'alert',
    });
    return false;
  }
  if (!canStoreResource(state, 'gold_bar') || getGoldBarAvailableSpace(state) < bars) {
    bus.emit('log:message', {
      message: '🏦 金庫與倉庫空間不足，無法存入全部新鑄金條！',
      category: 'alert',
    });
    return false;
  }

  state.resources.gold -= costGold;
  state.resources.gold_bar = (state.resources.gold_bar ?? 0) + bars;
  state.economy.inflationPct = Math.max(0, (state.economy.inflationPct ?? 0) - 6 * bars);
  recalculateTargetHappiness(state);

  bus.emit('log:message', {
    message: `🔥 度支財政署已完成重鑄：回收 ${costGold}💰 鑄成 ${bars} 🟨金條，通貨膨脹率降至 ${Math.round(state.economy.inflationPct)}%`,
    category: 'economy',
  });
  bus.emit('sound:play', 'coin');
  bus.emit('hud:update');
  return true;
}

export function recastExcessGoldOneShot(
  state: GameState,
  bus: EventBus,
  keepRatioPct = 0.7
): number {
  if (!hasActiveExchequer(state) || !hasActiveTreasuryVault(state)) {
    recastGoldToBar(state, bus, 1);
    return 0;
  }
  const goldCap = getGoldCapacity(state);
  const keepGold = Math.floor(goldCap * Math.max(0.2, Math.min(0.95, keepRatioPct)));
  const excess = Math.floor(state.resources.gold - keepGold);
  const desiredBars = Math.floor(excess / COIN_RECAST_COST);
  if (desiredBars <= 0) {
    bus.emit('log:message', {
      message: `💰 目前金幣 (${Math.floor(state.resources.gold)}) 尚未超出 ${Math.round(keepRatioPct * 100)}% 水位 (${keepGold}💰)，無需單次回收`,
      category: 'info',
    });
    return 0;
  }
  const barsToCast = Math.min(desiredBars, getGoldBarAvailableSpace(state));
  if (barsToCast <= 0) {
    bus.emit('log:message', {
      message: '🏦 金庫與倉庫剩餘格數不足，無法進行單次超額回收！',
      category: 'alert',
    });
    return 0;
  }
  return recastGoldToBar(state, bus, barsToCast) ? barsToCast : 0;
}

export function tickInflationDaily(state: GameState, bus: EventBus): void {
  const pop = Math.max(1, state.townies.length);
  const builtCount = state.buildings.filter((b) => b.isConstructed).length;
  const idealGold = 450 + pop * 35 + builtCount * 12;
  const curGold = state.resources.gold;
  const goldCap = getGoldCapacity(state);
  const exchequerOk = hasActiveExchequer(state);
  let inf = state.economy.inflationPct ?? 0;

  if (curGold > idealGold * 1.4 || curGold >= goldCap * 0.92) {
    const excessRatio = (curGold - idealGold) / Math.max(1, idealGold);
    const delta = Math.min(4, Math.max(0.8, excessRatio * 1.5)) * (exchequerOk ? 0.5 : 1.0);
    inf = Math.min(exchequerOk ? 35 : 60, inf + delta);
  } else {
    const cool = exchequerOk ? 2.5 : 1.2;
    inf = Math.max(0, inf - cool);
  }
  state.economy.inflationPct = Math.round(inf * 10) / 10;

  // Auto-recast threshold when exchequer & vault are operational
  const threshold = state.economy.autoRecastThresholdPct ?? 0;
  if (
    threshold > 0 &&
    exchequerOk &&
    hasActiveTreasuryVault(state) &&
    curGold >= Math.max(COIN_RECAST_COST, goldCap * (threshold / 100)) &&
    canStoreResource(state, 'gold_bar')
  ) {
    const desiredBatch = Math.max(1, Math.min(20, Math.floor(state.economy.recastBatchCount ?? 1)));
    const affordableBars = Math.floor(curGold / COIN_RECAST_COST);
    const spaceBars = getGoldBarAvailableSpace(state);
    const actualBars = Math.min(desiredBatch, affordableBars, spaceBars);
    if (actualBars > 0) {
      recastGoldToBar(state, bus, actualBars);
    }
  }
}

