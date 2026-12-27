import { GameState, SeasonType, TerrainGridMode, TILE_H, TILE_W } from '../core/types';
import { getFootprintDiamond, gridCenterToWorld, gridToWorld } from '../world/IsoMath';
import { getTile, getTileRoadTier } from '../world/WorldMap';

export type { TerrainGridMode };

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
    waterShallow: string;
    shoreBank: string;
    grassHighlight: string;
    grassShadow: string;
    flowerChance: number;
  }
> = {
  spring: {
    grass: ['#6c9b46', '#679542', '#71a14a', '#63913f'],
    forest: '#547e37',
    stone: '#6f7479',
    clay: '#945937',
    water: ['#35799e', '#327397', '#387fa5', '#33769a'],
    waterShallow: '#58a6c9',
    shoreBank: '#9c865e',
    grassHighlight: '#81b656',
    grassShadow: '#4d7833',
    flowerChance: 0.89,
  },
  summer: {
    grass: ['#61933d', '#5c8d39', '#679a42', '#578836'],
    forest: '#49732f',
    stone: '#6f7479',
    clay: '#9c5d38',
    water: ['#2f7599', '#2c6f92', '#337ba0', '#2e7296'],
    waterShallow: '#4e9ec2',
    shoreBank: '#9b8257',
    grassHighlight: '#76ad4c',
    grassShadow: '#446e2b',
    flowerChance: 0.93,
  },
  autumn: {
    grass: ['#8f843d', '#877c38', '#968b42', '#817735'],
    forest: '#6d5e2c',
    stone: '#73716e',
    clay: '#894f2e',
    water: ['#366e8e', '#336886', '#3a7495', '#346b89'],
    waterShallow: '#5693b2',
    shoreBank: '#8a734c',
    grassHighlight: '#b39d48',
    grassShadow: '#645927',
    flowerChance: 0.96,
  },
  winter: {
    grass: ['#dce6f2', '#d7e2ef', '#e1eaf5', '#d3dfec'],
    forest: '#b8c8db',
    stone: '#7f8995',
    clay: '#a1887a',
    water: ['#50809f', '#4c7997', '#5587a7', '#4e7c9b'],
    waterShallow: '#79a8c4',
    shoreBank: '#b9c6d4',
    grassHighlight: '#f1f5f9',
    grassShadow: '#a6b8cc',
    flowerChance: 1.01,
  },
};

