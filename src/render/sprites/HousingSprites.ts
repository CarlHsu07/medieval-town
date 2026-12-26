import {
  BakedSprite,
  makeCanvas,
  isoPt,
  drawPixelIsoBox,
  drawPixelGableRoof,
  drawGroundPad,
  drawPixelWindow,
  drawPixelDoor,
  drawPixelChimney,
  drawBannerFlag,
  drawFlowerBox,
} from './SpritePrimitives';

export function bakeCottage(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;

  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(92,76,50,0.48)', 'rgba(72,58,36,0.38)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 0.68, 0.66, 0, 5, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 0.68, 0.66, 5, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.13, 0.15, 0.74, 0.72, 16, 12, 'thatch', 'timber');

  const ch = isoPt(ax, ay, 0.34, 0.34, 24);
  drawPixelChimney(ctx, ch[0], ch[1], 9);

  const w1 = isoPt(ax, ay, 0.42, 0.86, 8);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  drawFlowerBox(ctx, w1[0] - 2, w1[1] + 3);

  const door = isoPt(ax, ay, 0.78, 0.64, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 8, 4, 8);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTownhouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(84,70,48,0.45)', 'rgba(66,54,36,0.35)');
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.24, 1.54, 1.48, 0, 7, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.24, 1.54, 1.48, 7, 15, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.2, 0.22, 1.58, 1.52, 21, 18, 'shingle_orange', 'timber');

  const ch = isoPt(ax, ay, 0.7, 0.65, 31);
  drawPixelChimney(ctx, ch[0], ch[1], 13);

  const w1 = isoPt(ax, ay, 0.62, 1.72, 12);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  drawFlowerBox(ctx, w1[0] - 2, w1[1] + 3);
  const w2 = isoPt(ax, ay, 1.15, 1.72, 12);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 3, true);
  drawFlowerBox(ctx, w2[0] - 2, w2[1] + 3);

  const door = isoPt(ax, ay, 1.45, 1.25, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 10, 5, 9);

  // Small wooden garden barrel beside front porch
  const br = isoPt(ax, ay, 1.76, 1.55, 0);
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(br[0] - 3, br[1] - 5, 6, 5);
  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(br[0] - 2, br[1] - 4, 4, 3);
  ctx.fillStyle = '#475569';
  ctx.fillRect(br[0] - 2, br[1] - 3, 4, 1);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeManorHouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;

  // Noble stone courtyard pad
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(116,104,88,0.58)', 'rgba(88,78,64,0.45)');

  // Courtyard low stone balustrade & hedges
  drawPixelIsoBox(ctx, ax, ay, 0.14, 2.52, 1.35, 0.24, 0, 5, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 2.52, 0.18, 0.24, 1.12, 0, 5, 'stone');

  // Courtyard decorative stone water basin
  const pool = isoPt(ax, ay, 0.85, 2.05, 0);
  ctx.fillStyle = '#5c544b';
  ctx.fillRect(pool[0] - 8, pool[1] - 3, 16, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(pool[0] - 6, pool[1] - 2, 12, 4);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(pool[0] - 2, pool[1] - 1, 4, 1);

  // Grand main estate wing (stone base + upper Tudor timber + slate-blue roof)
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.2, 2.15, 1.28, 0, 10, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.2, 2.15, 1.28, 10, 22, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.18, 0.16, 2.23, 1.36, 31, 20, 'shingle_blue', 'timber');

  // Protruding stately east wing
  drawPixelIsoBox(ctx, ax, ay, 1.56, 1.15, 1.16, 1.46, 0, 8, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 1.56, 1.15, 1.16, 1.46, 8, 18, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 1.52, 1.12, 1.24, 1.52, 25, 16, 'shingle_blue', 'timber');

  // Dual Manor Chimneys + Noble Heraldic Banner
  const ch1 = isoPt(ax, ay, 0.68, 0.55, 42);
  drawPixelChimney(ctx, ch1[0], ch1[1], 14);
  const ch2 = isoPt(ax, ay, 2.08, 1.55, 34);
  drawPixelChimney(ctx, ch2[0], ch2[1], 12);
  const flagPt = isoPt(ax, ay, 1.25, 0.85, 50);
  drawBannerFlag(ctx, flagPt[0], flagPt[1], 14, '#1d4ed8', '#facc15');

  // Glowing estate windows + flower boxes
  for (const [wx, wy, wz] of [
    [0.58, 1.5, 14],
    [1.12, 1.5, 14],
    [1.92, 2.62, 11],
    [2.36, 2.62, 11],
    [2.72, 1.85, 12],
  ] as const) {
    const pt = isoPt(ax, ay, wx, wy, wz);
    drawPixelWindow(ctx, pt[0] - 2, pt[1] - 3, true);
    drawFlowerBox(ctx, pt[0] - 2, pt[1] + 3);
  }

  // Grand Manor Front Door
  const door = isoPt(ax, ay, 2.15, 2.62, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 11, 6, 11);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeConstructionSite(w: number, h: number): BakedSprite {
  const isHuge = w >= 3 || h >= 3;
  const isLarge = w > 1 || h > 1;
  const { canvas, ctx } = makeCanvas(isHuge ? 212 : isLarge ? 136 : 76, isHuge ? 180 : isLarge ? 124 : 76);
  const ax = isHuge ? 106 : isLarge ? 68 : 38;
  const ay = isHuge ? 78 : isLarge ? 58 : 38;

  // Excavated dirt construction pad
  drawGroundPad(ctx, ax, ay, w, h, '#8c6b43', '#755734');

  // Corner wooden stakes + scaffolding frame
  const corners = [
    isoPt(ax, ay, 0.15, 0.15, 0),
    isoPt(ax, ay, w - 0.15, 0.15, 0),
    isoPt(ax, ay, w - 0.15, h - 0.15, 0),
    isoPt(ax, ay, 0.15, h - 0.15, 0),
  ];
  const postH = isLarge ? 18 : 13;
  for (const c of corners) {
    ctx.fillStyle = '#3b2412';
    ctx.fillRect(c[0] - 2, c[1] - postH, 4, postH);
    ctx.fillStyle = '#a8743a';
    ctx.fillRect(c[0] - 1, c[1] - postH + 1, 2, postH - 2);
  }

  // Horizontal wooden scaffolding planks connecting back & side poles
  ctx.strokeStyle = '#c4935a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1] - Math.round(postH * 0.65));
  ctx.lineTo(corners[1][0], corners[1][1] - Math.round(postH * 0.65));
  ctx.lineTo(corners[2][0], corners[2][1] - Math.round(postH * 0.65));
  ctx.moveTo(corners[0][0], corners[0][1] - Math.round(postH * 0.65));
  ctx.lineTo(corners[3][0], corners[3][1] - Math.round(postH * 0.65));
  ctx.stroke();

  // Partial stone foundation blocks & timber pile in center
  drawPixelIsoBox(ctx, ax, ay, 0.25, 0.25, w - 0.5, h - 0.5, 0, isLarge ? 6 : 4, 'stone', '#a89f91');
  const pile = isoPt(ax, ay, w * 0.62, h * 0.68, isLarge ? 6 : 4);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(pile[0] - 7, pile[1] - 4, 14, 4);
  ctx.fillStyle = '#e5c185';
  ctx.fillRect(pile[0] - 6, pile[1] - 3, 12, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}
