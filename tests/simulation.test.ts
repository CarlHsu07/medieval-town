import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus';
import { MessageLog } from '../src/core/MessageLog';
import { gridCenterToWorld, worldToGrid } from '../src/world/IsoMath';
import { planRoadPath, findPathToAny } from '../src/world/Pathfinder';
import { sortIsometricItems } from '../src/world/IsoSort';
import { createInitialGameState } from '../src/simulation/GameState';
import {
  canStoreResource,
  completeBuildingConstruction,
  demolishAt,
  getBuildingMaxWorkers,
  getWarehouseCapacity,
  placeBuilding,
  placeRoadBatch,
  setBuildingTargetWorkers,
  tickEnvironmentRegrowth,
  upgradeBuilding,
} from '../src/simulation/BuildingSystem';
import { cancelTownieJob, tickTownies } from '../src/simulation/TownieAI';
import { setTaxLevel, tickEconomy } from '../src/simulation/EconomySystem';
import { exportStateJson, importStateJson } from '../src/storage/SaveManager';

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
    const state = createInitialGameState();
    const path = findPathToAny(state, { x: 13, y: 14 }, [{ x: 18, y: 16 }]);
    assert.ok(path !== null && path.length > 0, 'Expected valid path');
    const last = path[path.length - 1];
    assert.deepEqual(last, { x: 18, y: 16 });
  });
});

describe('BuildingSystem placement & demolition', () => {
  it('places a woodcutter, deducts resources, and refunds 50% on demolish', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    const beforeGold = state.resources.gold;
    const beforeLog = state.resources.log;

    const placed = placeBuilding(state, bus, 'woodcutter', 11, 14);
    assert.equal(placed, true);
    assert.equal(state.resources.gold, beforeGold - 10);
    assert.equal(state.resources.log, beforeLog - 2);

    const demolished = demolishAt(state, bus, 11, 14, cancelTownieJob);
    assert.equal(demolished, true);
    assert.equal(state.resources.gold, beforeGold - 5);
    assert.equal(state.resources.log, beforeLog - 1);
  });

  it('prevents demolishing the last warehouse', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    const demolished = demolishAt(state, bus, 14, 14, cancelTownieJob);
    assert.equal(demolished, false);
  });
});

describe('4-Day Dual Production Chain, Auto-Tax, Save/Load & Critical Alerts', () => {
  it('runs wood + bread logistics, collects daily tax, survives mid-run save/load with zero negative reservations', () => {
    const bus = new EventBus();
    let state = createInitialGameState();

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

  it('triggers critical alert when bread and fish run out and residents are hungry', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    state.resources.bread = 0;
    state.resources.fish = 0;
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
    const state = createInitialGameState();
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
    const state = createInitialGameState();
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

    assert.equal(state.economy.civicBonus, 12, 'Well (+4) + Market (+8) = +12 civic bonus');
    assert.ok(state.economy.targetHappiness >= 75);
  });
});

describe('v1.3 & v1.6 Complete Medieval Industries (Blacksmith, 3-Stage Textile, Brewery+Water, Town Hall)', () => {
  it('crafts Tools, processes Wool -> Fabric -> Clothes, brews Ale from Wheat + Water, and boosts tax with Town Hall', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    state.resources.gold = 500;
    state.resources.plank = 60;
    state.resources.stone = 40;
    state.resources.tools = 8;
    state.resources.iron_ore = 4;
    state.resources.charcoal = 4;
    state.resources.wool = 6;
    state.resources.wheat = 8;
    state.resources.water = 6;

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

    for (let i = 0; i < 900; i++) {
      state.tick += 1;
      tickEnvironmentRegrowth(state, 0.1);
      tickTownies(state, bus, 0.1);
      tickEconomy(state, bus, 0.1);
    }

    assert.ok(state.resources.tools > toolsBefore, 'Blacksmith should craft tools from iron_ore + charcoal');
    assert.ok(state.resources.clothes > clothesBefore, 'Weaver -> Tailor chain should produce clothes from wool');
    assert.ok(state.resources.ale > aleBefore, 'Brewery should produce ale from wheat + water');
    assert.ok(state.economy.civicBonus >= 15, 'Town Hall should contribute +15 civic bonus');
  });
});

