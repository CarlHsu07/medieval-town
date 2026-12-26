import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus, TerrainDirtyPayload } from '../src/core/EventBus';
import { createInitialGameState, createBuildingInstance } from '../src/simulation/GameState';
import {
  ensureDefenseState,
  setPeaceMode,
  spawnRaidWave,
  tickDefense,
} from '../src/simulation/DefenseSystem';
import { buildSimIndex } from '../src/simulation/SimIndex';
import { getCropSiteModifiers } from '../src/simulation/TownieAI';
import { chooseSeasonalFestival } from '../src/simulation/AlmanacSystem';
import { getTotalFoodDailyDelta, tickEconomy } from '../src/simulation/EconomySystem';
import { placeBuilding, demolishAt } from '../src/simulation/BuildingSystem';
import { setAutoTradeRule, toggleAutoTradeRuleEnabled } from '../src/simulation/TradeSystem';
import { computeBuildBannerState } from '../src/ui/BuildBannerHelper';
import { getTile } from '../src/world/WorldMap';

describe('v3.9.0 Performance Engine, Verified Bug Fixes & UX Upgrades', () => {
  it('B1: does not award raidsDefended or reset tributeCount when peace mode cancels an active raid', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 901, peaceMode: false });
    const bus = new EventBus();
    const def = ensureDefenseState(state, false);
    def.tributeCount = 2;

    spawnRaidWave(state, bus, 'north');
    assert.equal(def.raidActive, true);
    assert.ok(def.raiders.length > 0);

    // Toggle peace mode mid-raid
    setPeaceMode(state, bus, true);
    assert.equal(def.raidCancelledByPeace, true);

    // Simulate raiders finishing retreat off the map
    def.raiders = [];
    tickDefense(state, bus, 0.25);

    assert.equal(def.raidActive, false);
    assert.equal(def.raidsDefended, 0, 'Peace cancellation must not award raidsDefended');
    assert.equal(def.raidsLost, 0, 'Peace cancellation must not count as raidsLost');
    assert.equal(def.tributeCount, 2, 'Peace cancellation must not reset tributeCount');
  });

  it('B2: removes breached wall from shared SimIndex in the same tick and emits localized terrain:dirty', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 902, peaceMode: false });
    const bus = new EventBus();
    const dirtyPayloads: Array<TerrainDirtyPayload | undefined> = [];
    bus.on('terrain:dirty', (p) => dirtyPayloads.push(p));

    const wx = 22;
    const wy = 22;
    const t = getTile(state, wx, wy)!;
    t.terrain = 'grass';
    t.buildingId = null;
    const adj = getTile(state, wx + 1, wy)!;
    adj.terrain = 'grass';
    adj.buildingId = null;

    const wall = createBuildingInstance(state, 'palisade', wx, wy, true);
    wall.wallHp = 10;
    wall.wallMaxHp = 120;
    state.buildings.push(wall);
    t.buildingId = wall.id;

    const def = ensureDefenseState(state, false);
    def.raidActive = true;
    def.raiders = [
      {
        id: 'sapper_breach_test',
        raiderClass: 'raider_sapper',
        x: wx + 1,
        y: wy,
        prevX: wx + 1,
        prevY: wy,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: 115,
        maxHp: 115,
        damage: 18,
        speed: 1.8,
        targetBuildingId: wall.id,
        attackCooldown: 0,
        lootCarriedGold: 0,
        lootCarriedGoods: 0,
        lootGoodsMap: {},
        retreating: false,
      },
    ];

    const simIndex = buildSimIndex(state);
    assert.equal(simIndex.buildingsById.has(wall.id), true);

    tickDefense(state, bus, 0.25, simIndex);

    assert.equal(simIndex.buildingsById.has(wall.id), false, 'Breached wall must be evicted from SimIndex immediately');
    assert.equal(state.buildings.some((b) => b.id === wall.id), false);
    assert.ok(
      dirtyPayloads.some((p) => p && p.gx === wx && p.gy === wy),
      'Breached wall must emit localized terrain:dirty { gx, gy }'
    );
  });

  it('B3: applies harvest_blessing +20% speed bonus to non-soil crops such as apiary', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 903, peaceMode: true });
    const bus = new EventBus();
    const apiary = createBuildingInstance(state, 'apiary', 26, 26, true);
    state.season = 'summer';

    const baseMod = getCropSiteModifiers(state, apiary);
    state.almanac!.pendingFestivalChoice = true;
    assert.equal(chooseSeasonalFestival(state, bus, 'harvest_blessing'), true);
    const boostedMod = getCropSiteModifiers(state, apiary);

    assert.ok(
      boostedMod.speedMult > baseMod.speedMult * 1.19,
      `Expected apiary harvest_blessing speedMult (${boostedMod.speedMult}) > 1.19x base (${baseMod.speedMult})`
    );
  });

  it('B4 & P5: backs off unreachable wounded soldier pathing and recovers via field triage without deadlocking', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 904, peaceMode: false });
    const bus = new EventBus();

    // Place an infirmary surrounded completely by water so it is unreachable
    const ix = 14;
    const iy = 14;
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        const tile = getTile(state, ix + dx, iy + dy)!;
        tile.terrain = dx >= 0 && dx < 2 && dy >= 0 && dy < 2 ? 'grass' : 'water';
        tile.buildingId = null;
        tile.hasRoad = false;
        tile.roadTier = 0;
      }
    }
    const inf = createBuildingInstance(state, 'infirmary', ix, iy, true);
    state.buildings.push(inf);
    for (let dy = 0; dy < inf.height; dy++) {
      for (let dx = 0; dx < inf.width; dx++) {
        getTile(state, ix + dx, iy + dy)!.buildingId = inf.id;
      }
    }

    const def = ensureDefenseState(state, false);
    def.soldiers.push({
      id: 'sol_stranded_1',
      name: '孤立守衛',
      soldierClass: 'swordsman',
      barracksId: '',
      stationBuildingId: null,
      x: 40,
      y: 40,
      prevX: 40,
      prevY: 40,
      path: [],
      facing: 1,
      walkPhase: 0,
      hp: 20,
      maxHp: 120,
      state: 'WOUNDED',
      attackCooldown: 0,
      gearDurability: 100,
    });

    state.tick = 10;
    tickDefense(state, bus, 0.5);
    const s = def.soldiers[0];
    assert.ok((s.pathRetryTick ?? 0) > state.tick, 'Unreachable path sets backoff pathRetryTick');
    assert.ok(s.hp > 20, 'Unreachable wounded soldier slowly recovers HP via field triage');

    // Run until recovered
    for (let i = 0; i < 120; i++) {
      state.tick += 1;
      tickDefense(state, bus, 0.5);
    }
    assert.equal(s.state, 'PATROL', 'Wounded soldier eventually recovers and returns to PATROL');
    assert.equal(s.hp, s.maxHp);
  });

  it('P3 & Module C: emits localized terrain:dirty on build/demolish, tracks gold/food daily net deltas, and preserves split helpers', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 905, peaceMode: true });
    const bus = new EventBus();
    const dirtyEvents: Array<TerrainDirtyPayload | undefined> = [];
    bus.on('terrain:dirty', (p) => dirtyEvents.push(p));

    // Find an open grass tile for road placement & demolish
    let rx = -1;
    let ry = -1;
    for (let y = 10; y < 50 && rx < 0; y++) {
      for (let x = 10; x < 50; x++) {
        const t = getTile(state, x, y)!;
        if (t.terrain === 'grass' && t.buildingId === null && !t.hasRoad) {
          rx = x;
          ry = y;
          break;
        }
      }
    }
    assert.ok(rx >= 0);
    assert.equal(placeBuilding(state, bus, 'road', rx, ry), true);
    assert.deepEqual(dirtyEvents[dirtyEvents.length - 1], { gx: rx, gy: ry });

    assert.equal(demolishAt(state, bus, rx, ry, () => {}), true);
    assert.deepEqual(dirtyEvents[dirtyEvents.length - 1], { gx: rx, gy: ry });

    // Roll over 2 days to populate prevDaySnapshot and dailyNetDelta (including gold & food)
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 2.0);
    const goldAfterDay1 = Math.floor(state.resources.gold);
    state.resources.gold += 50;
    state.resources.bread += 12;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 2.0);

    assert.equal(typeof state.economy.dailyGoldNetDelta, 'number');
    assert.ok(
      (state.economy.dailyGoldNetDelta ?? 0) !== 0 || Math.floor(state.resources.gold) === goldAfterDay1
    );
    const foodDelta = getTotalFoodDailyDelta(state);
    assert.equal(typeof foodDelta, 'number');

    // Verify TradeAutoRules re-exports and BuildBannerHelper
    setAutoTradeRule(state, bus, 'log', { sellAbove: 100 });
    assert.equal(state.trade?.rules.log?.sellAbove, 100);
    assert.equal(toggleAutoTradeRuleEnabled(state, bus, 'log'), false);

    const banner = computeBuildBannerState(state, { kind: 'demolish' }, {
      buildingAnchor: null,
      roadCursor: null,
      roadStart: null,
      roadEnd: null,
      roadPlan: null,
    });
    assert.ok(banner.text.includes('拆除'));
  });
});
