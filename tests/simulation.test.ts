import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus';
import { MessageLog } from '../src/core/MessageLog';
import { gridCenterToWorld, worldToGrid } from '../src/world/IsoMath';
import { planRoadPath, findPathToAny } from '../src/world/Pathfinder';
import { sortIsometricItems } from '../src/world/IsoSort';
import { createInitialGameState, generateRandomTownName, MEDIEVAL_TOWN_NAMES } from '../src/simulation/GameState';
import {
  addGoldCapped,
  cancelBuildingUpgrade,
  canStoreResource,
  completeBuildingConstruction,
  completeBuildingUpgrade,
  demolishAt,
  discardResource,
  getActiveRecipe,
  getAgeStageInfo,
  getArtisanRepairCost,
  getBuildingMaxWorkers,
  getBuildingRequiredInputs,
  getGoldCapacity,
  getManualRepairCost,
  getRecipeForSlot,
  getStoragePoolBreakdown,
  getUpgradeCost,
  getUpgradeDurationSec,
  getWarehouseCapacity,
  igniteBuilding,
  isProtectedByFireTower,
  placeBuilding,
  placeRoadBatch,
  repairDamagedBuilding,
  scanBuildingHotspots,
  setBuildingRecipe,
  setBuildingSlotRecipe,
  setBuildingTargetWorkers,
  setCustomResourceCap,
  tickEnvironmentRegrowth,
  tickFires,
  toggleResourceCapAuto,
  treatCropPest,
  upgradeBuilding,
} from '../src/simulation/BuildingSystem';
import { computeSeasonForDay, syncSeasonState } from '../src/simulation/SeasonSystem';
import {
  BASKET_CARRYABLE_RESOURCES,
  BUILD_MENU_ORDER,
  BUILD_UI_CATEGORIES,
  BUILDINGS,
  getResourceStoragePool,
  HEAVY_CART_RESOURCES,
  RESOURCE_LIST,
} from '../src/simulation/ResourceDef';
import {
  getConnectedDepositCluster,
  getForestWoodSummary,
  getNearbyDepositSummary,
  getTile,
  getTileRoadTier,
  isTileBridge,
  isTileWalkable,
} from '../src/world/WorldMap';
import { cancelTownieJob, tickTownies } from '../src/simulation/TownieAI';
import {
  findBestHaulJob,
  getCartLogisticsInfo,
  getHaulBatchLimit,
  getNearestFoodHub,
} from '../src/simulation/LogisticsManager';
import {
  COIN_RECAST_COST,
  computeCivicHappinessBonus,
  computeDailySalariesSummary,
  computeDetailedMorale,
  computeSanitationSummary,
  getEffectiveInflationMult,
  getEffectiveTaxRatePct,
  getServiceCapacitySummary,
  getToolsEfficiencyInfo,
  getTotalFoodCount,
  getTownHallTaxMult,
  hasActiveExchequer,
  recastExcessGoldOneShot,
  recastGoldToBar,
  setRecastBatchCount,
  setTaxLevel,
  setTaxRatePct,
  tickEconomy,
  tickInflationDaily,
  tickWeatherDaily,
} from '../src/simulation/EconomySystem';
import {
  dispatchExpedition,
  executeManualTrade,
  executeTradeCart,
  getAutoExpeditionConfig,
  getCaravanWaitDays,
  getExpeditionStats,
  getMaxWishlistCount,
  getPendingDeliveryQty,
  getTradingPostStagedAmount,
  getTradingPostStats,
  isAutoTradeUnlocked,
  previewExpedition,
  previewTradeCart,
  setAutoExpeditionEnabled,
  setAutoExpeditionReserveGold,
  setAutoExpeditionRule,
  setAutoTradeRule,
  spawnVisitingCaravans,
  spawnVisitingMerchant,
  tickTradeDaily,
  toggleAutoTradeRuleEnabled,
  toggleRequestedResource,
  tryDispatchAutoExpeditions,
} from '../src/simulation/TradeSystem';
import { getCurrentTownTitle } from '../src/simulation/AlmanacSystem';
import {
  clearAllSaves,
  exportStateJson,
  importStateJson,
  listAllSlotMeta,
  loadFromSlot,
  saveToSlot,
} from '../src/storage/SaveManager';
import { compressStringToBase64, decompressBase64ToString } from '../src/storage/Compression';

// Use explicit 32x32 helper for coordinate-fixed mid-map integration tests
const makeTestState = () => createInitialGameState({ mapSize: 32, terrain: 'valley' });

describe('IsoMath 2:1 coordinate projection', () => {
  it('round-trips tile centers accurately across the 32x32 grid', () => {
    for (let y = 0; y < 32; y += 3) {
      for (let x = 0; x < 32; x += 3) {
        const w = gridCenterToWorld(x, y);
        const g = worldToGrid(w.x, w.y);
        assert.equal(g.x, x);
        assert.equal(g.y, y);
      }
    }
  });
});

describe('Pathfinder A* with road weights', () => {
  it('finds a valid walkable path between two tiles avoiding buildings', () => {
    const state = makeTestState();
    const path = findPathToAny(state, { x: 13, y: 14 }, [{ x: 18, y: 16 }]);
    assert.ok(path !== null && path.length > 0, 'Expected valid path');
    const last = path[path.length - 1];
    assert.deepEqual(last, { x: 18, y: 16 });
  });
});

describe('BuildingSystem placement & demolition', () => {
  it('places a blueprint deducting gold only, refunds 100% on blueprint cancel, and refunds 50% after construction', () => {
    const bus = new EventBus();
    const state = makeTestState();
    const beforeGold = state.resources.gold;
    const beforeLog = state.resources.log;

    // 1. Blueprint placement deducts gold upfront, keeps logs in warehouse until hauled
    const placed = placeBuilding(state, bus, 'woodcutter', 11, 14);
    assert.equal(placed, true);
    assert.equal(state.resources.gold, beforeGold - 10);
    assert.equal(state.resources.log, beforeLog);

    // 2. Canceling unconstructed blueprint refunds 100% gold & any delivered materials
    const b = state.buildings.find((x) => x.x === 11 && x.y === 14)!;
    b.constructionDelivered = { log: 1 };
    state.resources.log -= 1;
    const canceled = demolishAt(state, bus, 11, 14, cancelTownieJob);
    assert.equal(canceled, true);
    assert.equal(state.resources.gold, beforeGold);
    assert.equal(state.resources.log, beforeLog);

    // 3. Constructing then demolishing refunds 50%
    assert.equal(placeBuilding(state, bus, 'woodcutter', 11, 14), true);
    const b2 = state.buildings.find((x) => x.x === 11 && x.y === 14)!;
    completeBuildingConstruction(state, bus, b2);
    state.resources.log -= 2; // simulate hauled material spent at site
    const demolished = demolishAt(state, bus, 11, 14, cancelTownieJob);
    assert.equal(demolished, true);
    assert.equal(state.resources.gold, beforeGold - 5);
    assert.equal(state.resources.log, beforeLog - 1);
  });

  it('prevents demolishing the last warehouse', () => {
    const bus = new EventBus();
    const state = makeTestState();
    const demolished = demolishAt(state, bus, 14, 14, cancelTownieJob);
    assert.equal(demolished, false);
  });
});

describe('4-Day Dual Production Chain, Auto-Tax, Save/Load & Critical Alerts', () => {
  it('runs wood + bread logistics, collects daily tax, survives mid-run save/load with zero negative reservations', () => {
    const bus = new EventBus();
    let state = makeTestState();

    const placements: [any, number, number][] = [
      ['woodcutter', 11, 14],
      ['sawmill', 11, 16],
      ['farm', 17, 17],
      ['bakery', 14, 20],
      ['townhouse', 17, 11],
    ];
    for (const [type, x, y] of placements) {
      assert.equal(placeBuilding(state, bus, type, x, y), true);
    }

    const startGold = state.resources.gold;
    const startPlank = state.resources.plank;

    for (let i = 0; i < 1200; i++) {
      state.tick += 1;
      tickEnvironmentRegrowth(state, 0.1);
      tickTownies(state, bus, 0.1);
      tickEconomy(state, bus, 0.1);

      if (i === 600) {
        const snap = exportStateJson(state);
        const restored = importStateJson(snap);
        assert.ok(restored !== null, 'Save/Load restore failed');
        state = restored;
      }
    }

    assert.ok(state.day >= 4, 'Expected at least 4 game days');
    assert.ok(state.resources.gold > startGold, 'Auto-tax should increase gold');
    assert.ok(state.resources.plank > startPlank, 'Sawmill should produce planks');
    assert.ok(state.resources.bread > 0, 'Bakery chain should sustain bread');

    for (const b of state.buildings) {
      for (const v of Object.values(b.reservedIn)) {
        assert.ok((v ?? 0) >= 0, `Negative reservedIn on ${b.id}`);
      }
      for (const v of Object.values(b.reservedOut)) {
        assert.ok((v ?? 0) >= 0, `Negative reservedOut on ${b.id}`);
      }
    }
  });

  it('triggers critical alert when all foods run out and residents are hungry', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.bread = 0;
    state.resources.fish = 0;
    state.resources.raw_meat = 0;
    state.resources.cured_meat = 0;
    setTaxLevel(state, bus, 'very_high');

    let criticalCount = 0;
    bus.on('alert:critical', () => {
      criticalCount += 1;
    });

    for (let i = 0; i < 350; i++) {
      state.tick += 1;
      tickTownies(state, bus, 0.1);
      tickEconomy(state, bus, 0.1);
    }

    assert.ok(criticalCount >= 1, 'Expected critical alert on famine/low happiness');
  });
});

describe('MessageLog filtering', () => {
  it('stores and filters town log entries cleanly', () => {
    const log = new MessageLog();
    log.push(1, 'info', '開局');
    log.push(2, 'economy', '收稅 +18');
    log.push(3, 'alert', '糧倉斷糧', { gx: 14, gy: 14 });

    assert.equal(log.getLatest()?.category, 'alert');
    assert.equal(log.getAll('economy').length, 1);
    assert.equal(log.getAll('all').length, 3);
  });
});

describe('IsoSort topological Z-ordering for adjacent multi-tile buildings', () => {
  it('orders adjacent 2x2 buildings and surrounding townies without clipping cycles', () => {
    const backBuilding = { id: 'B_back', minX: 14, maxX: 16, minY: 14, maxY: 16, depth: 31.5 };
    const rightAdj = { id: 'B_right', minX: 16, maxX: 18, minY: 14, maxY: 16, depth: 33.5 };
    const frontAdj = { id: 'B_front', minX: 14, maxX: 16, minY: 16, maxY: 18, depth: 33.5 };
    const townieBehind = { id: 'T_behind', minX: 14.35, maxX: 14.65, minY: 13.35, maxY: 13.65, depth: 29 };
    const townieInFront = { id: 'T_front', minX: 14.35, maxX: 14.65, minY: 16.35, maxY: 16.65, depth: 32 };

    const sorted = sortIsometricItems([
      rightAdj,
      townieInFront,
      backBuilding,
      frontAdj,
      townieBehind,
    ]);
    const idx = (id: string) => sorted.findIndex((x) => x.id === id);

    assert.ok(idx('T_behind') < idx('B_back'), 'Townie behind must draw before back building');
    assert.ok(idx('B_back') < idx('B_right'), 'Back building must draw before +X adjacent building');
    assert.ok(idx('B_back') < idx('B_front'), 'Back building must draw before +Y adjacent building');
    assert.ok(idx('B_back') < idx('T_front'), 'Back building must draw before townie in front');
  });
});

describe('Road Start-to-End Planner & Cobble Road Upgrade', () => {
  it('plans a multi-tile dirt road and upgrades it to cobble road', () => {
    const bus = new EventBus();
    const state = makeTestState();
    const goldBefore = state.resources.gold;

    const plan = planRoadPath(state, { x: 10, y: 14 }, { x: 12, y: 16 }, 1);
    assert.equal(plan.reachable, true);
    assert.ok(plan.newTiles.length >= 5);

    const built = placeRoadBatch(state, bus, plan.tiles, 'road');
    assert.equal(built, plan.newTiles.length);
    assert.equal(state.resources.gold, goldBefore - built);

    const cobblePlan = planRoadPath(state, { x: 10, y: 14 }, { x: 11, y: 14 }, 2);
    assert.equal(cobblePlan.reachable, true);
    assert.equal(cobblePlan.newTiles.length, 2);
    assert.equal(cobblePlan.stoneCost, 2);
    const upgraded = placeRoadBatch(state, bus, cobblePlan.tiles, 'cobble_road');
    assert.equal(upgraded, 2);
  });
});

describe('Phase 2 Civic Happiness & Windmill-Bakery Flour Chain', () => {
  it('applies civic happiness bonus from Well & Market and mills Wheat -> Flour -> Bread', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.stone = 20;
    state.resources.plank = 40;
    state.resources.gold = 250;

    assert.equal(placeBuilding(state, bus, 'well', 12, 13), true);
    assert.equal(placeBuilding(state, bus, 'market', 17, 17), true);
    assert.equal(placeBuilding(state, bus, 'windmill', 11, 14), true);
    assert.equal(placeBuilding(state, bus, 'bakery', 11, 17), true);

    for (let i = 0; i < 400; i++) {
      state.tick += 1;
      tickTownies(state, bus, 0.1);
      tickEconomy(state, bus, 0.1);
    }

    assert.equal(state.economy.civicBonus, 8, 'Well (+2) + Market (+5) + Clean Sanitation (+1) = +8 civic bonus');
    assert.ok(state.economy.targetHappiness >= 70);
  });
});

