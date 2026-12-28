import { BuildingLevel } from '../../core/types';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawConicalTower,
  drawCrateStack,
  drawEarthMoundCellar,
  drawGuildSign,
  drawHdBox,
  drawHdChimney,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawHoistGable,
  drawPennantBanner,
  drawSackPile,
  drawSpokedWheel,
  drawSteppedGableRoof,
  drawStripedAwning,
  poly,
  pt,
} from './ArchitecturalForms';

export function bakeWarehouse(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(162, 166, 81, 86);
  const { ctx, ax, ay } = hd;

  if (level === 1) {
    // Lv.1 (cost: plank 20): Humble pioneer timber-plank barn warehouse on dirt pad
    drawHdGroundPad(ctx, ax, ay, 2, 2, '#9b8864', '#7a6949');
    drawHdBox(ctx, ax, ay, 0.18, 0.18, 1.28, 0.98, 0, 17, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.18, 0.18, 1.28, 0.98, 17, 13, 'brown', 'wood', 'x');
    drawHdDoor(ctx, ax, ay, 0.76, 1.16, 0, 12, 11.5, 'left', false, false);
    const [c1x, c1y] = pt(ax, ay, 0.5, 1.54, 0);
    drawCrateStack(ctx, c1x, c1y, 2);
    const [b1x, b1y] = pt(ax, ay, 1.14, 1.56, 0);
    drawBarrelCluster(ctx, b1x, b1y, 2);
    return hd.finish();
  }

  drawHdGroundPad(ctx, ax, ay, 2, 2, level === 3 ? '#c6bba5' : '#b9aa90', level === 3 ? '#a0957f' : '#96876f', undefined, true);

  if (level === 2) {
    // Lv.2: Stone lower story + half-timber loft + cargo hoist crane
    drawHdBox(ctx, ax, ay, 0.14, 0.14, 1.32, 1.02, 0, 14, 'stone');
    drawHdBox(ctx, ax, ay, 0.14, 0.14, 1.32, 1.02, 14, 13, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 1.32, 1.02, 27, 16, 'brown', 'timber', 'x');
    drawHdDoor(ctx, ax, ay, 0.72, 1.16, 0, 14, 13, 'left', false, true);
    drawHoistGable(ctx, ax, ay, 1.46, 0.65, 36, 'crate');
  } else {
    // Lv.3: Grand merchant brick-and-stone depot with slate roof, loft dormer & guild banner
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 1.38, 1.06, 0, 16, 'stone');
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 1.38, 1.06, 16, 15, 'brick');
    drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 1.38, 1.06, 31, 18, 'slate', 'brick', 'x');
    drawHdDoor(ctx, ax, ay, 0.72, 1.18, 0, 15, 14, 'left', true, true);
    drawHdWindow(ctx, ax, ay, 0.42, 1.18, 19, 6.5, 6.5, 'left', true);
    drawHdWindow(ctx, ax, ay, 1.12, 1.18, 19, 6.5, 6.5, 'left', true);
    drawHoistGable(ctx, ax, ay, 1.5, 0.65, 41, 'crate');
    const [fx, fy] = pt(ax, ay, 0.8, 0.65, 49);
    drawPennantBanner(ctx, fx, fy, 13, '#b91c1c', '#facc15');
  }

  const [c1x, c1y] = pt(ax, ay, 0.48, 1.54, 0);
  drawCrateStack(ctx, c1x, c1y, 3);
  const [b1x, b1y] = pt(ax, ay, 1.12, 1.56, 0);
  drawBarrelCluster(ctx, b1x, b1y, 3);
  const [s1x, s1y] = pt(ax, ay, 1.62, 1.24, 0);
  drawSackPile(ctx, s1x, s1y, level === 3 ? 3 : 2);

  return hd.finish();
}

