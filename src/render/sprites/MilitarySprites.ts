import { BuildingLevel, RaiderClass, SoldierClass } from '../../core/types';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawArcheryTarget,
  drawBarrelCluster,
  drawConicalTower,
  drawCourtyardFence,
  drawHdBox,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawPennantBanner,
  poly,
  pt,
} from './ArchitecturalForms';

function drawHdStake(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  sx: number,
  sy: number,
  elev = 12
): void {
  const [px, py] = pt(ax, ay, sx, sy, elev);
  ctx.save();
  poly(ctx, [
    [px - 2.3, py + 1],
    [px - 2.3, py - 4],
    [px, py - 8.5],
    [px + 2.3, py - 4],
    [px + 2.3, py + 1],
  ]);
  ctx.fillStyle = '#9c6838';
  ctx.fill();
  poly(ctx, [
    [px, py + 1],
    [px, py - 8.5],
    [px + 2.3, py - 4],
    [px + 2.3, py + 1],
  ]);
  ctx.fillStyle = '#6b4320';
  ctx.fill();
  poly(ctx, [
    [px - 1.4, py - 4.5],
    [px, py - 8.2],
    [px + 1.2, py - 4.5],
  ]);
  ctx.fillStyle = '#e6c387';
  ctx.fill();
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.65;
  poly(ctx, [
    [px - 2.3, py + 1],
    [px - 2.3, py - 4],
    [px, py - 8.5],
    [px + 2.3, py - 4],
    [px + 2.3, py + 1],
  ]);
  ctx.stroke();
  ctx.restore();
}

/**
 * 4-bit cardinal neighbor mask: N (y-1)=1, E (x+1)=2, S (y+1)=4, W (x-1)=8
 */
export function bakePalisade(mask = 0): BakedSprite {
  const hd = makeHdCanvas(84, 80, 42, 42);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#8c724d', '#6e5738');

  if (mask & 1) {
    drawHdBox(ctx, ax, ay, 0.24, 0.0, 0.52, 0.28, 0, 12, 'wood', '#855830');
    drawHdStake(ctx, ax, ay, 0.36, 0.08);
    drawHdStake(ctx, ax, ay, 0.64, 0.08);
  }
  if (mask & 8) {
    drawHdBox(ctx, ax, ay, 0.0, 0.24, 0.28, 0.52, 0, 12, 'wood', '#855830');
    drawHdStake(ctx, ax, ay, 0.08, 0.36);
    drawHdStake(ctx, ax, ay, 0.08, 0.64);
  }

  const cOff = mask === 0 ? 0.14 : 0.18;
  const cSize = mask === 0 ? 0.72 : 0.64;
  drawHdBox(ctx, ax, ay, cOff, cOff, cSize, cSize, 0, 12, 'wood', '#855830');
  if (mask === 0) {
    const stakePts: [number, number][] = [
      [0.2, 0.2],
      [0.5, 0.2],
      [0.8, 0.2],
      [0.2, 0.5],
      [0.8, 0.5],
      [0.2, 0.8],
      [0.5, 0.8],
      [0.8, 0.8],
    ];
    for (const [sx, sy] of stakePts) drawHdStake(ctx, ax, ay, sx, sy);
  } else {
    drawHdStake(ctx, ax, ay, 0.3, 0.3);
    drawHdStake(ctx, ax, ay, 0.7, 0.3);
    drawHdStake(ctx, ax, ay, 0.3, 0.7);
    drawHdStake(ctx, ax, ay, 0.7, 0.7);
  }

  if (mask & 2) {
    drawHdBox(ctx, ax, ay, 0.72, 0.24, 0.28, 0.52, 0, 12, 'wood', '#855830');
    drawHdStake(ctx, ax, ay, 0.92, 0.36);
    drawHdStake(ctx, ax, ay, 0.92, 0.64);
  }
  if (mask & 4) {
    drawHdBox(ctx, ax, ay, 0.24, 0.72, 0.52, 0.28, 0, 12, 'wood', '#855830');
    drawHdStake(ctx, ax, ay, 0.36, 0.92);
    drawHdStake(ctx, ax, ay, 0.64, 0.92);
  }
  return hd.finish();
}

/**
 * 4-bit cardinal neighbor mask: N (y-1)=1, E (x+1)=2, S (y+1)=4, W (x-1)=8
 */
