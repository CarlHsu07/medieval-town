import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  gridCenterToWorld,
  resolvePlacementAnchor,
  worldToGrid,
} from '../src/world/IsoMath';
import { Camera2D } from '../src/render/Camera2D';
import { BUILD_UI_CATEGORIES, RESOURCE_LIST, RESOURCES } from '../src/simulation/ResourceDef';
import { BUILD_CAT_SVGS, SVG_HOME_CREST } from '../src/data/uiIcons';

describe('v4.0.0 Art Assets, Precision Placement & Smooth Camera Controls', () => {
  it('resolves placement anchors identically for 1x1, 2x2, and 3x3 footprints without hover/click drift', () => {
    const mapSize = 96;
    const centerTile = { x: 40, y: 35 };
    const w = gridCenterToWorld(centerTile.x, centerTile.y);

    // 1x1 lands strictly on clicked tile
    const a1 = resolvePlacementAnchor(w.x, w.y, 1, 1, mapSize);
    assert.deepEqual(a1, centerTile);
    assert.deepEqual(worldToGrid(w.x, w.y), centerTile);

    // 2x2 always contains the clicked tile within [ax, ax+1] x [ay, ay+1]
    const a2 = resolvePlacementAnchor(w.x, w.y, 2, 2, mapSize);
    assert.ok(centerTile.x >= a2.x && centerTile.x <= a2.x + 1);
    assert.ok(centerTile.y >= a2.y && centerTile.y <= a2.y + 1);

    // 3x3 centers directly on the clicked tile (ax + 1 === centerTile.x)
    const a3 = resolvePlacementAnchor(w.x, w.y, 3, 3, mapSize);
    assert.equal(a3.x + 1, centerTile.x);
    assert.equal(a3.y + 1, centerTile.y);

    // Boundary clamping never escapes [0, mapSize - width]
    const edgeTL = gridCenterToWorld(-5, -5);
    assert.deepEqual(resolvePlacementAnchor(edgeTL.x, edgeTL.y, 3, 3, mapSize), { x: 0, y: 0 });
    const edgeBR = gridCenterToWorld(200, 200);
    assert.deepEqual(resolvePlacementAnchor(edgeBR.x, edgeBR.y, 3, 3, mapSize), {
      x: mapSize - 3,
      y: mapSize - 3,
    });
  });

  it('interpolates smooth zoom and exponential inertia decay cleanly in Camera2D', () => {
    const cam = new Camera2D();
    cam.resize(1280, 720);
    cam.setMapSize(128);
    cam.centerOnGrid(64, 64, 1.0);

    // Smooth zoom gradually approaches target zoom without snapping in one frame
    cam.zoomAtSmooth(640, 360, 1.5);
    cam.updateInertia(0.016);
    assert.ok(cam.zoom > 1.02 && cam.zoom < 1.49, `expected intermediate zoom, got ${cam.zoom}`);
    for (let i = 0; i < 40; i++) cam.updateInertia(0.016);
    assert.ok(Math.abs(cam.zoom - 1.5) < 0.01, `expected converged zoom ~1.5, got ${cam.zoom}`);

    // Inertia coasts and smoothly settles to 0; NaN velocity is rejected safely
    const xBefore = cam.offsetX;
    cam.setVelocity(600, -300);
    cam.updateInertia(0.05);
    assert.ok(cam.offsetX > xBefore);
    for (let i = 0; i < 60; i++) cam.updateInertia(0.05);
    const xAfterStop = cam.offsetX;
    cam.updateInertia(0.05);
    assert.equal(cam.offsetX, xAfterStop);

    cam.setVelocity(Number.NaN, Number.POSITIVE_INFINITY);
    cam.updateInertia(0.016);
    assert.ok(Number.isFinite(cam.offsetX) && Number.isFinite(cam.offsetY));
  });

  it('provides handcrafted medieval SVG icons for all 47 resources, all 9 build categories, and home crest', () => {
    assert.equal(RESOURCE_LIST.length, 47);
    for (const r of RESOURCE_LIST) {
      const html = RESOURCES[r].htmlIcon;
      assert.ok(
        html.trim().startsWith('<svg') && html.includes('</svg>'),
        `Resource "${r}" htmlIcon must be a custom SVG, got: ${html}`
      );
    }

    assert.equal(BUILD_UI_CATEGORIES.length, 9);
    for (const cat of BUILD_UI_CATEGORIES) {
      const svg = BUILD_CAT_SVGS[cat.id];
      assert.ok(
        svg && svg.trim().startsWith('<svg'),
        `Build category "${cat.id}" missing handcrafted SVG icon`
      );
    }

    assert.ok(SVG_HOME_CREST.includes('<svg') && SVG_HOME_CREST.includes('</svg>'));
  });
});
