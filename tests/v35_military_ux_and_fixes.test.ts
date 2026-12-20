import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EventBus } from '../src/core/EventBus';
import { GameState } from '../src/core/types';
import { createInitialGameState } from '../src/simulation/GameState';
import {
  completeBuildingConstruction,
  completeBuildingUpgrade,
  isWallNeedingRepair,
  needsBuildingRepair,
  placeBuilding,
  repairDamagedBuilding,
  scanBuildingHotspots,
} from '../src/simulation/BuildingSystem';
import {
  getEdgeExitPoint,
  getWallRepairEstimate,
  rebalanceSoldierGarrisons,
  repairDamagedWallsBatch,
  setDefenseRallyDir,
  setWatchtowerGarrisonMode,
  tickDefense,
} from '../src/simulation/DefenseSystem';
import { TOWN_ACHIEVEMENTS } from '../src/simulation/AlmanacSystem';
import { BUILDINGS } from '../src/simulation/ResourceDef';
import { isWorkerActiveOnDuty } from '../src/simulation/townie/TownieShiftsAndDefense';
import { exportStateJson, importStateJson } from '../src/storage/SaveManager';
import { getTile } from '../src/world/WorldMap';

function clearGrassPlot(state: GameState, x0: number, y0: number, w: number, h: number): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const t = getTile(state, x, y);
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