describe('v1.3 & v1.6 Complete Medieval Industries (Blacksmith, 3-Stage Textile, Brewery+OnDemandWater, Town Hall)', () => {
  it('crafts Tools, processes Wool -> Fabric -> Clothes, brews Ale from Well Water without bloating warehouse', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 500;
    state.resources.plank = 60;
    state.resources.stone = 40;
    state.resources.tools = 8;
    state.resources.iron_ingot = 8;
    state.resources.charcoal = 8;
    state.resources.log = 20;
    state.resources.wool = 6;
    state.resources.wheat = 8;
    state.resources.bread = 65;

    assert.equal(placeBuilding(state, bus, 'well', 13, 13), true);
    assert.equal(placeBuilding(state, bus, 'townhouse', 17, 11), true);
    assert.equal(placeBuilding(state, bus, 'townhouse', 11, 11), true);
    assert.equal(placeBuilding(state, bus, 'blacksmith', 11, 14), true);
    assert.equal(placeBuilding(state, bus, 'weaver', 11, 17), true);
    assert.equal(placeBuilding(state, bus, 'tailor', 14, 20), true);
    assert.equal(placeBuilding(state, bus, 'brewery', 11, 20), true);
    assert.equal(placeBuilding(state, bus, 'town_hall', 17, 17), true);

    const toolsBefore = state.resources.tools;
    const clothesBefore = state.resources.clothes;
    const aleBefore = state.resources.ale;

    for (let i = 0; i < 1500; i++) {
      state.tick += 1;
      tickEnvironmentRegrowth(state, 0.1);
      tickTownies(state, bus, 0.1);
      tickEconomy(state, bus, 0.1);
    }

    assert.ok(state.resources.tools > toolsBefore, 'Blacksmith should craft tools');
    assert.ok(state.resources.clothes > clothesBefore, 'Weaver -> Tailor chain should produce clothes');
    assert.ok(state.resources.ale > aleBefore, 'Brewery should brew ale using on-demand water from Well');
    assert.equal(state.resources.water, 0, 'Water should stay at wells/workshops and never bloat warehouse');
    assert.ok(state.economy.civicBonus >= 8, 'Town Hall & Sanitation should contribute >= +8 civic bonus');
  });
});

describe('v1.4 & v1.7 Map Sizes, Difficulties & Terrain Presets', () => {
  it('generates valid starter villages across 32, 48, 64, and 80 (extra-large) maps and difficulties', () => {
    const sizes: (32 | 48 | 64 | 80)[] = [32, 48, 64, 80];
    const presets: ('valley' | 'plains' | 'archipelago' | 'highlands')[] = [
      'valley',
      'plains',
      'archipelago',
      'highlands',
    ];
    for (const mapSize of sizes) {
      for (const terrain of presets) {
        const s = createInitialGameState({ mapSize, terrain, seed: 12345 });
        assert.equal(s.mapSize, mapSize);
        assert.equal(s.tiles.length, mapSize * mapSize);
        assert.equal(s.buildings.length, 5);
        assert.equal(s.townies.length, 12);
        assert.ok(s.wildlife.length >= 6, 'Should spawn forest wildlife on every map');
      }
    }

    const easyState = createInitialGameState({ mapSize: 48, terrain: 'valley', difficulty: 'easy' });
    const hardState = createInitialGameState({ mapSize: 48, terrain: 'valley', difficulty: 'hard' });
    assert.ok(easyState.resources.gold > hardState.resources.gold, 'Easy should start with more gold than Hard');
  });
});

describe('v1.5 Worker Pause & v1.9 Timed Building Upgrade', () => {
  it('pauses production when targetWorkers is set to 0 and upgrades constructed buildings after hauling & work', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 400;
    state.resources.plank = 50;
    state.resources.stone = 30;
    state.resources.log = 30;
    state.resources.tools = 10;

    assert.equal(placeBuilding(state, bus, 'bakery', 11, 14), true);
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    assert.equal(bakery.isConstructed, false);

    completeBuildingConstruction(state, bus, bakery);
    tickTownies(state, bus, 0.1);
    assert.equal(bakery.assignedWorkerIds.length, 2);

    setBuildingTargetWorkers(state, bus, bakery.id, 0);
    tickTownies(state, bus, 0.1);
    assert.equal(bakery.assignedWorkerIds.length, 0);
    assert.ok(bakery.statusText.includes('停工'));

    const goldBeforeUpgrade = state.resources.gold;
    const upgCost = getUpgradeCost(bakery);
    assert.ok(getUpgradeDurationSec(bakery) >= 8);

    // Start upgrade -> test cancel refund first
    assert.equal(upgradeBuilding(state, bus, bakery.id), true);
    assert.equal(bakery.isUpgrading, true);
    assert.equal(bakery.level, 1);
    assert.equal(state.resources.gold, goldBeforeUpgrade - (upgCost.gold ?? 0));
    assert.equal(cancelBuildingUpgrade(state, bus, bakery.id, cancelTownieJob), true);
    assert.equal(bakery.isUpgrading, false);
    assert.equal(state.resources.gold, goldBeforeUpgrade);

    // Restart upgrade & let townies deliver + complete upgrade
    assert.equal(upgradeBuilding(state, bus, bakery.id), true);
    for (let i = 0; i < 450; i++) {
      tickEnvironmentRegrowth(state, 0.1, bus);
      tickTownies(state, bus, 0.1);
      if ((bakery.level as number) === 2) break;
    }
    assert.equal(bakery.level, 2);
    assert.equal(bakery.isUpgrading, false);
    assert.equal(getBuildingMaxWorkers(bakery), 3);
  });
});

describe('v1.6 & v1.7 Construction, Regrowth, Hunter->Smokehouse/Tannery->Cobbler, Cap & Discard', () => {
  it('constructs a townhouse via townies before spawning its new residents', () => {
    const bus = new EventBus();
    const state = makeTestState();
    const startPop = state.townies.length;

    assert.equal(placeBuilding(state, bus, 'townhouse', 17, 11), true);
    const house = state.buildings.find((b) => b.x === 17 && b.y === 11)!;
    assert.equal(house.isConstructed, false);
    assert.equal(state.townies.length, startPop);

    for (let i = 0; i < 200; i++) {
      state.tick += 1;
      tickTownies(state, bus, 0.1);
    }
    assert.equal(house.isConstructed, true);
    assert.equal(state.townies.length, startPop + 3);
  });

  it('fells forest trees to stump (0) and regrows them over time', () => {
    const state = makeTestState();
    const forestTile = state.tiles.find((t) => t.terrain === 'forest')!;
    forestTile.treeHealth = 0;
    tickEnvironmentRegrowth(state, 10);
    assert.ok(forestTile.treeHealth > 15 && forestTile.treeHealth < 50);
    tickEnvironmentRegrowth(state, 50);
    assert.equal(forestTile.treeHealth, 100);
  });

  it('runs Hunter Lodge -> Smokehouse (preserved cured_meat) & Tannery -> Cobbler (boots)', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 500;
    state.resources.plank = 80;
    state.resources.stone = 40;
    state.resources.tools = 8;
    state.resources.log = 20;
    state.resources.bread = 40;

    assert.equal(placeBuilding(state, bus, 'townhouse', 17, 11), true);
    assert.equal(placeBuilding(state, bus, 'townhouse', 11, 11), true);
    assert.equal(placeBuilding(state, bus, 'well', 13, 13), true);
    assert.equal(placeBuilding(state, bus, 'hunter_lodge', 10, 14), true);
    assert.equal(placeBuilding(state, bus, 'smokehouse', 11, 17), true);
    assert.equal(placeBuilding(state, bus, 'tannery', 14, 20), true);
    assert.equal(placeBuilding(state, bus, 'cobbler', 17, 17), true);
    if (state.wildlife.length > 0) {
      state.wildlife[0].x = 9;
      state.wildlife[0].y = 14;
    }

    let sawCuredMeat = false;
    let sawBoots = false;
    for (let i = 0; i < 2200; i++) {
      state.tick += 1;
      tickEnvironmentRegrowth(state, 0.1);
      tickTownies(state, bus, 0.1);
      tickEconomy(state, bus, 0.1);
      if (state.resources.cured_meat > 0) sawCuredMeat = true;
      if (state.resources.boots > 0) sawBoots = true;
      if (sawCuredMeat && sawBoots) break;
    }

    assert.ok(sawCuredMeat, 'Smokehouse should produce non-perishable cured_meat');
    assert.ok(sawBoots, 'Tannery -> Cobbler chain should produce boots');
  });

  it('enforces warehouse cap (320 + town_hall 140), supports resource discard, and keeps cured_meat unspoiled', () => {
    const bus = new EventBus();
    const state = makeTestState();
    assert.equal(getWarehouseCapacity(state), 320);

    // Town Hall adds +140 storage capacity when constructed
    state.resources.gold = 500;
    assert.equal(placeBuilding(state, bus, 'town_hall', 11, 11), true);
    const hall = state.buildings.find((b) => b.type === 'town_hall')!;
    completeBuildingConstruction(state, bus, hall);
    assert.equal(getWarehouseCapacity(state), 460);

    state.resources.log = 260;
    state.resources.plank = 210;
    assert.equal(canStoreResource(state, 'log'), false, 'Full warehouse+hall blocks storage');
    assert.equal(canStoreResource(state, 'water'), true, 'Water is exempt from warehouse storage');

    const dropped = discardResource(state, bus, 'log', 50);
    assert.equal(dropped, 50);
    assert.equal(state.resources.log, 210);

    state.resources.bread = 32;
    state.resources.cured_meat = 32;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.ok(state.resources.bread < 32, 'Surplus perishable bread spoils');
    assert.equal(state.resources.cured_meat, 32, 'Cured meat should never spoil');
  });
});

describe('v1.8.0 optimizations, seasons, fire watchtower & custom caps', () => {
  it('plans long cross-map paths on 80x80 maps using Binary-Heap A*', () => {
    const bigState = createInitialGameState({ mapSize: 80, terrain: 'plains' });
    const plan = planRoadPath(bigState, { x: 8, y: 8 }, { x: 70, y: 70 }, 1);
    assert.equal(plan.reachable, true);
    assert.ok(plan.tiles.length > 80);

    const path = findPathToAny(bigState, { x: 8, y: 8 }, [{ x: 70, y: 70 }]);
    assert.ok(path !== null && path.length > 80);
  });

  it('cycles 4 seasons every 4 days, pauses farms & trees in winter, and burns heating fuel', () => {
    const bus = new EventBus();
    const state = makeTestState();
    let dirtyEmits = 0;
    bus.on('terrain:dirty', () => {
      dirtyEmits++;
    });

    assert.deepEqual(computeSeasonForDay(1), { season: 'spring', year: 1 });
    assert.deepEqual(computeSeasonForDay(5), { season: 'summer', year: 1 });
    assert.deepEqual(computeSeasonForDay(9), { season: 'autumn', year: 1 });
    assert.deepEqual(computeSeasonForDay(13), { season: 'winter', year: 1 });
    assert.deepEqual(computeSeasonForDay(17), { season: 'spring', year: 2 });

    // Advance into winter (day 12 -> 13)
    state.day = 12;
    syncSeasonState(state);
    assert.equal(state.season, 'autumn');
    state.resources.charcoal = 5;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.equal(state.day, 13);
    assert.equal(state.season, 'winter');
    assert.ok(dirtyEmits >= 1, 'Season rollover should emit terrain:dirty');
    assert.ok(state.resources.charcoal < 5, 'Winter heating should consume charcoal');

    // Trees do not regrow in winter
    const forestTile = state.tiles.find((t) => t.terrain === 'forest')!;
    forestTile.treeHealth = 10;
    tickEnvironmentRegrowth(state, 15);
    assert.equal(forestTile.treeHealth, 10);

    // Winter farms enter fallow state
    state.resources.plank = 50;
    state.resources.gold = 200;
    assert.equal(placeBuilding(state, bus, 'farm', 17, 17), true);
    const farm = state.buildings.find((b) => b.type === 'farm')!;
    completeBuildingConstruction(state, bus, farm);
    for (let i = 0; i < 60; i++) {
      tickTownies(state, bus, 0.1);
    }
    assert.match(farm.statusText, /冬季休耕/);
  });

  it('fire_tower fills its own cistern, protects nearby buildings, extinguishes fires, and repairs damage', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 400;
    state.resources.plank = 60;
    state.resources.stone = 40;
    state.resources.log = 40;
    state.resources.bread = 50;

    assert.equal(placeBuilding(state, bus, 'fire_tower', 13, 13), true);
    const tower = state.buildings.find((b) => b.type === 'fire_tower')!;
    completeBuildingConstruction(state, bus, tower);

    assert.equal(placeBuilding(state, bus, 'bakery', 17, 17), true);
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    completeBuildingConstruction(state, bus, bakery);

    // Assign workers & fill built-in cistern without any external Well
    for (let i = 0; i < 70; i++) {
      tickEnvironmentRegrowth(state, 0.1);
      tickTownies(state, bus, 0.1);
    }
    assert.ok(tower.assignedWorkerIds.length > 0, 'Fire Watchtower should receive firefighters');
    assert.ok((tower.outputBuffer.water ?? 0) >= 1, 'Fire Watchtower should fill built-in water pool');
    assert.equal(isProtectedByFireTower(state, bakery), true, 'Nearby bakery is inside fire protection radius');

    // Ignite bakery and verify firefighters extinguish it
    assert.equal(igniteBuilding(state, bus, bakery, '測試起火'), true);
    assert.equal(bakery.isOnFire, true);
    for (let i = 0; i < 150; i++) {
      tickEnvironmentRegrowth(state, 0.1);
      tickTownies(state, bus, 0.1);
      tickFires(state, bus, 0.1);
      if (!bakery.isOnFire) break;
    }
    assert.equal(bakery.isOnFire, false, 'Firefighters should extinguish burning bakery');
    assert.equal(bakery.isDamaged, false, 'Timely extinguishing should prevent structural damage');

    // Unextinguished fire transitions to isDamaged (受損停工) and can be repaired
    assert.equal(igniteBuilding(state, bus, bakery, '未及撲滅'), true);
    bakery.fireProgress = 99;
    tickFires(state, bus, 1.0);
    assert.equal(bakery.isOnFire, false);
    assert.equal(bakery.isDamaged, true);
    assert.equal(repairDamagedBuilding(state, bus, bakery.id), true);
    assert.equal(bakery.isDamaged, false);
  });

  it('respects custom per-resource caps and tracks dailyNetDelta', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.plank = 14;
    setCustomResourceCap(state, bus, 'plank', 15);
    assert.equal(canStoreResource(state, 'plank'), true);
    state.resources.plank = 15;
    assert.equal(canStoreResource(state, 'plank'), false, 'Custom cap stops production early');

    state.prevDaySnapshot = { plank: 10 };
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.equal(state.dailyNetDelta?.plank, 5);
  });
});

