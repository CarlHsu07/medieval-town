import { BuildingLevel } from '../../core/types';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawConicalTower,
  drawHdBox,
  drawHdChimney,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawPennantBanner,
  drawStripedAwning,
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

function drawWallLantern(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  elev: number
): void {
  const [x, y] = pt(ax, ay, gx, gy, elev);
  ctx.save();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x - 2, y);
  ctx.lineTo(x + 2, y);
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 0.7;
  ctx.fillRect(x - 1.5, y + 0.5, 3, 3.6);
  ctx.strokeRect(x - 1.5, y + 0.5, 3, 3.6);
  ctx.restore();
}

/**
 * 1x1 Alley Cottage (cost: log 3, plank 2, gold 10)
 * - Lv.1: Humble pioneer wood-plank & thatch hut on packed earth (zero stone/chimney)
 * - Lv.2: Stone-plinth Tudor timber cottage with chimney & flower box
 * - Lv.3: Prosperous taller red-shingle artisan cottage with cobblestone yard & warm lantern
 */
export function bakeCottage(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(92, 98, 46, 56);
  const { ctx, ax, ay } = hd;

  if (level === 1) {
    drawHdGroundPad(ctx, ax, ay, 1, 1, '#8c7a56', '#6b5c3e');
    // Pure timber log/plank hut + straw thatch roof
    drawHdBox(ctx, ax, ay, 0.16, 0.18, 0.66, 0.62, 0, 12.5, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.16, 0.18, 0.66, 0.62, 12.5, 11.5, 'thatch', 'wood', 'x');
    // Simple wooden shuttered window + plain timber door
    drawHdWindow(ctx, ax, ay, 0.44, 0.8, 5, 5, 5, 'left', false);
    drawHdDoor(ctx, ax, ay, 0.82, 0.56, 0, 5.8, 9.2, 'right', false);
    const [wx, wy] = pt(ax, ay, 0.24, 0.88, 0);
    drawWoodPile(ctx, wx, wy, false);
    return hd.finish();
  }

  if (level === 2) {
    drawHdGroundPad(ctx, ax, ay, 1, 1, '#9c8c64', '#7b6c4a');
    drawHdBox(ctx, ax, ay, 0.14, 0.16, 0.7, 0.66, 0, 5.5, 'stone');
    drawHdBox(ctx, ax, ay, 0.14, 0.16, 0.7, 0.66, 5.5, 12.5, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.16, 0.7, 0.66, 18, 13, 'thatch', 'timber', 'x');
    drawHdChimney(ctx, ax, ay, 0.24, 0.24, 26, 9, false, false);
    drawHdWindow(ctx, ax, ay, 0.42, 0.82, 8.5, 6, 6.5, 'left', true);
    drawHdFlowerBox(ctx, ax, ay, 0.42, 0.83, 7.2);
    drawHdDoor(ctx, ax, ay, 0.84, 0.56, 0, 6.5, 10.5, 'right', true);
    const [wx, wy] = pt(ax, ay, 0.24, 0.88, 0);
    drawWoodPile(ctx, wx, wy, false);
    return hd.finish();
  }

  // Lv.3: Prosperous artisan brick-and-Tudor cottage with orange clay tile roof & cobble yard
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#bdb29c', '#978b75', undefined, true);
  drawHdBox(ctx, ax, ay, 0.13, 0.15, 0.74, 0.68, 0, 7, 'stone');
  drawHdBox(ctx, ax, ay, 0.11, 0.13, 0.78, 0.72, 7, 14.5, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.11, 0.13, 0.78, 0.72, 21.5, 15, 'orange', 'timber', 'x');
  drawHdChimney(ctx, ax, ay, 0.24, 0.24, 30, 11, true, false);
  drawHdWindow(ctx, ax, ay, 0.42, 0.85, 11, 6.5, 7, 'left', true, true);
  drawHdFlowerBox(ctx, ax, ay, 0.42, 0.86, 9.5);
  drawHdWindow(ctx, ax, ay, 0.89, 0.46, 11.5, 5.5, 6, 'right', true);
  drawHdDoor(ctx, ax, ay, 0.87, 0.6, 0, 6.8, 11, 'right', true, true);
  drawWallLantern(ctx, ax, ay, 0.87, 0.77, 10.5);
  return hd.finish();
}

