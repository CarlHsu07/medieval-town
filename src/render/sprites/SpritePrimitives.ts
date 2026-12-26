export interface BakedSprite {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
  /** Oversampling scale factor (1 = standard, 2 = 2x HD sprite rendered at 0.5x world scale). */
  scale?: number;
}

export type TextureKind =
  | 'stone'
  | 'timber'
  | 'brick'
  | 'plaster_white'
  | 'slate_dark'
  | 'copper_roof'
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

const SHADE_CACHE = new Map<string, string>();

export function shadeHex(hex: string, factor: number): string {
  if (hex.length !== 7 || hex[0] !== '#') return hex;
  const key = `${hex}_${Math.round(factor * 100)}`;
  const cached = SHADE_CACHE.get(key);
  if (cached) return cached;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(1, 3), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(3, 5), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(5, 7), 16) * factor)));
  const out = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  SHADE_CACHE.set(key, out);
  return out;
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

/**
 * Creates a 2x HD oversampled offscreen canvas pre-scaled by 2x so callers draw in logical 1x world units
 * while achieving 4x pixel density on Retina displays and crisp 96x96 UI thumbnails.
 */
export function makeHdCanvas(
  w1x: number,
  h1x: number,
  ax1x: number,
  ay1x: number
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  ax: number;
  ay: number;
  finish: () => BakedSprite;
} {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = w1x * scale;
  canvas.height = h1x * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  return {
    canvas,
    ctx,
    ax: ax1x,
    ay: ay1x,
    finish: () => ({
      canvas,
      anchorX: ax1x * scale,
      anchorY: ay1x * scale,
      scale,
    }),
  };
}

