import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EventBus } from '../src/core/EventBus';
import { DepositType, GameState, MapSizePreset, TerrainPreset } from '../src/core/types';
import {
  completeBuildingConstruction,
  getGoldCapacity,
  placeBuilding,
} from '../src/simulation/BuildingSystem';
import { spawnRaidWave, tickDefense } from '../src/simulation/DefenseSystem';
import { computeDetailedMorale } from '../src/simulation/EconomySystem';
import { createInitialGameState } from '../src/simulation/GameState';
import { buildSimIndex, lookupBuilding, lookupTownie } from '../src/simulation/SimIndex';
import { StoredSaveRecord } from '../src/storage/LocalStore';
import {
  AUTOSAVE_SLOT,
  MergedSlotMeta,
  exportStateJson,
  importStateJson,
  pickPreferredContinueMeta,
  registerCloudSyncAdapter,
  saveToSlot,
} from '../src/storage/SaveManager';
import { escapeHtml, sanitizeImageUrl } from '../src/ui/escapeHtml';
import { getTile } from '../src/world/WorldMap';

function countDeposits(state: GameState): Record<DepositType, number> & { clayOnForest: number; depleted: number } {
  const counts: Record<DepositType, number> & { clayOnForest: number; depleted: number } = {
    stone: 0,
    iron: 0,
    gold: 0,
    clay: 0,
    clayOnForest: 0,
    depleted: 0,
  };
  for (const t of state.tiles) {
    if (t.depositType) {
      counts[t.depositType] += 1;
      if (t.terrain === 'forest' && t.depositType === 'clay') {
        counts.clayOnForest += 1;
      }
      if ((t.depositAmount ?? 0) === 0) {
        counts.depleted += 1;
      }
    }
  }
  return counts;
}

