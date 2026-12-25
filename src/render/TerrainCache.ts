import { GameState, SeasonType, TILE_H, TILE_W } from '../core/types';
import { getFootprintDiamond, gridCenterToWorld, gridToWorld } from '../world/IsoMath';
import { getTile, getTileRoadTier } from '../world/WorldMap';

const CHUNK_TILES = 16;
const CHUNK_PAD = 32;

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

const MAX_CACHED_CHUNKS = 36;

interface TerrainChunk {
  cx: number;
  cy: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  originX: number; // world X corresponding to canvas x=0 (worldX - originX)
  originY: number; // world Y corresponding to canvas y=0
  width: number;
  height: number;
  dirty: boolean;
  lastUsedFrame: number;
}

export class TerrainCache {
  private chunks = new Map<number, TerrainChunk>();
  private prevChunks = new Map<number, TerrainChunk>();
  private lastMapSize = -1;
  private lastSeason: SeasonType | null = null;
  private transitionTimer = 0;
  private readonly transitionDuration = 2.8;
  private frameCounter = 0;

  private chunkKey(cx: number, cy: number): number {
    return cy * 64 + cx;
  }

  getCachedChunkCount(): number {
    return this.chunks.size;
  }

  getPrevChunkCount(): number {
    return this.prevChunks.size;
  }

