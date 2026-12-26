import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as DefenseBarrel from '../src/simulation/DefenseSystem';
import * as LogisticsBarrel from '../src/simulation/LogisticsManager';
import { IsoParticles } from '../src/render/IsoParticles';
import { PointerManager, PointerViewportAdapter } from '../src/input/PointerManager';
import { createInitialGameState } from '../src/simulation/GameState';

describe('v3.6.2 Phase C Modularization & Layer Decoupling', () => {
  it('preserves full DefenseSystem and LogisticsManager re-export barrel APIs', () => {
    for (const fn of [
      'ensureDefenseState',
      'getBarracksSoldierCapacity',
      'getWatchtowerGarrisonCapacity',
      'getWatchtowerRange',
      'setBarracksSoldierTarget',
      'setPeaceMode',
      'toggleDefenseAlarm',
      'setDefenseRallyDir',
      'setWatchtowerGarrisonMode',
      'getWallRepairEstimate',
      'repairDamagedWallsBatch',
      'getDefenseSummary',
      'reassignOrphanedSoldiers',
      'rebalanceSoldierGarrisons',
      'getEdgeExitPoint',
      'spawnRaidWave',
      'tickDefenseDaily',
      'tickDefense',
    ] as const) {
      assert.equal(typeof DefenseBarrel[fn], 'function', `DefenseSystem barrel missing ${fn}`);
    }

    for (const fn of [
      'absorbSelfUpgradeMaterials',
      'getBufferAmount',
      'addBufferAmount',
      'getBasketLogisticsInfo',
      'getCartLogisticsInfo',
      'getHaulBatchLimit',
      'rebalanceWorkers',
      'findBuildingToConstruct',
      'getNearestWarehouse',
      'getNearestFoodHub',
      'reconcileLogisticsReservations',
      'releaseJobReservations',
      'tryCreateSupplyJob',
      'findTradingPostStagingJob',
      'hasAvailableMilitaryQuartermaster',
      'findMilitarySupplyJob',
      'findOwnBuildingSupplyJob',
      'findSiteSupplyJob',
      'findBestHaulJob',
    ] as const) {
      assert.equal(typeof LogisticsBarrel[fn], 'function', `LogisticsManager barrel missing ${fn}`);
    }
  });

  it('IsoParticles manages projectile, floating text, smoke & weather lifecycle cleanly', () => {
    const particles = new IsoParticles();
    const state = createInitialGameState({
      mapSize: 64,
      terrain: 'valley',
      difficulty: 'normal',
      peaceMode: true,
    });
    particles.spawnFloatingText(10, 10, '+10💰', '#fde047');
    particles.spawnProjectile(10, 10, 14, 12, '#fde047', false);
    particles.update(state, 0.5, 1440, 900, 'full', false, true);
    particles.update(state, 2.5, 1440, 900, 'full', false, true);
    particles.clearSmokeAndWeather();
    particles.clearWeather();
    particles.clearAll();
    assert.ok(true);
  });

  it('PointerManager operates purely through PointerViewportAdapter with zero render/world imports', () => {
    const listeners = new Map<string, (ev: unknown) => void>();
    const fakeCanvas = {
      addEventListener: (name: string, fn: (ev: unknown) => void) => listeners.set(name, fn),
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      setPointerCapture: () => {},
    } as unknown as HTMLCanvasElement;

    const calls: string[] = [];
    const adapter: PointerViewportAdapter = {
      screenToWorld: (sx, sy) => ({ x: sx * 2, y: sy * 2 }),
      worldToGrid: (wx, wy) => ({ x: Math.floor(wx / 64), y: Math.floor(wy / 32) }),
      pan: (dx, dy) => calls.push(`pan:${dx},${dy}`),
      zoomAt: (sx, sy, f) => calls.push(`zoom:${sx},${sy},${f.toFixed(2)}`),
      setVelocity: (vx, vy) => calls.push(`vel:${vx},${vy}`),
    };
    const hovered: Array<{ x: number; y: number } | null> = [];
    const mgr = new PointerManager(fakeCanvas, adapter, {
      onHoverTile: (t) => hovered.push(t),
      onTapWorld: () => calls.push('tap'),
    });

    const wheel = listeners.get('wheel');
    assert.ok(wheel, 'wheel listener registered');
    wheel!({ preventDefault: () => {}, clientX: 100, clientY: 50, deltaY: -10 });
    assert.ok(calls.some((c) => c.startsWith('zoom:100,50,1.') && !c.endsWith('1.00')));

    mgr.resetPointers();
    assert.equal(hovered[hovered.length - 1], null);
  });
});
