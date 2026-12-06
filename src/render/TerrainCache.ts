import { GameState, SeasonType, TILE_H, TILE_W } from '../core/types';
import { getFootprintDiamond, gridCenterToWorld } from '../world/IsoMath';
import { getTile, getTileRoadTier } from '../world/WorldMap';

const SEASON_PALETTES: Record<
  SeasonType,
  {
    grass: string[];
    forest: string;
    stone: string;
    clay: string;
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
    clay: '#8f5534',
    water: ['#35789c', '#307094', '#3a80a6', '#327496'],
    grassHighlight: '#7db352',
    grassShadow: '#4a7531',
    flowerChance: 0.91,
  },
  summer: {
    grass: ['#5e913b', '#578936', '#659940', '#528232'],
    forest: '#47702d',
    stone: '#6b7075',
    clay: '#9a5b36',
    water: ['#2f7498', '#2a6c90', '#347ca1', '#2c7094'],
    grassHighlight: '#72a849',
    grassShadow: '#426b2a',
    flowerChance: 0.94,
  },
  autumn: {
    grass: ['#8c823b', '#817735', '#968b40', '#786e30'],
    forest: '#6b5b2a',
    stone: '#706e6b',
    clay: '#854c2c',
    water: ['#366d8c', '#316582', '#3a7494', '#336885'],
    grassHighlight: '#b09945',
    grassShadow: '#615625',
    flowerChance: 0.96,
  },
  winter: {
    grass: ['#dce6f2', '#d4e0ee', '#e3ecf6', '#cdd9e7'],
    forest: '#b4c5d8',
    stone: '#7b8591',
    clay: '#9e8577',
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
  private prevCanvas: HTMLCanvasElement;
  private prevCtx: CanvasRenderingContext2D;
  private dirty = true;
  private lastMapSize = -1;
  private lastSeason: SeasonType | null = null;
  private transitionTimer = 0;
  private readonly transitionDuration = 2.8;
  originX = 0;
  originY = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for TerrainCache');
    this.ctx = ctx;

    this.prevCanvas = document.createElement('canvas');
    const pCtx = this.prevCanvas.getContext('2d');
    if (!pCtx) throw new Error('2D prev context unavailable for TerrainCache');
    this.prevCtx = pCtx;
  }

  markDirty(): void {
    this.dirty = true;
  }

  dispose(): void {
    this.dirty = true;
    this.lastMapSize = -1;
    this.lastSeason = null;
    this.transitionTimer = 0;
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.prevCanvas.width = 0;
    this.prevCanvas.height = 0;
  }

  ensureBuilt(state: GameState): HTMLCanvasElement {
    const season = state.season ?? 'spring';
    if (!this.dirty && this.lastMapSize === state.mapSize && this.lastSeason === season) {
      return this.canvas;
    }
    if (
      this.lastSeason !== null &&
      this.lastSeason !== season &&
      this.lastMapSize === state.mapSize &&
      this.canvas.width > 0 &&
      this.canvas.height > 0
    ) {
      if (
        this.prevCanvas.width !== this.canvas.width ||
        this.prevCanvas.height !== this.canvas.height
      ) {
        this.prevCanvas.width = this.canvas.width;
        this.prevCanvas.height = this.canvas.height;
      }
      this.prevCtx.clearRect(0, 0, this.prevCanvas.width, this.prevCanvas.height);
      this.prevCtx.drawImage(this.canvas, 0, 0);
      this.transitionTimer = this.transitionDuration;
    }
    this.rebuild(state);
    this.lastMapSize = state.mapSize;
    this.lastSeason = season;
    this.dirty = false;
    return this.canvas;
  }

  renderToContext(
    targetCtx: CanvasRenderingContext2D,
    state: GameState,
    realDt: number,
    smoothTransition: boolean
  ): void {
    this.ensureBuilt(state);
    if (!smoothTransition) {
      this.transitionTimer = 0;
    }
    if (
      this.transitionTimer > 0 &&
      this.prevCanvas.width === this.canvas.width &&
      this.prevCanvas.height === this.canvas.height
    ) {
      const progress = Math.max(
        0,
        Math.min(1, 1 - this.transitionTimer / this.transitionDuration)
      );
      const smooth = progress * progress * (3 - 2 * progress);
      targetCtx.drawImage(this.prevCanvas, -this.originX, -this.originY);
      targetCtx.save();
      targetCtx.globalAlpha = smooth;
      targetCtx.drawImage(this.canvas, -this.originX, -this.originY);
      targetCtx.restore();
      this.transitionTimer = Math.max(0, this.transitionTimer - Math.max(0, realDt));
      return;
    }
    targetCtx.drawImage(this.canvas, -this.originX, -this.originY);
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
        } else if (tile.terrain === 'clay') {
          ctx.fillStyle = pal.clay;
        } else {
          ctx.fillStyle = pal.grass[tile.variant % pal.grass.length];
        }
        ctx.fill();

        if (
          tile.depositType &&
          tile.depositMax &&
          tile.depositAmount !== undefined &&
          tile.depositAmount < tile.depositMax * 0.28
        ) {
          ctx.fillStyle = 'rgba(20, 14, 10, 0.22)';
          ctx.fill();
        }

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
        } else if (roadTier === 0 && tile.terrain !== 'stone' && tile.terrain !== 'clay') {
          this.drawGrassPixels(ctx, Math.round(c.x), Math.round(c.y), x, y, tile.terrain === 'forest', pal);
        }

        if (roadTier === 1 || roadTier === 2) {
          if (tile.terrain === 'water') {
            this.drawPixelBridgeTile(ctx, state, x, y, roadTier);
          } else {
            this.drawPixelRoadTile(ctx, state, x, y, roadTier);
          }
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
    const borderCol = isCobble ? '#334155' : '#5e462b';
    const baseCol = isCobble ? '#526071' : '#8f6e47';
    const crownCol = isCobble ? '#7b8aa0' : '#b59062';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Determine active arms
    const activeArms: Array<{ mx: number; my: number; dx: number; dy: number }> = [];
    for (const n of neighbors) {
      const nt = getTile(state, x + n.dx, y + n.dy);
      if (nt && (getTileRoadTier(nt) > 0 || nt.buildingId !== null)) {
        const nc = gridCenterToWorld(x + n.dx * 0.5, y + n.dy * 0.5);
        activeArms.push({ mx: Math.round(nc.x), my: Math.round(nc.y), dx: n.dx, dy: n.dy });
      }
    }

    // 1. Dark curb / earth border
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = isCobble ? 19 : 17;
    for (const arm of activeArms) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(arm.mx, arm.my);
      ctx.stroke();
    }
    ctx.fillStyle = borderCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy, isCobble ? 13 : 12, isCobble ? 7 : 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Main road bed (mortar for cobble, compacted dirt for earth)
    ctx.strokeStyle = baseCol;
    ctx.lineWidth = isCobble ? 15 : 13;
    for (const arm of activeArms) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(arm.mx, arm.my);
      ctx.stroke();
    }
    ctx.fillStyle = baseCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy, isCobble ? 11 : 10, isCobble ? 5.5 : 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Crown surface
    ctx.strokeStyle = crownCol;
    ctx.lineWidth = isCobble ? 11 : 8;
    for (const arm of activeArms) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(arm.mx, arm.my);
      ctx.stroke();
    }
    ctx.fillStyle = crownCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy, isCobble ? 8 : 7, isCobble ? 4 : 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isCobble) {
      // 4a. Distinct chiseled flagstones with sunlit top-left bevels & dark mortar gaps
      const stones: Array<[number, number, number, number]> = [
        [-6, -3, 4, 2],
        [0, -4, 4, 2],
        [5, -2, 3, 2],
        [-8, 0, 4, 2],
        [-2, -1, 5, 2],
        [4, 0, 4, 2],
        [-5, 2, 4, 2],
        [1, 2, 4, 2],
      ];
      const drawStone = (sx: number, sy: number, w: number, h: number) => {
        ctx.fillStyle = '#3f4b5b';
        ctx.fillRect(sx, sy, w, h + 1);
        ctx.fillStyle = '#9aa8ba';
        ctx.fillRect(sx, sy, w - 1, h);
        ctx.fillStyle = '#dce4ee';
        ctx.fillRect(sx, sy, Math.max(1, w - 2), 1);
      };
      for (const [ox, oy, w, h] of stones) {
        drawStone(cx + ox, cy + oy, w, h);
      }
      for (const arm of activeArms) {
        const hx = Math.round((cx + arm.mx) * 0.5);
        const hy = Math.round((cy + arm.my) * 0.5);
        drawStone(hx - 3, hy - 1, 4, 2);
        drawStone(hx + 2, hy, 3, 2);
      }
    } else {
      // 4b. Cartwheel tracks & packed pebbles on dirt road
      ctx.strokeStyle = 'rgba(92, 66, 36, 0.55)';
      ctx.lineWidth = 1.5;
      for (const arm of activeArms) {
        const ox = arm.dx !== 0 ? 0 : 2;
        const oy = arm.dy !== 0 ? 0 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - ox, cy - oy);
        ctx.lineTo(arm.mx - ox, arm.my - oy);
        ctx.moveTo(cx + ox, cy + oy);
        ctx.lineTo(arm.mx + ox, arm.my + oy);
        ctx.stroke();
      }
      for (let i = 0; i < 8; i++) {
        const px = cx + Math.round((tileHash(x, y, i + 40) - 0.5) * 16);
        const py = cy + Math.round((tileHash(x, y, i + 60) - 0.5) * 8);
        ctx.fillStyle = i % 3 === 0 ? '#dfc59c' : i % 2 === 0 ? '#745633' : '#a88456';
        ctx.fillRect(px, py, i % 3 === 0 ? 2 : 1, 1);
      }
    }

    ctx.restore();
  }

  private drawPixelBridgeTile(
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

    const isStone = roadTier === 2;
    const activeArms: Array<{ mx: number; my: number; dx: number; dy: number }> = [];
    for (const n of neighbors) {
      const nt = getTile(state, x + n.dx, y + n.dy);
      if (
        nt &&
        (getTileRoadTier(nt) > 0 ||
          nt.buildingId !== null ||
          (nt.terrain !== 'water' && nt.terrain !== 'stone' && nt.terrain !== 'clay'))
      ) {
        const nc = gridCenterToWorld(x + n.dx * 0.5, y + n.dy * 0.5);
        activeArms.push({ mx: Math.round(nc.x), my: Math.round(nc.y), dx: n.dx, dy: n.dy });
      }
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Water shadow & submerged pilings / stone arch piers
    ctx.fillStyle = 'rgba(12, 28, 44, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    const postColor = isStone ? '#475569' : '#4a3018';
    const postHighlight = isStone ? '#94a3b8' : '#7c532c';
    const pierOffsets: Array<[number, number]> = [
      [-10, -2],
      [10, -2],
      [-8, 3],
      [8, 3],
    ];
    for (const [ox, oy] of pierOffsets) {
      ctx.fillStyle = postColor;
      ctx.fillRect(cx + ox - 1, cy + oy, 3, 6);
      ctx.fillStyle = postHighlight;
      ctx.fillRect(cx + ox - 1, cy + oy, 2, 2);
    }

    // 2. Bridge outer frame / parapet
    const frameCol = isStone ? '#334155' : '#4a321a';
    const deckCol = isStone ? '#64748b' : '#8a5d32';
    const topCol = isStone ? '#94a3b8' : '#b8834a';

    ctx.strokeStyle = frameCol;
    ctx.lineWidth = isStone ? 20 : 18;
    for (const arm of activeArms) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 1);
      ctx.lineTo(arm.mx, arm.my - 1);
      ctx.stroke();
    }
    ctx.fillStyle = frameCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1, isStone ? 14 : 13, isStone ? 7.5 : 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Main bridge deck
    ctx.strokeStyle = deckCol;
    ctx.lineWidth = isStone ? 15 : 14;
    for (const arm of activeArms) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 1);
      ctx.lineTo(arm.mx, arm.my - 1);
      ctx.stroke();
    }
    ctx.fillStyle = deckCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1, isStone ? 11.5 : 10.5, isStone ? 6 : 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4. Sunlit top surface
    ctx.strokeStyle = topCol;
    ctx.lineWidth = isStone ? 11 : 10;
    for (const arm of activeArms) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 2);
      ctx.lineTo(arm.mx, arm.my - 2);
      ctx.stroke();
    }
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 2, isStone ? 9 : 8.5, isStone ? 4.5 : 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isStone) {
      // Stone bridge flagstones + parapet caps
      const stones: Array<[number, number, number, number]> = [
        [-6, -4, 4, 2],
        [0, -4, 4, 2],
        [-7, -1, 5, 2],
        [0, -1, 5, 2],
        [-4, 1, 4, 2],
        [2, 1, 4, 2],
      ];
      for (const [ox, oy, w, h] of stones) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(cx + ox, cy + oy, w, h + 1);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(cx + ox, cy + oy, w - 1, 1);
      }
    } else {
      // Wooden bridge transverse planks & side rail posts
      for (let i = -7; i <= 7; i += 3) {
        ctx.fillStyle = '#5c3c1e';
        ctx.fillRect(cx + i, cy - 5, 1, 6);
        ctx.fillStyle = '#cfa06b';
        ctx.fillRect(cx + i + 1, cy - 5, 1, 5);
      }
      // Wooden railing posts
      ctx.fillStyle = '#3d2511';
      ctx.fillRect(cx - 9, cy - 6, 2, 4);
      ctx.fillRect(cx + 8, cy - 6, 2, 4);
      ctx.fillRect(cx - 8, cy + 1, 2, 4);
      ctx.fillRect(cx + 7, cy + 1, 2, 4);
    }

    ctx.restore();
  }
}