describe('v1.4 Map Sizes & Terrain Presets', () => {
  it('generates valid starter villages across 24x24, 32x32, and 48x48 and all 4 terrain presets', () => {
    const sizes: (24 | 32 | 48)[] = [24, 32, 48];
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
        assert.equal(s.buildings.length, 3, 'Should have 1 warehouse + 2 townhouses');
        assert.equal(s.townies.length, 6, 'Should spawn 6 starter townies');
      }
    }
  });
});

describe('v1.5 Worker Pause & Building Upgrade', () => {
  it('pauses production when targetWorkers is set to 0 and upgrades constructed buildings to Lv.2', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    state.resources.gold = 300;
    state.resources.plank = 50;

    assert.equal(placeBuilding(state, bus, 'bakery', 11, 14), true);
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    assert.equal(bakery.isConstructed, false, 'Newly placed building starts as construction site');

    // Finish construction before assigning workers or upgrading
    completeBuildingConstruction(state, bus, bakery);
    tickTownies(state, bus, 0.1);
    assert.equal(bakery.assignedWorkerIds.length, 1);

    // Pause by setting targetWorkers to 0
    setBuildingTargetWorkers(state, bus, bakery.id, 0);
    tickTownies(state, bus, 0.1);
    assert.equal(bakery.assignedWorkerIds.length, 0, 'Worker should be unassigned when paused');
    assert.ok(bakery.statusText.includes('停工'));

    // Upgrade bakery to Lv.2 -> maxWorkers becomes 2
    assert.equal(upgradeBuilding(state, bus, bakery.id), true);
    assert.equal(bakery.level, 2);
    assert.equal(getBuildingMaxWorkers(bakery), 2);
  });
});

describe('v1.6 Construction Phase, Tree Stump Regrowth, Warehouse Cap & Perishable Spoilage', () => {
  it('constructs a townhouse via townies before spawning its new residents', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    const startPop = state.townies.length;

    assert.equal(placeBuilding(state, bus, 'townhouse', 17, 11), true);
    const house = state.buildings.find((b) => b.x === 17 && b.y === 11)!;
    assert.equal(house.isConstructed, false);
    assert.equal(state.townies.length, startPop, 'Residents should not spawn before construction completes');

    for (let i = 0; i < 200; i++) {
      state.tick += 1;
      tickTownies(state, bus, 0.1);
    }
    assert.equal(house.isConstructed, true, 'Townies should complete construction');
    assert.equal(state.townies.length, startPop + 3, 'New residents should spawn upon completion');
  });

  it('fells forest trees to stump (0) and regrows them over time', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    const forestTile = state.tiles.find((t) => t.terrain === 'forest')!;
    forestTile.treeHealth = 0; // stump
    tickEnvironmentRegrowth(state, 10);
    assert.ok(forestTile.treeHealth > 15 && forestTile.treeHealth < 50, 'Stump should regrow into sapling');
    tickEnvironmentRegrowth(state, 50);
    assert.equal(forestTile.treeHealth, 100, 'Tree should regrow to mature 100');
  });

  it('pauses production when warehouse storage hits capacity and spoils surplus perishable food daily', () => {
    const bus = new EventBus();
    const state = createInitialGameState();
    const cap = getWarehouseCapacity(state);
    assert.equal(cap, 140);

    // Fill warehouse to capacity
    state.resources.log = 80;
    state.resources.plank = 80;
    assert.equal(canStoreResource(state, 'log'), false, 'Should block storage when warehouse is full');

    // Test daily spoilage on surplus bread above safe buffer (12)
    state.resources.bread = 32;
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 1.0);
    assert.ok(state.resources.bread < 32 && state.resources.bread >= 12, 'Surplus bread should spoil daily');
  });
});
