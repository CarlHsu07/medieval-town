import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/simulation/GameState';
import { getTile } from '../src/world/WorldMap';
import { canRoadConnectNeighbor } from '../src/render/TerrainCache';
import { computeDaylightAtmosphere } from '../src/render/IsoAtmosphere';
import { drawBuildingLiveAnimation } from '../src/render/IsoBuildingAnim';
import { bakeWindmill } from '../src/render/sprites/FoodWorkshopSprites';
import { bakeMountainBeacon, bakeWindPump } from '../src/render/sprites/TerrainBuildingSprites';
import {
  SVG_HOME_CREST,
  SVG_UI_CASTLE,
  SVG_UI_CLOUD,
  SVG_UI_CRAG,
  SVG_UI_DICE,
  SVG_UI_DOVE,
  SVG_UI_HELP,
  SVG_UI_ISLAND,
  SVG_UI_LEAF,
  SVG_UI_MOUNTAIN,
  SVG_UI_REFRESH,
  SVG_UI_SAVE,
  SVG_UI_SCALE,
  SVG_UI_SKULL,
  SVG_UI_STAR,
  SVG_UI_SWORD,
  SVG_UI_TREE,
  SVG_UI_WHEAT,
} from '../src/data/uiIcons';
import { BuildingInstance, BuildingType } from '../src/core/types';

function makeNoopCanvasCtx() {
  const grad = { addColorStop() {} };
  return {
    imageSmoothingEnabled: false,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    scale() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    transform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    roundRect() {},
    fill() {},
    stroke() {},
    clip() {},
    fillRect() {},
    strokeRect() {},
    createLinearGradient() {
      return grad;
    },
    createRadialGradient() {
      return grad;
    },
  };
}

function makeTestBuilding(
  id: string,
  type: BuildingType,
  x: number,
  y: number,
  w = 2,
  h = 2,
  isWorking = false
): BuildingInstance {
  return {
    id,
    type,
    x,
    y,
    width: w,
    height: h,
    isConstructed: true,
    constructionProgress: 1,
    level: 1,
    targetWorkers: 1,
    inputBuffer: {},
    outputBuffer: {},
    reservedIn: {},
    reservedOut: {},
    productionProgress: isWorking ? 0.4 : 0,
    isWorking,
    assignedWorkerIds: isWorking ? ['w1'] : [],
    statusText: isWorking ? '運作中' : '待機',
    unreachableCooldown: 0,
  };
}