describe('v1.9.0 blueprints, staggered rest, building aging & repair_workshop', () => {
  it('allows placing blueprint without planks upfront, stalls construction until materials arrive, then completes', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 100;
    state.resources.log = 20;
    state.resources.plank = 0; // Insufficient planks initially!
    state.resources.stone = 20;

    // Can place bakery blueprint (needs plank:4) with gold only
    assert.equal(placeBuilding(state, bus, 'bakery', 11, 14), true);
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    assert.equal(bakery.isConstructed, false);

    // Simulate ticks without planks: builders cannot finish it yet
    for (let i = 0; i < 80; i++) {
      tickTownies(state, bus, 0.1);
    }
    assert.equal(bakery.isConstructed, false, 'Should remain waiting for missing planks');
    assert.match(bakery.statusText, /待運建材/);

    // Supply planks in warehouse -> haulers bring them -> workers build to completion
    state.resources.plank = 12;
    for (let i = 0; i < 250; i++) {
      tickTownies(state, bus, 0.1);
      if (bakery.isConstructed) break;
    }
    assert.equal(bakery.isConstructed, true, 'Bakery should complete once materials are delivered');
  });

  it('drains energy and triggers staggered home rest (WALK_TO_REST / RESTING) that restores energy', () => {
    const bus = new EventBus();
    const state = makeTestState();
    // Staggered initial energy across starter townies
    const energies = new Set(state.townies.map((t) => Math.round(t.energy ?? 0)));
    assert.ok(energies.size >= 3, 'Townies should start with staggered energy levels');

    const tired = state.townies[0];
    tired.energy = 10;
    tired.job = null;
    let sawResting = false;
    for (let i = 0; i < 220; i++) {
      tickTownies(state, bus, 0.1);
      if (tired.state === 'WALK_TO_REST' || tired.state === 'RESTING') {
        sawResting = true;
      }
      if (sawResting && tired.energy >= 95 && tired.state === 'IDLE') break;
    }
    assert.equal(sawResting, true, 'Low-energy townie should walk home and rest');
    assert.ok(tired.energy >= 90, 'Resting should restore townie energy');
  });

  it('ages buildings, reduces happiness/tax & increases fire multiplier, and supports repair_workshop & manual repair', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 300;
    state.resources.log = 40;
    state.resources.plank = 40;
    state.resources.stone = 40;
    state.resources.tools = 10;
    state.resources.bread = 50;

    // Fresh house baseline vs weathered/dilapidated house
    const freshAge = getAgeStageInfo(90);
    const oldAge = getAgeStageInfo(15);
    assert.equal(freshAge.taxMult, 1.0);
    assert.equal(oldAge.taxMult, 0.5);
    assert.equal(oldAge.fireMult, 3.0);
    assert.ok(oldAge.moodPenalty >= 4);

    // Build townhouse and wear it down
    assert.equal(placeBuilding(state, bus, 'townhouse', 17, 11), true);
    const house = state.buildings.find((b) => b.x === 17 && b.y === 11)!;
    completeBuildingConstruction(state, bus, house);
    house.condition = 15;
    tickFires(state, bus, 1.0);
    assert.ok((house.condition ?? 100) < 15, 'tickFires should progressively age buildings');

    // Manual repair restores to 100%
    const cost = getManualRepairCost(house);
    assert.ok((cost.plank ?? 0) >= 1 && (cost.gold ?? 0) >= 4);
    assert.equal(repairDamagedBuilding(state, bus, house.id), true);
    assert.equal(house.condition, 100);

    // Build repair_workshop -> dispatches artisan to maintain worn building automatically
    house.condition = 40;
    assert.equal(placeBuilding(state, bus, 'repair_workshop', 11, 14), true);
    const workshop = state.buildings.find((b) => b.type === 'repair_workshop')!;
    completeBuildingConstruction(state, bus, workshop);
    for (let i = 0; i < 350; i++) {
      tickTownies(state, bus, 0.1);
      if ((house.condition ?? 0) >= 100) break;
    }
    assert.ok(workshop.assignedWorkerIds.length > 0, 'Repair workshop should staff artisan');
    assert.ok((house.condition ?? 0) >= 99.5, 'Repair workshop artisan should restore aged building');
  });
});

describe('v2.0.0 Mineral Deposits, Multi-Recipe Smelting/Mining, Pottery Preservation & Hunter Arrow Fallback', () => {
  it('guarantees stone, clay, iron, and gold deposits across all map presets and supports recipe switching', () => {
    const bus = new EventBus();
    for (const terrain of ['valley', 'plains', 'archipelago', 'highlands'] as const) {
      const s = createInitialGameState({ mapSize: 32, terrain, seed: 4242 });
      const deps = new Set(s.tiles.map((t) => t.depositType).filter(Boolean));
      assert.ok(deps.has('stone'), `${terrain} should have stone`);
      assert.ok(deps.has('clay'), `${terrain} should have clay`);
      assert.ok(deps.has('iron'), `${terrain} should have iron`);
      assert.ok(deps.has('gold'), `${terrain} should have gold`);
    }

    const state = makeTestState();
    state.resources.gold = 500;
    state.resources.plank = 50;
    state.resources.stone = 40;
    state.resources.charcoal = 10;
    state.resources.gold_ore = 4;
    assert.equal(placeBuilding(state, bus, 'smelter', 11, 14), true);
    const smelter = state.buildings.find((b) => b.type === 'smelter')!;
    completeBuildingConstruction(state, bus, smelter);
    assert.equal(getActiveRecipe(smelter)?.output?.resource, 'iron_ingot');
    assert.equal(setBuildingRecipe(state, bus, smelter.id, 'smelt_gold'), true);
    assert.equal(getActiveRecipe(smelter)?.output?.resource, 'gold_bar');
  });

  it('halves perishable food spoilage when pottery is stocked and hunts safely without arrows', () => {
    const bus = new EventBus();
    const sNoPot = makeTestState();
    sNoPot.resources.bread = 90;
    sNoPot.resources.pottery = 0;
    sNoPot.dayProgress = 0.99;
    tickEconomy(sNoPot, bus, 1.0);
    const lostNoPot = 90 - sNoPot.resources.bread;

    const sWithPot = makeTestState();
    sWithPot.resources.bread = 90;
    sWithPot.resources.pottery = 5;
    sWithPot.dayProgress = 0.99;
    tickEconomy(sWithPot, bus, 1.0);
    const lostWithPot = 90 - sWithPot.resources.bread;
    assert.ok(lostWithPot < lostNoPot, 'Pottery should halve perishable spoilage');

    // Hunter lodge fallback when arrows == 0
    const hs = makeTestState();
    hs.resources.arrows = 0;
    hs.resources.log = 20;
    assert.equal(placeBuilding(hs, bus, 'hunter_lodge', 10, 14), true);
    const lodge = hs.buildings.find((b) => b.type === 'hunter_lodge')!;
    completeBuildingConstruction(hs, bus, lodge);
    hs.wildlife = [
      {
        id: 'test_deer_near_lodge',
        species: 'deer',
        x: 12,
        y: 14,
        prevX: 12,
        prevY: 14,
        targetX: 12,
        targetY: 14,
        waitTimer: 99,
        facing: 1,
      },
    ];
    for (let i = 0; i < 480; i++) {
      tickEnvironmentRegrowth(hs, 0.1);
      tickTownies(hs, bus, 0.1);
      if (hs.resources.raw_meat > 0 || (lodge.outputBuffer.raw_meat ?? 0) > 0) break;
    }
    assert.ok(
      hs.resources.raw_meat > 0 || (lodge.outputBuffer.raw_meat ?? 0) > 0,
      'Hunter should still catch meat via slow trap fallback when arrows == 0'
    );
  });
});

describe('v2.0.0 Tool Coverage/Wear, Artisan Repair Costs, Household Split, Clinic & Herbary', () => {
  it('scales tool bonus by active site coverage, wears tools daily, and charges artisan repairs', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 400;
    state.resources.plank = 50;
    state.resources.stone = 30;
    assert.equal(placeBuilding(state, bus, 'farm', 11, 14), true);
    assert.equal(placeBuilding(state, bus, 'sawmill', 17, 17), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    state.resources.tools = 0;
    assert.equal(getToolsEfficiencyInfo(state).mult, 1.0);
    state.resources.tools = 1;
    assert.equal(getToolsEfficiencyInfo(state).mult, 1.07);
    state.resources.tools = 6;
    assert.equal(getToolsEfficiencyInfo(state).mult, 1.15);

    // Artisan repair cost check: blocks when planks == 0, consumes when stocked
    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    house.condition = 40;
    const cost = getArtisanRepairCost(house);
    assert.ok((cost.plank ?? 0) >= 1 && (cost.gold ?? 0) >= 2);
    assert.equal(placeBuilding(state, bus, 'repair_workshop', 11, 11), true);
    const ws = state.buildings.find((b) => b.type === 'repair_workshop')!;
    completeBuildingConstruction(state, bus, ws);

    const sawmill = state.buildings.find((b) => b.type === 'sawmill')!;
    setBuildingTargetWorkers(state, bus, sawmill.id, 0);
    state.resources.plank = 0;
    state.resources.log = 0;
    for (let i = 0; i < 150; i++) tickTownies(state, bus, 0.1);
    assert.ok((house.condition ?? 0) < 95, 'Artisan cannot repair without planks');
    assert.match(ws.statusText, /缺/);

    state.resources.plank = 10;
    const plankBefore = state.resources.plank;
    for (let i = 0; i < 200; i++) {
      tickTownies(state, bus, 0.1);
      if ((house.condition ?? 0) >= 100) break;
    }
    assert.equal(house.condition, 100);
    assert.ok(state.resources.plank < plankBefore, 'Artisan repair should consume planks');
  });

  it('splits homemakers from workers, treats sick townies at infirmary, and lets citizens buy herbs at herbary', () => {
    const bus = new EventBus();
    const state = makeTestState();
    const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
    const homemakers = state.townies.filter((t) => t.roleType === 'homemaker');
    assert.equal(workers.length, 8);
    assert.equal(homemakers.length, 4);

    state.resources.gold = 500;
    state.resources.plank = 60;
    state.resources.stone = 30;
    state.resources.herbs = 8;
    assert.equal(placeBuilding(state, bus, 'infirmary', 11, 14), true);
    assert.equal(placeBuilding(state, bus, 'herbary', 17, 13), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    const sickTownie = state.townies[0];
    sickTownie.isSick = true;
    for (let i = 0; i < 200; i++) {
      tickTownies(state, bus, 0.1);
      if (!sickTownie.isSick) break;
    }
    assert.equal(sickTownie.isSick, false, 'Infirmary should heal sick townie using herbs');

    const herbary = state.buildings.find((b) => b.type === 'herbary')!;
    herbary.inputBuffer.herbs = 4;
    const buyer = state.townies[1];
    buyer.herbShieldDays = 0;
    const goldBefore = state.resources.gold;
    for (let i = 0; i < 250; i++) {
      tickTownies(state, bus, 0.1);
      if ((buyer.herbShieldDays ?? 0) > 0) break;
    }
    assert.ok(state.resources.gold >= goldBefore, 'Citizens buying herbs at herbary contributes commerce');
  });
});

describe('v2.0.0 Trading Post, Almanac, Hotspots, Auto/Manual Cap Memory & Save v3 Compression', () => {
  it('supports manual & daily auto trading, town_hall food hub, hotspots, cap toggle memory, and compact v3 saves', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 300;
    state.resources.plank = 60;
    state.resources.stone = 30;
    state.resources.tools = 10;

    assert.equal(placeBuilding(state, bus, 'town_hall', 11, 11), true);
    assert.equal(placeBuilding(state, bus, 'trading_post', 17, 17), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);
    tickTownies(state, bus, 0.1);

    // Town hall acts as nearest food hub
    const hub = getNearestFoodHub(state, 11, 11);
    assert.ok(hub?.type === 'town_hall' || hub?.type === 'warehouse');

    // Manual & auto trade (v2.4.0: Lv.2+ unlocks auto-trade; direct warehouse sell + buffered settle)
    const stats = getTradingPostStats(state);
    assert.equal(stats.mannedCount, 1);
    assert.equal(isAutoTradeUnlocked(state), false, 'Lv.1 should not unlock auto-trade');
    const post = state.buildings.find((b) => b.type === 'trading_post')!;
    post.level = 2;
    assert.equal(isAutoTradeUnlocked(state), true, 'Lv.2 unlocks auto-trade');

    const merchant = spawnVisitingMerchant(state, 'miner');
    if (!merchant.buying.some((b) => b.resource === 'plank')) {
      merchant.buying.push({ resource: 'plank', price: 10, quotaRemaining: 30, quotaMax: 30 });
    }
    post.inputBuffer.plank = 15;
    assert.equal(executeManualTrade(state, bus, 'plank', 'sell', 5), true);
    assert.equal(getTradingPostStagedAmount(state, 'plank'), 10);
    setAutoTradeRule(state, bus, 'plank', { sellAbove: 40 });
    state.resources.plank = 50;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.ok(state.resources.plank < 50, 'Auto trade should sell excess planks at Lv.2+');
    assert.ok(getCurrentTownTitle(state).id.length > 0);

    // Hotspot scanner
    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    house.condition = 25;
    const hotspots = scanBuildingHotspots(state);
    assert.ok(hotspots.some((h) => h.kind === 'aging'));

    // Resource cap auto/manual memory toggle
    setCustomResourceCap(state, bus, 'plank', 222);
    assert.equal(state.resourceCaps?.plank, 222);
    assert.equal(toggleResourceCapAuto(state, bus, 'plank'), false); // back to auto
    assert.equal(state.resourceCaps?.plank, undefined);
    assert.equal(state.resourceManualCaps?.plank, 222);
    assert.equal(toggleResourceCapAuto(state, bus, 'plank'), true); // back to manual
    assert.equal(state.resourceCaps?.plank, 222);

    // Compact v3 save roundtrip
    const big = createInitialGameState({ mapSize: 80, terrain: 'valley' });
    const json = exportStateJson(big);
    assert.ok(json.includes('"packedTiles"'), 'v3 export should use compact packedTiles');
    const restored = importStateJson(json);
    assert.ok(restored !== null);
    assert.equal(restored!.tiles.length, 6400);
    assert.equal(restored!.buildings.length, 5);
  });
});

