import { GameState, TILE_H, TILE_W } from '../core/types';
import { getFootprintDiamond, gridCenterToWorld } from '../world/IsoMath';
import { getTile } from '../world/WorldMap';

const GRASS_PALETTE = ['#6f9f49', '#689843', '#75a64e', '#649240'];
const FOREST_GROUND = '#5a853c';
const WATER_PALETTE = ['#3b82a6', '#35799c', '#4189ad', '#387ea1'];

export class TerrainCache {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dirty = true;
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
    if (!this.dirty) return this.canvas;
    this.rebuild(state);
    this.dirty = false;
    return this.canvas;
  }

  private rebuild(state: GameState): void {
    const size = state.mapSize;
    const pad = 64;
    const totalW = size * TILE_W + pad * 2;
    const totalH = size * TILE_H + pad * 2 + 24;

    if (this.canvas.width !== totalW || this.canvas.height !== totalH) {
      this.canvas.width = totalW;
      this.canvas.height = totalH;
    }

    // World (0, 0) maps to (originX, originY) inside the offscreen canvas
    this.originX = totalW * 0.5;
    this.originY = pad;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, totalW, totalH);
    ctx.save();
    ctx.translate(this.originX, this.originY);

    // Draw map side-skirt for a crisp floating diorama feel
    this.drawIslandSkirt(ctx, size);

    // Draw every tile in painter's order (x + y ascending)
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
          ctx.fillStyle = WATER_PALETTE[tile.variant % WATER_PALETTE.length];
        } else if (tile.terrain === 'forest') {
          ctx.fillStyle = FOREST_GROUND;
        } else {
          ctx.fillStyle = GRASS_PALETTE[tile.variant % GRASS_PALETTE.length];
        }
        ctx.fill();

        // Subtle tile grid outline for clarity
        ctx.strokeStyle =
          tile.terrain === 'water' ? 'rgba(255,255,255,0.08)' : 'rgba(28,52,18,0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Draw auto-connecting dirt roads
        if (tile.hasRoad) {
          this.drawRoadTile(ctx, state, x, y);
        }
      }
    }

    ctx.restore();
  }

  private drawIslandSkirt(ctx: CanvasRenderingContext2D, size: number): void {
    const [, right, bottom, left] = getFootprintDiamond(0, 0, size, size);
    const depth = 16;

    // Left cliff face
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(bottom.x, bottom.y + depth);
    ctx.lineTo(left.x, left.y + depth);
    ctx.closePath();
    ctx.fillStyle = '#5c4632';
    ctx.fill();

    // Right cliff face
    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(right.x, right.y + depth);
    ctx.lineTo(bottom.x, bottom.y + depth);
    ctx.closePath();
    ctx.fillStyle = '#473424';
    ctx.fill();
  }

  private drawRoadTile(ctx: CanvasRenderingContext2D, state: GameState, x: number, y: number): void {
    const center = gridCenterToWorld(x, y);
    const neighbors = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];

    ctx.save();
    ctx.lineCap = 'round';

    // Outer warm dirt edge
    ctx.strokeStyle = '#8f724d';
    ctx.lineWidth = 14;
    let connected = false;
    for (const n of neighbors) {
      const nt = getTile(state, x + n.dx, y + n.dy);
      if (nt && (nt.hasRoad || nt.buildingId !== null)) {
        const nc = gridCenterToWorld(x + n.dx * 0.5, y + n.dy * 0.5);
        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(nc.x, nc.y);
        ctx.stroke();
        connected = true;
      }
    }

    // Center cobble/dirt hub
    ctx.fillStyle = '#b49567';
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, 11, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner lighter packed path
    ctx.strokeStyle = '#c4a678';
    ctx.lineWidth = 9;
    if (connected) {
      for (const n of neighbors) {
        const nt = getTile(state, x + n.dx, y + n.dy);
        if (nt && (nt.hasRoad || nt.buildingId !== null)) {
          const nc = gridCenterToWorld(x + n.dx * 0.5, y + n.dy * 0.5);
          ctx.beginPath();
          ctx.moveTo(center.x, center.y);
          ctx.lineTo(nc.x, nc.y);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }
}
