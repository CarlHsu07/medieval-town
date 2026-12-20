import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus';
import { DAY_DURATION_SEC, GameState } from '../src/core/types';
import {
  CHARTER_LIST,
  DECREE_COOLDOWN_DAYS,
  checkCharterUnlockStatus,
  getCharterBathCleanMult,
  getCharterCropWearMult,
  getCharterSanitationSickMult,
  getCharterWallRepairCostMult,
  setActiveDecree,
  shouldSkipSoldierRationToday,
  tickChartersDaily,
  unlockCharter,
} from '../src/simulation/CharterSystem';
import { createInitialGameState, spawnTownie } from '../src/simulation/GameState';
import {
  canBatchFitStoragePools,
  completeBuildingConstruction,
  getGoldCapacity,
  getManualRepairCost,
  getUpgradeDurationSec,
  placeBuilding,
  upgradeBuilding,
} from '../src/simulation/BuildingSystem';
import {
  computeDailySalariesSummary,
  computeDetailedMorale,
  computeSanitationSummary,
  estimateDailyTaxRevenue,
  getToolsEfficiencyInfo,
  tickEconomy,
} from '../src/simulation/EconomySystem';
import {
  calcExpeditionEscortFee,
  dispatchExpedition,
  getExpeditionStats,
  getMaxWishlistCount,
  previewTradeCart,
  spawnVisitingMerchant,
  tryDispatchAutoExpeditions,
} from '../src/simulation/TradeSystem';
import { tickDefenseDaily } from '../src/simulation/DefenseSystem';
import { handleTownieLifeState } from '../src/simulation/townie/TownieLifeHandlers';
import { handleTownieWorkState } from '../src/simulation/townie/TownieWorkHandlers';
import { buildSimIndex } from '../src/simulation/SimIndex';
import { exportStateJson, importStateJson } from '../src/storage/SaveManager';

function clearGrassPlot(state: GameState, x0: number, y0: number, w: number, h: number): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const idx = (y0 + dy) * state.mapSize + (x0 + dx);
      const t = state.tiles[idx];
      if (!t) continue;
      t.terrain = 'grass';
      t.depositType = undefined;
      t.hasRoad = false;
      t.roadTier = 0;
      t.buildingId = null;
      t.treeHealth = 0;
    }
  }
}

function makeRichTestState(peaceMode = true): GameState {
  const state = createInitialGameState({ mapSize: 48, peaceMode });
  state.resources.gold = 2000;
  state.resources.gold_bar = 25;
  state.resources.log = 200;
  state.resources.plank = 200;
  state.resources.stone = 200;
  state.resources.tools = 30;
  state.resources.bread = 60;
  state.resources.soap = 20;
  state.economy.totalTradeGold = 600;
  return state;
}

