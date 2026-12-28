import { BuildingLevel } from '../../core/types';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawCourtyardFence,
  drawDryingFrame,
  drawHdBox,
  drawHdChimney,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawLeanToCanopy,
  drawLivestock,
  drawMineShaft,
  drawSackPile,
  drawWoodPile,
  poly,
  pt,
} from './ArchitecturalForms';

export function bakeWoodcutter(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(92, 98, 46, 56);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, level === 3 ? '#b2a27d' : '#9b8358', level === 3 ? '#8d7f5e' : '#7d6641', undefined, level === 3);

  if (level === 1) {
    // Lv.1 (cost: log 2): Simple rustic log hut (no stone, no chimney)
    drawHdBox(ctx, ax, ay, 0.1, 0.1, 0.54, 0.52, 0, 12.5, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.1, 0.1, 0.54, 0.52, 12.5, 9.5, 'thatch', 'wood', 'x');
    drawHdDoor(ctx, ax, ay, 0.34, 0.62, 0, 6, 9, 'left', false);
  } else if (level === 2) {
    drawHdBox(ctx, ax, ay, 0.08, 0.08, 0.56, 0.54, 0, 15, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.08, 0.08, 0.56, 0.54, 15, 11, 'brown', 'wood', 'x');
    drawHdChimney(ctx, ax, ay, 0.16, 0.12, 22, 8, false, false);
    drawHdDoor(ctx, ax, ay, 0.34, 0.62, 0, 6.5, 10, 'left', false);
  } else {
    // Lv.3: Stone-base Tudor forester hall with terracotta tile roof
    drawHdBox(ctx, ax, ay, 0.08, 0.08, 0.6, 0.56, 0, 6, 'stone');
    drawHdBox(ctx, ax, ay, 0.08, 0.08, 0.6, 0.56, 6, 12, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.08, 0.08, 0.6, 0.56, 18, 12, 'orange', 'timber', 'x');
    drawHdChimney(ctx, ax, ay, 0.16, 0.12, 26, 9, true, false);
    drawHdDoor(ctx, ax, ay, 0.36, 0.64, 0, 6.5, 10.5, 'left', true);
  }

  const [px, py] = pt(ax, ay, 0.72, 0.38, 0);
  drawWoodPile(ctx, px, py + 2, level === 3);

  const [sx, sy] = pt(ax, ay, 0.42, 0.82, 0);
  ctx.fillStyle = '#6c4220';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.8;
  ctx.fillRect(sx - 4.5, sy - 5, 9, 6);
  ctx.strokeRect(sx - 4.5, sy - 5, 9, 6);
  ctx.fillStyle = '#e2be84';
  ctx.beginPath();
  ctx.ellipse(sx, sy - 5, 4.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(sx + 1, sy - 6);
  ctx.lineTo(sx + 8, sy - 14);
  ctx.stroke();
  ctx.fillStyle = '#cbd5e1';
  poly(ctx, [
    [sx - 1, sy - 6],
    [sx + 3.5, sy - 9],
    [sx + 4.5, sy - 5.5],
  ]);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  return hd.finish();
}

