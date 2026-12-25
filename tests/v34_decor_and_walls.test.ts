import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EventBus } from '../src/core/EventBus';
import { isDecorBuildingType, isWallBuildingType, GameState } from '../src/core/types';
import {
  BUILD_MENU_ORDER,
  BUILD_UI_CATEGORIES,
  BUILDINGS,
  RESOURCE_LIST,
} from '../src/simulation/ResourceDef';
import { createInitialGameState } from '../src/simulation/GameState';
import {
  completeBuildingConstruction,
  igniteBuilding,
  placeBuilding,
  tickFires,
} from '../src/simulation/BuildingSystem';
import { computeAppealBonus, computeDetailedMorale } from '../src/simulation/EconomySystem';
import { exportStateJson, importStateJson } from '../src/storage/SaveManager';
import { getTile } from '../src/world/WorldMap';

function clearGrassArea(state: GameState, x0: number, y0: number, w: number, h: number): void {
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

describe('v3.4.0 Decor Appeal Aura, Fire/Aging Immunity & Wall Save Compatibility', () => {
  it('registers all 6 decor buildings under decor category (80 buildings / 9 UI categories / 47 resources)', () => {
    assert.equal(BUILD_MENU_ORDER.length, Object.keys(BUILDINGS).length);
    assert.equal(BUILD_MENU_ORDER.length, 80);
    assert.equal(BUILD_UI_CATEGORIES.length, 9);
    assert.equal(RESOURCE_LIST.length, 47);

    const decorIds = ['flower_bed', 'hedge', 'street_lamp', 'banner_arch', 'stone_fountain', 'statue'] as const;
    for (const id of decorIds) {
      const def = BUILDINGS[id];
      assert.ok(def, `${id} exists`);
      assert.equal(def.category, 'decor');
      assert.equal(def.uiCategory, 'decor');
      assert.equal(def.workersNeeded, 0);
      assert.equal(def.isDecor, true);
      assert.equal(isDecorBuildingType(id), true);
      assert.ok((def.appealValue ?? 0) > 0);
      assert.ok((def.appealRadius ?? 0) >= 3);
    }
    assert.equal(BUILDINGS.street_lamp.emitsWarmGlow, true);
    assert.equal(BUILDINGS.banner_arch.emitsWarmGlow, true);
    assert.equal(BUILDINGS.stone_fountain.sanitationPower, 1);
  });

  it('exempts decor buildings from fire ignition and structural aging wear', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 42 });
    state.resources.gold = 500;
    state.resources.stone = 100;
    state.resources.plank = 100;
    state.resources.log = 100;
    state.resources.iron_ingot = 40;
    clearGrassArea(state, 18, 18, 6, 6);

    assert.equal(placeBuilding(state, bus, 'stone_fountain', 18, 18), true);
    assert.equal(placeBuilding(state, bus, 'flower_bed', 21, 18), true);
    const fountain = state.buildings.find((b) => b.type === 'stone_fountain')!;
    const flower = state.buildings.find((b) => b.type === 'flower_bed')!;
    completeBuildingConstruction(state, bus, fountain);
    completeBuildingConstruction(state, bus, flower);

    assert.equal(igniteBuilding(state, bus, fountain), false);
    assert.equal(igniteBuilding(state, bus, flower), false);

    tickFires(state, bus, 120);
    assert.equal(fountain.condition, 100);
    assert.equal(flower.condition, 100);
    assert.equal(fountain.isOnFire, false);
    assert.equal(flower.isOnFire, false);
  });

  it('computes bounded spatial housing appeal bonus capped at +8 with statue prestige scaling', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 77 });
    // Clear starter buildings to measure cleanly
    state.buildings = [];
    for (const t of state.tiles) t.buildingId = null;
    state.townies = [];
    state.resources.gold = 1000;
    state.resources.stone = 200;
    state.resources.plank = 200;
    state.resources.log = 200;
    state.resources.iron_ingot = 100;
    state.resources.fabric = 50;
    clearGrassArea(state, 10, 10, 30, 30);

    // One house at (12, 12) and one far away at (34, 34)
    assert.equal(placeBuilding(state, bus, 'cottage', 12, 12), true);
    assert.equal(placeBuilding(state, bus, 'cottage', 34, 34), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    const before = computeAppealBonus(state);
    assert.equal(before.bonus, 0);
    assert.equal(before.totalHouses, 2);

    // Place a statue next to house 1 only -> covers 1/2 houses, capped at 8 per house -> avg 4
    assert.equal(placeBuilding(state, bus, 'statue', 14, 12), true);
    const statue = state.buildings.find((b) => b.type === 'statue')!;
    completeBuildingConstruction(state, bus, statue);

    const oneCovered = computeAppealBonus(state);
    assert.equal(oneCovered.coveredHouses, 1);
    assert.equal(oneCovered.bonus, 4);

    // Verify statue prestige scales with raidsDefended (max +3)
    if (state.defense) state.defense.raidsDefended = 6;
    const prestigeCheck = computeAppealBonus(state);
    assert.equal(prestigeCheck.statuePrestigeBonus, 3);
    assert.equal(prestigeCheck.bonus, 4); // still capped at 8 for that single house

    // Place a fountain + statue near house 2 -> both covered & town bonus reaches max cap +8
    assert.equal(placeBuilding(state, bus, 'stone_fountain', 32, 34), true);
    assert.equal(placeBuilding(state, bus, 'flower_bed', 33, 33), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);
    const bothCovered = computeAppealBonus(state);
    assert.equal(bothCovered.coveredHouses, 2);
    assert.equal(bothCovered.bonus, 8);

    // Verify appeal folds into safety pillar summary
    const morale = computeDetailedMorale(state);
    const safety = morale.pillars.find((p) => p.id === 'safety')!;
    assert.ok(safety.summary.includes('造景魅力 +8'), `Expected appeal summary in ${safety.summary}`);

    // Spamming more decor never exceeds cap +8
    assert.equal(placeBuilding(state, bus, 'banner_arch', 11, 12), true);
    assert.equal(placeBuilding(state, bus, 'street_lamp', 11, 13), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);
    assert.equal(computeAppealBonus(state).bonus, 8);
  });

  it('roundtrips decor and connected wall/gatehouse layouts cleanly through SaveManager', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 99 });
    state.resources.gold = 1000;
    state.resources.stone = 200;
    state.resources.plank = 200;
    state.resources.log = 200;
    state.resources.iron_ingot = 80;
    clearGrassArea(state, 15, 15, 8, 8);

    assert.equal(placeBuilding(state, bus, 'stone_wall', 16, 16), true);
    assert.equal(placeBuilding(state, bus, 'gatehouse', 17, 16), true);
    assert.equal(placeBuilding(state, bus, 'stone_wall', 18, 16), true);
    assert.equal(placeBuilding(state, bus, 'palisade', 16, 17), true);
    assert.equal(placeBuilding(state, bus, 'street_lamp', 19, 17), true);
    assert.equal(placeBuilding(state, bus, 'statue', 20, 18), true);
    for (const b of state.buildings) completeBuildingConstruction(state, bus, b);

    const payload = exportStateJson(state);
    const restored = importStateJson(payload);
    assert.ok(restored);
    const walls = restored.buildings.filter((b) => isWallBuildingType(b.type));
    assert.equal(walls.length, 4);
    assert.ok(restored.buildings.some((b) => b.type === 'street_lamp' && b.isConstructed));
    assert.ok(restored.buildings.some((b) => b.type === 'statue' && b.isConstructed));
  });
});