describe('v2.1.0 3x3 Festive Landmarks, Seasonal Auto-Rotation, Tavern Side-Dishes & Terminal Sinks', () => {
  it('supports 3x3 arena, grand_plaza, festival_pillar, cathedral seasonal rotation and terminal resource consumption', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 2000;
    state.resources.plank = 120;
    state.resources.stone = 150;
    state.resources.clay = 60;
    state.resources.pottery = 25;
    state.resources.gold_bar = 12;
    state.resources.tools = 25;
    state.resources.iron_goods = 25;
    state.resources.fabric = 15;
    state.resources.herbs = 20;
    state.resources.sword = 4;
    state.resources.armor = 4;
    state.resources.arrows = 12;
    state.resources.ale = 20;
    state.resources.bread = 30;
    state.resources.sausage = 12;
    state.resources.cured_meat = 8;
    state.resources.clothes = 6;
    state.resources.jewelry = 6;

    // Verify 3x3 footprints & monumental cathedral cost/buildTime
    assert.equal(BUILDINGS.festival_pillar.width, 3);
    assert.equal(BUILDINGS.grand_plaza.width, 3);
    assert.equal(BUILDINGS.arena.width, 3);
    assert.equal(BUILDINGS.cathedral.width, 3);
    assert.ok(BUILDINGS.cathedral.buildTimeSec >= 25 && (BUILDINGS.cathedral.cost.stone ?? 0) >= 40);

    // Place extra housing so workers cover all landmarks
    assert.equal(placeBuilding(state, bus, 'townhouse', 17, 11), true);
    assert.equal(placeBuilding(state, bus, 'townhouse', 17, 17), true);
    assert.equal(placeBuilding(state, bus, 'festival_pillar', 9, 10), true);
    assert.equal(placeBuilding(state, bus, 'grand_plaza', 9, 14), true);
    assert.equal(placeBuilding(state, bus, 'arena', 9, 18), true);
    assert.equal(placeBuilding(state, bus, 'cathedral', 20, 14), true);
    assert.equal(placeBuilding(state, bus, 'tavern', 12, 10), true);

    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    // Trigger Summer rollover -> Arena auto-selects jousting tournament (sword + armor + ale)
    state.day = 4;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.equal(state.season, 'summer');
    const arena = state.buildings.find((b) => b.type === 'arena')!;
    assert.equal((getActiveRecipe(arena) as { id?: string } | undefined)?.id, 'arena_joust');

    // Run ticks: tavern consumes ale + sausage, arena consumes sword/armor, festival_pillar runs passively, cathedral blesses townies
    const swordBefore = state.resources.sword;
    const armorBefore = state.resources.armor;
    const jewelryBefore = state.resources.jewelry;
    const sausageBefore = state.resources.sausage;
    for (let i = 0; i < 600; i++) {
      state.tick += 1;
      tickEnvironmentRegrowth(state, 0.1);
      tickTownies(state, bus, 0.1);
      tickEconomy(state, bus, 0.1);
    }

    assert.ok(state.resources.sword < swordBefore, 'Arena jousting should consume sword');
    assert.ok(state.resources.armor < armorBefore, 'Arena jousting should consume armor');
    assert.ok(state.resources.jewelry < jewelryBefore, 'Cathedral/Grand Plaza should consume jewelry');
    assert.ok(state.resources.sausage < sausageBefore, 'Tavern/Plaza should consume sausage');
    assert.ok((state.almanac?.festivalsHosted ?? 0) + (state.almanac?.tournamentsHeld ?? 0) > 0);
  });
});

describe('v2.1.0 Upgrade Self-Supply, Slower Wear, Yield Buffs & Tax-Exempt Production', () => {
  it('retains self-produced upgrade materials on-site instead of evacuating them, slows aging, boosts wood/hunt, and exempts production from taxes', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 500;
    state.resources.plank = 20;
    state.resources.stone = 20;
    state.resources.log = 20;

    // 1. Upgrade self-supply priority test
    assert.equal(placeBuilding(state, bus, 'sawmill', 11, 14), true);
    const sawmill = state.buildings.find((b) => b.type === 'sawmill')!;
    completeBuildingConstruction(state, bus, sawmill);
    assert.equal(upgradeBuilding(state, bus, sawmill.id), true);
    sawmill.outputBuffer.plank = 4;
    const carrier = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker')!;
    findBestHaulJob(state, carrier);
    assert.ok((sawmill.constructionDelivered?.plank ?? 0) > 0, 'Self-produced plank should be consumed directly by upgrading sawmill');

    // 2. Slower aging check (full 30s day loses < 2.0 condition)
    const condBefore = sawmill.condition ?? 100;
    tickFires(state, bus, 30);
    const lost = condBefore - (sawmill.condition ?? 100);
    assert.ok(lost > 0 && lost < 2.0, `Aging wear should be gentle (<2/day), got ${lost}`);

    // 3. Woodcutter produces 2 logs and Hunter produces 4 meat (or 2 meat + 1 hide without arrows)
    assert.equal(BUILDINGS.woodcutter.recipe?.output?.amount, 2);
    assert.equal(BUILDINGS.hunter_lodge.recipe?.output?.amount, 4);
    state.resources.arrows = 0;
    assert.equal(placeBuilding(state, bus, 'hunter_lodge', 10, 11), true);
    const hunter = state.buildings.find((b) => b.type === 'hunter_lodge')!;
    completeBuildingConstruction(state, bus, hunter);
    for (let i = 0; i < 300; i++) {
      tickTownies(state, bus, 0.1);
      if ((hunter.outputBuffer.raw_meat ?? 0) >= 2) break;
    }
    assert.ok(
      (hunter.outputBuffer.raw_meat ?? 0) >= 2 || state.resources.raw_meat >= 2,
      'Hunter trap fallback should yield 2 raw_meat'
    );

    // 4. Furniture wears when houses < 4 & Production buildings pay 0 tax
    state.resources.furniture = 3;
    state.day = 1;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0); // rolls into even day 2
    assert.equal(state.resources.furniture, 2, 'Furniture should still depreciate by 1 even with 2 townhouses (<4)');

    // Tax check: sawmill + hunter_lodge add 0 tax; only 4 starter townhouses (12 residents * 3g = 36g) are taxed
    assert.equal(state.economy.lastDayTaxIncome, 36, 'Production buildings must not generate tax');
  });
});

describe('v2.2.0 Build UI Categories, Dynamic Multi-Slot Recipes, 3-Layer Healthcare & Finite Mineral Veins', () => {
  it('assigns all 76 buildings cleanly across 9 UI categories and supports concurrent multi-slot recipes', () => {
    const bus = new EventBus();
    assert.equal(BUILD_UI_CATEGORIES.length, 9);
    const validUiCats = new Set(BUILD_UI_CATEGORIES.map((c) => c.id));
    for (const type of BUILD_MENU_ORDER) {
      assert.ok(BUILDINGS[type].uiCategory && validUiCats.has(BUILDINGS[type].uiCategory!));
    }

    const state = makeTestState();
    state.resources.gold = 800;
    state.resources.plank = 60;
    state.resources.iron_ingot = 20;
    state.resources.charcoal = 20;
    assert.equal(placeBuilding(state, bus, 'blacksmith', 11, 14), true);
    const smith = state.buildings.find((b) => b.type === 'blacksmith')!;
    completeBuildingConstruction(state, bus, smith);
    smith.level = 2;
    setBuildingTargetWorkers(state, bus, smith.id, 2);
    assert.equal(setBuildingSlotRecipe(state, bus, smith.id, 0, 'craft_tools'), true);
    assert.equal(setBuildingSlotRecipe(state, bus, smith.id, 1, 'craft_iron_goods'), true);

    assert.equal(getRecipeForSlot(smith, 0)?.output?.resource, 'tools');
    assert.equal(getRecipeForSlot(smith, 1)?.output?.resource, 'iron_goods');

    const reqs = getBuildingRequiredInputs(smith);
    const reqNames = new Set(reqs.primary.map((r) => r.resource));
    assert.ok(reqNames.has('iron_ingot') && reqNames.has('charcoal'));

    for (let i = 0; i < 400; i++) {
      tickTownies(state, bus, 0.1);
      if (
        (smith.outputBuffer.tools ?? 0) + state.resources.tools > 0 &&
        (smith.outputBuffer.iron_goods ?? 0) + state.resources.iron_goods > 0
      ) {
        break;
      }
    }
    assert.ok((smith.outputBuffer.tools ?? 0) + state.resources.tools > 0);
    assert.ok((smith.outputBuffer.iron_goods ?? 0) + state.resources.iron_goods > 0);
  });

  it('prioritizes infirmary herbs in logistics, allows herbary sick fallback, and guarantees natural cure on sickDays >= 4', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 500;
    state.resources.plank = 60;
    state.resources.stone = 30;
    state.resources.herbs = 3;

    assert.equal(placeBuilding(state, bus, 'infirmary', 11, 14), true);
    assert.equal(placeBuilding(state, bus, 'herbary', 17, 13), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    const carrier = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker')!;
    const job = findBestHaulJob(state, carrier);
    assert.ok(job !== null && job.targetBuildingId === state.buildings.find((b) => b.type === 'infirmary')!.id);

    // Day-4 guaranteed natural cure check
    const patient = state.townies[0];
    patient.isSick = true;
    patient.sickDays = 3;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.equal(patient.isSick, false, 'Townie sick for 4 days must naturally recover');
    assert.equal(patient.sickDays, 0);
  });

  it('depletes finite mineral veins, updates terrain/hotspots, and preserves deposit & slotRecipes in compact v3 saves', () => {
    const bus = new EventBus();
    const state = makeTestState();
    state.resources.gold = 500;
    state.resources.plank = 50;
    state.resources.stone = 30;

    // Clear any randomly scattered deposits near quarry site (11,14)
    for (let dy = -5; dy <= 6; dy++) {
      for (let dx = -5; dx <= 6; dx++) {
        const dt = getTile(state, 11 + dx, 14 + dy);
        if (dt) {
          dt.depositType = undefined;
          dt.depositAmount = 0;
          dt.depositMax = 0;
        }
      }
    }

    // Place a finite stone vein adjacent to quarry site (11,14)
    const vein = getTile(state, 10, 14)!;
    vein.terrain = 'stone';
    vein.depositType = 'stone';
    vein.depositAmount = 2;
    vein.depositMax = 100;

    assert.equal(placeBuilding(state, bus, 'quarry', 11, 14), true);
    const quarry = state.buildings.find((b) => b.type === 'quarry')!;
    completeBuildingConstruction(state, bus, quarry);

    const cluster = getConnectedDepositCluster(state, 10, 14);
    assert.equal(cluster.total, 2);
    assert.ok(getForestWoodSummary(state, 14, 14, 2, 2, 14).harvestableLogs >= 0);

    for (let i = 0; i < 350; i++) {
      tickTownies(state, bus, 0.1);
      if (getNearbyDepositSummary(state, quarry.x, quarry.y, quarry.width, quarry.height, 'stone', 3).total <= 0) {
        break;
      }
    }

    assert.equal(vein.terrain, 'grass', 'Depleted vein tile turns to grass');
    assert.equal(vein.depositAmount, 0);
    // Once quarry notices exhaustion on next idle assign
    for (let i = 0; i < 30; i++) tickTownies(state, bus, 0.1);
    assert.match(quarry.statusText, /枯竭/);
    assert.ok(scanBuildingHotspots(state).some((h) => h.detail.includes('枯竭')));

    // Save v3 persistence check for deposit reserves + slotRecipes
    const vein2 = getTile(state, 9, 14)!;
    vein2.terrain = 'stone';
    vein2.depositType = 'stone';
    vein2.depositAmount = 37;
    vein2.depositMax = 110;
    const restored = importStateJson(exportStateJson(state))!;
    assert.equal(getTile(restored, 9, 14)?.depositAmount, 37);
    assert.equal(getTile(restored, 9, 14)?.depositMax, 110);
  });
});