/**
 * 2x2 Townhouse (cost: plank 4, gold 15)
 * - Lv.1: Authentic pioneer 1-story wooden plank dwelling with warm thatch/shingle roof & dirt yard
 * - Lv.2: Classic 2-story stone-base Tudor house with terracotta tile roof, chimney & flower boxes
 * - Lv.3: Grand merchant brick-and-Tudor mansion-house with attic dormer, twin chimneys, awning & cobble plaza
 */
export function bakeTownhouse(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(164, 166, 82, 86);
  const { ctx, ax, ay } = hd;

  if (level === 1) {
    // Packed earth pioneer plot with light timber framing
    drawHdGroundPad(ctx, ax, ay, 2, 2, '#917f59', '#706041');

    // Humble 1-story wooden plank cabin body (matches 4-plank cost!)
    drawHdBox(ctx, ax, ay, 0.24, 0.26, 1.44, 1.34, 0, 14.5, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.24, 0.26, 1.44, 1.34, 14.5, 14.5, 'thatch', 'wood', 'x');

    // Small rustic stove-pipe vent (wood/clay, not fancy dressed stone chimney)
    drawHdChimney(ctx, ax, ay, 0.52, 0.46, 24, 7, false, false);

    // Simple wooden plank door + modest timber-framed windows (no fancy flower boxes yet)
    drawHdDoor(ctx, ax, ay, 0.9, 1.6, 0, 7.8, 11, 'left', false, false);
    drawHdWindow(ctx, ax, ay, 0.5, 1.6, 5.5, 6, 5.5, 'left', true);
    drawHdWindow(ctx, ax, ay, 1.32, 1.6, 5.5, 6, 5.5, 'left', true);
    drawHdWindow(ctx, ax, ay, 1.68, 0.94, 5.5, 5.5, 5.5, 'right', false);

    // Firewood pile & wooden water barrel in yard
    const [wx, wy] = pt(ax, ay, 0.34, 1.72, 0);
    drawWoodPile(ctx, wx, wy, false);
    const [bx, by] = pt(ax, ay, 1.74, 1.56, 0);
    drawBarrelCluster(ctx, bx, by, 1);

    return hd.finish();
  }

  if (level === 2) {
    drawHdGroundPad(ctx, ax, ay, 2, 2, '#a39572', '#827556');

    // Sturdy stone lower story + overhanging Tudor half-timber second story + terracotta shingle roof
    drawHdBox(ctx, ax, ay, 0.2, 0.22, 1.52, 1.4, 0, 9.5, 'stone');
    drawHdBox(ctx, ax, ay, 0.18, 0.2, 1.56, 1.44, 9.5, 16, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.18, 0.2, 1.56, 1.44, 25.5, 18, 'orange', 'timber', 'x');

    // Stone hearth chimney on roof ridge
    drawHdChimney(ctx, ax, ay, 0.56, 0.46, 36.5, 12, true, false);

    // Upper glowing mullioned windows with colorful flower boxes
    drawHdWindow(ctx, ax, ay, 0.56, 1.64, 14.5, 7.5, 7.5, 'left', true);
    drawHdFlowerBox(ctx, ax, ay, 0.56, 1.66, 13.1);
    drawHdWindow(ctx, ax, ay, 1.2, 1.64, 14.5, 7.5, 7.5, 'left', true);
    drawHdFlowerBox(ctx, ax, ay, 1.2, 1.66, 13.1);

    // Ground-floor arched oak front door with stone stoop + rainwater oak barrel
    drawHdDoor(ctx, ax, ay, 0.88, 1.62, 0, 8.5, 12.5, 'left', true, true);
    drawHdWindow(ctx, ax, ay, 1.74, 0.94, 13.5, 6.5, 7, 'right', true);

    const [bx, by] = pt(ax, ay, 1.76, 1.52, 0);
    drawBarrelCluster(ctx, bx, by, 1);
    return hd.finish();
  }

  // Lv.3: Grand merchant 2.5-story brick & Tudor townhouse with attic dormer, awning & cobble courtyard
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c8beaa', '#a49983', undefined, true);

  // Dressed brick/stone lower story + bold overhanging Tudor upper floor + grand red-clay roof
  drawHdBox(ctx, ax, ay, 0.16, 0.18, 1.62, 1.48, 0, 11.5, 'brick');
  drawHdBox(ctx, ax, ay, 0.13, 0.15, 1.68, 1.54, 11.5, 17.5, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.13, 0.15, 1.68, 1.54, 29, 20, 'red', 'timber', 'x');

  // Protruding attic dormer gable window on front slope!
  drawHdBox(ctx, ax, ay, 0.72, 1.06, 0.54, 0.54, 29, 10, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.72, 1.06, 0.54, 0.54, 39, 8.5, 'red', 'timber', 'y');
  drawHdWindow(ctx, ax, ay, 0.99, 1.61, 31.5, 5.8, 6.2, 'left', true, true);

  // Twin tall stone chimneys + proud gold-trimmed pennant
  drawHdChimney(ctx, ax, ay, 0.42, 0.42, 41, 13, true, false);
  drawHdChimney(ctx, ax, ay, 1.42, 0.42, 41, 12, true, false);
  const [fx, fy] = pt(ax, ay, 0.99, 0.85, 49);
  drawPennantBanner(ctx, fx, fy, 11, '#b91c1c', '#facc15');

  // Grand arched oak door + burgundy-and-cream striped entrance awning + warm wall lanterns
  drawHdDoor(ctx, ax, ay, 0.96, 1.66, 0, 9.2, 13.5, 'left', true, true);
  drawStripedAwning(ctx, ax, ay, 0.66, 1.68, 0.62, 12.2, 0.24, '#991b1b', '#fef3c7', 'left');
  drawWallLantern(ctx, ax, ay, 0.56, 1.68, 11);
  drawWallLantern(ctx, ax, ay, 1.38, 1.68, 11);

  // Glowing gothic mullioned upper windows + lush flower boxes
  drawHdWindow(ctx, ax, ay, 0.5, 1.69, 17, 7.8, 8, 'left', true, true);
  drawHdFlowerBox(ctx, ax, ay, 0.5, 1.71, 15.6);
  drawHdWindow(ctx, ax, ay, 1.42, 1.69, 17, 7.8, 8, 'left', true, true);
  drawHdFlowerBox(ctx, ax, ay, 1.42, 1.71, 15.6);
  drawHdWindow(ctx, ax, ay, 1.81, 0.92, 17, 7, 7.5, 'right', true, true);

  const [bx, by] = pt(ax, ay, 1.8, 1.58, 0);
  drawBarrelCluster(ctx, bx, by, 2);

  return hd.finish();
}

