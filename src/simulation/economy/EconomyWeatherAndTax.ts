import {
  GameState,
  ResourceType,
  TAX_LEVELS,
  TaxLevelConfig,
  TaxLevelId,
  WeatherType,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { BUILDINGS } from '../ResourceDef';

export const BASE_TAX_PER_RESIDENT = 3;
export const COIN_RECAST_COST = 80;

/**
 * Perishable-first consumption order shared by TownieTasks pre-deduction and TownieLifeHandlers fallback.
 */
export const FOOD_EAT_ORDER: readonly ResourceType[] = [
  'milk',
  'grapes',
  'raw_meat',
  'fish',
  'grape_juice',
  'bread',
  'sausage',
  'cheese',
  'cured_meat',
  'smoked_fish',
  'honey',
] as const;

export const FOOD_RESOURCE_KEYS: readonly ResourceType[] = FOOD_EAT_ORDER;

export function getTotalFoodCount(state: GameState): number {
  let total = 0;
  for (const key of FOOD_RESOURCE_KEYS) {
    total += state.resources[key] ?? 0;
  }
  return total;
}

export function getSafePantryBuffer(pop: number): number {
  return Math.max(12, Math.ceil(Math.max(1, pop) * 0.6));
}

export interface WeatherInfo {
  id: WeatherType;
  icon: string;
  name: string;
  desc: string;
  cropSpeedMult: number;
  fireRiskMult: number;
}

export function getWeatherInfo(weather?: WeatherType): WeatherInfo {
  if (weather === 'rain') {
    return {
      id: 'rain',
      icon: '🌧️',
      name: '細雨潤土',
      desc: '雨水滋潤作物產速 +20%，火災風險 -45%',
      cropSpeedMult: 1.2,
      fireRiskMult: 0.55,
    };
  }
  if (weather === 'drought') {
    return {
      id: 'drought',
      icon: '🏜️',
      name: '乾燥少雨',
      desc: '作物缺水產速 0.72×（附近 6 格有水井抗旱 0.92×），火災風險 +35%',
      cropSpeedMult: 0.72,
      fireRiskMult: 1.35,
    };
  }
  return {
    id: 'clear',
    icon: '🌤️',
    name: '晴朗和煦',
    desc: '氣候穩定，作物正常生長',
    cropSpeedMult: 1.0,
    fireRiskMult: 1.0,
  };
}

export function tickWeatherDaily(state: GameState, bus: EventBus): void {
  const s = state.season ?? 'spring';
  if (s === 'winter') {
    state.weather = 'clear';
    state.weatherRainStreak = 0;
  } else {
    const roll = Math.random();
    let next: WeatherType = 'clear';
    if (s === 'spring') {
      next = roll < 0.45 ? 'rain' : 'clear';
    } else if (s === 'summer') {
      next = roll < 0.2 ? 'rain' : roll < 0.4 ? 'drought' : 'clear';
    } else {
      next = roll < 0.35 ? 'rain' : roll < 0.45 ? 'drought' : 'clear';
    }
    state.weather = next;
    state.weatherRainStreak = next === 'rain' ? (state.weatherRainStreak ?? 0) + 1 : 0;
  }

  // Soil recovery & pest evolution on crop buildings
  const apiaries = state.buildings.filter(
    (b) => b.type === 'apiary' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
  for (const b of state.buildings) {
    if (!b.isConstructed) continue;
    if (b.type !== 'farm' && b.type !== 'vineyard' && b.type !== 'herb_garden') continue;

    b.soilFertility ??= 80;
    if (s === 'winter') {
      // Winter fallow natural recovery
      b.soilFertility = Math.min(100, b.soilFertility + 4);
      b.pestDaysLeft = 0;
      continue;
    }

    if ((b.pestDaysLeft ?? 0) > 0) {
      b.pestDaysLeft = Math.max(0, (b.pestDaysLeft ?? 0) - 1);
    } else if (!b.isDamaged && !b.isOnFire && (b.targetWorkers ?? 1) > 0) {
      const nearApiary = apiaries.some((a) => Math.hypot(a.x - b.x, a.y - b.y) <= 6.5);
      let pestChance = 0.04;
      if ((state.weatherRainStreak ?? 0) >= 2) pestChance += 0.04;
      if (b.soilFertility < 50) pestChance += 0.04;
      if (nearApiary) pestChance *= 0.45;
      if (Math.random() < pestChance) {
        b.pestDaysLeft = 2;
        bus.emit('log:message', {
          message: `🐛 「${BUILDINGS[b.type].name}」發生病蟲害（產量減半，可點選地塊以藥草驅蟲）`,
          category: 'alert',
          gx: b.x + b.width * 0.5,
          gy: b.y + b.height * 0.5,
        });
      }
    }
  }
}

export function getToolsEfficiencyInfo(state: GameState): {
  mult: number;
  activeSites: number;
  stock: number;
  label: string;
} {
  let activeSites = 0;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const def = BUILDINGS[b.type];
    if (def.workersNeeded <= 0 || (b.targetWorkers ?? def.workersNeeded) <= 0) continue;
    if (
      b.type === 'fire_tower' ||
      b.type === 'trading_post' ||
      b.type === 'river_dock' ||
      b.type === 'infirmary' ||
      b.type === 'tavern' ||
      b.type === 'bathhouse' ||
      b.type === 'exchequer' ||
      b.type === 'grand_plaza' ||
      b.type === 'arena' ||
      b.type === 'cathedral' ||
      b.type === 'town_hall' ||
      b.type === 'church' ||
      b.type === 'herbary' ||
      b.type === 'barracks' ||
      b.type === 'watchtower'
    ) {
      continue;
    }
    if (
      (b.type === 'farm' ||
        b.type === 'herb_garden' ||
        b.type === 'vineyard' ||
        b.type === 'apiary') &&
      state.season === 'winter'
    ) {
      continue;
    }
    activeSites += 1;
  }

  const stock = state.resources.tools ?? 0;
  const requiredForFull = Math.max(2, activeSites);
  if (stock <= 0) {
    return { mult: 1.0, activeSites, stock, label: '無工具 (1.00×)' };
  }
  if (stock >= requiredForFull) {
    return { mult: 1.15, activeSites, stock, label: '工具充足 (+15%)' };
  }
  return { mult: 1.07, activeSites, stock, label: '部分配給 (+7%)' };
}

export function getTaxConfig(id: TaxLevelId): TaxLevelConfig {
  return TAX_LEVELS.find((t) => t.id === id) ?? TAX_LEVELS[2];
}

const TAX_LEVEL_PCT_MAP: Record<TaxLevelId, number> = {
  very_low: 50,
  low: 75,
  normal: 100,
  high: 130,
  very_high: 160,
};

export function getEffectiveTaxRatePct(state: GameState): number {
  if (typeof state.economy.taxRatePct === 'number' && Number.isFinite(state.economy.taxRatePct)) {
    return Math.max(0, Math.min(180, Math.round(state.economy.taxRatePct)));
  }
  return TAX_LEVEL_PCT_MAP[state.economy.taxLevel] ?? 100;
}

export function getTaxHappinessDelta(taxRatePct: number): number {
  const p = Math.max(0, Math.min(180, Math.round(taxRatePct)));
  if (p === 0) return 24;
  if (p <= 100) {
    return Math.round(((100 - p) / 100) * 24);
  }
  return -Math.round(Math.pow((p - 100) / 10, 1.32) * 2.1);
}

export function getTaxRateLabel(taxRatePct: number): string {
  if (taxRatePct === 0) return '0% 免稅施仁';
  if (taxRatePct <= 60) return `${taxRatePct}% 輕徭薄賦`;
  if (taxRatePct <= 100) return `${taxRatePct}% 標準稅制`;
  if (taxRatePct <= 140) return `${taxRatePct}% 偏高稅負`;
  return `${taxRatePct}% 苛捐重稅`;
}

export function applyTaxRatePct(state: GameState, pct: number): void {
  const clamped = Math.max(0, Math.min(180, Math.round(pct / 5) * 5));
  state.economy.taxRatePct = clamped;
  if (clamped <= 55) state.economy.taxLevel = 'very_low';
  else if (clamped <= 85) state.economy.taxLevel = 'low';
  else if (clamped <= 115) state.economy.taxLevel = 'normal';
  else if (clamped <= 145) state.economy.taxLevel = 'high';
  else state.economy.taxLevel = 'very_high';
}

export function applyTaxLevel(state: GameState, id: TaxLevelId): void {
  state.economy.taxLevel = id;
  state.economy.taxRatePct = TAX_LEVEL_PCT_MAP[id] ?? 100;
}

export function getProductivityMultiplier(state: GameState): number {
  const h = state.economy.happiness;
  if (h >= 80) return 1.15;
  if (h < 30) return 0.65;
  return 1.0;
}