export function bakeGranary(): BakedSprite {
  const hd = makeHdCanvas(156, 162, 78, 86);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c8b689', '#a49266', undefined, true);

  // Elevated stone-pillared grain storage wing
  drawHdBox(ctx, ax, ay, 0.16, 0.3, 1.06, 0.88, 0, 6, 'dark_stone');
  drawHdBox(ctx, ax, ay, 0.16, 0.3, 1.06, 0.88, 6, 17, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.16, 0.3, 1.06, 0.88, 23, 13, 'thatch', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.66, 1.18, 6, 8.5, 11.5, 'left', true);

  // Unmistakable tall cylindrical stone grain silo tower on right!
  drawConicalTower(ctx, ax, ay, 1.44, 0.64, 0, 17, 34, 17, 'stone', 'red');

  // Hoist pulley dangling a burlap grain sack
  drawHoistGable(ctx, ax, ay, 1.22, 0.74, 30, 'sack');

  // Plump wheat & grain sacks stacked at entrance
  const [s1x, s1y] = pt(ax, ay, 0.54, 1.56, 0);
  drawSackPile(ctx, s1x, s1y, 3, '#e8cf91');
  const [s2x, s2y] = pt(ax, ay, 1.28, 1.48, 0);
  drawSackPile(ctx, s2x, s2y, 3, '#d8bc78');

  return hd.finish();
}

export function bakeCellar(): BakedSprite {
  const hd = makeHdCanvas(156, 144, 78, 68);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#8fa666', '#6e844a');

  // Unmistakable grass-covered arched earthen mound root cellar + sunken stone steps + iron-banded door!
  drawEarthMoundCellar(ctx, ax, ay, 0.16, 0.12, 1.62, 1.56);

  // Wine & pickle barrels flanking the cellar entrance steps
  const [b1x, b1y] = pt(ax, ay, 0.34, 1.48, 0);
  drawBarrelCluster(ctx, b1x, b1y, 2);
  const [b2x, b2y] = pt(ax, ay, 1.54, 1.32, 0);
  drawBarrelCluster(ctx, b2x, b2y, 3);

  return hd.finish();
}