describe('v2.4.0 Trade Overhaul (Direct Sell + Auto-Haul, Lv1-3 Upgrades, Multi-Trade & Anti-Stuck)', () => {
  it('supports Lv.1-3 capacity & 1/2/3 simultaneous merchants, per-item auto toggle, and anti-stuck grace departure', () => {
    const state = makeTestState();
    const bus = new EventBus();

    assert.equal(placeBuilding(state, bus, 'trading_post', 17, 17), true);
    const post = state.buildings.find((b) => b.type === 'trading_post')!;
    completeBuildingConstruction(state, bus, post);
    post.assignedWorkerIds.push(state.townies[0].id);
    state.townies[0].workBuildingId = post.id;

    // Lv.1 -> capacity 80, max 1 merchant, auto-trade locked
    assert.equal(getTradingPostStats(state).stagingCapacity, 80);
    assert.equal(getTradingPostStats(state).maxMerchants, 1);
    assert.equal(isAutoTradeUnlocked(state), false);
    assert.equal(spawnVisitingCaravans(state).length, 1);

    // Lv.2 -> capacity 160, max 2 merchants, auto-trade unlocked
    post.level = 2;
    assert.equal(getTradingPostStats(state).stagingCapacity, 160);
    assert.equal(getTradingPostStats(state).maxMerchants, 2);
    assert.equal(isAutoTradeUnlocked(state), true);
    assert.equal(spawnVisitingCaravans(state).length, 2);

    // Lv.3 -> capacity 280, max 3 distinct merchants
    post.level = 3;
    assert.equal(getTradingPostStats(state).stagingCapacity, 280);
    assert.equal(getTradingPostStats(state).maxMerchants, 3);
    const three = spawnVisitingCaravans(state);
    assert.equal(three.length, 3);
    assert.equal(new Set(three.map((m) => m.archetype)).size, 3);

    // Per-item auto-trade toggle preserves thresholds while pausing execution
    setAutoTradeRule(state, bus, 'plank', { sellAbove: 20 });
    assert.equal(toggleAutoTradeRuleEnabled(state, bus, 'plank'), false);
    assert.equal(state.trade!.rules.plank?.sellAbove, 20);
    assert.equal(state.trade!.rules.plank?.enabled, false);
  });

  it('sells warehouse stock directly, allows multiple trades, hauls & pays on arrival, and departs on buyout or grace timeout', () => {
    const state = makeTestState();
    const bus = new EventBus();

    assert.equal(placeBuilding(state, bus, 'trading_post', 17, 17), true);
    const post = state.buildings.find((b) => b.type === 'trading_post')!;
    completeBuildingConstruction(state, bus, post);
    post.assignedWorkerIds.push(state.townies[0].id);
    state.townies[0].workBuildingId = post.id;

    state.resources.gold = 200;
    state.resources.plank = 40;

    const merchant = spawnVisitingMerchant(state, 'quartermaster');
    merchant.buying = [{ resource: 'plank', price: 12, quotaRemaining: 12, quotaMax: 12, hot: true }];
    merchant.selling = [{ resource: 'iron_ore', price: 15, stock: 5, maxStock: 5, discount: true }];

    // 1. Direct sell from warehouse without pre-staging!
    const pv1 = previewTradeCart(state, { sell: { plank: 4 }, buy: { iron_ore: 2 } }, merchant.id);
    assert.equal(pv1.canConfirm, true);
    assert.equal(executeTradeCart(state, bus, { sell: { plank: 4 }, buy: { iron_ore: 2 } }, merchant.id), true);
    assert.equal(getPendingDeliveryQty(state, 'plank'), 4);
    // Merchant does NOT leave immediately because stock > 0!
    assert.equal(state.trade!.activeMerchants?.length, 1);
    assert.equal(merchant.selling[0].stock, 3);

    // 2. Second trade with same merchant works; buying out remaining stock marks awaitingDeparture
    assert.equal(executeTradeCart(state, bus, { sell: { plank: 2 }, buy: { iron_ore: 3 } }, merchant.id), true);
    assert.equal(getPendingDeliveryQty(state, 'plank'), 6);
    assert.equal(merchant.awaitingDeparture, true);
    assert.equal(state.trade!.activeMerchants?.length, 1, 'Waits for pending plank delivery before leaving');

    // 3. Townies haul pending planks -> paid on arrival -> merchant departs when last batch arrives
    const goldBeforeHaul = state.resources.gold;
    for (let i = 0; i < 450; i++) {
      tickTownies(state, bus, 0.15);
      if (((state.trade!.activeMerchants?.length ?? 0) as number) === 0) break;
    }
    assert.equal(getPendingDeliveryQty(state, 'plank'), 0);
    assert.equal(state.resources.gold, goldBeforeHaul + 72);
    assert.equal(state.trade!.activeMerchants?.length, 0, 'Merchant departs cleanly once all pending deliveries arrive');

    // 4. Anti-stuck grace deadline cancels stalled deliveries
    const stalledMerchant = spawnVisitingMerchant(state, 'miner');
    stalledMerchant.buying = [{ resource: 'plank', price: 10, quotaRemaining: 10, quotaMax: 10 }];
    stalledMerchant.selling = [{ resource: 'stone', price: 10, stock: 5, maxStock: 5 }];
    assert.equal(executeTradeCart(state, bus, { sell: { plank: 5 }, buy: {} }, stalledMerchant.id), true);
    state.day = stalledMerchant.departureDay;
    tickTradeDaily(state, bus);
    assert.equal(stalledMerchant.awaitingDeparture, true, 'Enters 1-day grace period on departureDay');
    state.day = stalledMerchant.departureDay + 1;
    tickTradeDaily(state, bus);
    assert.equal(state.trade!.activeMerchants?.length, 0, 'Force departs after 1-day grace deadline');
    assert.equal(getPendingDeliveryQty(state), 0);
  });
});

describe('v2.4.0 Food Log Priority, Smoked Fish, Depleted Mine Worker Release & Household Fuel', () => {
  it('prioritizes logs for food buildings, smokes fish into non-perishable smoked_fish, auto-releases depleted mine workers, and self-hauls household fuel', () => {
    const state = makeTestState();
    const bus = new EventBus();

    // 1. Food building log priority when logs <= 12
    assert.equal(placeBuilding(state, bus, 'sawmill', 17, 17), true);
    assert.equal(placeBuilding(state, bus, 'bakery', 11, 11), true);
    const sawmill = state.buildings.find((b) => b.type === 'sawmill')!;
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    completeBuildingConstruction(state, bus, sawmill);
    completeBuildingConstruction(state, bus, bakery);
    bakery.inputBuffer.flour = 4;
    state.resources.log = 8;
    const job = findBestHaulJob(state, state.townies[0]);
    assert.ok(job && job.targetBuildingId === bakery.id && job.resource === 'log', 'Scarce logs must go to bakery before sawmill');

    // 2. Smokehouse dual recipe (fish -> smoked_fish) & non-perishable check
    assert.equal(placeBuilding(state, bus, 'smokehouse', 11, 17), true);
    const smoke = state.buildings.find((b) => b.type === 'smokehouse')!;
    completeBuildingConstruction(state, bus, smoke);
    setBuildingRecipe(state, bus, smoke.id, 'smoke_fish');
    assert.equal(getActiveRecipe(smoke)?.output?.resource, 'smoked_fish');
    state.resources.smoked_fish = 20;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.equal(state.resources.smoked_fish, 20, 'smoked_fish should never spoil');

    // 3. Depleted mine auto-releases workers & sets targetWorkers = 0
    for (let dy = -5; dy <= 6; dy++) {
      for (let dx = -5; dx <= 6; dx++) {
        const dt = getTile(state, 11 + dx, 14 + dy);
        if (dt) {
          dt.depositType = undefined;
          dt.depositAmount = 0;
          dt.depositMax = 0;
        }
      }
    }
    const vein = getTile(state, 10, 14)!;
    vein.terrain = 'stone';
    vein.depositType = 'stone';
    vein.depositAmount = 1;
    vein.depositMax = 100;
    assert.equal(placeBuilding(state, bus, 'quarry', 11, 14), true);
    const quarry = state.buildings.find((b) => b.type === 'quarry')!;
    completeBuildingConstruction(state, bus, quarry);
    quarry.assignedWorkerIds.push(state.townies[1].id);
    state.townies[1].workBuildingId = quarry.id;
    vein.terrain = 'grass';
    vein.depositType = undefined;
    vein.depositAmount = 0;
    for (let i = 0; i < 40; i++) {
      tickTownies(state, bus, 0.1);
      if (quarry.targetWorkers === 0) break;
    }
    assert.equal(quarry.targetWorkers, 0, 'Depleted mine should zero out targetWorkers');
    assert.equal(quarry.assignedWorkerIds.length, 0, 'Depleted mine should release all workers');
    assert.equal(state.townies[1].workBuildingId, null, 'Released worker should become free');

    // 4. Homemaker self-hauls charcoal to townhouse inputBuffer & winter heating consumes it
    state.season = 'winter';
    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    const homemaker = state.townies.find((t) => (t.roleType ?? 'worker') === 'homemaker')!;
    homemaker.homeBuildingId = house.id;
    state.resources.charcoal = 10;
    for (let i = 0; i < 300; i++) {
      tickTownies(state, bus, 0.15);
      if ((house.inputBuffer.charcoal ?? 0) > 0) break;
    }
    assert.ok((house.inputBuffer.charcoal ?? 0) > 0, 'Homemaker should self-haul charcoal into townhouse inputBuffer');
  });
});

