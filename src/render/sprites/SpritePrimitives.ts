export interface BakedSprite {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
}

export type TextureKind =
  | 'stone'
  | 'timber'
  | 'shingle_red'
  | 'shingle_orange'
  | 'shingle_green'
  | 'shingle_brown'
  | 'shingle_blue'
  | 'thatch'
  | 'wood';

export function hash2d(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function makeCanvas(
  w: number,
  h: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

export function fillPixelPoly(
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

export function textureColor(
  kind: TextureKind,
  x: number,
  y: number,
  shade: 'light' | 'mid' | 'dark'
): string {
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

export function isoPt(ax: number, ay: number, gx: number, gy: number, elev = 0): [number, number] {
  return [Math.round(ax + (gx - gy) * 32), Math.round(ay + (gx + gy) * 16 - elev)];
}

export function drawPixelIsoBox(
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
  const r0 = isoPt(ax, ay, gx + w, gy, baseElev);
  const b0 = isoPt(ax, ay, gx + w, gy + h, baseElev);
  const l0 = isoPt(ax, ay, gx, gy + h, baseElev);

  const t1 = isoPt(ax, ay, gx, gy, baseElev + heightPx);
  const r1 = isoPt(ax, ay, gx + w, gy, baseElev + heightPx);
  const b1 = isoPt(ax, ay, gx + w, gy + h, baseElev + heightPx);
  const l1 = isoPt(ax, ay, gx, gy + h, baseElev + heightPx);

  fillPixelPoly(ctx, [l0, b0, b1, l1], (x, y) => textureColor(wallTex, x, y, 'light'), '#2a1b10');
  fillPixelPoly(ctx, [b0, r0, r1, b1], (x, y) => textureColor(wallTex, x, y, 'dark'), '#24160c');
  fillPixelPoly(ctx, [t1, r1, b1, l1], () => topColor, '#2a1b10');
}

export function drawPixelGableRoof(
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

  fillPixelPoly(ctx, [t, r, ridgeFront, ridgeBack], (x, y) => textureColor(roofTex, x, y, 'light'), '#29140c');
  fillPixelPoly(ctx, [l, b, ridgeFront, ridgeBack], (x, y) => textureColor(roofTex, x, y, 'dark'), '#24110a');
  fillPixelPoly(ctx, [b, r, ridgeFront], (x, y) => textureColor(gableTex, x, y, 'dark'), '#2a1b10');

  ctx.fillStyle = '#e8c49a';
  const steps = Math.max(Math.abs(ridgeFront[0] - ridgeBack[0]), Math.abs(ridgeFront[1] - ridgeBack[1]));
  for (let i = 0; i <= steps; i++) {
    const px = Math.round(ridgeBack[0] + ((ridgeFront[0] - ridgeBack[0]) * i) / Math.max(1, steps));
    const py = Math.round(ridgeBack[1] + ((ridgeFront[1] - ridgeBack[1]) * i) / Math.max(1, steps));
    ctx.fillRect(px, py, 1, 1);
  }
}

export function drawGroundPad(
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

export function drawPixelDoor(ctx: CanvasRenderingContext2D, x: number, y: number, w = 6, h = 10): void {
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 1);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#472a13';
  ctx.fillRect(x + Math.floor(w / 2), y, 1, h);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(x + w - 2, y + Math.floor(h / 2), 1, 1);
}

export function drawPixelWindow(ctx: CanvasRenderingContext2D, x: number, y: number, lit = true): void {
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

export function drawPixelChimney(ctx: CanvasRenderingContext2D, x: number, y: number, h = 14): void {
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