export function bakeStoneWall(mask = 0, level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(84, 96, 42, 54);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#7c766e', '#5e5952');

  const wallH = level === 1 ? 18 : level === 2 ? 22 : 26;
  const wallStyle = level === 3 ? 'dark_stone' : 'stone';
  const topTint = level === 3 ? '#b5b0a6' : '#c2b9aa';
  const merlonH = level === 3 ? 6.5 : 5.5;

  if (mask & 1) {
    drawHdBox(ctx, ax, ay, 0.16, 0.0, 0.68, 0.28, 0, wallH, wallStyle, topTint);
  }
  if (mask & 8) {
    drawHdBox(ctx, ax, ay, 0.0, 0.16, 0.28, 0.68, 0, wallH, wallStyle, topTint);
  }

  const cOff = mask === 0 ? 0.08 : 0.12;
  const cSize = mask === 0 ? 0.84 : 0.76;
  drawHdBox(ctx, ax, ay, cOff, cOff, cSize, cSize, 0, wallH, wallStyle, topTint);

  if (mask & 2) {
    drawHdBox(ctx, ax, ay, 0.72, 0.16, 0.28, 0.68, 0, wallH, wallStyle, topTint);
  }
  if (mask & 4) {
    drawHdBox(ctx, ax, ay, 0.16, 0.72, 0.68, 0.28, 0, wallH, wallStyle, topTint);
  }

  // Dressed limestone battlement merlons
  if (mask === 0) {
    for (const [mx, my] of [
      [0.1, 0.1],
      [0.68, 0.1],
      [0.1, 0.68],
      [0.68, 0.68],
    ] as [number, number][]) {
      drawHdBox(ctx, ax, ay, mx, my, 0.22, 0.22, wallH, merlonH, 'stone', '#dfd8cc');
    }
  } else {
    if (!(mask & 1) && !(mask & 8)) {
      drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.22, 0.22, wallH, merlonH, 'stone', '#dfd8cc');
    }
    if (!(mask & 1) && !(mask & 2)) {
      drawHdBox(ctx, ax, ay, 0.66, 0.12, 0.22, 0.22, wallH, merlonH, 'stone', '#dfd8cc');
    }
    if (!(mask & 4) && !(mask & 8)) {
      drawHdBox(ctx, ax, ay, 0.12, 0.66, 0.22, 0.22, wallH, merlonH, 'stone', '#dfd8cc');
    }
    if (!(mask & 4) && !(mask & 2)) {
      drawHdBox(ctx, ax, ay, 0.66, 0.66, 0.22, 0.22, wallH, merlonH, 'stone', '#dfd8cc');
    }
    if (mask & 1 && mask & 4 && !(mask & 2) && !(mask & 8)) {
      drawHdBox(ctx, ax, ay, 0.14, 0.36, 0.18, 0.28, wallH, merlonH - 1, 'stone', '#dfd8cc');
      drawHdBox(ctx, ax, ay, 0.68, 0.36, 0.18, 0.28, wallH, merlonH - 1, 'stone', '#dfd8cc');
    } else if (mask & 2 && mask & 8 && !(mask & 1) && !(mask & 4)) {
      drawHdBox(ctx, ax, ay, 0.36, 0.14, 0.28, 0.18, wallH, merlonH - 1, 'stone', '#dfd8cc');
      drawHdBox(ctx, ax, ay, 0.36, 0.68, 0.28, 0.18, wallH, merlonH - 1, 'stone', '#dfd8cc');
    }
  }

  // Lv.3 corner bastion pennant on isolated or corner walls
  if (level === 3 && (mask === 0 || (mask !== 5 && mask !== 10))) {
    const [fx, fy] = pt(ax, ay, 0.5, 0.5, wallH + 4);
    drawPennantBanner(ctx, fx, fy, 10, '#991b1b', '#facc15');
  }

  return hd.finish();
}

