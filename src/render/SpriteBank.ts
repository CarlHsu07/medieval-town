import { BuildingType, DepositType, RaiderClass, ResourceType, SeasonType, SoldierClass } from '../core/types';
import { RESOURCE_LIST, TUNIC_COLORS } from '../simulation/ResourceDef';
import {
  bakeBarracks,
  bakeGatehouse,
  bakePalisade,
  bakeRaiderSprite,
  bakeSoldierSprite,
  bakeStoneWall,
  bakeWatchtower,
} from './sprites/MilitarySprites';

export interface BakedSprite {
  canvas: HTMLCanvasElement;
  anchorX: number; // pixel X corresponding to footprint top-vertex (gx, gy)
  anchorY: number; // pixel Y corresponding to footprint top-vertex (gx, gy)
}

type TextureKind =
  | 'stone'
  | 'timber'
  | 'shingle_red'
  | 'shingle_orange'
  | 'shingle_green'
  | 'shingle_brown'
  | 'shingle_blue'
  | 'thatch'
  | 'wood';

function hash2d(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/**
 * Pixel-exact polygon scanline filler with procedural Hi-Bit medieval textures.
 * Zero anti-aliasing blur — every pixel lands on an integer coordinate.
 */
function fillPixelPoly(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  colorAt: (x: number, y: number, relX: number, relY: number) => string | null,
  outlineColor?: string
): void {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const x0 = Math.floor(minX);
  const x1 = Math.ceil(maxX);
  const y0 = Math.floor(minY);
  const y1 = Math.ceil(maxY);

  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  if (w <= 0 || h <= 0) return;

  const inside = new Uint8Array(w * h);

  for (let y = y0; y <= y1; y++) {
    const sy = y + 0.5;
    const nodes: number[] = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi < sy && yj >= sy) || (yj < sy && yi >= sy)) {
        nodes.push(xi + ((sy - yi) / (yj - yi)) * (xj - xi));
      }
    }
    nodes.sort((a, b) => a - b);
    for (let k = 0; k < nodes.length; k += 2) {
      if (k + 1 >= nodes.length) break;
      const startX = Math.max(x0, Math.floor(nodes[k]));
      const endX = Math.min(x1, Math.ceil(nodes[k + 1]) - 1);
      for (let x = startX; x <= endX; x++) {
        inside[(y - y0) * w + (x - x0)] = 1;
      }
    }
  }

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = (y - y0) * w + (x - x0);
      if (!inside[idx]) continue;

      if (outlineColor) {
        const isEdge =
          x === x0 ||
          x === x1 ||
          y === y0 ||
          y === y1 ||
          !inside[idx - 1] ||
          !inside[idx + 1] ||
          !inside[idx - w] ||
          !inside[idx + w];
        if (isEdge) {
          ctx.fillStyle = outlineColor;
          ctx.fillRect(x, y, 1, 1);
          continue;
        }
      }

      const col = colorAt(x, y, x - x0, y - y0);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

function textureColor(kind: TextureKind, x: number, y: number, shade: 'light' | 'mid' | 'dark'): string {
  const n = hash2d(x, y);
  switch (kind) {
    case 'stone': {
      const row = Math.floor(y / 4);
      const col = Math.floor((x + (row % 2) * 3) / 6);
      const isMortar = y % 4 === 0 || (x + (row % 2) * 3) % 6 === 0;
      if (isMortar) return shade === 'dark' ? '#4a433b' : '#5e564c';
      const brickTone = hash2d(col, row);
      if (shade === 'dark') return brickTone > 0.5 ? '#6e665c' : '#635b52';
      return brickTone > 0.65 ? '#9c9387' : brickTone > 0.3 ? '#8c8377' : '#7d756a';
    }
    case 'timber': {
      // Half-timbered medieval Tudor plaster + dark oak beams
      const beamY = y % 11 === 0 || y % 11 === 1;
      const beamX = x % 12 === 0 || x % 12 === 1;
      if (beamY || beamX) return shade === 'dark' ? '#422b18' : '#593b22';
      if (shade === 'dark') return n > 0.7 ? '#c2b398' : '#b8a88c';
      return n > 0.75 ? '#efe4cc' : n > 0.3 ? '#e4d6bb' : '#d8c9ac';
    }
    case 'wood': {
      const plankSeam = y % 3 === 0;
      if (plankSeam) return shade === 'dark' ? '#472d18' : '#5c3c21';
      if (shade === 'dark') return n > 0.6 ? '#6b4728' : '#5e3e22';
      return n > 0.65 ? '#96683c' : '#855a32';
    }
    case 'shingle_red': {
      const r = Math.floor(y / 3);
      const seam = y % 3 === 0 || (x + (r % 2) * 2) % 4 === 0;
      if (seam) return shade === 'dark' ? '#541a13' : '#6e231a';
      if (shade === 'dark') return n > 0.5 ? '#802b21' : '#73251c';
      return n > 0.6 ? '#b54233' : '#a1372a';
    }
    case 'shingle_orange': {
      const r = Math.floor(y / 3);
      const seam = y % 3 === 0 || (x + (r % 2) * 2) % 4 === 0;
      if (seam) return shade === 'dark' ? '#692a14' : '#85361b';
      if (shade === 'dark') return n > 0.5 ? '#9e4322' : '#8f3a1c';
      return n > 0.6 ? '#d46438' : '#bf532a';
    }
    case 'shingle_green': {
      const r = Math.floor(y / 3);
      const seam = y % 3 === 0 || (x + (r % 2) * 2) % 4 === 0;
      if (seam) return shade === 'dark' ? '#2c3b1c' : '#3a4d25';
      if (shade === 'dark') return n > 0.5 ? '#465c2d' : '#3d5226';
      return n > 0.6 ? '#648040' : '#567036';
    }
    case 'shingle_brown': {
      const r = Math.floor(y / 3);
      const seam = y % 3 === 0 || (x + (r % 2) * 2) % 4 === 0;
      if (seam) return shade === 'dark' ? '#3d2511' : '#523318';
      if (shade === 'dark') return n > 0.5 ? '#613d1e' : '#573619';
      return n > 0.6 ? '#875930' : '#784d27';
    }
    case 'shingle_blue': {
      const r = Math.floor(y / 3);
      const seam = y % 3 === 0 || (x + (r % 2) * 2) % 4 === 0;
      if (seam) return shade === 'dark' ? '#1e2c3d' : '#2a3d54';
      if (shade === 'dark') return n > 0.5 ? '#354d6b' : '#2d425c';
      return n > 0.6 ? '#4e6f96' : '#415e80';
    }
    case 'thatch': {
      const streak = (x + y * 2) % 3 === 0;
      if (shade === 'dark') return streak ? '#9e741c' : '#b38624';
      return streak ? '#c99b2c' : n > 0.5 ? '#e0b443' : '#d4a635';
    }
  }
}

/**
 * Helper to compute local diamond coordinates relative to anchor (ax, ay) for a sub-box.
 */
function isoPt(ax: number, ay: number, gx: number, gy: number, elev = 0): [number, number] {
  return [Math.round(ax + (gx - gy) * 32), Math.round(ay + (gx + gy) * 16 - elev)];
}

function drawPixelIsoBox(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  baseElev: number,
  heightPx: number,
  wallTex: TextureKind,
  topColor = '#c4b496'
): void {
  const t0 = isoPt(ax, ay, gx, gy, baseElev);
  const r0 = isoPt(ax, ay, gx + w, gy, baseElev);
  const b0 = isoPt(ax, ay, gx + w, gy + h, baseElev);
  const l0 = isoPt(ax, ay, gx, gy + h, baseElev);

  const t1 = isoPt(ax, ay, gx, gy, baseElev + heightPx);
  const r1 = isoPt(ax, ay, gx + w, gy, baseElev + heightPx);
  const b1 = isoPt(ax, ay, gx + w, gy + h, baseElev + heightPx);
  const l1 = isoPt(ax, ay, gx, gy + h, baseElev + heightPx);

  // Left wall (sunlit)
  fillPixelPoly(
    ctx,
    [l0, b0, b1, l1],
    (x, y) => textureColor(wallTex, x, y, 'light'),
    '#2a1b10'
  );
  // Right wall (shaded)
  fillPixelPoly(
    ctx,
    [b0, r0, r1, b1],
    (x, y) => textureColor(wallTex, x, y, 'dark'),
    '#24160c'
  );
  // Top cap
  fillPixelPoly(ctx, [t1, r1, b1, l1], () => topColor, '#2a1b10');
}

function drawPixelGableRoof(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  baseElev: number,
  ridgePx: number,
  roofTex: TextureKind,
  gableTex: TextureKind
): void {
  const t = isoPt(ax, ay, gx - 0.02, gy - 0.02, baseElev);
  const r = isoPt(ax, ay, gx + w + 0.02, gy - 0.02, baseElev);
  const b = isoPt(ax, ay, gx + w + 0.02, gy + h + 0.02, baseElev);
  const l = isoPt(ax, ay, gx - 0.02, gy + h + 0.02, baseElev);

  const ridgeBack: [number, number] = [Math.round((t[0] + l[0]) * 0.5), Math.round((t[1] + l[1]) * 0.5 - ridgePx)];
  const ridgeFront: [number, number] = [Math.round((r[0] + b[0]) * 0.5), Math.round((r[1] + b[1]) * 0.5 - ridgePx)];

  // Upper/back slope
  fillPixelPoly(
    ctx,
    [t, r, ridgeFront, ridgeBack],
    (x, y) => textureColor(roofTex, x, y, 'light'),
    '#29140c'
  );
  // Front/left slope
  fillPixelPoly(
    ctx,
    [l, b, ridgeFront, ridgeBack],
    (x, y) => textureColor(roofTex, x, y, 'dark'),
    '#24110a'
  );
  // Front gable triangle
  fillPixelPoly(
    ctx,
    [b, r, ridgeFront],
    (x, y) => textureColor(gableTex, x, y, 'dark'),
    '#2a1b10'
  );

  // Crisp 1px bright ridge cap
  ctx.fillStyle = '#e8c49a';
  const steps = Math.max(Math.abs(ridgeFront[0] - ridgeBack[0]), Math.abs(ridgeFront[1] - ridgeBack[1]));
  for (let i = 0; i <= steps; i++) {
    const px = Math.round(ridgeBack[0] + ((ridgeFront[0] - ridgeBack[0]) * i) / Math.max(1, steps));
    const py = Math.round(ridgeBack[1] + ((ridgeFront[1] - ridgeBack[1]) * i) / Math.max(1, steps));
    ctx.fillRect(px, py, 1, 1);
  }
}

function drawGroundPad(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  w: number,
  h: number,
  padColor: string,
  ditherColor: string
): void {
  const pts = [
    isoPt(ax, ay, 0.04, 0.04),
    isoPt(ax, ay, w - 0.04, 0.04),
    isoPt(ax, ay, w - 0.04, h - 0.04),
    isoPt(ax, ay, 0.04, h - 0.04),
  ];
  fillPixelPoly(ctx, pts, (x, y) => ((x + y) % 2 === 0 ? padColor : ditherColor));
}