describe('v2.5.0 Auto-Bridges, Town Naming & Food Pre-Deduction', () => {
  it('auto-builds wooden and stone bridges across water, enables pathfinding, restores water on demolish, and persists in saves', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 200;
    state.resources.log = 20;
    state.resources.stone = 20;

    // Carve a vertical river separating x=18 from x=21
    for (let y = 0; y < state.mapSize; y++) {
      for (const x of [19, 20]) {
        const t = getTile(state, x, y)!;
        t.terrain = 'water';
        t.buildingId = null;
        t.hasRoad = false;
        t.roadTier = 0;
      }
    }
    const startLand = getTile(state, 18, 16)!;
    const endLand = getTile(state, 21, 16)!;
    startLand.terrain = 'grass';
    endLand.terrain = 'grass';
    startLand.buildingId = null;
    endLand.buildingId = null;
    startLand.hasRoad = false;
    startLand.roadTier = 0;
    endLand.hasRoad = false;
    endLand.roadTier = 0;

    assert.equal(findPathToAny(state, { x: 18, y: 16 }, [{ x: 21, y: 16 }]), null, 'River blocks path before bridge');

    // Plan road across river with dirt road -> auto wooden bridge
    const woodPlan = planRoadPath(state, { x: 18, y: 16 }, { x: 21, y: 16 }, 1);
    assert.equal(woodPlan.reachable, true);
    assert.equal(woodPlan.bridgeCount, 2);
    assert.equal(woodPlan.landCount, 2);
    assert.equal(woodPlan.logCost, 4); // 2 * 2 logs
    assert.equal(woodPlan.totalCost, 8); // 2*1 + 2*3 gold

    const builtWood = placeRoadBatch(state, bus, woodPlan.tiles, 'road');
    assert.equal(builtWood, 4);
    assert.equal(state.resources.gold, 192);
    assert.equal(state.resources.log, 16);
    assert.equal(isTileBridge(getTile(state, 19, 16)), true);
    assert.equal(isTileWalkable(state, 19, 16), true);

    const pathAcross = findPathToAny(state, { x: 18, y: 16 }, [{ x: 21, y: 16 }]);
    assert.ok(pathAcross !== null && pathAcross.length >= 3, 'Townies can cross wooden bridge');

    // Upgrade bridge to stone bridge with cobble_road
    const stonePlan = planRoadPath(state, { x: 19, y: 16 }, { x: 20, y: 16 }, 2);
    assert.equal(stonePlan.bridgeCount, 2);
    assert.equal(stonePlan.stoneCost, 6); // 2 * 3 stone
    assert.equal(stonePlan.totalCost, 10); // 2 * 5 gold
    placeRoadBatch(state, bus, stonePlan.tiles, 'cobble_road');
    assert.equal(getTileRoadTier(getTile(state, 19, 16)), 2);
    assert.equal(state.resources.stone, 14);

    // Save/load preserves bridge tiles
    const restored = importStateJson(exportStateJson(state))!;
    assert.equal(getTile(restored, 19, 16)?.terrain, 'water');
    assert.equal(getTileRoadTier(getTile(restored, 19, 16)), 2);
    assert.equal(isTileBridge(getTile(restored, 19, 16)), true);

    // Demolishing bridge restores impassable water
    assert.equal(demolishAt(state, bus, 19, 16, cancelTownieJob), true);
    assert.equal(getTile(state, 19, 16)?.terrain, 'water');
    assert.equal(getTileRoadTier(getTile(state, 19, 16)), 0);
    assert.equal(isTileWalkable(state, 19, 16), false);
  });

  it('supports custom and random town names and backfills legacy saves without townName', () => {
    const custom = createInitialGameState({ mapSize: 32, terrain: 'valley', seed: 77, townName: '白石堡' });
    assert.equal(custom.townName, '白石堡');
    assert.match(custom.almanac?.eventsLog[0]?.text ?? '', /白石堡/);

    const randomName = generateRandomTownName(123);
    assert.ok(randomName.length >= 2);
    const autoNamed = createInitialGameState({ mapSize: 32, terrain: 'plains', seed: 123 });
    assert.equal(autoNamed.townName, randomName);

    // Legacy save without townName should backfill cleanly with a random medieval name
    const rawObj = JSON.parse(exportStateJson(custom));
    delete rawObj.townName;
    const restored = importStateJson(JSON.stringify(rawObj))!;
    assert.ok(MEDIEVAL_TOWN_NAMES.includes(restored.townName));
  });

  it('pre-deducts food on WALK_TO_EAT, avoids double-deduction on EATING, and refunds on cancel', () => {
    const state = makeTestState();
    const bus = new EventBus();
    // Clear other foods, leave only bread = 5
    state.resources.raw_meat = 0;
    state.resources.fish = 0;
    state.resources.sausage = 0;
    state.resources.cured_meat = 0;
    state.resources.smoked_fish = 0;
    state.resources.bread = 5;

    assert.equal(getTotalFoodCount(state), 5);

    const eater = state.townies[0];
    eater.state = 'IDLE';
    eater.job = null;
    eater.idleCooldown = 0;
    eater.hunger = 90;

    tickTownies(state, bus, 0.1);
    assert.equal(eater.state, 'WALK_TO_EAT');
    assert.equal((eater.job as { preDeducted?: boolean } | null)?.preDeducted, true);
    assert.equal(state.resources.bread, 4, 'Food should be deducted immediately when heading to eat');
    assert.equal(getTotalFoodCount(state), 4);

    // Cancel job mid-walk -> refunds 1 bread
    cancelTownieJob(state, eater.id);
    assert.equal(state.resources.bread, 5, 'Cancelling WALK_TO_EAT should refund the pre-deducted food');

    // Dispatch again and finish eating -> total remains 4 (no double deduction)
    eater.idleCooldown = 0;
    eater.hunger = 90;
    tickTownies(state, bus, 0.1);
    assert.equal(eater.state, 'WALK_TO_EAT');
    assert.equal(state.resources.bread, 4);

    for (let i = 0; i < 200; i++) {
      tickTownies(state, bus, 0.1);
      if (eater.state === 'IDLE' && eater.hunger === 0) break;
    }
    assert.equal(eater.hunger, 0);
    assert.equal(state.resources.bread, 4, 'Completing EATING must not double-deduct pre-deducted food');
  });

  it('compresses large save payloads with gzip and roundtrips async SaveManager slots', async () => {
    const big = createInitialGameState({ mapSize: 64, terrain: 'valley', seed: 99, townName: '雲端測試鎮' });
    const rawJson = exportStateJson(big);
    const gz = await compressStringToBase64(rawJson);
    assert.ok(gz.startsWith('gz:'), 'Should use gzip compression when CompressionStream is available');
    assert.ok(gz.length < rawJson.length * 0.65, `Expected significant gzip compression (${gz.length} vs ${rawJson.length})`);

    const restoredJson = await decompressBase64ToString(gz);
    assert.equal(restoredJson, rawJson);

    await clearAllSaves();
    const ok = await saveToSlot('slot_1', '手動存檔 1', big);
    assert.equal(ok, true);
    const metas = await listAllSlotMeta();
    assert.equal(metas.slot_1?.townName, '雲端測試鎮');
    assert.equal(metas.slot_1?.mapSize, 64);
    assert.equal(metas.slot_1?.syncStatus, 'local');
    const loaded = await loadFromSlot('slot_1');
    assert.ok(loaded !== null);
    assert.equal(loaded?.townName, '雲端測試鎮');
    assert.equal(loaded?.mapSize, 64);
    await clearAllSaves();
  });
});

describe('v2.6.0 Grape/Bee/Dairy Chains, Trade Wishlist/Multi-Post, Underground Veins & Service Capacity', () => {
  it('supports vineyard/winery, apiary/chandler, dairy_farm/cheese_dairy, and tavern wine recipes', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 1000;
    state.resources.plank = 100;
    state.resources.stone = 100;
    for (let y = 5; y <= 13; y++) {
      for (let x = 5; x <= 25; x++) {
        const t = getTile(state, x, y);
        if (t && !t.buildingId) {
          t.terrain = 'grass';
        }
      }
    }

    assert.equal(placeBuilding(state, bus, 'vineyard', 6, 6), true);
    assert.equal(placeBuilding(state, bus, 'winery', 10, 6), true);
    assert.equal(placeBuilding(state, bus, 'apiary', 14, 6), true);
    assert.equal(placeBuilding(state, bus, 'chandler', 18, 6), true);
    assert.equal(placeBuilding(state, bus, 'dairy_farm', 6, 10), true);
    assert.equal(placeBuilding(state, bus, 'cheese_dairy', 10, 10), true);
    assert.equal(placeBuilding(state, bus, 'tavern', 21, 6), true);

    const tavern = state.buildings.find((b) => b.type === 'tavern')!;
    assert.ok(BUILDINGS.tavern.recipes?.some((r) => r.id === 'tavern_wine_cheese'));
    assert.equal(tavern.type, 'tavern');
  });

  it('allows building directly over underground mineral veins without blocking and preserves depositType', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 500;
    state.resources.plank = 50;

    const t = getTile(state, 10, 10)!;
    t.terrain = 'grass';
    t.depositType = 'iron';
    t.depositAmount = 320;
    t.depositMax = 320;
    t.buildingId = null;
    t.hasRoad = false;
    t.roadTier = 0;

    assert.equal(isTileWalkable(state, 10, 10), true);
    assert.equal(placeBuilding(state, bus, 'iron_mine', 10, 10), true, 'Mine can be built directly on top of underground vein');
    assert.equal(t.depositType, 'iron', 'Building over underground vein must preserve depositType');
    assert.equal(t.depositAmount, 320);
  });

  it('supports trade wishlist requests and multi-trading-post capacity, merchant count & frequency synergy', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 500;
    state.resources.plank = 50;

    assert.equal(placeBuilding(state, bus, 'trading_post', 10, 10), true);
    assert.equal(placeBuilding(state, bus, 'trading_post', 13, 10), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    const stats = getTradingPostStats(state);
    assert.equal(stats.builtCount, 2);
    assert.equal(stats.stagingCapacity, 160, '2 Lv.1 trading posts stack capacity to 160');
    assert.equal(stats.maxMerchants, 2, '2 Lv.1 trading posts allow 2 simultaneous merchants');
    assert.equal(getCaravanWaitDays(1, 2), 1, '2 trading posts shorten wait interval');

    assert.equal(toggleRequestedResource(state, bus, 'iron_ore'), true);
    const caravans = spawnVisitingCaravans(state);
    assert.equal(caravans.length, 2);
    assert.ok(caravans[0].selling.some((s) => s.resource === 'iron_ore'), 'Primary merchant brings requested resource');
  });

  it('scales civic happiness by service capacity and penalizes severe overcrowding', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 500;
    state.resources.plank = 50;
    state.resources.stone = 50;

    assert.equal(placeBuilding(state, bus, 'tavern', 10, 10), true);
    const tavern = state.buildings.find((b) => b.type === 'tavern')!;
    completeBuildingConstruction(state, bus, tavern);

    // Pop = 6 <= tavern capacity 18 -> full ratio 1.0, no crowding penalty
    const svcOk = getServiceCapacitySummary(state);
    assert.equal(svcOk.tavern.ratio, 1);
    assert.equal(svcOk.penalty, 0);
    const bonusFull = computeCivicHappinessBonus(state);

    // Inflate townies to 50 -> tavern capacity 18 < 50*0.5 -> crowded penalty & scaled bonus
    while (state.townies.length < 50) {
      state.townies.push({ ...state.townies[0], id: `extra_${state.townies.length}` });
    }
    const svcCrowded = getServiceCapacitySummary(state);
    assert.equal(svcCrowded.tavern.crowded, true);
    assert.ok(svcCrowded.penalty > 0);
    const bonusCrowded = computeCivicHappinessBonus(state);
    assert.ok(bonusCrowded < bonusFull, 'Overcrowded tavern must yield lower civic happiness');
  });

  it('demolishes gold_mine, iron_mine, quarry, and clay_pit cleanly while preserving underground veins', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 1000;
    state.resources.plank = 100;
    state.resources.stone = 100;

    const mineCases: Array<{ type: 'gold_mine' | 'iron_mine' | 'quarry' | 'clay_pit'; dep: 'gold' | 'iron' | 'stone' | 'clay'; x: number; y: number }> = [
      { type: 'gold_mine', dep: 'gold', x: 6, y: 6 },
      { type: 'iron_mine', dep: 'iron', x: 10, y: 6 },
      { type: 'quarry', dep: 'stone', x: 6, y: 10 },
      { type: 'clay_pit', dep: 'clay', x: 10, y: 10 },
    ];

    for (const mc of mineCases) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const t = getTile(state, mc.x + dx, mc.y + dy)!;
          t.terrain = 'grass';
          t.buildingId = null;
          t.hasRoad = false;
          t.roadTier = 0;
        }
      }
      const depTile = getTile(state, mc.x, mc.y)!;
      depTile.depositType = mc.dep;
      depTile.depositAmount = 200;
      depTile.depositMax = 200;

      assert.equal(placeBuilding(state, bus, mc.type, mc.x, mc.y), true, `Should place ${mc.type}`);
      const b = state.buildings.find((x) => x.type === mc.type && x.x === mc.x && x.y === mc.y)!;
      completeBuildingConstruction(state, bus, b);

      assert.equal(demolishAt(state, bus, mc.x, mc.y, cancelTownieJob), true, `Should demolish ${mc.type}`);
      assert.equal(state.buildings.some((x) => x.id === b.id), false, `${mc.type} must be removed`);
      assert.equal(depTile.buildingId, null, `Tile buildingId cleared after ${mc.type} demolish`);
      assert.equal(depTile.depositType, mc.dep, `Underground ${mc.dep} vein preserved after ${mc.type} demolish`);
    }
  });
});

