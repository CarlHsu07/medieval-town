import { GameState, SeasonType, TILE_H, TILE_W } from '../core/types';
import { getFootprintDiamond, gridCenterToWorld } from '../world/IsoMath';
import { getTile, getTileRoadTier } from '../world/WorldMap';

const SEASON_PALETTES: Record<
  SeasonType,
  {
    grass: string[];
    forest: string;
    stone: string;
    water: string[];
    grassHighlight: string;
    grassShadow: string;
    flowerChance: number;
  }
> = {
  spring: {
    grass: ['#699944', '#63913f', '#70a149', '#5e8c3c'],
    forest: '#527c36',
    stone: '#6b7075',
    water: ['#35789c', '#307094', '#3a80a6', '#327496'],
    grassHighlight: '#7db352',
    grassShadow: '#4a7531',
    flowerChance: 0.91,
  },
  summer: {
    grass: ['#5e913b', '#578936', '#659940', '#528232'],
    forest: '#47702d',
    stone: '#6b7075',
    water: ['#2f7498', '#2a6c90', '#347ca1', '#2c7094'],
    grassHighlight: '#72a849',
    grassShadow: '#426b2a',
    flowerChance: 0.94,
  },
  autumn: {
    grass: ['#8c823b', '#817735', '#968b40', '#786e30'],
    forest: '#6b5b2a',
    stone: '#706e6b',
    water: ['#366d8c', '#316582', '#3a7494', '#336885'],
    grassHighlight: '#b09945',
    grassShadow: '#615625',
    flowerChance: 0.96,
  },
  winter: {
    grass: ['#dce6f2', '#d4e0ee', '#e3ecf6', '#cdd9e7'],
    forest: '#b4c5d8',
    stone: '#7b8591',
    water: ['#507f9e', '#497694', '#5788a8', '#4b7a99'],
    grassHighlight: '#f1f5f9',
    grassShadow: '#9fb3c8',
    flowerChance: 1.01,
  },
};

