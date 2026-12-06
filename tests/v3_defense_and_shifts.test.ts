import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus';
import { MAP_SIZE } from '../src/core/types';
import { SOLDIER_SPECS } from '../src/data/buildings/military';
import {
  BUILD_MENU_ORDER,
  BUILD_UI_CATEGORIES,
  BUILDINGS,
  RESOURCE_LIST,
} from '../src/simulation/ResourceDef';
import { createInitialGameState } from '../src/simulation/GameState';
import {
  completeBuildingConstruction,
  placeBuilding,
  placeWallBatch,
  setBuildingTargetWorkers,
  tickEnvironmentRegrowth,
  upgradeBuilding,
} from '../src/simulation/BuildingSystem';
import { rebalanceWorkers } from '../src/simulation/LogisticsManager';
import { tickTownies } from '../src/simulation/TownieAI';
import { canTakeRoutineBreak } from '../src/simulation/townie/TownieShiftsAndDefense';
import {
  getDefenseSummary,
  setBarracksSoldierTarget,
  setPeaceMode,
  spawnRaidWave,
  tickDefense,
  tickDefenseDaily,
  toggleDefenseAlarm,
} from '../src/simulation/DefenseSystem';
import { exportStateJson, importStateJson } from '../src/storage/SaveManager';
import { findPathToAny, planWallPath } from '../src/world/Pathfinder';
import { getTile, isTileWalkable, isTileWalkableForRaider } from '../src/world/WorldMap';

function clearGrass(state: ReturnType<typeof createInitialGameState>, x: number, y: number, w = 4, h = 4) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const t = getTile(state, x + dx, y + dy);
      if (t) {
        t.terrain = 'grass';
        t.buildingId = null;
        t.depositType = undefined;
        t.hasRoad = false;
        t.roadTier = 0;
      }
    }
  }
}

describe('v3.0.0 Staffing Audit, Shift Rotation, Relief Cover & Background Upgrades', () => {
  it('sets base workersNeeded >= 2 on all staffed buildings (including church/herbary/market) while allowing reduction to 1', () => {
    assert.equal(BUILD_MENU_ORDER.length, 70);
    assert.equal(BUILD_UI_CATEGORIES.length, 8);
    assert.equal(RESOURCE_LIST.length, 47);

    assert.equal(BUILDINGS.church.workersNeeded, 2);
    assert.equal(BUILDINGS.herbary.workersNeeded, 2);
    assert.equal(BUILDINGS.market.workersNeeded, 2);
    assert.equal(BUILDINGS.barracks.workersNeeded, 2);
    assert.equal(BUILDINGS.watchtower.workersNeeded, 0);

    for (const type of BUILD_MENU_ORDER) {
      const def = BUILDINGS[type];
      if (def.workersNeeded > 0) {
        assert.ok(def.workersNeeded >= 2, `${type} should have base workersNeeded >= 2`);
      }
    }

    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 101 });
    clearGrass(state, 20, 20, 3, 3);
    assert.equal(placeBuilding(state, bus, 'sawmill', 20, 20), true);
    const sawmill = state.buildings.find((b) => b.type === 'sawmill')!;
    completeBuildingConstruction(state, bus, sawmill);
    rebalanceWorkers(state);
    assert.equal(sawmill.assignedWorkerIds.length, 2, 'Defaults to 2 workers');

    // Manual downsizing down to 1 worker is respected
    setBuildingTargetWorkers(state, bus, sawmill.id, 1);
    rebalanceWorkers(state);
    assert.equal(sawmill.targetWorkers, 1);
    assert.equal(sawmill.assignedWorkerIds.length, 1);
  });

  it('staggers rest/leisure across 2-worker shift partners and dispatches relief cover when both drop', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 202 });
    clearGrass(state, 20, 20, 4, 4);
    assert.equal(placeBuilding(state, bus, 'bakery', 20, 20), true);
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    completeBuildingConstruction(state, bus, bakery);
    rebalanceWorkers(state);

    assert.equal(bakery.assignedWorkerIds.length, 2);
    const w0 = state.townies.find((t) => t.id === bakery.assignedWorkerIds[0])!;
    const w1 = state.townies.find((t) => t.id === bakery.assignedWorkerIds[1])!;
    w0.energy = 10;
    w1.energy = 10;

    // First partner may rest, second partner holds duty unless emergency <= 6
    assert.equal(canTakeRoutineBreak(state, w0, 'rest'), true);
    w0.state = 'RESTING';
    assert.equal(canTakeRoutineBreak(state, w1, 'rest'), false);

    // If partner hits emergency threshold <= 6, relief cover kicks in from an idle carrier
    w1.state = 'RESTING';
    const carrier = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null)!;
    assert.ok(carrier, 'Should have free carrier available for relief cover');
    carrier.state = 'IDLE';
    carrier.idleCooldown = 0;
    tickTownies(state, bus, 0.1);
    assert.equal(carrier.coverBuildingId, bakery.id);
  });

  it('completes building upgrades in the background without inspecting UI and even with 0 free carriers', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 303 });
    state.resources.gold = 1000;
    state.resources.plank = 80;
    state.resources.stone = 80;

    clearGrass(state, 20, 20, 4, 4);
    clearGrass(state, 24, 20, 4, 4);
    assert.equal(placeBuilding(state, bus, 'sawmill', 20, 20), true);
    assert.equal(placeBuilding(state, bus, 'bakery', 24, 20), true);
    const sawmill = state.buildings.find((b) => b.type === 'sawmill')!;
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    completeBuildingConstruction(state, bus, sawmill);
    completeBuildingConstruction(state, bus, bakery);

    // Occupy all remaining free workers so 0 free carriers remain
    clearGrass(state, 20, 25, 4, 4);
    clearGrass(state, 24, 25, 4, 4);
    assert.equal(placeBuilding(state, bus, 'smith' === 'blacksmith' ? 'blacksmith' : 'blacksmith', 20, 25), true);
    assert.equal(placeBuilding(state, bus, 'weaver', 24, 25), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);
    rebalanceWorkers(state);

    assert.equal(upgradeBuilding(state, bus, sawmill.id), true);
    assert.equal(upgradeBuilding(state, bus, bakery.id), true);

    // Simulate background ticks (no inspector opened!)
    for (let i = 0; i < 650; i++) {
      state.tick += 1;
      tickEnvironmentRegrowth(state, 0.1, bus);
      tickTownies(state, bus, 0.1);
      if (sawmill.level === 2 && bakery.level === 2) break;
    }

    assert.equal(sawmill.level, 2, 'First upgrading building completes in background');
    assert.equal(bakery.level, 2, 'Concurrent second upgrading building is not starved');
  });
});