export function bakeSawmill(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(160, 156, 80, 78);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    level === 3 ? '#cbb892' : '#c5a676',
    level === 3 ? '#a59370' : '#a48353',
    undefined,
    level === 3
  );

  const [sdx, sdy] = pt(ax, ay, 0.55, 1.55, 0);
  ctx.fillStyle = '#e7c985';
  ctx.beginPath();
  ctx.ellipse(sdx, sdy, 12, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Office evolves: Lv.1 humble wood shed -> Lv.2 taller orange-roof mill -> Lv.3 stone-base Tudor red-tile mill
  if (level === 1) {
    drawHdBox(ctx, ax, ay, 0.16, 0.16, 0.74, 0.68, 0, 15, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.16, 0.16, 0.74, 0.68, 15, 11, 'brown', 'wood', 'x');
  } else if (level === 2) {
    drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.78, 0.72, 0, 20, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.78, 0.72, 20, 14, 'orange', 'wood', 'x');
    drawHdWindow(ctx, ax, ay, 0.48, 0.86, 8, 6, 6, 'left', true);
  } else {
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.82, 0.76, 0, 10, 'stone');
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.82, 0.76, 10, 15, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 0.82, 0.76, 25, 15, 'red', 'timber', 'x');
    drawHdWindow(ctx, ax, ay, 0.5, 0.88, 14, 6.5, 6.5, 'left', true);
  }

  drawLeanToCanopy(
    ctx,
    ax,
    ay,
    0.92,
    0.16,
    0.94,
    0.9,
    0,
    level === 3 ? 20 : 18,
    level === 3 ? 'orange' : 'brown',
    () => {
      const [tx, ty] = pt(ax, ay, 1.38, 0.62, 0);
      ctx.fillStyle = '#754924';
      ctx.strokeStyle = '#23150b';
      ctx.lineWidth = 0.85;
      ctx.fillRect(tx - 16, ty - 7, 32, 4.5);
      ctx.strokeRect(tx - 16, ty - 7, 32, 4.5);
      ctx.fillStyle = '#d7ab6e';
      ctx.fillRect(tx - 14, ty - 10.5, 26, 4);
      ctx.strokeRect(tx - 14, ty - 10.5, 26, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(tx, ty - 9.5, 6.8, Math.PI * 1.05, Math.PI * 1.95);
      ctx.lineTo(tx, ty - 9.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  );

  const [pl1x, pl1y] = pt(ax, ay, 1.36, 1.48, 0);
  drawWoodPile(ctx, pl1x, pl1y, true);
  const [pl2x, pl2y] = pt(ax, ay, 0.65, 1.35, 0);
  drawWoodPile(ctx, pl2x, pl2y, level === 3);

  return hd.finish();
}

export function bakeFarm(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(158, 154, 79, 76);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#998247', '#7b6633');

  const fT = pt(ax, ay, 0.12, 0.92);
  const fR = pt(ax, ay, 1.9, 0.14);
  const fB = pt(ax, ay, 1.9, 1.9);
  const fL = pt(ax, ay, 0.12, 1.9);
  poly(ctx, [fT, fR, fB, fL]);
  ctx.fillStyle = '#73532d';
  ctx.fill();

  const rowCount = level === 1 ? 6 : 7;
  for (let row = 0; row < rowCount; row++) {
    const t = (row + 0.5) / rowCount;
    const p0 = pt(ax, ay, 0.18 + t * 1.66, 0.96 - t * 0.72);
    const p1 = pt(ax, ay, 0.18 + t * 1.66, 1.84);
    ctx.strokeStyle = level === 3 ? '#f59e0b' : '#eab308';
    ctx.lineWidth = level === 1 ? 2.6 : 3.3;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(p0[0] - 1, p0[1] - 2);
    ctx.lineTo(p1[0] - 1, p1[1] - 2);
    ctx.stroke();
  }

  // Farmhouse barn evolves: Lv.1 humble wood shed -> Lv.2 half-timber barn -> Lv.3 stone-base red-tile estate barn
  if (level === 1) {
    drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.9, 0.72, 0, 13, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.9, 0.72, 13, 11, 'thatch', 'wood', 'x');
    drawHdDoor(ctx, ax, ay, 0.58, 0.86, 0, 7.5, 10, 'left', false);
  } else if (level === 2) {
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.96, 0.76, 0, 17, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 0.96, 0.76, 17, 14, 'thatch', 'timber', 'x');
    drawHdDoor(ctx, ax, ay, 0.6, 0.88, 0, 8, 12, 'left', true);
  } else {
    drawHdBox(ctx, ax, ay, 0.1, 0.1, 1.0, 0.8, 0, 8, 'stone');
    drawHdBox(ctx, ax, ay, 0.1, 0.1, 1.0, 0.8, 8, 13, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.1, 0.1, 1.0, 0.8, 21, 15, 'orange', 'timber', 'x');
    drawHdDoor(ctx, ax, ay, 0.6, 0.9, 0, 8.5, 12.5, 'left', true, true);
    drawHdWindow(ctx, ax, ay, 0.92, 0.9, 12, 5.5, 5.5, 'left', true);
  }

  const [hx, hy] = pt(ax, ay, 1.38, 0.44, 0);
  const bales: [number, number][] = level === 1 ? [[-3, 2], [4, 2]] : [[-5, 2], [4, 2], [0, -3.5]];
  for (const [ox, oy] of bales) {
    ctx.fillStyle = '#e0b443';
    ctx.strokeStyle = '#6c4d14';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(hx + ox, hy + oy, 5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (level >= 2) {
    drawCourtyardFence(ctx, ax, ay, 0.08, 0.95, 1.84, 0.97, true);
  }

  return hd.finish();
}

export function bakeQuarry(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(158, 154, 79, 76);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#9a9387', '#7b7469');

  const allTiers: [number, number, string][] = [
    [0.14, 1.72, '#8b857b'],
    [0.34, 1.34, '#706a61'],
    [0.54, 0.96, '#57524b'],
  ];
  const tiers = level === 1 ? allTiers.slice(0, 2) : allTiers;
  for (const [o, sz, col] of tiers) {
    const pT = pt(ax, ay, o, o, 0);
    const pR = pt(ax, ay, o + sz, o, 0);
    const pB = pt(ax, ay, o + sz, o + sz, 0);
    const pL = pt(ax, ay, o, o + sz, 0);
    poly(ctx, [pT, pR, pB, pL]);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#38332e';
    ctx.lineWidth = 1;
    ctx.stroke();
    const drop = 5;
    poly(ctx, [pT, pR, [pR[0], pR[1] + drop], [pT[0], pT[1] + drop]]);
    ctx.fillStyle = '#b4ada0';
    ctx.fill();
    poly(ctx, [pT, pL, [pL[0], pL[1] + drop], [pT[0], pT[1] + drop]]);
    ctx.fillStyle = '#979084';
    ctx.fill();
  }

  // Lv.3 adds stone mason supervisor shed at back corner
  if (level === 3) {
    drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.62, 0.54, 0, 14, 'stone');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.62, 0.54, 14, 9, 'slate', 'stone', 'x');
  }

  // Tall wooden A-frame quarry hoist crane lifting a cut limestone block
  const craneH = level === 1 ? 22 : level === 2 ? 30 : 34;
  const [cx, cy] = pt(ax, ay, 0.72, 0.65, 0);
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy + 4);
  ctx.lineTo(cx, cy - craneH);
  ctx.lineTo(cx + 12, cy + 4);
  ctx.moveTo(cx, cy - craneH);
  ctx.lineTo(cx + 20, cy - craneH - 4);
  ctx.stroke();
  ctx.strokeStyle = '#d6bc8b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx + 18, cy - craneH - 3);
  ctx.lineTo(cx + 18, cy - 12);
  ctx.stroke();
  drawHdBox(ctx, ax, ay, 1.15, 0.72, 0.28, 0.28, 8, 8, 'stone');

  drawHdBox(ctx, ax, ay, 1.38, 1.25, 0.34, 0.3, 0, 8, 'stone');
  if (level >= 2) {
    drawHdBox(ctx, ax, ay, 1.0, 1.48, 0.32, 0.28, 0, 7, 'stone');
    drawHdBox(ctx, ax, ay, 1.44, 1.3, 0.24, 0.22, 8, 6, 'stone');
  }

  return hd.finish();
}

