import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EventBus } from '../src/core/EventBus';
import { GameState, MapSizePreset } from '../src/core/types';
import {
  completeBuildingConstruction,
  placeBuilding,
  tickEnvironmentRegrowth,
  upgradeBuilding,
} from '../src/simulation/BuildingSystem';
import { createInitialGameState } from '../src/simulation/GameState';
import {
  findBestHaulJob,
  findMilitarySupplyJob,
  findOwnBuildingSupplyJob,
  reconcileLogisticsReservations,
  tryCreateSupplyJob,
} from '../src/simulation/LogisticsManager';
import { tickTownies } from '../src/simulation/TownieAI';
import { pickReliefCoverBuilding } from '../src/simulation/townie/TownieShiftsAndDefense';
import {
  AUTOSAVE_SLOT,
  listAllSlotMeta,
  pickPreferredContinueMeta,
  registerCloudSyncAdapter,
  saveAndSyncNow,
} from '../src/storage/SaveManager';
import { StoredSaveRecord } from '../src/storage/LocalStore';
import { IsoSortable, isStrictlyBehind, sortIsometricItems } from '../src/world/IsoSort';
import { getTile } from '../src/world/WorldMap';

function makeFlatTestState(size: MapSizePreset = 64): GameState {
  const state = createInitialGameState({
    mapSize: size,
    terrain: 'plains',
    difficulty: 'easy',
    peaceMode: true,
    seed: 1031,
    townName: '測試重鎮',
  });
  return state;
}

function clearArea(state: GameState, x: number, y: number, w = 4, h = 4): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const t = getTile(state, x + dx, y + dy);
      if (t) {
        t.terrain = 'grass';
        t.buildingId = null;
        t.hasRoad = false;
        t.roadTier = 0;
        t.treeHealth = 0;
      }
    }
  }
}

