import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as HousingSprites from '../src/render/sprites/HousingSprites';
import * as MilitarySprites from '../src/render/sprites/MilitarySprites';
import * as TerrainBuildingSprites from '../src/render/sprites/TerrainBuildingSprites';
import * as DecorSprites from '../src/render/sprites/DecorSprites';
import * as EntitySprites from '../src/render/sprites/EntitySprites';

function makeNoopCanvasCtx() {
  const grad = { addColorStop() {} };
  return {
    imageSmoothingEnabled: false,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    scale() {},
    save() {},
    restore() {},
    translate() {},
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

describe('v4.2.0 Full 2x HD World Coverage (Housing, Military, Terrain, Decor & Entities)', () => {
  it('bakes 2x HD (scale === 2) sprites across all remaining building and world entity families', () => {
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
      const samples = [
        HousingSprites.bakeCottage(),
        HousingSprites.bakeTownhouse(),
        HousingSprites.bakeManorHouse(),
        HousingSprites.bakeConstructionSite(2, 2),
        MilitarySprites.bakePalisade(5),
        MilitarySprites.bakeStoneWall(10),
        MilitarySprites.bakeGatehouse(),
        MilitarySprites.bakeBarracks(),
        MilitarySprites.bakeWatchtower(),
        MilitarySprites.bakeSoldierSprite('heavy_guard', 1),
        MilitarySprites.bakeRaiderSprite('raider_sapper', 0),
        TerrainBuildingSprites.bakeRiverDock(),
        TerrainBuildingSprites.bakeWindPump(),
        TerrainBuildingSprites.bakeMountainBeacon(),
        TerrainBuildingSprites.bakeBorderOutpost(),
        DecorSprites.bakeFlowerBed(),
        DecorSprites.bakeHedge(),
        DecorSprites.bakeStreetLamp(),
        DecorSprites.bakeBannerArch(),
        DecorSprites.bakeStoneFountain(1),
        DecorSprites.bakeStatue(),
        EntitySprites.bakeTree(true, 3, false),
        EntitySprites.bakeTree(false, 3, true),
        EntitySprites.bakeTownie('#3b82f6', 1),
        EntitySprites.bakeDepositVein(0, 'gold'),
        EntitySprites.bakeWildlife('deer', 0),
        EntitySprites.bakeCarryBundle('wheat'),
        EntitySprites.bakeFireFlame(1),
      ];

      assert.equal(samples.length, 28);
      for (const sp of samples) {
        assert.equal(sp.scale, 2, 'Every v4.2.0 building and world entity sprite must be 2x HD');
        assert.ok(sp.canvas.width > 0 && sp.canvas.height > 0);
        assert.ok(sp.anchorX > 0 && sp.anchorY > 0);
      }
    } finally {
      (globalThis as { document?: unknown }).document = origDocument;
    }
  });
});
