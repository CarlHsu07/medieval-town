import { BuildingType, ResourceType } from '../core/types';
import { TUNIC_COLORS } from '../simulation/ResourceDef';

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

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(116,90,52,0.55)', 'rgba(94,72,40,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.32, 1.24, 0, 19, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.36, 1.28, 18, 14, 'shingle_brown', 'wood');

  // Pale stacked planks in yard
  const pl = isoPt(ax, ay, 1.4, 1.5, 0);
  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = '#3b2412';
    ctx.fillRect(pl[0] - 11, pl[1] - 4 - layer * 3, 18, 4);
    ctx.fillStyle = layer % 2 === 0 ? '#e5c185' : '#d4a76a';
    ctx.fillRect(pl[0] - 10, pl[1] - 3 - layer * 3, 16, 2);
  }

  // Timber door
  const door = isoPt(ax, ay, 0.75, 1.4, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 9);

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

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(96,80,58,0.48)', 'rgba(76,62,44,0.38)');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.2, 1.56, 1.5, 0, 8, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.2, 1.56, 1.5, 8, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.18, 1.6, 1.54, 21, 17, 'shingle_red', 'timber');

  // Brick oven chimney
  const ch = isoPt(ax, ay, 0.72, 0.55, 31);
  drawPixelChimney(ctx, ch[0], ch[1], 15);

  // Brick oven arch on front-right wall
  const oven = isoPt(ax, ay, 1.38, 1.68, 0);
  ctx.fillStyle = '#5c261a';
  ctx.fillRect(oven[0] - 6, oven[1] - 11, 12, 11);
  ctx.fillStyle = working ? '#fb923c' : '#2e1a11';
  ctx.fillRect(oven[0] - 4, oven[1] - 9, 8, 8);
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(oven[0] - 2, oven[1] - 6, 4, 4);
  }

  const w1 = isoPt(ax, ay, 0.65, 1.7, 13);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);

  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeTree(isPine: boolean, scaleTier: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(44, 52);
  const ax = 22;
  const ay = 40;
  const scale = scaleTier === 0 ? 0.58 : scaleTier === 1 ? 0.8 : 1.0;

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
          if (lit) return n > 0.55 ? '#4c8c42' : '#3d7535';
          return n > 0.6 ? '#33662c' : '#264d21';
        },
        '#1b3617'
      );
    }
  } else {
    // Oak canopy with 4-tone dithered clusters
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
            ctx.fillStyle = '#1d3819';
          } else {
            const n = hash2d(x, y);
            const sun = dx + dy < -1;
            if (sun) ctx.fillStyle = n > 0.5 ? '#61a34b' : '#4f8c3d';
            else ctx.fillStyle = n > 0.55 ? '#3e7532' : '#2e5925';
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

function bakeStoneVein(variant: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(56, 44);
  const ax = 28;
  const ay = 28;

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
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(62,56,52,0.58)', 'rgba(46,42,38,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 0.64, 0.64, 0, 12, 'stone', '#475569');
  drawPixelGableRoof(ctx, ax, ay, 0.22, 0.22, 0.56, 0.56, 12, 9, 'stone', 'stone');
  // Glowing charcoal vent
  const vent = isoPt(ax, ay, 0.5, 0.82, 0);
  ctx.fillStyle = working ? '#f97316' : '#1e293b';
  ctx.fillRect(vent[0] - 3, vent[1] - 5, 6, 5);
  if (working) {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(vent[0] - 1, vent[1] - 3, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeBrewery(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(92,76,54,0.5)', 'rgba(72,58,40,0.4)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.54, 1.46, 0, 10, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.54, 1.46, 10, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.58, 1.5, 21, 16, 'shingle_orange', 'timber');
  const ch = isoPt(ax, ay, 0.55, 0.55, 29);
  drawPixelChimney(ctx, ch[0], ch[1], 13);
  // Copper mash barrel in front
  const br = isoPt(ax, ay, 1.45, 1.65, 0);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(br[0] - 5, br[1] - 8, 9, 8);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(br[0] - 4, br[1] - 7, 7, 6);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeWeaver(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(88,74,58,0.48)', 'rgba(70,58,44,0.38)');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.2, 1.54, 1.48, 0, 20, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.18, 1.58, 1.52, 19, 16, 'shingle_red', 'timber');
  // Colorful cloth bolts displayed outside
  const rack = isoPt(ax, ay, 1.38, 1.68, 0);
  ctx.fillStyle = '#ec4899';
  ctx.fillRect(rack[0] - 7, rack[1] - 7, 4, 7);
  ctx.fillStyle = '#3b82f6';
  ctx.fillRect(rack[0] - 2, rack[1] - 7, 4, 7);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(rack[0] + 3, rack[1] - 7, 4, 7);
  return { canvas, anchorX: ax, anchorY: ay };
}

function bakeBlacksmith(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(76,72,70,0.58)', 'rgba(58,54,52,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.38, 1.32, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.42, 1.36, 17, 15, 'shingle_brown', 'stone');
  const ch = isoPt(ax, ay, 0.55, 0.55, 25);
  drawPixelChimney(ctx, ch[0], ch[1], 16);
  // Glowing forge hearth + anvil in yard
  const hearth = isoPt(ax, ay, 1.15, 1.5, 0);
  ctx.fillStyle = '#292524';
  ctx.fillRect(hearth[0] - 5, hearth[1] - 8, 10, 8);
  ctx.fillStyle = working ? '#fb923c' : '#44403c';
  ctx.fillRect(hearth[0] - 3, hearth[1] - 6, 6, 5);

  const anvil = isoPt(ax, ay, 1.62, 1.25, 0);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(anvil[0] - 4, anvil[1] - 5, 8, 5);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(anvil[0] - 5, anvil[1] - 6, 10, 2);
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

  if (res === 'log') {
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
  } else if (res === 'ale') {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(3, 3, 8, 1);
  } else if (res === 'wool') {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(5, 5, 4, 2);
  } else if (res === 'cloth') {
    ctx.fillStyle = '#ec4899';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fbcfe8';
    ctx.fillRect(3, 3, 8, 2);
  } else {
    ctx.fillStyle = '#c87d32';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#f5c069';
    ctx.fillRect(4, 3, 6, 2);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export class SpriteBank {
  private buildings = new Map<string, BakedSprite>();
  private trees = new Map<string, BakedSprite>();
  private stones = new Map<number, BakedSprite>();
  private townies = new Map<string, BakedSprite>();
  private bundles = new Map<ResourceType, BakedSprite>();
  private initialized = false;

  ensureBaked(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.buildings.set('warehouse', bakeWarehouse());
    this.buildings.set('townhouse', bakeTownhouse());
    this.buildings.set('woodcutter', bakeWoodcutter());
    this.buildings.set('sawmill', bakeSawmill());
    this.buildings.set('farm', bakeFarm());
    this.buildings.set('bakery_idle', bakeBakery(false));
    this.buildings.set('bakery_work', bakeBakery(true));
    this.buildings.set('well', bakeWell());
    this.buildings.set('herbary', bakeHerbary());
    this.buildings.set('quarry', bakeQuarry());
    this.buildings.set('sheep_farm', bakeSheepFarm());
    this.buildings.set('iron_mine', bakeIronMine());
    this.buildings.set('fisherman', bakeFisherman());
    this.buildings.set('charcoal_kiln_idle', bakeCharcoalKiln(false));
    this.buildings.set('charcoal_kiln_work', bakeCharcoalKiln(true));
    this.buildings.set('windmill_0', bakeWindmill(0));
    this.buildings.set('windmill_1', bakeWindmill(1));
    this.buildings.set('brewery', bakeBrewery());
    this.buildings.set('weaver', bakeWeaver());
    this.buildings.set('blacksmith_idle', bakeBlacksmith(false));
    this.buildings.set('blacksmith_work', bakeBlacksmith(true));
    this.buildings.set('tavern', bakeTavern());
    this.buildings.set('market', bakeMarket());
    this.buildings.set('church', bakeChurch());
    this.buildings.set('town_hall', bakeTownHall());

    for (const isPine of [true, false]) {
      for (const tier of [0, 1, 2]) {
        this.trees.set(`${isPine ? 'p' : 'o'}_${tier}`, bakeTree(isPine, tier));
      }
    }

    for (const v of [0, 1]) {
      this.stones.set(v, bakeStoneVein(v));
    }

    for (const col of TUNIC_COLORS) {
      this.townies.set(`${col}_0`, bakeTownie(col, 0));
      this.townies.set(`${col}_1`, bakeTownie(col, 1));
    }

    const allRes: ResourceType[] = [
      'log',
      'plank',
      'stone',
      'charcoal',
      'iron_ore',
      'tools',
      'wheat',
      'flour',
      'bread',
      'fish',
      'ale',
      'wool',
      'cloth',
    ];
    for (const res of allRes) {
      this.bundles.set(res, bakeCarryBundle(res));
    }
  }

  getBuilding(type: BuildingType, isWorking: boolean, animFrame = 0): BakedSprite | null {
    this.ensureBaked();
    if (type === 'bakery') {
      return this.buildings.get(isWorking ? 'bakery_work' : 'bakery_idle') ?? null;
    }
    if (type === 'charcoal_kiln') {
      return this.buildings.get(isWorking ? 'charcoal_kiln_work' : 'charcoal_kiln_idle') ?? null;
    }
    if (type === 'blacksmith') {
      return this.buildings.get(isWorking ? 'blacksmith_work' : 'blacksmith_idle') ?? null;
    }
    if (type === 'windmill') {
      return this.buildings.get(`windmill_${animFrame % 2}`) ?? null;
    }
    return this.buildings.get(type) ?? null;
  }

  getTree(variant: number, health: number): BakedSprite {
    this.ensureBaked();
    const isPine = variant % 2 === 0;
    const tier = health < 45 ? 0 : health < 80 ? 1 : 2;
    return this.trees.get(`${isPine ? 'p' : 'o'}_${tier}`)!;
  }

  getStoneVein(variant: number): BakedSprite {
    this.ensureBaked();
    return this.stones.get(variant % 2)!;
  }

  getTownie(tunicColor: string, stepFrame: number): BakedSprite {
    this.ensureBaked();
    const key = `${tunicColor}_${stepFrame % 2}`;
    return this.townies.get(key) ?? this.townies.get(`${TUNIC_COLORS[0]}_0`)!;
  }

  getBundle(res: ResourceType): BakedSprite {
    this.ensureBaked();
    return this.bundles.get(res)!;
  }
}