describe('v3.0.0 Expanded Maps (64..160), Borderlands, Walls/Gates, Legacy Peace Mode & Military Loop', () => {
  it('defaults to 96x96, supports 160x160 + borderlands, wall pathing & gatehouse asymmetric walkability', () => {
    assert.equal(MAP_SIZE, 96);

    const pState = createInitialGameState({
      mapSize: 160,
      terrain: 'plains',
      peaceMode: false,
      seed: 777,
    });
    clearGrass(pState, 20, 20, 3, 3);
    clearGrass(pState, 135, 135, 3, 3);
    const p = findPathToAny(pState, { x: 20, y: 20 }, [{ x: 135, y: 135 }]);
    assert.ok(p !== null && p.length >= 200);

    const bState = createInitialGameState({
      mapSize: 160,
      terrain: 'borderlands',
      peaceMode: false,
      seed: 777,
    });
    assert.equal(bState.mapSize, 160);
    assert.equal(bState.tiles.length, 160 * 160);
    assert.equal(bState.buildings.length, 5);
    assert.equal(bState.townies.length, 12);
    assert.equal(bState.defense?.peaceMode, false);

    // Gatehouse allows townies while blocking raiders
    const bus = new EventBus();
    clearGrass(bState, 70, 70, 6, 4);
    const wallPlan = planWallPath(bState, { x: 70, y: 70 }, { x: 74, y: 70 }, 'palisade');
    assert.equal(wallPlan.reachable, true);
    assert.equal(wallPlan.newTiles.length, 5);
    assert.equal(placeWallBatch(bState, bus, wallPlan.tiles, 'palisade'), 5);
    assert.equal(isTileWalkable(bState, 72, 70), false);
    assert.equal(isTileWalkableForRaider(bState, 72, 70), false);

    // Upgrade middle segment to stone_wall in place
    assert.equal(placeWallBatch(bState, bus, [{ x: 72, y: 70 }], 'stone_wall'), 1);
    const upgraded = bState.buildings.find((b) => b.x === 72 && b.y === 70)!;
    assert.equal(upgraded.type, 'stone_wall');

    // Gatehouse walkable for friendly units, impassable for raiders
    assert.equal(placeBuilding(bState, bus, 'gatehouse', 72, 72), true);
    const gate = bState.buildings.find((b) => b.type === 'gatehouse')!;
    completeBuildingConstruction(bState, bus, gate);
    assert.equal(isTileWalkable(bState, 72, 72), true);
    assert.equal(isTileWalkableForRaider(bState, 72, 72), false);
  });

  it('defaults legacy pre-v3.0.0 saves to Peace Mode (no enemies) and toggles enemy/alarm cleanly', () => {
    const s = createInitialGameState({ mapSize: 64, terrain: 'valley', peaceMode: false });
    const raw = JSON.parse(exportStateJson(s));
    delete raw.defense; // simulate legacy v2.9.0 save payload

    const restored = importStateJson(JSON.stringify(raw));
    assert.ok(restored !== null);
    assert.equal(restored!.defense?.peaceMode, true, 'Legacy saves must default to peaceMode (no enemies)');

    const bus = new EventBus();
    tickDefenseDaily(restored!, bus);
    assert.equal(restored!.defense?.threatLevel, 0);

    // Enable enemy mode & alarm toggle
    setPeaceMode(restored!, bus, false);
    assert.equal(restored!.defense?.peaceMode, false);
    assert.equal(toggleDefenseAlarm(restored!, bus, true), true);
    assert.equal(restored!.defense?.alarmActive, true);

    restored!.townies[0].state = 'IDLE';
    restored!.townies[0].idleCooldown = 0;
    tickTownies(restored!, bus, 0.1);
    assert.ok(
      restored!.townies[0].state === 'WALK_TO_SHELTER' || restored!.townies[0].state === 'SHELTERING'
    );
  });

  it('trains 3 soldier classes in barracks, garrisons watchtowers, triggers warning -> raid -> infirmary heal -> victory', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', peaceMode: false, seed: 909 });
    state.resources.gold = 2000;
    state.resources.plank = 150;
    state.resources.stone = 150;
    state.resources.tools = 30;
    state.resources.iron_goods = 20;
    state.resources.bread = 100;
    state.resources.arrows = 80;
    state.resources.sword = 20;
    state.resources.armor = 20;

    clearGrass(state, 20, 20, 6, 6);
    clearGrass(state, 26, 20, 4, 4);
    clearGrass(state, 20, 26, 4, 4);
    assert.equal(placeBuilding(state, bus, 'barracks', 20, 20), true);
    assert.equal(placeBuilding(state, bus, 'watchtower', 26, 20), true);
    assert.equal(placeBuilding(state, bus, 'infirmary', 20, 26), true);

    const barracks = state.buildings.find((b) => b.type === 'barracks')!;
    const tower = state.buildings.find((b) => b.type === 'watchtower')!;
    const infirmary = state.buildings.find((b) => b.type === 'infirmary')!;
    for (const b of [barracks, tower, infirmary]) {
      completeBuildingConstruction(state, bus, b);
    }
    assert.equal(BUILDINGS.barracks.inputMax, 40);
    assert.equal(BUILDINGS.watchtower.inputMax, 24);

    rebalanceWorkers(state);
    setBarracksSoldierTarget(state, bus, barracks.id, 'archer', 2);
    setBarracksSoldierTarget(state, bus, barracks.id, 'swordsman', 1);
    setBarracksSoldierTarget(state, bus, barracks.id, 'heavy_guard', 1);

    // Train all 4 target soldiers
    const trainSteps = Math.ceil(
      (SOLDIER_SPECS.archer.trainTimeSec * 2 +
        SOLDIER_SPECS.swordsman.trainTimeSec +
        SOLDIER_SPECS.heavy_guard.trainTimeSec +
        20) /
        0.5
    );
    for (let i = 0; i < trainSteps; i++) {
      state.tick += 1;
      tickDefense(state, bus, 0.5);
    }

    const sum = getDefenseSummary(state);
    assert.equal(sum.totalSoldiers, 4, 'Barracks should train 2 archers, 1 swordsman, 1 heavy_guard');
    assert.equal(sum.soldierCounts.archer, 2);
    assert.equal(sum.soldierCounts.swordsman, 1);
    assert.equal(sum.soldierCounts.heavy_guard, 1);
    assert.equal(tower.assignedSoldierIds?.length, 2, 'Watchtower should receive 2 garrisoned soldiers');

    // Threat escalation -> 1 day advance warning -> raid wave
    state.defense!.graceDaysLeft = 0;
    state.defense!.threatLevel = 84;
    tickDefenseDaily(state, bus);
    assert.equal(state.defense!.raidWarningDays, 1);
    assert.ok(state.defense!.raidWarningDir);

    // Next day launches raid wave
    tickDefenseDaily(state, bus);
    assert.equal(state.defense!.raidActive, true);
    assert.ok(state.defense!.raiders.length >= 2);

    // Verify wounded soldier heals at infirmary without permadeath
    const wounded = state.defense!.soldiers.find((s) => s.state !== 'GARRISON')!;
    wounded.state = 'WOUNDED';
    wounded.hp = 5;
    for (let i = 0; i < 180; i++) {
      state.tick += 1;
      tickDefense(state, bus, 0.2);
      if (wounded.hp >= wounded.maxHp * 0.9 && wounded.state === 'PATROL') break;
    }
    assert.ok(wounded.hp > 50, 'Wounded soldier should recover via infirmary');

    // Defeat remaining raiders -> victory increment
    for (const r of state.defense!.raiders) r.hp = 0;
    tickDefense(state, bus, 0.1);
    assert.equal(state.defense!.raidActive, false);
    assert.ok(state.defense!.raidsDefended >= 1);
  });
});