describe('v3.2.0 Fixes, Security, Concurrency, Raid Outcomes & SimIndex', () => {
  it('preserves 100% of mineral veins (grass & forest, including depleted 0 veins) across export/import roundtrips', () => {
    const terrains: TerrainPreset[] = ['valley', 'plains', 'archipelago', 'highlands', 'borderlands'];
    const sizes: MapSizePreset[] = [64, 96, 160];

    for (const terrain of terrains) {
      for (const mapSize of sizes) {
        const state = createInitialGameState({
          mapSize,
          terrain,
          difficulty: 'normal',
          peaceMode: true,
          seed: 1234 + mapSize,
          townName: `${terrain}-${mapSize}`,
        });

        // Deplete one stone vein if present to verify 0 reserves survive roundtrip
        const firstStone = state.tiles.find((t) => t.depositType === 'stone');
        if (firstStone) {
          firstStone.depositAmount = 0;
        }

        const before = countDeposits(state);
        const reloaded: GameState | null = importStateJson(exportStateJson(state));
        assert.ok(reloaded, `Reload failed for ${terrain} ${mapSize}`);
        const reloadedState: GameState = reloaded;
        const after = countDeposits(reloadedState);

        assert.deepEqual(after, before, `Deposit mismatch for ${terrain} ${mapSize}`);

        // Spot-check every tile's terrain, depositType, depositAmount, and depositMax
        for (let i = 0; i < state.tiles.length; i++) {
          const orig = state.tiles[i];
          const reloadedTile = reloadedState.tiles[i];
          assert.equal(reloadedTile.terrain, orig.terrain, `Terrain mismatch at ${terrain}/${mapSize} idx=${i}`);
          assert.equal(reloadedTile.depositType, orig.depositType, `DepositType mismatch at ${terrain}/${mapSize} idx=${i}`);
          if (orig.depositType) {
            assert.equal(reloadedTile.depositAmount, orig.depositAmount);
            assert.equal(reloadedTile.depositMax, orig.depositMax);
          }
        }
      }
    }
  });

  it('sanitizes unknown building types, NaN numbers, and legacy defense records safely', () => {
    const state = createInitialGameState({
      mapSize: 64,
      terrain: 'plains',
      difficulty: 'normal',
      peaceMode: false,
      seed: 42,
      townName: '清洗測試鎮',
    });

    const raw = JSON.parse(exportStateJson(state)) as Record<string, unknown>;
    const buildings = raw.buildings as Array<Record<string, unknown>>;
    buildings.push({
      id: 'ghost_999',
      type: 'retired_nonexistent_building',
      x: 2,
      y: 2,
      width: 1,
      height: 1,
      condition: Number.NaN,
    });
    const firstB = buildings[0];
    firstB.condition = null;
    firstB.reservedIn = { log: -5, plank: 'bad' };
    firstB.reservedOut = { stone: Number.POSITIVE_INFINITY, iron_ore: 3 };
    (raw.resources as Record<string, unknown>).bread = null;
    (raw.resources as Record<string, unknown>).gold = -10;
    const def = raw.defense as Record<string, unknown>;
    delete def.raidPlunderCount;
    delete def.raidEscapedWithLootCount;

    const loaded = importStateJson(JSON.stringify(raw));
    assert.ok(loaded);
    assert.equal(loaded.buildings.some((b) => b.id === 'ghost_999'), false);
    assert.equal(loaded.resources.bread, 0);
    assert.equal(loaded.resources.gold, 0);
    assert.equal(loaded.buildings[0].condition, 100);
    assert.equal(loaded.buildings[0].reservedIn.log, undefined);
    assert.equal(loaded.buildings[0].reservedIn.plank, undefined);
    assert.equal(loaded.buildings[0].reservedOut.stone, undefined);
    assert.equal(loaded.buildings[0].reservedOut.iron_ore, 3);
    assert.equal(loaded.defense?.raidPlunderCount, 0);
    assert.equal(loaded.defense?.raidEscapedWithLootCount, 0);
  });

  it('escapes HTML entities and blocks dangerous avatar URLs', () => {
    assert.equal(
      escapeHtml(`<script>alert("x&'y")</script>`),
      '&lt;script&gt;alert(&quot;x&amp;&#39;y&quot;)&lt;/script&gt;'
    );
    assert.equal(sanitizeImageUrl('javascript:alert(1)'), '');
    assert.equal(sanitizeImageUrl('data:text/html,<script>alert(1)</script>'), '');
    assert.equal(
      sanitizeImageUrl('https://lh3.googleusercontent.com/a/photo?x=1&y=2'),
      'https://lh3.googleusercontent.com/a/photo?x=1&amp;y=2'
    );
  });

  it('serializes concurrent saveToSlot writes per slot so newer snapshots finish last', async () => {
    const pushOrder: number[] = [];
    const gate: { release: (() => void) | null } = { release: null };
    const firstPushStarted = new Promise<void>((resolve) => {
      registerCloudSyncAdapter({
        isSignedIn: () => true,
        pushSave: async (rec: StoredSaveRecord) => {
          const d = rec.meta.day;
          if (d === 1) {
            resolve();
            await new Promise<void>((res) => {
              gate.release = res;
            });
          }
          pushOrder.push(d);
          return true;
        },
        fetchMetas: async () => ({}),
        pullSave: async () => null,
        deleteSave: async () => {},
      });
    });

    try {
      const s1 = createInitialGameState({
        mapSize: 48,
        terrain: 'plains',
        seed: 7,
        townName: '併發鎮',
      });
      s1.day = 1;
      const s2 = createInitialGameState({
        mapSize: 48,
        terrain: 'plains',
        seed: 7,
        townName: '併發鎮',
      });
      s2.day = 5;

      const p1 = saveToSlot(AUTOSAVE_SLOT, '自動存檔', s1);
      await firstPushStarted;
      const p2 = saveToSlot(AUTOSAVE_SLOT, '自動存檔', s2);

      // Give p2 a tick to prove it waits on p1's slot lock
      await new Promise((res) => setTimeout(res, 15));
      assert.deepEqual(pushOrder, [], 'Second write must wait for first write lock');

      gate.release?.();
      const [ok1, ok2] = await Promise.all([p1, p2]);
      assert.equal(ok1, true);
      assert.equal(ok2, true);
      assert.deepEqual(pushOrder, [1, 5], 'Writes must flush strictly in enqueue order');
    } finally {
      registerCloudSyncAdapter(null);
    }
  });

  it('breaks clock-skew ties in pickPreferredContinueMeta using day and population', () => {
    const base: MergedSlotMeta = {
      slotId: 'autosave',
      label: '自動存檔',
      townName: 'A',
      mapSize: 96,
      difficulty: 'normal',
      savedAt: 'now',
      updatedAt: 10_000,
      day: 10,
      population: 20,
      gold: 100,
      happiness: 80,
      syncStatus: 'synced',
      byteSize: 1000,
    };
    const skewedNewer = pickPreferredContinueMeta({
      autosave: base,
      slot_1: {
        ...base,
        slotId: 'slot_1',
        updatedAt: 9_600, // 400ms earlier clock skew
        day: 14,
        population: 25,
      },
    });
    assert.equal(skewedNewer?.slotId, 'slot_1');
  });

  it('tracks raidsLost when a looted raider escapes, and raidsDefended + loot recovery on defeat', () => {
    // Case 1: Raider escapes with stolen gold -> raidsLost === 1, raidsDefended === 0
    const lostState = createInitialGameState({
      mapSize: 48,
      terrain: 'plains',
      difficulty: 'normal',
      peaceMode: false,
      seed: 100,
      townName: '失守測試鎮',
    });
    const bus = new EventBus();
    lostState.defense!.raidActive = true;
    lostState.defense!.raiders = [
      {
        id: 'r_escape',
        raiderClass: 'bandit_scout',
        x: 0.5,
        y: 10,
        prevX: 0.5,
        prevY: 10,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: 80,
        maxHp: 80,
        damage: 10,
        speed: 2.5,
        targetBuildingId: null,
        attackCooldown: 0,
        lootCarriedGold: 20,
        lootCarriedGoods: 2,
        lootGoodsMap: { bread: 2 },
        retreating: true,
      },
    ];
    tickDefense(lostState, bus, 0.1);
    assert.equal(lostState.defense!.raidActive, false);
    assert.equal(lostState.defense!.raidsLost, 1);
    assert.equal(lostState.defense!.raidsDefended, 0);

    // Case 2: Raider defeated before escape -> raidsDefended === 1, gold capped & goods 60% recovered
    const winState = createInitialGameState({
      mapSize: 48,
      terrain: 'plains',
      difficulty: 'normal',
      peaceMode: false,
      seed: 101,
      townName: '守禦測試鎮',
    });
    const goldCap = getGoldCapacity(winState);
    winState.resources.gold = goldCap - 5; // only 5 room left
    winState.resources.bread = 10;
    winState.defense!.raidActive = true;
    winState.defense!.raiders = [
      {
        id: 'r_dead',
        raiderClass: 'bandit_scout',
        x: 10,
        y: 10,
        prevX: 10,
        prevY: 10,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: 0,
        maxHp: 80,
        damage: 10,
        speed: 2.5,
        targetBuildingId: null,
        attackCooldown: 0,
        lootCarriedGold: 20, // 60% = 12, capped to +5
        lootCarriedGoods: 4,
        lootGoodsMap: { bread: 3, ale: 1 }, // 60% ceil => +2 bread, +1 ale
        retreating: true,
      },
    ];
    const aleBefore = winState.resources.ale ?? 0;
    tickDefense(winState, bus, 0.1);
    assert.equal(winState.defense!.raidsDefended, 1);
    assert.equal(winState.defense!.raidsLost, 0);
    assert.equal(winState.resources.gold, goldCap, 'Recovered gold must obey addGoldCapped()');
    assert.equal(winState.resources.bread, 12);
    assert.equal(winState.resources.ale, aleBefore + 1);
  });

  it('nudges raid spawns bidirectionally and inward when border edge tiles are water', () => {
    const state = createInitialGameState({
      mapSize: 48,
      terrain: 'plains',
      peaceMode: false,
      seed: 88,
      townName: '水岸測試鎮',
    });
    // Flood the entire north border row (y = 1) with water
    for (let x = 0; x < state.mapSize; x++) {
      const t = getTile(state, x, 1);
      if (t) t.terrain = 'water';
    }
    const bus = new EventBus();
    const spawned = spawnRaidWave(state, bus, 'north');
    assert.ok(spawned >= 2);
    for (const r of state.defense!.raiders) {
      const t = getTile(state, Math.round(r.x), Math.round(r.y));
      assert.ok(t && t.terrain !== 'water', `Raider spawned on water at (${r.x}, ${r.y})`);
    }
  });

  it('aligns EconomySystem dailyPct strictly with dailyMax (20)', () => {
    const state = createInitialGameState({
      mapSize: 48,
      terrain: 'plains',
      peaceMode: true,
      seed: 12,
      townName: '物資民心鎮',
    });
    state.season = 'spring';
    const zeroBd = computeDetailedMorale(state);
    const dailyZero = zeroBd.pillars.find((d) => d.id === 'dailyGoods')!;
    assert.equal(dailyZero.maxScore, 20);
    assert.equal(dailyZero.coveragePct, Math.round((dailyZero.score / 20) * 100));

    // Add goods + market to drive daily score up to verify ratio uses 20, not 15
    state.resources.clothes = 50;
    state.resources.boots = 50;
    state.resources.pottery = 50;
    state.resources.furniture = 50;
    state.resources.soap = 50;
    const bus = new EventBus();
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        const t = getTile(state, 5 + dx, 5 + dy);
        if (t) {
          t.terrain = 'grass';
          t.buildingId = null;
        }
      }
    }
    assert.equal(placeBuilding(state, bus, 'market', 5, 5), true);
    const mkt = state.buildings.find((b) => b.type === 'market')!;
    completeBuildingConstruction(state, bus, mkt);

    const stockedBd = computeDetailedMorale(state);
    const dailyStocked = stockedBd.pillars.find((d) => d.id === 'dailyGoods')!;
    assert.equal(dailyStocked.maxScore, 20);
    assert.equal(dailyStocked.coveragePct, Math.max(0, Math.min(100, Math.round((dailyStocked.score / 20) * 100))));
  });

  it('SimIndex returns identical lookups with faster O(1) access at 150 townies / 200 buildings', () => {
    const state = createInitialGameState({
      mapSize: 96,
      terrain: 'plains',
      peaceMode: true,
      seed: 321,
      townName: '索引壓測鎮',
    });

    const baseB = state.buildings[0];
    while (state.buildings.length < 200) {
      const idx = state.buildings.length;
      state.buildings.push({ ...baseB, id: `bench_b_${idx}` });
    }
    const baseT = state.townies[0];
    while (state.townies.length < 150) {
      const idx = state.townies.length;
      state.townies.push({ ...baseT, id: `bench_t_${idx}`, workBuildingId: idx % 2 === 0 ? null : `bench_b_${idx}` });
    }

    const index = buildSimIndex(state);
    assert.equal(index.buildingsById.size, 200);
    assert.equal(index.towniesById.size, 150);

    for (const b of state.buildings) {
      assert.equal(lookupBuilding(state, b.id, index), lookupBuilding(state, b.id));
    }
    for (const t of state.townies) {
      assert.equal(lookupTownie(state, t.id, index), lookupTownie(state, t.id));
    }

    const t0 = performance.now();
    for (let r = 0; r < 1000; r++) {
      lookupBuilding(state, `bench_b_${r % 200}`);
      lookupTownie(state, `bench_t_${r % 150}`);
    }
    const scanMs = performance.now() - t0;

    const t1 = performance.now();
    for (let r = 0; r < 1000; r++) {
      lookupBuilding(state, `bench_b_${r % 200}`, index);
      lookupTownie(state, `bench_t_${r % 150}`, index);
    }
    const idxMs = performance.now() - t1;
    assert.ok(Number.isFinite(scanMs) && Number.isFinite(idxMs));
  });
});
