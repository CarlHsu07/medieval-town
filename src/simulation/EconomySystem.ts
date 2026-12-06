import {
  DAY_DURATION_SEC,
  GameState,
  isHousingBuildingType,
  MoraleBreakdownSnapshot,
  MoralePillarDetail,
  ResourceType,
  TAX_LEVELS,
  TaxLevelConfig,
  TaxLevelId,
  WeatherType,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import {
  addGoldCapped,
  canStoreResource,
  getAgeStageInfo,
  getGoldCapacity,
  getStoragePoolBreakdown,
  syncSeasonalFestivalRotation,
} from './BuildingSystem';
import { BUILDINGS, getResourceStoragePool, RESOURCES } from './ResourceDef';
import { getSeasonModifiers, syncSeasonState } from './SeasonSystem';
import { tickTradeDaily } from './TradeSystem';
import { tickAlmanacDaily, triggerSeasonalEvent } from './AlmanacSystem';
import { getDefenseSummary, tickDefenseDaily } from './DefenseSystem';
import { SOLDIER_SPECS } from '../data/buildings/military';

const BASE_TAX_PER_RESIDENT = 3;
export const COIN_RECAST_COST = 80;

export const FOOD_RESOURCE_KEYS: readonly ResourceType[] = [
  'bread',
  'fish',
  'raw_meat',
  'sausage',
  'cured_meat',
  'smoked_fish',
  'grapes',
  'grape_juice',
  'honey',
  'milk',
  'cheese',
] as const;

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
      b.type === 'infirmary' ||
      b.type === 'tavern' ||
      b.type === 'bathhouse' ||
      b.type === 'exchequer' ||
      b.type === 'grand_plaza' ||
      b.type === 'arena' ||
      b.type === 'cathedral'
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

export function setTaxRatePct(state: GameState, bus: EventBus, pct: number): void {
  const clamped = Math.max(0, Math.min(180, Math.round(pct / 5) * 5));
  state.economy.taxRatePct = clamped;
  if (clamped <= 55) state.economy.taxLevel = 'very_low';
  else if (clamped <= 85) state.economy.taxLevel = 'low';
  else if (clamped <= 115) state.economy.taxLevel = 'normal';
  else if (clamped <= 145) state.economy.taxLevel = 'high';
  else state.economy.taxLevel = 'very_high';

  recalculateTargetHappiness(state);
  bus.emit('hud:update');
}

export function setTaxLevel(state: GameState, bus: EventBus, id: TaxLevelId): void {
  state.economy.taxLevel = id;
  state.economy.taxRatePct = TAX_LEVEL_PCT_MAP[id] ?? 100;
  recalculateTargetHappiness(state);
  bus.emit('hud:update');
}

export function getProductivityMultiplier(state: GameState): number {
  const h = state.economy.happiness;
  if (h >= 80) return 1.15;
  if (h < 30) return 0.65;
  return 1.0;
}

export interface ServiceCategoryStatus {
  cap: number;
  ratio: number;
  crowded: boolean;
}

export interface ServiceCapacitySummary {
  pop: number;
  tavern: ServiceCategoryStatus;
  faith: ServiceCategoryStatus;
  festive: ServiceCategoryStatus;
  penalty: number;
}

export function getServiceCapacitySummary(state: GameState): ServiceCapacitySummary {
  const pop = Math.max(1, state.townies.length);
  let tavernCap = 0;
  let faithCap = 0;
  let festiveCap = 0;

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
    const def = BUILDINGS[b.type];
    if (!def.serviceCapacity) continue;
    const cap = Math.round(def.serviceCapacity * (1 + Math.max(0, (b.level ?? 1) - 1) * 0.6));
    if (b.type === 'tavern' || b.type === 'bathhouse') tavernCap += cap;
    else if (b.type === 'church' || b.type === 'cathedral') faithCap += cap;
    else if (b.type === 'festival_pillar' || b.type === 'grand_plaza' || b.type === 'arena') {
      festiveCap += cap;
    }
  }

  const tRatio = Math.min(1, tavernCap / pop);
  const fRatio = Math.min(1, faithCap / pop);
  const eRatio = Math.min(1, festiveCap / pop);

  const tCrowded = tavernCap > 0 && pop >= 12 && tavernCap < pop * 0.5;
  const fCrowded = faithCap > 0 && pop >= 12 && faithCap < pop * 0.5;
  const eCrowded = festiveCap > 0 && pop >= 18 && festiveCap < pop * 0.5;

  let penalty = 0;
  if (tCrowded) penalty += tavernCap < pop * 0.3 ? 6 : 4;
  if (fCrowded) penalty += faithCap < pop * 0.3 ? 6 : 4;
  if (eCrowded) penalty += 4;
  penalty = Math.min(12, penalty);

  return {
    pop,
    tavern: { cap: tavernCap, ratio: tRatio, crowded: tCrowded },
    faith: { cap: faithCap, ratio: fRatio, crowded: fCrowded },
    festive: { cap: festiveCap, ratio: eRatio, crowded: eCrowded },
    penalty,
  };
}

