import {
  BakedSprite,
  drawGroundPad,
  drawPixelGableRoof,
  drawPixelIsoBox,
  drawPixelWindow,
  isoPt,
  makeCanvas,
} from './SpritePrimitives';

export function bakeRiverDock(): BakedSprite {
  const { canvas, ctx } = makeCanvas(148, 128);
  const ax = 74;
  const ay = 46;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5c6b57', '#495745');

  // Timber pier deck extending along waterfront edge
  drawPixelIsoBox(ctx, ax, ay, 0.1, 0.12, 1.8, 1.76, 0, 5, 'wood', '#8d643d');
  // Pier pilings along front edges
  for (const [px, py] of [
    [0.14, 1.76],
    [0.7, 1.76],
    [1.3, 1.76],
    [1.78, 1.76],
    [1.78, 1.15],
    [1.78, 0.55],
  ]) {
    drawPixelIsoBox(ctx, ax, ay, px, py, 0.14, 0.14, 0, 9, 'wood', '#5a3a21');
  }

  // Harbor customs shed
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.18, 0.95, 0.9, 5, 22, 'timber', '#d8cdb8');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.14, 1.03, 0.98, 27, 13, 'shingle_blue', 'timber');
  const wDock = isoPt(ax, ay, 0.52, 1.08, 15);
  drawPixelWindow(ctx, wDock[0], wDock[1], true);

  // Wooden cargo crane / boom
  drawPixelIsoBox(ctx, ax, ay, 1.28, 0.34, 0.16, 0.16, 5, 28, 'wood', '#6e4727');
  const armBase = isoPt(ax, ay, 1.36, 0.42, 31);
  const armTip = isoPt(ax, ay, 1.72, 1.08, 36);
  ctx.strokeStyle = '#5c381c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(armBase[0], armBase[1]);
  ctx.lineTo(armTip[0], armTip[1]);
  ctx.stroke();
  // Hanging rope & cargo crate
  ctx.strokeStyle = '#d6c39c';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(armTip[0], armTip[1]);
  ctx.lineTo(armTip[0], armTip[1] + 12);
  ctx.stroke();
  drawPixelIsoBox(ctx, ax, ay, 1.34, 1.18, 0.34, 0.34, 5, 9, 'wood', '#b6854c');
  drawPixelIsoBox(ctx, ax, ay, 0.78, 1.28, 0.32, 0.32, 5, 8, 'wood', '#9f6e3a');

  // Blue harbor pennant
  const pole = isoPt(ax, ay, 0.22, 0.22, 41);
  ctx.fillStyle = '#4a321d';
  ctx.fillRect(pole[0], pole[1] - 10, 2, 12);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(pole[0] + 2, pole[1] - 10, 9, 5);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(pole[0] + 4, pole[1] - 8, 4, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWindPump(): BakedSprite {
  const { canvas, ctx } = makeCanvas(148, 134);
  const ax = 74;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5a7d4a', '#48683b');

  // Stone irrigation basin & sluice channel
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.2, 1.72, 1.62, 0, 5, 'stone', '#8b949e');
  drawPixelIsoBox(ctx, ax, ay, 0.26, 0.32, 1.48, 0.5, 4, 2, 'stone', '#38bdf8');
  // Main stone pump house
  drawPixelIsoBox(ctx, ax, ay, 0.26, 0.78, 0.96, 0.92, 5, 22, 'stone', '#9ca3af');
  drawPixelGableRoof(ctx, ax, ay, 0.22, 0.74, 1.04, 1.0, 27, 12, 'shingle_brown', 'stone');
  const wPump = isoPt(ax, ay, 0.62, 1.7, 16);
  drawPixelWindow(ctx, wPump[0], wPump[1], false);

  // Large wooden waterwheel mounted on the east side
  const wc = isoPt(ax, ay, 1.38, 1.14, 16);
  ctx.strokeStyle = '#6b4222';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(wc[0], wc[1], 14, 18, 0.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#a47144';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(wc[0], wc[1]);
    ctx.lineTo(wc[0] + Math.cos(ang) * 14, wc[1] + Math.sin(ang) * 18);
    ctx.stroke();
  }
  // Water splash droplets at wheel base
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(wc[0] - 8, wc[1] + 14, 4, 2);
  ctx.fillRect(wc[0] + 2, wc[1] + 16, 5, 2);
  ctx.fillRect(wc[0] - 2, wc[1] + 12, 3, 2);

  // Elevated irrigation aqueduct spout
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.44, 1.56, 0.22, 10, 4, 'wood', '#7d5432');

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeMountainBeacon(): BakedSprite {
  const { canvas, ctx } = makeCanvas(148, 146);
  const ax = 74;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#646e63', '#525b51');

  // Stepped stone plinth & tapered signal tower
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.64, 1.64, 0, 8, 'stone', '#7b848e');
  drawPixelIsoBox(ctx, ax, ay, 0.36, 0.36, 1.28, 1.28, 8, 18, 'stone', '#8d96a0');
  drawPixelIsoBox(ctx, ax, ay, 0.48, 0.48, 1.04, 1.04, 26, 16, 'stone', '#9ca5b0');

  // Battlement platform rim
  drawPixelIsoBox(ctx, ax, ay, 0.4, 0.4, 1.2, 1.2, 42, 4, 'stone', '#6b7280');
  // Iron brazier & stacked firewood
  drawPixelIsoBox(ctx, ax, ay, 0.64, 0.64, 0.72, 0.72, 46, 5, 'wood', '#3f2a1d');

  // Blazing beacon flame
  const fp = isoPt(ax, ay, 1.0, 1.0, 52);
  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.moveTo(fp[0] - 9, fp[1] + 2);
  ctx.lineTo(fp[0] - 4, fp[1] - 14);
  ctx.lineTo(fp[0] + 1, fp[1] - 20);
  ctx.lineTo(fp[0] + 6, fp[1] - 11);
  ctx.lineTo(fp[0] + 9, fp[1] + 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(fp[0] - 5, fp[1] + 1);
  ctx.lineTo(fp[0], fp[1] - 13);
  ctx.lineTo(fp[0] + 5, fp[1] + 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(fp[0] - 2, fp[1] - 5, 4, 5);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeBorderOutpost(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 164);
  const ax = 106;
  const ay = 62;
  drawGroundPad(ctx, ax, ay, 3, 3, '#636c58', '#515a47');

  // Outer stone curtain wall perimeter
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 2.72, 0.34, 0, 14, 'stone', '#8b939d');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.34, 2.72, 0, 14, 'stone', '#838b95');
  drawPixelIsoBox(ctx, ax, ay, 2.52, 0.14, 0.34, 2.72, 0, 14, 'stone', '#838b95');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 2.52, 0.86, 0.34, 0, 14, 'stone', '#8b939d');
  drawPixelIsoBox(ctx, ax, ay, 2.0, 2.52, 0.86, 0.34, 0, 14, 'stone', '#8b939d');

  // Central keep & garrison hall
  drawPixelIsoBox(ctx, ax, ay, 0.72, 0.68, 1.56, 1.48, 0, 28, 'stone', '#9ca3af');
  drawPixelGableRoof(ctx, ax, ay, 0.68, 0.64, 1.64, 1.56, 28, 14, 'shingle_red', 'stone');
  const wOut1 = isoPt(ax, ay, 1.15, 2.16, 16);
  const wOut2 = isoPt(ax, ay, 1.75, 2.16, 16);
  drawPixelWindow(ctx, wOut1[0], wOut1[1], true);
  drawPixelWindow(ctx, wOut2[0], wOut2[1], true);

  // Corner watch turrets
  drawPixelIsoBox(ctx, ax, ay, 0.1, 0.1, 0.62, 0.62, 0, 24, 'stone', '#7c8590');
  drawPixelIsoBox(ctx, ax, ay, 2.28, 0.1, 0.62, 0.62, 0, 24, 'stone', '#7c8590');
  drawPixelIsoBox(ctx, ax, ay, 0.1, 2.28, 0.62, 0.62, 0, 22, 'stone', '#7c8590');
  drawPixelIsoBox(ctx, ax, ay, 2.28, 2.28, 0.62, 0.62, 0, 22, 'stone', '#7c8590');

  // Timber gate arch in front
  drawPixelIsoBox(ctx, ax, ay, 1.0, 2.54, 1.0, 0.28, 0, 12, 'wood', '#6e4727');

  // Frontier crimson & gold war banner
  const flagBase = isoPt(ax, ay, 1.5, 1.4, 42);
  ctx.fillStyle = '#475569';
  ctx.fillRect(flagBase[0], flagBase[1] - 18, 2, 20);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(flagBase[0] + 2, flagBase[1] - 18, 13, 8);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(flagBase[0] + 5, flagBase[1] - 15, 6, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}
