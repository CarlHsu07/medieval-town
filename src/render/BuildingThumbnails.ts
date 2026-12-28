import { BuildingLevel, BuildingType, clampBuildingLevel } from '../core/types';
import { SpriteBank } from './SpriteBank';

/**
 * Lazily renders and caches crisp 48x48 isometric building thumbnails straight from SpriteBank.
 * Ensures every UI build card, quick-dock button, and inspector header shows the exact
 * handcrafted building art (including Lv.1/Lv.2/Lv.3 visual evolution) used on the map.
 */
export class BuildingThumbnails {
  private cache = new Map<string, string>();

  constructor(private sprites: SpriteBank) {}

  getThumbnail(type: BuildingType, level: BuildingLevel = 1): string | null {
    const lvl = clampBuildingLevel(level);
    const key = `${type}_${lvl}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    if (typeof document === 'undefined') return null;

    const url =
      type === 'road' || type === 'cobble_road'
        ? this.bakeRoadThumb(type === 'cobble_road')
        : this.bakeSpriteThumb(type, lvl);
    if (url) {
      this.cache.set(key, url);
    }
    return url;
  }

  private bakeRoadThumb(isCobble: boolean): string | null {
    const size = 96;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.scale(2, 2);
    ctx.imageSmoothingEnabled = true;

    const cx = 24;
    const cy = 26;
    // Isometric grass base diamond
    ctx.fillStyle = '#5c8c3a';
    ctx.strokeStyle = '#2d4a1b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx + 21, cy);
    ctx.lineTo(cx, cy + 13);
    ctx.lineTo(cx - 21, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Diagonal medieval road ribbon
    ctx.lineCap = 'round';
    ctx.strokeStyle = isCobble ? '#334155' : '#5e462b';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 7);
    ctx.lineTo(cx + 12, cy + 7);
    ctx.stroke();

    ctx.strokeStyle = isCobble ? '#7b8aa0' : '#b59062';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 7);
    ctx.lineTo(cx + 12, cy + 7);
    ctx.stroke();

    if (isCobble) {
      const stones: Array<[number, number]> = [
        [-8, -5],
        [-3, -2],
        [2, 1],
        [7, 4],
        [-5, -1],
        [0, 2],
        [5, 5],
      ];
      for (const [ox, oy] of stones) {
        ctx.fillStyle = '#3f4b5b';
        ctx.fillRect(cx + ox - 2, cy + oy - 1, 5, 3);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(cx + ox - 2, cy + oy - 1, 4, 2);
      }
    } else {
      ctx.strokeStyle = '#6e4e2a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy - 8);
      ctx.lineTo(cx + 11, cy + 5);
      ctx.moveTo(cx - 11, cy - 5);
      ctx.lineTo(cx + 11, cy + 8);
      ctx.stroke();
    }

    return c.toDataURL('image/png');
  }

  private bakeSpriteThumb(type: BuildingType, level: BuildingLevel): string | null {
    const sprite =
      type === 'palisade' || type === 'stone_wall'
        ? this.sprites.getWall(type, 10, level)
        : this.sprites.getBuilding(type, true, 0, level);
    if (!sprite) return null;

    const src = sprite.canvas;
    const sw = src.width;
    const sh = src.height;
    const sctx = src.getContext('2d');
    if (!sctx || sw <= 0 || sh <= 0) return null;

    // Trim transparent margins so 1x1, 2x2, and 3x3 buildings all fill the frame cleanly
    const data = sctx.getImageData(0, 0, sw, sh).data;
    let minX = sw;
    let minY = sh;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < sh; y++) {
      const row = y * sw * 4;
      for (let x = 0; x < sw; x++) {
        if (data[row + x * 4 + 3] > 16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const outSize = 96;
    const pad = 6;
    const avail = outSize - pad * 2;
    const scale = Math.min(avail / cropW, avail / cropH);
    const dw = Math.max(1, Math.round(cropW * scale));
    const dh = Math.max(1, Math.round(cropH * scale));
    const dx = Math.round((outSize - dw) * 0.5);
    const dy = Math.round((outSize - dh) * 0.5);

    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    const octx = out.getContext('2d');
    if (!octx) return null;
    octx.imageSmoothingEnabled = (sprite.scale ?? 1) > 1 || scale < 0.85;
    octx.drawImage(src, minX, minY, cropW, cropH, dx, dy, dw, dh);
    return out.toDataURL('image/png');
  }
}