export interface SanitationSummary {
  pop: number;
  pollutionLoad: number;
  cleaningCapacity: number;
  sanitationPct: number;
  compostCount: number;
  bathhouseCount: number;
  hasSoapBath: boolean;
  cobbleDrainBonus: number;
  sickRateMult: number;
  moodDelta: number;
}

export function computeSanitationSummary(state: GameState): SanitationSummary {
  const pop = Math.max(1, state.townies.length);
  let smellyIndustryLoad = 0;
  let compostClean = 0;
  let compostCount = 0;
  let bathClean = 0;
  let bathhouseCount = 0;
  let wellClean = 0;
  const hasSoap = (state.resources.soap ?? 0) > 0;

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
    const lvl = b.level ?? 1;
    if (b.type === 'pig_farm') smellyIndustryLoad += 6;
    else if (b.type === 'tannery') smellyIndustryLoad += 8;
    else if (b.type === 'compost_yard') {
      compostCount += 1;
      const workingWorkers = Math.min(b.assignedWorkerIds.length, b.targetWorkers ?? 1);
      if (workingWorkers > 0) {
        compostClean += 22 + Math.max(0, lvl - 1) * 12;
      }
    } else if (b.type === 'bathhouse') {
      bathhouseCount += 1;
      const workingWorkers = Math.min(b.assignedWorkerIds.length, b.targetWorkers ?? 1);
      if (workingWorkers > 0) {
        const soapIn = (b.inputBuffer.soap ?? 0) > 0 || hasSoap;
        bathClean += (soapIn ? 26 : 14) + Math.max(0, lvl - 1) * 8;
      }
    } else if (b.type === 'well') {
      wellClean += 6 + Math.max(0, lvl - 1) * 3;
    }
  }

  let cobbleCount = 0;
  let totalRoads = 0;
  for (const t of state.tiles) {
    if (t.roadTier === 2) cobbleCount += 1;
    if (t.hasRoad || (t.roadTier ?? 0) > 0) totalRoads += 1;
  }
  const cobbleDrainBonus =
    cobbleCount >= 4 ? Math.min(8, Math.round(2 + (cobbleCount / Math.max(1, totalRoads)) * 6)) : 0;

  const pollutionLoad = pop + smellyIndustryLoad;
  // Natural village absorption (12) keeps 12-person starter settlement clean while requiring sanitation as town grows
  const cleaningCapacity = 12 + compostClean + bathClean + wellClean + cobbleDrainBonus;
  const sanitationPct = Math.max(0, Math.min(100, Math.round((cleaningCapacity / Math.max(1, pollutionLoad)) * 100)));

  let sickRateMult = 1.0;
  let moodDelta = 0;
  if (sanitationPct >= 85 && bathhouseCount > 0 && hasSoap) {
    sickRateMult = 0.6;
    moodDelta = 3;
  } else if (sanitationPct >= 75) {
    sickRateMult = 0.9;
    moodDelta = 1;
  } else if (sanitationPct < 40) {
    sickRateMult = 3.0;
    moodDelta = -10;
  } else if (sanitationPct < 60) {
    sickRateMult = 2.0;
    moodDelta = -5;
  }

  state.economy.sanitationPct = sanitationPct;

  return {
    pop,
    pollutionLoad,
    cleaningCapacity,
    sanitationPct,
    compostCount,
    bathhouseCount,
    hasSoapBath: bathhouseCount > 0 && hasSoap,
    cobbleDrainBonus,
    sickRateMult,
    moodDelta,
  };
}

function sumDiminishingBuildingBonus(state: GameState, type: keyof typeof BUILDINGS): number {
  const def = BUILDINGS[type];
  const base = def.happinessBonus ?? 0;
  if (base <= 0) return 0;

  const operational = state.buildings
    .filter(
      (b) =>
        b.type === type &&
        b.isConstructed &&
        !b.isOnFire &&
        !b.isDamaged &&
        (def.workersNeeded <= 0 || (b.targetWorkers ?? def.workersNeeded) > 0)
    )
    .sort((a, b) => (b.level ?? 1) - (a.level ?? 1));
  if (operational.length === 0) return 0;

  let total = 0;
  operational.forEach((b, idx) => {
    const lvlMult = 1 + Math.max(0, (b.level ?? 1) - 1) * 0.4;
    const copyMult = idx === 0 ? 1.0 : idx === 1 ? 0.35 : 0;
    total += Math.round(base * lvlMult * copyMult);
  });

  const cap = def.happinessCap ?? Math.round(base * 1.5);
  return Math.min(cap, total);
}