describe('v2.7.0 Vineyard Bugfix, 6-Pillar Morale, Sanitation, Farm Ecology, Tax Slider & Vault Economics', () => {
  const clearGrassPlot = (state: ReturnType<typeof makeTestState>, x: number, y: number, w = 4, h = 4) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const t = getTile(state, x + dx, y + dy);
        if (t) {
          t.terrain = 'grass';
          t.buildingId = null;
          t.hasRoad = false;
          t.roadTier = 0;
        }
      }
    }
  };

  it('vineyard, apiary, and dairy_farm produce grapes/honey/milk without sending workers to chop trees', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 1200;
    state.resources.log = 20;
    state.resources.plank = 30;
    state.resources.stone = 20;
    state.resources.bread = 25;

    // Ensure nearby forest tiles exist so a buggy isGatherer would trigger WALK_TO_CHOP
    for (let y = 4; y <= 6; y++) {
      for (let x = 4; x <= 6; x++) {
        const t = getTile(state, x, y)!;
        if (!t.buildingId) {
          t.terrain = 'forest';
          t.treeHealth = 100;
        }
      }
    }

    clearGrassPlot(state, 11, 14, 3, 3);
    clearGrassPlot(state, 11, 17, 3, 3);
    clearGrassPlot(state, 14, 11, 3, 3);

    assert.equal(placeBuilding(state, bus, 'vineyard', 11, 14), true);
    assert.equal(placeBuilding(state, bus, 'apiary', 11, 17), true);
    assert.equal(placeBuilding(state, bus, 'dairy_farm', 14, 11), true);
    const vy = state.buildings.find((b) => b.type === 'vineyard')!;
    const ap = state.buildings.find((b) => b.type === 'apiary')!;
    const df = state.buildings.find((b) => b.type === 'dairy_farm')!;
    completeBuildingConstruction(state, bus, vy);
    completeBuildingConstruction(state, bus, ap);
    completeBuildingConstruction(state, bus, df);

    assert.equal(BUILDINGS.vineyard.isGatherer, undefined);
    assert.equal(BUILDINGS.apiary.isGatherer, undefined);
    assert.equal(BUILDINGS.dairy_farm.isGatherer, undefined);

    const grapesBefore = state.resources.grapes ?? 0;
    const honeyBefore = state.resources.honey ?? 0;
    const milkBefore = state.resources.milk ?? 0;
    let sawWoodChopOnNonWoodcutter = false;

    for (let i = 0; i < 1200; i++) {
      state.tick += 1;
      tickTownies(state, bus, 0.1);
      for (const w of state.townies) {
        if (w.state === 'WALK_TO_CHOP' || w.state === 'CHOPPING') {
          const wb = state.buildings.find((b) => b.id === w.workBuildingId);
          if (wb && wb.type !== 'woodcutter') sawWoodChopOnNonWoodcutter = true;
        }
      }
    }

    assert.equal(sawWoodChopOnNonWoodcutter, false, 'Non-woodcutter sites must never chop forest trees');
    assert.ok((state.resources.grapes ?? 0) + (vy.outputBuffer.grapes ?? 0) > grapesBefore, 'Vineyard must produce grapes');
    assert.ok((state.resources.honey ?? 0) + (ap.outputBuffer.honey ?? 0) > honeyBefore, 'Apiary must produce honey');
    assert.ok((state.resources.milk ?? 0) + (df.outputBuffer.milk ?? 0) > milkBefore, 'Dairy farm must produce milk');
  });

  it('computes sanitation cleanly with compost_yard, bathhouse, and soap, lowering sickness risk', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 1200;
    state.resources.plank = 120;
    state.resources.stone = 100;

    // Grow population to 30 so starter absorption alone shows strain
    while (state.townies.length < 30) {
      state.townies.push({ ...state.townies[0], id: `t_san_${state.townies.length}` });
    }
    const baseSan = computeSanitationSummary(state);
    assert.ok(baseSan.sanitationPct < 50, 'Large town without sanitation should have low sanitation');
    assert.ok(baseSan.moodDelta < 0, 'Low sanitation should apply negative mood delta');

    clearGrassPlot(state, 6, 7, 3, 3);
    clearGrassPlot(state, 10, 7, 3, 3);
    assert.equal(placeBuilding(state, bus, 'compost_yard', 6, 7), true);
    assert.equal(placeBuilding(state, bus, 'bathhouse', 10, 7), true);
    const cy = state.buildings.find((b) => b.type === 'compost_yard')!;
    const bh = state.buildings.find((b) => b.type === 'bathhouse')!;
    completeBuildingConstruction(state, bus, cy);
    completeBuildingConstruction(state, bus, bh);
    cy.assignedWorkerIds.push(state.townies[0].id);
    bh.assignedWorkerIds.push(state.townies[1].id);
    state.resources.soap = 6;

    const cleanSan = computeSanitationSummary(state);
    assert.ok(cleanSan.sanitationPct >= 85, 'Compost + Soap Bathhouse should push sanitation >= 85%');
    assert.equal(cleanSan.hasSoapBath, true);
    assert.equal(cleanSan.sickRateMult, 0.6);
    assert.ok(cleanSan.moodDelta > 0);
  });

  it('supports crop soil fertility, fertilizer haul, drought mitigation, and herbs pest curing', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 1000;
    state.resources.plank = 100;
    state.resources.stone = 80;
    state.resources.herbs = 3;
    state.resources.fertilizer = 4;

    clearGrassPlot(state, 6, 7, 4, 4);
    assert.equal(placeBuilding(state, bus, 'farm', 6, 7), true);
    const farm = state.buildings.find((b) => b.type === 'farm')!;
    completeBuildingConstruction(state, bus, farm);
    farm.soilFertility = 35;
    farm.pestDaysLeft = 2;

    // Priority 1.2 logistics should haul fertilizer to depleted farm
    const freeCarrier = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null)!;
    const haulJob = findBestHaulJob(state, freeCarrier);
    assert.ok(haulJob && haulJob.resource === 'fertilizer', 'Hauler should prioritize fertilizer for low-fertility farm');

    // Herbs cure crop pest
    assert.equal(treatCropPest(state, bus, farm.id), true);
    assert.equal(farm.pestDaysLeft, 0);
    assert.equal(state.resources.herbs, 2);

    // Daily weather tick sets a valid weather state
    tickWeatherDaily(state, bus);
    assert.ok(['clear', 'rain', 'drought'].includes(state.weather ?? 'clear'));
  });

  it('supports 6-pillar morale breakdown, fire_tower anti-spam cap, housing tier expectation, and 0-180% tax slider', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 1800;
    state.resources.plank = 200;
    state.resources.stone = 200;

    // Build 4 fire towers to verify diminishing + cap of 3 (anti-spam)
    const coords = [
      [5, 5],
      [8, 5],
      [11, 5],
      [5, 8],
    ];
    for (const [fx, fy] of coords) {
      clearGrassPlot(state, fx, fy, 2, 2);
      assert.equal(placeBuilding(state, bus, 'fire_tower', fx, fy), true);
      const ft = state.buildings.find((b) => b.type === 'fire_tower' && b.x === fx && b.y === fy)!;
      completeBuildingConstruction(state, bus, ft);
    }

    const morale1 = computeDetailedMorale(state);
    assert.equal(morale1.pillars.length, 6, 'Morale breakdown should expose 6 pillars');
    const safety1 = morale1.pillars.find((p) => p.id === 'safety')!;
    // Build a 5th fire tower; safety score must remain identical because fire_tower happinessCap is 3
    clearGrassPlot(state, 8, 8, 2, 2);
    assert.equal(placeBuilding(state, bus, 'fire_tower', 8, 8), true);
    const ft5 = state.buildings.find((b) => b.type === 'fire_tower' && b.x === 8 && b.y === 8)!;
    completeBuildingConstruction(state, bus, ft5);
    const morale2 = computeDetailedMorale(state);
    const safety2 = morale2.pillars.find((p) => p.id === 'safety')!;
    assert.equal(safety2.score, safety1.score, 'Spamming extra fire towers must not stack morale past cap');

    // Upgrading townhouses increases housing expectations
    for (const b of state.buildings) {
      if (b.type === 'townhouse') b.level = 3;
    }
    const moraleUpgraded = computeDetailedMorale(state);
    assert.ok(moraleUpgraded.housingExpectationPenalty >= 15, 'Lv.3 houses must demand higher living standards');

    // Tax slider 0% vs 180%
    setTaxRatePct(state, bus, 0);
    assert.equal(getEffectiveTaxRatePct(state), 0);
    const moraleZeroTax = computeDetailedMorale(state);
    assert.equal(moraleZeroTax.taxDelta, 24);

    setTaxRatePct(state, bus, 180);
    assert.equal(getEffectiveTaxRatePct(state), 180);
    const moraleMaxTax = computeDetailedMorale(state);
    assert.ok(moraleMaxTax.taxDelta < -25);
  });

  it('doubles carry capacity with baskets on whitelist items and routes grain/cellar/metal storage pools', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 2000;
    state.resources.plank = 200;
    state.resources.stone = 200;
    state.resources.iron_ingot = 30;

    state.resources.baskets = 0;
    assert.equal(getHaulBatchLimit(state, 'grapes', 2), 2);
    state.resources.baskets = 5;
    assert.equal(BASKET_CARRYABLE_RESOURCES.has('grapes'), true);
    assert.equal(BASKET_CARRYABLE_RESOURCES.has('iron_ingot'), false);
    assert.equal(BASKET_CARRYABLE_RESOURCES.has('wine'), false);
    assert.equal(getHaulBatchLimit(state, 'grapes', 2), 4, 'Baskets double batch haul for carryable items');
    assert.equal(getHaulBatchLimit(state, 'iron_ingot', 2), 2, 'Baskets do not double heavy metal bars');

    assert.equal(getResourceStoragePool('wheat'), 'grain');
    assert.equal(getResourceStoragePool('wine'), 'cellar');
    assert.equal(getResourceStoragePool('gold_bar'), 'metal');
    assert.equal(getResourceStoragePool('plank'), 'general');

    clearGrassPlot(state, 5, 5, 3, 3);
    clearGrassPlot(state, 9, 5, 3, 3);
    clearGrassPlot(state, 5, 9, 3, 3);
    assert.equal(placeBuilding(state, bus, 'granary', 5, 5), true);
    assert.equal(placeBuilding(state, bus, 'cellar', 9, 5), true);
    assert.equal(placeBuilding(state, bus, 'treasury_vault', 5, 9), true);
    for (const b of state.buildings) {
      if (b.type === 'granary' || b.type === 'cellar' || b.type === 'treasury_vault') {
        completeBuildingConstruction(state, bus, b);
      }
    }

    const pools = getStoragePoolBreakdown(state);
    assert.ok(pools.grain.cap >= 260, 'Granary provides dedicated grain pool capacity');
    assert.ok(pools.cellar.cap >= 180, 'Cellar provides dedicated cellar pool capacity');
    assert.ok(pools.metal.cap >= 220, 'Treasury Vault provides dedicated metal pool capacity');
  });

  it('enforces 1000+2000+2500 gold vault capacity, tracks inflation, and allows Exchequer coin recasting', () => {
    const state = makeTestState();
    const bus = new EventBus();
    assert.equal(getGoldCapacity(state), 1000, 'Starter town without town_hall/vault starts with 1000 gold cap');

    state.resources.gold = 900;
    const capRes = addGoldCapped(state, bus, 300);
    assert.equal(capRes.added, 100);
    assert.equal(capRes.overflow, 200);
    assert.equal(state.resources.gold, 1000);

    state.resources.plank = 200;
    state.resources.stone = 200;
    state.resources.iron_ingot = 30;
    state.resources.gold = 2000;

    clearGrassPlot(state, 5, 5, 3, 3);
    assert.equal(placeBuilding(state, bus, 'town_hall', 5, 5), true);
    const th = state.buildings.find((b) => b.type === 'town_hall')!;
    completeBuildingConstruction(state, bus, th);
    assert.equal(getGoldCapacity(state), 3000, 'Base 1000 + Town Hall 2000 = 3000 gold cap');

    clearGrassPlot(state, 9, 5, 3, 3);
    clearGrassPlot(state, 5, 9, 3, 3);
    assert.equal(placeBuilding(state, bus, 'treasury_vault', 9, 5), true);
    assert.equal(placeBuilding(state, bus, 'exchequer', 5, 9), true);
    const tv = state.buildings.find((b) => b.type === 'treasury_vault')!;
    const ex = state.buildings.find((b) => b.type === 'exchequer')!;
    completeBuildingConstruction(state, bus, tv);
    completeBuildingConstruction(state, bus, ex);
    assert.equal(getGoldCapacity(state), 9000, 'Base 1000 + Town Hall 2000 + Vault 6000 = 9000 gold cap');

    // Recasting requires assigned official in Exchequer
    state.resources.gold = 7800;
    state.economy.inflationPct = 20;
    assert.equal(recastGoldToBar(state, bus, 1), false, 'Idle exchequer without official cannot recast');
    assert.ok(getEffectiveInflationMult(state) > 1.15);

    ex.assignedWorkerIds.push(state.townies[0].id);
    assert.ok(getEffectiveInflationMult(state) <= 1.11, 'Staffed exchequer halves effective inflation impact');
    const goldBefore = state.resources.gold;
    const barsBefore = state.resources.gold_bar ?? 0;
    assert.equal(recastGoldToBar(state, bus, 1), true);
    assert.equal(state.resources.gold, goldBefore - COIN_RECAST_COST);
    assert.equal(state.resources.gold_bar, barsBefore + 1);
    assert.equal(state.economy.inflationPct, 14, 'Recasting 1 gold bar reduces inflation by 6%');

    // Auto-recast threshold triggers during tickInflationDaily
    state.economy.autoRecastThresholdPct = 80;
    tickInflationDaily(state, bus);
    assert.equal(state.resources.gold_bar, barsBefore + 2, 'Auto-recast should trigger above 80% capacity');
  });
});

