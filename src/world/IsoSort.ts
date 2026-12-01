export interface IsoSortable {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  depth: number;
}

/**
 * Returns true if box `a` MUST be drawn before box `b` in 2:1 isometric projection
 * (camera looking from +X, +Y toward -X, -Y).
 *
 * Strictly cycle-free for non-overlapping footprints:
 * `a` precedes `b` iff their screen projections can overlap and `a` lies strictly behind `b`.
 */
export function isStrictlyBehind(a: IsoSortable, b: IsoSortable): boolean {
  const aBehindX = a.maxX <= b.minX;
  const aBehindY = a.maxY <= b.minY;
  if (!aBehindX && !aBehindY) return false;

  // Quick horizontal screen-space u = (x - y) overlap check:
  // u_min = minX - maxY, u_max = maxX - minY
  const aMinU = a.minX - a.maxY;
  const aMaxU = a.maxX - a.minY;
  const bMinU = b.minX - b.maxY;
  const bMaxU = b.maxX - b.minY;
  if (aMaxU <= bMinU || bMaxU <= aMinU) return false;

  // If `a` is behind on X while `b` is behind on Y, they are side-by-side (not occluding)
  if (aBehindX && b.maxY <= a.minY) return false;
  if (aBehindY && b.maxX <= a.minX) return false;

  return true;
}

/**
 * Performs exact Kahn's topological sort on isometric renderables so adjacent multi-tile
 * buildings and moving townies never suffer from non-transitive Array.sort clipping artifacts.
 */
export function sortIsometricItems<T extends IsoSortable>(items: T[]): T[] {
  const n = items.length;
  if (n <= 1) return items;

  // Pre-sort by depth ascending for deterministic tie-breaking
  items.sort((a, b) => a.depth - b.depth);

  const adj: number[][] = Array.from({ length: n }, () => []);
  const inDegree = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    const a = items[i];
    for (let j = i + 1; j < n; j++) {
      const b = items[j];
      if (isStrictlyBehind(a, b)) {
        adj[i].push(j);
        inDegree[j]++;
      } else if (isStrictlyBehind(b, a)) {
        adj[j].push(i);
        inDegree[i]++;
      }
    }
  }

  // Min-index queue preserves depth ordering among independent items
  const ready: number[] = [];
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) ready.push(i);
  }

  const result: T[] = [];
  while (ready.length > 0) {
    // Pick smallest depth index among ready nodes
    let minPos = 0;
    for (let k = 1; k < ready.length; k++) {
      if (ready[k] < ready[minPos]) minPos = k;
    }
    const u = ready[minPos];
    ready.splice(minPos, 1);
    result.push(items[u]);

    for (const v of adj[u]) {
      inDegree[v]--;
      if (inDegree[v] === 0) {
        ready.push(v);
      }
    }
  }

  // Fallback for any degenerate overlapping entities
  if (result.length < n) {
    const placed = new Set(result);
    for (const item of items) {
      if (!placed.has(item)) result.push(item);
    }
  }

  return result;
}