export function bakeFisherman(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(92, 98, 46, 56);
  const { ctx, ax, ay } = hd;

  drawHdGroundPad(ctx, ax, ay, 1, 1, '#3b82a6', '#255c7a', 'rgba(18,46,66,0.45)');
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
  ctx.lineWidth = 0.9;
  const [wx, wy] = pt(ax, ay, 0.62, 0.72, 0);
  ctx.beginPath();
  ctx.moveTo(wx - 10, wy);
  ctx.lineTo(wx + 4, wy);
  ctx.moveTo(wx - 4, wy + 4);
  ctx.lineTo(wx + 12, wy + 4);
  ctx.stroke();

  // Pier deck (wood at Lv.1/2, stone-edged pier at Lv.3)
  drawHdBox(ctx, ax, ay, 0.08, 0.14, 0.84, 0.44, 3, 3.5, level === 3 ? 'stone' : 'wood');
  ctx.strokeStyle = '#4a2e16';
  ctx.lineWidth = 2.2;
  for (const [gx, gy] of [[0.14, 0.58], [0.5, 0.58], [0.88, 0.58], [0.88, 0.2]] as [number, number][]) {
    const [px, py] = pt(ax, ay, gx, gy, 0);
    ctx.beginPath();
    ctx.moveTo(px, py + 2);
    ctx.lineTo(px, py - 5);
    ctx.stroke();
  }

  // Fishing shack evolves from wood+thatch -> Tudor+orange tile
  drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.44, 0.4, 6.5, level === 3 ? 15 : 12.5, level === 3 ? 'timber' : 'wood');
  drawHdGableRoof(
    ctx,
    ax,
    ay,
    0.12,
    0.12,
    0.44,
    0.4,
    level === 3 ? 21.5 : 19,
    level === 3 ? 10.5 : 8.5,
    level === 1 ? 'thatch' : level === 2 ? 'brown' : 'orange',
    level === 3 ? 'timber' : 'wood',
    'x'
  );
  drawHdDoor(ctx, ax, ay, 0.34, 0.52, 6.5, 5.5, 9, 'left', level >= 2);

  if (level >= 2) {
    const [rx, ry] = pt(ax, ay, 0.76, 0.32, 6.5);
    drawDryingFrame(ctx, rx, ry, 'fish');
  }

  const [bx, by] = pt(ax, ay, 0.54, 0.82, 0);
  ctx.fillStyle = '#8b572a';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.9;
  poly(ctx, [
    [bx - 13, by - 1],
    [bx - 6, by - 5.5],
    [bx + 9, by - 3.5],
    [bx + 13, by + 1],
    [bx + 4, by + 4.5],
    [bx - 9, by + 3],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5c3618';
  poly(ctx, [
    [bx - 9, by - 0.5],
    [bx - 4, by - 3.5],
    [bx + 7, by - 2],
    [bx + 3, by + 2],
  ]);
  ctx.fill();

  return hd.finish();
}

export function bakeSheepFarm(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#78a549', '#5a8234');

  // Timber shearing barn at back-left
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.86, 0.72, 0, 17, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.86, 0.72, 17, 13, 'thatch', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.56, 0.86, 0, 8, 12, 'left', false);

  // Stacked white wool bales beside barn
  const [bx, by] = pt(ax, ay, 1.24, 0.44, 0);
  drawSackPile(ctx, bx, by, 3, '#f5f1e6');

  // Fenced meadow pasture with 5 fluffy sheep!
  const sheepCoords: [number, number, boolean][] = [
    [0.52, 1.4, false],
    [0.92, 1.28, true],
    [1.38, 1.12, false],
    [1.16, 1.62, false],
    [1.58, 1.48, true],
  ];
  for (const [gx, gy, fl] of sheepCoords) {
    const [sx, sy] = pt(ax, ay, gx, gy, 0);
    drawLivestock(ctx, sx, sy, 'sheep', fl);
  }
  drawCourtyardFence(ctx, ax, ay, 0.12, 0.94, 1.78, 0.96, true);

  return hd.finish();
}