function drawPixelWindow(ctx: CanvasRenderingContext2D, x: number, y: number, lit = true): void {
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(x - 1, y - 1, 6, 7);
  ctx.fillStyle = lit ? '#facc15' : '#4a6073';
  ctx.fillRect(x, y, 4, 5);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(x + 2, y, 1, 5);
  ctx.fillRect(x, y + 2, 4, 1);
  if (lit) {
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawPixelDoor(ctx: CanvasRenderingContext2D, x: number, y: number, w = 6, h = 10): void {
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 1);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#472a13';
  ctx.fillRect(x + Math.floor(w / 2), y, 1, h);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(x + w - 2, y + Math.floor(h / 2), 1, 1);
}

function drawPixelChimney(ctx: CanvasRenderingContext2D, x: number, y: number, h = 14): void {
  ctx.fillStyle = '#2a1b10';
  ctx.fillRect(x - 4, y - h - 1, 8, h + 2);
  for (let py = 0; py < h; py++) {
    for (let px = -3; px < 3; px++) {
      ctx.fillStyle = (px + py) % 3 === 0 ? '#5c4b42' : px < 0 ? '#8c7669' : '#705d52';
      ctx.fillRect(x + px, y - h + py, 1, 1);
    }
  }
  ctx.fillStyle = '#241710';
  ctx.fillRect(x - 3, y - h, 6, 1);
}

function bakeWarehouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 140);
  const ax = 70;
  const ay = 68;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(92,74,50,0.55)', 'rgba(72,56,36,0.45)');
  // Stone ground floor + Tudor timber upper floor
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.72, 1.72, 0, 14, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.64, 1.64, 14, 15, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.72, 1.72, 28, 22, 'shingle_red', 'timber');

  // Double cargo door on front-right wall
  const door = isoPt(ax, ay, 1.35, 1.85, 0);
  drawPixelDoor(ctx, door[0] - 4, door[1] - 12, 9, 11);

  // Lit upper windows
  const w1 = isoPt(ax, ay, 0.55, 1.85, 18);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 4, true);
  const w2 = isoPt(ax, ay, 1.05, 1.85, 18);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 4, true);

  // Stacked crates & barrels in front yard
  const crate = isoPt(ax, ay, 1.75, 1.4, 0);
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(crate[0] - 6, crate[1] - 7, 8, 7);
  ctx.fillStyle = '#a8743a';
  ctx.fillRect(crate[0] - 5, crate[1] - 6, 6, 5);
  ctx.fillStyle = '#784e22';
  ctx.fillRect(crate[0] - 5, crate[1] - 4, 6, 1);

  // Royal golden pennant on roof peak
  const peak = isoPt(ax, ay, 0.85, 0.85, 48);
  ctx.fillStyle = '#3b2514';
  ctx.fillRect(peak[0], peak[1] - 15, 2, 15);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(peak[0] + 2, peak[1] - 15, 9, 5);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(peak[0] + 2, peak[1] - 13, 9, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTownhouse(): BakedSprite {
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
  const w2 = isoPt(ax, ay, 1.15, 1.72, 12);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 3, true);

  const door = isoPt(ax, ay, 1.45, 1.25, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 10, 5, 9);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCottage(): BakedSprite {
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

  const door = isoPt(ax, ay, 0.78, 0.64, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 8, 4, 8);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeManorHouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;

  // Noble stone courtyard pad
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(116,104,88,0.58)', 'rgba(88,78,64,0.45)');

  // Courtyard low stone balustrade & hedges
  drawPixelIsoBox(ctx, ax, ay, 0.14, 2.52, 1.35, 0.24, 0, 5, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 2.52, 0.18, 0.24, 1.12, 0, 5, 'stone');

  // Grand main estate wing (stone base + upper Tudor timber + slate-blue roof)
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.2, 2.15, 1.28, 0, 10, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.2, 2.15, 1.28, 10, 22, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.18, 0.16, 2.23, 1.36, 31, 20, 'shingle_blue', 'timber');

  // Protruding stately east wing
  drawPixelIsoBox(ctx, ax, ay, 1.56, 1.15, 1.16, 1.46, 0, 8, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 1.56, 1.15, 1.16, 1.46, 8, 18, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 1.52, 1.12, 1.24, 1.52, 25, 16, 'shingle_blue', 'timber');

  // Dual Manor Chimneys
  const ch1 = isoPt(ax, ay, 0.68, 0.55, 42);
  drawPixelChimney(ctx, ch1[0], ch1[1], 14);
  const ch2 = isoPt(ax, ay, 2.08, 1.55, 34);
  drawPixelChimney(ctx, ch2[0], ch2[1], 12);

  // Glowing estate windows
  for (const [wx, wy, wz] of [
    [0.58, 1.5, 14],
    [1.12, 1.5, 14],
    [1.92, 2.62, 11],
    [2.36, 2.62, 11],
    [2.72, 1.85, 12],
  ] as const) {
    const pt = isoPt(ax, ay, wx, wy, wz);
    drawPixelWindow(ctx, pt[0] - 2, pt[1] - 3, true);
  }

  // Grand Manor Front Door
  const door = isoPt(ax, ay, 2.15, 2.62, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 11, 6, 11);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWoodcutter(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;

  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(88,68,42,0.5)', 'rgba(70,52,32,0.35)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.68, 0, 13, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 12, 11, 'shingle_green', 'wood');

  // Stacked logs beside cabin
  const st = isoPt(ax, ay, 0.25, 0.88, 0);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = '#2b180b';
    ctx.fillRect(st[0] - 6 + i * 3, st[1] - 3, 4, 4);
    ctx.fillStyle = '#c4935a';
    ctx.fillRect(st[0] - 5 + i * 3, st[1] - 2, 2, 2);
  }
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(st[0] - 4, st[1] - 6, 4, 4);
  ctx.fillStyle = '#d4a76a';
  ctx.fillRect(st[0] - 3, st[1] - 5, 2, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeSawmill(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  // Sawdust-covered timber yard
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(158,126,74,0.62)', 'rgba(128,98,54,0.52)');

  // Open-sided saw shed: back wood wall + sturdy corner posts (distinct from closed houses)
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 1.32, 0, 18, 'wood');
  const post1 = isoPt(ax, ay, 1.48, 0.22, 0);
  const post2 = isoPt(ax, ay, 1.48, 1.42, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(post1[0] - 2, post1[1] - 18, 4, 18);
  ctx.fillRect(post2[0] - 2, post2[1] - 18, 4, 18);

  // Log on cutting trestle + metallic saw wheel under open roof
  const saw = isoPt(ax, ay, 1.05, 0.92, 0);
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(saw[0] - 10, saw[1] - 5, 20, 4);
  ctx.fillStyle = '#c4935a';
  ctx.fillRect(saw[0] - 9, saw[1] - 4, 18, 2);
  // Circular steel sawblade
  ctx.fillStyle = '#475569';
  ctx.fillRect(saw[0] - 3, saw[1] - 11, 7, 7);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(saw[0] - 2, saw[1] - 10, 5, 5);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(saw[0], saw[1] - 8, 1, 1);

  // Wide overhanging timber shed roof
  drawPixelGableRoof(ctx, ax, ay, 0.1, 0.1, 1.45, 1.4, 17, 11, 'shingle_brown', 'wood');

  // Fresh golden stacked planks in front yard
  const pl = isoPt(ax, ay, 1.45, 1.62, 0);
  for (let layer = 0; layer < 4; layer++) {
    ctx.fillStyle = '#3b2412';
    ctx.fillRect(pl[0] - 12, pl[1] - 4 - layer * 3, 20, 4);
    ctx.fillStyle = layer % 2 === 0 ? '#f0cf8c' : '#d4a76a';
    ctx.fillRect(pl[0] - 11, pl[1] - 3 - layer * 3, 18, 2);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  // Plowed fertile earth diamond
  const earth = [
    isoPt(ax, ay, 0.04, 0.04),
    isoPt(ax, ay, 1.96, 0.04),
    isoPt(ax, ay, 1.96, 1.96),
    isoPt(ax, ay, 0.04, 1.96),
  ];
  fillPixelPoly(
    ctx,
    earth,
    (x, y) => ((x + y * 2) % 4 === 0 ? '#5c4323' : (x + y) % 2 === 0 ? '#785a32' : '#6b4f2b'),
    '#3d2b15'
  );

  // Dense fine micro-pixel golden wheat stalks across field
  for (let gy = 0.22; gy <= 1.82; gy += 0.22) {
    for (let gx = 0.22; gx <= 1.82; gx += 0.22) {
      if (gx < 1.05 && gy < 1.05) continue; // reserve for barn
      const pt = isoPt(ax, ay, gx, gy, 0);
      const h = 6 + Math.floor(hash2d(Math.round(gx * 10), Math.round(gy * 10)) * 3);
      ctx.fillStyle = '#a17316';
      ctx.fillRect(pt[0], pt[1] - h + 2, 1, h - 2);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(pt[0], pt[1] - h, 2, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(pt[0], pt[1] - h, 1, 1);
    }
  }

  // Cozy thatched barn in back corner
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.12, 0.88, 0.88, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.1, 0.1, 0.92, 0.92, 14, 12, 'thatch', 'wood');
  const door = isoPt(ax, ay, 0.55, 1.0, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 9, 5, 8);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeBakery(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(110,92,66,0.52)', 'rgba(86,70,48,0.42)');
  // Compact bakery hall on back-left
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.16, 1.18, 1.24, 0, 9, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.16, 1.18, 1.24, 9, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.14, 1.22, 1.28, 21, 15, 'shingle_orange', 'timber');

  // Protruding round domed brick bread oven on front-right!
  const ovenBase = isoPt(ax, ay, 1.52, 0.96, 0);
  for (let dy = -14; dy <= 2; dy++) {
    for (let dx = -10; dx <= 10; dx++) {
      const rx = dx / 10;
      const ry = (dy + 4) / 11;
      if (dy <= 2 && rx * rx + ry * ry <= 1) {
        const edge = rx * rx + ry * ry > 0.78 || dy === 2;
        ctx.fillStyle = edge
          ? '#3d1c14'
          : (dx + dy) % 3 === 0
            ? '#8c3b2b'
            : dx < 0
              ? '#c45b43'
              : '#a64732';
        ctx.fillRect(ovenBase[0] + dx, ovenBase[1] + dy, 1, 1);
      }
    }
  }
  // Tall brick oven chimney rising out of dome
  drawPixelChimney(ctx, ovenBase[0], ovenBase[1] - 12, 16);

  // Glowing oven firebox arch
  ctx.fillStyle = '#29120c';
  ctx.fillRect(ovenBase[0] - 4, ovenBase[1] - 6, 8, 7);
  ctx.fillStyle = working ? '#fb923c' : '#1c120d';
  ctx.fillRect(ovenBase[0] - 3, ovenBase[1] - 5, 6, 6);
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(ovenBase[0] - 2, ovenBase[1] - 3, 4, 3);
  }

  // Front bread display stall with golden loaves & white flour sack
  const stall = isoPt(ax, ay, 0.78, 1.66, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(stall[0] - 10, stall[1] - 6, 18, 6);
  ctx.fillStyle = '#96683c';
  ctx.fillRect(stall[0] - 9, stall[1] - 5, 16, 4);
  // Golden loaves
  ctx.fillStyle = '#eab308';
  ctx.fillRect(stall[0] - 8, stall[1] - 8, 5, 3);
  ctx.fillRect(stall[0] - 1, stall[1] - 8, 5, 3);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(stall[0] - 7, stall[1] - 8, 3, 1);
  ctx.fillRect(stall[0], stall[1] - 8, 3, 1);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTree(isPine: boolean, scaleTier: number, winter = false): BakedSprite {
  const { canvas, ctx } = makeCanvas(44, 52);
  const ax = 22;
  const ay = 40;

  // Tier 0: Felled tree stump (treeHealth <= 15)
  if (scaleTier === 0) {
    // Contact shadow & sawdust chips
    ctx.fillStyle = 'rgba(18,32,14,0.38)';
    ctx.fillRect(ax - 5, ay + 1, 11, 3);
    ctx.fillStyle = '#d4a76a';
    ctx.fillRect(ax - 7, ay + 1, 2, 1);
    ctx.fillRect(ax + 6, ay, 2, 1);
    ctx.fillRect(ax + 4, ay + 3, 2, 1);
    // Cut brown stump with root flares
    ctx.fillStyle = '#2b180b';
    ctx.fillRect(ax - 5, ay - 4, 10, 6);
    ctx.fillRect(ax - 6, ay, 2, 2);
    ctx.fillRect(ax + 4, ay, 2, 2);
    ctx.fillStyle = '#6b4226';
    ctx.fillRect(ax - 4, ay - 3, 4, 4);
    ctx.fillStyle = '#4e2e18';
    ctx.fillRect(ax, ay - 3, 4, 4);
    // Pale cut wood-ring top (or snow-dusted in winter)
    ctx.fillStyle = winter ? '#e2e8f0' : '#e5c185';
    ctx.fillRect(ax - 4, ay - 5, 8, 2);
    ctx.fillStyle = winter ? '#94a3b8' : '#b8884f';
    ctx.fillRect(ax - 1, ay - 5, 2, 1);
    return { canvas, anchorX: ax, anchorY: ay };
  }

  // Tier 1: Small regenerating sapling (treeHealth 16..49)
  if (scaleTier === 1) {
    ctx.fillStyle = 'rgba(18,32,14,0.32)';
    ctx.fillRect(ax - 4, ay, 8, 2);
    ctx.fillStyle = '#5c3a1e';
    ctx.fillRect(ax - 1, ay - 7, 2, 8);
    // Fresh bright-green sprout leaves (or frosted in winter)
    ctx.fillStyle = winter ? '#475569' : '#1f4d1c';
    ctx.fillRect(ax - 4, ay - 13, 8, 7);
    ctx.fillStyle = winter ? '#cbd5e1' : '#65a30d';
    ctx.fillRect(ax - 3, ay - 12, 6, 5);
    ctx.fillStyle = winter ? '#f8fafc' : '#a3e635';
    ctx.fillRect(ax - 2, ay - 12, 3, 2);
    return { canvas, anchorX: ax, anchorY: ay };
  }

  const scale = scaleTier === 2 ? 0.74 : 1.0;

  // Dithered ground shadow
  for (let y = -4; y <= 4; y++) {
    for (let x = -11; x <= 11; x++) {
      if ((x * x) / (11 * 11 * scale * scale) + (y * y) / (4.5 * 4.5 * scale * scale) <= 1) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = 'rgba(18,32,14,0.4)';
          ctx.fillRect(ax + x + 2, ay + y + 1, 1, 1);
        }
      }
    }
  }

  // Pixel bark trunk
  const tw = Math.max(2, Math.round(4 * scale));
  const th = Math.round(12 * scale);
  for (let py = 0; py < th; py++) {
    for (let px = -Math.floor(tw / 2); px < Math.ceil(tw / 2); px++) {
      ctx.fillStyle = px < 0 ? '#734b2b' : '#52341c';
      ctx.fillRect(ax + px, ay - py, 1, 1);
    }
  }

  if (isPine) {
    const tiers = [
      { y: -9, r: 12, h: 12 },
      { y: -17, r: 9.5, h: 11 },
      { y: -24, r: 6.5, h: 10 },
    ];
    for (const t of tiers) {
      const topY = Math.round(ay + (t.y - t.h) * scale);
      const botY = Math.round(ay + t.y * scale);
      const halfW = Math.round(t.r * scale);
      const midY = Math.round((topY + botY) * 0.55);
      fillPixelPoly(
        ctx,
        [
          [ax, topY],
          [ax + halfW, botY],
          [ax - halfW, botY],
        ],
        (x, y) => {
          const n = hash2d(x, y);
          const lit = x < ax + 1;
          if (winter && (y < midY || (y < midY + 2 && n > 0.45))) {
            return lit ? '#f8fafc' : '#cbd5e1';
          }
          if (lit) return n > 0.55 ? '#4c8c42' : '#3d7535';
          return n > 0.6 ? '#33662c' : '#264d21';
        },
        winter ? '#334155' : '#1b3617'
      );
    }
  } else {
    // Oak canopy with 4-tone dithered clusters (snow-dusted top in winter)
    const blobs = [
      { cx: -5, cy: -17, r: 8 },
      { cx: 6, cy: -16, r: 7.5 },
      { cx: 0, cy: -22, r: 9 },
    ];
    for (const b of blobs) {
      const bcx = Math.round(ax + b.cx * scale);
      const bcy = Math.round(ay + b.cy * scale);
      const r = Math.round(b.r * scale);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > r * r) continue;
          const x = bcx + dx;
          const y = bcy + dy;
          if (d2 >= (r - 1.1) * (r - 1.1)) {
            ctx.fillStyle = winter ? '#475569' : '#1d3819';
          } else {
            const n = hash2d(x, y);
            const sun = dx + dy < -1;
            if (winter) {
              if (dy < -1 || (dy < 2 && n > 0.4)) {
                ctx.fillStyle = sun ? '#f8fafc' : '#dbeafe';
              } else {
                ctx.fillStyle = n > 0.5 ? '#64748b' : '#475569';
              }
            } else {
              if (sun) ctx.fillStyle = n > 0.5 ? '#61a34b' : '#4f8c3d';
              else ctx.fillStyle = n > 0.55 ? '#3e7532' : '#2e5925';
            }
          }
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTownie(tunicColor: string, stepFrame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(18, 26);
  const ax = 9;
  const ay = 22;

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(ax - 4, ay, 8, 2);
  ctx.fillRect(ax - 3, ay - 1, 6, 1);

  const bob = stepFrame === 1 ? -1 : 0;

  // Legs / boots
  ctx.fillStyle = '#3b2414';
  if (stepFrame === 0) {
    ctx.fillRect(ax - 2, ay - 3, 2, 3);
    ctx.fillRect(ax + 1, ay - 3, 2, 3);
  } else {
    ctx.fillRect(ax - 3, ay - 3, 2, 3);
    ctx.fillRect(ax + 2, ay - 4, 2, 3);
  }

  // Tunic body with 1px dark outline & belt
  ctx.fillStyle = '#24140a';
  ctx.fillRect(ax - 4, ay - 11 + bob, 8, 9);
  ctx.fillStyle = tunicColor;
  ctx.fillRect(ax - 3, ay - 10 + bob, 6, 7);
  // Leather belt
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(ax - 3, ay - 6 + bob, 6, 1);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(ax, ay - 6 + bob, 1, 1);

  // Head + hair/cap
  ctx.fillStyle = '#24140a';
  ctx.fillRect(ax - 3, ay - 16 + bob, 6, 6);
  ctx.fillStyle = '#f2cfa9';
  ctx.fillRect(ax - 2, ay - 14 + bob, 4, 3);
  ctx.fillStyle = '#5c3b20';
  ctx.fillRect(ax - 2, ay - 15 + bob, 4, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeDepositVein(variant: number, deposit: DepositType = 'stone'): BakedSprite {
  const { canvas, ctx } = makeCanvas(56, 44);
  const ax = 28;
  const ay = 28;

  if (deposit === 'clay') {
    // Terraced muddy terracotta riverbank clay mound & excavation pit
    for (let y = -7; y <= 6; y++) {
      for (let x = -16; x <= 16; x++) {
        const d = (x * x) / 256 + (y * y) / 36;
        if (d <= 1) {
          const n = hash2d(x + variant * 7, y);
          if (d > 0.85) ctx.fillStyle = '#451a03';
          else if (y < -1 && x < 2) ctx.fillStyle = n > 0.5 ? '#d97706' : '#c2410c';
          else ctx.fillStyle = n > 0.5 ? '#9a3412' : '#7c2d12';
          ctx.fillRect(ax + x, ay + y, 1, 1);
        }
      }
    }
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(ax - 7, ay - 3, 5, 2);
    ctx.fillRect(ax + 1, ay - 2, 4, 2);
    return { canvas, anchorX: ax, anchorY: ay };
  }

  // Dithered shadow
  for (let y = -5; y <= 5; y++) {
    for (let x = -16; x <= 16; x++) {
      if ((x * x) / 256 + (y * y) / 25 <= 1 && (x + y) % 2 === 0) {
        ctx.fillStyle = 'rgba(20,24,28,0.42)';
        ctx.fillRect(ax + x + 2, ay + y + 2, 1, 1);
      }
    }
  }

  const rocks =
    variant % 2 === 0
      ? [
          [
            [ax - 13, ay + 2],
            [ax - 6, ay - 12],
            [ax + 5, ay - 10],
            [ax + 12, ay + 1],
            [ax + 2, ay + 5],
          ],
          [
            [ax - 4, ay + 3],
            [ax + 3, ay - 6],
            [ax + 14, ay - 2],
            [ax + 11, ay + 5],
          ],
        ]
      : [
          [
            [ax - 12, ay + 1],
            [ax - 2, ay - 14],
            [ax + 10, ay - 7],
            [ax + 13, ay + 3],
            [ax - 1, ay + 5],
          ],
        ];

  for (const poly of rocks) {
    fillPixelPoly(
      ctx,
      poly as [number, number][],
      (x, y) => {
        const n = hash2d(x, y);
        if (deposit === 'iron' && n > 0.8) {
          return x < ax ? '#ea580c' : '#9a3412';
        }
        if (deposit === 'gold' && n > 0.82) {
          return x < ax ? '#fef08a' : '#eab308';
        }
        if (deposit === 'iron') {
          return x < ax ? (n > 0.6 ? '#78716c' : '#57534e') : '#3f3f46';
        }
        if (deposit === 'gold') {
          return x < ax ? (n > 0.65 ? '#94a3b8' : '#64748b') : '#334155';
        }
        if (x < ax) return n > 0.72 ? '#cbd5e1' : n > 0.3 ? '#94a3b8' : '#7c8a99';
        return n > 0.65 ? '#64748b' : '#475569';
      },
      '#1e293b'
    );
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWell(): BakedSprite {
  const { canvas, ctx } = makeCanvas(72, 76);
  const ax = 36;
  const ay = 38;

  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(110,104,92,0.55)', 'rgba(90,84,74,0.45)');
  // Stone well rim
  drawPixelIsoBox(ctx, ax, ay, 0.24, 0.24, 0.52, 0.52, 0, 8, 'stone', '#38bdf8');
  // Wooden canopy posts
  const p1 = isoPt(ax, ay, 0.26, 0.5, 8);
  const p2 = isoPt(ax, ay, 0.74, 0.5, 8);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(p1[0] - 1, p1[1] - 12, 2, 12);
  ctx.fillRect(p2[0] - 1, p2[1] - 12, 2, 12);
  // Mini roof
  drawPixelGableRoof(ctx, ax, ay, 0.2, 0.2, 0.6, 0.6, 18, 8, 'shingle_brown', 'wood');
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeQuarry(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(105,108,112,0.6)', 'rgba(84,88,92,0.5)');
  // Timber quarry office shed
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.95, 0.95, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.99, 0.99, 14, 11, 'shingle_brown', 'wood');

  // Stacked cut stone blocks in yard
  drawPixelIsoBox(ctx, ax, ay, 1.15, 0.35, 0.62, 0.55, 0, 7, 'stone', '#cbd5e1');
  drawPixelIsoBox(ctx, ax, ay, 1.25, 1.15, 0.55, 0.55, 0, 6, 'stone', '#cbd5e1');

  // Wooden crane hoist
  const cr = isoPt(ax, ay, 0.55, 1.45, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(cr[0] - 1, cr[1] - 26, 3, 26);
  ctx.fillRect(cr[0], cr[1] - 26, 16, 2);
  ctx.fillStyle = '#d4a76a';
  ctx.fillRect(cr[0] + 13, cr[1] - 24, 1, 14);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(cr[0] + 10, cr[1] - 11, 7, 5);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeFisherman(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;

  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(98,78,52,0.58)', 'rgba(78,60,38,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.68, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.72, 11, 10, 'shingle_blue', 'wood');

  // Fish barrel & fishing pole
  const b = isoPt(ax, ay, 0.72, 0.86, 0);
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(b[0] - 4, b[1] - 6, 7, 6);
  ctx.fillStyle = '#855a32';
  ctx.fillRect(b[0] - 3, b[1] - 5, 5, 4);
  ctx.fillStyle = '#60a5fa';
  ctx.fillRect(b[0] - 2, b[1] - 6, 3, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWindmill(frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 146);
  const ax = 70;
  const ay = 78;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(96,82,56,0.48)', 'rgba(76,64,44,0.38)');
  // Tall stone base + timber mill tower
  drawPixelIsoBox(ctx, ax, ay, 0.4, 0.4, 1.2, 1.2, 0, 16, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.5, 0.5, 1.0, 1.0, 16, 22, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.46, 0.46, 1.08, 1.08, 37, 14, 'shingle_brown', 'wood');

  const door = isoPt(ax, ay, 1.0, 1.6, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 9);

  // Rotating wooden lattice sails on front-left facade
  const hub = isoPt(ax, ay, 0.65, 1.52, 34);
  const hx = hub[0];
  const hy = hub[1];
  const diag = frame % 2 === 1;
  const arms: [number, number][] = diag
    ? [
        [15, -15],
        [-15, 15],
        [15, 15],
        [-15, -15],
      ]
    : [
        [0, -21],
        [0, 21],
        [21, 0],
        [-21, 0],
      ];

  for (const [dx, dy] of arms) {
    const steps = 20;
    for (let s = 2; s <= steps; s++) {
      const px = Math.round(hx + (dx * s) / steps);
      const py = Math.round(hy + (dy * s) / steps);
      ctx.fillStyle = '#3b2412';
      ctx.fillRect(px, py, 2, 2);
      if (s > 5) {
        // Cream cloth sail lattice beside spar
        ctx.fillStyle = s % 2 === 0 ? '#f5eedc' : '#d6ccb4';
        ctx.fillRect(px + (dy >= 0 ? 2 : -2), py + (dx >= 0 ? -2 : 2), 2, 2);
      }
    }
  }
  ctx.fillStyle = '#24140a';
  ctx.fillRect(hx - 2, hy - 2, 5, 5);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(hx - 1, hy - 1, 3, 3);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTavern(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 140);
  const ax = 70;
  const ay = 68;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(88,72,54,0.5)', 'rgba(68,54,40,0.4)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 1.66, 1.6, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.16, 1.7, 1.64, 12, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.14, 1.74, 1.68, 27, 20, 'shingle_blue', 'timber');

  const ch = isoPt(ax, ay, 0.6, 0.55, 36);
  drawPixelChimney(ctx, ch[0], ch[1], 14);

  const w1 = isoPt(ax, ay, 0.55, 1.8, 16);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  const w2 = isoPt(ax, ay, 1.15, 1.8, 16);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 3, true);

  const door = isoPt(ax, ay, 1.38, 1.78, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 11, 7, 10);

  // Hanging golden mug tavern sign
  const sign = isoPt(ax, ay, 1.85, 1.35, 13);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(sign[0], sign[1], 7, 1);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(sign[0] + 2, sign[1] + 1, 5, 6);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(sign[0] + 2, sign[1] + 1, 5, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeMarket(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 126);
  const ax = 68;
  const ay = 60;

  // Stone cobblestone market plaza
  const plaza = [
    isoPt(ax, ay, 0.04, 0.04),
    isoPt(ax, ay, 1.96, 0.04),
    isoPt(ax, ay, 1.96, 1.96),
    isoPt(ax, ay, 0.04, 1.96),
  ];
  fillPixelPoly(
    ctx,
    plaza,
    (x, y) => ((x + y) % 3 === 0 ? '#a8a29e' : (x * 2 + y) % 2 === 0 ? '#8c8680' : '#78716c'),
    '#44403c'
  );

  // Two striped medieval merchant stalls
  const stalls = [
    { gx: 0.18, gy: 0.18, w: 0.78, h: 0.72, stripe: '#b91c1c' },
    { gx: 1.05, gy: 0.22, w: 0.78, h: 0.72, stripe: '#1d4ed8' },
    { gx: 0.25, gy: 1.08, w: 0.8, h: 0.7, stripe: '#15803d' },
  ];
  for (const s of stalls) {
    drawPixelIsoBox(ctx, ax, ay, s.gx, s.gy, s.w, s.h, 0, 7, 'wood', '#eab308');
    // Awning posts + striped canopy
    const t = isoPt(ax, ay, s.gx, s.gy, 15);
    const r = isoPt(ax, ay, s.gx + s.w, s.gy, 15);
    const b = isoPt(ax, ay, s.gx + s.w, s.gy + s.h, 13);
    const l = isoPt(ax, ay, s.gx, s.gy + s.h, 13);
    fillPixelPoly(
      ctx,
      [t, r, b, l],
      (x) => (Math.floor(x / 3) % 2 === 0 ? s.stripe : '#f8f4e6'),
      '#29140c'
    );
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeChurch(): BakedSprite {
  const { canvas, ctx } = makeCanvas(144, 162);
  const ax = 72;
  const ay = 90;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(98,94,88,0.52)', 'rgba(78,74,68,0.42)');
  // Stone nave hall
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.22, 1.56, 1.48, 0, 24, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.18, 0.2, 1.6, 1.52, 23, 18, 'shingle_blue', 'stone');

  // Tall front bell tower & spire
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.24, 0.76, 0.76, 22, 24, 'stone');
  const t = isoPt(ax, ay, 0.22, 0.24, 46);
  const r = isoPt(ax, ay, 0.98, 0.24, 46);
  const b = isoPt(ax, ay, 0.98, 1.0, 46);
  const l = isoPt(ax, ay, 0.22, 1.0, 46);
  const apex: [number, number] = [Math.round((t[0] + b[0]) * 0.5), Math.round((t[1] + b[1]) * 0.5 - 26)];

  fillPixelPoly(ctx, [l, b, apex], (x, y) => textureColor('shingle_blue', x, y, 'dark'), '#1e293b');
  fillPixelPoly(ctx, [b, r, apex], (x, y) => textureColor('shingle_blue', x, y, 'light'), '#1e293b');

  // Golden cross atop spire
  ctx.fillStyle = '#facc15';
  ctx.fillRect(apex[0], apex[1] - 9, 2, 9);
  ctx.fillRect(apex[0] - 3, apex[1] - 6, 8, 2);

  // Stained glass rose window & arched oak portal
  const rose = isoPt(ax, ay, 1.38, 1.68, 15);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(rose[0] - 4, rose[1] - 4, 8, 8);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(rose[0] - 3, rose[1] - 3, 6, 6);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(rose[0] - 1, rose[1] - 1, 2, 2);

  const door = isoPt(ax, ay, 1.38, 1.7, 0);
  drawPixelDoor(ctx, door[0] - 4, door[1] - 11, 8, 10);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeFestivalPillar(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(92,130,66,0.58)', 'rgba(68,98,48,0.48)');

  // Circular cobblestone dance court & flower beds
  const court = [
    isoPt(ax, ay, 0.28, 0.28),
    isoPt(ax, ay, 2.72, 0.28),
    isoPt(ax, ay, 2.72, 2.72),
    isoPt(ax, ay, 0.28, 2.72),
  ];
  fillPixelPoly(
    ctx,
    court,
    (x, y) => ((x + y) % 4 === 0 ? '#a8a29e' : '#78716c'),
    '#44403c'
  );

  // Corner flower/ribbon stands
  for (const [fx, fy, col] of [
    [0.55, 0.55, '#f43f5e'],
    [2.45, 0.55, '#f59e0b'],
    [0.55, 2.45, '#3b82f6'],
    [2.45, 2.45, '#22c55e'],
  ] as [number, number, string][]) {
    const p = isoPt(ax, ay, fx, fy, 0);
    ctx.fillStyle = '#5c381c';
    ctx.fillRect(p[0] - 5, p[1] - 4, 10, 5);
    ctx.fillStyle = col;
    ctx.fillRect(p[0] - 4, p[1] - 7, 8, 4);
  }

  // Central stone plinth & tall Maypole pillar with bright festival ribbons
  drawPixelIsoBox(ctx, ax, ay, 1.15, 1.15, 0.7, 0.7, 0, 8, 'stone');
  const poleBase = isoPt(ax, ay, 1.5, 1.5, 8);
  const poleTop: [number, number] = [poleBase[0], poleBase[1] - 56];

  ctx.fillStyle = '#3b2412';
  ctx.fillRect(poleBase[0] - 3, poleTop[1], 6, 56);
  ctx.fillStyle = '#e5c185';
  ctx.fillRect(poleBase[0] - 2, poleTop[1] + 1, 4, 54);
  // Barber-pole festive stripe bands
  for (let y = poleTop[1] + 6; y < poleBase[1] - 4; y += 6) {
    ctx.fillStyle = (y / 6) % 2 === 0 ? '#dc2626' : '#facc15';
    ctx.fillRect(poleBase[0] - 2, y, 4, 2);
  }

  // Radiant crown hoop & colorful streaming ribbons
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(poleTop[0] - 10, poleTop[1] + 4, 20, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(poleTop[0] - 3, poleTop[1] - 4, 6, 6);

  const ribbonTargets = [
    [isoPt(ax, ay, 0.7, 2.1, 3), '#ef4444'],
    [isoPt(ax, ay, 2.2, 0.7, 3), '#38bdf8'],
    [isoPt(ax, ay, 2.1, 2.2, 3), '#facc15'],
    [isoPt(ax, ay, 0.8, 0.8, 3), '#f472b6'],
  ] as [[number, number], string][];
  for (const [end, col] of ribbonTargets) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(poleTop[0], poleTop[1] + 6);
    ctx.lineTo(end[0], end[1]);
    ctx.stroke();
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeGrandPlaza(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(130,110,88,0.6)', 'rgba(95,78,60,0.5)');

  // Grand checkerboard terracotta & sandstone plaza pavement
  const pad = [
    isoPt(ax, ay, 0.08, 0.08),
    isoPt(ax, ay, 2.92, 0.08),
    isoPt(ax, ay, 2.92, 2.92),
    isoPt(ax, ay, 0.08, 2.92),
  ];
  fillPixelPoly(
    ctx,
    pad,
    (x, y) => {
      const check = (Math.floor(x / 6) + Math.floor(y / 3)) % 2 === 0;
      return check ? '#d6c3a5' : '#b45309';
    },
    '#44403c'
  );

  // Corner festive canopies (harvest & gala pavilions)
  const booths: { gx: number; gy: number; stripe: string }[] = [
    { gx: 0.24, gy: 0.26, stripe: '#dc2626' },
    { gx: 2.02, gy: 0.26, stripe: '#2563eb' },
    { gx: 0.24, gy: 2.02, stripe: '#ca8a04' },
  ];
  for (const s of booths) {
    drawPixelIsoBox(ctx, ax, ay, s.gx, s.gy, 0.72, 0.72, 0, 8, 'wood', '#f5e6c8');
    const t = isoPt(ax, ay, s.gx, s.gy, 15);
    const r = isoPt(ax, ay, s.gx + 0.74, s.gy, 15);
    const b = isoPt(ax, ay, s.gx + 0.74, s.gy + 0.74, 13);
    const l = isoPt(ax, ay, s.gx, s.gy + 0.74, 13);
    fillPixelPoly(ctx, [t, r, b, l], (x) => (Math.floor(x / 3) % 2 === 0 ? s.stripe : '#fef3c7'), '#29140c');
  }

  // Central tiered fountain & royal banner spire
  drawPixelIsoBox(ctx, ax, ay, 1.05, 1.05, 0.9, 0.9, 0, 7, 'stone', '#38bdf8');
  drawPixelIsoBox(ctx, ax, ay, 1.3, 1.3, 0.4, 0.4, 7, 9, 'stone', '#bae6fd');
  const fTop = isoPt(ax, ay, 1.5, 1.5, 16);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(fTop[0] - 2, fTop[1] - 7, 4, 7);
  ctx.fillRect(fTop[0] - 5, fTop[1] - 5, 10, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeArena(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(116,96,68,0.62)', 'rgba(84,68,48,0.5)');

  // Outer perimeter grandstand tiers
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.12, 2.76, 0.56, 0, 16, 'stone', '#a89f91');
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.68, 0.56, 2.2, 0, 16, 'stone', '#a89f91');
  drawPixelIsoBox(ctx, ax, ay, 2.32, 0.68, 0.56, 2.2, 0, 14, 'stone', '#94a3b8');
  drawPixelIsoBox(ctx, ax, ay, 0.68, 2.36, 1.64, 0.52, 0, 11, 'stone', '#94a3b8');

  // Sandy tournament ground inside ring
  const sand = [
    isoPt(ax, ay, 0.68, 0.68, 1),
    isoPt(ax, ay, 2.32, 0.68, 1),
    isoPt(ax, ay, 2.32, 2.36, 1),
    isoPt(ax, ay, 0.68, 2.36, 1),
  ];
  fillPixelPoly(
    ctx,
    sand,
    (x, y) => ((x + y) % 5 === 0 ? '#d97706' : '#eab308'),
    '#78350f'
  );

  // Central wooden jousting tilt fence
  const f1 = isoPt(ax, ay, 0.9, 1.5, 2);
  const f2 = isoPt(ax, ay, 2.1, 1.5, 2);
  ctx.strokeStyle = '#5c381c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(f1[0], f1[1]);
  ctx.lineTo(f2[0], f2[1]);
  ctx.stroke();

  // Royal crimson & blue grandstands + banners
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.9, 0.58, 16, 10, 'shingle_red', 'timber');
  drawPixelGableRoof(ctx, ax, ay, 1.98, 0.12, 0.9, 0.58, 16, 10, 'shingle_blue', 'timber');
  for (const [bx, by, col] of [
    [0.2, 0.2, '#ef4444'],
    [2.75, 0.2, '#3b82f6'],
    [0.2, 2.75, '#facc15'],
    [2.75, 2.75, '#ef4444'],
  ] as [number, number, string][]) {
    const bp = isoPt(ax, ay, bx, by, 14);
    ctx.fillStyle = '#3b2412';
    ctx.fillRect(bp[0], bp[1] - 14, 2, 14);
    ctx.fillStyle = col;
    ctx.fillRect(bp[0] + 2, bp[1] - 14, 7, 5);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCathedral(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 196);
  const ax = 106;
  const ay = 92;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(98,94,88,0.58)', 'rgba(72,68,64,0.48)');

  // Grand stone transept & nave hall
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.45, 2.52, 1.9, 0, 26, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.18, 0.42, 2.6, 1.96, 25, 20, 'shingle_blue', 'stone');

  // Twin towering Gothic bell spires at front corners
  const drawSpire = (gx: number, gy: number) => {
    drawPixelIsoBox(ctx, ax, ay, gx, gy, 0.82, 0.82, 24, 32, 'stone');
    const t = isoPt(ax, ay, gx, gy, 56);
    const r = isoPt(ax, ay, gx + 0.82, gy, 56);
    const b = isoPt(ax, ay, gx + 0.82, gy + 0.82, 56);
    const l = isoPt(ax, ay, gx, gy + 0.82, 56);
    const apex: [number, number] = [
      Math.round((t[0] + b[0]) * 0.5),
      Math.round((t[1] + b[1]) * 0.5 - 26),
    ];
    fillPixelPoly(ctx, [l, b, apex], (x, y) => textureColor('shingle_blue', x, y, 'dark'), '#1e293b');
    fillPixelPoly(ctx, [b, r, apex], (x, y) => textureColor('shingle_blue', x, y, 'light'), '#1e293b');
    ctx.fillStyle = '#facc15';
    ctx.fillRect(apex[0] - 1, apex[1] - 8, 2, 8);
    ctx.fillRect(apex[0] - 3, apex[1] - 6, 6, 2);
  };
  drawSpire(0.24, 1.48);
  drawSpire(1.48, 0.24);

  // Stained glass rose window & grand arched cathedral portal
  const rose = isoPt(ax, ay, 1.85, 2.34, 18);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(rose[0] - 6, rose[1] - 6, 12, 12);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(rose[0] - 5, rose[1] - 5, 10, 10);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(rose[0] - 2, rose[1] - 2, 4, 4);

  const door = isoPt(ax, ay, 1.85, 2.36, 0);
  drawPixelDoor(ctx, door[0] - 5, door[1] - 14, 10, 14);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeHerbary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(72,110,56,0.55)', 'rgba(56,88,44,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.64, 0, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.72, 0.68, 11, 10, 'shingle_green', 'timber');
  // Herb planter boxes in front
  const p = isoPt(ax, ay, 0.45, 0.88, 0);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(p[0] - 6, p[1] - 3, 12, 3);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(p[0] - 5, p[1] - 5, 3, 2);
  ctx.fillStyle = '#c084fc';
  ctx.fillRect(p[0] + 1, p[1] - 5, 3, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeSheepFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#629440', '#588738');
  // Wooden pasture fence perimeter
  const corners = [
    isoPt(ax, ay, 0.08, 0.08),
    isoPt(ax, ay, 1.92, 0.08),
    isoPt(ax, ay, 1.92, 1.92),
    isoPt(ax, ay, 0.08, 1.92),
  ];
  ctx.strokeStyle = '#5c3c21';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1]);
  ctx.lineTo(corners[1][0], corners[1][1]);
  ctx.lineTo(corners[2][0], corners[2][1]);
  ctx.lineTo(corners[3][0], corners[3][1]);
  ctx.closePath();
  ctx.stroke();

  // Shepherd barn
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.85, 0.85, 0, 14, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.89, 0.89, 13, 11, 'shingle_orange', 'wood');

  // Tiny fluffy pixel sheep in pasture
  const sheepPts = [
    isoPt(ax, ay, 1.35, 0.65),
    isoPt(ax, ay, 0.65, 1.45),
    isoPt(ax, ay, 1.4, 1.4),
  ];
  for (const s of sheepPts) {
    ctx.fillStyle = '#24140a';
    ctx.fillRect(s[0] - 4, s[1] - 5, 8, 5);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(s[0] - 3, s[1] - 4, 6, 3);
    ctx.fillStyle = '#334155';
    ctx.fillRect(s[0] + 2, s[1] - 4, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeIronMine(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(84,88,94,0.62)', 'rgba(66,70,76,0.52)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.05, 1.0, 0, 16, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.09, 1.04, 15, 12, 'shingle_brown', 'stone');
  // Dark mine shaft portal + ore cart
  const portal = isoPt(ax, ay, 0.68, 1.18, 0);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(portal[0] - 5, portal[1] - 10, 10, 10);
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(portal[0] - 6, portal[1] - 11, 12, 2);

  const cart = isoPt(ax, ay, 1.42, 1.42, 0);
  ctx.fillStyle = '#334155';
  ctx.fillRect(cart[0] - 6, cart[1] - 6, 11, 6);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(cart[0] - 4, cart[1] - 8, 7, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCharcoalKiln(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(46,42,38,0.65)', 'rgba(32,28,26,0.55)');

  // Authentic medieval domed earthen charcoal mound (distinct dome silhouette)
  const center = isoPt(ax, ay, 0.5, 0.5, 0);
  for (let dy = -16; dy <= 5; dy++) {
    for (let dx = -15; dx <= 15; dx++) {
      const rx = dx / 15;
      const ry = (dy + 3) / 14;
      if (dy <= 4 && rx * rx + ry * ry <= 1) {
        const edge = rx * rx + ry * ry > 0.84 || dy === 4;
        const n = hash2d(center[0] + dx, center[1] + dy);
        ctx.fillStyle = edge
          ? '#18181b'
          : dx < -2
            ? n > 0.5
              ? '#52525b'
              : '#3f3f46'
            : n > 0.5
              ? '#333338'
              : '#27272a';
        ctx.fillRect(center[0] + dx, center[1] + dy, 1, 1);
      }
    }
  }
  // Top smoke vent rim
  ctx.fillStyle = '#09090b';
  ctx.fillRect(center[0] - 3, center[1] - 17, 6, 3);
  // Glowing charcoal ember slit
  ctx.fillStyle = '#09090b';
  ctx.fillRect(center[0] - 4, center[1] - 2, 8, 6);
  ctx.fillStyle = working ? '#f97316' : '#1f2937';
  ctx.fillRect(center[0] - 3, center[1] - 1, 6, 4);
  if (working) {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(center[0] - 1, center[1], 2, 2);
  }
  // Small log pile beside kiln
  const lg = isoPt(ax, ay, 0.16, 0.82, 0);
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(lg[0] - 4, lg[1] - 3, 7, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeBrewery(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 146);
  const ax = 70;
  const ay = 76;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(92,76,54,0.52)', 'rgba(72,58,40,0.42)');

  // Lower stone brew hall
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.18, 1.24, 1.38, 0, 14, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.16, 1.28, 1.42, 13, 12, 'shingle_orange', 'timber');

  // Distinctive medieval Oast-House conical malt kiln tower!
  drawPixelIsoBox(ctx, ax, ay, 1.06, 0.22, 0.72, 0.72, 0, 22, 'stone');
  const t = isoPt(ax, ay, 1.04, 0.2, 22);
  const r = isoPt(ax, ay, 1.8, 0.2, 22);
  const b = isoPt(ax, ay, 1.8, 0.96, 22);
  const l = isoPt(ax, ay, 1.04, 0.96, 22);
  const apex: [number, number] = [Math.round((t[0] + b[0]) * 0.5), Math.round((t[1] + b[1]) * 0.5 - 24)];
  fillPixelPoly(ctx, [l, b, apex], (x, y) => textureColor('shingle_red', x, y, 'dark'), '#24110a');
  fillPixelPoly(ctx, [b, r, apex], (x, y) => textureColor('shingle_red', x, y, 'light'), '#24110a');
  // White cowl vent at top of oast cone
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(apex[0] - 2, apex[1] - 4, 4, 4);
  ctx.fillRect(apex[0] + 1, apex[1] - 4, 4, 2);

  // Gleaming copper mash vat + oak ale barrels + blue water trough in courtyard
  const vat = isoPt(ax, ay, 1.48, 1.45, 0);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(vat[0] - 7, vat[1] - 10, 14, 10);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(vat[0] - 6, vat[1] - 9, 12, 8);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(vat[0] - 5, vat[1] - 8, 4, 6);
  // Water barrel beside vat
  const wb = isoPt(ax, ay, 0.92, 1.72, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(wb[0] - 4, wb[1] - 7, 8, 7);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(wb[0] - 3, wb[1] - 6, 6, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWeaver(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(94,80,62,0.5)', 'rgba(74,62,46,0.4)');

  // Timber weaving workshop on back half
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.42, 0.96, 0, 17, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.46, 1.0, 16, 13, 'shingle_blue', 'timber');

  // Open courtyard fabric drying rack draped with woven cloth sheets!
  const p1 = isoPt(ax, ay, 0.42, 1.56, 0);
  const p2 = isoPt(ax, ay, 1.56, 1.56, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(p1[0] - 1, p1[1] - 14, 2, 14);
  ctx.fillRect(p2[0] - 1, p2[1] - 14, 2, 14);
  // Crossbar + hanging woven fabric sheets (teal, cream, indigo)
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]) - 13, Math.abs(p2[0] - p1[0]) + 2, 2);
  const midX = Math.round((p1[0] + p2[0]) * 0.5);
  const midY = Math.round((p1[1] + p2[1]) * 0.5);
  ctx.fillStyle = '#0d9488';
  ctx.fillRect(midX - 11, midY - 12, 6, 10);
  ctx.fillStyle = '#5eead4';
  ctx.fillRect(midX - 10, midY - 11, 2, 8);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(midX - 3, midY - 12, 6, 10);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(midX + 1, midY - 11, 2, 8);
  ctx.fillStyle = '#3b82f6';
  ctx.fillRect(midX + 5, midY - 12, 6, 10);

  // Fluffy raw wool basket beside door
  const basket = isoPt(ax, ay, 1.64, 1.06, 0);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(basket[0] - 4, basket[1] - 5, 8, 5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(basket[0] - 3, basket[1] - 7, 6, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTailor(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 136);
  const ax = 69;
  const ay = 66;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(104,96,90,0.55)', 'rgba(84,78,72,0.45)');

  // Boutique stone ground + refined Tudor upper floor
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.16, 1.54, 1.44, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.18, 1.5, 1.4, 12, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.14, 1.58, 1.48, 24, 17, 'shingle_red', 'timber');

  // Striped burgundy-and-cream boutique awning over shopfront
  const awT = isoPt(ax, ay, 0.4, 1.58, 11);
  const awR = isoPt(ax, ay, 1.65, 1.58, 11);
  const awB = isoPt(ax, ay, 1.65, 1.92, 7);
  const awL = isoPt(ax, ay, 0.4, 1.92, 7);
  fillPixelPoly(
    ctx,
    [awT, awR, awB, awL],
    (x) => (Math.floor(x / 3) % 2 === 0 ? '#9f1239' : '#fef3c7'),
    '#3b0a18'
  );

  // Hanging colorful tailored tunics on display rack
  const rack = isoPt(ax, ay, 1.2, 1.78, 0);
  ctx.fillStyle = '#7e22ce';
  ctx.fillRect(rack[0] - 7, rack[1] - 7, 5, 6);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(rack[0] - 5, rack[1] - 5, 1, 4);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(rack[0] + 1, rack[1] - 7, 5, 6);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(rack[0] + 3, rack[1] - 5, 1, 4);

  const w1 = isoPt(ax, ay, 0.72, 1.58, 16);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  const w2 = isoPt(ax, ay, 1.24, 1.58, 16);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 3, true);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeBlacksmith(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(66,62,60,0.65)', 'rgba(48,46,44,0.55)');

  // Open-front stone forge shelter with massive dark chimney hood
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.18, 1.05, 0, 17, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.22, 1.09, 16, 13, 'shingle_brown', 'stone');
  // Thick black iron forge chimney
  const ch = isoPt(ax, ay, 0.55, 0.45, 24);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(ch[0] - 5, ch[1] - 19, 10, 20);
  ctx.fillStyle = '#334155';
  ctx.fillRect(ch[0] - 4, ch[1] - 18, 4, 18);

  // Outdoor stone hearth with glowing embers
  const hearth = isoPt(ax, ay, 0.88, 1.48, 0);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(hearth[0] - 7, hearth[1] - 10, 14, 10);
  ctx.fillStyle = '#57534e';
  ctx.fillRect(hearth[0] - 6, hearth[1] - 9, 12, 8);
  ctx.fillStyle = working ? '#f97316' : '#292524';
  ctx.fillRect(hearth[0] - 4, hearth[1] - 7, 8, 5);
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(hearth[0] - 2, hearth[1] - 6, 4, 3);
  }

  // Prominent steel anvil + blue quench barrel in front courtyard
  const anvil = isoPt(ax, ay, 1.56, 1.24, 0);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(anvil[0] - 5, anvil[1] - 6, 10, 6);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(anvil[0] - 6, anvil[1] - 8, 12, 3);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(anvil[0] - 5, anvil[1] - 8, 10, 1);

  const quench = isoPt(ax, ay, 1.46, 1.72, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(quench[0] - 4, quench[1] - 6, 8, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(quench[0] - 3, quench[1] - 5, 6, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeConstructionSite(w: number, h: number): BakedSprite {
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

function bakeHunterLodge(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(84,70,46,0.52)', 'rgba(64,52,34,0.42)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.64, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.72, 11, 11, 'shingle_green', 'wood');
  // Trophy antlers above door + drying hide rack
  const door = isoPt(ax, ay, 0.5, 0.8, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 8, 4, 7);
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(door[0] - 4, door[1] - 11, 2, 2);
  ctx.fillRect(door[0] + 2, door[1] - 11, 2, 2);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(door[0] - 1, door[1] - 10, 2, 1);

  const rack = isoPt(ax, ay, 0.86, 0.68, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(rack[0] - 4, rack[1] - 8, 8, 8);
  ctx.fillStyle = '#c28e5c';
  ctx.fillRect(rack[0] - 3, rack[1] - 7, 6, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeSmokehouse(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 142);
  const ax = 69;
  const ay = 72;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(78,64,50,0.56)', 'rgba(58,48,38,0.46)');

  // Tall stone + timber curing smokehouse tower
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.2, 1.38, 1.34, 0, 16, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.28, 0.26, 1.26, 1.22, 16, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.24, 0.22, 1.34, 1.3, 27, 16, 'shingle_brown', 'wood');
  // Tall smoking vent chimney
  const vent = isoPt(ax, ay, 0.85, 0.78, 42);
  drawPixelChimney(ctx, vent[0], vent[1], 14);

  // Smoking hearth firebox + log pile & hanging cured hams under eave
  const fire = isoPt(ax, ay, 0.86, 1.54, 0);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(fire[0] - 5, fire[1] - 8, 10, 8);
  ctx.fillStyle = working ? '#fb923c' : '#292524';
  ctx.fillRect(fire[0] - 3, fire[1] - 6, 6, 5);

  const rack = isoPt(ax, ay, 1.54, 1.48, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(rack[0] - 7, rack[1] - 12, 14, 2);
  ctx.fillRect(rack[0] - 7, rack[1] - 12, 2, 12);
  ctx.fillRect(rack[0] + 5, rack[1] - 12, 2, 12);
  // Hanging smoked hams
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(rack[0] - 4, rack[1] - 10, 3, 5);
  ctx.fillRect(rack[0] + 1, rack[1] - 10, 3, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTannery(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 134);
  const ax = 69;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(104,88,68,0.58)', 'rgba(84,70,54,0.48)');

  // Workshop shed at back-left
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.2, 0.98, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.24, 1.02, 14, 12, 'shingle_brown', 'wood');

  // Open courtyard tanning vats (stone-rimmed pits with oak-bark amber & clear water)
  const vat1 = isoPt(ax, ay, 0.56, 1.48, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(vat1[0] - 8, vat1[1] - 5, 16, 7);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(vat1[0] - 7, vat1[1] - 4, 14, 4);

  const vat2 = isoPt(ax, ay, 1.38, 1.18, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(vat2[0] - 7, vat2[1] - 5, 14, 7);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(vat2[0] - 6, vat2[1] - 4, 12, 4);

  // Stretched tanned leather frames standing in yard
  const fr = isoPt(ax, ay, 1.46, 1.66, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(fr[0] - 6, fr[1] - 11, 12, 11);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(fr[0] - 5, fr[1] - 10, 10, 8);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCobbler(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 134);
  const ax = 69;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(98,84,68,0.52)', 'rgba(78,66,52,0.42)');

  // Artisan timber cottage with green shingle roof
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.5, 1.44, 0, 10, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.46, 1.4, 10, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.54, 1.48, 22, 16, 'shingle_green', 'timber');

  // Shopfront display bench with polished leather boots
  const bench = isoPt(ax, ay, 0.85, 1.66, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(bench[0] - 8, bench[1] - 5, 16, 5);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(bench[0] - 6, bench[1] - 8, 4, 4);
  ctx.fillRect(bench[0] + 1, bench[1] - 8, 4, 4);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(bench[0] - 6, bench[1] - 8, 3, 1);
  ctx.fillRect(bench[0] + 1, bench[1] - 8, 3, 1);

  // Hanging boot shop sign
  const sign = isoPt(ax, ay, 1.72, 1.24, 14);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(sign[0], sign[1], 7, 1);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(sign[0] + 2, sign[1] + 1, 4, 5);
  ctx.fillRect(sign[0] + 2, sign[1] + 5, 6, 2);

  const door = isoPt(ax, ay, 1.38, 1.6, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 5, 9);
  const w1 = isoPt(ax, ay, 0.72, 1.6, 15);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWildlife(species: 'deer' | 'boar', frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(18, 18);
  const ax = 9;
  const ay = 14;
  const bob = frame === 1 ? -1 : 0;

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(ax - 4, ay, 8, 2);

  if (species === 'deer') {
    // Slender legs
    ctx.fillStyle = '#5c381c';
    ctx.fillRect(ax - 3, ay - 3, 1, 3);
    ctx.fillRect(ax + 2, ay - 3 - (frame % 2), 1, 3);
    // Russet body + white tail
    ctx.fillStyle = '#24140a';
    ctx.fillRect(ax - 4, ay - 7 + bob, 8, 5);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(ax - 3, ay - 6 + bob, 6, 3);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(ax - 4, ay - 6 + bob, 1, 2);
    // Neck, head & tiny antlers
    ctx.fillStyle = '#92400e';
    ctx.fillRect(ax + 2, ay - 10 + bob, 3, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(ax + 3, ay - 10 + bob, 2, 2);
    ctx.fillStyle = '#e5c185';
    ctx.fillRect(ax + 2, ay - 12 + bob, 1, 2);
    ctx.fillRect(ax + 4, ay - 12 + bob, 1, 2);
  } else {
    // Wild boar: stocky dark brown body + snout + ivory tusks
    ctx.fillStyle = '#27272a';
    ctx.fillRect(ax - 3, ay - 2, 2, 2);
    ctx.fillRect(ax + 2, ay - 2 - (frame % 2), 2, 2);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(ax - 5, ay - 6 + bob, 10, 5);
    ctx.fillStyle = '#574336';
    ctx.fillRect(ax - 4, ay - 5 + bob, 8, 3);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(ax + 4, ay - 4 + bob, 2, 1);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTownHall(): BakedSprite {
  const { canvas, ctx } = makeCanvas(148, 162);
  const ax = 74;
  const ay = 86;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(104,96,86,0.55)', 'rgba(84,78,70,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.14, 1.76, 1.68, 0, 16, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 1.68, 1.6, 16, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.16, 1.72, 1.64, 31, 18, 'shingle_red', 'timber');
  // Central clock / bell tower
  drawPixelIsoBox(ctx, ax, ay, 0.62, 0.62, 0.72, 0.72, 34, 22, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.58, 0.58, 0.8, 0.8, 55, 14, 'shingle_blue', 'stone');
  // Clock face & golden banner
  const clk = isoPt(ax, ay, 0.98, 1.35, 45);
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(clk[0] - 3, clk[1] - 3, 6, 6);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(clk[0], clk[1] - 2, 1, 2);
  ctx.fillRect(clk[0], clk[1], 2, 1);

  const door = isoPt(ax, ay, 1.0, 1.82, 0);
  drawPixelDoor(ctx, door[0] - 4, door[1] - 12, 8, 11);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCarryBundle(res: ResourceType): BakedSprite {
  const { canvas, ctx } = makeCanvas(14, 10);
  const ax = 7;
  const ay = 8;

  ctx.fillStyle = '#24140a';
  ctx.fillRect(2, 2, 10, 6);

  if (res === 'water') {
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(4, 3, 6, 2);
  } else if (res === 'log') {
    ctx.fillStyle = '#784824';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#c4935a';
    ctx.fillRect(3, 4, 2, 2);
  } else if (res === 'plank') {
    ctx.fillStyle = '#e5c185';
    ctx.fillRect(3, 3, 8, 2);
    ctx.fillStyle = '#c99b59';
    ctx.fillRect(3, 5, 8, 2);
  } else if (res === 'stone') {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(3, 3, 4, 2);
  } else if (res === 'charcoal') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(4, 3, 3, 2);
  } else if (res === 'iron_ore') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, 3, 4, 2);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(7, 5, 2, 1);
  } else if (res === 'tools') {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(3, 3, 8, 2);
    ctx.fillStyle = '#855a32';
    ctx.fillRect(6, 5, 2, 2);
  } else if (res === 'wheat') {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(4, 3, 3, 2);
    ctx.fillStyle = '#854d0e';
    ctx.fillRect(6, 3, 2, 4);
  } else if (res === 'flour') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(3, 6, 8, 1);
  } else if (res === 'fish') {
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(3, 3, 7, 4);
    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(4, 4, 4, 2);
  } else if (res === 'raw_meat') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(4, 4, 4, 2);
  } else if (res === 'cured_meat') {
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(4, 4, 5, 2);
  } else if (res === 'smoked_fish') {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(3, 4, 7, 3);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(10, 3, 2, 5);
  } else if (res === 'ale') {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(3, 3, 8, 1);
  } else if (res === 'wool') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(5, 5, 4, 2);
  } else if (res === 'fabric') {
    ctx.fillStyle = '#0d9488';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#5eead4';
    ctx.fillRect(3, 3, 8, 2);
  } else if (res === 'clothes') {
    ctx.fillStyle = '#9f1239';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(6, 3, 2, 4);
  } else if (res === 'hide') {
    ctx.fillStyle = '#c28e5c';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#a16c3e';
    ctx.fillRect(5, 4, 4, 2);
  } else if (res === 'leather' || res === 'boots') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'clay' || res === 'pottery') {
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'iron_ingot' || res === 'iron_goods' || res === 'sword' || res === 'armor') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(4, 3, 6, 2);
  } else if (res === 'gold_ore' || res === 'gold_bar' || res === 'jewelry') {
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'herbs') {
    ctx.fillStyle = '#15803d';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#86efac';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'pig') {
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fbcfe8';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'sausage') {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(4, 4, 5, 1);
  } else if (res === 'furniture') {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(4, 3, 6, 2);
  } else if (res === 'arrows') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(8, 3, 3, 2);
  } else {
    ctx.fillStyle = '#c87d32';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#f5c069';
    ctx.fillRect(4, 3, 6, 2);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeFireTower(): BakedSprite {
  const { canvas, ctx } = makeCanvas(86, 118);
  const ax = 43;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(116,112,104,0.6)', 'rgba(84,80,74,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.56, 0.56, 0, 22, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 0.52, 0.52, 22, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.60, 0.60, 36, 13, 'shingle_red', 'stone');

  const bell = isoPt(ax, ay, 0.44, 0.72, 28);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(bell[0] - 1, bell[1] - 4, 2, 3);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(bell[0] - 2, bell[1] - 1, 4, 3);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(bell[0] - 1, bell[1] - 1, 2, 1);

  const pool = isoPt(ax, ay, 0.74, 0.78, 0);
  ctx.fillStyle = '#334155';
  ctx.fillRect(pool[0] - 8, pool[1] - 4, 16, 8);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(pool[0] - 7, pool[1] - 3, 14, 6);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(pool[0] - 6, pool[1] - 2, 12, 4);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(pool[0] - 4, pool[1] - 2, 6, 1);
  ctx.fillRect(pool[0] - 1, pool[1], 4, 1);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeRepairWorkshop(): BakedSprite {
  const { canvas, ctx } = makeCanvas(86, 114);
  const ax = 43;
  const ay = 66;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(116,96,72,0.58)', 'rgba(84,72,56,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.62, 0.56, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.58, 0.52, 12, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.66, 0.60, 24, 13, 'shingle_orange', 'timber');

  const door = isoPt(ax, ay, 0.38, 0.68, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 9, 6, 9);

  const stack = isoPt(ax, ay, 0.78, 0.54, 0);
  ctx.fillStyle = '#5c3a1e';
  ctx.fillRect(stack[0] - 5, stack[1] - 4, 10, 4);
  ctx.fillStyle = '#d4a36a';
  ctx.fillRect(stack[0] - 4, stack[1] - 5, 8, 2);
  ctx.fillStyle = '#e5c185';
  ctx.fillRect(stack[0] - 3, stack[1] - 6, 6, 1);

  const lad = isoPt(ax, ay, 0.72, 0.24, 0);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(lad[0], lad[1] - 16, 1, 16);
  ctx.fillRect(lad[0] + 4, lad[1] - 16, 1, 16);
  ctx.fillStyle = '#b45309';
  for (let ry = 2; ry <= 14; ry += 3) {
    ctx.fillRect(lad[0] + 1, lad[1] - ry, 3, 1);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeLaborCamp(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(104,86,62,0.55)', 'rgba(82,66,46,0.45)');
  // Timber bunkhouse / canvas tent shelter
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 0.68, 0.64, 0, 10, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.14, 0.76, 0.72, 9, 12, 'thatch', 'wood');
  const door = isoPt(ax, ay, 0.5, 0.82, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 7, 4, 7);
  // Warm campfire pit outside
  const fire = isoPt(ax, ay, 0.82, 0.76, 0);
  ctx.fillStyle = '#292524';
  ctx.fillRect(fire[0] - 3, fire[1] - 2, 6, 3);
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(fire[0] - 2, fire[1] - 4, 4, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeInfirmary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(108,104,96,0.55)', 'rgba(88,84,78,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.62, 1.54, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.54, 1.46, 12, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.62, 1.54, 24, 16, 'shingle_blue', 'timber');
  // Red medical cross emblem above doorway
  const door = isoPt(ax, ay, 0.96, 1.68, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  const sign = isoPt(ax, ay, 0.96, 1.68, 18);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(sign[0] - 4, sign[1] - 4, 8, 8);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(sign[0] - 1, sign[1] - 3, 2, 6);
  ctx.fillRect(sign[0] - 3, sign[1] - 1, 6, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeHerbGarden(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5a4326', '#4a361e');
  // Small shed in back corner
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.78, 0.78, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.82, 0.82, 11, 10, 'shingle_green', 'wood');
  // Medicinal herb rows (emerald & lavender spots)
  for (let gy = 0.28; gy <= 1.78; gy += 0.26) {
    for (let gx = 0.28; gx <= 1.78; gx += 0.26) {
      if (gx < 1.0 && gy < 1.0) continue;
      const pt = isoPt(ax, ay, gx, gy, 0);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(pt[0] - 2, pt[1] - 4, 4, 4);
      ctx.fillStyle = (Math.round(gx * 10 + gy * 10) % 2 === 0) ? '#4ade80' : '#c084fc';
      ctx.fillRect(pt[0] - 1, pt[1] - 5, 2, 2);
    }
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakePigFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#785a36', '#5e4528');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.9, 0.86, 0, 13, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.94, 0.9, 12, 11, 'thatch', 'wood');
  // Mud wallow & 2 cute pink pigs
  const mud = isoPt(ax, ay, 1.35, 1.35, 0);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(mud[0] - 10, mud[1] - 4, 20, 8);
  for (const [px, py] of [
    [1.15, 1.25],
    [1.52, 1.48],
  ]) {
    const p = isoPt(ax, ay, px, py, 0);
    ctx.fillStyle = '#9d174d';
    ctx.fillRect(p[0] - 4, p[1] - 5, 8, 5);
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(p[0] - 3, p[1] - 4, 6, 3);
    ctx.fillStyle = '#fbcfe8';
    ctx.fillRect(p[0] + 2, p[1] - 3, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeClayPit(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#7c3a1a', '#632c12');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.88, 0.88, 0, 14, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.92, 0.92, 13, 10, 'shingle_orange', 'wood');
  // Terracotta clay mounds & buckets
  const mound = isoPt(ax, ay, 1.42, 1.22, 0);
  ctx.fillStyle = '#9a3412';
  ctx.fillRect(mound[0] - 9, mound[1] - 7, 18, 7);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(mound[0] - 6, mound[1] - 9, 12, 4);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeGoldMine(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(84,82,78,0.6)', 'rgba(64,62,58,0.5)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.1, 1.05, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.14, 1.09, 17, 12, 'shingle_blue', 'timber');
  // Dark mine entrance & cart of gleaming gold ore
  const ent = isoPt(ax, ay, 0.7, 1.21, 0);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(ent[0] - 6, ent[1] - 11, 12, 11);
  const cart = isoPt(ax, ay, 1.46, 1.44, 0);
  ctx.fillStyle = '#475569';
  ctx.fillRect(cart[0] - 6, cart[1] - 6, 12, 6);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(cart[0] - 4, cart[1] - 8, 8, 3);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(cart[0] - 2, cart[1] - 8, 3, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeSmelter(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 144);
  const ax = 69;
  const ay = 74;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(68,62,58,0.66)', 'rgba(48,44,40,0.56)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.18, 1.12, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.22, 1.16, 17, 13, 'shingle_brown', 'stone');
  // Blast furnace stack
  drawPixelIsoBox(ctx, ax, ay, 1.22, 0.36, 0.56, 0.56, 0, 28, 'stone');
  const ch = isoPt(ax, ay, 1.5, 0.64, 28);
  drawPixelChimney(ctx, ch[0], ch[1], 14);
  const hearth = isoPt(ax, ay, 1.5, 0.94, 0);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(hearth[0] - 5, hearth[1] - 8, 10, 8);
  ctx.fillStyle = working ? '#fb923c' : '#292524';
  ctx.fillRect(hearth[0] - 3, hearth[1] - 6, 6, 5);
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(hearth[0] - 2, hearth[1] - 5, 4, 3);
  }
  // Stacked metal ingots
  const ing = isoPt(ax, ay, 0.8, 1.56, 0);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(ing[0] - 6, ing[1] - 4, 12, 4);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(ing[0] + 2, ing[1] - 6, 5, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakePotteryKiln(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 66;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(124,84,56,0.58)', 'rgba(98,66,44,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.18, 1.1, 1.14, 0, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.16, 1.14, 1.18, 13, 12, 'shingle_orange', 'timber');
  // Domed pottery kiln on right + orange amphora pots
  const kiln = isoPt(ax, ay, 1.52, 0.85, 0);
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(kiln[0] - 9, kiln[1] - 14, 18, 14);
  ctx.fillStyle = working ? '#f97316' : '#292524';
  ctx.fillRect(kiln[0] - 3, kiln[1] - 6, 6, 6);
  const pots = isoPt(ax, ay, 1.1, 1.62, 0);
  ctx.fillStyle = '#c2410c';
  ctx.fillRect(pots[0] - 6, pots[1] - 6, 5, 6);
  ctx.fillRect(pots[0] + 1, pots[1] - 5, 5, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeFurnitureShop(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(118,92,62,0.55)', 'rgba(94,72,48,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.5, 1.38, 0, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.54, 1.42, 15, 14, 'shingle_brown', 'timber');
  const door = isoPt(ax, ay, 0.72, 1.54, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  // Display wooden chair & table out front
  const furn = isoPt(ax, ay, 1.45, 1.62, 0);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(furn[0] - 7, furn[1] - 7, 10, 2);
  ctx.fillRect(furn[0] - 7, furn[1] - 5, 2, 5);
  ctx.fillRect(furn[0] + 1, furn[1] - 5, 2, 5);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(furn[0] + 5, furn[1] - 9, 2, 9);
  ctx.fillRect(furn[0] + 5, furn[1] - 5, 5, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWheelwright(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(116,90,56,0.56)', 'rgba(92,70,42,0.45)');
  // Timber workshop & shingled shed roof
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.48, 1.24, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.54, 1.3, 14, 14, 'shingle_orange', 'wood');
  const door = isoPt(ax, ay, 0.65, 1.38, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  // Leaning spoked wooden cartwheel + handcart bed in front yard
  const wh = isoPt(ax, ay, 1.38, 1.52, 0);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(wh[0] - 5, wh[1] - 9, 9, 9);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(wh[0] - 4, wh[1] - 8, 7, 7);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(wh[0] - 2, wh[1] - 6, 3, 3);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(wh[0] - 1, wh[1] - 5, 1, 1);
  // Handcart handles beside wheel
  ctx.fillStyle = '#78350f';
  ctx.fillRect(wh[0] - 12, wh[1] - 5, 7, 3);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(wh[0] + 5, wh[1] - 5, 3, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeGoldsmith(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(112,104,92,0.58)', 'rgba(88,82,72,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.56, 1.48, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.48, 1.4, 12, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.56, 1.48, 24, 17, 'shingle_blue', 'timber');
  // Golden guild sign & glowing jeweler hearth
  const sign = isoPt(ax, ay, 1.0, 1.64, 14);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(sign[0] - 4, sign[1] - 4, 8, 6);
  ctx.fillStyle = working ? '#fef08a' : '#ca8a04';
  ctx.fillRect(sign[0] - 2, sign[1] - 2, 4, 2);
  const door = isoPt(ax, ay, 1.38, 1.64, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 5, 9);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeFletcher(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(92,78,56,0.52)', 'rgba(72,60,42,0.42)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.66, 0.62, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.74, 0.7, 11, 11, 'shingle_green', 'wood');
  // Archery target beside workshop
  const tgt = isoPt(ax, ay, 0.86, 0.65, 0);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(tgt[0] - 4, tgt[1] - 10, 8, 8);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(tgt[0] - 2, tgt[1] - 8, 4, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(tgt[0] - 1, tgt[1] - 7, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeArmory(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(72,72,76,0.62)', 'rgba(54,54,58,0.52)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.48, 1.4, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.52, 1.44, 17, 15, 'shingle_red', 'stone');
  const ch = isoPt(ax, ay, 0.45, 0.45, 25);
  drawPixelChimney(ctx, ch[0], ch[1], 14);
  // Shield & crossed swords crest on front wall + weapon rack
  const crest = isoPt(ax, ay, 0.9, 1.56, 9);
  ctx.fillStyle = working ? '#fb923c' : '#94a3b8';
  ctx.fillRect(crest[0] - 4, crest[1] - 5, 8, 8);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(crest[0] - 2, crest[1] - 3, 4, 4);
  const door = isoPt(ax, ay, 1.38, 1.56, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeButcher(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(108,88,68,0.55)', 'rgba(84,68,52,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.46, 1.38, 0, 11, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.42, 1.34, 11, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.5, 1.42, 22, 15, 'shingle_red', 'timber');
  // Butcher block & hanging sausage links
  const stall = isoPt(ax, ay, 0.95, 1.62, 0);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(stall[0] - 8, stall[1] - 6, 16, 6);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(stall[0] - 6, stall[1] - 8, 5, 3);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(stall[0] + 1, stall[1] - 8, 5, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTradingPost(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 140);
  const ax = 70;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(134,108,74,0.6)', 'rgba(106,84,56,0.5)');
  // Staging office on back-left
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.12, 1.05, 0, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.16, 1.09, 15, 13, 'shingle_blue', 'timber');
  // Striped market awning + covered merchant wagon & cargo crates!
  const wagon = isoPt(ax, ay, 1.45, 1.38, 0);
  // Wagon wheels
  ctx.fillStyle = '#451a03';
  ctx.fillRect(wagon[0] - 9, wagon[1] - 5, 4, 4);
  ctx.fillRect(wagon[0] + 5, wagon[1] - 5, 4, 4);
  // Wagon wood bed & cream canvas cover
  ctx.fillStyle = '#78350f';
  ctx.fillRect(wagon[0] - 10, wagon[1] - 9, 20, 5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(wagon[0] - 9, wagon[1] - 17, 18, 9);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(wagon[0] + 2, wagon[1] - 17, 7, 9);
  // Cargo crates near door
  const crates = isoPt(ax, ay, 0.65, 1.56, 0);
  ctx.fillStyle = '#a16207';
  ctx.fillRect(crates[0] - 6, crates[1] - 6, 6, 6);
  ctx.fillRect(crates[0] + 1, crates[1] - 5, 5, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeFireFlame(frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(28, 32);
  const ax = 14;
  const ay = 28;
  const shift = frame % 2 === 0 ? -1 : 1;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(ax - 7, ay - 12, 14, 11);
  ctx.fillRect(ax - 5 + shift, ay - 19, 10, 8);
  ctx.fillRect(ax - 2 - shift, ay - 24, 5, 6);

  ctx.fillStyle = '#f97316';
  ctx.fillRect(ax - 5, ay - 10, 10, 9);
  ctx.fillRect(ax - 3 + shift, ay - 16, 6, 7);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(ax - 3, ay - 7, 6, 6);
  ctx.fillRect(ax - 1, ay - 12, 3, 5);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(ax - 1, ay - 5, 2, 3);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeVineyard(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5f4627', '#4b361d');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 11, 10, 'shingle_orange', 'wood');
  // Trellis posts & purple grape clusters
  for (let row = 0.35; row <= 1.75; row += 0.38) {
    for (let col = 0.32; col <= 1.72; col += 0.28) {
      if (col < 0.95 && row < 0.95) continue;
      const pt = isoPt(ax, ay, col, row, 0);
      ctx.fillStyle = '#5c3c21';
      ctx.fillRect(pt[0] - 1, pt[1] - 8, 2, 8);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(pt[0] - 3, pt[1] - 9, 6, 4);
      ctx.fillStyle = '#7e22ce';
      ctx.fillRect(pt[0] - 2, pt[1] - 6, 3, 3);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(pt[0], pt[1] - 5, 2, 2);
    }
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWinery(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#69533a', '#4f3d2a');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.32, 1.24, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.4, 1.32, 17, 13, 'shingle_orange', 'wood');
  // Wine barrels outside
  for (const [bx, by] of [[1.62, 0.55], [1.62, 0.95], [1.62, 1.35]]) {
    const bp = isoPt(ax, ay, bx, by, 0);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(bp[0] - 3, bp[1] - 6, 6, 6);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(bp[0] - 2, bp[1] - 5, 4, 4);
    ctx.fillStyle = '#881337';
    ctx.fillRect(bp[0] - 1, bp[1] - 4, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeApiary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#5e8c3c', '#4c7530');
  // 3 skep beehives
  for (const [hx, hy] of [[0.3, 0.3], [0.65, 0.35], [0.45, 0.68]]) {
    const p = isoPt(ax, ay, hx, hy, 0);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(p[0] - 4, p[1] - 7, 8, 7);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(p[0] - 3, p[1] - 6, 6, 5);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(p[0] - 2, p[1] - 8, 4, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeChandler(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#685239', '#4f3d2a');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 14, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 13, 10, 'shingle_blue', 'wood');
  // Glowing candle sign
  const p = isoPt(ax, ay, 0.86, 0.55, 0);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(p[0] - 1, p[1] - 7, 3, 6);
  ctx.fillStyle = '#f97316';
  ctx.fillRect(p[0], p[1] - 9, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeDairyFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5e913b', '#4e7a31');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.92, 0.88, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.96, 0.92, 14, 11, 'thatch', 'wood');
  // Spotted cows in pasture
  for (const [cx, cy] of [[1.35, 0.65], [0.65, 1.45], [1.45, 1.42]]) {
    const p = isoPt(ax, ay, cx, cy, 0);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(p[0] - 5, p[1] - 6, 10, 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(p[0] - 4, p[1] - 5, 8, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(p[0] - 2, p[1] - 5, 3, 2);
    ctx.fillRect(p[0] + 2, p[1] - 4, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCheeseDairy(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#6c5a43', '#544533');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.25, 1.15, 0, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.3, 1.2, 15, 11, 'shingle_blue', 'wood');
  // Golden cheese wheels rack outside
  for (const [qx, qy] of [[1.55, 0.7], [1.55, 1.2]]) {
    const p = isoPt(ax, ay, qx, qy, 0);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(p[0] - 3, p[1] - 5, 6, 5);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(p[0] - 2, p[1] - 4, 4, 3);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCompostYard(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#5d4a35', '#423324');
  // Timber compost bin + dark fertile heap
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 8, 'wood');
  const p = isoPt(ax, ay, 0.5, 0.5, 8);
  ctx.fillStyle = '#3f2e1e';
  ctx.fillRect(p[0] - 8, p[1] - 4, 16, 6);
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(p[0] - 5, p[1] - 5, 6, 3);
  ctx.fillRect(p[0] + 1, p[1] - 4, 4, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeBathhouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#6d655b', '#4d4740');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.48, 1.38, 0, 15, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.56, 1.46, 14, 10, 'shingle_blue', 'stone');
  // Steaming pool basin outside front-right
  const pool = isoPt(ax, ay, 1.4, 1.4, 0);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(pool[0] - 7, pool[1] - 4, 14, 5);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(pool[0] - 4, pool[1] - 8, 2, 3);
  ctx.fillRect(pool[0] + 2, pool[1] - 9, 2, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeSoapWorks(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#685239', '#4f3d2a');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 13, 10, 'shingle_blue', 'wood');
  // Soap cauldron & pale bars
  const p = isoPt(ax, ay, 0.85, 0.58, 0);
  ctx.fillStyle = '#334155';
  ctx.fillRect(p[0] - 3, p[1] - 5, 6, 5);
  ctx.fillStyle = '#fbcfe8';
  ctx.fillRect(p[0] - 2, p[1] - 6, 4, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeBasketShop(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#6b5338', '#4f3c28');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 13, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 12, 9, 'thatch', 'wood');
  // Woven baskets outside
  for (const [bx, by] of [[0.85, 0.42], [0.85, 0.72]]) {
    const p = isoPt(ax, ay, bx, by, 0);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(p[0] - 3, p[1] - 4, 6, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(p[0] - 2, p[1] - 4, 4, 3);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeGranary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#695339', '#4d3c27');
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.22, 1.46, 1.46, 0, 22, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.56, 1.56, 21, 16, 'shingle_orange', 'wood');
  // Wheat sacks outside
  const p = isoPt(ax, ay, 1.65, 1.1, 0);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(p[0] - 4, p[1] - 5, 8, 5);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(p[0] - 2, p[1] - 6, 4, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeCellar(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#554d45', '#3d3731');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.46, 1.46, 0, 11, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.54, 1.54, 10, 12, 'shingle_green', 'stone');
  // Stone archway door
  const p = isoPt(ax, ay, 0.9, 1.68, 0);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(p[0] - 4, p[1] - 8, 8, 8);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTreasuryVault(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5a5652', '#3f3b37');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.56, 1.56, 0, 22, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.6, 1.6, 21, 9, 'shingle_blue', 'stone');
  // Gold crest & iron gate
  const p = isoPt(ax, ay, 0.9, 1.72, 4);
  ctx.fillStyle = '#334155';
  ctx.fillRect(p[0] - 5, p[1] - 8, 10, 10);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(p[0] - 2, p[1] - 13, 4, 4);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeExchequer(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#62584c', '#453d34');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.56, 1.56, 0, 24, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.62, 1.62, 23, 14, 'shingle_red', 'stone');
  const p = isoPt(ax, ay, 0.9, 0.9, 36);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(p[0] - 1, p[1] - 7, 2, 7);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(p[0] + 1, p[1] - 7, 6, 4);
  return { canvas, anchorX: ax, anchorY: ay };
}

export class SpriteBank {
  private buildings = new Map<string, BakedSprite>();
  private trees = new Map<string, BakedSprite>();
  private deposits = new Map<string, BakedSprite>();
  private townies = new Map<string, BakedSprite>();
  private soldiers = new Map<string, BakedSprite>();
  private raiders = new Map<string, BakedSprite>();
  private wildlife = new Map<string, BakedSprite>();
  private bundles = new Map<ResourceType, BakedSprite>();
  private flames: BakedSprite[] = [];
  private initialized = false;

  ensureBaked(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.buildings.set('construction_1x1', bakeConstructionSite(1, 1));
    this.buildings.set('construction_2x2', bakeConstructionSite(2, 2));
    this.buildings.set('construction_3x3', bakeConstructionSite(3, 3));
    this.buildings.set('warehouse', bakeWarehouse());
    this.buildings.set('granary', bakeGranary());
    this.buildings.set('cellar', bakeCellar());
    this.buildings.set('treasury_vault', bakeTreasuryVault());
    this.buildings.set('exchequer', bakeExchequer());
    this.buildings.set('cottage', bakeCottage());
    this.buildings.set('townhouse', bakeTownhouse());
    this.buildings.set('manor_house', bakeManorHouse());
    this.buildings.set('labor_camp', bakeLaborCamp());
    this.buildings.set('compost_yard', bakeCompostYard());
    this.buildings.set('bathhouse', bakeBathhouse());
    this.buildings.set('woodcutter', bakeWoodcutter());
    this.buildings.set('hunter_lodge', bakeHunterLodge());
    this.buildings.set('sawmill', bakeSawmill());
    this.buildings.set('farm', bakeFarm());
    this.buildings.set('herb_garden', bakeHerbGarden());
    this.buildings.set('vineyard', bakeVineyard());
    this.buildings.set('winery', bakeWinery());
    this.buildings.set('apiary', bakeApiary());
    this.buildings.set('chandler', bakeChandler());
    this.buildings.set('soap_works', bakeSoapWorks());
    this.buildings.set('basket_shop', bakeBasketShop());
    this.buildings.set('wheelwright', bakeWheelwright());
    this.buildings.set('dairy_farm', bakeDairyFarm());
    this.buildings.set('cheese_dairy', bakeCheeseDairy());
    this.buildings.set('pig_farm', bakePigFarm());
    this.buildings.set('bakery_idle', bakeBakery(false));
    this.buildings.set('bakery_work', bakeBakery(true));
    this.buildings.set('butcher', bakeButcher());
    this.buildings.set('smokehouse_idle', bakeSmokehouse(false));
    this.buildings.set('smokehouse_work', bakeSmokehouse(true));
    this.buildings.set('well', bakeWell());
    this.buildings.set('fire_tower', bakeFireTower());
    this.buildings.set('repair_workshop', bakeRepairWorkshop());
    this.buildings.set('herbary', bakeHerbary());
    this.buildings.set('infirmary', bakeInfirmary());
    this.buildings.set('quarry', bakeQuarry());
    this.buildings.set('clay_pit', bakeClayPit());
    this.buildings.set('sheep_farm', bakeSheepFarm());
    this.buildings.set('iron_mine', bakeIronMine());
    this.buildings.set('gold_mine', bakeGoldMine());
    this.buildings.set('fisherman', bakeFisherman());
    this.buildings.set('charcoal_kiln_idle', bakeCharcoalKiln(false));
    this.buildings.set('charcoal_kiln_work', bakeCharcoalKiln(true));
    this.buildings.set('smelter_idle', bakeSmelter(false));
    this.buildings.set('smelter_work', bakeSmelter(true));
    this.buildings.set('pottery_kiln_idle', bakePotteryKiln(false));
    this.buildings.set('pottery_kiln_work', bakePotteryKiln(true));
    this.buildings.set('windmill_0', bakeWindmill(0));
    this.buildings.set('windmill_1', bakeWindmill(1));
    this.buildings.set('brewery', bakeBrewery());
    this.buildings.set('weaver', bakeWeaver());
    this.buildings.set('tailor', bakeTailor());
    this.buildings.set('tannery', bakeTannery());
    this.buildings.set('cobbler', bakeCobbler());
    this.buildings.set('blacksmith_idle', bakeBlacksmith(false));
    this.buildings.set('blacksmith_work', bakeBlacksmith(true));
    this.buildings.set('furniture_shop', bakeFurnitureShop());
    this.buildings.set('goldsmith_idle', bakeGoldsmith(false));
    this.buildings.set('goldsmith_work', bakeGoldsmith(true));
    this.buildings.set('fletcher', bakeFletcher());
    this.buildings.set('armory_idle', bakeArmory(false));
    this.buildings.set('armory_work', bakeArmory(true));
    this.buildings.set('tavern', bakeTavern());
    this.buildings.set('market', bakeMarket());
    this.buildings.set('trading_post', bakeTradingPost());
    this.buildings.set('church', bakeChurch());
    this.buildings.set('festival_pillar', bakeFestivalPillar());
    this.buildings.set('grand_plaza', bakeGrandPlaza());
    this.buildings.set('arena', bakeArena());
    this.buildings.set('cathedral', bakeCathedral());
    this.buildings.set('town_hall', bakeTownHall());
    this.buildings.set('palisade', bakePalisade());
    this.buildings.set('stone_wall', bakeStoneWall());
    this.buildings.set('gatehouse', bakeGatehouse());
    this.buildings.set('barracks', bakeBarracks());
    this.buildings.set('watchtower', bakeWatchtower());

    this.flames = [bakeFireFlame(0), bakeFireFlame(1)];

    for (const isPine of [true, false]) {
      for (const tier of [0, 1, 2, 3]) {
        this.trees.set(`${isPine ? 'p' : 'o'}_${tier}`, bakeTree(isPine, tier, false));
        this.trees.set(`${isPine ? 'p' : 'o'}_w_${tier}`, bakeTree(isPine, tier, true));
      }
    }

    for (const v of [0, 1]) {
      for (const dep of ['stone', 'clay', 'iron', 'gold'] as DepositType[]) {
        this.deposits.set(`${dep}_${v}`, bakeDepositVein(v, dep));
      }
      this.wildlife.set(`deer_${v}`, bakeWildlife('deer', v));
      this.wildlife.set(`boar_${v}`, bakeWildlife('boar', v));
    }

    for (const col of TUNIC_COLORS) {
      this.townies.set(`${col}_0`, bakeTownie(col, 0));
      this.townies.set(`${col}_1`, bakeTownie(col, 1));
    }

    for (const cls of ['archer', 'swordsman', 'heavy_guard'] as SoldierClass[]) {
      this.soldiers.set(`${cls}_0`, bakeSoldierSprite(cls, 0));
      this.soldiers.set(`${cls}_1`, bakeSoldierSprite(cls, 1));
    }

    for (const cls of ['bandit_scout', 'raider_axe', 'raider_chief'] as RaiderClass[]) {
      this.raiders.set(`${cls}_0`, bakeRaiderSprite(cls, 0));
      this.raiders.set(`${cls}_1`, bakeRaiderSprite(cls, 1));
    }

    for (const res of RESOURCE_LIST) {
      this.bundles.set(res, bakeCarryBundle(res));
    }
  }

  getConstructionSite(width: number, height: number): BakedSprite {
    this.ensureBaked();
    if (width >= 3 || height >= 3) return this.buildings.get('construction_3x3')!;
    return this.buildings.get(width > 1 || height > 1 ? 'construction_2x2' : 'construction_1x1')!;
  }

  getBuilding(type: BuildingType, isWorking: boolean, animFrame = 0): BakedSprite | null {
    this.ensureBaked();
    if (
      type === 'bakery' ||
      type === 'smokehouse' ||
      type === 'charcoal_kiln' ||
      type === 'blacksmith' ||
      type === 'smelter' ||
      type === 'pottery_kiln' ||
      type === 'goldsmith' ||
      type === 'armory'
    ) {
      return this.buildings.get(`${type}_${isWorking ? 'work' : 'idle'}`) ?? null;
    }
    if (type === 'windmill') {
      return this.buildings.get(`windmill_${animFrame % 2}`) ?? null;
    }
    return this.buildings.get(type) ?? null;
  }

  getTree(variant: number, health: number, season: SeasonType = 'spring'): BakedSprite {
    this.ensureBaked();
    const isPine = variant % 2 === 0;
    const tier = health <= 15 ? 0 : health < 50 ? 1 : health < 75 ? 2 : 3;
    const prefix = season === 'winter' ? `${isPine ? 'p' : 'o'}_w_` : `${isPine ? 'p' : 'o'}_`;
    return this.trees.get(`${prefix}${tier}`)!;
  }

  getFireFlame(frame: number): BakedSprite {
    this.ensureBaked();
    return this.flames[frame % this.flames.length];
  }

  getDepositVein(variant: number, deposit: DepositType = 'stone'): BakedSprite {
    this.ensureBaked();
    return this.deposits.get(`${deposit}_${variant % 2}`) ?? this.deposits.get(`stone_${variant % 2}`)!;
  }

  getStoneVein(variant: number): BakedSprite {
    return this.getDepositVein(variant, 'stone');
  }

  getTownie(tunicColor: string, stepFrame: number): BakedSprite {
    this.ensureBaked();
    const key = `${tunicColor}_${stepFrame % 2}`;
    return this.townies.get(key) ?? this.townies.get(`${TUNIC_COLORS[0]}_0`)!;
  }

  getSoldier(cls: SoldierClass, stepFrame: number): BakedSprite {
    this.ensureBaked();
    return this.soldiers.get(`${cls}_${stepFrame % 2}`)!;
  }

  getRaider(cls: RaiderClass, stepFrame: number): BakedSprite {
    this.ensureBaked();
    return this.raiders.get(`${cls}_${stepFrame % 2}`)!;
  }

  getWildlife(species: 'deer' | 'boar', stepFrame: number): BakedSprite {
    this.ensureBaked();
    return this.wildlife.get(`${species}_${stepFrame % 2}`)!;
  }

  getBundle(res: ResourceType): BakedSprite {
    this.ensureBaked();
    return this.bundles.get(res)!;
  }
}
