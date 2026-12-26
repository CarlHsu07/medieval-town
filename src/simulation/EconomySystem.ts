import {
  DAY_DURATION_SEC,
  GameState,
  isHousingBuildingType,
  ResourceType,
  TaxLevelId,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import {
  addGoldCapped,
  getAgeStageInfo,
  getStoragePoolBreakdown,
  syncSeasonalFestivalRotation,
} from './BuildingSystem';
import { BUILDINGS, getResourceStoragePool, RESOURCES } from './ResourceDef';
import { getSeasonModifiers, syncSeasonState } from './SeasonSystem';
import { tickTradeDaily } from './TradeSystem';
import { tickAlmanacDaily, triggerSeasonalEvent } from './AlmanacSystem';
import { tickDefenseDaily } from './DefenseSystem';
import {
  getCharterSanitationSickMult,
  getDecreeTaxMult,
  tickChartersDaily,
} from './CharterSystem';
import { getFestivalCommerceMult, getFestivalFoodSpoilMult } from '../data/festivals';
import {
  applyTaxLevel,
  applyTaxRatePct,
  BASE_TAX_PER_RESIDENT,
  FOOD_EAT_ORDER,
  getTotalFoodCount,
  getSafePantryBuffer,
  tickWeatherDaily,
  getToolsEfficiencyInfo,
  getEffectiveTaxRatePct,
} from './economy/EconomyWeatherAndTax';
import { computeSanitationSummary, recalculateTargetHappiness } from './economy/EconomyMorale';
import { computeDailySalariesSummary, getTownHallTaxMult, tickInflationDaily } from './economy/EconomyTreasury';

export * from './economy/EconomyWeatherAndTax';
export * from './economy/EconomyMorale';
export * from './economy/EconomyTreasury';

export function setTaxRatePct(state: GameState, bus: EventBus, pct: number): void {
  applyTaxRatePct(state, pct);
  recalculateTargetHappiness(state);
  bus.emit('hud:update');
}

export function setTaxLevel(state: GameState, bus: EventBus, id: TaxLevelId): void {
  applyTaxLevel(state, id);
  recalculateTargetHappiness(state);
  bus.emit('hud:update');
}

function buildResidentsCountMap(state: GameState): Map<string, number> {
  const map = new Map<string, number>();
  for (const t of state.townies) {
    if (!t.homeBuildingId) continue;
    map.set(t.homeBuildingId, (map.get(t.homeBuildingId) ?? 0) + 1);
  }
  return map;
}

function isCommercialTaxBuilding(type: string): boolean {
  return (
    type === 'market' ||
    type === 'tavern' ||
    type === 'bathhouse' ||
    type === 'grand_plaza' ||
    type === 'arena'
  );
}

/**
 * Shared daily tax & commerce revenue estimator used by both TaxModal preview
 * and tickEconomy daily settlement (excluding clothes sold at market).
 */
export function estimateDailyTaxRevenue(
  state: GameState,
  taxRatePct = getEffectiveTaxRatePct(state),
  includeClothesEstimate = true
): number {
  const pop = Math.max(1, state.townies.length);
  const taxMult = Math.max(0, taxRatePct) / 100;
  const townHallMult = getTownHallTaxMult(state);
  const fairBonus = state.almanac?.activeEvent?.id === 'summer_fair' ? 1.35 : 1.0;
  const festMult = (state.festivalBuffDays ?? 0) > 0 ? 1.15 : 1.0;
  const decreeTaxMult = getDecreeTaxMult(state);
  const residentsMap = buildResidentsCountMap(state);
  let availClothes = state.resources.clothes ?? 0;
  let total = 0;

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const ageTaxMult = getAgeStageInfo(b.condition ?? 100).taxMult;
    if (isHousingBuildingType(b.type)) {
      if (taxRatePct <= 0) continue;
      const residents = residentsMap.get(b.id) ?? 0;
      if (residents <= 0) continue;
      total += Math.max(
        1,
        Math.round(
          residents *
            BASE_TAX_PER_RESIDENT *
            taxMult *
            townHallMult *
            ageTaxMult *
            festMult *
            decreeTaxMult
        )
      );
    } else if (isCommercialTaxBuilding(b.type)) {
      const def = BUILDINGS[b.type];
      let bonus = Math.round(
        ((def.dailyCommerceGold ?? 0) + (b.type === 'market' ? Math.floor(pop * 0.6) : 0)) *
          ageTaxMult *
          fairBonus *
          festMult *
          decreeTaxMult
      );
      if (includeClothesEstimate && b.type === 'market' && availClothes > 0) {
        const sold = Math.min(availClothes, Math.max(1, Math.floor(pop / 4)));
        availClothes -= sold;
        bonus += Math.round(sold * 10 * fairBonus * decreeTaxMult);
      }
      total += bonus;
    }
  }
  return total;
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
  if (state.tick === 0 || state.tick % 10 === 0) {
    recalculateTargetHappiness(state);
  }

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
    const fairBonus =
      (state.almanac?.activeEvent?.id === 'summer_fair' ? 1.35 : 1.0) *
      getFestivalCommerceMult(state);
    const festMult = (state.festivalBuffDays ?? 0) > 0 ? 1.15 : 1.0;
    const decreeTaxMult = getDecreeTaxMult(state);
    const residentsMap = buildResidentsCountMap(state);
    let totalTax = 0;

    for (const b of state.buildings) {
      if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
      const ageTaxMult = getAgeStageInfo(b.condition ?? 100).taxMult;
      if (isHousingBuildingType(b.type)) {
        if (taxRatePct <= 0) continue;
        const residents = residentsMap.get(b.id) ?? 0;
        if (residents <= 0) continue;
        const houseTax = Math.max(
          1,
          Math.round(
            residents *
              BASE_TAX_PER_RESIDENT *
              taxMult *
              townHallMult *
              ageTaxMult *
              festMult *
              decreeTaxMult
          )
        );
        totalTax += houseTax;
        bus.emit('floating:spawn', {
          gx: b.x + b.width * 0.5,
          gy: b.y + b.height * 0.5,
          text: `+${houseTax}g`,
          color: '#fde047',
        });
      } else if (isCommercialTaxBuilding(b.type)) {
        const def = BUILDINGS[b.type];
        let bonus = Math.round(
          ((def.dailyCommerceGold ?? 0) + (b.type === 'market' ? Math.floor(pop * 0.6) : 0)) *
            ageTaxMult *
            fairBonus *
            festMult *
            decreeTaxMult
        );
        if (b.type === 'market' && (state.resources.clothes ?? 0) > 0) {
          const sold = Math.min(state.resources.clothes, Math.max(1, Math.floor(pop / 4)));
          state.resources.clothes -= sold;
          bonus += Math.round(sold * 10 * fairBonus * decreeTaxMult);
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
        bus.emit('log:message', {
          message: `⚠️ 國庫不足支付本日公職薪俸（需 ${salarySummary.totalDailySalary}💰），行政加成暫停且本日民心 -6！`,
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

    const san = computeSanitationSummary(state);
    const charterSickMult = getCharterSanitationSickMult(state);
    const effectiveSickMult = san.sickRateMult * charterSickMult;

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
        state.economy.lastWinterUnheated = true;
        const coldSickProb = Math.min(0.65, 0.25 * effectiveSickMult);
        for (const t of state.townies) {
          if (!t.isSick && (t.herbShieldDays ?? 0) <= 0 && Math.random() < coldSickProb) {
            t.isSick = true;
            t.sickDays = 0;
          }
        }
        bus.emit('log:message', {
          message: '❄️ 冬季缺少木炭與原木取暖，居民受凍導致本日民心下降 (-8) 並可能染病！',
          category: 'alert',
        });
      } else {
        state.economy.lastWinterUnheated = false;
      }
    } else {
      state.economy.lastWinterUnheated = false;
    }

    // Sanitation sickness check (applies sanitation sickRateMult & sanitation_act charter)
    if (san.sanitationPct < 55) {
      const foulProb = Math.min(
        0.55,
        ((55 - san.sanitationPct) / 100) * 0.28 * effectiveSickMult
      );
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
      if ((t.roleType ?? 'worker') === 'worker' && t.workBuildingId) {
        t.tenureDays = (t.tenureDays ?? 0) + 1;
      } else {
        t.tenureDays = 0;
      }
    }

    // Perishable goods spoilage with specialized storage preservation (Granary 0.45x, Cellar 0.35x) + Pottery 0.5x + Harvest Festival 0.75x
    const pools = getStoragePoolBreakdown(state);
    const hasGranary = pools.grain.cap > 0;
    const hasCellar = pools.cellar.cap > 0;
    const safeBuffer = getSafePantryBuffer(pop);
    const hasPottery = (state.resources.pottery ?? 0) > 0;
    const basePotteryMult = hasPottery ? 0.5 : 1.0;
    const festSpoilMult = getFestivalFoodSpoilMult(state);
    const spoiledParts: string[] = [];
    let potterySavedUnits = 0;

    for (const r of Object.keys(RESOURCES) as ResourceType[]) {
      const def = RESOURCES[r];
      if (!def.perishable || !def.spoilRate) continue;
      const stock = state.resources[r] ?? 0;
      if (stock > safeBuffer) {
        const pool = getResourceStoragePool(r);
        let vaultMult = 1.0;
        if (pool === 'grain' && hasGranary) vaultMult = 0.45;
        else if (pool === 'cellar' && hasCellar) vaultMult = 0.35;
        const effectiveMult = Math.max(0.2, basePotteryMult * vaultMult * festSpoilMult);
        const withoutPotteryMult = Math.max(0.2, vaultMult * festSpoilMult);
        const surplus = stock - safeBuffer;
        const lost = Math.max(1, Math.floor(surplus * def.spoilRate * effectiveMult));
        const lostWithoutPottery = Math.max(1, Math.floor(surplus * def.spoilRate * withoutPotteryMult));
        if (hasPottery && lostWithoutPottery > lost) {
          potterySavedUnits += lostWithoutPottery - lost;
        }
        state.resources[r] = Math.max(safeBuffer, stock - lost);
        spoiledParts.push(`${def.name} -${lost}`);
      }
    }
    if (spoiledParts.length > 0) {
      const consumedPottery = hasPottery && potterySavedUnits >= 2 && state.resources.pottery > 0;
      if (consumedPottery) {
        state.resources.pottery -= 1;
      }
      const notes: string[] = [];
      if (consumedPottery) notes.push('🏺陶器保鮮');
      if (hasGranary) notes.push('🌾穀倉存儲');
      if (hasCellar) notes.push('🍷地窖冷藏');
      bus.emit('log:message', {
        message: `⏳ 生鮮過期損耗${notes.length > 0 ? `（${notes.join('＋')}）` : ''}：${spoiledParts.join('、')}（超過 ${safeBuffer} 份安全庫存）`,
        category: 'info',
      });
    }

    tickChartersDaily(state, bus);
    tickTradeDaily(state, bus);
    tickAlmanacDaily(state, bus);
    tickDefenseDaily(state, bus);
    recalculateTargetHappiness(state);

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
    const curGold = Math.floor(state.resources.gold ?? 0);
    const prevGold = state.economy.prevDayGold ?? curGold;
    state.economy.dailyGoldNetDelta = curGold - prevGold;
    state.economy.prevDayGold = curGold;

    state.economy.fedCountThisDay = 0;
    state.economy.hungryCountThisDay = 0;
    bus.emit('hud:update');
  }
}

export function getTotalFoodDailyDelta(state: GameState): number | null {
  if (!state.dailyNetDelta || state.day <= 1) return null;
  let sum = 0;
  let hasAny = false;
  for (const r of FOOD_EAT_ORDER) {
    const d = state.dailyNetDelta[r];
    if (typeof d === 'number') {
      sum += d;
      hasAny = true;
    }
  }
  return hasAny ? sum : null;
}
