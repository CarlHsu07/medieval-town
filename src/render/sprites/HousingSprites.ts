import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawHdBox,
  drawHdChimney,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawPennantBanner,
  drawWoodPile,
  poly,
  pt,
} from './ArchitecturalForms';

function drawHdFlowerBox(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  elev: number
): void {
  const [x, y] = pt(ax, ay, gx, gy, elev);
  ctx.save();
  ctx.fillStyle = '#6c3e1b';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.65;
  ctx.fillRect(x - 4.2, y - 1, 8.4, 2.8);
  ctx.strokeRect(x - 4.2, y - 1, 8.4, 2.8);
  ctx.fillStyle = '#2f7a38';
  ctx.fillRect(x - 3.6, y - 2.6, 7.2, 2);
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(x - 2, y - 2.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(x + 1.8, y - 2.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function bakeCottage(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;

  drawHdGroundPad(ctx, ax, ay, 1, 1, '#9c8c64', '#7b6c4a');

  // Stone foundation plinth + cozy Tudor half-timber walls + steep thatched roof
  drawHdBox(ctx, ax, ay, 0.14, 0.16, 0.7, 0.66, 0, 5.5, 'stone');
  drawHdBox(ctx, ax, ay, 0.14, 0.16, 0.7, 0.66, 5.5, 12.5, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.16, 0.7, 0.66, 18, 13, 'thatch', 'timber', 'x');
  drawHdChimney(ctx, ax, ay, 0.24, 0.24, 26, 9, false, false);

  // Warm lit mullioned window with flower box + arched oak cottage door
  drawHdWindow(ctx, ax, ay, 0.42, 0.82, 8.5, 6, 6.5, 'left', true);
  drawHdFlowerBox(ctx, ax, ay, 0.42, 0.83, 7.2);
  drawHdDoor(ctx, ax, ay, 0.84, 0.56, 0, 6.5, 10.5, 'right', true);

  // Small stacked firewood logs beside stoop
  const [wx, wy] = pt(ax, ay, 0.24, 0.88, 0);
  drawWoodPile(ctx, wx, wy, false);

  return hd.finish();
}

export function bakeTownhouse(): BakedSprite {
  const hd = makeHdCanvas(156, 148, 78, 72);
  const { ctx, ax, ay } = hd;

  drawHdGroundPad(ctx, ax, ay, 2, 2, '#9e906c', '#7c6f50');

  // Sturdy stone lower story + overhanging Tudor half-timber second story + terracotta shingle roof
  drawHdBox(ctx, ax, ay, 0.2, 0.22, 1.52, 1.4, 0, 9, 'stone');
  drawHdBox(ctx, ax, ay, 0.18, 0.2, 1.56, 1.44, 9, 16, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.18, 0.2, 1.56, 1.44, 25, 18, 'orange', 'timber', 'x');

  // Stone hearth chimney on roof ridge
  drawHdChimney(ctx, ax, ay, 0.56, 0.46, 36, 12, true, false);

  // Upper glowing mullioned windows with colorful flower boxes
  drawHdWindow(ctx, ax, ay, 0.56, 1.64, 14, 7.5, 7.5, 'left', true);
  drawHdFlowerBox(ctx, ax, ay, 0.56, 1.66, 12.6);
  drawHdWindow(ctx, ax, ay, 1.2, 1.64, 14, 7.5, 7.5, 'left', true);
  drawHdFlowerBox(ctx, ax, ay, 1.2, 1.66, 12.6);

  // Ground-floor arched oak front door with stone stoop + rainwater oak barrel
  drawHdDoor(ctx, ax, ay, 0.88, 1.62, 0, 8.5, 12.5, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 1.74, 0.94, 13, 6.5, 7, 'right', true);

  const [bx, by] = pt(ax, ay, 1.76, 1.52, 0);
  drawBarrelCluster(ctx, bx, by, 1);

  return hd.finish();
}

export function bakeManorHouse(): BakedSprite {
  const hd = makeHdCanvas(216, 198, 108, 92);
  const { ctx, ax, ay } = hd;

  // Noble cobblestone manor courtyard pad
  drawHdGroundPad(ctx, ax, ay, 3, 3, '#cfc5b0', '#aba08b', undefined, true);

  // Low stone garden balustrade walls framing courtyard
  drawHdBox(ctx, ax, ay, 0.14, 2.54, 1.32, 0.22, 0, 5.5, 'stone');
  drawHdBox(ctx, ax, ay, 2.54, 0.18, 0.22, 1.06, 0, 5.5, 'stone');

  // Ornamental turquoise stone garden water basin in front courtyard
  drawHdBox(ctx, ax, ay, 0.42, 1.72, 0.86, 0.68, 0, 4, 'stone', '#38bdf8');
  const [px, py] = pt(ax, ay, 0.85, 2.06, 4.5);
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px - 7, py);
  ctx.lineTo(px + 2, py);
  ctx.moveTo(px - 2, py + 2.5);
  ctx.lineTo(px + 6, py + 2.5);
  ctx.stroke();

  // Grand main estate wing (dressed stone first floor + Tudor upper floor + royal slate-blue roof)
  drawHdBox(ctx, ax, ay, 0.2, 0.18, 2.14, 1.24, 0, 12, 'stone');
  drawHdBox(ctx, ax, ay, 0.18, 0.16, 2.18, 1.28, 12, 20, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.18, 0.16, 2.18, 1.28, 32, 20, 'blue', 'timber', 'x');

  // Protruding stately east manor wing
  drawHdBox(ctx, ax, ay, 1.54, 1.14, 1.14, 1.44, 0, 10, 'stone');
  drawHdBox(ctx, ax, ay, 1.52, 1.12, 1.18, 1.48, 10, 18, 'timber');
  drawHdGableRoof(ctx, ax, ay, 1.52, 1.12, 1.18, 1.48, 28, 16, 'blue', 'timber', 'y');

  // Twin tall manor chimneys + noble navy-and-gold heraldic banner!
  drawHdChimney(ctx, ax, ay, 0.56, 0.42, 44, 14, true, false);
  drawHdChimney(ctx, ax, ay, 1.96, 1.44, 38, 12, true, false);
  const [fx, fy] = pt(ax, ay, 1.28, 0.8, 52);
  drawPennantBanner(ctx, fx, fy, 16, '#1d4ed8', '#facc15');

  // Glowing gothic estate windows with flower boxes
  for (const [wx, wy, wz] of [
    [0.54, 1.44, 17],
    [1.1, 1.44, 17],
    [1.82, 2.6, 14],
    [2.38, 2.6, 14],
  ] as [number, number, number][]) {
    drawHdWindow(ctx, ax, ay, wx, wy, wz, 7.5, 8.5, 'left', true, true);
    drawHdFlowerBox(ctx, ax, ay, wx, wy + 0.02, wz - 1.4);
  }
  drawHdWindow(ctx, ax, ay, 2.7, 1.85, 14, 7, 8, 'right', true, true);

  // Grand arched oak manor entrance door + stone steps
  drawHdDoor(ctx, ax, ay, 2.1, 2.58, 0, 10.5, 14.5, 'left', true, true);

  return hd.finish();
}

export function bakeConstructionSite(w: number, h: number): BakedSprite {
  const isHuge = w >= 3 || h >= 3;
  const isLarge = w > 1 || h > 1;
  const hd = makeHdCanvas(
    isHuge ? 216 : isLarge ? 152 : 92,
    isHuge ? 190 : isLarge ? 136 : 86,
    isHuge ? 108 : isLarge ? 76 : 46,
    isHuge ? 88 : isLarge ? 64 : 46
  );
  const { ctx, ax, ay } = hd;

  // Excavated earth foundation pad
  drawHdGroundPad(ctx, ax, ay, w, h, '#99774b', '#7a5d38');

  // Partial dressed-stone foundation wall courses
  drawHdBox(ctx, ax, ay, 0.22, 0.22, w - 0.44, h - 0.44, 0, isLarge ? 6.5 : 4.5, 'stone', '#aba293');

  // Corner timber scaffolding poles + diagonal bracing + horizontal catwalks
  const corners = [
    pt(ax, ay, 0.14, 0.14, 0),
    pt(ax, ay, w - 0.14, 0.14, 0),
    pt(ax, ay, w - 0.14, h - 0.14, 0),
    pt(ax, ay, 0.14, h - 0.14, 0),
  ];
  const postH = isHuge ? 24 : isLarge ? 19 : 14;
  ctx.save();
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (const c of corners) {
    ctx.beginPath();
    ctx.moveTo(c[0], c[1]);
    ctx.lineTo(c[0], c[1] - postH);
    ctx.stroke();
  }
  // Horizontal scaffolding planks & rope lashings
  ctx.strokeStyle = '#c89558';
  ctx.lineWidth = 2;
  const barY = postH * 0.64;
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1] - barY);
  ctx.lineTo(corners[1][0], corners[1][1] - barY);
  ctx.lineTo(corners[2][0], corners[2][1] - barY);
  ctx.moveTo(corners[0][0], corners[0][1] - barY);
  ctx.lineTo(corners[3][0], corners[3][1] - barY);
  ctx.stroke();
  // Diagonal brace
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1] - 2);
  ctx.lineTo(corners[1][0], corners[1][1] - barY);
  ctx.stroke();

  // Stacked golden timber planks inside site
  const [px, py] = pt(ax, ay, w * 0.56, h * 0.62, isLarge ? 6.5 : 4.5);
  drawWoodPile(ctx, px, py, true);

  // Small pile of cut stone blocks
  if (isLarge) {
    const [sx, sy] = pt(ax, ay, w * 0.34, h * 0.44, 6.5);
    poly(ctx, [
      [sx - 6, sy],
      [sx + 4, sy - 4],
      [sx + 8, sy + 1],
      [sx - 2, sy + 4],
    ]);
    ctx.fillStyle = '#c8bfb0';
    ctx.fill();
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  ctx.restore();

  return hd.finish();
}
