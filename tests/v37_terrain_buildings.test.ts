import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus';
import { isGarrisonStationType, isMilitaryBuildingType } from '../src/core/types';
import {
  BUILD_MENU_ORDER,
  BUILDINGS,
  BUILDING_UI_CATEGORY_MAP,
  RESOURCE_LIST,
} from '../src/simulation/ResourceDef';
import { createInitialGameState, createBuildingInstance, allocateId } from '../src/simulation/GameState';
import {
  checkPlacement,
  getBorderZoneDepth,
  getWindPumpRadius,
  isInBorderZone,
} from '../src/simulation/BuildingSystem';
import { getCropSiteModifiers, hasWindPumpIrrigation } from '../src/simulation/TownieAI';
import {
  calcExpeditionEscortFee,
  getExpeditionStats,
  getRiverDockStats,
  getTradingPostStats,
} from '../src/simulation/TradeSystem';
import {
  ensureDefenseState,
  getBeaconDeterrenceBonus,
  getDefenseSummary,
  getWatchtowerGarrisonCapacity,
  hasActiveBeacon,
  isBeaconOnHighland,
  rebalanceSoldierGarrisons,
  setWatchtowerGarrisonMode,
  tickDefense,
  tickDefenseDaily,
} from '../src/simulation/DefenseSystem';
import { SOLDIER_SPECS } from '../src/data/buildings/military';
import { tickAlmanacDaily } from '../src/simulation/AlmanacSystem';
import { getTile } from '../src/world/WorldMap';