export function drawBakedSprite(
  ctx: CanvasRenderingContext2D,
  sprite: BakedSprite,
  worldX: number,
  worldY: number
): void {
  const sc = sprite.scale ?? 1;
  if (sc <= 1) {
    ctx.drawImage(
      sprite.canvas,
      Math.round(worldX - sprite.anchorX),
      Math.round(worldY - sprite.anchorY)
    );
    return;
  }
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    sprite.canvas,
    Math.round(worldX - sprite.anchorX / sc),
    Math.round(worldY - sprite.anchorY / sc),
    sprite.canvas.width / sc,
    sprite.canvas.height / sc
  );
  ctx.imageSmoothingEnabled = prevSmooth;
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
      const sx = x + (row % 2) * 3;
      const col = Math.floor(sx / 6);
      const isMortar = y % 4 === 0 || sx % 6 === 0;
      if (isMortar) return shade === 'dark' ? '#3d3732' : '#574f47';
      const isTopBevel = y % 4 === 1;
      const brickTone = hash2d(col, row);
      if (shade === 'dark') {
        if (isTopBevel && brickTone > 0.35) return '#7c7369';
        return brickTone > 0.65 ? '#6e665e' : brickTone > 0.3 ? '#615952' : '#58514b';
      }
      if (isTopBevel && brickTone > 0.3) return '#b5ab9d';
      return brickTone > 0.68 ? '#a49a8c' : brickTone > 0.32 ? '#92887b' : '#82796e';
    }
    case 'timber': {
      const my = ((y % 11) + 11) % 11;
      const mx = ((x % 12) + 12) % 12;
      const beamY = my === 0 || my === 1;
      const beamX = mx === 0 || mx === 1;
      const diag = Math.abs(mx - my) === 0 || Math.abs(11 - mx - my) === 0;
      if (beamY || beamX) {
        if (my === 0 || mx === 0) return shade === 'dark' ? '#3b2514' : '#57371e';
        return shade === 'dark' ? '#4a2f1a' : '#6b4628';
      }
      if (diag && mx > 2 && mx < 10 && my > 2 && my < 9) {
        return shade === 'dark' ? '#4d331d' : '#6e4a2b';
      }
      if (shade === 'dark') return n > 0.72 ? '#cabba0' : n > 0.3 ? '#beae92' : '#b2a185';
      return n > 0.76 ? '#f6ecd7' : n > 0.3 ? '#ebdec3' : '#dfd0b2';
    }
    case 'wood': {
      const plankSeam = y % 3 === 0;
      if (plankSeam) return shade === 'dark' ? '#3e2613' : '#57361c';
      const isHighlight = y % 3 === 1 && n > 0.45;
      if (shade === 'dark') return isHighlight ? '#78502e' : n > 0.5 ? '#694425' : '#5c3b1f';
      return isHighlight ? '#ad7b49' : n > 0.55 ? '#98693b' : '#855930';
    }
    case 'shingle_red': {
      const r = Math.floor(y / 3);
      const sx = x + (r % 2) * 2;
      const seam = y % 3 === 0 || sx % 4 === 0;
      if (seam) return shade === 'dark' ? '#4a1610' : '#692017';
      const tip = y % 3 === 1;
      if (shade === 'dark') return tip ? '#8f3226' : n > 0.5 ? '#7c291f' : '#6e231a';
      return tip ? '#cc5241' : n > 0.55 ? '#b84333' : '#a43729';
    }
    case 'shingle_orange': {
      const r = Math.floor(y / 3);
      const sx = x + (r % 2) * 2;
      const seam = y % 3 === 0 || sx % 4 === 0;
      if (seam) return shade === 'dark' ? '#5e2410' : '#803318';
      const tip = y % 3 === 1;
      if (shade === 'dark') return tip ? '#b04d28' : n > 0.5 ? '#9c401f' : '#8a371a';
      return tip ? '#e57747' : n > 0.55 ? '#d46336' : '#bf5228';
    }
    case 'shingle_green': {
      const r = Math.floor(y / 3);
      const sx = x + (r % 2) * 2;
      const seam = y % 3 === 0 || sx % 4 === 0;
      if (seam) return shade === 'dark' ? '#243317' : '#354822';
      const tip = y % 3 === 1;
      if (shade === 'dark') return tip ? '#536d35' : n > 0.5 ? '#465d2d' : '#3b4f25';
      return tip ? '#77984c' : n > 0.55 ? '#658240' : '#567036';
    }
    case 'shingle_brown': {
      const r = Math.floor(y / 3);
      const sx = x + (r % 2) * 2;
      const seam = y % 3 === 0 || sx % 4 === 0;
      if (seam) return shade === 'dark' ? '#36200e' : '#4e3016';
      const tip = y % 3 === 1;
      if (shade === 'dark') return tip ? '#704724' : n > 0.5 ? '#613c1d' : '#543317';
      return tip ? '#9e6b3d' : n > 0.55 ? '#8a5b31' : '#784d27';
    }
    case 'shingle_blue': {
      const r = Math.floor(y / 3);
      const sx = x + (r % 2) * 2;
      const seam = y % 3 === 0 || sx % 4 === 0;
      if (seam) return shade === 'dark' ? '#192636' : '#26394f';
      const tip = y % 3 === 1;
      if (shade === 'dark') return tip ? '#425e80' : n > 0.5 ? '#354d6b' : '#2c4059';
      return tip ? '#6389b5' : n > 0.55 ? '#507299' : '#415f82';
    }
    case 'thatch': {
      const streak = (x + y * 2) % 3 === 0;
      const bundle = y % 4 === 0;
      if (bundle) return shade === 'dark' ? '#876116' : '#ad8022';
      if (shade === 'dark') return streak ? '#9c731c' : '#b58724';
      return streak ? '#cfa12f' : n > 0.55 ? '#ecc354' : '#dbb03c';
    }
    case 'brick': {
      const row = Math.floor(y / 3);
      const sx = x + (row % 2) * 3;
      const mortar = y % 3 === 0 || sx % 6 === 0;
      if (mortar) return shade === 'dark' ? '#4a3830' : '#735c50';
      const tone = hash2d(Math.floor(sx / 6), row);
      if (shade === 'dark') return tone > 0.6 ? '#7f3326' : tone > 0.3 ? '#6d2a1e' : '#5e2319';
      return tone > 0.65 ? '#b84b36' : tone > 0.3 ? '#a13e2c' : '#8e3525';
    }
    case 'plaster_white': {
      if (shade === 'dark') return n > 0.72 ? '#d1c7b8' : n > 0.3 ? '#c4baa8' : '#b7ac9a';
      return n > 0.75 ? '#faf4e8' : n > 0.3 ? '#f0e7d6' : '#e4dac7';
    }
    case 'slate_dark': {
      const r = Math.floor(y / 3);
      const sx = x + (r % 2) * 2;
      const seam = y % 3 === 0 || sx % 4 === 0;
      if (seam) return shade === 'dark' ? '#1a2029' : '#26303d';
      const tip = y % 3 === 1;
      if (shade === 'dark') return tip ? '#3c4959' : n > 0.5 ? '#313c4a' : '#28313d';
      return tip ? '#5c6d82' : n > 0.55 ? '#4c5c70' : '#3f4d5e';
    }
    case 'copper_roof': {
      const rib = x % 4 === 0;
      if (rib) return shade === 'dark' ? '#244d47' : '#326b62';
      if (shade === 'dark') return n > 0.6 ? '#3a7a6e' : '#2f665c';
      return n > 0.65 ? '#5cb3a0' : n > 0.3 ? '#4a9b8a' : '#3d8576';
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

  const wallH = Math.max(4, heightPx);

  // Sunlit left-front face with eave AO at top & ground contact AO at bottom
  fillPixelPoly(
    ctx,
    [l0, b0, b1, l1],
    (x, y, _rx, ry) => {
      const base = textureColor(wallTex, x, y, 'light');
      if (ry <= 2) return shadeHex(base, 0.84);
      if (ry >= wallH - 1 && baseElev <= 1) return shadeHex(base, 0.88);
      return base;
    },
    '#2a1b10'
  );

  // Shaded right-front face with deeper eave AO
  fillPixelPoly(
    ctx,
    [b0, r0, r1, b1],
    (x, y, _rx, ry) => {
      const base = textureColor(wallTex, x, y, 'dark');
      if (ry <= 2) return shadeHex(base, 0.82);
      if (ry >= wallH - 1 && baseElev <= 1) return shadeHex(base, 0.86);
      return base;
    },
    '#22140b'
  );

  // Top surface with warm-sunlight subtle dither
  fillPixelPoly(
    ctx,
    [t1, r1, b1, l1],
    (x, y) => ((x + y) % 3 === 0 ? shadeHex(topColor, 0.96) : topColor),
    '#2a1b10'
  );

  // Crisp 1px sunlit vertical corner bevel where light face meets shadow face
  const cornerSteps = Math.max(1, Math.abs(b0[1] - b1[1]));
  ctx.fillStyle = 'rgba(255, 245, 220, 0.24)';
  for (let i = 2; i < cornerSteps - 1; i++) {
    ctx.fillRect(b1[0] - 1, b1[1] + i, 1, 1);
  }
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
  const t = isoPt(ax, ay, gx - 0.03, gy - 0.03, baseElev);
  const r = isoPt(ax, ay, gx + w + 0.03, gy - 0.03, baseElev);
  const b = isoPt(ax, ay, gx + w + 0.03, gy + h + 0.03, baseElev);
  const l = isoPt(ax, ay, gx - 0.03, gy + h + 0.03, baseElev);

  const ridgeBack: [number, number] = [Math.round((t[0] + l[0]) * 0.5), Math.round((t[1] + l[1]) * 0.5 - ridgePx)];
  const ridgeFront: [number, number] = [Math.round((r[0] + b[0]) * 0.5), Math.round((r[1] + b[1]) * 0.5 - ridgePx)];

  const roofMinY = Math.min(ridgeBack[1], ridgeFront[1]);
  const roofSpan = Math.max(6, Math.max(b[1], l[1]) - roofMinY);

  // Sunlit roof slope with ridge-to-eave lighting gradient
  fillPixelPoly(
    ctx,
    [t, r, ridgeFront, ridgeBack],
    (x, y) => {
      const base = textureColor(roofTex, x, y, 'light');
      const tNorm = Math.max(0, Math.min(1, (y - roofMinY) / roofSpan));
      return shadeHex(base, 1.07 - tNorm * 0.14);
    },
    '#29140c'
  );

  // Shaded roof slope with rich cool depth near eaves
  fillPixelPoly(
    ctx,
    [l, b, ridgeFront, ridgeBack],
    (x, y) => {
      const base = textureColor(roofTex, x, y, 'dark');
      const tNorm = Math.max(0, Math.min(1, (y - roofMinY) / roofSpan));
      return shadeHex(base, 1.04 - tNorm * 0.16);
    },
    '#221009'
  );

  // Gable triangle wall with subtle timber bargeboard outline
  fillPixelPoly(ctx, [b, r, ridgeFront], (x, y) => textureColor(gableTex, x, y, 'dark'), '#2b1a0e');

  // Sculpted timber bargeboard along front gable edges
  const drawEdgeLine = (p0: [number, number], p1: [number, number], col: string) => {
    ctx.fillStyle = col;
    const st = Math.max(Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1]));
    for (let i = 0; i <= st; i++) {
      const px = Math.round(p0[0] + ((p1[0] - p0[0]) * i) / Math.max(1, st));
      const py = Math.round(p0[1] + ((p1[1] - p0[1]) * i) / Math.max(1, st));
      ctx.fillRect(px, py, 1, 1);
    }
  };
  drawEdgeLine(b, ridgeFront, '#5c391e');
  drawEdgeLine(r, ridgeFront, '#754b28');

  // Warm sunlit terracotta ridge cap + dark base seam
  const steps = Math.max(Math.abs(ridgeFront[0] - ridgeBack[0]), Math.abs(ridgeFront[1] - ridgeBack[1]));
  for (let i = 0; i <= steps; i++) {
    const px = Math.round(ridgeBack[0] + ((ridgeFront[0] - ridgeBack[0]) * i) / Math.max(1, steps));
    const py = Math.round(ridgeBack[1] + ((ridgeFront[1] - ridgeBack[1]) * i) / Math.max(1, steps));
    ctx.fillStyle = i % 3 === 0 ? '#f6d8ae' : '#e0b37e';
    ctx.fillRect(px, py, 1, 1);
    ctx.fillStyle = 'rgba(42, 22, 12, 0.55)';
    ctx.fillRect(px, py + 1, 1, 1);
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
  // Soft directional cast ground shadow shifted slightly right-down so buildings sit firmly on terrain
  const shadowPts: [number, number][] = [
    isoPt(ax + 5, ay + 3, 0.08, 0.08),
    isoPt(ax + 5, ay + 3, w + 0.06, 0.08),
    isoPt(ax + 5, ay + 3, w + 0.06, h + 0.04),
    isoPt(ax + 5, ay + 3, 0.08, h + 0.04),
  ];
  fillPixelPoly(ctx, shadowPts, () => 'rgba(16, 20, 28, 0.24)');

  const pts: [number, number][] = [
    isoPt(ax, ay, 0.04, 0.04),
    isoPt(ax, ay, w - 0.04, 0.04),
    isoPt(ax, ay, w - 0.04, h - 0.04),
    isoPt(ax, ay, 0.04, h - 0.04),
  ];
  fillPixelPoly(
    ctx,
    pts,
    (x, y) => {
      const n = hash2d(x, y);
      if (n > 0.92) return 'rgba(44, 34, 22, 0.35)';
      return (x + y) % 2 === 0 ? padColor : ditherColor;
    },
    'rgba(38, 28, 18, 0.28)'
  );
}

