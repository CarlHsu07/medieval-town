import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBakedSprite,
  makeHdCanvas,
  shadeHex,
  textureColor,
  TextureKind,
} from '../src/render/sprites/SpritePrimitives';
import * as GatherSprites from '../src/render/sprites/GatherSprites';
import * as IndustrySprites from '../src/render/sprites/IndustrySprites';
import * as CivicSprites from '../src/render/sprites/CivicSprites';

describe('v4.1.0 2x HD Building Art Redesign & Barrel Integrity', () => {
  it('supports new medieval masonry/roof texture kinds in textureColor and shadeHex', () => {
    const newKinds: TextureKind[] = ['brick', 'plaster_white', 'slate_dark', 'copper_roof'];
    for (const kind of newKinds) {
      for (const shade of ['light', 'mid', 'dark'] as const) {
        const col = textureColor(kind, 7, 11, shade);
        assert.match(col, /^#[0-9a-f]{6}$/i, `Invalid color for ${kind}/${shade}: ${col}`);
      }
    }
    assert.equal(shadeHex('#804020', 0.5), '#402010');
  });

  it('scales 2x HD BakedSprites cleanly in drawBakedSprite and constructs 2x canvases in makeHdCanvas', () => {
    const calls: unknown[][] = [];
    let scaleCalled: [number, number] | null = null;
    const mockCtx = {
      imageSmoothingEnabled: false,
      scale(sx: number, sy: number) {
        scaleCalled = [sx, sy];
      },
      drawImage(...args: unknown[]) {
        calls.push(args);
      },
    };
    const origDocument = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement() {
        return {
          width: 0,
          height: 0,
          getContext() {
            return mockCtx;
          },
        };
      },
    };

    try {
      const hd = makeHdCanvas(156, 148, 78, 72);
      const sprite = hd.finish();
      assert.equal(sprite.scale, 2);
      assert.equal(sprite.canvas.width, 312);
      assert.equal(sprite.canvas.height, 296);
      assert.equal(sprite.anchorX, 156);
      assert.equal(sprite.anchorY, 144);
      assert.deepEqual(scaleCalled, [2, 2]);

      const drawCtx = {
        imageSmoothingEnabled: false,
        drawImage(...args: unknown[]) {
          calls.push(args);
        },
      };
      drawBakedSprite(drawCtx as unknown as CanvasRenderingContext2D, sprite, 200, 180);
      assert.equal(calls.length, 1);
      // 200 - 156/2 = 122, 180 - 144/2 = 108, w = 156, h = 148
      assert.deepEqual(calls[0].slice(1), [122, 108, 156, 148]);
      assert.equal(drawCtx.imageSmoothingEnabled, false);

      const legacySprite = {
        canvas: sprite.canvas,
        anchorX: 40,
        anchorY: 50,
      };
      drawBakedSprite(drawCtx as unknown as CanvasRenderingContext2D, legacySprite, 200, 180);
      assert.equal(calls.length, 2);
      assert.deepEqual(calls[1].slice(1), [160, 130]);
    } finally {
      (globalThis as { document?: unknown }).document = origDocument;
    }
  });

  it('preserves all 60 redesigned building baker exports across Gather, Industry, and Civic barrels', () => {
    const gatherFns = Object.keys(GatherSprites).filter((k) => k.startsWith('bake'));
    const industryFns = Object.keys(IndustrySprites).filter((k) => k.startsWith('bake'));
    const civicFns = Object.keys(CivicSprites).filter((k) => k.startsWith('bake'));

    assert.equal(gatherFns.length, 16, `Expected 16 GatherSprites, got ${gatherFns.length}`);
    assert.equal(industryFns.length, 23, `Expected 23 IndustrySprites, got ${industryFns.length}`);
    assert.equal(civicFns.length, 21, `Expected 21 CivicSprites, got ${civicFns.length}`);

    for (const k of gatherFns) {
      assert.equal(typeof (GatherSprites as Record<string, unknown>)[k], 'function');
    }
    for (const k of industryFns) {
      assert.equal(typeof (IndustrySprites as Record<string, unknown>)[k], 'function');
    }
    for (const k of civicFns) {
      assert.equal(typeof (CivicSprites as Record<string, unknown>)[k], 'function');
    }
  });
});