  markDirty(gx?: number, gy?: number): void {
    if (gx === undefined || gy === undefined) {
      for (const ch of this.chunks.values()) ch.dirty = true;
      return;
    }
    // Dirties owning chunk and adjacent chunk if on chunk boundary (for road neighbor connections)
    const cx = Math.floor(gx / CHUNK_TILES);
    const cy = Math.floor(gy / CHUNK_TILES);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0) continue;
        const ch = this.chunks.get(this.chunkKey(nx, ny));
        if (ch) ch.dirty = true;
      }
    }
  }

  dispose(): void {
    for (const ch of this.chunks.values()) {
      ch.canvas.width = 0;
      ch.canvas.height = 0;
    }
    for (const ch of this.prevChunks.values()) {
      ch.canvas.width = 0;
      ch.canvas.height = 0;
    }
    this.chunks.clear();
    this.prevChunks.clear();
    this.lastMapSize = -1;
    this.lastSeason = null;
    this.transitionTimer = 0;
    this.frameCounter = 0;
  }

  private clearPrevChunks(): void {
    for (const ch of this.prevChunks.values()) {
      ch.canvas.width = 0;
      ch.canvas.height = 0;
    }
    this.prevChunks.clear();
  }

  private evictStaleChunks(currentFrame: number): void {
    while (this.chunks.size > MAX_CACHED_CHUNKS) {
      let oldestKey: number | null = null;
      let oldestFrame = currentFrame;
      for (const [key, ch] of this.chunks.entries()) {
        if (ch.lastUsedFrame < oldestFrame) {
          oldestFrame = ch.lastUsedFrame;
          oldestKey = key;
        }
      }
      if (oldestKey === null) break;
      const victim = this.chunks.get(oldestKey);
      if (victim) {
        victim.canvas.width = 0;
        victim.canvas.height = 0;
      }
      this.chunks.delete(oldestKey);
    }
  }

  private createOrResizeChunk(cx: number, cy: number, mapSize: number): TerrainChunk {
    const x0 = cx * CHUNK_TILES;
    const y0 = cy * CHUNK_TILES;
    const x1 = Math.min(mapSize, x0 + CHUNK_TILES);
    const y1 = Math.min(mapSize, y0 + CHUNK_TILES);

    const minWX = Math.floor((x0 - y1) * (TILE_W * 0.5) - CHUNK_PAD);
    const maxWX = Math.ceil((x1 - y0) * (TILE_W * 0.5) + CHUNK_PAD);
    const minWY = Math.floor((x0 + y0) * (TILE_H * 0.5) - CHUNK_PAD);
    const maxWY = Math.ceil((x1 + y1) * (TILE_H * 0.5) + CHUNK_PAD + 24);
    const w = Math.max(1, maxWX - minWX);
    const h = Math.max(1, maxWY - minWY);

    const key = this.chunkKey(cx, cy);
    let chunk = this.chunks.get(key);
    if (!chunk) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D context unavailable for TerrainCache chunk');
      chunk = {
        cx,
        cy,
        canvas,
        ctx,
        originX: minWX,
        originY: minWY,
        width: w,
        height: h,
        dirty: true,
        lastUsedFrame: this.frameCounter,
      };
      this.chunks.set(key, chunk);
    } else if (chunk.width !== w || chunk.height !== h || chunk.originX !== minWX || chunk.originY !== minWY) {
      chunk.canvas.width = w;
      chunk.canvas.height = h;
      chunk.originX = minWX;
      chunk.originY = minWY;
      chunk.width = w;
      chunk.height = h;
      chunk.dirty = true;
    }
    chunk.lastUsedFrame = this.frameCounter;
    return chunk;
  }

  private syncMetadata(state: GameState, smoothTransition: boolean): void {
    const season = state.season ?? 'spring';
    if (this.lastMapSize !== state.mapSize) {
      this.clearPrevChunks();
      for (const ch of this.chunks.values()) {
        ch.canvas.width = 0;
        ch.canvas.height = 0;
      }
      this.chunks.clear();
      this.lastMapSize = state.mapSize;
      this.lastSeason = season;
      this.transitionTimer = 0;
      return;
    }

    if (this.lastSeason !== null && this.lastSeason !== season) {
      this.clearPrevChunks();
      const allowCrossfade = smoothTransition && state.mapSize < 128 && this.chunks.size > 0;
      if (allowCrossfade) {
        // Move current baked chunks into prevChunks for smooth seasonal crossfade on <= 96 maps
        for (const [key, ch] of this.chunks.entries()) {
          if (!ch.dirty && ch.canvas.width > 0 && ch.canvas.height > 0) {
            this.prevChunks.set(key, ch);
          } else {
            ch.canvas.width = 0;
            ch.canvas.height = 0;
          }
        }
        this.chunks.clear();
        this.transitionTimer = this.transitionDuration;
      } else {
        for (const ch of this.chunks.values()) ch.dirty = true;
        this.transitionTimer = 0;
      }
    }
    this.lastSeason = season;
  }

  renderToContext(
    targetCtx: CanvasRenderingContext2D,
    state: GameState,
    realDt: number,
    smoothTransition: boolean,
    viewBounds?: { minWX: number; maxWX: number; minWY: number; maxWY: number }
  ): void {
    this.frameCounter += 1;
    const effectiveSmooth = smoothTransition && state.mapSize < 128;
    this.syncMetadata(state, effectiveSmooth);
    if (!effectiveSmooth) {
      this.transitionTimer = 0;
      this.clearPrevChunks();
    }

    const size = state.mapSize;
    const numChunks = Math.ceil(size / CHUNK_TILES);
    const hasTransition = this.transitionTimer > 0 && this.prevChunks.size > 0;
    let smooth = 1;
    if (hasTransition) {
      const progress = Math.max(0, Math.min(1, 1 - this.transitionTimer / this.transitionDuration));
      smooth = progress * progress * (3 - 2 * progress);
    }

    for (let cy = 0; cy < numChunks; cy++) {
      for (let cx = 0; cx < numChunks; cx++) {
        const x0 = cx * CHUNK_TILES;
        const y0 = cy * CHUNK_TILES;
        const x1 = Math.min(size, x0 + CHUNK_TILES);
        const y1 = Math.min(size, y0 + CHUNK_TILES);
        const minWX = (x0 - y1) * (TILE_W * 0.5) - CHUNK_PAD;
        const maxWX = (x1 - y0) * (TILE_W * 0.5) + CHUNK_PAD;
        const minWY = (x0 + y0) * (TILE_H * 0.5) - CHUNK_PAD;
        const maxWY = (x1 + y1) * (TILE_H * 0.5) + CHUNK_PAD + 24;

        if (
          viewBounds &&
          (maxWX < viewBounds.minWX ||
            minWX > viewBounds.maxWX ||
            maxWY < viewBounds.minWY ||
            minWY > viewBounds.maxWY)
        ) {
          continue;
        }

        const chunk = this.createOrResizeChunk(cx, cy, size);
        if (chunk.dirty) {
          this.rebuildChunk(state, chunk);
          chunk.dirty = false;
        }

        const prev = hasTransition ? this.prevChunks.get(this.chunkKey(cx, cy)) : undefined;
        if (prev && prev.width === chunk.width && prev.height === chunk.height) {
          targetCtx.drawImage(prev.canvas, prev.originX, prev.originY);
          targetCtx.save();
          targetCtx.globalAlpha = smooth;
          targetCtx.drawImage(chunk.canvas, chunk.originX, chunk.originY);
          targetCtx.restore();
        } else {
          targetCtx.drawImage(chunk.canvas, chunk.originX, chunk.originY);
        }
      }
    }

    this.evictStaleChunks(this.frameCounter);

    if (hasTransition) {
      this.transitionTimer = Math.max(0, this.transitionTimer - Math.max(0, realDt));
      if (this.transitionTimer <= 0) {
        this.clearPrevChunks();
      }
    }
  }

  private rebuildChunk(state: GameState, chunk: TerrainChunk): void {
    const size = state.mapSize;
    const season = state.season ?? 'spring';
    const pal = SEASON_PALETTES[season];
    const ctx = chunk.ctx;

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, chunk.width, chunk.height);
    ctx.save();
    ctx.translate(-chunk.originX, -chunk.originY);

    const x0 = chunk.cx * CHUNK_TILES;
    const y0 = chunk.cy * CHUNK_TILES;
    const x1 = Math.min(size, x0 + CHUNK_TILES);
    const y1 = Math.min(size, y0 + CHUNK_TILES);

    // Draw cliff skirts along south-west (y === size - 1) and south-east (x === size - 1) island borders
    const depth = 16;
    if (y1 === size) {
      for (let x = x0; x < x1; x++) {
        const p0 = gridToWorld(x, size);
        const p1 = gridToWorld(x + 1, size);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p1.x, p1.y + depth);
        ctx.lineTo(p0.x, p0.y + depth);
        ctx.closePath();
        ctx.fillStyle = '#5c4632';
        ctx.fill();
      }
    }
    if (x1 === size) {
      for (let y = y0; y < y1; y++) {
        const p0 = gridToWorld(size, y);
        const p1 = gridToWorld(size, y + 1);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p1.x, p1.y + depth);
        ctx.lineTo(p0.x, p0.y + depth);
        ctx.closePath();
        ctx.fillStyle = '#473424';
        ctx.fill();
      }
    }

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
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

        ctx.strokeStyle =
          tile.terrain === 'water'
            ? 'rgba(180,230,255,0.12)'
            : season === 'winter'
              ? 'rgba(100,116,139,0.16)'
              : 'rgba(24,46,16,0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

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
      if (Math.abs(rx) / 32 + Math.abs(ry) / 16 > 0.82) continue;
      const pick = tileHash(gx, gy, i + 99);
      if (pick > pal.flowerChance && !isForest) {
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

    const activeArms: Array<{ mx: number; my: number; dx: number; dy: number }> = [];
    for (const n of neighbors) {
      const nt = getTile(state, x + n.dx, y + n.dy);
      if (nt && (getTileRoadTier(nt) > 0 || nt.buildingId !== null)) {
        const nc = gridCenterToWorld(x + n.dx * 0.5, y + n.dy * 0.5);
        activeArms.push({ mx: Math.round(nc.x), my: Math.round(nc.y), dx: n.dx, dy: n.dy });
      }
    }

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
      for (let i = -7; i <= 7; i += 3) {
        ctx.fillStyle = '#5c3c1e';
        ctx.fillRect(cx + i, cy - 5, 1, 6);
        ctx.fillStyle = '#cfa06b';
        ctx.fillRect(cx + i + 1, cy - 5, 1, 5);
      }
      ctx.fillStyle = '#3d2511';
      ctx.fillRect(cx - 9, cy - 6, 2, 4);
      ctx.fillRect(cx + 8, cy - 6, 2, 4);
      ctx.fillRect(cx - 8, cy + 1, 2, 4);
      ctx.fillRect(cx + 7, cy + 1, 2, 4);
    }

    ctx.restore();
  }
}