/**
 * 3x3 Manor House (cost: plank 16, stone 12, furniture 3, gold 55)
 * - Lv.1: Dignified stone-and-timber manor with terracotta roofs & gravel yard
 * - Lv.2: Noble slate-blue manor with cobble courtyard, stone balustrade & turquoise basin
 * - Lv.3: Ducal palace estate with conical stone corner turret, fountain jet & twin royal banners
 */
export function bakeManorHouse(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(224, 212, 112, 102);
  const { ctx, ax, ay } = hd;

  const isCobble = level >= 2;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    3,
    3,
    isCobble ? '#cfc5b0' : '#a99a78',
    isCobble ? '#aba08b' : '#857758',
    undefined,
    isCobble
  );

  // Low stone garden balustrade walls framing courtyard (Lv.2+)
  if (level >= 2) {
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

    // Lv.3 sculpted central fountain spout
    if (level === 3) {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(px - 2, py - 8, 4, 8);
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(px, py - 8);
      ctx.quadraticCurveTo(px - 5, py - 12, px - 6, py - 2);
      ctx.moveTo(px, py - 8);
      ctx.quadraticCurveTo(px + 5, py - 12, px + 6, py - 2);
      ctx.stroke();
    }
  }

  const roofStyle = level === 1 ? 'orange' : 'blue';
  const mainBaseH = level === 1 ? 10 : level === 2 ? 12 : 13.5;
  const mainUpH = level === 1 ? 17 : level === 2 ? 20 : 22;

  // Grand main estate wing
  drawHdBox(ctx, ax, ay, 0.2, 0.18, 2.14, 1.24, 0, mainBaseH, 'stone');
  drawHdBox(ctx, ax, ay, 0.18, 0.16, 2.18, 1.28, mainBaseH, mainUpH, 'timber');
  drawHdGableRoof(
    ctx,
    ax,
    ay,
    0.18,
    0.16,
    2.18,
    1.28,
    mainBaseH + mainUpH,
    level === 3 ? 21 : 19,
    roofStyle,
    'timber',
    'x'
  );

  // Protruding stately east manor wing
  const wingBaseH = level === 1 ? 8.5 : 10.5;
  const wingUpH = level === 1 ? 15 : 18.5;
  drawHdBox(ctx, ax, ay, 1.54, 1.14, 1.14, 1.44, 0, wingBaseH, 'stone');
  drawHdBox(ctx, ax, ay, 1.52, 1.12, 1.18, 1.48, wingBaseH, wingUpH, 'timber');
  drawHdGableRoof(
    ctx,
    ax,
    ay,
    1.52,
    1.12,
    1.18,
    1.48,
    wingBaseH + wingUpH,
    16,
    roofStyle,
    'timber',
    'y'
  );

  // Lv.3 Ducal Conical Stone Corner Turret + royal blue-and-gold pennant!
  if (level === 3) {
    drawConicalTower(ctx, ax, ay, 0.42, 0.42, 0, 12.5, 42, 22, 'stone', 'blue', '#1d4ed8');
  }

  // Chimneys & Heraldic Banners
  drawHdChimney(ctx, ax, ay, 0.56, 0.42, mainBaseH + mainUpH + 11, 13, true, false);
  if (level >= 2) {
    drawHdChimney(ctx, ax, ay, 1.96, 1.44, wingBaseH + wingUpH + 10, 12, true, false);
    const [fx, fy] = pt(ax, ay, 1.28, 0.8, mainBaseH + mainUpH + 20);
    drawPennantBanner(ctx, fx, fy, 16, '#1d4ed8', '#facc15');
  }
  if (level === 3) {
    const [fx2, fy2] = pt(ax, ay, 2.12, 1.85, wingBaseH + wingUpH + 16);
    drawPennantBanner(ctx, fx2, fy2, 13, '#b91c1c', '#facc15');
  }

  // Glowing estate windows with flower boxes
  const winZMain = mainBaseH + 5;
  const winZWing = wingBaseH + 4;
  for (const [wx, wy, wz] of [
    [0.54, 1.44, winZMain],
    [1.1, 1.44, winZMain],
    [1.82, 2.6, winZWing],
    [2.38, 2.6, winZWing],
  ] as [number, number, number][]) {
    drawHdWindow(ctx, ax, ay, wx, wy, wz, 7.5, 8.5, 'left', true, level >= 2);
    if (level >= 2) {
      drawHdFlowerBox(ctx, ax, ay, wx, wy + 0.02, wz - 1.4);
    }
  }
  drawHdWindow(ctx, ax, ay, 2.7, 1.85, winZWing, 7, 8, 'right', true, level >= 2);

  // Grand arched oak manor entrance door + stone steps (+ Lv.3 wall lanterns)
  drawHdDoor(ctx, ax, ay, 2.1, 2.58, 0, 10.5, 14.5, 'left', true, true);
  if (level === 3) {
    drawWallLantern(ctx, ax, ay, 1.78, 2.6, 12);
    drawWallLantern(ctx, ax, ay, 2.42, 2.6, 12);
  }

  return hd.finish();
}

