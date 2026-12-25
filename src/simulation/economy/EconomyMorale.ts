import {
  GameState,
  isHousingBuildingType,
  MoraleBreakdownSnapshot,
  MoralePillarDetail,
} from '../../core/types';
import { getAgeStageInfo } from '../BuildingSystem';
import { BUILDINGS } from '../ResourceDef';
import { getDefenseSummary } from '../DefenseSystem';
import { getCharterBathCleanMult, getDecreeMoraleDelta } from '../CharterSystem';
import { getFestivalMoraleBonus } from '../../data/festivals';
import { FOOD_RESOURCE_KEYS, getEffectiveTaxRatePct, getTaxHappinessDelta } from './EconomyWeatherAndTax';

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

interface RoadStatsCacheEntry {
  cobbleCount: number;
  totalRoads: number;
  tileLen: number;
  tick: number;
  dirty: boolean;
}

const roadStatsCache = new WeakMap<GameState, RoadStatsCacheEntry>();

export function invalidateEconomyTileCache(state: GameState): void {
  const entry = roadStatsCache.get(state);
  if (entry) entry.dirty = true;
}

function getRoadStatsCached(state: GameState): { cobbleCount: number; totalRoads: number } {
  const tileLen = state.tiles.length;
  const cached = roadStatsCache.get(state);
  if (
    cached &&
    !cached.dirty &&
    cached.tileLen === tileLen &&
    state.tick > 0 &&
    Math.abs(state.tick - cached.tick) < 30
  ) {
    return cached;
  }
  let cobbleCount = 0;
  let totalRoads = 0;
  for (let i = 0; i < tileLen; i++) {
    const t = state.tiles[i];
    if (t.roadTier === 2) cobbleCount += 1;
    if (t.hasRoad || (t.roadTier ?? 0) > 0) totalRoads += 1;
  }
  const entry: RoadStatsCacheEntry = {
    cobbleCount,
    totalRoads,
    tileLen,
    tick: state.tick,
    dirty: false,
  };
  roadStatsCache.set(state, entry);
  return entry;
}

export function computeSanitationSummary(state: GameState): SanitationSummary {
  const pop = Math.max(1, state.townies.length);
  let smellyIndustryLoad = 0;
  let compostClean = 0;
  let compostCount = 0;
  let bathClean = 0;
  let bathhouseCount = 0;
  let wellClean = 0;
  let fountainClean = 0;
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
        const rawBath = (soapIn ? 26 : 14) + Math.max(0, lvl - 1) * 8;
        bathClean += Math.round(rawBath * getCharterBathCleanMult(state));
      }
    } else if (b.type === 'well') {
      wellClean += 6 + Math.max(0, lvl - 1) * 3;
    } else if (b.type === 'stone_fountain') {
      fountainClean += 2;
    }
  }
  fountainClean = Math.min(8, fountainClean);

  const { cobbleCount, totalRoads } = getRoadStatsCached(state);
  const cobbleDrainBonus =
    cobbleCount >= 4 ? Math.min(8, Math.round(2 + (cobbleCount / Math.max(1, totalRoads)) * 6)) : 0;

  const pollutionLoad = pop + smellyIndustryLoad;
  // Natural village absorption (12) keeps 12-person starter settlement clean while requiring sanitation as town grows
  const cleaningCapacity = 12 + compostClean + bathClean + wellClean + fountainClean + cobbleDrainBonus;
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

export function computeAverageHouseLevel(
  state: GameState,
  residentsByHome?: Map<string, number>
): number {
  const houses = state.buildings.filter((b) => isHousingBuildingType(b.type) && b.isConstructed);
  if (houses.length === 0) return 1.0;
  let map = residentsByHome;
  if (!map) {
    map = new Map<string, number>();
    for (const t of state.townies) {
      if (!t.homeBuildingId) continue;
      map.set(t.homeBuildingId, (map.get(t.homeBuildingId) ?? 0) + 1);
    }
  }
  let weightedSum = 0;
  let totalRes = 0;
  for (const h of houses) {
    const res = map.get(h.id) ?? 0;
    const w = Math.max(1, res);
    weightedSum += (h.level ?? 1) * w;
    totalRes += w;
  }
  return totalRes > 0 ? weightedSum / totalRes : 1.0;
}

export interface AppealBonusSummary {
  bonus: number;
  maxBonus: number;
  decorCount: number;
  coveredHouses: number;
  totalHouses: number;
  statuePrestigeBonus: number;
}