export function bakeTreasuryVault(): BakedSprite {
  const hd = makeHdCanvas(156, 152, 78, 76);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#918d86', '#6e6a64', undefined, true);

  // Fortress-like windowless dark-granite vault keep with thick plinth & crenellated roof!
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 1.42, 1.32, 0, 7, 'dark_stone');
  drawHdBox(ctx, ax, ay, 0.22, 0.22, 1.26, 1.16, 7, 25, 'dark_stone', '#565452');
  // Four heavy corner stone turrets / battlements on top parapet
  drawHdBox(ctx, ax, ay, 0.2, 0.2, 0.24, 0.24, 32, 7, 'stone');
  drawHdBox(ctx, ax, ay, 1.26, 0.2, 0.24, 0.24, 32, 7, 'stone');
  drawHdBox(ctx, ax, ay, 0.2, 1.16, 0.24, 0.24, 32, 7, 'stone');
  drawHdBox(ctx, ax, ay, 1.26, 1.16, 0.24, 0.24, 32, 7, 'stone');
  // Golden domed vault cupola in center of roof
  const [tx, ty] = pt(ax, ay, 0.85, 0.8, 32);
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(tx, ty, 11, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Heavy iron portcullis vault doorway on sunlit front-left face
  const [dx, dy] = pt(ax, ay, 0.85, 1.38, 7);
  ctx.save();
  ctx.translate(dx, dy);
  ctx.transform(1, 0.25, 0, 1, 0, 0);
  ctx.fillStyle = '#1e242b';
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -10, 8, Math.PI, 0);
  ctx.lineTo(8, 2);
  ctx.lineTo(-8, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Iron portcullis grid bars
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1;
  for (const bx of [-4.5, 0, 4.5]) {
    ctx.beginPath();
    ctx.moveTo(bx, -16);
    ctx.lineTo(bx, 2);
    ctx.stroke();
  }
  for (const by of [-10, -4]) {
    ctx.beginPath();
    ctx.moveTo(-7.5, by);
    ctx.lineTo(7.5, by);
    ctx.stroke();
  }
  ctx.restore();

  // Twin glowing iron braziers guarding the vault entrance
  for (const [gx, gy] of [[0.42, 1.56], [1.34, 1.56]] as [number, number][]) {
    const [bx, by] = pt(ax, ay, gx, gy, 0);
    ctx.fillStyle = '#2d333b';
    ctx.fillRect(bx - 2.5, by - 9, 5, 10);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(bx, by - 10.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(bx, by - 11, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  return hd.finish();
}

export function bakeExchequer(): BakedSprite {
  const hd = makeHdCanvas(156, 156, 78, 80);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#cbc1ae', '#a79c89', undefined, true);

  // Grand Flemish stepped-gable royal treasury & banking hall!
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.32, 1.06, 0, 12, 'stone');
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.32, 1.06, 12, 16, 'brick');
  drawSteppedGableRoof(ctx, ax, ay, 0.16, 0.16, 1.32, 1.06, 28, 17, 'blue', 'brick');

  // Grand arched royal doors & glowing tall arched windows
  drawHdDoor(ctx, ax, ay, 0.64, 1.22, 0, 10, 14, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 1.12, 1.22, 14, 7, 9, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 0.36, 1.22, 14, 7, 9, 'left', true, true);

  // Twin royal navy-and-gold banners + hanging golden balance scales guild sign!
  const [f1x, f1y] = pt(ax, ay, 0.24, 1.26, 12);
  drawPennantBanner(ctx, f1x, f1y, 16, '#1e3a8a', '#facc15');
  const [f2x, f2y] = pt(ax, ay, 1.44, 1.22, 12);
  drawPennantBanner(ctx, f2x, f2y, 16, '#1e3a8a', '#facc15');

  const [gx, gy] = pt(ax, ay, 0.85, 1.46, 15);
  drawGuildSign(ctx, gx, gy, '#1e3a8a', 'scales');

  return hd.finish();
}

export function bakeMarket(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(160, 152, 80, 74);
  const { ctx, ax, ay } = hd;
  const isCobble = level >= 2;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    isCobble ? '#d1c5ad' : '#b2a17f',
    isCobble ? '#aea28a' : '#8f7f5f',
    undefined,
    isCobble
  );

  // Lv.1: 2 stalls | Lv.2: 3 colorful stalls | Lv.3: 4 grand guild stalls + royal banner
  const allStalls: [number, number, string, string, string[]][] = [
    [0.16, 0.16, '#dc2626', '#fffbeb', ['#ef4444', '#f97316', '#22c55e']],
    [1.04, 0.16, '#1d4ed8', '#facc15', ['#3b82f6', '#a855f7', '#ec4899']],
    [0.18, 1.06, '#15803d', '#faf3e3', ['#eab308', '#d97706', '#f5efe0']],
    [1.06, 1.06, '#7e22ce', '#fde047', ['#f59e0b', '#e2e8f0', '#ec4899']],
  ];
  const stalls = level === 1 ? allStalls.slice(0, 2) : level === 2 ? allStalls.slice(0, 3) : allStalls;
  for (const [gx, gy, c1, c2, goods] of stalls) {
    drawHdBox(ctx, ax, ay, gx, gy, 0.72, 0.56, 0, 7, 'wood');
    for (let i = 0; i < 3; i++) {
      const [wx, wy] = pt(ax, ay, gx + 0.18 + i * 0.2, gy + 0.28, 7.5);
      ctx.fillStyle = goods[i];
      ctx.strokeStyle = '#23150b';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.arc(wx, wy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = '#5c381a';
    ctx.lineWidth = 1.6;
    for (const [px, py] of [
      [gx, gy],
      [gx + 0.72, gy],
      [gx, gy + 0.56],
      [gx + 0.72, gy + 0.56],
    ] as [number, number][]) {
      const [x, y] = pt(ax, ay, px, py, 7);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 10);
      ctx.stroke();
    }
    drawStripedAwning(ctx, ax, ay, gx - 0.04, gy - 0.02, 0.8, 15, 0.62, c1, c2, 'left');
  }

  if (level <= 2) {
    const [bx, by] = pt(ax, ay, 1.38, 1.38, 0);
    drawCrateStack(ctx, bx, by, level === 1 ? 1 : 2);
  }
  if (level >= 2) {
    const [lx, ly] = pt(ax, ay, 1.0, 1.0, 0);
    ctx.strokeStyle = '#2b3038';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx, ly + 2);
    ctx.lineTo(lx, ly - (level === 3 ? 22 : 17));
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(lx, ly - (level === 3 ? 23.5 : 18.5), 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (level === 3) {
      drawPennantBanner(ctx, lx, ly - 24, 11, '#b91c1c', '#facc15');
    }
  }

  return hd.finish();
}

export function bakeTradingPost(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(160, 160, 80, 82);
  const { ctx, ax, ay } = hd;
  const isCobble = level >= 2;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    isCobble ? '#c5b494' : '#a69370',
    isCobble ? '#a08e6e' : '#857354',
    undefined,
    isCobble
  );

  // Dispatch office grows from wood shed (Lv.1) -> Tudor blue-roof office (Lv.2) -> 2-story stone/Tudor grand trade hall (Lv.3)
  if (level === 1) {
    drawHdBox(ctx, ax, ay, 0.16, 0.16, 0.94, 0.8, 0, 16, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.16, 0.16, 0.94, 0.8, 16, 12, 'brown', 'wood', 'x');
    drawHdDoor(ctx, ax, ay, 0.56, 0.96, 0, 8, 11, 'left', false);
  } else if (level === 2) {
    drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.98, 0.84, 0, 21, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.98, 0.84, 21, 14, 'blue', 'timber', 'x');
    drawHdDoor(ctx, ax, ay, 0.56, 0.98, 0, 8.5, 12, 'left', true);
    const [fx, fy] = pt(ax, ay, 0.2, 0.94, 21);
    drawPennantBanner(ctx, fx, fy, 15, '#1d4ed8', '#facc15');
  } else {
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 1.04, 0.88, 0, 11, 'stone');
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 1.04, 0.88, 11, 16, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 1.04, 0.88, 27, 16, 'blue', 'timber', 'x');
    drawHdDoor(ctx, ax, ay, 0.56, 1.0, 0, 9, 13, 'left', true, true);
    drawHdWindow(ctx, ax, ay, 0.88, 1.0, 15, 6.5, 6.5, 'left', true);
    const [fx, fy] = pt(ax, ay, 0.2, 0.98, 27);
    drawPennantBanner(ctx, fx, fy, 16, '#1d4ed8', '#facc15');
    const [fx2, fy2] = pt(ax, ay, 0.64, 0.56, 43);
    drawPennantBanner(ctx, fx2, fy2, 12, '#eab308', '#1e3a8a');
  }

  // White canvas-covered merchant caravan wagon parked in courtyard
  const [wx, wy] = pt(ax, ay, 1.34, 1.24, 0);
  ctx.fillStyle = '#7c4d25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.9;
  poly(ctx, [
    [wx - 17, wy - 5],
    [wx + 15, wy - 9],
    [wx + 15, wy - 2],
    [wx - 17, wy + 2],
  ]);
  ctx.fill();
  ctx.stroke();
  const cGrad = ctx.createLinearGradient(wx, wy - 22, wx, wy - 5);
  cGrad.addColorStop(0, '#fcf7e8');
  cGrad.addColorStop(1, '#d9cbb0');
  ctx.fillStyle = cGrad;
  ctx.beginPath();
  ctx.moveTo(wx - 16, wy - 5);
  ctx.quadraticCurveTo(wx - 14, wy - 22, wx - 1, wy - 22);
  ctx.quadraticCurveTo(wx + 14, wy - 22, wx + 14, wy - 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(92, 62, 34, 0.35)';
  ctx.lineWidth = 0.8;
  for (const ox of [-7, 0, 7]) {
    ctx.beginPath();
    ctx.moveTo(wx + ox, wy - 21);
    ctx.lineTo(wx + ox, wy - 6);
    ctx.stroke();
  }
  drawSpokedWheel(ctx, wx - 9, wy + 2, 5.2);
  drawSpokedWheel(ctx, wx + 8, wy - 1, 5.2);

  const [cx, cy] = pt(ax, ay, 0.56, 1.54, 0);
  drawCrateStack(ctx, cx, cy, level === 1 ? 2 : 3, '#c8914a');

  return hd.finish();
}