export function drawPixelDoor(ctx: CanvasRenderingContext2D, x: number, y: number, w = 6, h = 10): void {
  // Stone doorstep threshold
  ctx.fillStyle = '#8b8175';
  ctx.fillRect(x - 1, y + h, w + 2, 1);
  // Arched dark oak casing
  ctx.fillStyle = '#241308';
  ctx.fillRect(x - 1, y, w + 2, h);
  ctx.fillRect(x, y - 1, w, 1);
  // Warm oak door planks
  ctx.fillStyle = '#633c1e';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#7a4c28';
  ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
  // Center plank seam & iron strap hinges
  ctx.fillStyle = '#402510';
  ctx.fillRect(x + Math.floor(w / 2), y, 1, h);
  ctx.fillStyle = '#334155';
  ctx.fillRect(x, y + 2, 2, 1);
  ctx.fillRect(x, y + h - 3, 2, 1);
  // Brass ring handle
  ctx.fillStyle = '#facc15';
  ctx.fillRect(x + w - 2, y + Math.floor(h / 2), 1, 1);
}

export function drawPixelWindow(ctx: CanvasRenderingContext2D, x: number, y: number, lit = true): void {
  // Wooden frame + lintel sill
  ctx.fillStyle = '#331e0f';
  ctx.fillRect(x - 1, y - 1, 6, 7);
  ctx.fillStyle = '#734b29';
  ctx.fillRect(x - 1, y + 5, 6, 1);
  // Glass panes with warm candlelit glow or cool sky reflection
  ctx.fillStyle = lit ? '#eab308' : '#4a657d';
  ctx.fillRect(x, y, 4, 5);
  if (lit) {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(x, y, 4, 3);
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(x, y, 2, 2);
  } else {
    ctx.fillStyle = '#7da0bd';
    ctx.fillRect(x, y, 2, 2);
  }
  // Leaded mullion cross
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(x + 2, y, 1, 5);
  ctx.fillRect(x, y + 2, 4, 1);
}