export function bakeIronMine(): BakedSprite {
  const hd = makeHdCanvas(156, 148, 78, 72);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#7c7872', '#5b5752');

  // Sculpted dark slate cliff + timber mine tunnel + iron ore rails & minecart
  drawMineShaft(ctx, ax, ay, '#8a8e94', '#4b5059', '#52657a', '#cbd5e1');

  // Small wooden mine foreman tool lean-to at front-left
  drawLeanToCanopy(ctx, ax, ay, 0.14, 1.18, 0.58, 0.56, 0, 11, 'slate', () => {
    const [kx, ky] = pt(ax, ay, 0.42, 1.44, 0);
    drawBarrelCluster(ctx, kx, ky, 2);
  });

  return hd.finish();
}

export function bakeHunterLodge(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(92, 98, 46, 56);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#6f8748', '#526733', undefined, level === 3);

  if (level === 1) {
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.58, 0.52, 0, 12.5, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 0.58, 0.52, 12.5, 9.5, 'thatch', 'wood', 'x');
    drawHdDoor(ctx, ax, ay, 0.4, 0.64, 0, 6, 9, 'left', false);
  } else if (level === 2) {
    drawHdBox(ctx, ax, ay, 0.1, 0.1, 0.62, 0.56, 0, 16, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.1, 0.1, 0.62, 0.56, 16, 12, 'green', 'wood', 'x');
    drawHdChimney(ctx, ax, ay, 0.16, 0.16, 22, 9, false, true);
    drawHdDoor(ctx, ax, ay, 0.4, 0.66, 0, 6.5, 10, 'left', true);
  } else {
    drawHdBox(ctx, ax, ay, 0.08, 0.08, 0.66, 0.58, 0, 6, 'stone');
    drawHdBox(ctx, ax, ay, 0.08, 0.08, 0.66, 0.58, 6, 13, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.08, 0.08, 0.66, 0.58, 19, 13, 'green', 'timber', 'x');
    drawHdChimney(ctx, ax, ay, 0.16, 0.16, 27, 10, true, true);
    drawHdDoor(ctx, ax, ay, 0.4, 0.66, 0, 6.8, 10.5, 'left', true, true);
  }

  // Deer antlers mounted above gable peak (Lv.2+)
  if (level >= 2) {
    const [gx, gy] = pt(ax, ay, 0.72, 0.38, level === 3 ? 25 : 22);
    ctx.strokeStyle = '#efe5cc';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 5, gy - 6);
    ctx.lineTo(gx - 7, gy - 9);
    ctx.moveTo(gx - 4, gy - 5);
    ctx.lineTo(gx - 2, gy - 9);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 5, gy - 6);
    ctx.lineTo(gx + 7, gy - 9);
    ctx.moveTo(gx + 4, gy - 5);
    ctx.lineTo(gx + 2, gy - 9);
    ctx.stroke();
  }

  const [hx, hy] = pt(ax, ay, 0.72, 0.78, 0);
  drawDryingFrame(ctx, hx, hy, 'hide');

  return hd.finish();
}