export function bakeTavern(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(162, 164, 81, 84);
  const { ctx, ax, ay } = hd;
  const isCobble = level >= 2;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    isCobble ? '#c4b192' : '#9f8b69',
    isCobble ? '#9e8b6e' : '#7e6c4e',
    undefined,
    isCobble
  );

  if (level === 1) {
    // Lv.1: Cozy single-story wooden alehouse + kegs
    drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.18, 0.84, 0, 17, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.16, 0.16, 1.18, 0.84, 17, 13, 'brown', 'wood', 'x');
    drawHdChimney(ctx, ax, ay, 0.26, 0.22, 25, 10, false, true);
    drawHdDoor(ctx, ax, ay, 0.78, 1.0, 0, 8, 11.5, 'left', true, false);
    drawHdWindow(ctx, ax, ay, 0.42, 1.0, 6.5, 6.5, 6.5, 'left', true);
  } else {
    // Lv.2 / Lv.3 L-shaped two-story grand Tudor tavern inn
    const baseH = level === 3 ? 10 : 0;
    const mainH = level === 3 ? 18 : 23;
    const wingH = level === 3 ? 15 : 19;
    if (level === 3) {
      drawHdBox(ctx, ax, ay, 0.12, 0.12, 1.28, 0.9, 0, baseH, 'stone');
      drawHdBox(ctx, ax, ay, 0.12, 0.12, 1.28, 0.9, baseH, mainH, 'timber');
      drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 1.28, 0.9, baseH + mainH, 17, 'red', 'timber', 'x');
      drawHdBox(ctx, ax, ay, 0.12, 0.94, 0.68, 0.68, 0, baseH, 'stone');
      drawHdBox(ctx, ax, ay, 0.12, 0.94, 0.68, 0.68, baseH, wingH, 'timber');
      drawHdGableRoof(ctx, ax, ay, 0.12, 0.94, 0.68, 0.68, baseH + wingH, 13, 'red', 'timber', 'y');
      drawHdChimney(ctx, ax, ay, 0.24, 0.2, 39, 13, true, true);
      const [fx, fy] = pt(ax, ay, 0.78, 0.56, 45);
      drawPennantBanner(ctx, fx, fy, 12, '#b91c1c', '#facc15');
    } else {
      drawHdBox(ctx, ax, ay, 0.14, 0.14, 1.24, 0.86, 0, mainH, 'timber');
      drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 1.24, 0.86, mainH, 15, 'red', 'timber', 'x');
      drawHdBox(ctx, ax, ay, 0.14, 0.94, 0.64, 0.66, 0, wingH, 'timber');
      drawHdGableRoof(ctx, ax, ay, 0.14, 0.94, 0.64, 0.66, wingH, 11, 'red', 'timber', 'y');
      drawHdChimney(ctx, ax, ay, 0.24, 0.2, 33, 12, true, true);
    }

    drawHdDoor(ctx, ax, ay, 0.94, 1.02, 0, 8.5, 12.5, 'left', true, true);
    drawHdWindow(ctx, ax, ay, 0.45, 1.62, level === 3 ? 13 : 8, 7, 7, 'left', true);
    drawHdWindow(ctx, ax, ay, 1.22, 1.02, level === 3 ? 16 : 12, 6.5, 6.5, 'left', true);
    drawStripedAwning(ctx, ax, ay, 0.82, 1.02, 0.58, 14, 0.34, '#b91c1c', '#fef3c7', 'left');
    const [gx, gy] = pt(ax, ay, 0.78, 1.64, 15);
    drawGuildSign(ctx, gx, gy, '#5c3318', 'mug');
  }

  // Outdoor beer table & oak kegs
  const [tx, ty] = pt(ax, ay, 1.32, 1.46, 0);
  ctx.fillStyle = '#7c4d25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.fillRect(tx - 11, ty - 5, 22, 6);
  ctx.strokeRect(tx - 11, ty - 5, 22, 6);
  for (const ox of [-5, 4]) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(tx + ox - 1.5, ty - 9, 3.2, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tx + ox - 1.5, ty - 10.2, 3.2, 1.5);
  }
  const [kx, ky] = pt(ax, ay, 1.62, 1.08, 0);
  drawBarrelCluster(ctx, kx, ky, level === 1 ? 2 : 3);

  return hd.finish();
}