/**
 * 3-Stage Construction Site (stage 0: 0-34% ground/stakes, stage 1: 35-74% foundation/frame, stage 2: 75-99% walls/rafters)
 */
export function bakeConstructionSite(w: number, h: number, stage: 0 | 1 | 2 = 1): BakedSprite {
  const isHuge = w >= 3 || h >= 3;
  const isLarge = w > 1 || h > 1;
  const hd = makeHdCanvas(
    isHuge ? 216 : isLarge ? 152 : 92,
    isHuge ? 196 : isLarge ? 142 : 90,
    isHuge ? 108 : isLarge ? 76 : 46,
    isHuge ? 92 : isLarge ? 68 : 48
  );
  const { ctx, ax, ay } = hd;

  // Excavated earth foundation pad
  drawHdGroundPad(ctx, ax, ay, w, h, '#99774b', '#7a5d38');

  const corners = [
    pt(ax, ay, 0.14, 0.14, 0),
    pt(ax, ay, w - 0.14, 0.14, 0),
    pt(ax, ay, w - 0.14, h - 0.14, 0),
    pt(ax, ay, 0.14, h - 0.14, 0),
  ];

  // Stage 0 (0-34%): Excavated site + corner marker stakes + taut layout string + raw materials
  if (stage === 0) {
    ctx.save();
    // Shallow dark soil trench outline
    drawHdGroundPad(ctx, ax, ay, w, h, '#87663e', '#694e2d', 'rgba(35,21,11,0.2)');
    // Short corner marker stakes
    ctx.strokeStyle = '#5c381a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const c of corners) {
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[0], c[1] - 7);
      ctx.stroke();
    }
    // White taut builder's string connecting stakes
    ctx.strokeStyle = 'rgba(248, 244, 232, 0.85)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(corners[0][0], corners[0][1] - 5);
    ctx.lineTo(corners[1][0], corners[1][1] - 5);
    ctx.lineTo(corners[2][0], corners[2][1] - 5);
    ctx.lineTo(corners[3][0], corners[3][1] - 5);
    ctx.closePath();
    ctx.stroke();

    const [px, py] = pt(ax, ay, w * 0.55, h * 0.58, 0);
    drawWoodPile(ctx, px, py, true);
    ctx.restore();
    return hd.finish();
  }

  // Stage 1 (35-74%): Stone foundation + timber scaffolding poles + planks & cut stone
  const baseH = isLarge ? 6.5 : 4.5;
  drawHdBox(ctx, ax, ay, 0.22, 0.22, w - 0.44, h - 0.44, 0, baseH, 'stone', '#aba293');

  // Stage 2 (75-99%): Partial timber walls + pitched wooden roof rafters & first shingles!
  if (stage === 2) {
    const wallH = isHuge ? 15 : isLarge ? 12 : 9;
    drawHdBox(ctx, ax, ay, 0.22, 0.22, w - 0.44, h - 0.44, baseH, wallH, 'wood');
    // Exposed wooden roof rafters + partial roof sheathing
    const rBase = baseH + wallH;
    const rPeak = rBase + (isHuge ? 14 : isLarge ? 11 : 8);
    const eL0 = pt(ax, ay, 0.2, 0.2, rBase);
    const eR0 = pt(ax, ay, w - 0.2, 0.2, rBase);
    const eL1 = pt(ax, ay, 0.2, h - 0.2, rBase);
    const eR1 = pt(ax, ay, w - 0.2, h - 0.2, rBase);
    const ridgeA = pt(ax, ay, 0.2, h * 0.5, rPeak);
    const ridgeB = pt(ax, ay, w - 0.2, h * 0.5, rPeak);

    ctx.save();
    // Partial roof planking covering the back half
    poly(ctx, [eL0, ridgeA, ridgeB, eR0]);
    ctx.fillStyle = 'rgba(180, 120, 62, 0.72)';
    ctx.fill();
    // Rafter ribs
    ctx.strokeStyle = '#5c381a';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(ridgeA[0], ridgeA[1]);
    ctx.lineTo(ridgeB[0], ridgeB[1]);
    for (let i = 0; i <= 3; i++) {
      const f = i / 3;
      const rx = ridgeA[0] + (ridgeB[0] - ridgeA[0]) * f;
      const ry = ridgeA[1] + (ridgeB[1] - ridgeA[1]) * f;
      const f0x = eL0[0] + (eR0[0] - eL0[0]) * f;
      const f0y = eL0[1] + (eR0[1] - eL0[1]) * f;
      const f1x = eL1[0] + (eR1[0] - eL1[0]) * f;
      const f1y = eL1[1] + (eR1[1] - eL1[1]) * f;
      ctx.moveTo(f0x, f0y);
      ctx.lineTo(rx, ry);
      ctx.lineTo(f1x, f1y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Timber scaffolding poles + catwalk planks
  const postH = isHuge ? 26 : isLarge ? 21 : 15;
  ctx.save();
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (const c of corners) {
    ctx.beginPath();
    ctx.moveTo(c[0], c[1]);
    ctx.lineTo(c[0], c[1] - postH);
    ctx.stroke();
  }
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
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1] - 2);
  ctx.lineTo(corners[1][0], corners[1][1] - barY);
  ctx.stroke();

  if (stage === 1) {
    const [px, py] = pt(ax, ay, w * 0.56, h * 0.62, baseH);
    drawWoodPile(ctx, px, py, true);
    if (isLarge) {
      const [sx, sy] = pt(ax, ay, w * 0.34, h * 0.44, baseH);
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
  }
  ctx.restore();

  return hd.finish();
}
