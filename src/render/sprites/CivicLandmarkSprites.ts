import { BuildingLevel } from '../../core/types';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawConicalTower,
  drawDomeKiln,
  drawDryingFrame,
  drawGuildSign,
  drawHdBox,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawPennantBanner,
  drawSteppedGableRoof,
  drawWoodPile,
  poly,
  pt,
} from './ArchitecturalForms';

export function bakeTownHall(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(166, 192, 83, 112);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    level === 1 ? '#bfb299' : '#d2c6b0',
    level === 1 ? '#998c74' : '#aea18c',
    undefined,
    true
  );

  const baseH = level === 1 ? 9 : level === 2 ? 11 : 13;
  const upH = level === 1 ? 12 : level === 2 ? 15 : 17;
  drawHdBox(ctx, ax, ay, 0.14, 0.24, 1.44, 0.96, 0, baseH, 'stone');
  drawHdBox(ctx, ax, ay, 0.14, 0.24, 1.44, 0.96, baseH, upH, level === 3 ? 'brick' : 'timber');
  if (level === 1) {
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.24, 1.44, 0.96, baseH + upH, 13, 'orange', 'timber', 'x');
  } else {
    drawSteppedGableRoof(
      ctx,
      ax,
      ay,
      0.14,
      0.24,
      1.44,
      0.96,
      baseH + upH,
      level === 3 ? 16 : 14,
      level === 3 ? 'blue' : 'red',
      'brick'
    );
  }

  drawHdBox(ctx, ax, ay, 0.62, 1.2, 0.5, 0.34, 0, 4, 'stone');
  drawHdDoor(ctx, ax, ay, 0.87, 1.2, 4, 11, 14, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 0.4, 1.2, baseH + 3, 6.5, 8, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 1.32, 1.2, baseH + 3, 6.5, 8, 'left', true, true);

  // Clocktower height & roof escalate dramatically across Lv.1 -> Lv.2 -> Lv.3
  const towerStart = baseH + upH + 7;
  const towerH = level === 1 ? 16 : level === 2 ? 26 : 34;
  drawHdBox(ctx, ax, ay, 0.62, 0.42, 0.52, 0.52, towerStart, towerH, 'stone');
  drawConicalTower(
    ctx,
    ax,
    ay,
    0.88,
    0.68,
    towerStart + towerH - 2,
    level === 3 ? 14 : 12.5,
    6,
    level === 3 ? 25 : 20,
    'stone',
    level === 3 ? 'copper' : 'blue',
    '#dc2626'
  );

  // Gleaming golden town clockface
  const [cx, cy] = pt(ax, ay, 0.88, 0.94, towerStart + towerH * 0.54);
  ctx.fillStyle = '#fffbeb';
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - 3.5);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 2.8, cy + 1);
  ctx.stroke();

  if (level >= 2) {
    const [f1x, f1y] = pt(ax, ay, 0.38, 1.48, 0);
    drawPennantBanner(ctx, f1x, f1y, 16, '#b91c1c', '#facc15');
    const [f2x, f2y] = pt(ax, ay, 1.38, 1.48, 0);
    drawPennantBanner(ctx, f2x, f2y, 16, '#b91c1c', '#facc15');
  }
  if (level === 3) {
    const [f3x, f3y] = pt(ax, ay, 0.22, 1.28, baseH + upH);
    drawPennantBanner(ctx, f3x, f3y, 13, '#1d4ed8', '#facc15');
    const [f4x, f4y] = pt(ax, ay, 1.5, 1.28, baseH + upH);
    drawPennantBanner(ctx, f4x, f4y, 13, '#1d4ed8', '#facc15');
  }

  return hd.finish();
}