export function bakeGatehouse(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(92, 112, 46, 68);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#9c9488', '#787166', undefined, true);

  const gateH = level === 1 ? 22 : level === 2 ? 27 : 32;
  const style = level === 3 ? 'dark_stone' : 'stone';
  drawHdBox(ctx, ax, ay, 0.06, 0.08, 0.28, 0.84, 0, gateH - 2, style);
  drawHdBox(ctx, ax, ay, 0.66, 0.08, 0.28, 0.84, 0, gateH - 2, style);
  drawHdBox(ctx, ax, ay, 0.06, 0.08, 0.88, 0.84, 15, gateH - 15, style, '#cfc7b9');
  for (const [mx, my] of [
    [0.08, 0.1],
    [0.7, 0.1],
    [0.08, 0.7],
    [0.7, 0.7],
  ] as [number, number][]) {
    drawHdBox(ctx, ax, ay, mx, my, 0.2, 0.2, gateH, 4.5, 'stone', '#e3dcd0');
  }

  // Deep vaulted archway + raised iron portcullis grate
  const [gx, gy] = pt(ax, ay, 0.5, 0.92, 0);
  ctx.save();
  ctx.fillStyle = '#181c22';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(gx, gy - 9, 7, Math.PI, 0);
  ctx.lineTo(gx + 7, gy + 1);
  ctx.lineTo(gx - 7, gy + 1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.1;
  for (const bx of [-4.5, -1.5, 1.5, 4.5]) {
    ctx.beginPath();
    ctx.moveTo(gx + bx, gy - 14.5);
    ctx.lineTo(gx + bx, gy - 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(gx - 6.5, gy - 10);
  ctx.lineTo(gx + 6.5, gy - 10);
  ctx.moveTo(gx - 6.5, gy - 6.5);
  ctx.lineTo(gx + 6.5, gy - 6.5);
  ctx.stroke();
  ctx.restore();

  if (level >= 2) {
    const [fx, fy] = pt(ax, ay, 0.5, 0.5, gateH + 2);
    drawPennantBanner(ctx, fx, fy, 13, '#b91c1c', '#facc15');
  }
  if (level === 3) {
    drawConicalTower(ctx, ax, ay, 0.2, 0.24, gateH, 7.5, 4, 12, 'stone', 'blue');
    drawConicalTower(ctx, ax, ay, 0.8, 0.24, gateH, 7.5, 4, 12, 'stone', 'blue');
  }

  return hd.finish();
}

export function bakeBarracks(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(220, 218, 110, 108);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 3, 3, '#b8a586', '#948265', undefined, level >= 2);

  // Main garrison hall scales up in material & height across Lv.1 -> Lv.2 -> Lv.3
  const stoneH = level === 1 ? 8 : level === 2 ? 14 : 18;
  const upperH = level === 1 ? 11 : level === 2 ? 13 : 15;
  drawHdBox(ctx, ax, ay, 0.16, 0.18, 1.54, 2.38, 0, stoneH, level === 3 ? 'dark_stone' : 'stone');
  drawHdBox(ctx, ax, ay, 0.16, 0.18, 1.54, 2.38, stoneH, upperH, level === 1 ? 'wood' : 'timber');
  drawHdGableRoof(
    ctx,
    ax,
    ay,
    0.16,
    0.18,
    1.54,
    2.38,
    stoneH + upperH,
    level === 3 ? 19 : 16,
    level === 1 ? 'brown' : 'red',
    'timber',
    'y'
  );
  drawHdDoor(ctx, ax, ay, 1.7, 1.65, 0, 10, 14, 'right', true, true);
  drawHdWindow(ctx, ax, ay, 0.66, 2.56, stoneH + 3, 7, 8, 'left', true);
  drawHdWindow(ctx, ax, ay, 1.24, 2.56, stoneH + 3, 7, 8, 'left', true);

  // Command & armory watch wing
  drawHdBox(ctx, ax, ay, 1.68, 0.2, 1.06, 1.18, 0, level === 3 ? 26 : 21, 'stone');
  drawHdGableRoof(
    ctx,
    ax,
    ay,
    1.68,
    0.2,
    1.06,
    1.18,
    level === 3 ? 26 : 21,
    13,
    level === 1 ? 'slate' : 'blue',
    'stone',
    'x'
  );
  drawHdDoor(ctx, ax, ay, 2.18, 1.38, 0, 8.5, 12, 'left', true, true);

  // Lv.3 Fortified cylindrical castle watch turret on north corner!
  if (level === 3) {
    drawConicalTower(ctx, ax, ay, 0.45, 0.45, 0, 13, 46, 20, 'dark_stone', 'blue', '#b91c1c');
  }

  const [t1x, t1y] = pt(ax, ay, 2.18, 1.88, 0);
  drawArcheryTarget(ctx, t1x, t1y);
  if (level >= 2) {
    const [t2x, t2y] = pt(ax, ay, 2.54, 2.16, 0);
    drawArcheryTarget(ctx, t2x, t2y);
  }

  const [dx, dy] = pt(ax, ay, 1.92, 2.32, 0);
  ctx.strokeStyle = '#6c4220';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(dx, dy + 2);
  ctx.lineTo(dx, dy - 14);
  ctx.moveTo(dx - 6, dy - 10);
  ctx.lineTo(dx + 6, dy - 10);
  ctx.stroke();
  ctx.fillStyle = '#d9b578';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(dx, dy - 15.5, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const [bx, by] = pt(ax, ay, 2.34, 1.54, 0);
  drawBarrelCluster(ctx, bx, by, 2);
  drawCourtyardFence(ctx, ax, ay, 1.72, 1.44, 1.08, 1.34, true);

  const [f1x, f1y] = pt(ax, ay, 0.92, 1.36, stoneH + upperH + 17);
  drawPennantBanner(ctx, f1x, f1y, 17, '#b91c1c', '#facc15');
  if (level >= 2) {
    const [f2x, f2y] = pt(ax, ay, 2.22, 0.78, level === 3 ? 39 : 34);
    drawPennantBanner(ctx, f2x, f2y, 14, '#1d4ed8', '#facc15');
  }

  return hd.finish();
}

export function bakeWatchtower(level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(156, 186, 78, 108);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#9c9282', '#7a7062', undefined, level >= 2);

  const baseH = level === 1 ? 10 : level === 2 ? 14 : 16;
  const shaftH = level === 1 ? 20 : level === 2 ? 26 : 34;
  const style = level === 3 ? 'dark_stone' : 'stone';
  drawHdBox(ctx, ax, ay, 0.24, 0.24, 1.46, 1.46, 0, baseH, style);
  drawHdBox(ctx, ax, ay, 0.38, 0.38, 1.18, 1.18, baseH, shaftH, style);
  drawHdDoor(ctx, ax, ay, 0.96, 1.7, 0, 8.5, 12, 'left', true, true);

  const slitElev = baseH + shaftH * 0.45;
  for (const [gx, gy, elev] of [
    [0.96, 1.56, slitElev],
    [1.56, 0.96, slitElev],
  ] as [number, number, number][]) {
    const [sx, sy] = pt(ax, ay, gx, gy, elev);
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(sx - 1.5, sy - 5, 3, 8);
  }

  const galZ = baseH + shaftH;
  const galStyle = level === 1 ? 'wood' : level === 2 ? 'timber' : 'stone';
  const roofStyle = level === 1 ? 'brown' : 'blue';
  drawHdBox(ctx, ax, ay, 0.26, 0.26, 1.42, 1.42, galZ, 11, galStyle);
  drawHdWindow(ctx, ax, ay, 0.68, 1.68, galZ + 3, 6.5, 5.5, 'left', true);
  drawHdWindow(ctx, ax, ay, 1.24, 1.68, galZ + 3, 6.5, 5.5, 'left', true);
  drawHdGableRoof(ctx, ax, ay, 0.26, 0.26, 1.42, 1.42, galZ + 11, level === 3 ? 21 : 17, roofStyle, galStyle, 'x');

  const [fx, fy] = pt(ax, ay, 0.98, 0.98, galZ + (level === 3 ? 32 : 28));
  drawPennantBanner(ctx, fx, fy, 14, level === 3 ? '#b91c1c' : '#1d4ed8', '#facc15');

  return hd.finish();
}

export function bakeSoldierSprite(cls: SoldierClass, frame: number): BakedSprite {
  const hd = makeHdCanvas(32, 38, 16, 31);
  const { ctx, ax, ay } = hd;
  const leg = frame === 0 ? -1.4 : 1.4;

  // Ground shadow
  ctx.fillStyle = 'rgba(18, 12, 6, 0.34)';
  ctx.beginPath();
  ctx.ellipse(ax, ay, 6.2, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boots with stride
  ctx.fillStyle = '#291d14';
  ctx.fillRect(ax - 3.6, ay - 5.5 + (leg > 0 ? -1.2 : 0), 2.8, 5);
  ctx.fillRect(ax + 0.8, ay - 5.5 + (leg < 0 ? -1.2 : 0), 2.8, 5);

  const tunic = cls === 'archer' ? '#2d6a3e' : cls === 'swordsman' ? '#1d4ed8' : '#64748b';
  const trim = cls === 'archer' ? '#a3e635' : cls === 'swordsman' ? '#93c5fd' : '#facc15';

  // Armored tunic body
  ctx.fillStyle = tunic;
  ctx.strokeStyle = '#18110b';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.roundRect(ax - 4.2, ay - 15, 8.4, 10.5, 2.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = trim;
  ctx.fillRect(ax - 3.6, ay - 9.5, 7.2, 2);

  // Head
  ctx.fillStyle = '#f2c794';
  ctx.strokeStyle = '#18110b';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(ax, ay - 18.2, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (cls === 'archer') {
    // Forest green ranger hood & curved wooden longbow
    ctx.fillStyle = '#166534';
    ctx.beginPath();
    ctx.arc(ax, ay - 19, 3.6, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ax + 4, ay - 12.5, 6.5, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(ax + 5.5, ay - 18.5);
    ctx.lineTo(ax + 5.5, ay - 6.5);
    ctx.stroke();
  } else if (cls === 'swordsman') {
    // Steel kettle helm + heraldic kite shield + steel sword
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(ax, ay - 19.5, 3.8, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    // Shield
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 0.8;
    poly(ctx, [
      [ax - 7.5, ay - 15],
      [ax - 3, ay - 15],
      [ax - 3, ay - 9.5],
      [ax - 5.2, ay - 6.5],
      [ax - 7.5, ay - 9.5],
    ]);
    ctx.fill();
    ctx.stroke();
    // Raised steel sword
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ax + 5, ay - 9);
    ctx.lineTo(ax + 6.5, ay - 21);
    ctx.stroke();
  } else {
    // Heavy guard: full steel great-helm + crimson crest + tower shield + broadsword
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(ax - 3.6, ay - 22.5, 7.2, 6.5, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.ellipse(ax, ay - 24, 3.2, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tower shield
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 0.9;
    ctx.fillRect(ax - 8, ay - 16, 4.8, 10.5);
    ctx.strokeRect(ax - 8, ay - 16, 4.8, 10.5);
    // Broadsword
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax + 5.2, ay - 9);
    ctx.lineTo(ax + 7, ay - 23);
    ctx.stroke();
  }
  return hd.finish();
}

export function bakeRaiderSprite(cls: RaiderClass, frame: number): BakedSprite {
  const hd = makeHdCanvas(32, 38, 16, 31);
  const { ctx, ax, ay } = hd;
  const leg = frame === 0 ? -1.4 : 1.4;

  ctx.fillStyle = 'rgba(18, 12, 6, 0.38)';
  ctx.beginPath();
  ctx.ellipse(ax, ay, 6.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1c1917';
  ctx.fillRect(ax - 3.6, ay - 5.5 + (leg > 0 ? -1.2 : 0), 2.8, 5);
  ctx.fillRect(ax + 0.8, ay - 5.5 + (leg < 0 ? -1.2 : 0), 2.8, 5);

  const coat =
    cls === 'raider_chief'
      ? '#7f1d1d'
      : cls === 'raider_sapper'
        ? '#92400e'
        : cls === 'raider_axe'
          ? '#991b1b'
          : '#57534e';
  ctx.fillStyle = coat;
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.roundRect(ax - 4.4, ay - 15.2, 8.8, 10.8, 2.2);
  ctx.fill();
  ctx.stroke();

  // Head + bandit hood / horned helm
  ctx.fillStyle = '#d6a374';
  ctx.beginPath();
  ctx.arc(ax, ay - 18.2, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle =
    cls === 'raider_chief' ? '#18181b' : cls === 'raider_sapper' ? '#52525b' : '#450a0a';
  ctx.beginPath();
  ctx.arc(ax, ay - 19.2, 3.7, Math.PI, 0);
  ctx.fill();

  if (cls === 'raider_chief') {
    // Golden war horns!
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ax - 3.5, ay - 20);
    ctx.lineTo(ax - 6, ay - 24.5);
    ctx.moveTo(ax + 3.5, ay - 20);
    ctx.lineTo(ax + 6, ay - 24.5);
    ctx.stroke();
  }
  if (cls === 'raider_sapper') {
    // Powder keg with sizzling orange-gold fuse spark!
    ctx.fillStyle = '#5c2d10';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(ax + 3, ay - 14.5, 6.2, 7.5, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(ax + 6.5, ay - 17, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(ax + 6.5, ay - 17.5, 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Heavy iron battleaxe
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ax + 5, ay - 8);
    ctx.lineTo(ax + 6.5, ay - 21);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.7;
    poly(ctx, [
      [ax + 5.5, ay - 20],
      [ax + 10, ay - 22],
      [ax + 9.5, ay - 16.5],
      [ax + 5.5, ay - 17.5],
    ]);
    ctx.fill();
    ctx.stroke();
  }
  return hd.finish();
}
