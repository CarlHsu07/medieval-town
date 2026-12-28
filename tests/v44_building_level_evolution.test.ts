import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BuildingInstance, BuildingLevel, BuildingType, clampBuildingLevel, SeasonType } from '../src/core/types';
import { BUILDINGS, BUILD_MENU_ORDER } from '../src/simulation/ResourceDef';
import { SpriteBank } from '../src/render/SpriteBank';
import { bakeTree } from '../src/render/sprites/EntitySprites';
import { getWindmillTowerHeight } from '../src/render/sprites/FoodWorkshopSprites';
import {
  drawBuildingDamageOverlay,
  drawCarrierHandcart,
  drawUpgradeScaffoldingOverlay,
  drawWinterRoofSnowOverlay,
} from '../src/render/sprites/BuildingTierEvolution';
import { drawBuildingLiveAnimation } from '../src/render/IsoBuildingAnim';

function installMockCanvasDom(): () => void {
  const g = globalThis as unknown as { document?: unknown };
  const prevDoc = g.document;
  const grad = { addColorStop() {} };
  const makeCtx = () => ({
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
    setLineDash() {},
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
    drawImage() {},
    createLinearGradient() {
      return grad;
    },
    createRadialGradient() {
      return grad;
    },
  });
  g.document = {
    createElement(tag: string) {
      if (tag !== 'canvas') return {};
      return {
        width: 0,
        height: 0,
        getContext() {
          return makeCtx();
        },
      };
    },
  };
  return () => {
    g.document = prevDoc;
  };
}

function makeBuilding(type: BuildingType, level: BuildingLevel, extra?: Partial<BuildingInstance>): BuildingInstance {
  const def = BUILDINGS[type];
  return {
    id: `b_${type}_${level}`,
    type,
    x: 20,
    y: 20,
    width: def.width,
    height: def.height,
    isConstructed: true,
    constructionProgress: 1,
    level,
    targetWorkers: 1,
    inputBuffer: {},
    outputBuffer: {},
    reservedIn: {},
    reservedOut: {},
    productionProgress: 0.5,
    isWorking: true,
    assignedWorkerIds: ['w1'],
    statusText: '運作中',
    unreachableCooldown: 0,
    ...extra,
  };
}

