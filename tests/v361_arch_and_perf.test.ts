import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MinHeap } from '../src/core/MinHeap';
import { EventBus } from '../src/core/EventBus';
import { createInitialGameState } from '../src/simulation/GameState';
import {
  absorbSelfUpgradeMaterials,
  completeBuildingConstruction,
  invalidateForestTileCache,
  placeBuilding,
  tickEnvironmentRegrowth,
  upgradeBuilding,
} from '../src/simulation/BuildingSystem';
import {
  FOOD_EAT_ORDER,
  FOOD_RESOURCE_KEYS,
  computeDetailedMorale,
  computeSanitationSummary,
  invalidateEconomyTileCache,
  setTaxLevel,
  setTaxRatePct,
  tickEconomy,
} from '../src/simulation/EconomySystem';
import { buildSimIndex } from '../src/simulation/SimIndex';
import { tickTownies } from '../src/simulation/TownieAI';
import { tickDefense } from '../src/simulation/DefenseSystem';
import {
  AUTOSAVE_SLOT,
  clearAllSaves,
  invalidateCloudMetaCache,
  listAllSlotMeta,
  registerCloudSyncAdapter,
  saveToSlot,
} from '../src/storage/SaveManager';
import { SaveSlotMeta, StoredSaveRecord } from '../src/storage/LocalStore';
import { escapeHtml } from '../src/ui/escapeHtml';
import { TerrainCache } from '../src/render/TerrainCache';

