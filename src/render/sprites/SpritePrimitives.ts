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