export function computeAverageHouseLevel(state: GameState): number {
  const houses = state.buildings.filter((b) => isHousingBuildingType(b.type) && b.isConstructed);
  if (houses.length === 0) return 1.0;
  let weightedSum = 0;
  let totalRes = 0;
  for (const h of houses) {
    const res = state.townies.filter((t) => t.homeBuildingId === h.id).length;
    const w = Math.max(1, res);
    weightedSum += (h.level ?? 1) * w;
    totalRes += w;
  }
  return totalRes > 0 ? weightedSum / totalRes : 1.0;
}

export function computeDetailedMorale(state: GameState): MoraleBreakdownSnapshot {
  const pop = Math.max(1, state.townies.length);
  const avgHouseLevel = computeAverageHouseLevel(state);
  const housingExpectationPenalty = Math.round(Math.max(0, avgHouseLevel - 1) * 8);
  const demandScale = 1 + Math.max(0, avgHouseLevel - 1) * 0.3;

  // 1. 🍽️ 飲食飲品 (Food satisfaction + dietary variety)
  const stockedFoodTypes = FOOD_RESOURCE_KEYS.filter((k) => (state.resources[k] ?? 0) > 0).length;
  const varietyTarget = avgHouseLevel >= 2 ? 4 : 3;
  const varietyScore = Math.min(6, Math.round((stockedFoodTypes / varietyTarget) * 6));
  const rawFoodScore = Math.round(state.economy.foodSatisfaction + varietyScore);
  const foodMax = 24;
  const foodPct = Math.max(0, Math.min(100, Math.round(((rawFoodScore + 12) / (foodMax + 12)) * 100)));

  // 2. 🏠 安居衛生 (Safety, Medical, Sanitation, Heating, Aging)
  const wellB = sumDiminishingBuildingBonus(state, 'well');
  const fireB = sumDiminishingBuildingBonus(state, 'fire_tower');
  const herbB = sumDiminishingBuildingBonus(state, 'herbary');
  const infB = sumDiminishingBuildingBonus(state, 'infirmary');
  const hallB = sumDiminishingBuildingBonus(state, 'town_hall');
  const bathSafetyB = sumDiminishingBuildingBonus(state, 'bathhouse');
  const exchB = sumDiminishingBuildingBonus(state, 'exchequer');
  const san = computeSanitationSummary(state);

  let agingPenalty = 0;
  let hasCathedral = false;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
    agingPenalty += getAgeStageInfo(b.condition ?? 100).moodPenalty;
    if (b.type === 'cathedral') hasCathedral = true;
  }
  const effectiveAging = Math.min(10, hasCathedral ? Math.floor(agingPenalty * 0.5) : agingPenalty);
  const sickCount = state.townies.filter((t) => t.isSick).length;
  const sicknessPenalty = sickCount > 2 ? Math.min(8, (sickCount - 2) * 2) : 0;
  const sanitationPenalty = san.moodDelta < 0 ? Math.abs(san.moodDelta) : 0;
  const sanitationBonus = san.moodDelta > 0 ? san.moodDelta : 0;

  const defSummary = getDefenseSummary(state);
  const safetyRaw =
    wellB +
    fireB +
    herbB +
    infB +
    hallB +
    bathSafetyB +
    exchB +
    defSummary.securityMoraleBonus +
    sanitationBonus -
    effectiveAging -
    sicknessPenalty -
    sanitationPenalty;
  const safetyMax = 24;
  const safetyPct = Math.max(0, Math.min(100, Math.round((Math.max(0, safetyRaw) / safetyMax) * 100)));

  // 3. 🧺 日用器物 (Clothes, Boots, Pottery, Furniture, Candles, Soap, Market)
  const needClothes = Math.max(1, Math.ceil((pop / 6) * demandScale));
  const needGoods = Math.max(1, Math.ceil((pop / 8) * demandScale));
  const clothesScore = (state.resources.clothes ?? 0) >= needClothes ? 3 : (state.resources.clothes ?? 0) > 0 ? 1 : 0;
  const winterWarmth =
    state.season === 'winter' && (state.resources.clothes ?? 0) > 0
      ? state.almanac?.activeEvent?.id === 'winter_coldsnap'
        ? 6
        : 3
      : 0;
  const bootsScore = (state.resources.boots ?? 0) >= needGoods ? 2 : (state.resources.boots ?? 0) > 0 ? 1 : 0;
  const potteryScore = (state.resources.pottery ?? 0) >= needGoods ? 2 : (state.resources.pottery ?? 0) > 0 ? 1 : 0;
  const furnitureScore = (state.resources.furniture ?? 0) >= needGoods ? 3 : (state.resources.furniture ?? 0) > 0 ? 1 : 0;
  const soapScore = (state.resources.soap ?? 0) >= needGoods ? 3 : (state.resources.soap ?? 0) > 0 ? 1 : 0;
  const marketB = sumDiminishingBuildingBonus(state, 'market');
  const dailyGoodsScore = clothesScore + winterWarmth + bootsScore + potteryScore + furnitureScore + soapScore + marketB;
  const dailyMax = 20;
  const dailyPct = Math.max(0, Math.min(100, Math.round((dailyGoodsScore / 15) * 100)));

  // 4. 💎 奢華雅賞 (Jewelry, Wine, Cheese, Honey)
  const luxuryStockCount =
    ((state.resources.jewelry ?? 0) >= 2 ? 4 : (state.resources.jewelry ?? 0) > 0 ? 2 : 0) +
    ((state.resources.wine ?? 0) >= needGoods ? 4 : (state.resources.wine ?? 0) > 0 ? 2 : 0) +
    ((state.resources.cheese ?? 0) >= needGoods ? 3 : (state.resources.cheese ?? 0) > 0 ? 1 : 0) +
    ((state.resources.honey ?? 0) >= needGoods ? 3 : (state.resources.honey ?? 0) > 0 ? 1 : 0);
  const luxuryScore = Math.min(14, luxuryStockCount);
  const luxuryMax = 14;
  const luxuryPct = Math.max(0, Math.min(100, Math.round((luxuryScore / luxuryMax) * 100)));

  // 5. ⛪ 信仰庇佑 (Church, Cathedral, Candles, scaled by faith service capacity)
  const svc = getServiceCapacitySummary(state);
  const churchRaw = sumDiminishingBuildingBonus(state, 'church');
  const cathRaw = sumDiminishingBuildingBonus(state, 'cathedral');
  const candleBonus = (state.resources.candles ?? 0) >= needGoods ? 4 : (state.resources.candles ?? 0) > 0 ? 2 : 0;
  const faithScore = Math.round((churchRaw + cathRaw) * svc.faith.ratio) + (churchRaw + cathRaw > 0 ? candleBonus : 0);
  const faithMax = 24;
  const faithPct = Math.max(0, Math.min(100, Math.round((faithScore / faithMax) * 100)));

  // 6. 🎭 市井娛樂 (Tavern, Festival Pillar, Grand Plaza, Arena, Festival Buff)
  const tavernRaw = sumDiminishingBuildingBonus(state, 'tavern');
  const pillarRaw = sumDiminishingBuildingBonus(state, 'festival_pillar');
  const plazaRaw = sumDiminishingBuildingBonus(state, 'grand_plaza');
  const arenaRaw = sumDiminishingBuildingBonus(state, 'arena');
  const festBuff = (state.festivalBuffDays ?? 0) > 0 ? 6 : 0;
  const entScore =
    Math.round(tavernRaw * svc.tavern.ratio) +
    Math.round((pillarRaw + plazaRaw + arenaRaw) * svc.festive.ratio) +
    festBuff;
  const entMax = 24;
  const entPct = Math.max(0, Math.min(100, Math.round((entScore / entMax) * 100)));

  const taxRate = getEffectiveTaxRatePct(state);
  const taxDelta = getTaxHappinessDelta(taxRate);
  const inflationPct = state.economy.inflationPct ?? 0;
  const inflationPenalty = inflationPct >= 15 ? Math.min(8, Math.floor((inflationPct - 10) / 7)) : 0;

  const baseHappiness = 50;
  const netRaw =
    baseHappiness -
    housingExpectationPenalty +
    taxDelta +
    rawFoodScore +
    safetyRaw +
    dailyGoodsScore +
    luxuryScore +
    faithScore +
    entScore -
    svc.penalty -
    inflationPenalty;

  const pillars: MoralePillarDetail[] = [
    {
      id: 'food',
      icon: '🍽️',
      label: '飲食飲品',
      score: rawFoodScore,
      maxScore: foodMax,
      coveragePct: foodPct,
      summary: `已備 ${stockedFoodTypes} 種食材/飲品（多樣性 +${varietyScore}）`,
      hint: stockedFoodTypes < varietyTarget ? '增加鮮魚、乳酪、葡萄或蜂蜜可提升飲食多樣性加分' : undefined,
    },
    {
      id: 'safety',
      icon: '🏠',
      label: '安居衛生',
      score: safetyRaw,
      maxScore: safetyMax,
      coveragePct: safetyPct,
      summary: `衛生潔淨度 ${san.sanitationPct}% · 病患 ${sickCount} 人 · 老化扣 ${effectiveAging}`,
      hint: san.sanitationPct < 75 ? '增建 ♻️ 堆肥場或 🛁 公共澡堂＋水井，可消除污穢扣分並減少染病' : undefined,
    },
    {
      id: 'dailyGoods',
      icon: '🧺',
      label: '日用器物',
      score: dailyGoodsScore,
      maxScore: dailyMax,
      coveragePct: dailyPct,
      summary: `衣服${state.resources.clothes ?? 0}·肥皂${state.resources.soap ?? 0}·家具${state.resources.furniture ?? 0}·陶器${state.resources.pottery ?? 0}`,
      hint:
        dailyGoodsScore < 10
          ? '補足肥皂、家具、陶器與成衣，可滿足升級後民宅對日常器物的期待'
          : undefined,
    },
    {
      id: 'luxury',
      icon: '💎',
      label: '奢華雅賞',
      score: luxuryScore,
      maxScore: luxuryMax,
      coveragePct: luxuryPct,
      summary: `金飾${state.resources.jewelry ?? 0}·紅酒${state.resources.wine ?? 0}·乳酪${state.resources.cheese ?? 0}·蜂蜜${state.resources.honey ?? 0}`,
      hint:
        avgHouseLevel >= 1.5 && luxuryScore < 8
          ? '高階民宅期待奢華享受：儲備陳釀葡萄酒、乳酪、蜂蜜或金飾'
          : undefined,
    },
    {
      id: 'faith',
      icon: '⛪',
      label: '信仰庇佑',
      score: faithScore,
      maxScore: faithMax,
      coveragePct: svc.faith.cap > 0 ? Math.round(svc.faith.ratio * 100) : 0,
      summary:
        svc.faith.cap > 0
          ? `容量覆蓋 ${svc.faith.cap}/${svc.pop} (${Math.round(svc.faith.ratio * 100)}%)${candleBonus > 0 ? ' · 🕯️蠟燭供奉+' + candleBonus : ''}`
          : '尚未興建教堂或大教堂',
      hint:
        svc.faith.cap === 0 || svc.faith.crowded
          ? '興建／升級教堂或供給 🕯️ 蠟燭，可大幅提升信仰安定度'
          : undefined,
    },
    {
      id: 'entertainment',
      icon: '🎭',
      label: '市井娛樂',
      score: entScore,
      maxScore: entMax,
      coveragePct: entPct,
      summary: `酒館/澡堂覆蓋 ${Math.round(svc.tavern.ratio * 100)}% · 慶典覆蓋 ${Math.round(svc.festive.ratio * 100)}%`,
      hint:
        svc.tavern.crowded || svc.festive.crowded
          ? '娛樂設施擁擠！擴建／升級酒館、大廣場或競技場避免擁擠扣分'
          : undefined,
    },
  ];

  return {
    baseHappiness,
    avgHouseLevel,
    housingExpectationPenalty,
    taxDelta,
    inflationPenalty,
    crowdingPenalty: svc.penalty,
    sanitationPenalty,
    pillars,
    netTarget: Math.max(0, Math.min(100, Math.round(netRaw))),
  };
}