describe('v4.3.0 Seamless Roads, 60 FPS Building Animations, Atmosphere & Zero-Emoji Home UI', () => {
  it('canRoadConnectNeighbor links ONLY roads/bridges and gatehouses, never ordinary buildings', () => {
    const state = createInitialGameState({ mapSize: 64, seed: 4301 });
    const cx = 30;
    const cy = 30;

    // Reset neighborhood tiles to clean grass
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const t = getTile(state, cx + dx, cy + dy);
        if (!t) continue;
        t.terrain = 'grass';
        t.roadTier = 0;
        t.hasRoad = false;
        t.buildingId = null;
      }
    }

    // Bare grass & out-of-bounds -> false
    assert.equal(canRoadConnectNeighbor(state, cx, cy), false);
    assert.equal(canRoadConnectNeighbor(state, -1, cy), false);
    assert.equal(canRoadConnectNeighbor(state, 999, cy), false);

    // Adjacent dirt road and stone bridge (water tile with roadTier === 2) -> true
    const roadTile = getTile(state, cx + 1, cy)!;
    roadTile.roadTier = 1;
    roadTile.hasRoad = true;
    assert.equal(canRoadConnectNeighbor(state, cx + 1, cy), true);

    const bridgeTile = getTile(state, cx, cy + 1)!;
    bridgeTile.terrain = 'water';
    bridgeTile.roadTier = 2;
    bridgeTile.hasRoad = true;
    assert.equal(canRoadConnectNeighbor(state, cx, cy + 1), true);

    // Adjacent ordinary building (townhouse) -> false (fixes awkward stubs!)
    const houseId = 'test_house_v43';
    state.buildings.push(makeTestBuilding(houseId, 'townhouse', cx - 1, cy, 2, 2, false));
    const houseTile = getTile(state, cx - 1, cy)!;
    houseTile.buildingId = houseId;
    assert.equal(canRoadConnectNeighbor(state, cx - 1, cy), false);

    // Adjacent gatehouse -> true (roads pass cleanly through city gates)
    const gateId = 'test_gate_v43';
    state.buildings.push(makeTestBuilding(gateId, 'gatehouse', cx, cy - 1, 1, 1, false));
    const gateTile = getTile(state, cx, cy - 1)!;
    gateTile.buildingId = gateId;
    assert.equal(canRoadConnectNeighbor(state, cx, cy - 1), true);
  });

  it('computeDaylightAtmosphere caps night tint alpha <= 0.24 and respects disable/powerSaver flags', () => {
    // Disabled or power saver -> zero tint
    const off = computeDaylightAtmosphere(0.9, false, false);
    assert.equal(off.tintColor, null);
    assert.equal(off.tintAlpha, 0);
    assert.equal(off.isEveningOrNight, false);

    const saver = computeDaylightAtmosphere(0.9, true, true);
    assert.equal(saver.tintColor, null);
    assert.equal(saver.tintAlpha, 0);

    // Midday -> clear daylight
    const noon = computeDaylightAtmosphere(0.35, true, false);
    assert.equal(noon.tintColor, null);
    assert.equal(noon.isEveningOrNight, false);

    // Dusk & Night -> readable tint strictly <= 0.24 and warm window glow active
    const dusk = computeDaylightAtmosphere(0.74, true, false);
    assert.ok(dusk.tintColor !== null && dusk.tintAlpha > 0 && dusk.tintAlpha <= 0.24);
    assert.equal(dusk.isEveningOrNight, true);

    const night = computeDaylightAtmosphere(0.9, true, false);
    assert.ok(night.tintColor !== null && night.tintAlpha > 0.1 && night.tintAlpha <= 0.24);
    assert.equal(night.isEveningOrNight, true);
    assert.ok(night.warmGlowFactor > 0.45);

    // Sweep full cycle [0..1] for safety cap
    for (let i = 0; i <= 100; i++) {
      const a = computeDaylightAtmosphere(i / 100, true, false);
      assert.ok(a.tintAlpha >= 0 && a.tintAlpha <= 0.2401, `alpha out of bounds at ${i / 100}`);
    }
  });

  it('bakes 2x HD live-animation building bodies, runs live animation overlays, and exports valid home SVGs', () => {
    const origDocument = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement() {
        return {
          width: 0,
          height: 0,
          getContext() {
            return makeNoopCanvasCtx();
          },
        };
      },
    };

    try {
      const bodies = [bakeWindmill(0, false), bakeWindPump(false), bakeMountainBeacon(false)];
      for (const sp of bodies) {
        assert.equal(sp.scale, 2);
        assert.ok(sp.canvas.width > 0 && sp.canvas.height > 0);
      }

      const ctx = makeNoopCanvasCtx() as unknown as CanvasRenderingContext2D;
      const animatedTypes: BuildingType[] = [
        'windmill',
        'wind_pump',
        'mountain_beacon',
        'blacksmith',
        'farm',
        'bakery',
        'sawmill',
      ];
      for (const type of animatedTypes) {
        const b = makeTestBuilding(`anim_${type}`, type, 10, 12, 2, 2, true);
        drawBuildingLiveAnimation(ctx, b, 100, 100, 4.2, 'full', false);
      }

      const homeSvgs = [
        SVG_HOME_CREST,
        SVG_UI_CASTLE,
        SVG_UI_CLOUD,
        SVG_UI_CRAG,
        SVG_UI_DICE,
        SVG_UI_DOVE,
        SVG_UI_HELP,
        SVG_UI_ISLAND,
        SVG_UI_LEAF,
        SVG_UI_MOUNTAIN,
        SVG_UI_REFRESH,
        SVG_UI_SAVE,
        SVG_UI_SCALE,
        SVG_UI_SKULL,
        SVG_UI_STAR,
        SVG_UI_SWORD,
        SVG_UI_TREE,
        SVG_UI_WHEAT,
      ];
      for (const svg of homeSvgs) {
        assert.ok(svg.trim().startsWith('<svg') && svg.trim().endsWith('</svg>'));
      }
    } finally {
      (globalThis as { document?: unknown }).document = origDocument;
    }
  });
});
