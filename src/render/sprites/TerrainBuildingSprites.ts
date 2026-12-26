import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawCrateStack,
  drawHdBox,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawPennantBanner,
  drawSpokedWheel,
  poly,
  pt,
} from './ArchitecturalForms';

export function bakeRiverDock(): BakedSprite {
  const hd = makeHdCanvas(158, 146, 79, 68);
  const { ctx, ax, ay } = hd;

  // Shimmering blue river cove harbor water pad
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#3c86ab', '#245d7c', 'rgba(18,46,66,0.45)');
  // Water ripples
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
  ctx.lineWidth = 1;
  const [wx, wy] = pt(ax, ay, 1.5, 1.68, 0);
  ctx.beginPath();
  ctx.moveTo(wx - 16, wy);
  ctx.lineTo(wx + 6, wy);
  ctx.moveTo(wx - 8, wy + 5);
  ctx.lineTo(wx + 16, wy + 5);
  ctx.stroke();

  // Heavy timber wharf pier deck supported by pilings
  drawHdBox(ctx, ax, ay, 0.08, 0.1, 1.78, 1.38, 3, 4.5, 'wood', '#a57543');
  ctx.strokeStyle = '#4a2d15';
  ctx.lineWidth = 2.6;
  for (const [gx, gy] of [
    [0.14, 1.48],
    [0.72, 1.48],
    [1.3, 1.48],
    [1.82, 1.48],
    [1.82, 0.9],
    [1.82, 0.25],
  ] as [number, number][]) {
    const [px, py] = pt(ax, ay, gx, gy, 0);
    ctx.beginPath();
    ctx.moveTo(px, py + 3);
    ctx.lineTo(px, py - 5);
    ctx.stroke();
  }

  // Harbor customs house with slate-blue roof & warm glowing window
  drawHdBox(ctx, ax, ay, 0.18, 0.16, 0.96, 0.88, 7.5, 20, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.18, 0.16, 0.96, 0.88, 27.5, 14, 'blue', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.58, 1.04, 7.5, 8, 11.5, 'left', true);
  drawHdWindow(ctx, ax, ay, 0.92, 1.04, 15, 6.5, 6.5, 'left', true);

  // Tall wooden swivel harbor cargo crane lifting a wooden crate!
  const [cbx, cby] = pt(ax, ay, 1.42, 0.44, 7.5);
  const [ctx2, cty2] = pt(ax, ay, 1.74, 1.08, 37);
  ctx.strokeStyle = '#5c3618';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cbx, cby);
  ctx.lineTo(cbx, cby - 28);
  ctx.lineTo(ctx2, cty2);
  ctx.moveTo(cbx, cby - 16);
  ctx.lineTo((cbx + ctx2) * 0.55, (cby - 28 + cty2) * 0.55);
  ctx.stroke();
  // Crane rope & suspended crate
  ctx.strokeStyle = '#dec494';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(ctx2, cty2);
  ctx.lineTo(ctx2, cty2 + 16);
  ctx.stroke();
  ctx.fillStyle = '#bd8547';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.fillRect(ctx2 - 5, cty2 + 13, 10, 9);
  ctx.strokeRect(ctx2 - 5, cty2 + 13, 10, 9);

  // Stacked harbor cargo crates & barrels on pier
  const [kx, ky] = pt(ax, ay, 1.38, 1.14, 7.5);
  drawCrateStack(ctx, kx, ky, 2);
  const [bx, by] = pt(ax, ay, 0.86, 1.24, 7.5);
  drawBarrelCluster(ctx, bx, by, 2);

  // Moored wooden river merchant barge beside front dock edge!
  const [mx, my] = pt(ax, ay, 0.82, 1.76, 0);
  ctx.fillStyle = '#7c4c23';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.95;
  poly(ctx, [
    [mx - 20, my - 1],
    [mx - 10, my - 7],
    [mx + 14, my - 5],
    [mx + 20, my + 1],
    [mx + 8, my + 6.5],
    [mx - 14, my + 4.5],
  ]);
  ctx.fill();
  ctx.stroke();
  // Cream canvas cargo tarp on barge
  ctx.fillStyle = '#f3e7cb';
  poly(ctx, [
    [mx - 8, my - 2],
    [mx + 8, my - 3],
    [mx + 6, my + 3],
    [mx - 10, my + 2],
  ]);
  ctx.fill();
  ctx.stroke();

  // Azure harbor pennant fluttering on roof
  const [fx, fy] = pt(ax, ay, 0.24, 0.24, 41);
  drawPennantBanner(ctx, fx, fy, 14, '#0284c7', '#e0f2fe');

  return hd.finish();
}