describe('v2.8.0 Pathfinding Recovery, Multi-Housing, Doubling Vaults, Salaries, Wishlist & Expeditions', () => {
  const clearGrassPlot = (state: ReturnType<typeof makeTestState>, x: number, y: number, w = 4, h = 4) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const t = getTile(state, x + dx, y + dy);
        if (t) {
          t.terrain = 'grass';
          t.buildingId = null;
          t.hasRoad = false;
          t.roadTier = 0;
        }
      }
    }
  };

  it('fixes cobbler/building reachability: escapes unwalkable tiles cleanly and clears stale cooldown status', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 1200;
    state.resources.plank = 100;
    state.resources.stone = 60;
    state.resources.leather = 20;

    clearGrassPlot(state, 10, 10, 4, 4);
    assert.equal(placeBuilding(state, bus, 'cobbler', 11, 11), true);
    const cobbler = state.buildings.find((b) => b.type === 'cobbler')!;
    completeBuildingConstruction(state, bus, cobbler);

    // Put a townie inside an unwalkable tile (building footprint): A* from that tile still recovers cleanly
    const worker = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker')!;
    worker.x = cobbler.x;
    worker.y = cobbler.y;
    const path = findPathToAny(state, { x: worker.x, y: worker.y }, [{ x: cobbler.x, y: cobbler.y - 1 }]);
    assert.ok(path !== null, 'Pathfinder should escape unwalkable start tile to reachable cobbler access');

    // Stale unreachable text clears when unreachableCooldown expires
    cobbler.unreachableCooldown = 0.5;
    cobbler.statusText = '無法抵達建築！';
    tickEnvironmentRegrowth(state, 1.0);
    assert.equal(cobbler.unreachableCooldown, 0);
    assert.equal(cobbler.statusText, '待機中');
  });

  it('supports 1x1 cottage and 3x3 manor_house alongside townhouse with tax, upgrade scaling, and catalog registration', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 2000;
    state.resources.plank = 200;
    state.resources.stone = 200;
    state.resources.furniture = 20;
    state.resources.tools = 20;
    state.resources.iron_goods = 20;

    assert.equal(BUILDINGS.cottage.width, 1);
    assert.equal(BUILDINGS.cottage.height, 1);
    assert.equal(BUILDINGS.cottage.housingCapacity, 2);
    assert.equal(BUILDINGS.manor_house.width, 3);
    assert.equal(BUILDINGS.manor_house.height, 3);
    assert.equal(BUILDINGS.manor_house.housingCapacity, 8);
    assert.equal(BUILD_MENU_ORDER.length, Object.keys(BUILDINGS).length);

    const popBefore = state.townies.length;
    clearGrassPlot(state, 6, 6, 6, 6);
    assert.equal(placeBuilding(state, bus, 'cottage', 6, 6), true);
    assert.equal(placeBuilding(state, bus, 'manor_house', 8, 6), true);
    const cot = state.buildings.find((b) => b.type === 'cottage')!;
    const man = state.buildings.find((b) => b.type === 'manor_house')!;
    completeBuildingConstruction(state, bus, cot);
    completeBuildingConstruction(state, bus, man);
    assert.equal(state.townies.length, popBefore + 2 + 8, 'Cottage (+2) and Manor House (+8) spawn residents');

    // Upgrade manor_house adds 4 more residents
    completeBuildingUpgrade(state, bus, man);
    assert.equal(state.townies.length, popBefore + 2 + 8 + 4, 'Upgrading Manor House spawns 4 residents');
  });

  it('doubles gold vault capacity per level, pays daily admin salaries, and supports batch & one-shot coin recasting', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 2000;
    state.resources.plank = 250;
    state.resources.stone = 250;
    state.resources.iron_ingot = 40;

    clearGrassPlot(state, 5, 5, 3, 3);
    clearGrassPlot(state, 9, 5, 3, 3);
    clearGrassPlot(state, 5, 9, 3, 3);
    assert.equal(placeBuilding(state, bus, 'town_hall', 5, 5), true);
    assert.equal(placeBuilding(state, bus, 'treasury_vault', 9, 5), true);
    assert.equal(placeBuilding(state, bus, 'exchequer', 5, 9), true);
    const th = state.buildings.find((b) => b.type === 'town_hall')!;
    const tv = state.buildings.find((b) => b.type === 'treasury_vault')!;
    const ex = state.buildings.find((b) => b.type === 'exchequer')!;
    completeBuildingConstruction(state, bus, th);
    completeBuildingConstruction(state, bus, tv);
    completeBuildingConstruction(state, bus, ex);

    assert.equal(getGoldCapacity(state), 9000);
    th.level = 2; // 4000
    tv.level = 2; // 12000
    assert.equal(getGoldCapacity(state), 1000 + 4000 + 12000, 'Lv.2 doubles Town Hall (4000) & Vault (12000)');
    th.level = 3; // 8000
    tv.level = 3; // 24000
    assert.equal(getGoldCapacity(state), 1000 + 8000 + 24000, 'Lv.3 doubles Town Hall (8000) & Vault (24000)');

    // Staff Town Hall (Lv.3) and Exchequer (Lv.1) to test daily salaries & tax boost suspension
    th.assignedWorkerIds = [state.townies[0].id, state.townies[1].id];
    ex.assignedWorkerIds = [state.townies[2].id];
    const sal = computeDailySalariesSummary(state);
    assert.ok(sal.totalDailySalary > 0);
    assert.equal(getTownHallTaxMult(state), 1.25);

    // One-shot & batch recasting
    state.resources.gold = 30000;
    const castCount = recastExcessGoldOneShot(state, bus, 0.7);
    assert.ok(castCount >= 5, 'One-shot excess recasting converts surplus above 70% into gold bars');
    setRecastBatchCount(state, bus, 3);
    assert.equal(state.economy.recastBatchCount, 3);

    // Insufficient treasury for daily salary suspends bonuses cleanly
    state.resources.gold = 0;
    setTaxRatePct(state, bus, 0);
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.ok((state.economy.unpaidSalaryDays ?? 0) >= 1);
    assert.equal(hasActiveExchequer(state), false, 'Unpaid salaries suspend exchequer active status');
    assert.equal(getTownHallTaxMult(state), 1.0, 'Unpaid salaries suspend town_hall 25% tax boost');
  });

  it('expands trade wishlist up to 12 items (2.5x supply) and resolves 2-day self-dispatched expeditions', () => {
    const state = makeTestState();
    const bus = new EventBus();
    state.resources.gold = 2000;
    state.resources.log = 10;
    state.resources.plank = 80;
    state.resources.stone = 60;
    state.resources.bread = 50;

    clearGrassPlot(state, 5, 5, 3, 3);
    clearGrassPlot(state, 9, 5, 3, 3);
    assert.equal(placeBuilding(state, bus, 'trading_post', 5, 5), true);
    assert.equal(placeBuilding(state, bus, 'trading_post', 9, 5), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    const posts = state.buildings.filter((b) => b.type === 'trading_post');
    posts[0].assignedWorkerIds.push(state.townies[0].id);
    posts[1].assignedWorkerIds.push(state.townies[1].id);

    const wishCap = getMaxWishlistCount(state);
    assert.equal(wishCap, 10, '2 trading posts unlock 10 wishlist slots');
    for (const r of ['stone', 'iron_ore', 'gold_ore', 'clay', 'charcoal', 'grapes', 'honey', 'wool'] as const) {
      assert.equal(toggleRequestedResource(state, bus, r), true);
    }

    const merchants = spawnVisitingCaravans(state);
    assert.ok(merchants.length >= 2);
    const ironOffer = merchants[0].selling.find((s) => s.resource === 'iron_ore');
    assert.ok(ironOffer && ironOffer.maxStock >= 20, 'Wishlist stock scales up at 2.5x');

    // Dispatch player expedition buying depleted minerals and selling bread
    const expStats = getExpeditionStats(state);
    assert.equal(expStats.maxConcurrent, 2);
    const pv = previewExpedition(state, { sell: { bread: 10 }, buy: { iron_ore: 12, stone: 10 } });
    assert.equal(pv.canDispatch, true);

    const ironBefore = state.resources.iron_ore;
    const stoneBefore = state.resources.stone;
    assert.equal(dispatchExpedition(state, bus, { sell: { bread: 10 }, buy: { iron_ore: 12, stone: 10 } }), true);
    assert.equal(state.resources.bread, 40);
    assert.equal(state.trade!.activeExpeditions?.length, 1);

    // Advance 2 days -> expedition arrives home with income + ore
    state.day += 2;
    tickTradeDaily(state, bus);
    assert.equal(state.trade!.activeExpeditions?.length, 0);
    assert.equal(state.resources.iron_ore, ironBefore + 12);
    assert.equal(state.resources.stone, stoneBefore + 10);
  });
});

describe('v2.9.0 Handcart System (Wheelwright/Carts) & Auto-Expedition Dispatch', () => {
  const clearGrassPlot = (state: ReturnType<typeof makeTestState>, x: number, y: number, w = 4, h = 4) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const t = getTile(state, x + dx, y + dy);
        if (t) {
          t.terrain = 'grass';
          t.buildingId = null;
          t.hasRoad = false;
          t.roadTier = 0;
        }
      }
    }
  };

  it('registers wheelwright (80 total buildings) & carts (47 resources) with heavy haul 3x and +50 expedition capacity', () => {
    const state = makeTestState();
    const bus = new EventBus();
    assert.equal(BUILD_MENU_ORDER.length, Object.keys(BUILDINGS).length);
    assert.equal(BUILD_MENU_ORDER.length, 80);
    assert.equal(RESOURCE_LIST.length, 47);
    assert.ok(BUILDINGS.wheelwright.recipes && BUILDINGS.wheelwright.recipes.length >= 2);
    assert.ok(HEAVY_CART_RESOURCES.has('iron_ore'));
    assert.ok(HEAVY_CART_RESOURCES.has('stone'));
    assert.ok(BASKET_CARRYABLE_RESOURCES.has('bread'));

    clearGrassPlot(state, 6, 6, 3, 3);
    assert.equal(placeBuilding(state, bus, 'wheelwright', 6, 6), true);
    assert.equal(placeBuilding(state, bus, 'trading_post', 10, 6), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    state.resources.carts = 0;
    state.resources.baskets = 0;
    assert.equal(getCartLogisticsInfo(state).active, false);
    assert.equal(getHaulBatchLimit(state, 'iron_ore', 4), 4);
    const baseExp = getExpeditionStats(state);
    assert.equal(baseExp.hasCartBonus, false);

    // Enable carts -> 3x heavy haul & +50 expedition capacity
    state.resources.carts = 3;
    const cartInfo = getCartLogisticsInfo(state);
    assert.equal(cartInfo.active, true);
    assert.equal(cartInfo.heavyMult, 3);
    assert.equal(cartInfo.speedBonusPct, 12);
    assert.equal(getHaulBatchLimit(state, 'iron_ore', 4), 12);
    assert.equal(getHaulBatchLimit(state, 'bread', 4), 8);

    const cartOnlyExp = getExpeditionStats(state);
    assert.equal(cartOnlyExp.hasCartBonus, true);
    assert.equal(cartOnlyExp.cargoCapacity, baseExp.cargoCapacity + 50);

    // Carts + Baskets synergize on light goods to 3x and stack +25/+50 expedition capacity
    state.resources.baskets = 3;
    assert.equal(getHaulBatchLimit(state, 'bread', 4), 12);

    const cartAndBasketExp = getExpeditionStats(state);
    assert.equal(cartAndBasketExp.hasCartBonus, true);
    assert.equal(cartAndBasketExp.hasBasketBonus, true);
    assert.equal(cartAndBasketExp.cargoCapacity, baseExp.cargoCapacity + 50 + 25);
  });

  it('automatically dispatches player expeditions on surplus/deficit while protecting minReserveGold', () => {
    const state = makeTestState();
    const bus = new EventBus();
    clearGrassPlot(state, 5, 5, 3, 3);
    assert.equal(placeBuilding(state, bus, 'trading_post', 5, 5), true);
    const post = state.buildings.find((b) => b.type === 'trading_post')!;
    completeBuildingConstruction(state, bus, post);
    post.assignedWorkerIds.push(state.townies[0].id);

    state.resources.bread = 90;
    state.resources.iron_ore = 4;
    state.resources.gold = 220;

    setAutoExpeditionEnabled(state, bus, true);
    setAutoExpeditionReserveGold(state, bus, 200);
    setAutoExpeditionRule(state, bus, 'sell', 'bread', 40);
    setAutoExpeditionRule(state, bus, 'buy', 'iron_ore', 20);

    const cfg = getAutoExpeditionConfig(state);
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.minReserveGold, 200);

    // Available gold above reserve = 20 (< base escort fee 25) -> blocked to protect reserve
    assert.equal(tryDispatchAutoExpeditions(state, bus), false);
    assert.equal(state.trade!.activeExpeditions?.length ?? 0, 0);

    // Give enough treasury above reserve -> dispatches sell surplus + buy ore while keeping >= minReserveGold
    state.resources.gold = 800;
    assert.equal(tryDispatchAutoExpeditions(state, bus), true);
    assert.equal(state.trade!.activeExpeditions?.length, 1);
    assert.ok(state.resources.gold >= 200, 'Gold after auto-expedition must remain >= minReserveGold');
    assert.ok(state.resources.bread < 90, 'Surplus bread was packed for sale');

    // Advance 2 days via tickTradeDaily -> resolves arrival
    state.day += 2;
    tickTradeDaily(state, bus);
    assert.ok(state.resources.iron_ore > 4, 'Auto-expedition delivered iron ore');
  });
});

import './v3_defense_and_shifts.test';
import './v31_logistics_upgrade_sync.test';
import './v32_fixes_and_refactor.test';
import './v34_decor_and_walls.test';
import './v35_military_ux_and_fixes.test';
import './v36_charters_and_fixes.test';
import './v361_arch_and_perf.test';
import './v362_phase_c_modular.test';
import './v37_terrain_buildings.test';
import './v38_endgame_and_polish.test';
import './v39_perf_and_fixes.test';
import './v40_art_and_controls.test';
import './v41_building_art.test';
import './v42_full_hd_world.test';
import './v43_roads_anim_and_atmosphere.test';
import './v44_building_level_evolution.test';