export function bakeChurch(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(164, 192, 82, 114);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c8c0af', '#a59d8d', undefined, level >= 2);

  const naveH = level === 1 ? 18 : level === 2 ? 22 : 26;
  const roofStyle = level === 1 ? 'brown' : level === 2 ? 'slate' : 'blue';
  drawHdBox(ctx, ax, ay, 0.24, 0.34, 1.32, 0.86, 0, naveH, level === 1 ? 'timber' : 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.24, 0.34, 1.32, 0.86, naveH, level === 3 ? 18 : 15, roofStyle, 'stone', 'x');
  drawHdDoor(ctx, ax, ay, 0.9, 1.2, 0, 9, 14, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 0.54, 1.2, 10, 5.5, 9, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 1.26, 1.2, 10, 5.5, 9, 'left', true, true);

  // Belltower spire scales up across Lv.1 -> Lv.2 -> Lv.3
  const spireBase = level === 1 ? 34 : level === 2 ? 44 : 52;
  const spireRoof = level === 1 ? 20 : level === 2 ? 28 : 34;
  drawHdBox(ctx, ax, ay, 0.16, 0.38, 0.54, 0.54, 0, spireBase, 'stone');
  drawHdWindow(ctx, ax, ay, 0.43, 0.92, spireBase - 13, 6, 8, 'left', false, true);
  drawConicalTower(ctx, ax, ay, 0.43, 0.65, spireBase, 13, 4, spireRoof, 'stone', roofStyle);

  // Lv.3 stained-glass rosette above main portal
  if (level === 3) {
    const [rx, ry] = pt(ax, ay, 0.9, 1.21, 20);
    ctx.fillStyle = '#3b2414';
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath();
    ctx.arc(rx, ry, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(rx, ry, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const [tx, ty] = pt(ax, ay, 0.43, 0.65, spireBase + spireRoof + 4);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, ty + 2);
  ctx.lineTo(tx, ty - 10);
  ctx.moveTo(tx - 4.5, ty - 6);
  ctx.lineTo(tx + 4.5, ty - 6);
  ctx.stroke();

  return hd.finish();
}

export function bakeCathedral(): BakedSprite {
  const hd = makeHdCanvas(220, 232, 110, 126);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 3, 3, '#d4cbb8', '#b0a692', undefined, true);

  // Monumental cruciform Gothic stone nave & transepts
  drawHdBox(ctx, ax, ay, 0.34, 0.62, 2.24, 1.38, 0, 32, 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.34, 0.62, 2.24, 1.38, 32, 22, 'copper', 'stone', 'x');
  // Cross transept wing
  drawHdBox(ctx, ax, ay, 0.92, 0.24, 1.06, 2.18, 0, 30, 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.92, 0.24, 1.06, 2.18, 30, 20, 'copper', 'stone', 'y');

  // Grand arched cathedral portal + glowing circular stained-glass rose window!
  drawHdDoor(ctx, ax, ay, 1.45, 2.42, 0, 14, 20, 'left', true, true);
  const [rx, ry] = pt(ax, ay, 1.45, 2.42, 29);
  ctx.fillStyle = '#3b2414';
  ctx.beginPath();
  ctx.arc(rx, ry, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#60a5fa';
  ctx.beginPath();
  ctx.arc(rx, ry, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(rx, ry, 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Twin tall Gothic stone belltowers framing the facade + central copper crossing spire!
  drawHdBox(ctx, ax, ay, 0.36, 1.72, 0.56, 0.56, 0, 56, 'stone');
  drawConicalTower(ctx, ax, ay, 0.64, 2.0, 56, 13, 6, 26, 'stone', 'copper');
  drawHdBox(ctx, ax, ay, 1.98, 1.72, 0.56, 0.56, 0, 56, 'stone');
  drawConicalTower(ctx, ax, ay, 2.26, 2.0, 56, 13, 6, 26, 'stone', 'copper');
  drawConicalTower(ctx, ax, ay, 1.45, 1.32, 48, 12, 16, 36, 'stone', 'copper');

  // Golden crosses crowning all three spires
  for (const [gx, gy, elev] of [
    [0.64, 2.0, 88],
    [2.26, 2.0, 88],
    [1.45, 1.32, 100],
  ] as [number, number, number][]) {
    const [cx, cy] = pt(ax, ay, gx, gy, elev);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 2);
    ctx.lineTo(cx, cy - 10);
    ctx.moveTo(cx - 4, cy - 6);
    ctx.lineTo(cx + 4, cy - 6);
    ctx.stroke();
  }

  return hd.finish();
}

export function bakeBathhouse(): BakedSprite {
  const hd = makeHdCanvas(156, 150, 78, 74);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#d5ccb8', '#b0a691', undefined, true);

  // Romanesque pale-stone bathhouse hall topped with gleaming verdigris-copper dome!
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.18, 0.94, 0, 18, 'plaster');
  drawDomeKiln(ctx, ax, ay, 0.74, 0.62, 18, 24, 22, '#4ea391', false, false, 5);
  drawHdDoor(ctx, ax, ay, 0.68, 1.1, 0, 9, 12, 'left', true);

  // Outdoor steaming turquoise stone thermal pool in front courtyard!
  drawHdBox(ctx, ax, ay, 0.62, 1.12, 1.16, 0.74, 0, 4.5, 'stone', '#38bdf8');
  // Shimmering water ripples & rising white thermal steam curls
  const [px, py] = pt(ax, ay, 1.2, 1.48, 5);
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.8)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(px - 10, py);
  ctx.lineTo(px + 2, py);
  ctx.moveTo(px - 2, py + 3);
  ctx.lineTo(px + 10, py + 3);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.beginPath();
  ctx.arc(px - 6, py - 6, 4.2, 0, Math.PI * 2);
  ctx.arc(px + 2, py - 9, 5, 0, Math.PI * 2);
  ctx.arc(px + 8, py - 6, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Stacked white bath towels & soap basket on stone bench
  const [tx, ty] = pt(ax, ay, 0.34, 1.54, 0);
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.7;
  ctx.fillRect(tx - 6, ty - 5, 12, 4);
  ctx.strokeRect(tx - 6, ty - 5, 12, 4);

  return hd.finish();
}

export function bakeInfirmary(): BakedSprite {
  const hd = makeHdCanvas(156, 150, 78, 74);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#d5d0c3', '#b3ada0', undefined, true);

  // Clean bright white-plaster medieval hospital hall with crisp blue roof
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.32, 0.96, 0, 22, 'plaster');
  drawHdGableRoof(ctx, ax, ay, 0.16, 0.16, 1.32, 0.96, 22, 15, 'blue', 'plaster', 'x');
  drawHdDoor(ctx, ax, ay, 0.72, 1.12, 0, 9.5, 13, 'left', true);
  drawHdWindow(ctx, ax, ay, 0.38, 1.12, 9, 6.5, 7, 'left', true);
  drawHdWindow(ctx, ax, ay, 1.16, 1.12, 9, 6.5, 7, 'left', true);

  // Bold unmistakable crimson medical cross emblem mounted on roof gable + banner!
  const [cx, cy] = pt(ax, ay, 1.48, 0.64, 28);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(cx - 1.8, cy - 5, 3.6, 10);
  ctx.fillRect(cx - 5, cy - 1.8, 10, 3.6);

  // White medical cross banner flying outside + herbal planter beds
  const [fx, fy] = pt(ax, ay, 1.56, 1.38, 0);
  drawPennantBanner(ctx, fx, fy, 18, '#ffffff', '#dc2626');
  const [gx, gy] = pt(ax, ay, 0.24, 1.36, 16);
  drawGuildSign(ctx, gx, gy, '#ffffff', 'cross');

  // Courtyard herb boxes for poultices
  drawHdBox(ctx, ax, ay, 0.88, 1.44, 0.5, 0.32, 0, 4, 'wood', '#4d8a3b');

  return hd.finish();
}

export function bakeHerbary(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#9fb078', '#7d8f5a');

  // Cozy white apothecary cottage with emerald-green roof
  drawHdBox(ctx, ax, ay, 0.1, 0.1, 0.58, 0.54, 0, 16, 'plaster');
  drawHdGableRoof(ctx, ax, ay, 0.1, 0.1, 0.58, 0.54, 16, 11, 'green', 'plaster', 'x');
  drawHdDoor(ctx, ax, ay, 0.38, 0.64, 0, 6.5, 10, 'left', true);

  // Hanging dried medicinal herb bundles rack + stone mortar & blue potion vials!
  const [rx, ry] = pt(ax, ay, 0.74, 0.58, 0);
  drawDryingFrame(ctx, rx, ry, 'herb');

  const [tx, ty] = pt(ax, ay, 0.44, 0.82, 0);
  ctx.fillStyle = '#7c4d25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.75;
  ctx.fillRect(tx - 8, ty - 4, 16, 4.5);
  ctx.strokeRect(tx - 8, ty - 4, 16, 4.5);
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(tx - 3, ty - 6, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a855f7';
  ctx.beginPath();
  ctx.arc(tx + 3, ty - 6, 2.2, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}

export function bakeFireTower(): BakedSprite {
  const hd = makeHdCanvas(94, 118, 47, 78);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#b5a892', '#928570', undefined, true);

  // Tall stone-and-timber fire watchtower with overhanging crimson bell gallery!
  drawHdBox(ctx, ax, ay, 0.24, 0.24, 0.52, 0.52, 0, 38, 'stone');
  drawHdBox(ctx, ax, ay, 0.18, 0.18, 0.64, 0.64, 38, 12, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.18, 0.18, 0.64, 0.64, 50, 14, 'red', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.5, 0.76, 0, 7, 11, 'left', true);

  // Gleaming brass fire alarm bell hanging clearly under upper gallery!
  const [bx, by] = pt(ax, ay, 0.52, 0.82, 42);
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(bx, by, 3.8, Math.PI, 0);
  ctx.lineTo(bx + 4.8, by + 4);
  ctx.lineTo(bx - 4.8, by + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Water buckets & wooden bucket rack at tower base
  const [wx, wy] = pt(ax, ay, 0.8, 0.76, 0);
  drawBarrelCluster(ctx, wx, wy, 2);
  const [fx, fy] = pt(ax, ay, 0.5, 0.5, 64);
  drawPennantBanner(ctx, fx, fy, 11, '#ef4444', '#fef08a');

  return hd.finish();
}

export function bakeRepairWorkshop(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#bfa984', '#9c8663');

  // Timber mason/builder shed + scaffolding frame + stacked bricks & planks
  drawHdBox(ctx, ax, ay, 0.08, 0.08, 0.56, 0.52, 0, 15, 'wood');
  drawHdGableRoof(ctx, ax, ay, 0.08, 0.08, 0.56, 0.52, 15, 10, 'orange', 'wood', 'x');

  // Wooden builder scaffolding & ladder leaning on right side
  const [sx, sy] = pt(ax, ay, 0.74, 0.44, 0);
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(sx - 5, sy + 2);
  ctx.lineTo(sx - 2, sy - 18);
  ctx.moveTo(sx + 2, sy + 2);
  ctx.lineTo(sx + 5, sy - 18);
  for (let r = 0; r < 4; r++) {
    ctx.moveTo(sx - 4.5 + r * 0.6, sy - 2 - r * 4);
    ctx.lineTo(sx + 2.5 + r * 0.6, sy - 2 - r * 4);
  }
  ctx.stroke();

  // Stacked golden planks & red brick pile in front
  const [px, py] = pt(ax, ay, 0.46, 0.8, 0);
  drawWoodPile(ctx, px, py, true);

  return hd.finish();
}

export function bakeLaborCamp(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#9e895e', '#7c6945');

  // Two unmistakable pitched medieval canvas worker tents!
  const drawTent = (gx: number, gy: number, col1: string, col2: string): void => {
    const [cx, cy] = pt(ax, ay, gx, gy, 0);
    // Sunlit tent slope
    poly(ctx, [
      [cx - 12, cy + 4],
      [cx + 1, cy + 7],
      [cx + 1, cy - 12],
    ]);
    ctx.fillStyle = col1;
    ctx.fill();
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    // Shaded tent slope
    poly(ctx, [
      [cx + 1, cy + 7],
      [cx + 13, cy + 2],
      [cx + 1, cy - 12],
    ]);
    ctx.fillStyle = col2;
    ctx.fill();
    ctx.stroke();
    // Dark triangular tent flap entrance
    poly(ctx, [
      [cx - 3, cy + 6],
      [cx + 4, cy + 5.5],
      [cx + 1, cy - 3],
    ]);
    ctx.fillStyle = '#24160c';
    ctx.fill();
  };

  drawTent(0.32, 0.34, '#ede0c2', '#c8b694');
  drawTent(0.7, 0.44, '#d97742', '#a85124');

  // Crackling worker campfire with glowing embers in front
  const [fx, fy] = pt(ax, ay, 0.44, 0.8, 0);
  ctx.strokeStyle = '#5c361a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fx - 5, fy + 2);
  ctx.lineTo(fx + 5, fy - 2);
  ctx.moveTo(fx - 5, fy - 2);
  ctx.lineTo(fx + 5, fy + 2);
  ctx.stroke();
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(fx, fy - 3, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(fx, fy - 4, 2, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}

export function bakeWell(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(92, 98, 46, 56);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    1,
    1,
    level === 1 ? '#b2a283' : '#cfc4ae',
    level === 1 ? '#8c7e62' : '#aba08b',
    undefined,
    level >= 2
  );

  const [cx, cy] = pt(ax, ay, 0.5, 0.54, 0);
  // Circular stone well curb + shimmering turquoise water inside
  ctx.fillStyle = level === 3 ? '#bdb6a8' : '#9c9284';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, 13, 7, 0, 0, Math.PI);
  ctx.lineTo(cx - 13, cy - 7);
  ctx.ellipse(cx, cy - 7, 13, 7, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 7, 9.5, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (level === 1) {
    // Lv.1 (cost: stone 2): Simple open stone well with wooden cross-beam & bucket
    ctx.strokeStyle = '#6b4320';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy - 6);
    ctx.lineTo(cx - 10, cy - 16);
    ctx.lineTo(cx + 10, cy - 16);
    ctx.lineTo(cx + 10, cy - 6);
    ctx.stroke();
    ctx.strokeStyle = '#d6bc8b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx, cy - 10);
    ctx.stroke();
    ctx.fillStyle = '#8b572a';
    ctx.fillRect(cx - 2.5, cy - 11, 5, 4);
    return hd.finish();
  }

  // Lv.2 / Lv.3 Covered winch well (timber posts + terracotta at Lv.2, stone pillars + blue slate roof & gold finial at Lv.3)
  ctx.strokeStyle = level === 3 ? '#d6cfc2' : '#5c381a';
  ctx.lineWidth = level === 3 ? 2.8 : 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 10, cy - 6);
  ctx.lineTo(cx - 10, cy - 24);
  ctx.moveTo(cx + 10, cy - 6);
  ctx.lineTo(cx + 10, cy - 24);
  ctx.stroke();

  ctx.fillStyle = level === 3 ? '#3b6ea5' : '#b45334';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.9;
  poly(ctx, [
    [cx - 16, cy - 21],
    [cx, cy - (level === 3 ? 35 : 31)],
    [cx + 16, cy - 21],
    [cx + 12, cy - 18],
    [cx, cy - 26],
    [cx - 12, cy - 18],
  ]);
  ctx.fill();
  ctx.stroke();

  if (level === 3) {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cx, cy - 36, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.strokeStyle = '#d6bc8b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 22);
  ctx.lineTo(cx, cy - 11);
  ctx.stroke();
  ctx.fillStyle = '#8b572a';
  ctx.fillRect(cx - 2.5, cy - 12, 5, 4.5);

  return hd.finish();
}

export function bakeFestivalPillar(): BakedSprite {
  const hd = makeHdCanvas(216, 210, 108, 104);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 3, 3, '#d6cab0', '#b2a68c', undefined, true);

  // Ornamental circular stone festival ring in center
  const [cx, cy] = pt(ax, ay, 1.5, 1.5, 0);
  ctx.fillStyle = '#b7ab96';
  ctx.strokeStyle = '#473d32';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 42, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tall garland-wrapped medieval maypole festival pillar!
  ctx.fillStyle = '#faf3e3';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 1;
  ctx.fillRect(cx - 4, cy - 76, 8, 76);
  ctx.strokeRect(cx - 4, cy - 76, 8, 76);

  // Spiral festive red/blue/gold ribbons cascading from top wreath!
  const ribCols = ['#ef4444', '#eab308', '#3b82f6', '#22c55e', '#a855f7'];
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const ex = cx + Math.cos(ang) * 34;
    const ey = cy + Math.sin(ang) * 16;
    ctx.strokeStyle = ribCols[i];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 68);
    ctx.quadraticCurveTo((cx + ex) * 0.5, cy - 32, ex, ey);
    ctx.stroke();
  }
  // Floral crown ring at top of maypole
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 68, 14, 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(cx, cy - 80, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Four corner festive pennant poles & feast barrels
  for (const [gx, gy, col] of [
    [0.35, 0.35, '#ef4444'],
    [2.65, 0.35, '#2563eb'],
    [0.35, 2.65, '#eab308'],
    [2.65, 2.65, '#16a34a'],
  ] as [number, number, string][]) {
    const [fx, fy] = pt(ax, ay, gx, gy, 0);
    drawPennantBanner(ctx, fx, fy, 18, col, '#fffbeb');
  }

  return hd.finish();
}

export function bakeGrandPlaza(): BakedSprite {
  const hd = makeHdCanvas(216, 210, 108, 104);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 3, 3, '#ded5c3', '#bcb29f', undefined, true);

  // Ornamental inlaid compass diamond medallion at center
  const [cx, cy] = pt(ax, ay, 1.5, 1.5, 0);
  poly(ctx, [
    pt(ax, ay, 1.5, 0.4),
    pt(ax, ay, 2.6, 1.5),
    pt(ax, ay, 1.5, 2.6),
    pt(ax, ay, 0.4, 1.5),
  ]);
  ctx.fillStyle = '#c4b89f';
  ctx.fill();
  ctx.strokeStyle = '#786c5a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Stepped marble plinth & tall golden-capped royal obelisk monument!
  drawHdBox(ctx, ax, ay, 1.12, 1.12, 0.76, 0.76, 0, 6, 'plaster');
  drawHdBox(ctx, ax, ay, 1.24, 1.24, 0.52, 0.52, 6, 7, 'stone');
  poly(ctx, [
    [cx - 8, cy - 12],
    [cx + 8, cy - 12],
    [cx + 4.5, cy - 52],
    [cx, cy - 62],
    [cx - 4.5, cy - 52],
  ]);
  ctx.fillStyle = '#e8dfd0';
  ctx.fill();
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 1;
  ctx.stroke();
  poly(ctx, [
    [cx - 4.5, cy - 52],
    [cx, cy - 62],
    [cx + 4.5, cy - 52],
  ]);
  ctx.fillStyle = '#facc15';
  ctx.fill();
  ctx.stroke();

  // 4 manicured green hedge planter corners + brass lantern columns
  for (const [gx, gy] of [
    [0.24, 0.24],
    [2.36, 0.24],
    [0.24, 2.36],
    [2.36, 2.36],
  ] as [number, number][]) {
    drawHdBox(ctx, ax, ay, gx, gy, 0.4, 0.4, 0, 5, 'stone', '#4d8a3b');
  }

  return hd.finish();
}

export function bakeArena(): BakedSprite {
  const hd = makeHdCanvas(216, 210, 108, 104);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 3, 3, '#c9b485', '#a69165');

  const [cx, cy] = pt(ax, ay, 1.5, 1.5, 0);
  // Outer stone-and-timber stadium amphitheater ring
  ctx.fillStyle = '#9c907e';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 82, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Stepped wooden spectator seating tier
  ctx.fillStyle = '#8b5a2b';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 2, 74, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Golden sandy central jousting tilt-yard
  ctx.fillStyle = '#e5cb92';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, 54, 25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5c3c1e';
  ctx.stroke();

  // Central wooden jousting tilt barrier rail!
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - 28, cy + 2);
  ctx.lineTo(cx + 28, cy + 2);
  ctx.stroke();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Royal tournament viewing pavilion canopies at back edge!
  const pavCols = ['#dc2626', '#1d4ed8', '#eab308'];
  for (let i = 0; i < 3; i++) {
    const px = cx - 34 + i * 34;
    const py = cy - 30;
    poly(ctx, [
      [px - 14, py + 6],
      [px, py - 10],
      [px + 14, py + 6],
    ]);
    ctx.fillStyle = pavCols[i];
    ctx.fill();
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    drawPennantBanner(ctx, px, py - 10, 9, pavCols[(i + 1) % 3], '#fef08a');
  }

  return hd.finish();
}