describe('v3.5.0 Military UX Upgrades & 16-Item Codebase Bug Audit Fixes', () => {
  it('B1: getEdgeExitPoint avoids water border tiles cleanly', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 12 });
    // Turn northern border near x=20..24 into water while keeping x=25 dry
    for (let x = 18; x <= 24; x++) {
      const t = getTile(state, x, 0);
      if (t) t.terrain = 'water';
    }
    const dry = getTile(state, 25, 0)!;
    dry.terrain = 'grass';
    dry.buildingId = null;

    const exit = getEdgeExitPoint(state, 20, 2);
    const exitTile = getTile(state, exit.x, exit.y);
    assert.ok(exitTile && exitTile.terrain !== 'water', `Expected dry exit tile, got (${exit.x},${exit.y})`);
  });

  it('B2 & B3: wall HP-only damage is repairable/batch-repairable and upgrades scale wallMaxHp (+50%/lvl)', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 22 });
    state.resources.gold = 500;
    state.resources.stone = 100;
    state.resources.log = 100;
    state.resources.plank = 100;
    clearGrassPlot(state, 20, 20, 6, 4);

    assert.equal(placeBuilding(state, bus, 'stone_wall', 20, 20), true);
    assert.equal(placeBuilding(state, bus, 'gatehouse', 21, 20), true);
    const wall = state.buildings.find((b) => b.type === 'stone_wall')!;
    const gate = state.buildings.find((b) => b.type === 'gatehouse')!;
    completeBuildingConstruction(state, bus, gate);

    // Damage only wallHp while keeping condition=100 & isDamaged=false
    wall.wallHp = 120;
    wall.condition = 100;
    wall.isDamaged = false;
    assert.equal(isWallNeedingRepair(wall), true);
    assert.equal(needsBuildingRepair(wall), true);

    const hotspots = scanBuildingHotspots(state);
    assert.ok(hotspots.some((h) => h.buildingId === wall.id && h.kind === 'damaged'));

    const est = getWallRepairEstimate(state);
    assert.equal(est.count, 1);
    assert.equal(est.stone, 1);
    assert.equal(est.gold, 3);

    const res = repairDamagedWallsBatch(state, bus);
    assert.equal(res.repairedCount, 1);
    assert.equal(res.remainingDamaged, 0);
    assert.equal(wall.wallHp, wall.wallMaxHp);
    assert.equal(wall.statusText, '🛡️ 防線穩固');

    // Single-wall repair API also handles HP-only damage
    gate.wallHp = 90;
    assert.equal(repairDamagedBuilding(state, bus, gate.id), true);
    assert.equal(gate.wallHp, gate.wallMaxHp);
    assert.ok(gate.statusText.includes('城門'));

    // Upgrading stone_wall Lv.1 -> Lv.2 -> Lv.3 scales wallMaxHp 320 -> 480 -> 640
    assert.equal(wall.wallMaxHp, 320);
    completeBuildingUpgrade(state, bus, wall);
    assert.equal(wall.level, 2);
    assert.equal(wall.wallMaxHp, 480);
    assert.equal(wall.wallHp, 480);
    completeBuildingUpgrade(state, bus, wall);
    assert.equal(wall.level, 3);
    assert.equal(wall.wallMaxHp, 640);
    assert.equal(wall.wallHp, 640);
  });

  it('B4, B6 & v3.5.0: reassigns orphaned soldiers, releases damaged/paused watchtowers, and supports rallyDir', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 33 });
    state.resources.gold = 500;
    state.resources.stone = 100;
    state.resources.plank = 100;
    state.resources.tools = 20;
    state.resources.iron_goods = 20;
    clearGrassPlot(state, 18, 18, 10, 10);

    assert.equal(placeBuilding(state, bus, 'barracks', 18, 18), true);
    assert.equal(placeBuilding(state, bus, 'watchtower', 23, 18), true);
    const bk = state.buildings.find((b) => b.type === 'barracks')!;
    const tw = state.buildings.find((b) => b.type === 'watchtower')!;
    completeBuildingConstruction(state, bus, bk);
    completeBuildingConstruction(state, bus, tw);

    // Seed two soldiers (one healthy garrisoned, one wounded linked to tower, both pointing to a ghost barracksId)
    state.defense!.soldiers = [
      {
        id: 'sol_a',
        name: '羅蘭',
        soldierClass: 'archer',
        barracksId: 'ghost_bk',
        stationBuildingId: tw.id,
        x: 23,
        y: 18,
        prevX: 23,
        prevY: 18,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: 75,
        maxHp: 75,
        state: 'GARRISON',
        attackCooldown: 0,
        gearDurability: 100,
      },
      {
        id: 'sol_b',
        name: '加文',
        soldierClass: 'heavy_guard',
        barracksId: 'ghost_bk',
        stationBuildingId: tw.id,
        x: 20,
        y: 20,
        prevX: 20,
        prevY: 20,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: 20,
        maxHp: 210,
        state: 'WOUNDED',
        attackCooldown: 0,
        gearDurability: 100,
      },
    ];

    rebalanceSoldierGarrisons(state);
    assert.equal(state.defense!.soldiers[0].barracksId, bk.id);
    assert.equal(state.defense!.soldiers[1].barracksId, bk.id);

    // Pausing watchtower releases BOTH healthy and wounded soldiers
    assert.equal(setWatchtowerGarrisonMode(state, bus, tw.id, 'paused'), true);
    assert.equal(state.defense!.soldiers[0].stationBuildingId, null);
    assert.equal(state.defense!.soldiers[0].state, 'PATROL');
    assert.equal(state.defense!.soldiers[1].stationBuildingId, null);
    assert.equal(tw.assignedSoldierIds?.length, 0);

    // Re-enabling balanced mode regarrisons healthy archer; damaging tower clears wounded too
    assert.equal(setWatchtowerGarrisonMode(state, bus, tw.id, 'balanced'), true);
    assert.equal(state.defense!.soldiers[0].stationBuildingId, tw.id);
    tw.isDamaged = true;
    rebalanceSoldierGarrisons(state);
    assert.equal(state.defense!.soldiers[0].stationBuildingId, null);

    // Rally command updates state & roundtrips via SaveManager
    setDefenseRallyDir(state, bus, 'north');
    assert.equal(state.defense!.rallyDir, 'north');
    const restored = importStateJson(exportStateJson(state));
    assert.ok(restored);
    assert.equal(restored.defense?.rallyDir, 'north');
  });

  it('B7: walking-to-rest or sheltering instructors are excluded by isWorkerActiveOnDuty', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 44 });
    state.resources.gold = 500;
    state.resources.stone = 100;
    state.resources.plank = 100;
    state.resources.tools = 20;
    clearGrassPlot(state, 18, 18, 5, 5);
    assert.equal(placeBuilding(state, bus, 'barracks', 18, 18), true);
    const bk = state.buildings.find((b) => b.type === 'barracks')!;
    completeBuildingConstruction(state, bus, bk);

    const w0 = state.townies[0];
    const w1 = state.townies[1];
    w0.workBuildingId = bk.id;
    w1.workBuildingId = bk.id;
    bk.assignedWorkerIds = [w0.id, w1.id];
    w0.state = 'WALK_TO_REST';
    w1.state = 'SHELTERING';
    assert.equal(isWorkerActiveOnDuty(w0), false);
    assert.equal(isWorkerActiveOnDuty(w1), false);

    // Verify tickDefense runs cleanly with SimIndex and does not throw
    bk.trainingProgress = 0.2;
    bk.trainingQueueClass = 'archer';
    const before = bk.trainingProgress;
    tickDefense(state, bus, 0.5);
    // 0 active instructors -> 0.4x speed multiplier instead of 1.15x
    const delta = (bk.trainingProgress ?? 0) - before;
    assert.ok(delta > 0 && delta < 0.02, `Expected slow 0.4x progress delta, got ${delta}`);
  });

  it('B9 & Almanac: small decor buildings keep worker buildTimeSec > 0 and unlock garden_lord at 8 built', () => {
    assert.ok(BUILDINGS.flower_bed.buildTimeSec > 0);
    assert.ok(BUILDINGS.hedge.buildTimeSec > 0);
    assert.ok(BUILDINGS.street_lamp.buildTimeSec > 0);
    assert.ok(BUILDINGS.banner_arch.buildTimeSec > 0);

    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 55 });
    state.resources.gold = 500;
    state.resources.log = 100;
    clearGrassPlot(state, 18, 18, 8, 2);

    const gardenAch = TOWN_ACHIEVEMENTS.find((a) => a.id === 'garden_lord')!;
    assert.ok(gardenAch);
    assert.equal(gardenAch.check(state), false);

    for (let i = 0; i < 8; i++) {
      assert.equal(placeBuilding(state, bus, 'flower_bed', 18 + i, 18), true);
    }
    const beds = state.buildings.filter((b) => b.type === 'flower_bed');
    assert.equal(beds[0].isConstructed, false, 'Decor should start as blueprint requiring worker construction');
    assert.equal(gardenAch.check(state), false);

    for (const b of beds) completeBuildingConstruction(state, bus, b);
    assert.equal(gardenAch.check(state), true);
  });
});