describe('v3.7.0 Terrain Feature Buildings (80 buildings)', () => {
  it('registers all 4 terrain buildings cleanly (80 buildings / 47 resources)', () => {
    assert.equal(BUILD_MENU_ORDER.length, 80);
    assert.equal(Object.keys(BUILDINGS).length, 80);
    assert.equal(RESOURCE_LIST.length, 47);

    assert.equal(BUILDING_UI_CATEGORY_MAP.river_dock, 'commerce_fest');
    assert.equal(BUILDING_UI_CATEGORY_MAP.wind_pump, 'gather');
    assert.equal(BUILDING_UI_CATEGORY_MAP.mountain_beacon, 'defense');
    assert.equal(BUILDING_UI_CATEGORY_MAP.border_outpost, 'defense');

    assert.equal(isGarrisonStationType('watchtower'), true);
    assert.equal(isGarrisonStationType('border_outpost'), true);
    assert.equal(isMilitaryBuildingType('mountain_beacon'), true);
    assert.equal(isMilitaryBuildingType('border_outpost'), true);
  });

  it('enforces border zone placement for border_outpost and highland stone bonus for mountain_beacon', () => {
    const state = createInitialGameState({ mapSize: 96, terrain: 'plains', seed: 77, peaceMode: false });
    state.resources.gold = 9999;

    const depth = getBorderZoneDepth(96);
    assert.equal(depth, 21);
    assert.equal(isInBorderZone(96, 46, 46, 3, 3), false);
    assert.equal(isInBorderZone(96, 2, 2, 3, 3), true);

    // Clear center 3x3 grass tiles and verify border_outpost is rejected
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        const t = getTile(state, 46 + dx, 46 + dy)!;
        t.terrain = 'grass';
        t.buildingId = null;
        t.hasRoad = false;
        t.roadTier = 0;
      }
    }
    const centerCheck = checkPlacement(state, 'border_outpost', 46, 46);
    assert.equal(centerCheck.ok, false);
    assert.ok(centerCheck.reason?.includes('邊境'));

    // Clear edge 3x3 grass tiles and verify border_outpost is accepted
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        const t = getTile(state, 2 + dx, 2 + dy)!;
        t.terrain = 'grass';
        t.buildingId = null;
        t.hasRoad = false;
        t.roadTier = 0;
      }
    }
    const edgeCheck = checkPlacement(state, 'border_outpost', 2, 2);
    assert.equal(edgeCheck.ok, true);

    // Highland stone beacon deterrence (+8 vs +4)
    const beacon = createBuildingInstance(state, 'mountain_beacon', 10, 10, true);
    state.buildings.push(beacon);
    // Clear any stone deposits around (10,10) first
    for (let y = 7; y <= 14; y++) {
      for (let x = 7; x <= 14; x++) {
        const t = getTile(state, x, y);
        if (t) {
          t.depositType = undefined;
          t.depositAmount = undefined;
        }
      }
    }
    assert.equal(isBeaconOnHighland(state, beacon), false);
    assert.equal(getBeaconDeterrenceBonus(state), 4);

    // Add a stone deposit adjacent to the beacon
    const stoneTile = getTile(state, 12, 10)!;
    stoneTile.depositType = 'stone';
    stoneTile.depositAmount = 80;
    assert.equal(isBeaconOnHighland(state, beacon), true);
    assert.equal(getBeaconDeterrenceBonus(state), 8);
  });

  it('wind_pump provides drought immunity, +15% crop speed, and level-scaled radius', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 12, peaceMode: true });
    state.season = 'summer';
    state.weather = 'drought';

    const farm = createBuildingInstance(state, 'farm', 20, 20, true);
    farm.soilFertility = 80;
    state.buildings.push(farm);

    const beforeMod = getCropSiteModifiers(state, farm);
    assert.equal(hasWindPumpIrrigation(state, farm), false);
    assert.equal(beforeMod.hasWindPumpIrrigation, false);

    const pump = createBuildingInstance(state, 'wind_pump', 25, 20, true);
    assert.equal(getWindPumpRadius(pump), 10);
    pump.level = 3;
    assert.equal(getWindPumpRadius(pump), 16);
    state.buildings.push(pump);

    const afterMod = getCropSiteModifiers(state, farm);
    assert.equal(hasWindPumpIrrigation(state, farm), true);
    assert.equal(afterMod.hasWindPumpIrrigation, true);
    // Drought normal is 0.65x; wind_pump grants 1.0x weather * 1.15x pump speed
    assert.ok(afterMod.speedMult > beforeMod.speedMult * 1.5);
  });

  it('river_dock synergizes with trading_post for merchants, expedition cargo, trip days, and escort fee', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'valley', seed: 31, peaceMode: true });
    const post = createBuildingInstance(state, 'trading_post', 20, 20, true);
    post.assignedWorkerIds = ['t_clerk_1'];
    state.buildings.push(post);

    const baseTp = getTradingPostStats(state);
    const baseExp = getExpeditionStats(state);
    const baseEscort = calcExpeditionEscortFee(state, 50);

    const dock = createBuildingInstance(state, 'river_dock', 24, 20, true);
    dock.assignedWorkerIds = ['t_dock_1'];
    state.buildings.push(dock);

    const dockStats = getRiverDockStats(state);
    assert.equal(dockStats.mannedCount, 1);
    assert.equal(dockStats.extraCargoCap, 40);
    assert.equal(dockStats.tripDaysReduction, 1);

    const nextTp = getTradingPostStats(state);
    const nextExp = getExpeditionStats(state);
    const nextEscort = calcExpeditionEscortFee(state, 50);

    assert.equal(nextTp.maxMerchants, baseTp.maxMerchants + 1);
    assert.equal(nextTp.stagingCapacity, baseTp.stagingCapacity + 40);
    assert.equal(nextExp.cargoCapacity, baseExp.cargoCapacity + 40);
    assert.equal(nextExp.tripDays, Math.max(1, baseExp.tripDays - 1));
    assert.equal(nextExp.hasRiverDockBonus, true);
    assert.ok(nextEscort < baseEscort);
  });

  it('mountain_beacon gives 2-day early warning and border_outpost garrisons & sallies melee troops', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 99, peaceMode: false });
    const def = ensureDefenseState(state, false);
    def.graceDaysLeft = 0;
    def.threatLevel = 84;
    def.raidWarningDays = 0;

    const beacon = createBuildingInstance(state, 'mountain_beacon', 12, 12, true);
    state.buildings.push(beacon);
    assert.equal(hasActiveBeacon(state), true);

    tickDefenseDaily(state, bus);
    assert.equal(def.raidWarningDays, 2);

    // Border outpost garrison & melee sally-out
    const outpost = createBuildingInstance(state, 'border_outpost', 4, 4, true);
    state.buildings.push(outpost);
    assert.equal(getWatchtowerGarrisonCapacity(outpost), 3);

    const swSpec = SOLDIER_SPECS.swordsman;
    const soldier = {
      id: allocateId(state, 'soldier'),
      name: '羅蘭',
      soldierClass: 'swordsman' as const,
      barracksId: 'bk_1',
      stationBuildingId: null as string | null,
      x: 5,
      y: 5,
      prevX: 5,
      prevY: 5,
      path: [],
      facing: 1 as const,
      walkPhase: 0,
      hp: swSpec.maxHp,
      maxHp: swSpec.maxHp,
      state: 'PATROL' as const,
      attackCooldown: 0,
      gearDurability: 100,
    };
    def.soldiers.push(soldier);
    rebalanceSoldierGarrisons(state);
    assert.equal(soldier.stationBuildingId, outpost.id);
    assert.equal(soldier.state, 'GARRISON');

    // Mode toggle works on border_outpost
    assert.equal(setWatchtowerGarrisonMode(state, bus, outpost.id, 'paused'), true);
    assert.equal(soldier.stationBuildingId, null);
    assert.equal(setWatchtowerGarrisonMode(state, bus, outpost.id, 'balanced'), true);
    assert.equal(soldier.stationBuildingId, outpost.id);

    // Spawn a raider near the outpost and verify melee soldier sallies out and damages it
    def.raidActive = true;
    const raider = {
      id: allocateId(state, 'raider'),
      raiderClass: 'bandit_scout' as const,
      x: 6,
      y: 5,
      prevX: 6,
      prevY: 5,
      path: [],
      facing: 1 as const,
      walkPhase: 0,
      hp: 85,
      maxHp: 85,
      damage: 10,
      speed: 2.0,
      targetBuildingId: null,
      attackCooldown: 5,
      lootCarriedGold: 0,
      lootCarriedGoods: 0,
      lootGoodsMap: {},
      retreating: false,
    };
    def.raiders.push(raider);
    tickDefense(state, bus, 0.2);
    assert.ok(raider.hp < 85, 'Stationed border_outpost melee soldier should sally out and attack nearby raider');

    const sum = getDefenseSummary(state);
    assert.equal(sum.beaconCount, 1);
    assert.equal(sum.outpostCount, 1);
    assert.equal(sum.mannedOutpostCount, 1);

    // Verify new v3.7.0 achievements unlock
    const dock = createBuildingInstance(state, 'river_dock', 18, 18, true);
    const pump = createBuildingInstance(state, 'wind_pump', 22, 18, true);
    state.buildings.push(dock, pump);
    tickAlmanacDaily(state, bus);
    assert.ok(state.almanac?.unlockedAchievements.includes('frontier_warden'));
    assert.ok(state.almanac?.unlockedAchievements.includes('river_baron'));
  });
});
