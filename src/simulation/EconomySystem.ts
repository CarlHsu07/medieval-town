import {
  DAY_DURATION_SEC,
  GameState,
  TAX_LEVELS,
  TaxLevelConfig,
  TaxLevelId,
} from '../core/types';
import { EventBus } from '../core/EventBus';

const BASE_TAX_PER_RESIDENT = 3;

export function getTaxConfig(id: TaxLevelId): TaxLevelConfig {
  return TAX_LEVELS.find((t) => t.id === id) ?? TAX_LEVELS[2];
}

export function setTaxLevel(state: GameState, bus: EventBus, id: TaxLevelId): void {
  state.economy.taxLevel = id;
  recalculateTargetHappiness(state);
  bus.emit('hud:update');
}

export function getProductivityMultiplier(state: GameState): number {
  const h = state.economy.happiness;
  if (h >= 80) return 1.15;
  if (h < 30) return 0.65;
  return 1.0;
}

export function recalculateTargetHappiness(state: GameState): void {
  const taxCfg = getTaxConfig(state.economy.taxLevel);
  const raw = 50 + state.economy.foodSatisfaction + taxCfg.happinessDelta;
  state.economy.targetHappiness = Math.max(0, Math.min(100, Math.round(raw)));
}

/**
 * Advances game day clock, smooths happiness toward target, and runs automatic tax collection
 * at the end of every game day (Townsmen - A Kingdom Rebuilt style).
 */
export function tickEconomy(state: GameState, bus: EventBus, dt: number): void {
  // Smoothly evaluate food satisfaction from current bread stock + feeding ratio
  const pop = Math.max(1, state.townies.length);
  const breadRatio = Math.min(1, state.resources.bread / pop);
  const totalMeals = state.economy.fedCountThisDay + state.economy.hungryCountThisDay;
  const mealScore =
    totalMeals > 0
      ? (state.economy.fedCountThisDay / totalMeals) * 60 - 30
      : breadRatio * 50 - 20;

  state.economy.foodSatisfaction += (mealScore - state.economy.foodSatisfaction) * Math.min(1, dt * 0.4);
  recalculateTargetHappiness(state);

  // Smooth happiness toward target
  const diff = state.economy.targetHappiness - state.economy.happiness;
  state.economy.happiness += diff * Math.min(1, dt * 0.35);

  // Advance day progress
  state.dayProgress += dt / DAY_DURATION_SEC;
  if (state.dayProgress >= 1) {
    state.dayProgress -= 1;
    state.day += 1;

    const taxCfg = getTaxConfig(state.economy.taxLevel);
    let totalTax = 0;

    for (const b of state.buildings) {
      if (b.type !== 'townhouse') continue;
      const residents = state.townies.filter((t) => t.homeBuildingId === b.id).length;
      if (residents <= 0) continue;

      const houseTax = Math.max(1, Math.round(residents * BASE_TAX_PER_RESIDENT * taxCfg.multiplier));
      totalTax += houseTax;
      bus.emit('floating:spawn', {
        gx: b.x + b.width * 0.5,
        gy: b.y + b.height * 0.5,
        text: `+${houseTax}g`,
        color: '#fde047',
      });
    }

    state.resources.gold += totalTax;
    state.economy.lastDayTaxIncome = totalTax;

    if (totalTax > 0) {
      bus.emit('sound:play', 'coin');
      bus.emit('log:message', {
        message: `第 ${state.day} 天自動收稅入帳 +${totalTax} 金幣`,
        category: 'economy',
      });
    }

    if (state.economy.hungryCountThisDay > 0 && state.resources.bread === 0) {
      bus.emit('alert:critical', {
        message: '糧倉斷糧！居民吃不到麵包，滿意度正在下降',
      });
    } else if (state.economy.happiness < 30) {
      bus.emit('alert:critical', {
        message: `民心低迷 (${Math.round(state.economy.happiness)}%)，全鎮進入怠工狀態！請調降稅率或補充麵包`,
      });
    }

    state.economy.fedCountThisDay = 0;
    state.economy.hungryCountThisDay = 0;
    bus.emit('hud:update');
  }
}