describe('v4.4.0 Building 3-Tier Visual Evolution, Material-True Housing & P1 Art Polish', () => {
  it('clampBuildingLevel safely normalizes arbitrary/legacy levels to 1 | 2 | 3', () => {
    assert.equal(clampBuildingLevel(undefined), 1);
    assert.equal(clampBuildingLevel(0), 1);
    assert.equal(clampBuildingLevel(-3), 1);
    assert.equal(clampBuildingLevel(1), 1);
    assert.equal(clampBuildingLevel(2), 2);
    assert.equal(clampBuildingLevel(3), 3);
    assert.equal(clampBuildingLevel(9), 3);
  });

  it('SpriteBank lazily bakes & caches distinct 2x HD sprites for Lv.1, Lv.2, and Lv.3 across ALL upgradeable buildings', () => {
    const restore = installMockCanvasDom();
    try {
      const bank = new SpriteBank();
      const dedicated23: BuildingType[] = [
        'cottage',
        'townhouse',
        'manor_house',
        'warehouse',
        'market',
        'trading_post',
        'tavern',
        'bakery',
        'windmill',
        'blacksmith',
        'woodcutter',
        'sawmill',
        'farm',
        'quarry',
        'fisherman',
        'hunter_lodge',
        'town_hall',
        'church',
        'well',
        'stone_wall',
        'gatehouse',
        'barracks',
        'watchtower',
      ];

      // 1. All 23 dedicated structures produce distinct cached Lv.1 / Lv.2 / Lv.3 2x HD sprites
      for (const type of dedicated23) {
        const s1 = type === 'stone_wall' ? bank.getWall('stone_wall', 10, 1) : bank.getBuildingLive(type, true, 0, 1);
        const s2 = type === 'stone_wall' ? bank.getWall('stone_wall', 10, 2) : bank.getBuildingLive(type, true, 0, 2);
        const s3 = type === 'stone_wall' ? bank.getWall('stone_wall', 10, 3) : bank.getBuildingLive(type, true, 0, 3);
        assert.ok(s1 && s2 && s3, `${type} should bake across all 3 levels`);
        assert.equal(s1.scale, 2);
        assert.equal(s2.scale, 2);
        assert.equal(s3.scale, 2);
        assert.notEqual(s1, s2, `${type} Lv.2 must be distinct from Lv.1`);
        assert.notEqual(s2, s3, `${type} Lv.3 must be distinct from Lv.2`);
        // Repeat lookup hits cache (referential identity)
        const s3Again =
          type === 'stone_wall' ? bank.getWall('stone_wall', 10, 3) : bank.getBuildingLive(type, true, 0, 3);
        assert.equal(s3, s3Again, `${type} Lv.3 should be cached on repeat call`);
      }

      // 2. Every building in BUILD_MENU_ORDER behaves properly at Lv.1/2/3
      let universalCount = 0;
      for (const type of BUILD_MENU_ORDER) {
        if (type === 'road' || type === 'cobble_road') continue;
        const def = BUILDINGS[type];
        const s1 = bank.getBuilding(type, true, 0, 1);
        const s2 = bank.getBuilding(type, true, 0, 2);
        const s3 = bank.getBuilding(type, true, 0, 3);
        assert.ok(s1 && s2 && s3, `${type} missing baked sprite`);
        if (def.isDecor || type === 'palisade') {
          assert.equal(s1, s2, `non-upgradeable ${type} stays at base sprite`);
          assert.equal(s1, s3, `non-upgradeable ${type} stays at base sprite`);
        } else {
          assert.notEqual(s1, s2, `${type} Lv.2 must evolve visually`);
          assert.notEqual(s2, s3, `${type} Lv.3 must evolve visually`);
          if (!dedicated23.includes(type)) universalCount++;
        }
      }
      assert.ok(universalCount >= 45, `Expected >=45 universal tier-evolution buildings, got ${universalCount}`);
    } finally {
      restore();
    }
  });

  it('Windmill 3-tier tower heights increase monotonically and 60 FPS sails align cleanly across Lv.1-3', () => {
    assert.ok(getWindmillTowerHeight(1) < getWindmillTowerHeight(2));
    assert.ok(getWindmillTowerHeight(2) < getWindmillTowerHeight(3));
    const restore = installMockCanvasDom();
    try {
      const ctx = (document.createElement('canvas') as HTMLCanvasElement).getContext('2d')!;
      for (const lvl of [1, 2, 3] as BuildingLevel[]) {
        const mill = makeBuilding('windmill', lvl);
        assert.doesNotThrow(() => drawBuildingLiveAnimation(ctx, mill, 120, 120, 4.2, 'full', false));
      }
    } finally {
      restore();
    }
  });

  it('3-stage construction sites, 4-season trees, and P1 overlays (scaffolding/damage/winter snow/handcart) work cleanly', () => {
    const restore = installMockCanvasDom();
    try {
      const bank = new SpriteBank();
      // 3-stage construction sites across 1x1, 2x2, 3x3
      for (const dim of [1, 2, 3]) {
        const st0 = bank.getConstructionSite(dim, dim, 0);
        const st1 = bank.getConstructionSite(dim, dim, 1);
        const st2 = bank.getConstructionSite(dim, dim, 2);
        assert.equal(st0.scale, 2);
        assert.equal(st1.scale, 2);
        assert.equal(st2.scale, 2);
        assert.notEqual(st0, st1);
        assert.notEqual(st1, st2);
      }

      // Full 4-season trees + backwards-compatible boolean call
      const seasons: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
      const oakSprites = seasons.map((s) => bank.getTree(1, 100, s));
      const pineSprites = seasons.map((s) => bank.getTree(0, 100, s));
      assert.equal(new Set(oakSprites).size, 4, 'All 4 seasons should produce distinct oak sprites');
      assert.equal(new Set(pineSprites).size, 4, 'All 4 seasons should produce distinct pine sprites');
      assert.equal(bakeTree(false, 3, true).scale, 2);
      assert.equal(bakeTree(true, 3, false).scale, 2);

      // P1 visual overlays execute cleanly without throwing
      const ctx = (document.createElement('canvas') as HTMLCanvasElement).getContext('2d')!;
      const upgradingHouse = makeBuilding('townhouse', 2, { isUpgrading: true, isDamaged: true, condition: 18 });
      assert.doesNotThrow(() => drawUpgradeScaffoldingOverlay(ctx, upgradingHouse, 100, 100));
      assert.doesNotThrow(() => drawBuildingDamageOverlay(ctx, upgradingHouse, 100, 100));
      assert.doesNotThrow(() => drawWinterRoofSnowOverlay(ctx, upgradingHouse, 100, 100));
      assert.doesNotThrow(() => drawCarrierHandcart(ctx, 100, 100, 1));
      assert.doesNotThrow(() => drawCarrierHandcart(ctx, 100, 100, -1));
    } finally {
      restore();
    }
  });
});