describe('v3.6.0 Royal Charters, Decrees & System Fixes', () => {
  it('enforces charter requirements, deducts gold & gold_bar, and updates existing wall HP & repair costs', () => {
    const state = makeRichTestState();
    const bus = new EventBus();
    clearGrassPlot(state, 4, 4, 10, 6);

    // Ensure enough population (>= 18) and 4 constructed stone walls
    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    while (state.townies.length < 20) {
      state.townies.push(spawnTownie(state, house));
    }

    // Before building 4 walls -> blocked
    const beforeCheck = checkCharterUnlockStatus(state, 'stone_masonry');
    assert.equal(beforeCheck.canUnlock, false);
    assert.equal(unlockCharter(state, bus, 'stone_masonry'), false);

    for (let i = 0; i < 4; i++) {
      assert.equal(placeBuilding(state, bus, 'stone_wall', 4 + i, 4), true);
    }
    const wall = state.buildings.find((b) => b.type === 'stone_wall')!;
    const baseMax = wall.wallMaxHp!;
    wall.wallHp = Math.round(baseMax * 0.5);

    const repairBefore = getManualRepairCost(wall, state);
    const goldBefore = state.resources.gold;
    const barBefore = state.resources.gold_bar;

    assert.equal(unlockCharter(state, bus, 'stone_masonry'), true);
    assert.equal(state.resources.gold, goldBefore - 220);
    assert.equal(state.resources.gold_bar, barBefore - 2);
    // Duplicate unlock rejected
    assert.equal(unlockCharter(state, bus, 'stone_masonry'), false);

    // Retroactive HP boost (+25%) preserves ratio (~50%)
    assert.equal(wall.wallMaxHp, Math.round(baseMax * 1.25));
    assert.ok(wall.wallHp > Math.round(baseMax * 0.5));
    assert.equal(getCharterWallRepairCostMult(state), 0.8);
    const repairAfter = getManualRepairCost(wall, state);
    assert.ok((repairAfter.gold ?? 0) <= (repairBefore.gold ?? 0));
  });

  it('applies royal_passport, double_courier (wishlist 14), master_builders, crop_rotation, sanitation_act & standing_militia', () => {
    const state = makeRichTestState();
    state.resources.gold = 3500;
    const bus = new EventBus();
    clearGrassPlot(state, 4, 4, 16, 16);

    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    while (state.townies.length < 32) state.townies.push(spawnTownie(state, house));

    assert.equal(placeBuilding(state, bus, 'trading_post', 4, 4), true);
    assert.equal(placeBuilding(state, bus, 'trading_post', 7, 4), true);
    assert.equal(placeBuilding(state, bus, 'trading_post', 10, 4), true);
    assert.equal(placeBuilding(state, bus, 'bathhouse', 4, 8), true);
    assert.equal(placeBuilding(state, bus, 'barracks', 8, 8), true);
    assert.equal(placeBuilding(state, bus, 'farm', 12, 8), true);
    assert.equal(placeBuilding(state, bus, 'farm', 12, 11), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    const tp1 = state.buildings.find((b) => b.type === 'trading_post')!;
    tp1.level = 2;
    tp1.assignedWorkerIds.push(state.townies[0].id);
    const bath = state.buildings.find((b) => b.type === 'bathhouse')!;
    bath.assignedWorkerIds.push(state.townies[1].id);
    state.buildings.filter((b) => b.type === 'townhouse' || b.type === 'farm').slice(0, 4).forEach((b) => {
      b.level = 2;
    });
    const houses = state.buildings.filter((b) => b.type === 'townhouse').slice(0, 3);
    houses.forEach((h) => {
      h.level = 2;
    });

    // Add 2 active soldiers for standing_militia
    state.defense!.soldiers.push(
      {
        id: 'sol_t1',
        name: '劍士甲',
        soldierClass: 'swordsman',
        x: 8,
        y: 8,
        prevX: 8,
        prevY: 8,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: 100,
        maxHp: 100,
        gearDurability: 100,
        state: 'PATROL',
        barracksId: state.buildings.find((b) => b.type === 'barracks')!.id,
        stationBuildingId: null,
        attackCooldown: 0,
      },
      {
        id: 'sol_t2',
        name: '射手乙',
        soldierClass: 'archer',
        x: 9,
        y: 8,
        prevX: 9,
        prevY: 8,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: 80,
        maxHp: 80,
        gearDurability: 100,
        state: 'PATROL',
        barracksId: state.buildings.find((b) => b.type === 'barracks')!.id,
        stationBuildingId: null,
        attackCooldown: 0,
      }
    );

    const baseWishlist = getMaxWishlistCount(state);
    assert.equal(baseWishlist, 12);
    const baseExp = getExpeditionStats(state);
    assert.equal(baseExp.tripDays, 2);
    const baseSan = computeSanitationSummary(state);
    const baseSalary = computeDailySalariesSummary(state).totalDailySalary;
    const baseUpgDur = getUpgradeDurationSec(tp1, state);
    const baseMerchant = spawnVisitingMerchant(state, 'agri');
    const baseSellPrice = baseMerchant.buying[0].price;

    // Unlock all 7 remaining charters
    assert.equal(unlockCharter(state, bus, 'double_courier'), true);
    assert.equal(unlockCharter(state, bus, 'royal_passport'), true);
    assert.equal(unlockCharter(state, bus, 'sanitation_act'), true);
    assert.equal(unlockCharter(state, bus, 'standing_militia'), true);
    assert.equal(unlockCharter(state, bus, 'master_builders'), true);
    assert.equal(unlockCharter(state, bus, 'crop_rotation'), true);
    assert.equal(unlockCharter(state, bus, 'guild_charter'), true);

    assert.equal(getMaxWishlistCount(state), 14);
    const afterExp = getExpeditionStats(state);
    assert.equal(afterExp.cargoCapacity, baseExp.cargoCapacity + 25);
    assert.equal(afterExp.tripDays, 1);

    const afterSan = computeSanitationSummary(state);
    assert.ok(afterSan.cleaningCapacity > baseSan.cleaningCapacity);
    assert.equal(getCharterBathCleanMult(state), 1.2);
    assert.equal(getCharterSanitationSickMult(state), 0.75);

    const afterSalary = computeDailySalariesSummary(state).totalDailySalary;
    assert.ok(afterSalary < baseSalary);
    state.day = 7;
    assert.equal(shouldSkipSoldierRationToday(state), true);
    const meatBefore = state.resources.bread;
    tickDefenseDaily(state, bus);
    assert.equal(state.resources.bread, meatBefore);

    assert.ok(getUpgradeDurationSec(tp1, state) < baseUpgDur);
    assert.equal(upgradeBuilding(state, bus, bath.id), true);
    assert.equal(bath.upgradeDurationSec, getUpgradeDurationSec(bath, state));

    assert.equal(getCharterCropWearMult(state), 0.7);
    const boostedMerchant = spawnVisitingMerchant(state, 'agri');
    assert.ok(boostedMerchant.buying[0].price >= baseSellPrice);
    assert.equal(CHARTER_LIST.length, 8);
  });

  it('enforces decree mutual exclusion, 2-day cooldown, relief_edict funding check, and tax/morale tradeoffs', () => {
    const state = makeRichTestState();
    const bus = new EventBus();
    state.resources.gold = 20;

    const baseMorale = computeDetailedMorale(state).netTarget;
    assert.equal(setActiveDecree(state, bus, 'relief_edict'), true);
    assert.equal(state.charters!.decreeCooldownDays, DECREE_COOLDOWN_DAYS);
    assert.equal(computeDetailedMorale(state).netTarget, Math.min(100, baseMorale + 6));

    // Cooldown prevents immediate switch or clear
    assert.equal(setActiveDecree(state, bus, 'corvee_drive'), false);
    assert.equal(setActiveDecree(state, bus, null), false);

    // Day 1 upkeep succeeds (20 - 12 = 8)
    tickChartersDaily(state, bus);
    assert.equal(state.resources.gold, 8);
    assert.equal(state.charters!.reliefSuspended, false);
    assert.equal(computeDetailedMorale(state).decreeMoraleDelta, 6);

    // Day 2 upkeep insufficient (<12) -> suspended, never negative
    tickChartersDaily(state, bus);
    assert.equal(state.resources.gold, 8);
    assert.equal(state.charters!.reliefSuspended, true);
    assert.equal(computeDetailedMorale(state).decreeMoraleDelta, 0);
    assert.equal(state.charters!.decreeCooldownDays, 0);

    // Switch to martial_austerity -> tax -10%
    const normalEst = estimateDailyTaxRevenue(state, 100);
    assert.equal(setActiveDecree(state, bus, 'martial_austerity'), true);
    const martialEst = estimateDailyTaxRevenue(state, 100);
    assert.ok(martialEst < normalEst);
  });

  it('keeps unpaid salary (-6) and winter unheated (-8) morale penalties active across frames', () => {
    const state = makeRichTestState();
    const bus = new EventBus();
    clearGrassPlot(state, 5, 5, 6, 4);
    assert.equal(placeBuilding(state, bus, 'town_hall', 5, 5), true);
    const hall = state.buildings.find((b) => b.type === 'town_hall')!;
    completeBuildingConstruction(state, bus, hall);
    hall.assignedWorkerIds.push(state.townies[0].id);

    state.day = 12;
    state.season = 'autumn';
    state.economy.taxRatePct = 0;
    state.resources.gold = 0;
    state.resources.charcoal = 0;
    state.resources.log = 0;
    state.dayProgress = 0.99;

    const baseTarget = computeDetailedMorale(state).netTarget;
    tickEconomy(state, bus, DAY_DURATION_SEC * 0.05);

    assert.ok((state.economy.unpaidSalaryDays ?? 0) >= 1);
    assert.equal(state.economy.lastWinterUnheated, true);
    const afterMorale = computeDetailedMorale(state);
    assert.equal(afterMorale.unpaidSalaryPenalty, 6);
    assert.equal(afterMorale.winterColdPenalty, 8);
    assert.ok(afterMorale.netTarget < baseTarget);

    // Simulate subsequent frame smoothing: target remains penalized instead of rebounding
    const targetRightAfter = state.economy.targetHappiness;
    tickEconomy(state, bus, 0.5);
    assert.equal(state.economy.targetHappiness, targetRightAfter);
  });

  it('matches estimateDailyTaxRevenue with actual tickEconomy daily tax settlement', () => {
    const state = makeRichTestState();
    const bus = new EventBus();
    clearGrassPlot(state, 4, 4, 14, 10);
    assert.equal(placeBuilding(state, bus, 'market', 4, 4), true);
    assert.equal(placeBuilding(state, bus, 'tavern', 7, 4), true);
    assert.equal(placeBuilding(state, bus, 'grand_plaza', 10, 4), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    state.resources.clothes = 5;
    state.resources.gold = 100;
    state.economy.taxRatePct = 100;
    const expected = estimateDailyTaxRevenue(state, 100, true);

    state.dayProgress = 0.99;
    tickEconomy(state, bus, DAY_DURATION_SEC * 0.05);
    assert.equal(state.economy.lastDayTaxIncome, expected);
  });

  it('validates per-pool storage limits so general goods cannot borrow empty grain/cellar/metal slots', () => {
    const state = makeRichTestState();
    const bus = new EventBus();
    clearGrassPlot(state, 4, 4, 8, 6);
    assert.equal(placeBuilding(state, bus, 'granary', 4, 4), true);
    const granary = state.buildings.find((b) => b.type === 'granary')!;
    completeBuildingConstruction(state, bus, granary);

    // Fill general pool (320) completely with logs while grain pool remains empty
    state.resources.log = 320;
    for (const k of Object.keys(state.resources) as (keyof typeof state.resources)[]) {
      if (k !== 'log' && k !== 'gold' && k !== 'water') state.resources[k] = 0;
    }

    // General good 'stone' cannot fit even though aggregate warehouse shows empty grain space
    assert.equal(canBatchFitStoragePools(state, { stone: 10 }).ok, false);
    // Grain good 'wheat' fits cleanly inside granary pool
    assert.equal(canBatchFitStoragePools(state, { wheat: 10 }).ok, true);

    // Visiting merchant preview blocks buying 'stone' when general pool is full
    assert.equal(placeBuilding(state, bus, 'trading_post', 8, 4), true);
    const tp = state.buildings.find((b) => b.type === 'trading_post')!;
    completeBuildingConstruction(state, bus, tp);
    tp.assignedWorkerIds.push(state.townies[0].id);
    const m = spawnVisitingMerchant(state, 'miner');
    m.selling = [{ resource: 'stone', price: 4, stock: 20, maxStock: 20, discount: false }];
    state.resources.gold = 500;
    const prev = previewTradeCart(state, { sell: {}, buy: { stone: 5 } }, m.id);
    assert.equal(prev.canConfirm, false);
  });

  it('caps herbary gold, uses all 11 foods in EATING fallback, excludes non-workshops from tools, and excludes wounded soldiers from escort discount', () => {
    const state = makeRichTestState();
    const bus = new EventBus();
    clearGrassPlot(state, 4, 4, 14, 8);

    // 1. Herbary gold respects treasury cap
    assert.equal(placeBuilding(state, bus, 'herbary', 4, 4), true);
    const herbary = state.buildings.find((b) => b.type === 'herbary')!;
    completeBuildingConstruction(state, bus, herbary);
    herbary.inputBuffer.herbs = 5;
    state.resources.gold = getGoldCapacity(state);
    const shopper = state.townies[0];
    shopper.state = 'BUYING_HERBS';
    shopper.actionTimer = 0.01;
    shopper.job = { kind: 'herbary', targetBuildingId: herbary.id };
    handleTownieLifeState(state, bus, 0.1, shopper, buildSimIndex(state));
    assert.equal(state.resources.gold, getGoldCapacity(state));

    // 2. Non-preDeducted EATING fallback eats milk/grapes/cheese/honey/grape_juice
    for (const k of Object.keys(state.resources) as (keyof typeof state.resources)[]) {
      if (k !== 'gold' && k !== 'water') state.resources[k] = 0;
    }
    state.resources.cheese = 1;
    const eater = state.townies[1];
    eater.state = 'EATING';
    eater.actionTimer = 0.01;
    eater.hunger = 90;
    eater.job = { kind: 'eat', targetBuildingId: herbary.id, preDeducted: false };
    handleTownieLifeState(state, bus, 0.1, eater, buildSimIndex(state));
    assert.equal(state.resources.cheese, 0);
    assert.equal(eater.hunger, 0);

    // 3. Tools activeSites excludes town_hall, church, herbary, barracks, watchtower
    assert.equal(placeBuilding(state, bus, 'town_hall', 7, 4), true);
    assert.equal(placeBuilding(state, bus, 'church', 10, 4), true);
    assert.equal(placeBuilding(state, bus, 'barracks', 12, 4), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);
    assert.equal(getToolsEfficiencyInfo(state).activeSites, 0);

    // 4. Escort discount ignores WOUNDED/HEALING soldiers and auto-expedition shares exact discount
    const baseFee = calcExpeditionEscortFee(state, 50);
    state.defense!.soldiers.push({
      id: 'sol_wounded',
      name: '傷兵丙',
      soldierClass: 'swordsman',
      x: 5,
      y: 5,
      prevX: 5,
      prevY: 5,
      path: [],
      facing: 1,
      walkPhase: 0,
      hp: 10,
      maxHp: 100,
      gearDurability: 100,
      state: 'WOUNDED',
      barracksId: state.buildings.find((b) => b.type === 'barracks')!.id,
      stationBuildingId: null,
      attackCooldown: 0,
    });
    assert.equal(calcExpeditionEscortFee(state, 50), baseFee);
    state.defense!.soldiers[0].state = 'PATROL';
    assert.ok(calcExpeditionEscortFee(state, 50) < baseFee);

    // Auto-expedition and manual dispatch use deterministic allocateId
    assert.equal(placeBuilding(state, bus, 'trading_post', 4, 7), true);
    const tp = state.buildings.find((b) => b.type === 'trading_post')!;
    completeBuildingConstruction(state, bus, tp);
    tp.assignedWorkerIds.push(state.townies[0].id);
    state.resources.gold = 400;
    state.resources.bread = 50;
    assert.equal(dispatchExpedition(state, bus, { sell: { bread: 10 }, buy: {} }), true);
    assert.ok(state.trade!.activeExpeditions![0].id.startsWith('exp_'));

    state.trade!.autoExpedition = {
      enabled: true,
      sellAbove: { bread: 10 },
      buyBelow: {},
      minReserveGold: 100,
    };
    assert.equal(tryDispatchAutoExpeditions(state, bus), false); // maxConcurrent = 1
  });

  it('migrates legacy saves without charters field and scrubs invalid charter/decree IDs', () => {
    const state = makeRichTestState();
    delete state.charters;
    delete state.economy.lastWinterUnheated;
    const json = exportStateJson(state);
    const loaded = importStateJson(json)!;
    assert.ok(loaded.charters);
    assert.deepEqual(loaded.charters!.unlockedIds, []);
    assert.equal(loaded.charters!.activeDecreeId, null);
    assert.equal(loaded.economy.lastWinterUnheated, false);

    // Inject unknown IDs
    (loaded.charters as { unlockedIds: string[]; activeDecreeId: string | null }).unlockedIds.push(
      'fake_charter'
    );
    (loaded.charters as { activeDecreeId: string | null }).activeDecreeId = 'bad_decree';
    const cleaned = importStateJson(exportStateJson(loaded))!;
    assert.deepEqual(cleaned.charters!.unlockedIds, []);
    assert.equal(cleaned.charters!.activeDecreeId, null);
  });

  it('applies crop_rotation wear reduction when harvesting without fertilizer', () => {
    const state = makeRichTestState();
    const bus = new EventBus();
    clearGrassPlot(state, 4, 4, 6, 6);
    assert.equal(placeBuilding(state, bus, 'farm', 4, 4), true);
    const farm = state.buildings.find((b) => b.type === 'farm')!;
    completeBuildingConstruction(state, bus, farm);
    farm.soilFertility = 80;
    state.season = 'spring';
    state.weather = 'clear';
    state.charters = { unlockedIds: ['crop_rotation'], activeDecreeId: null, decreeCooldownDays: 0 };

    const worker = state.townies[0];
    farm.assignedWorkerIds.push(worker.id);
    worker.workBuildingId = farm.id;
    worker.state = 'WORKING';
    worker.actionTimer = 0.01;
    worker.job = { kind: 'work', targetBuildingId: farm.id };
    handleTownieWorkState(state, bus, 0.1, worker, 1.0, 1.0, buildSimIndex(state));

    // Normal wear=5 * 0.7 = 3.5 -> rounded 4 -> 80 - 4 = 76
    assert.equal(farm.soilFertility, 76);
  });
});