describe('v3.6.1 Architecture, Security, Concurrency & Big-Map Performance', () => {
  it('shared MinHeap maintains min-heap ordering across arbitrary comparators', () => {
    const numHeap = new MinHeap<number>((a, b) => a - b);
    assert.equal(numHeap.pop(), undefined);
    for (const v of [9, 3, 7, 1, 5, 3, 0, 8, 2, 4]) {
      numHeap.push(v);
    }
    assert.equal(numHeap.length, 10);
    assert.equal(numHeap.peek(), 0);
    const out: number[] = [];
    while (numHeap.length > 0) {
      out.push(numHeap.pop()!);
    }
    assert.deepEqual(out, [0, 1, 2, 3, 3, 4, 5, 7, 8, 9]);

    const objHeap = new MinHeap<{ id: string; f: number }>((a, b) => a.f - b.f);
    objHeap.push({ id: 'b', f: 12 });
    objHeap.push({ id: 'a', f: 4 });
    objHeap.push({ id: 'c', f: 8 });
    assert.equal(objHeap.pop()?.id, 'a');
    assert.equal(objHeap.pop()?.id, 'c');
    assert.equal(objHeap.pop()?.id, 'b');
  });

  it('EventBus iterates listener snapshots safely when listeners unsubscribe during emit', () => {
    const bus = new EventBus();
    const calls: string[] = [];
    let unsubA: (() => void) | null = null;
    unsubA = bus.on('hud:update', () => {
      calls.push('A');
      unsubA?.();
    });
    bus.on('hud:update', () => {
      calls.push('B');
    });
    bus.emit('hud:update');
    assert.deepEqual(calls, ['A', 'B']);
    bus.emit('hud:update');
    assert.deepEqual(calls, ['A', 'B', 'B']);
  });

  it('decoupled tax setters recalculate targetHappiness and share unified FOOD_EAT_ORDER', () => {
    assert.equal(FOOD_EAT_ORDER, FOOD_RESOURCE_KEYS);
    assert.equal(FOOD_EAT_ORDER.length, 11);
    assert.equal(FOOD_EAT_ORDER[0], 'milk');
    assert.equal(FOOD_EAT_ORDER[FOOD_EAT_ORDER.length - 1], 'honey');

    const bus = new EventBus();
    let hudUpdates = 0;
    bus.on('hud:update', () => {
      hudUpdates += 1;
    });
    const state = createInitialGameState({ mapSize: 64, terrain: 'valley', difficulty: 'normal', peaceMode: true });
    setTaxRatePct(state, bus, 0);
    const zeroTaxHappy = state.economy.targetHappiness;
    setTaxRatePct(state, bus, 180);
    const highTaxHappy = state.economy.targetHappiness;
    assert.ok(highTaxHappy < zeroTaxHappy, 'Higher tax rate must lower targetHappiness immediately');

    setTaxLevel(state, bus, 'very_low');
    assert.equal(state.economy.taxRatePct, 50);
    assert.equal(hudUpdates, 3);
  });

  it('road & forest tile caches invalidate cleanly and absorbSelfUpgradeMaterials removes zero keys', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'valley', difficulty: 'normal', peaceMode: true });
    state.tick = 10;

    // Road stats cache test
    const sanBefore = computeSanitationSummary(state);
    assert.equal(sanBefore.cobbleDrainBonus, 0);
    let painted = 0;
    for (const tile of state.tiles) {
      if (tile.terrain === 'grass' && !tile.buildingId) {
        tile.hasRoad = true;
        tile.roadTier = 2;
        painted += 1;
        if (painted >= 6) break;
      }
    }
    invalidateEconomyTileCache(state);
    const sanAfter = computeSanitationSummary(state);
    assert.ok(sanAfter.cobbleDrainBonus >= 2, 'Invalidated road cache should detect new cobble roads');

    // Forest tile cache test
    const forestTile = state.tiles.find((t) => t.terrain === 'forest');
    assert.ok(forestTile, 'Map should contain at least one forest tile');
    forestTile!.treeHealth = 40;
    invalidateForestTileCache(state);
    tickEnvironmentRegrowth(state, 1.0, bus);
    assert.ok(forestTile!.treeHealth > 40, 'Cached forest tile should regrow on tick > 0');

    // Self-upgrade absorption deletes zeroed outputBuffer keys
    state.resources.gold = 500;
    state.resources.plank = 50;
    state.resources.stone = 50;
    const spot = state.tiles.find(
      (t) =>
        t.x > 6 &&
        t.y > 6 &&
        t.x < state.mapSize - 6 &&
        t.y < state.mapSize - 6 &&
        t.terrain === 'grass' &&
        !t.buildingId &&
        placeBuilding(state, bus, 'sawmill', t.x, t.y)
    );
    assert.ok(spot, 'Should place a sawmill');
    const sawmill = state.buildings.find((b) => b.type === 'sawmill')!;
    completeBuildingConstruction(state, bus, sawmill);
    assert.equal(upgradeBuilding(state, bus, sawmill.id), true);
    sawmill.outputBuffer.plank = 2;
    assert.equal(absorbSelfUpgradeMaterials(sawmill), true);
    assert.equal('plank' in sawmill.outputBuffer, false, 'Zeroed outputBuffer key should be deleted');
    assert.equal(sawmill.constructionDelivered?.plank, 2);
  });

  it('shared SimIndex across tickTownies and tickDefense + throttled tickEconomy work accurately', () => {
    const bus = new EventBus();
    const state = createInitialGameState({ mapSize: 64, terrain: 'valley', difficulty: 'normal', peaceMode: true });
    const moraleSnap = computeDetailedMorale(state);
    assert.ok(moraleSnap.netTarget >= 0 && moraleSnap.netTarget <= 100);

    for (let i = 1; i <= 12; i++) {
      state.tick = i;
      const idx = buildSimIndex(state);
      tickTownies(state, bus, 0.1, idx);
      tickDefense(state, bus, 0.1, idx);
      tickEconomy(state, bus, 0.1);
    }
    assert.ok(Number.isFinite(state.economy.happiness));
    assert.ok(Number.isFinite(state.economy.targetHappiness));
  });

  it('SaveManager caches cloud metas for 15s, invalidates on mutations, and serializes clearAllSaves with saveToSlot', async () => {
    let fetchCount = 0;
    const cloudStore = new Map<string, StoredSaveRecord>();

    registerCloudSyncAdapter({
      isSignedIn: () => true,
      pushSave: async (rec) => {
        await new Promise((r) => setTimeout(r, 15));
        cloudStore.set(rec.slotId, structuredClone(rec));
        return true;
      },
      fetchMetas: async () => {
        fetchCount += 1;
        const out: Record<string, SaveSlotMeta> = {};
        for (const [k, v] of cloudStore.entries()) out[k] = { ...v.meta };
        return out;
      },
      pullSave: async (slotId) => cloudStore.get(slotId) ?? null,
      deleteSave: async (slotId) => {
        cloudStore.delete(slotId);
      },
    });

    try {
      await clearAllSaves();
      invalidateCloudMetaCache();
      fetchCount = 0;

      const state = createInitialGameState({ mapSize: 64, terrain: 'valley', difficulty: 'normal', peaceMode: true });
      await saveToSlot(AUTOSAVE_SLOT, '自動存檔', state);

      await listAllSlotMeta();
      await listAllSlotMeta();
      assert.equal(fetchCount, 1, 'Second listAllSlotMeta within 15s TTL should hit cache');

      // Concurrent saveToSlot followed immediately by clearAllSaves must end cleanly empty (no ghost save)
      const saveP = saveToSlot(AUTOSAVE_SLOT, '自動存檔', state);
      const clearP = clearAllSaves();
      await Promise.all([saveP, clearP]);

      const afterClear = await listAllSlotMeta();
      assert.equal(afterClear[AUTOSAVE_SLOT], null, 'clearAllSaves must wait for in-flight saveToSlot lock');
      assert.equal(fetchCount, 2, 'clearAllSaves must invalidate cloud meta cache');
    } finally {
      registerCloudSyncAdapter(null);
      await clearAllSaves();
    }
  });

  it('escapeHtml neutralizes malicious cloud displayName payloads', () => {
    const payload = '<img src=x onerror="alert(1)"> & "King\'s"';
    const escaped = escapeHtml(payload);
    assert.equal(escaped.includes('<img'), false);
    assert.equal(escaped.includes('onerror'), true);
    assert.equal(escaped.includes('&lt;img'), true);
    assert.equal(escaped.includes('&quot;'), true);
  });

  it('TerrainCache enforces 36-chunk LRU cap and disables dual-buffer crossfade on >=128 maps', () => {
    const origDocument = (globalThis as { document?: unknown }).document;
    const stubCtx = {
      imageSmoothingEnabled: false,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      clearRect: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      arc: () => {},
      ellipse: () => {},
      drawImage: () => {},
    } as unknown as CanvasRenderingContext2D;

    (globalThis as { document?: unknown }).document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => stubCtx,
      }),
    };

    try {
      const cache = new TerrainCache();
      const bigState = createInitialGameState({
        mapSize: 160,
        terrain: 'valley',
        difficulty: 'normal',
        peaceMode: true,
      });
      // Sweep 4 realistic viewports across 160x160 (total >50 unique chunks visited, each viewport <=20 chunks)
      const fullBounds = { minWX: -20000, maxWX: 20000, minWY: -20000, maxWY: 20000 };
      cache.renderToContext(stubCtx, bigState, 0.016, true, { minWX: -1500, maxWX: 1500, minWY: 0, maxWY: 1200 });
      cache.renderToContext(stubCtx, bigState, 0.016, true, { minWX: -1500, maxWX: 1500, minWY: 1200, maxWY: 2400 });
      cache.renderToContext(stubCtx, bigState, 0.016, true, { minWX: -1500, maxWX: 1500, minWY: 2400, maxWY: 3600 });
      cache.renderToContext(stubCtx, bigState, 0.016, true, { minWX: -1500, maxWX: 1500, minWY: 3600, maxWY: 5200 });
      assert.ok(cache.getCachedChunkCount() > 0 && cache.getCachedChunkCount() <= 36, `Expected 1..36 cached chunks, got ${cache.getCachedChunkCount()}`);

      // Season change on 160x160 must NOT populate prevChunks dual-buffer
      bigState.season = 'summer';
      cache.renderToContext(stubCtx, bigState, 0.016, true, { minWX: -1500, maxWX: 1500, minWY: 1200, maxWY: 2400 });
      assert.equal(cache.getPrevChunkCount(), 0, 'Big maps (>=128) must disable prevChunks dual-buffer');

      // Season change on 64x64 with smoothTransition=true SHOULD populate prevChunks
      const smallState = createInitialGameState({
        mapSize: 64,
        terrain: 'valley',
        difficulty: 'normal',
        peaceMode: true,
      });
      cache.renderToContext(stubCtx, smallState, 0.016, true, fullBounds);
      assert.ok(cache.getCachedChunkCount() > 0 && cache.getCachedChunkCount() <= 16);
      smallState.season = 'autumn';
      cache.renderToContext(stubCtx, smallState, 0.016, true, fullBounds);
      assert.ok(cache.getPrevChunkCount() > 0, 'Small/medium maps (<=96) keep smooth seasonal crossfade');

      cache.dispose();
      assert.equal(cache.getCachedChunkCount(), 0);
      assert.equal(cache.getPrevChunkCount(), 0);
    } finally {
      if (origDocument === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document?: unknown }).document = origDocument;
      }
    }
  });
});
