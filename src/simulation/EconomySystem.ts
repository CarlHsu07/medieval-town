import {
  DAY_DURATION_SEC,
  GameState,
  ResourceType,
  TAX_LEVELS,
  TaxLevelConfig,
  TaxLevelId,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { getAgeStageInfo } from './BuildingSystem';
import { BUILDINGS, RESOURCES } from './ResourceDef';
import { getSeasonModifiers, syncSeasonState } from './SeasonSystem';
import { tickTradeDaily } from './TradeSystem';
import { tickAlmanacDaily, triggerSeasonalEvent } from './AlmanacSystem';

const BASE_TAX_PER_RESIDENT = 3;

export function getSafePantryBuffer(pop: number): number {
  return Math.max(12, Math.ceil(Math.max(1, pop) * 0.6));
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
      b.type === 'tavern'
    ) {
      continue;
    }
    if ((b.type === 'farm' || b.type === 'herb_garden') && state.season === 'winter') {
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

export function computeCivicHappinessBonus(state: GameState): number {
  let wellBonus = 0;
  let fireTowerBonus = 0;
  let herbaryBonus = 0;
  let infirmaryBonus = 0;
  let marketBonus = 0;
  let tavernBonus = 0;
  let churchBonus = 0;
  let townHallBonus = 0;
  let agingPenalty = 0;

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
    agingPenalty += getAgeStageInfo(b.condition ?? 100).moodPenalty;
    const def = BUILDINGS[b.type];
    if (!def.happinessBonus) continue;
    const lvlMult = 1 + Math.max(0, (b.level ?? 1) - 1) * 0.5;
    const bonus = Math.round(def.happinessBonus * lvlMult);
    if (b.type === 'well') wellBonus = Math.min(8, wellBonus + bonus);
    else if (b.type === 'fire_tower') fireTowerBonus = Math.min(9, fireTowerBonus + bonus);
    else if (b.type === 'herbary') herbaryBonus = Math.min(18, herbaryBonus + bonus);
    else if (b.type === 'infirmary') infirmaryBonus = Math.min(18, infirmaryBonus + bonus);
    else if (b.type === 'market') marketBonus = Math.min(24, marketBonus + bonus);
    else if (b.type === 'tavern') tavernBonus = Math.min(32, tavernBonus + bonus);
    else if (b.type === 'church') churchBonus = Math.min(27, churchBonus + bonus);
    else if (b.type === 'town_hall') townHallBonus = Math.min(25, townHallBonus + bonus);
  }

  const winterWarmth =
    state.season === 'winter' && (state.resources.clothes ?? 0) > 0
      ? state.almanac?.activeEvent?.id === 'winter_coldsnap'
        ? 8
        : 4
      : 0;
  const furnitureBonus = (state.resources.furniture ?? 0) > 0 ? 5 : 0;
  const jewelryBonus = (state.resources.jewelry ?? 0) > 0 ? 4 : 0;
  const sickCount = state.townies.filter((t) => t.isSick).length;
  const sicknessPenalty = sickCount > 2 ? Math.min(12, (sickCount - 2) * 3) : 0;

  return (
    wellBonus +
    fireTowerBonus +
    herbaryBonus +
    infirmaryBonus +
    marketBonus +
    tavernBonus +
    churchBonus +
    townHallBonus +
    winterWarmth +
    furnitureBonus +
    jewelryBonus -
    Math.min(22, agingPenalty) -
    sicknessPenalty
  );
}

export function recalculateTargetHappiness(state: GameState): void {
  const taxCfg = getTaxConfig(state.economy.taxLevel);
  const civic = computeCivicHappinessBonus(state);
  state.economy.civicBonus = civic;
  const raw = 50 + state.economy.foodSatisfaction + taxCfg.happinessDelta + civic;
  state.economy.targetHappiness = Math.max(0, Math.min(100, Math.round(raw)));
}

export function tickEconomy(state: GameState, bus: EventBus, dt: number): void {
  const pop = Math.max(1, state.townies.length);
  const totalFood =
    (state.resources.bread ?? 0) +
    (state.resources.fish ?? 0) +
    (state.resources.raw_meat ?? 0) +
    (state.resources.cured_meat ?? 0) +
    (state.resources.sausage ?? 0);
  const foodRatio = Math.min(1, totalFood / pop);
  const totalMeals = state.economy.fedCountThisDay + state.economy.hungryCountThisDay;
  const mealScore =
    totalMeals > 0
      ? (state.economy.fedCountThisDay / totalMeals) * 60 - 30
      : foodRatio * 50 - 20;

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
      bus.emit('terrain:dirty');
      bus.emit('log:message', {
        message: `${sm.icon} 進入第 ${state.year} 年「${sm.name}」：${sm.desc}`,
        category: 'info',
      });
      triggerSeasonalEvent(state, bus, state.season);
    }

    const taxCfg = getTaxConfig(state.economy.taxLevel);
    const hasTownHall = state.buildings.some(
      (b) => b.type === 'town_hall' && b.isConstructed && !b.isDamaged && !b.isOnFire
    );
    const townHallMult = hasTownHall ? 1.25 : 1.0;
    const fairBonus = state.almanac?.activeEvent?.id === 'summer_fair' ? 1.35 : 1.0;
    let totalTax = 0;

    for (const b of state.buildings) {
      if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
      const ageTaxMult = getAgeStageInfo(b.condition ?? 100).taxMult;
      if (b.type === 'townhouse') {
        const residents = state.townies.filter((t) => t.homeBuildingId === b.id).length;
        if (residents <= 0) continue;
        const houseTax = Math.max(
          1,
          Math.round(
            residents * BASE_TAX_PER_RESIDENT * taxCfg.multiplier * townHallMult * ageTaxMult
          )
        );
        totalTax += houseTax;
        bus.emit('floating:spawn', {
          gx: b.x + b.width * 0.5,
          gy: b.y + b.height * 0.5,
          text: `+${houseTax}g`,
          color: '#fde047',
        });
      } else if (b.type === 'market' || b.type === 'tavern') {
        const def = BUILDINGS[b.type];
        let bonus = Math.round(
          ((def.dailyCommerceGold ?? 0) + (b.type === 'market' ? Math.floor(pop * 0.6) : 0)) *
            ageTaxMult *
            fairBonus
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

    state.resources.gold += totalTax;
    state.economy.lastDayTaxIncome = totalTax;
    state.economy.totalTaxCollected = (state.economy.totalTaxCollected ?? 0) + totalTax;

    if (totalTax > 0) {
      bus.emit('sound:play', 'coin');
      bus.emit('log:message', {
        message: `第 ${state.day} 天自動收稅與商業入帳 +${totalTax} 金幣`,
        category: 'economy',
      });
    }

    // Daily leather boots wear
    if ((state.resources.boots ?? 0) > 0) {
      const wear = Math.min(state.resources.boots, Math.max(1, Math.floor(pop / 8)));
      state.resources.boots -= wear;
    }

    // Daily tool wear (accumulates proportionally to active workshops)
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

    // Light furniture depreciation every 2 days
    if (state.day % 2 === 0 && (state.resources.furniture ?? 0) > 0) {
      const houses = state.buildings.filter((b) => b.type === 'townhouse' && b.isConstructed).length;
      const furnWear = Math.min(state.resources.furniture, Math.max(1, Math.floor(houses / 4)));
      state.resources.furniture -= furnWear;
    }

    // Herbal wellness shield decay
    for (const t of state.townies) {
      if ((t.herbShieldDays ?? 0) > 0) {
        t.herbShieldDays = Math.max(0, (t.herbShieldDays ?? 0) - 1);
      }
    }

    // Winter heating consumption (charcoal preferred, fallback to log)
    if (getSeasonModifiers(state.season).winterHeating) {
      const extraCold = state.almanac?.activeEvent?.id === 'winter_coldsnap' ? 1 : 0;
      const heatNeeded = Math.max(1, Math.ceil(pop / 8)) + extraCold;
      let heated = 0;
      if ((state.resources.charcoal ?? 0) > 0) {
        const useC = Math.min(state.resources.charcoal, heatNeeded);
        state.resources.charcoal -= useC;
        heated += useC;
      }
      if (heated < heatNeeded && (state.resources.log ?? 0) > 0) {
        const useL = Math.min(state.resources.log, heatNeeded - heated);
        state.resources.log -= useL;
        heated += useL;
      }
      if (heated < heatNeeded) {
        state.economy.happiness = Math.max(0, state.economy.happiness - 8);
        // Unheated winter increases sickness risk
        for (const t of state.townies) {
          if (!t.isSick && (t.herbShieldDays ?? 0) <= 0 && Math.random() < 0.25) {
            t.isSick = true;
          }
        }
        bus.emit('log:message', {
          message: '❄️ 冬季缺少木炭與原木取暖，居民受凍導致民心下降 (-8) 並可能染病！',
          category: 'alert',
        });
      }
    }

    // Perishable goods spoilage (pottery reduces spoilage by 50%; dynamic safe buffer scales with pop)
    const safeBuffer = getSafePantryBuffer(pop);
    const hasPottery = (state.resources.pottery ?? 0) > 0;
    const spoilMult = hasPottery ? 0.5 : 1.0;
    const spoiledParts: string[] = [];
    for (const r of Object.keys(RESOURCES) as ResourceType[]) {
      const def = RESOURCES[r];
      if (!def.perishable || !def.spoilRate) continue;
      const stock = state.resources[r] ?? 0;
      if (stock > safeBuffer) {
        const surplus = stock - safeBuffer;
        const lost = Math.max(1, Math.floor(surplus * def.spoilRate * spoilMult));
        state.resources[r] = Math.max(safeBuffer, stock - lost);
        spoiledParts.push(`${def.name} -${lost}`);
      }
    }
    if (spoiledParts.length > 0) {
      if (hasPottery && state.resources.pottery > 0) {
        state.resources.pottery -= 1;
      }
      bus.emit('log:message', {
        message: `⏳ 生鮮過期損耗${hasPottery ? '（🏺陶器保鮮減半）' : ''}：${spoiledParts.join('、')}（超過 ${safeBuffer} 份安全庫存）`,
        category: 'info',
      });
    }

    // Daily automatic caravan trades & almanac progression
    tickTradeDaily(state, bus);
    tickAlmanacDaily(state, bus);

    const foodAfter =
      (state.resources.bread ?? 0) +
      (state.resources.fish ?? 0) +
      (state.resources.raw_meat ?? 0) +
      (state.resources.cured_meat ?? 0) +
      (state.resources.sausage ?? 0);
    if (state.economy.hungryCountThisDay > 0 && foodAfter === 0) {
      bus.emit('alert:critical', {
        message: '糧倉斷糧！居民吃不到食物，滿意度正在下降',
      });
    } else if (state.economy.happiness < 30) {
      bus.emit('alert:critical', {
        message: `民心低迷 (${Math.round(state.economy.happiness)}%)，全鎮進入怠工狀態！請調降稅率、補糧或興建酒館/教堂`,
      });
    }

    // Compute daily net delta against previous day snapshot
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