export function bakeWindPump(): BakedSprite {
  const hd = makeHdCanvas(156, 148, 78, 72);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#69994a', '#4d7734');

  // Stone irrigation sluice basin brimming with shimmering turquoise water
  drawHdBox(ctx, ax, ay, 0.14, 0.18, 1.72, 1.62, 0, 5.5, 'stone', '#a69d8f');
  drawHdBox(ctx, ax, ay, 0.24, 0.28, 1.48, 0.56, 5, 2, 'stone', '#38bdf8');

  // Main dressed-stone irrigation pump house with brown shingle roof
  drawHdBox(ctx, ax, ay, 0.24, 0.78, 0.96, 0.9, 5.5, 21, 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.24, 0.78, 0.96, 0.9, 26.5, 13, 'brown', 'stone', 'x');
  drawHdDoor(ctx, ax, ay, 0.7, 1.68, 5.5, 8, 11.5, 'left', true);
  drawHdWindow(ctx, ax, ay, 0.44, 1.68, 14, 5.5, 5.5, 'left', false);

  // Elevated wooden irrigation aqueduct flume pouring turquoise water!
  drawHdBox(ctx, ax, ay, 0.2, 0.44, 1.56, 0.22, 11, 4, 'wood', '#38bdf8');

  // Large iconic multi-spoked wooden waterwheel mounted on east side with splashing foam!
  const [wcX, wcY] = pt(ax, ay, 1.44, 1.18, 17);
  ctx.save();
  ctx.translate(wcX, wcY);
  ctx.scale(0.84, 1.18);
  drawSpokedWheel(ctx, 0, 0, 14);
  // Wooden water paddles around rim
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12.5, Math.sin(a) * 12.5);
    ctx.lineTo(Math.cos(a) * 16.5, Math.sin(a) * 16.5);
    ctx.stroke();
  }
  ctx.restore();

  // Foaming turquoise water splash droplets beneath waterwheel
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(wcX - 6, wcY + 15, 2.4, 0, Math.PI * 2);
  ctx.arc(wcX + 2, wcY + 17, 3, 0, Math.PI * 2);
  ctx.arc(wcX + 8, wcY + 14, 2, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}