function tileHash(x: number, y: number, salt: number): number {
  let n = (x * 374761393 + y * 668265263 + salt * 1442695041) ^ 0x5bf03635;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Determines whether a road tile should visually connect to neighbor (nx, ny).
 * Roads connect ONLY to adjacent roads/bridges or gatehouses — never awkwardly to walls of ordinary buildings.
 */
export function canRoadConnectNeighbor(state: GameState, nx: number, ny: number): boolean {
  const nt = getTile(state, nx, ny);
  if (!nt) return false;
  if (getTileRoadTier(nt) > 0) return true;
  if (nt.buildingId !== null) {
    const b = state.buildings.find((item) => item.id === nt.buildingId);
    if (b && b.type === 'gatehouse') return true;
  }
  return false;
}

const MAX_CACHED_CHUNKS = 36;

interface TerrainChunk {
  cx: number;
  cy: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  originX: number;
  originY: number;
  width: number;
  height: number;
  dirty: boolean;
  lastUsedFrame: number;
}

interface RoadTileEntry {
  x: number;
  y: number;
  tier: 1 | 2;
  mask: number;
  nwCorner: boolean;
  neCorner: boolean;
  seCorner: boolean;
  swCorner: boolean;
}

export class TerrainCache {
  private chunks = new Map<number, TerrainChunk>();
  private prevChunks = new Map<number, TerrainChunk>();
  private lastMapSize = -1;
  private lastSeason: SeasonType | null = null;
  private showAlwaysGrid = false;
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

  setShowAlwaysGrid(show: boolean): void {
    if (this.showAlwaysGrid === show) return;
    this.showAlwaysGrid = show;
    this.markDirty();
  }

  markDirty(gx?: number, gy?: number): void {
    if (gx === undefined || gy === undefined) {
      for (const ch of this.chunks.values()) ch.dirty = true;
      return;
    }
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
    } else if (
      chunk.width !== w ||
      chunk.height !== h ||
      chunk.originX !== minWX ||
      chunk.originY !== minWY
    ) {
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

    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, chunk.width, chunk.height);
    ctx.save();
    ctx.translate(-chunk.originX, -chunk.originY);

    const x0 = chunk.cx * CHUNK_TILES;
    const y0 = chunk.cy * CHUNK_TILES;
    const x1 = Math.min(size, x0 + CHUNK_TILES);
    const y1 = Math.min(size, y0 + CHUNK_TILES);

    // Island border cliff skirts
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

    // Build fast gatehouse lookup set for clean road connectivity
    const gateSet = new Set<number>();
    for (const b of state.buildings) {
      if (b.type === 'gatehouse') gateSet.add((b.x << 10) | b.y);
    }
    const isRoadLink = (nx: number, ny: number): boolean => {
      const nt = getTile(state, nx, ny);
      if (!nt) return false;
      return getTileRoadTier(nt) > 0 || gateSet.has((nx << 10) | ny);
    };

    const roadEntries: RoadTileEntry[] = [];
    const bridgeEntries: Array<{ x: number; y: number; tier: 1 | 2 }> = [];

    // 1. Ground base tiles (seamless organic grass / forest / water / mineral pads)
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const tile = getTile(state, x, y);
        if (!tile) continue;

        const [top, right, bottom, left] = getFootprintDiamond(x, y, 1, 1);
        let fillColor: string;
        if (tile.terrain === 'water') {
          fillColor = pal.water[tile.variant % pal.water.length];
        } else if (tile.terrain === 'forest') {
          fillColor = pal.forest;
        } else if (tile.terrain === 'stone') {
          fillColor = pal.stone;
        } else if (tile.terrain === 'clay') {
          fillColor = pal.clay;
        } else {
          fillColor = pal.grass[tile.variant % pal.grass.length];
        }

        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(right.x, right.y);
        ctx.lineTo(bottom.x, bottom.y);
        ctx.lineTo(left.x, left.y);
        ctx.closePath();
        ctx.fillStyle = fillColor;
        ctx.fill();
        // Same-color 0.7px overlap stroke prevents anti-aliased subpixel hairline gaps without showing grid lines!
        ctx.strokeStyle = fillColor;
        ctx.lineWidth = 0.7;
        ctx.stroke();

        if (
          tile.depositType &&
          tile.depositMax &&
          tile.depositAmount !== undefined &&
          tile.depositAmount < tile.depositMax * 0.28
        ) {
          ctx.fillStyle = 'rgba(20, 14, 10, 0.2)';
          ctx.fill();
        }

        if (this.showAlwaysGrid && tile.terrain !== 'water') {
          ctx.strokeStyle =
            season === 'winter' ? 'rgba(100,116,139,0.13)' : 'rgba(24,46,16,0.11)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        const c = gridCenterToWorld(x, y);
        const roadTier = getTileRoadTier(tile);
        if (tile.terrain === 'water') {
          this.drawWaterShoreAndRipples(ctx, state, x, y, c.x, c.y, season, pal);
        } else if (roadTier === 0 && tile.terrain !== 'stone' && tile.terrain !== 'clay') {
          this.drawOrganicGrassDetail(ctx, c.x, c.y, x, y, tile.terrain === 'forest', pal);
        }

        if (roadTier === 1 || roadTier === 2) {
          if (tile.terrain === 'water') {
            bridgeEntries.push({ x, y, tier: roadTier });
          } else {
            const n = isRoadLink(x, y - 1);
            const e = isRoadLink(x + 1, y);
            const s = isRoadLink(x, y + 1);
            const w = isRoadLink(x - 1, y);
            const mask = (n ? 1 : 0) | (e ? 2 : 0) | (s ? 4 : 0) | (w ? 8 : 0);
            roadEntries.push({
              x,
              y,
              tier: roadTier,
              mask,
              nwCorner: n && w && isRoadLink(x - 1, y - 1),
              neCorner: n && e && isRoadLink(x + 1, y - 1),
              seCorner: s && e && isRoadLink(x + 1, y + 1),
              swCorner: s && w && isRoadLink(x - 1, y + 1),
            });
          }
        }
      }
    }

    // 2. Two-Pass Seamless Full-Width Roads (Zero Tile-Boundary Outlines!)
    if (roadEntries.length > 0) {
      this.drawChunkRoadsSeamless(ctx, roadEntries);
    }

    // 3. Bridges over Water
    for (const br of bridgeEntries) {
      this.drawBridgeTile(ctx, state, br.x, br.y, br.tier, isRoadLink);
    }

    ctx.restore();
  }

  private drawOrganicGrassDetail(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    gx: number,
    gy: number,
    isForest: boolean,
    pal: (typeof SEASON_PALETTES)['spring']
  ): void {
    // Subtle organic meadow dappling patch
    const dapple = tileHash(gx, gy, 7);
    if (dapple > 0.56) {
      ctx.fillStyle = dapple > 0.78 ? 'rgba(255, 252, 220, 0.065)' : 'rgba(24, 48, 18, 0.065)';
      ctx.beginPath();
      ctx.ellipse(cx + (dapple - 0.75) * 14, cy, 13, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const count = isForest ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const rx = (tileHash(gx, gy, i * 2) - 0.5) * 38;
      const ry = (tileHash(gx, gy, i * 2 + 1) - 0.5) * 17;
      if (Math.abs(rx) / 31 + Math.abs(ry) / 15.5 > 0.88) continue;
      const pick = tileHash(gx, gy, i + 99);
      if (pick > pal.flowerChance && !isForest) {
        ctx.fillStyle = pick > 0.965 ? '#fef08a' : pick > 0.93 ? '#fbcfe8' : '#f8fafc';
        ctx.beginPath();
        ctx.arc(cx + rx, cy + ry, 1.15, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Delicate curved twin grass blade tuft
        ctx.strokeStyle = pick > 0.48 ? pal.grassHighlight : pal.grassShadow;
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.moveTo(cx + rx, cy + ry + 1);
        ctx.lineTo(cx + rx - 1.2, cy + ry - 1.8);
        ctx.moveTo(cx + rx + 1, cy + ry + 1);
        ctx.lineTo(cx + rx + 2.2, cy + ry - 1.4);
        ctx.stroke();
      }
    }
  }

  private drawWaterShoreAndRipples(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    gx: number,
    gy: number,
    cx: number,
    cy: number,
    season: SeasonType,
    pal: (typeof SEASON_PALETTES)['spring']
  ): void {
    const [top, right, bottom, left] = getFootprintDiamond(gx, gy, 1, 1);
    const edges: Array<{
      dx: number;
      dy: number;
      a: { x: number; y: number };
      b: { x: number; y: number };
    }> = [
      { dx: 0, dy: -1, a: top, b: right },
      { dx: 1, dy: 0, a: right, b: bottom },
      { dx: 0, dy: 1, a: bottom, b: left },
      { dx: -1, dy: 0, a: left, b: top },
    ];

    const lerpPt = (
      p: { x: number; y: number },
      tx: number,
      ty: number,
      t: number
    ): [number, number] => [p.x + (tx - p.x) * t, p.y + (ty - p.y) * t];

    for (const e of edges) {
      const nt = getTile(state, gx + e.dx, gy + e.dy);
      if (!nt || nt.terrain === 'water') continue;

      // 1) Shallow turquoise shelf reaching inward
      const shA = lerpPt(e.a, cx, cy, 0.34);
      const shB = lerpPt(e.b, cx, cy, 0.34);
      ctx.beginPath();
      ctx.moveTo(e.a.x, e.a.y);
      ctx.lineTo(e.b.x, e.b.y);
      ctx.lineTo(shB[0], shB[1]);
      ctx.lineTo(shA[0], shA[1]);
      ctx.closePath();
      ctx.fillStyle = pal.waterShallow;
      ctx.globalAlpha = 0.45;
      ctx.fill();
      ctx.globalAlpha = 1;

      // 2) Warm sandy/earthy coastal bank strip right along the shoreline edge
      const bkA = lerpPt(e.a, cx, cy, 0.14);
      const bkB = lerpPt(e.b, cx, cy, 0.14);
      ctx.beginPath();
      ctx.moveTo(e.a.x, e.a.y);
      ctx.lineTo(e.b.x, e.b.y);
      ctx.lineTo(bkB[0], bkB[1]);
      ctx.lineTo(bkA[0], bkA[1]);
      ctx.closePath();
      ctx.fillStyle = pal.shoreBank;
      ctx.fill();

      // 3) Soft white surf foam line tracing the bank
      ctx.strokeStyle =
        season === 'winter' ? 'rgba(241, 245, 249, 0.65)' : 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(bkA[0], bkA[1]);
      ctx.lineTo(bkB[0], bkB[1]);
      ctx.stroke();
    }

    // Subtle open-water wave streaks
    for (let i = 0; i < 3; i++) {
      const rx = (tileHash(gx, gy, i * 3) - 0.5) * 28;
      const ry = (tileHash(gx, gy, i * 3 + 1) - 0.5) * 12;
      if (Math.abs(rx) / 30 + Math.abs(ry) / 15 > 0.72) continue;
      ctx.strokeStyle =
        season === 'winter'
          ? 'rgba(226, 232, 240, 0.45)'
          : i % 2 === 0
            ? 'rgba(125, 211, 252, 0.34)'
            : 'rgba(15, 55, 82, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + rx - 3, cy + ry);
      ctx.lineTo(cx + rx + 3, cy + ry);
      ctx.stroke();
    }
  }

  /**
   * Builds a wide, nearly full-tile isometric road polygon for a single tile, extending flush to edges
   * for connected neighbors and filling diagonal plaza corners when 2x2 road tiles meet.
   */
  private fillRoadTileShape(
    ctx: CanvasRenderingContext2D,
    entry: RoadTileEntry,
    inset: number,
    color: string
  ): void {
    const { x, y, mask } = entry;
    const pad = 0.02; // slight overlap across tile seam to eliminate subpixel cracks
    const drawQuad = (gx0: number, gy0: number, gx1: number, gy1: number): void => {
      const p0 = gridToWorld(gx0, gy0);
      const p1 = gridToWorld(gx1, gy0);
      const p2 = gridToWorld(gx1, gy1);
      const p3 = gridToWorld(gx0, gy1);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.fill();
    };

    ctx.fillStyle = color;
    // Main nearly full-tile central roadbed
    const xMin = x + (mask & 8 ? -pad : inset);
    const xMax = x + (mask & 2 ? 1 + pad : 1 - inset);
    const yMin = y + (mask & 1 ? -pad : inset);
    const yMax = y + (mask & 4 ? 1 + pad : 1 - inset);

    if (mask === 0) {
      drawQuad(x + inset, y + inset, x + 1 - inset, y + 1 - inset);
      return;
    }

    // Horizontal (W-E) and Vertical (N-S) continuous wide ribbons
    drawQuad(xMin, y + inset, xMax, y + 1 - inset);
    drawQuad(x + inset, yMin, x + 1 - inset, yMax);

    // Fill inner diagonal corners smoothly when forming 2x2+ medieval plazas/boulevards
    if (entry.nwCorner) drawQuad(x - pad, y - pad, x + inset + pad, y + inset + pad);
    if (entry.neCorner) drawQuad(x + 1 - inset - pad, y - pad, x + 1 + pad, y + inset + pad);
    if (entry.seCorner) drawQuad(x + 1 - inset - pad, y + 1 - inset - pad, x + 1 + pad, y + 1 + pad);
    if (entry.swCorner) drawQuad(x - pad, y + 1 - inset - pad, x + inset + pad, y + 1 + pad);
  }

  private drawChunkRoadsSeamless(ctx: CanvasRenderingContext2D, entries: RoadTileEntry[]): void {
    ctx.save();

    // PASS 1: Outer soft curb / shoulder for ALL road tiles across the chunk first (so no inner tile seam ever shows!)
    for (const e of entries) {
      const curbCol = e.tier === 2 ? '#4d5b6c' : '#6c5132';
      this.fillRoadTileShape(ctx, e, 0.05, curbCol);
    }

    // PASS 2: Continuous roadbed surface covering all internal seams seamlessly!
    for (const e of entries) {
      const baseCol = e.tier === 2 ? '#808d9e' : '#a78355';
      this.fillRoadTileShape(ctx, e, 0.1, baseCol);
    }

    // PASS 3: Warm inner crown blend + fine surface texture (cobblestones / packed earth ruts)
    for (const e of entries) {
      const crownCol = e.tier === 2 ? '#919eae' : '#ba9564';
      this.fillRoadTileShape(ctx, e, 0.17, crownCol);
    }

    for (const e of entries) {
      const c = gridCenterToWorld(e.x, e.y);
      if (e.tier === 2) {
        // Staggered medieval isometric rounded cobblestones across the seamless surface
        for (let r = -2; r <= 2; r++) {
          for (let k = -2; k <= 2; k++) {
            const u = e.x + 0.5 + r * 0.21 + (k % 2) * 0.07;
            const v = e.y + 0.5 + k * 0.21;
            if (u < e.x + 0.13 && !(e.mask & 8)) continue;
            if (u > e.x + 0.87 && !(e.mask & 2)) continue;
            if (v < e.y + 0.13 && !(e.mask & 1)) continue;
            if (v > e.y + 0.87 && !(e.mask & 4)) continue;
            const p = gridToWorld(u, v);
            const h = tileHash(e.x * 7 + r, e.y * 7 + k, 31);
            ctx.fillStyle = h > 0.65 ? '#aeb9c7' : h > 0.3 ? '#98a5b5' : '#8593a4';
            ctx.strokeStyle = 'rgba(54, 65, 80, 0.36)';
            ctx.lineWidth = 0.65;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, 4.1, 2.1, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      } else {
        // Packed-earth subtle wagon tracks & scattered gravel pebbles
        ctx.strokeStyle = 'rgba(92, 66, 36, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        const arms: Array<[number, number]> = [];
        if (e.mask & 1) arms.push([0, -0.5]);
        if (e.mask & 2) arms.push([0.5, 0]);
        if (e.mask & 4) arms.push([0, 0.5]);
        if (e.mask & 8) arms.push([-0.5, 0]);
        for (const [dx, dy] of arms) {
          const tip = gridCenterToWorld(e.x + dx, e.y + dy);
          const ox = dx !== 0 ? 0 : 3.2;
          const oy = dy !== 0 ? 0 : 1.8;
          ctx.beginPath();
          ctx.moveTo(c.x - ox, c.y - oy);
          ctx.lineTo(tip.x - ox, tip.y - oy);
          ctx.moveTo(c.x + ox, c.y + oy);
          ctx.lineTo(tip.x + ox, tip.y + oy);
          ctx.stroke();
        }
        for (let i = 0; i < 9; i++) {
          const px = c.x + (tileHash(e.x, e.y, i + 40) - 0.5) * 32;
          const py = c.y + (tileHash(e.x, e.y, i + 60) - 0.5) * 15;
          if (Math.abs(px - c.x) / 26 + Math.abs(py - c.y) / 13 > 0.9) continue;
          ctx.fillStyle = i % 3 === 0 ? '#dfc59c' : i % 2 === 0 ? '#785936' : '#9c784c';
          ctx.beginPath();
          ctx.arc(px, py, i % 3 === 0 ? 1.2 : 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  private drawBridgeTile(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    x: number,
    y: number,
    roadTier: 1 | 2,
    isRoadLink: (nx: number, ny: number) => boolean
  ): void {
    const center = gridCenterToWorld(x, y);
    const cx = center.x;
    const cy = center.y;
    const isStone = roadTier === 2;

    const connects = (nx: number, ny: number): boolean => {
      if (isRoadLink(nx, ny)) return true;
      const nt = getTile(state, nx, ny);
      return Boolean(nt && nt.terrain !== 'water');
    };
    const mask =
      (connects(x, y - 1) ? 1 : 0) |
      (connects(x + 1, y) ? 2 : 0) |
      (connects(x, y + 1) ? 4 : 0) |
      (connects(x - 1, y) ? 8 : 0);

    const entry: RoadTileEntry = {
      x,
      y,
      tier: roadTier,
      mask,
      nwCorner: false,
      neCorner: false,
      seCorner: false,
      swCorner: false,
    };

    ctx.save();
    // Water drop shadow under bridge deck
    ctx.fillStyle = 'rgba(10, 26, 42, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, 22, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bridge support piers into river
    const pierColor = isStone ? '#475569' : '#4a3018';
    for (const [ox, oy] of [
      [-13, -1],
      [13, -1],
      [-10, 4],
      [10, 4],
    ] as [number, number][]) {
      ctx.fillStyle = pierColor;
      ctx.fillRect(cx + ox - 1.5, cy + oy, 3.2, 7);
    }

    // Wide elevated bridge deck (pass 1 curb -> pass 2 deck -> pass 3 surface)
    ctx.translate(0, -2);
    this.fillRoadTileShape(ctx, entry, 0.08, isStone ? '#334155' : '#4a3018');
    this.fillRoadTileShape(ctx, entry, 0.14, isStone ? '#7c8a9c' : '#9c6b3b');
    this.fillRoadTileShape(ctx, entry, 0.2, isStone ? '#a3b1c2' : '#c08c54');

    if (isStone) {
      for (const [ox, oy] of [
        [-8, -2],
        [0, -3],
        [8, -1],
        [-5, 2],
        [4, 2],
      ] as [number, number][]) {
        ctx.fillStyle = '#cbd5e1';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.ellipse(cx + ox, cy + oy, 4.2, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Timber plank cross-lines & railing posts
      ctx.strokeStyle = 'rgba(62, 36, 16, 0.55)';
      ctx.lineWidth = 1;
      for (let i = -10; i <= 10; i += 3.5) {
        ctx.beginPath();
        ctx.moveTo(cx + i, cy - 5);
        ctx.lineTo(cx + i, cy + 5);
        ctx.stroke();
      }
      ctx.fillStyle = '#3b2210';
      for (const [ox, oy] of [
        [-12, -5],
        [12, -5],
        [-12, 3],
        [12, 3],
      ] as [number, number][]) {
        ctx.fillRect(cx + ox - 1.2, cy + oy - 3, 2.5, 5);
      }
    }
    ctx.restore();
  }
}