export function computeAppealBonus(state: GameState): AppealBonusSummary {
  const houses = state.buildings.filter((b) => isHousingBuildingType(b.type) && b.isConstructed);
  const decors = state.buildings.filter(
    (b) => b.isConstructed && !b.isDamaged && !b.isOnFire && BUILDINGS[b.type].isDecor
  );
  const raidsDefended = state.defense?.raidsDefended ?? 0;
  const statuePrestigeBonus = Math.min(3, Math.floor(raidsDefended / 2));

  if (houses.length === 0 || decors.length === 0) {
    return {
      bonus: 0,
      maxBonus: 8,
      decorCount: decors.length,
      coveredHouses: 0,
      totalHouses: houses.length,
      statuePrestigeBonus,
    };
  }

  let totalHouseAppeal = 0;
  let coveredHouses = 0;
  for (const h of houses) {
    const hx = h.x + h.width * 0.5;
    const hy = h.y + h.height * 0.5;
    let hAppeal = 0;
    for (const d of decors) {
      const dDef = BUILDINGS[d.type];
      const val = dDef.appealValue ?? 0;
      if (val <= 0) continue;
      const r = dDef.appealRadius ?? 3;
      const dx = d.x + d.width * 0.5 - hx;
      const dy = d.y + d.height * 0.5 - hy;
      if (dx * dx + dy * dy <= r * r) {
        hAppeal += val + (d.type === 'statue' ? statuePrestigeBonus : 0);
      }
    }
    if (hAppeal > 0) coveredHouses += 1;
    totalHouseAppeal += Math.min(8, hAppeal);
  }

  const avgAppeal = totalHouseAppeal / houses.length;
  const bonus = Math.max(0, Math.min(8, Math.round(avgAppeal)));
  return {
    bonus,
    maxBonus: 8,
    decorCount: decors.length,
    coveredHouses,
    totalHouses: houses.length,
    statuePrestigeBonus,
  };
}

export function computeDetailedMorale(state: GameState): MoraleBreakdownSnapshot {
  const pop = Math.max(1, state.townies.length);
  const residentsByHome = new Map<string, number>();
  let sickCount = 0;
  for (const t of state.townies) {
    if (t.homeBuildingId) {
      residentsByHome.set(t.homeBuildingId, (residentsByHome.get(t.homeBuildingId) ?? 0) + 1);
    }
    if (t.isSick) sickCount += 1;
  }
  const avgHouseLevel = computeAverageHouseLevel(state, residentsByHome);
  const housingExpectationPenalty = Math.round(Math.max(0, avgHouseLevel - 1) * 8);
  const demandScale = 1 + Math.max(0, avgHouseLevel - 1) * 0.3;

  // 1. 🍽️ 飲食飲品 (Food satisfaction + dietary variety)
  const stockedFoodTypes = FOOD_RESOURCE_KEYS.filter((k) => (state.resources[k] ?? 0) > 0).length;
  const varietyTarget = avgHouseLevel >= 2 ? 4 : 3;
  const varietyScore = Math.min(6, Math.round((stockedFoodTypes / varietyTarget) * 6));
  const rawFoodScore = Math.round(state.economy.foodSatisfaction + varietyScore);
  const foodMax = 24;
  const foodPct = Math.max(0, Math.min(100, Math.round(((rawFoodScore + 12) / (foodMax + 12)) * 100)));

  // 2. 🏠 安居衛生 (Safety, Medical, Sanitation, Appeal, Heating, Aging)
  const wellB = sumDiminishingBuildingBonus(state, 'well');
  const fireB = sumDiminishingBuildingBonus(state, 'fire_tower');
  const herbB = sumDiminishingBuildingBonus(state, 'herbary');
  const infB = sumDiminishingBuildingBonus(state, 'infirmary');
  const hallB = sumDiminishingBuildingBonus(state, 'town_hall');
  const bathSafetyB = sumDiminishingBuildingBonus(state, 'bathhouse');
  const exchB = sumDiminishingBuildingBonus(state, 'exchequer');
  const san = computeSanitationSummary(state);
  const appeal = computeAppealBonus(state);

  let agingPenalty = 0;
  let hasCathedral = false;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
    if (!BUILDINGS[b.type].isDecor) {
      agingPenalty += getAgeStageInfo(b.condition ?? 100).moodPenalty;
    }
    if (b.type === 'cathedral') hasCathedral = true;
  }
  const effectiveAging = Math.min(10, hasCathedral ? Math.floor(agingPenalty * 0.5) : agingPenalty);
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
    sanitationBonus +
    appeal.bonus -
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
  const dailyPct = Math.max(0, Math.min(100, Math.round((dailyGoodsScore / dailyMax) * 100)));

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
  const decreeMoraleDelta = getDecreeMoraleDelta(state);
  const unpaidSalaryPenalty = (state.economy.unpaidSalaryDays ?? 0) > 0 ? 6 : 0;
  const winterColdPenalty = state.season === 'winter' && state.economy.lastWinterUnheated ? 8 : 0;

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
    entScore +
    decreeMoraleDelta +
    getFestivalMoraleBonus(state) -
    svc.penalty -
    inflationPenalty -
    unpaidSalaryPenalty -
    winterColdPenalty;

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
      summary: `衛生潔淨度 ${san.sanitationPct}% · 造景魅力 +${appeal.bonus} · 病患 ${sickCount} 人 · 老化扣 ${effectiveAging}`,
      hint: san.sanitationPct < 75 ? '增建 ♻️ 堆肥場、🛁 公共澡堂、水井或民宅周邊 ⛲ 造景可提升安居衛生' : undefined,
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
      coveragePct: Math.max(0, Math.min(100, Math.round((faithScore / faithMax) * 100))),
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
    decreeMoraleDelta,
    unpaidSalaryPenalty,
    winterColdPenalty,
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