export function bakeMountainBeacon(): BakedSprite {
  const hd = makeHdCanvas(156, 168, 78, 92);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#8b8a7d', '#68675c');

  // Stepped highland stone plinth & tapering signal beacon tower
  drawHdBox(ctx, ax, ay, 0.18, 0.18, 1.62, 1.62, 0, 9, 'dark_stone');
  drawHdBox(ctx, ax, ay, 0.36, 0.36, 1.26, 1.26, 9, 19, 'stone');
  drawHdBox(ctx, ax, ay, 0.48, 0.48, 1.02, 1.02, 28, 16, 'stone');
  // Overhanging crenellated brazier gallery platform
  drawHdBox(ctx, ax, ay, 0.38, 0.38, 1.22, 1.22, 44, 5, 'dark_stone', '#5e5b56');
  for (const [mx, my] of [
    [0.38, 0.38],
    [1.38, 0.38],
    [0.38, 1.38],
    [1.38, 1.38],
  ] as [number, number][]) {
    drawHdBox(ctx, ax, ay, mx, my, 0.22, 0.22, 49, 4.5, 'stone', '#d6cfc2');
  }

  // Iron brazier basket stacked with firewood logs
  drawHdBox(ctx, ax, ay, 0.66, 0.66, 0.66, 0.66, 49, 5, 'wood', '#3d2412');

  // Dramatic roaring multi-layered beacon fire!
  const [fx, fy] = pt(ax, ay, 1.0, 1.0, 55);
  ctx.save();
  // Warm glow halo
  const halo = ctx.createRadialGradient(fx, fy - 10, 2, fx, fy - 10, 24);
  halo.addColorStop(0, 'rgba(251, 146, 60, 0.65)');
  halo.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(fx, fy - 10, 24, 0, Math.PI * 2);
  ctx.fill();

  // Outer crimson-orange flame tongue
  ctx.fillStyle = '#ea580c';
  poly(ctx, [
    [fx - 10, fy + 2],
    [fx - 7, fy - 12],
    [fx - 2, fy - 24],
    [fx + 3, fy - 16],
    [fx + 7, fy - 22],
    [fx + 10, fy + 2],
  ]);
  ctx.fill();
  // Mid bright-gold flame core
  ctx.fillStyle = '#facc15';
  poly(ctx, [
    [fx - 6, fy + 1],
    [fx - 2, fy - 14],
    [fx + 2, fy - 16],
    [fx + 6, fy + 1],
  ]);
  ctx.fill();
  // White-hot inner flame
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.ellipse(fx, fy - 3, 3.2, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return hd.finish();
}

export function bakeBorderOutpost(): BakedSprite {
  const hd = makeHdCanvas(216, 186, 108, 84);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 3, 3, '#888c74', '#666a56', undefined, true);

  // Outer stone curtain wall perimeter
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 2.72, 0.32, 0, 15, 'stone');
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.32, 2.72, 0, 15, 'stone');
  drawHdBox(ctx, ax, ay, 2.54, 0.14, 0.32, 2.72, 0, 15, 'stone');
  drawHdBox(ctx, ax, ay, 0.14, 2.54, 0.88, 0.32, 0, 15, 'stone');
  drawHdBox(ctx, ax, ay, 1.98, 2.54, 0.88, 0.32, 0, 15, 'stone');

  // Four corner stone watch turrets with crenellated parapets
  for (const [tx, ty, th] of [
    [0.08, 0.08, 25],
    [2.3, 0.08, 25],
    [0.08, 2.3, 23],
    [2.3, 2.3, 23],
  ] as [number, number, number][]) {
    drawHdBox(ctx, ax, ay, tx, ty, 0.62, 0.62, 0, th, 'dark_stone', '#a69f95');
    drawHdBox(ctx, ax, ay, tx + 0.04, ty + 0.04, 0.2, 0.2, th, 4, 'stone');
    drawHdBox(ctx, ax, ay, tx + 0.38, ty + 0.38, 0.2, 0.2, th, 4, 'stone');
  }

  // Central fortified garrison keep with red shingle roof & glowing slits
  drawHdBox(ctx, ax, ay, 0.72, 0.66, 1.54, 1.44, 0, 29, 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.72, 0.66, 1.54, 1.44, 29, 16, 'red', 'stone', 'x');
  drawHdWindow(ctx, ax, ay, 1.14, 2.1, 16, 6.5, 7, 'left', true);
  drawHdWindow(ctx, ax, ay, 1.84, 2.1, 16, 6.5, 7, 'left', true);

  // Heavy arched iron-banded timber outpost gate in front wall
  drawHdBox(ctx, ax, ay, 1.0, 2.52, 1.0, 0.34, 0, 14, 'stone');
  drawHdDoor(ctx, ax, ay, 1.5, 2.86, 0, 12, 12, 'left', true, true);

  // Fluttering crimson & gold frontier war banner atop central keep!
  const [fx, fy] = pt(ax, ay, 1.5, 1.38, 45);
  drawPennantBanner(ctx, fx, fy, 18, '#dc2626', '#facc15');

  return hd.finish();
}
