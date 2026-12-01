import { GridPoint, TILE_H, TILE_W, WorldPoint } from '../core/types';

const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;

/**
 * Converts grid coordinates (gx, gy) to world pixel coordinates (wx, wy).
 * Returns the TOP vertex of the 2:1 isometric diamond tile.
 */
export function gridToWorld(gx: number, gy: number): WorldPoint {
  return {
    x: (gx - gy) * HALF_W,
    y: (gx + gy) * HALF_H,
  };
}

/**
 * Returns the CENTER pixel coordinate of a tile (gx, gy).
 */
export function gridCenterToWorld(gx: number, gy: number): WorldPoint {
  return {
    x: (gx - gy) * HALF_W,
    y: (gx + gy) * HALF_H + HALF_H,
  };
}

/**
 * Converts world pixel coordinates (wx, wy) to fractional grid coordinates.
 */
export function worldToGridFloat(wx: number, wy: number): GridPoint {
  const gx = (wx / HALF_W + wy / HALF_H) * 0.5;
  const gy = (wy / HALF_H - wx / HALF_W) * 0.5;
  return { x: gx, y: gy };
}

/**
 * Converts world pixel coordinates (wx, wy) to integer tile coordinates.
 */
export function worldToGrid(wx: number, wy: number): GridPoint {
  const f = worldToGridFloat(wx, wy);
  return {
    x: Math.floor(f.x),
    y: Math.floor(f.y),
  };
}

/**
 * Computes the four diamond vertices (top, right, bottom, left) of a tile or multi-tile footprint.
 */
export function getFootprintDiamond(
  gx: number,
  gy: number,
  width = 1,
  height = 1
): [WorldPoint, WorldPoint, WorldPoint, WorldPoint] {
  const top = gridToWorld(gx, gy);
  const right = gridToWorld(gx + width, gy);
  const bottom = gridToWorld(gx + width, gy + height);
  const left = gridToWorld(gx, gy + height);
  return [top, right, bottom, left];
}