export function drawPixelChimney(ctx: CanvasRenderingContext2D, x: number, y: number, h = 14): void {
  // Stone/brick chimney shaft
  ctx.fillStyle = '#241710';
  ctx.fillRect(x - 4, y - h - 1, 8, h + 2);
  for (let py = 0; py < h; py++) {
    for (let px = -3; px < 3; px++) {
      const mortar = py % 3 === 0;
      ctx.fillStyle = mortar
        ? '#4e3f38'
        : px < 0
        ? '#9c8577'
        : '#756156';
      ctx.fillRect(x + px, y - h + py, 1, 1);
    }
  }
  // Protruding stone crown cap & dark flue
  ctx.fillStyle = '#2a1b10';
  ctx.fillRect(x - 5, y - h - 2, 10, 3);
  ctx.fillStyle = '#b3a598';
  ctx.fillRect(x - 4, y - h - 1, 8, 1);
  ctx.fillStyle = '#1c120c';
  ctx.fillRect(x - 3, y - h - 1, 6, 1);
}

export function drawBannerFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  poleH: number,
  primary: string,
  stripe: string
): void {
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(x, y - poleH, 2, poleH);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(x, y - poleH - 1, 2, 1);
  ctx.fillStyle = '#241308';
  ctx.fillRect(x + 2, y - poleH, 9, 6);
  ctx.fillStyle = primary;
  ctx.fillRect(x + 2, y - poleH + 1, 8, 4);
  ctx.fillStyle = stripe;
  ctx.fillRect(x + 2, y - poleH + 2, 8, 2);
  // Swallowtail notch
  ctx.clearRect(x + 9, y - poleH + 2, 2, 2);
}

export function drawFlowerBox(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#4a2c15';
  ctx.fillRect(x - 1, y, 6, 2);
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(x - 1, y - 1, 6, 1);
  ctx.fillStyle = '#f43f5e';
  ctx.fillRect(x, y - 2, 1, 1);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(x + 2, y - 2, 1, 1);
  ctx.fillStyle = '#fb7185';
  ctx.fillRect(x + 4, y - 2, 1, 1);
}