export function computeCivicHappinessBonus(state: GameState): number {
  const snap = computeDetailedMorale(state);
  const nonFoodSum = snap.pillars
    .filter((p) => p.id !== 'food')
    .reduce((acc, p) => acc + p.score, 0);
  return nonFoodSum - snap.housingExpectationPenalty - snap.crowdingPenalty - snap.inflationPenalty;
}

export function recalculateTargetHappiness(state: GameState): void {
  const snap = computeDetailedMorale(state);
  const nonFoodSum = snap.pillars
    .filter((p) => p.id !== 'food')
    .reduce((acc, p) => acc + p.score, 0);
  state.economy.civicBonus =
    nonFoodSum - snap.housingExpectationPenalty - snap.crowdingPenalty - snap.inflationPenalty;
  state.economy.targetHappiness = snap.netTarget;
}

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
    let soldierPay = 0;
    for (const s of soldiers) {
      soldierPay += SOLDIER_SPECS[s.soldierClass].dailySalary;
    }
    totalDailySalary += soldierPay;
    staffedCount += soldiers.length;
    lines.push({
      buildingId: 'defense_soldiers',
      type: 'barracks',
      name: '駐防軍餉（兵營／哨塔）',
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

export function tickEconomy(state: GameState, bus: EventBus, dt: number): void {
  const pop = Math.max(1, state.townies.length);
  const totalFood = getTotalFoodCount(state);
  const foodRatio = Math.min(1, totalFood / pop);
  const totalMeals = state.economy.fedCountThisDay + state.economy.hungryCountThisDay;
  const mealScore =
    totalMeals > 0
      ? (state.economy.fedCountThisDay / totalMeals) * 20 - 6
      : foodRatio * 18 - 4;

  state.economy.foodSatisfaction +=
    (mealScore - state.economy.foodSatisfaction) * Math.min(1, dt * 0.4);
  recalculateTargetHappiness(state);

  const diff = state.economy.targetHappiness - state.economy.happiness;
  state.economy.happiness += diff * Math.min(1, dt * 0.35);

  state.dayProgress += dt / DAY_DURATION_SEC;
  if (state.dayProgress >= 1) {
    state.dayProgress -= 1;
    state.day += 1;

    const seasonChanged = syncSeasonState(state);
    if (seasonChanged) {
      const sm = getSeasonModifiers(state.season);
      syncSeasonalFestivalRotation(state, true);
      bus.emit('terrain:dirty');
      bus.emit('log:message', {
        message: `${sm.icon} 進入第 ${state.year} 年「${sm.name}」：${sm.desc}`,
        category: 'info',
      });
      triggerSeasonalEvent(state, bus, state.season);
    } else {
      syncSeasonalFestivalRotation(state, false);
    }

    tickWeatherDaily(state, bus);

    const taxRatePct = getEffectiveTaxRatePct(state);
    const taxMult = taxRatePct / 100;
    const townHallMult = getTownHallTaxMult(state);
    const fairBonus = state.almanac?.activeEvent?.id === 'summer_fair' ? 1.35 : 1.0;
    const festMult = (state.festivalBuffDays ?? 0) > 0 ? 1.15 : 1.0;
    let totalTax = 0;

    for (const b of state.buildings) {
      if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
      const ageTaxMult = getAgeStageInfo(b.condition ?? 100).taxMult;
      if (isHousingBuildingType(b.type)) {
        if (taxRatePct <= 0) continue;
        const residents = state.townies.filter((t) => t.homeBuildingId === b.id).length;
        if (residents <= 0) continue;
        const houseTax = Math.max(
          1,
          Math.round(
            residents * BASE_TAX_PER_RESIDENT * taxMult * townHallMult * ageTaxMult * festMult
          )
        );
        totalTax += houseTax;
        bus.emit('floating:spawn', {
          gx: b.x + b.width * 0.5,
          gy: b.y + b.height * 0.5,
          text: `+${houseTax}g`,
          color: '#fde047',
        });
      } else if (
        b.type === 'market' ||
        b.type === 'tavern' ||
        b.type === 'bathhouse' ||
        b.type === 'grand_plaza' ||
        b.type === 'arena'
      ) {
        const def = BUILDINGS[b.type];
        let bonus = Math.round(
          ((def.dailyCommerceGold ?? 0) + (b.type === 'market' ? Math.floor(pop * 0.6) : 0)) *
            ageTaxMult *
            fairBonus *
            festMult
        );
        if (b.type === 'market' && (state.resources.clothes ?? 0) > 0) {
          const sold = Math.min(state.resources.clothes, Math.max(1, Math.floor(pop / 4)));
          state.resources.clothes -= sold;
          bonus += Math.round(sold * 10 * fairBonus);
        }
        if (bonus > 0) {
          totalTax += bonus;
          bus.emit('floating:spawn', {
            gx: b.x + b.width * 0.5,
            gy: b.y + b.height * 0.5,
            text: `+${bonus}g`,
            color: '#fcd34d',
          });
        }
      }
    }

    const goldRes = addGoldCapped(state, bus, totalTax);
    state.economy.lastDayTaxIncome = goldRes.added;
    state.economy.totalTaxCollected = (state.economy.totalTaxCollected ?? 0) + goldRes.added;

    if (goldRes.added > 0) {
      bus.emit('sound:play', 'coin');
      bus.emit('log:message', {
        message: `第 ${state.day} 天自動收稅與商業入帳 +${goldRes.added} 金幣`,
        category: 'economy',
      });
    }

    // Pay daily salaries for administrative & public institutions
    const salarySummary = computeDailySalariesSummary(state);
    let paidSalary = 0;
    if (salarySummary.totalDailySalary > 0) {
      if (state.resources.gold >= salarySummary.totalDailySalary) {
        state.resources.gold -= salarySummary.totalDailySalary;
        paidSalary = salarySummary.totalDailySalary;
        state.economy.unpaidSalaryDays = 0;
        bus.emit('log:message', {
          message: `📜 第 ${state.day} 天發放行政與公職薪俸 -${paidSalary}💰（駐守 ${salarySummary.staffedCount} 人）`,
          category: 'economy',
        });
      } else {
        paidSalary = Math.floor(state.resources.gold);
        state.resources.gold = 0;
        state.economy.unpaidSalaryDays = (state.economy.unpaidSalaryDays ?? 0) + 1;
        state.economy.happiness = Math.max(0, state.economy.happiness - 6);
        bus.emit('log:message', {
          message: `⚠️ 國庫不足支付本日公職薪俸（需 ${salarySummary.totalDailySalary}💰），行政加成暫停且民心 -6！`,
          category: 'alert',
        });
      }
    } else {
      state.economy.unpaidSalaryDays = 0;
    }
    state.economy.lastDaySalaries = paidSalary;

    tickInflationDaily(state, bus);

    // Daily leather boots wear
    if ((state.resources.boots ?? 0) > 0) {
      const wear = Math.min(state.resources.boots, Math.max(1, Math.floor(pop / 8)));
      state.resources.boots -= wear;
    }

    // Winter clothing wear
    if (state.season === 'winter' && (state.resources.clothes ?? 0) > 0) {
      const clothWear = Math.min(state.resources.clothes, Math.max(1, Math.floor(pop / 10)));
      state.resources.clothes -= clothWear;
    }

    // Daily tool wear
    const toolInfo = getToolsEfficiencyInfo(state);
    if (toolInfo.activeSites > 0 && (state.resources.tools ?? 0) > 0) {
      state.economy.toolWearAccum =
        (state.economy.toolWearAccum ?? 0) + toolInfo.activeSites * 0.18;
      if (state.economy.toolWearAccum >= 1) {
        const lostTools = Math.min(
          state.resources.tools,
          Math.floor(state.economy.toolWearAccum)
        );
        state.resources.tools -= lostTools;
        state.economy.toolWearAccum -= lostTools;
      }
    }

    // Daily basket wear proportional to free carriers
    const carrierCount = state.townies.filter(
      (t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null
    ).length;
    if (carrierCount > 0 && (state.resources.baskets ?? 0) > 0) {
      state.economy.basketWearAccum =
        (state.economy.basketWearAccum ?? 0) + carrierCount * 0.16;
      if (state.economy.basketWearAccum >= 1) {
        const lostBaskets = Math.min(
          state.resources.baskets,
          Math.floor(state.economy.basketWearAccum)
        );
        state.resources.baskets -= lostBaskets;
        state.economy.basketWearAccum -= lostBaskets;
      }
    }
    if (carrierCount > 0 && (state.resources.carts ?? 0) > 0) {
      state.economy.cartWearAccum =
        (state.economy.cartWearAccum ?? 0) + carrierCount * 0.11;
      if (state.economy.cartWearAccum >= 1) {
        const lostCarts = Math.min(
          state.resources.carts,
          Math.floor(state.economy.cartWearAccum)
        );
        state.resources.carts -= lostCarts;
        state.economy.cartWearAccum -= lostCarts;
      }
    }

    // Furniture depreciation every 2 days
    if (state.day % 2 === 0 && (state.resources.furniture ?? 0) > 0) {
      const houses = state.buildings.filter((b) => isHousingBuildingType(b.type) && b.isConstructed).length;
      if (houses > 0) {
        const furnWear = Math.min(state.resources.furniture, Math.max(1, Math.ceil(houses / 4)));
        state.resources.furniture -= furnWear;
      }
    }

    // Periodic noble jewelry consumption in prosperous towns
    if (pop >= 20 && state.day % 3 === 0 && (state.resources.jewelry ?? 0) >= 3) {
      state.resources.jewelry -= 1;
      addGoldCapped(state, bus, 6);
    }

    // Festival buff countdown
    if ((state.festivalBuffDays ?? 0) > 0) {
      state.festivalBuffDays = Math.max(0, (state.festivalBuffDays ?? 0) - 1);
      if (state.festivalBuffDays === 0) state.festivalTheme = undefined;
    }

    // Winter heating consumption
    let winterHeated = true;
    if (getSeasonModifiers(state.season).winterHeating) {
      const extraCold = state.almanac?.activeEvent?.id === 'winter_coldsnap' ? 1 : 0;
      const heatNeeded = Math.max(1, Math.ceil(pop / 8)) + extraCold;
      let heated = 0;

      for (const h of state.buildings) {
        if (heated >= heatNeeded) break;
        if (!isHousingBuildingType(h.type) || !h.isConstructed) continue;
        if ((h.inputBuffer.charcoal ?? 0) > 0) {
          h.inputBuffer.charcoal = Math.max(0, (h.inputBuffer.charcoal ?? 0) - 1);
          heated += 1;
        } else if ((h.inputBuffer.log ?? 0) > 0) {
          h.inputBuffer.log = Math.max(0, (h.inputBuffer.log ?? 0) - 1);
          heated += 1;
        }
      }

      if (heated < heatNeeded && (state.resources.charcoal ?? 0) > 0) {
        const useC = Math.min(state.resources.charcoal, heatNeeded - heated);
        state.resources.charcoal -= useC;
        heated += useC;
      }
      if (heated < heatNeeded && (state.resources.log ?? 0) > 0) {
        const useL = Math.min(state.resources.log, heatNeeded - heated);
        state.resources.log -= useL;
        heated += useL;
      }
      if (heated < heatNeeded) {
        winterHeated = false;
        state.economy.happiness = Math.max(0, state.economy.happiness - 8);
        for (const t of state.townies) {
          if (!t.isSick && (t.herbShieldDays ?? 0) <= 0 && Math.random() < 0.25) {
            t.isSick = true;
            t.sickDays = 0;
          }
        }
        bus.emit('log:message', {
          message: '❄️ 冬季缺少木炭與原木取暖，居民受凍導致民心下降 (-8) 並可能染病！',
          category: 'alert',
        });
      }
    }

    // Sanitation sickness check + natural recovery progression
    const san = computeSanitationSummary(state);
    if (san.sanitationPct < 55) {
      const foulProb = Math.min(0.28, ((55 - san.sanitationPct) / 100) * 0.45);
      for (const t of state.townies) {
        if (!t.isSick && (t.herbShieldDays ?? 0) <= 0 && Math.random() < foulProb) {
          t.isSick = true;
          t.sickDays = 0;
        }
      }
      if (san.sanitationPct < 45) {
        bus.emit('log:message', {
          message: `💩 城鎮衛生僅 ${san.sanitationPct}%！排泄物與污穢累積引發疾病風險，請增設 ♻️ 堆肥場或 🛁 公共澡堂！`,
          category: 'alert',
        });
      }
    }

    const pantryFood = getTotalFoodCount(state);
    for (const t of state.townies) {
      const hasShield = (t.herbShieldDays ?? 0) > 0;
      if (t.isSick) {
        t.sickDays = (t.sickDays ?? 0) + 1;
        let cureProb = san.hasSoapBath ? 0.34 : 0.2;
        if (hasShield) cureProb = 0.55;
        else if (t.hunger < 60 && pantryFood > 0 && winterHeated) {
          cureProb = san.hasSoapBath ? 0.45 : 0.32;
        }

        if (t.sickDays >= 4 || Math.random() < cureProb) {
          t.isSick = false;
          t.sickDays = 0;
          t.energy = Math.max(60, t.energy ?? 60);
          bus.emit('floating:spawn', {
            gx: t.x + 0.5,
            gy: t.y + 0.5,
            text: '🌿 自然康復!',
            color: '#86efac',
          });
        }
      } else {
        t.sickDays = 0;
      }
      if (hasShield) {
        t.herbShieldDays = Math.max(0, (t.herbShieldDays ?? 0) - 1);
      }
    }

    // Perishable goods spoilage with specialized storage preservation (Granary 0.45x, Cellar 0.35x) + Pottery 0.5x
    const pools = getStoragePoolBreakdown(state);
    const hasGranary = pools.grain.cap > 0;
    const hasCellar = pools.cellar.cap > 0;
    const safeBuffer = getSafePantryBuffer(pop);
    const hasPottery = (state.resources.pottery ?? 0) > 0;
    const basePotteryMult = hasPottery ? 0.5 : 1.0;
    const spoiledParts: string[] = [];

    for (const r of Object.keys(RESOURCES) as ResourceType[]) {
      const def = RESOURCES[r];
      if (!def.perishable || !def.spoilRate) continue;
      const stock = state.resources[r] ?? 0;
      if (stock > safeBuffer) {
        const pool = getResourceStoragePool(r);
        let vaultMult = 1.0;
        if (pool === 'grain' && hasGranary) vaultMult = 0.45;
        else if (pool === 'cellar' && hasCellar) vaultMult = 0.35;
        const effectiveMult = Math.max(0.25, basePotteryMult * vaultMult);
        const surplus = stock - safeBuffer;
        const lost = Math.max(1, Math.floor(surplus * def.spoilRate * effectiveMult));
        state.resources[r] = Math.max(safeBuffer, stock - lost);
        spoiledParts.push(`${def.name} -${lost}`);
      }
    }
    if (spoiledParts.length > 0) {
      if (hasPottery && state.resources.pottery > 0) {
        state.resources.pottery -= 1;
      }
      const notes: string[] = [];
      if (hasPottery) notes.push('🏺陶器保鮮');
      if (hasGranary) notes.push('🌾穀倉存儲');
      if (hasCellar) notes.push('🍷地窖冷藏');
      bus.emit('log:message', {
        message: `⏳ 生鮮過期損耗${notes.length > 0 ? `（${notes.join('＋')}）` : ''}：${spoiledParts.join('、')}（超過 ${safeBuffer} 份安全庫存）`,
        category: 'info',
      });
    }

    tickTradeDaily(state, bus);
    tickAlmanacDaily(state, bus);
    tickDefenseDaily(state, bus);

    const foodAfter = getTotalFoodCount(state);
    if (state.economy.hungryCountThisDay > 0 && foodAfter === 0) {
      bus.emit('alert:critical', {
        message: '糧倉斷糧！居民吃不到食物，滿意度正在下降',
      });
    } else if (state.economy.happiness < 30) {
      bus.emit('alert:critical', {
        message: `民心低迷 (${Math.round(state.economy.happiness)}%)，全鎮進入怠工狀態！請調降稅率、改善衛生或興建娛樂設施`,
      });
    }

    const newDelta: Partial<Record<ResourceType, number>> = {};
    if (!state.prevDaySnapshot) state.prevDaySnapshot = {};
    for (const r of Object.keys(RESOURCES) as ResourceType[]) {
      if (RESOURCES[r].nonWarehouse) continue;
      const cur = state.resources[r] ?? 0;
      const prev = state.prevDaySnapshot[r] ?? cur;
      newDelta[r] = cur - prev;
      state.prevDaySnapshot[r] = cur;
    }
    state.dailyNetDelta = newDelta;

    state.economy.fedCountThisDay = 0;
    state.economy.hungryCountThisDay = 0;
    bus.emit('hud:update');
  }
}