export function bakeHerbGarden(): BakedSprite {
  const hd = makeHdCanvas(156, 144, 78, 68);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c8bc9e', '#a99d80');

  // Monastic 4-quadrant stone-edged herb beds with colorful medicinal plants
  const beds: [number, number, string, string][] = [
    [0.14, 0.96, '#5c9142', '#a855f7'], // Lavender
    [1.06, 0.96, '#4d8238', '#facc15'], // Chamomile
    [1.06, 0.14, '#568d3f', '#f43f5e'], // Medicinal roses
    [0.14, 1.46, '#3f7333', '#38bdf8'], // Borage / sage
  ];
  for (const [bx, by, leaf, bloom] of beds) {
    const bw = 0.76;
    const bh = bx < 0.5 && by > 1.2 ? 0.38 : 0.76;
    drawHdBox(ctx, ax, ay, bx, by, bw, bh, 0, 3.5, 'stone', leaf);
    // Scattered colorful blooms on top of raised bed
    for (let i = 0; i < 6; i++) {
      const fx = bx + 0.15 + ((i * 0.29) % (bw - 0.25));
      const fy = by + 0.12 + ((i * 0.37) % (bh - 0.2));
      const [px, py] = pt(ax, ay, fx, fy, 4.5);
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(px, py, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Green-roofed herbalist drying arbor at back-left
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.76, 0.68, 0, 15, 'plaster');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.76, 0.68, 15, 11, 'green', 'plaster', 'x');
  drawHdDoor(ctx, ax, ay, 0.52, 0.82, 0, 6.5, 10, 'left', true);

  // Hanging herb drying frame
  const [dx, dy] = pt(ax, ay, 0.98, 1.72, 0);
  drawDryingFrame(ctx, dx, dy, 'herb');

  return hd.finish();
}

export function bakePigFarm(): BakedSprite {
  const hd = makeHdCanvas(156, 144, 78, 68);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#8b6845', '#6b4c30');

  // Muddy wallow puddle inside pen
  const [mx, my] = pt(ax, ay, 1.05, 1.48, 0);
  ctx.fillStyle = '#573c24';
  ctx.beginPath();
  ctx.ellipse(mx, my, 20, 9.5, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(122, 92, 62, 0.55)';
  ctx.beginPath();
  ctx.ellipse(mx - 4, my - 1.5, 9, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Low thatched timber pigsty shelter at back
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.92, 0.68, 0, 13, 'wood');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.92, 0.68, 13, 10, 'thatch', 'wood', 'x');

  // Wooden slop feeding trough
  const [tx, ty] = pt(ax, ay, 1.42, 0.64, 0);
  ctx.fillStyle = '#6c4320';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.8;
  ctx.fillRect(tx - 10, ty - 4, 20, 5.5);
  ctx.strokeRect(tx - 10, ty - 4, 20, 5.5);

  // 4 unmistakable plump pink pigs!
  const pigs: [number, number, boolean][] = [
    [0.58, 1.32, false],
    [1.12, 1.38, true],
    [1.48, 1.15, false],
    [0.86, 1.66, false],
  ];
  for (const [gx, gy, fl] of pigs) {
    const [px, py] = pt(ax, ay, gx, gy, 0);
    drawLivestock(ctx, px, py, 'pig', fl);
  }
  drawCourtyardFence(ctx, ax, ay, 0.12, 0.9, 1.78, 0.98, true);

  return hd.finish();
}

export function bakeClayPit(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c88058', '#a3613e');

  // Terraced wet terracotta clay excavation pit on right/front
  const tiers: [number, number, string][] = [
    [0.56, 1.24, '#b86640'],
    [0.74, 0.88, '#964e2e'],
  ];
  for (const [o, sz, col] of tiers) {
    poly(ctx, [
      pt(ax, ay, o, o + 0.12),
      pt(ax, ay, o + sz, o + 0.12),
      pt(ax, ay, o + sz, o + sz),
      pt(ax, ay, o, o + sz),
    ]);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#5c2c18';
    ctx.lineWidth = 0.95;
    ctx.stroke();
  }
  // Rainwater clay puddle in bottom of pit
  const [px, py] = pt(ax, ay, 1.2, 1.28, 0);
  ctx.fillStyle = '#6c8ea0';
  ctx.beginPath();
  ctx.ellipse(px, py, 14, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4c6778';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Open timber clay-brick drying shed at back-left
  drawLeanToCanopy(ctx, ax, ay, 0.12, 0.14, 0.86, 0.74, 0, 15, 'brown', () => {
    // Rows of drying terracotta clay bricks
    const [bx, by] = pt(ax, ay, 0.55, 0.55, 0);
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = '#cf623d';
      ctx.strokeStyle = '#4a1e10';
      ctx.lineWidth = 0.6;
      ctx.fillRect(bx - 12 + r * 3, by - 4 - r * 3, 16, 3);
      ctx.strokeRect(bx - 12 + r * 3, by - 4 - r * 3, 16, 3);
    }
  });

  // Mound of wet clay + barrels at front-left
  const [mx, my] = pt(ax, ay, 0.42, 1.48, 0);
  ctx.fillStyle = '#c45b36';
  ctx.strokeStyle = '#4a1e10';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(mx, my, 11, 5.5, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  return hd.finish();
}

export function bakeGoldMine(): BakedSprite {
  const hd = makeHdCanvas(156, 148, 78, 72);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#a3895d', '#7f6741');

  // Warm ochre cliff with shimmering golden veins + mine tunnel + gold-brimming minecart
  drawMineShaft(ctx, ax, ay, '#a8926d', '#68553a', '#f59e0b', '#fef08a');

  // Wooden gold-washing sluice trough with sparkling water at front-left
  const [sx, sy] = pt(ax, ay, 0.42, 1.44, 0);
  ctx.fillStyle = '#7b4d25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  poly(ctx, [
    [sx - 14, sy - 6],
    [sx + 8, sy - 1],
    [sx + 8, sy + 4],
    [sx - 14, sy - 1],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx - 12, sy - 3.5);
  ctx.lineTo(sx + 6, sy + 1);
  ctx.stroke();
  // Shimmering gold pan nuggets beside sluice
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(sx + 12, sy + 2, 3, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}

export function bakeVineyard(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#998856', '#7b6c40');

  // Small stone vintner hut at back-left
  drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.68, 0.58, 0, 15, 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 0.68, 0.58, 15, 10, 'orange', 'stone', 'x');
  drawHdDoor(ctx, ax, ay, 0.44, 0.7, 0, 6, 9.5, 'left', true);

  // 4 diagonal wooden grape trellises dripping with deep-purple grape clusters!
  const rows = [0.85, 1.18, 1.5, 1.8];
  for (const gy of rows) {
    const gxStart = gy < 1.0 ? 0.92 : 0.18;
    const gxEnd = 1.84;
    const p0 = pt(ax, ay, gxStart, gy, 0);
    const p1 = pt(ax, ay, gxEnd, gy, 0);
    // Trellis posts & wire
    ctx.strokeStyle = '#5c381a';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 3; i++) {
      const t = i / 3;
      const px = p0[0] + (p1[0] - p0[0]) * t;
      const py = p0[1] + (p1[1] - p0[1]) * t;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - 11);
      ctx.stroke();
    }
    // Lush green vine canopy along trellis
    ctx.strokeStyle = '#3f7a2c';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1] - 8);
    ctx.lineTo(p1[0], p1[1] - 8);
    ctx.stroke();
    // Hanging purple grape clusters
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      const px = p0[0] + (p1[0] - p0[0]) * t;
      const py = p0[1] + (p1[1] - p0[1]) * t - 5.5;
      ctx.fillStyle = '#7e22ce';
      ctx.beginPath();
      ctx.arc(px, py, 2.3, 0, Math.PI * 2);
      ctx.arc(px - 1.5, py + 1.8, 1.8, 0, Math.PI * 2);
      ctx.arc(px + 1.5, py + 1.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Grape harvest barrel at back-right
  const [bx, by] = pt(ax, ay, 1.48, 0.38, 0);
  drawBarrelCluster(ctx, bx, by, 2);

  return hd.finish();
}