describe('v3.1.0 Background Upgrade Fixes, Military/Staff Self-Supply, IsoSort & Cloud Sync', () => {
  it('reconcileLogisticsReservations clears leaked reservations while keeping live job reservations', () => {
    const state = makeFlatTestState();
    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    const wh = state.buildings.find((b) => b.type === 'warehouse')!;

    // Inject stale leaked reservations with no townie holding a haul job
    house.reservedIn.plank = 12;
    wh.reservedOut.plank = 12;

    reconcileLogisticsReservations(state);
    assert.equal(house.reservedIn.plank ?? 0, 0, 'Leaked reservedIn must be scrubbed');
    assert.equal(wh.reservedOut.plank ?? 0, 0, 'Leaked reservedOut must be scrubbed');

    // Now assign a real haul job on a worker and ensure reconciliation keeps it intact
    const worker = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker')!;
    worker.state = 'WALK_TO_PICKUP';
    worker.carrying = null;
    worker.job = {
      kind: 'haul',
      sourceBuildingId: wh.id,
      targetBuildingId: house.id,
      resource: 'plank',
      amount: 4,
    };
    reconcileLogisticsReservations(state);
    assert.equal(house.reservedIn.plank, 4);
    assert.equal(wh.reservedOut.plank, 4);
  });

  it('completes background upgrade on unstaffed building even when zero free carriers exist', () => {
    const state = makeFlatTestState();
    const bus = new EventBus();
    state.resources.gold = 2000;
    state.resources.plank = 80;
    state.resources.stone = 80;
    state.resources.log = 80;

    clearArea(state, 10, 10, 8, 8);
    assert.equal(placeBuilding(state, bus, 'woodcutter', 10, 10), true);
    const wc = state.buildings.find((b) => b.type === 'woodcutter')!;
    completeBuildingConstruction(state, bus, wc);

    assert.equal(placeBuilding(state, bus, 'bakery', 13, 10), true);
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    completeBuildingConstruction(state, bus, bakery);

    // Assign ALL workers to staffed buildings so freeCarriers === 0
    const staffedBuildings = state.buildings.filter((b) => b.isConstructed && (b.targetWorkers ?? 0) > 0);
    const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
    assert.ok(workers.length > 0 && staffedBuildings.length > 0);
    workers.forEach((w, idx) => {
      const targetB = staffedBuildings[idx % staffedBuildings.length];
      w.workBuildingId = targetB.id;
      if (!targetB.assignedWorkerIds.includes(w.id)) {
        targetB.assignedWorkerIds.push(w.id);
      }
      w.state = 'IDLE';
      w.idleCooldown = 0;
    });
    for (const b of staffedBuildings) {
      b.targetWorkers = Math.max(b.targetWorkers ?? 1, b.assignedWorkerIds.length);
    }

    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    assert.equal(house.level ?? 1, 1);
    assert.equal(upgradeBuilding(state, bus, house.id), true);

    // Run background ticks without ever opening an inspector UI
    for (let i = 0; i < 450; i++) {
      state.tick += 1;
      tickEnvironmentRegrowth(state, 0.25, bus);
      tickTownies(state, bus, 0.25);
      if ((house.level ?? 1) >= 2 && !house.isUpgrading) break;
    }

    assert.equal(house.isUpgrading, false, 'Upgrade should finish without stalling');
    assert.equal(house.level, 2, 'Unstaffed townhouse should upgrade to Lv.2 in background');
  });

  it('pickReliefCoverBuilding preserves last free carrier when an upgrade awaits materials', () => {
    const state = makeFlatTestState();
    const bus = new EventBus();
    state.resources.gold = 1000;

    // Leave exactly 1 free carrier
    const freeCarrier = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker')!;
    freeCarrier.workBuildingId = null;
    freeCarrier.coverBuildingId = null;

    // Put a critical building's staff all in RESTING
    const bakery = state.buildings.find((b) => b.type === 'bakery') ?? state.buildings[0];
    if (bakery) {
      for (const wid of bakery.assignedWorkerIds) {
        const w = state.townies.find((t) => t.id === wid);
        if (w) w.state = 'RESTING';
      }
    }

    const house = state.buildings.find((b) => b.type === 'townhouse')!;
    assert.equal(upgradeBuilding(state, bus, house.id), true);

    const picked = pickReliefCoverBuilding(state, freeCarrier);
    assert.equal(picked, null, 'Must not hijack the last free carrier for relief cover during site material shortage');
  });

  it('barracks quartermasters prioritize barracks/watchtower supplies and free carriers skip military while quartermaster is available', () => {
    const state = makeFlatTestState();
    const bus = new EventBus();
    state.resources.gold = 2000;
    state.resources.plank = 100;
    state.resources.stone = 100;
    state.resources.arrows = 40;
    state.resources.bread = 50;

    clearArea(state, 12, 12, 4, 4);
    assert.equal(placeBuilding(state, bus, 'barracks', 12, 12), true);
    const barracks = state.buildings.find((b) => b.type === 'barracks')!;
    completeBuildingConstruction(state, bus, barracks);

    clearArea(state, 18, 12, 3, 3);
    assert.equal(placeBuilding(state, bus, 'watchtower', 18, 12), true);
    const tower = state.buildings.find((b) => b.type === 'watchtower')!;
    completeBuildingConstruction(state, bus, tower);

    const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
    const instructor = workers[0];
    const freeCarrier = workers[1];
    instructor.workBuildingId = barracks.id;
    instructor.state = 'IDLE';
    barracks.targetWorkers = 1;
    barracks.assignedWorkerIds = [instructor.id];

    freeCarrier.workBuildingId = null;
    freeCarrier.state = 'IDLE';

    // Military instructor grabs military supply job directly
    const milJob = findMilitarySupplyJob(state, instructor, barracks);
    assert.ok(milJob, 'Barracks instructor should generate a military supply job');
    assert.ok(
      milJob!.targetBuildingId === barracks.id || milJob!.targetBuildingId === tower.id,
      'Military supply job targets barracks or watchtower'
    );

    // While instructor is available, free carrier should NOT pick up barracks/watchtower haul job
    const carrierJob = findBestHaulJob(state, freeCarrier);
    if (carrierJob) {
      assert.notEqual(carrierJob.targetBuildingId, barracks.id);
      assert.notEqual(carrierJob.targetBuildingId, tower.id);
    }

    // If barracks is unstaffed / paused, free carrier steps in as backup
    barracks.targetWorkers = 0;
    barracks.assignedWorkerIds = [];
    const backupJob = findBestHaulJob(state, freeCarrier);
    assert.ok(
      backupJob && (backupJob.targetBuildingId === tower.id || backupJob.kind === 'haul'),
      'Free carrier should step in for watchtower when no military quartermaster is available'
    );
  });

  it('staffed workshop worker prioritizes fetching own missing recipe inputs and prefers bulk warehouse over distant 1-unit leftover', () => {
    const state = makeFlatTestState();
    const bus = new EventBus();
    clearArea(state, 10, 10, 3, 3);
    assert.equal(placeBuilding(state, bus, 'bakery', 10, 10), true);
    const bakery = state.buildings.find((b) => b.type === 'bakery')!;
    completeBuildingConstruction(state, bus, bakery);

    clearArea(state, 55, 55, 3, 3);
    assert.equal(placeBuilding(state, bus, 'windmill', 55, 55), true);
    const farMill = state.buildings.find((b) => b.type === 'windmill' && b.x === 55)!;
    completeBuildingConstruction(state, bus, farMill);
    farMill.outputBuffer.flour = 1; // tiny distant leftover

    const wh = state.buildings.find((b) => b.type === 'warehouse')!;
    state.resources.flour = 25;

    const baker = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker')!;
    baker.workBuildingId = bakery.id;
    baker.x = bakery.x;
    baker.y = bakery.y;
    bakery.assignedWorkerIds = [baker.id];

    const ownJob = findOwnBuildingSupplyJob(state, baker, bakery);
    assert.ok(ownJob, 'Baker should fetch missing flour/log for own bakery');
    assert.equal(ownJob!.targetBuildingId, bakery.id);

    const bulkCheck = tryCreateSupplyJob(state, wh, bakery, 'flour', 4);
    assert.ok(bulkCheck);
    assert.equal(bulkCheck!.sourceBuildingId, wh.id, 'Should pull bulk batch from nearby warehouse instead of 1-unit far mill');
  });

  it('IsoSort sweep-and-prune preserves valid topological order and completes 4000 items fast', () => {
    const items: IsoSortable[] = [];
    for (let i = 0; i < 4000; i++) {
      const gx = (i * 17) % 150;
      const gy = Math.floor((i * 31) % 150);
      const w = i % 20 === 0 ? 2 : 1;
      items.push({
        minX: gx,
        maxX: gx + w,
        minY: gy,
        maxY: gy + w,
        depth: gx + gy + w,
      });
    }

    const t0 = performance.now();
    const sorted = sortIsometricItems(items);
    const elapsedMs = performance.now() - t0;

    assert.equal(sorted.length, 4000);
    assert.ok(elapsedMs < 150, `Expected 4000-item sort < 150ms, got ${elapsedMs.toFixed(1)}ms`);

    // Check pairwise occlusion invariant on a dense cluster
    const cluster: IsoSortable[] = [
      { minX: 10, maxX: 12, minY: 10, maxY: 12, depth: 24 },
      { minX: 12, maxX: 13, minY: 10, maxY: 11, depth: 23.5 },
      { minX: 11, maxX: 11.3, minY: 12.1, maxY: 12.4, depth: 24.5 },
      { minX: 9, maxX: 10, minY: 9, maxY: 10, depth: 20 },
    ];
    const clusterSorted = sortIsometricItems(cluster);
    for (let i = 0; i < clusterSorted.length; i++) {
      for (let j = i + 1; j < clusterSorted.length; j++) {
        assert.equal(
          isStrictlyBehind(clusterSorted[j], clusterSorted[i]),
          false,
          `Later item ${j} must never be strictly behind earlier item ${i}`
        );
      }
    }
  });

  it('SaveManager saveAndSyncNow flushes pending cloud slots and pickPreferredContinueMeta identifies cloud-newer saves', async () => {
    const cloudStore = new Map<string, StoredSaveRecord>();
    registerCloudSyncAdapter({
      isSignedIn: () => true,
      pushSave: async (rec) => {
        cloudStore.set(rec.slotId, {
          ...rec,
          meta: { ...rec.meta, syncStatus: 'synced' },
        });
        return true;
      },
      fetchMetas: async () => {
        const out: Record<string, StoredSaveRecord['meta']> = {};
        for (const [k, v] of cloudStore.entries()) {
          out[k] = v.meta;
        }
        return out;
      },
      pullSave: async (slotId) => cloudStore.get(slotId) ?? null,
      deleteSave: async (slotId) => {
        cloudStore.delete(slotId);
      },
    });

    const state = makeFlatTestState();
    state.day = 12;
    const syncRes = await saveAndSyncNow(AUTOSAVE_SLOT, '自動存檔', state);
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.cloudSynced, true);
    assert.ok(cloudStore.has(AUTOSAVE_SLOT));

    // Simulate another device pushing a newer save (+10 seconds, day 24) to cloud
    const remoteRec = cloudStore.get(AUTOSAVE_SLOT)!;
    cloudStore.set(AUTOSAVE_SLOT, {
      ...remoteRec,
      meta: {
        ...remoteRec.meta,
        day: 24,
        updatedAt: (remoteRec.meta.updatedAt ?? Date.now()) + 10000,
      },
    });

    const metas = await listAllSlotMeta();
    const preferred = pickPreferredContinueMeta(metas);
    assert.ok(preferred);
    assert.equal(preferred!.cloudIsNewer, true);
    assert.equal(preferred!.cloudDay, 24);

    // Clean up adapter so it does not affect unrelated tests
    registerCloudSyncAdapter(null);
  });
});
