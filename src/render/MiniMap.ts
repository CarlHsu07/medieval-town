import { GameState, SeasonType } from '../core/types';
import { worldToGridFloat } from '../world/IsoMath';
import { Camera2D } from './Camera2D';

export class MiniMap {
  private terrainCanvas: HTMLCanvasElement;
  private terrainCtx: CanvasRenderingContext2D;
  private lastMapSize = -1;
  private lastSeason: SeasonType | null = null;
  private frameCounter = 0;

  constructor(private readonly size = 112) {
    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = size;
    this.terrainCanvas.height = size;
    const ctx = this.terrainCanvas.getContext('2d');
    if (!ctx) throw new Error('Failed to create MiniMap 2D context');
    this.terrainCtx = ctx;
  }

  invalidate(): void {
    this.lastSeason = null;
  }

  private rebuildTerrain(state: GameState): void {
    const ctx = this.terrainCtx;
    const n = state.mapSize;
    const scale = this.size / n;
    const winter = state.season === 'winter';
    const autumn = state.season === 'autumn';

    ctx.fillStyle = winter ? '#cbd5e1' : autumn ? '#787138' : '#4d7c3f';
    ctx.fillRect(0, 0, this.size, this.size);

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const t = state.tiles[y * n + x];
        if (!t) continue;
        if (t.terrain === 'water') {
          ctx.fillStyle = winter ? '#1e40af' : '#2563eb';
        } else if (t.terrain === 'stone') {
          ctx.fillStyle = winter ? '#94a3b8' : '#6b7280';
        } else if (t.terrain === 'forest') {
          if (t.treeHealth < 25) {
            ctx.fillStyle = winter ? '#9ca3af' : '#6b7038';
          } else {
            ctx.fillStyle = winter ? '#475569' : autumn ? '#854d0e' : '#1e4d2b';
          }
        } else {
          continue;
        }
        ctx.fillRect(
          Math.floor(x * scale),
          Math.floor(y * scale),
          Math.ceil(scale),
          Math.ceil(scale)
        );
      }
    }

    this.lastMapSize = n;
    this.lastSeason = state.season;
  }

  render(canvas: HTMLCanvasElement, state: GameState, camera: Camera2D): void {
    if (canvas.width !== this.size || canvas.height !== this.size) {
      canvas.width = this.size;
      canvas.height = this.size;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    this.frameCounter++;
    if (
      this.lastMapSize !== state.mapSize ||
      this.lastSeason !== state.season ||
      this.frameCounter % 90 === 0
    ) {
      this.rebuildTerrain(state);
    }

    ctx.clearRect(0, 0, this.size, this.size);
    ctx.drawImage(this.terrainCanvas, 0, 0);

    const n = state.mapSize;
    const scale = this.size / n;

    // Buildings
    for (const b of state.buildings) {
      const px = b.x * scale;
      const py = b.y * scale;
      const pw = Math.max(1.5, b.width * scale);
      const ph = Math.max(1.5, b.height * scale);

      if (b.isOnFire) {
        const pulse = Math.floor(Date.now() / 200) % 2 === 0;
        ctx.fillStyle = pulse ? '#ef4444' : '#fde047';
        ctx.fillRect(px - 1, py - 1, pw + 2, ph + 2);
      } else if (b.isDamaged) {
        ctx.fillStyle = '#f97316';
        ctx.fillRect(px, py, pw, ph);
      } else if (b.type === 'road' || b.type === 'cobble_road') {
        ctx.fillStyle = '#d6d3d1';
        ctx.fillRect(px, py, pw, ph);
      } else if (b.type === 'fire_tower') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px - 0.5, py - 0.5, pw + 1, ph + 1);
      } else if (b.type === 'town_hall' || b.type === 'warehouse' || b.type === 'market') {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(px, py, pw, ph);
      } else {
        ctx.fillStyle = b.isConstructed ? '#f59e0b' : '#a8a29e';
        ctx.fillRect(px, py, pw, ph);
      }
    }

    // Camera viewport polygon
    const corners = [
      camera.screenToWorld(0, 0),
      camera.screenToWorld(camera.viewportW, 0),
      camera.screenToWorld(camera.viewportW, camera.viewportH),
      camera.screenToWorld(0, camera.viewportH),
    ].map((w) => {
      const g = worldToGridFloat(w.x, w.y);
      return {
        x: Math.max(0, Math.min(this.size, g.x * scale)),
        y: Math.max(0, Math.min(this.size, g.y * scale)),
      };
    });

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.lineTo(corners[3].x, corners[3].y);
    ctx.closePath();
    ctx.stroke();
  }

  clientToGrid(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
    mapSize: number
  ): { gx: number; gy: number } {
    const rect = canvas.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const ry = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return {
      gx: rx * mapSize,
      gy: ry * mapSize,
    };
  }
}