export function bakeApiary(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#79a849', '#5a8432');

  // Blooming wildflowers across the meadow
  const flowers: [number, number, string][] = [
    [0.2, 0.72, '#facc15'],
    [0.34, 0.84, '#f472b6'],
    [0.68, 0.82, '#fef08a'],
    [0.82, 0.62, '#c084fc'],
    [0.24, 0.35, '#fb7185'],
    [0.76, 0.25, '#facc15'],
  ];
  for (const [gx, gy, col] of flowers) {
    const [fx, fy] = pt(ax, ay, gx, gy, 0);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5 unmistakable golden woven straw dome bee skeps on wooden stands!
  const skeps: [number, number][] = [
    [0.35, 0.28],
    [0.62, 0.26],
    [0.24, 0.54],
    [0.54, 0.52],
    [0.76, 0.52],
  ];
  for (const [gx, gy] of skeps) {
    const [hx, hy] = pt(ax, ay, gx, gy, 0);
    drawLivestock(ctx, hx, hy, 'beehive');
  }

  // Wooden honey jar bench at front
  const [tx, ty] = pt(ax, ay, 0.52, 0.82, 0);
  ctx.fillStyle = '#7c4d25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.75;
  ctx.fillRect(tx - 8, ty - 4, 16, 4);
  ctx.strokeRect(tx - 8, ty - 4, 16, 4);
  // Golden honey pots
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(tx - 3.5, ty - 6, 2.3, 0, Math.PI * 2);
  ctx.arc(tx + 3, ty - 6, 2.3, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}

export function bakeDairyFarm(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#6ea345', '#4f7d2e');

  // Classic red-roofed timber dairy barn at back-left
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.9, 0.76, 0, 19, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.9, 0.76, 19, 14, 'red', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.58, 0.9, 0, 9.5, 13, 'left', false);

  // Gleaming silver milk churns by barn entrance
  const [mx, my] = pt(ax, ay, 1.24, 0.52, 0);
  for (const ox of [-4, 1, 6]) {
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.7;
    ctx.fillRect(mx + ox - 2, my - 6.5, 4, 6.5);
    ctx.strokeRect(mx + ox - 2, my - 6.5, 4, 6.5);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(mx + ox - 1.5, my - 8, 3, 1.8);
  }

  // 3 unmistakable black-and-white spotted dairy cows in fenced pasture!
  const cows: [number, number, boolean][] = [
    [0.64, 1.38, false],
    [1.36, 1.18, true],
    [1.22, 1.64, false],
  ];
  for (const [gx, gy, fl] of cows) {
    const [cx, cy] = pt(ax, ay, gx, gy, 0);
    drawLivestock(ctx, cx, cy, 'cow', fl);
  }
  drawCourtyardFence(ctx, ax, ay, 0.12, 0.96, 1.78, 0.94, true);

  return hd.finish();
}

export function bakeCompostYard(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#7c6240', '#5e492e');

  // 2 wooden slatted compost bays brimming with rich dark humus & golden straw
  drawHdBox(ctx, ax, ay, 0.1, 0.12, 0.42, 0.42, 0, 7, 'wood', '#3d2817');
  drawHdBox(ctx, ax, ay, 0.54, 0.12, 0.38, 0.42, 0, 7, 'wood', '#4c341d');

  // Organic steaming compost mounds rising over bays
  const [m1x, m1y] = pt(ax, ay, 0.31, 0.33, 7);
  ctx.fillStyle = '#4a3019';
  ctx.beginPath();
  ctx.ellipse(m1x, m1y, 10, 5.5, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#eab308';
  ctx.fillRect(m1x - 4, m1y - 4, 4, 1.5);
  ctx.fillRect(m1x + 1, m1y - 2.5, 5, 1.3);

  const [m2x, m2y] = pt(ax, ay, 0.72, 0.33, 7);
  ctx.fillStyle = '#3b2412';
  ctx.beginPath();
  ctx.ellipse(m2x, m2y, 9, 5, 0, Math.PI, 0);
  ctx.fill();

  // Wooden wheelbarrow in front yard
  const [wx, wy] = pt(ax, ay, 0.52, 0.76, 0);
  ctx.fillStyle = '#8b572a';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.8;
  poly(ctx, [
    [wx - 8, wy - 6],
    [wx + 5, wy - 6],
    [wx + 3, wy - 1],
    [wx - 6, wy - 1],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#382212';
  ctx.beginPath();
  ctx.arc(wx + 7, wy, 2.5, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}