function tileHash(x: number, y: number, salt: number): number {
  let n = (x * 374761393 + y * 668265263 + salt * 1442695041) ^ 0x5bf03635;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export class TerrainCache {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dirty = true;
  private lastMapSize = -1;
  private lastSeason: SeasonType | null = null;
  originX = 0;
  originY = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for TerrainCache');
    this.ctx = ctx;
  }

  markDirty(): void {
    this.dirty = true;
  }

  ensureBuilt(state: GameState): HTMLCanvasElement {
    const season = state.season ?? 'spring';
    if (!this.dirty && this.lastMapSize === state.mapSize && this.lastSeason === season) {
      return this.canvas;
    }
    this.rebuild(state);
    this.lastMapSize = state.mapSize;
    this.lastSeason = season;
    this.dirty = false;
    return this.canvas;
  }

  private rebuild(state: GameState): void {
    const size = state.mapSize;
    const season = state.season ?? 'spring';
    const pal = SEASON_PALETTES[season];
    const pad = 64;
    const totalW = size * TILE_W + pad * 2;
    const totalH = size * TILE_H + pad * 2 + 24;

    if (this.canvas.width !== totalW || this.canvas.height !== totalH) {
      this.canvas.width = totalW;
      this.canvas.height = totalH;
    }

    this.originX = Math.floor(totalW * 0.5);
    this.originY = pad;

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, totalW, totalH);
    ctx.save();
    ctx.translate(this.originX, this.originY);

    this.drawIslandSkirt(ctx, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tile = getTile(state, x, y);
        if (!tile) continue;

        const [top, right, bottom, left] = getFootprintDiamond(x, y, 1, 1);

        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(right.x, right.y);
        ctx.lineTo(bottom.x, bottom.y);
        ctx.lineTo(left.x, left.y);
        ctx.closePath();

        if (tile.terrain === 'water') {
          ctx.fillStyle = pal.water[tile.variant % pal.water.length];
        } else if (tile.terrain === 'forest') {
          ctx.fillStyle = pal.forest;
        } else if (tile.terrain === 'stone') {
          ctx.fillStyle = pal.stone;
        } else {
          ctx.fillStyle = pal.grass[tile.variant % pal.grass.length];
        }
        ctx.fill();

        // Crisp subtle grid edge
        ctx.strokeStyle =
          tile.terrain === 'water'
            ? 'rgba(180,230,255,0.12)'
            : season === 'winter'
              ? 'rgba(100,116,139,0.16)'
              : 'rgba(24,46,16,0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Micro-pixel surface texture details
        const c = gridCenterToWorld(x, y);
        const roadTier = getTileRoadTier(tile);
        if (tile.terrain === 'water') {
          this.drawWaterPixels(ctx, Math.round(c.x), Math.round(c.y), x, y, season);
        } else if (roadTier === 0 && tile.terrain !== 'stone') {
          this.drawGrassPixels(ctx, Math.round(c.x), Math.round(c.y), x, y, tile.terrain === 'forest', pal);
        }

        if (roadTier === 1 || roadTier === 2) {
          this.drawPixelRoadTile(ctx, state, x, y, roadTier);
        }
      }
    }

    ctx.restore();
  }

  private drawGrassPixels(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    gx: number,
    gy: number,
    isForest: boolean,
    pal: (typeof SEASON_PALETTES)['spring']
  ): void {
    const count = isForest ? 5 : 7;
    for (let i = 0; i < count; i++) {
      const rx = Math.round((tileHash(gx, gy, i * 2) - 0.5) * 34);
      const ry = Math.round((tileHash(gx, gy, i * 2 + 1) - 0.5) * 14);
      // Keep strictly inside diamond: |rx|/32 + |ry|/16 < 0.85
      if (Math.abs(rx) / 32 + Math.abs(ry) / 16 > 0.82) continue;
      const pick = tileHash(gx, gy, i + 99);
      if (pick > pal.flowerChance && !isForest) {
        // Tiny wildflower pixel speck
        ctx.fillStyle = pick > 0.965 ? '#fef08a' : '#f8fafc';
        ctx.fillRect(cx + rx, cy + ry, 1, 1);
      } else {
        ctx.fillStyle = pick > 0.5 ? pal.grassHighlight : pal.grassShadow;
        ctx.fillRect(cx + rx, cy + ry, 1, 1);
        ctx.fillRect(cx + rx + 1, cy + ry - 1, 1, 1);
      }
    }
  }

  private drawWaterPixels(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    gx: number,
    gy: number,
    season: SeasonType
  ): void {
    for (let i = 0; i < 4; i++) {
      const rx = Math.round((tileHash(gx, gy, i * 3) - 0.5) * 28);
      const ry = Math.round((tileHash(gx, gy, i * 3 + 1) - 0.5) * 12);
      if (Math.abs(rx) / 32 + Math.abs(ry) / 16 > 0.78) continue;
      ctx.fillStyle =
        season === 'winter'
          ? i % 2 === 0
            ? '#cbd5e1'
            : '#3b6480'
          : i % 2 === 0
            ? '#68b2d6'
            : '#285e7d';
      ctx.fillRect(cx + rx, cy + ry, 3, 1);
    }
  }

  private drawIslandSkirt(ctx: CanvasRenderingContext2D, size: number): void {
    const [, right, bottom, left] = getFootprintDiamond(0, 0, size, size);
    const depth = 16;

    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(bottom.x, bottom.y + depth);
    ctx.lineTo(left.x, left.y + depth);
    ctx.closePath();
    ctx.fillStyle = '#5c4632';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(right.x, right.y + depth);
    ctx.lineTo(bottom.x, bottom.y + depth);
    ctx.closePath();
    ctx.fillStyle = '#473424';
    ctx.fill();
  }

  private drawPixelRoadTile(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    x: number,
    y: number,
    roadTier: 1 | 2
  ): void {
    const center = gridCenterToWorld(x, y);
    const cx = Math.round(center.x);
    const cy = Math.round(center.y);
    const neighbors = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];

    const isCobble = roadTier === 2;
    const outerCol = isCobble ? '#57534e' : '#755c3c';
    const hubCol = isCobble ? '#9ca3af' : '#ad8e60';
    const innerCol = isCobble ? '#cbd5e1' : '#bfa071';
    const fleckLight = isCobble ? '#f1f5f9' : '#d9be91';
    const fleckDark = isCobble ? '#64748b' : '#856945';

    ctx.save();
    ctx.lineCap = 'round';

    ctx.strokeStyle = outerCol;
    ctx.lineWidth = isCobble ? 15 : 14;
    let connected = false;
    for (const n of neighbors) {
      const nt = getTile(state, x + n.dx, y + n.dy);
      if (nt && (getTileRoadTier(nt) > 0 || nt.buildingId !== null)) {
        const nc = gridCenterToWorld(x + n.dx * 0.5, y + n.dy * 0.5);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(Math.round(nc.x), Math.round(nc.y));
        ctx.stroke();
        connected = true;
      }
    }

    ctx.fillStyle = hubCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = innerCol;
    ctx.lineWidth = 9;
    if (connected) {
      for (const n of neighbors) {
        const nt = getTile(state, x + n.dx, y + n.dy);
        if (nt && (getTileRoadTier(nt) > 0 || nt.buildingId !== null)) {
          const nc = gridCenterToWorld(x + n.dx * 0.5, y + n.dy * 0.5);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(Math.round(nc.x), Math.round(nc.y));
          ctx.stroke();
        }
      }
    }

    for (let i = 0; i < (isCobble ? 8 : 6); i++) {
      const px = cx + Math.round((tileHash(x, y, i + 40) - 0.5) * 14);
      const py = cy + Math.round((tileHash(x, y, i + 60) - 0.5) * 7);
      ctx.fillStyle = i % 2 === 0 ? fleckLight : fleckDark;
      ctx.fillRect(px, py, 2, 1);
    }

    ctx.restore();
  }
}
