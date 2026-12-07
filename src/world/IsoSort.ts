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

function heapPush(heap: number[], val: number): void {
  heap.push(val);
  let idx = heap.length - 1;
  while (idx > 0) {
    const parent = (idx - 1) >> 1;
    if (heap[parent] <= heap[idx]) break;
    const tmp = heap[parent];
    heap[parent] = heap[idx];
    heap[idx] = tmp;
    idx = parent;
  }
}

function heapPop(heap: number[]): number {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let idx = 0;
    const len = heap.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < len && heap[left] < heap[smallest]) smallest = left;
      if (right < len && heap[right] < heap[smallest]) smallest = right;
      if (smallest === idx) break;
      const tmp = heap[idx];
      heap[idx] = heap[smallest];
      heap[smallest] = tmp;
      idx = smallest;
    }
  }
  return top;
}

/**
 * Performs exact Kahn's topological sort on isometric renderables so adjacent multi-tile
 * buildings and moving townies never suffer from non-transitive Array.sort clipping artifacts.
 * Uses u-interval (minX - maxY .. maxX - minY) sweep-and-prune + binary min-heap for O(N log N + E).
 */
export function sortIsometricItems<T extends IsoSortable>(items: T[]): T[] {
  const n = items.length;
  if (n <= 1) return items;

  // Pre-sort by depth ascending for deterministic tie-breaking
  items.sort((a, b) => a.depth - b.depth);

  const uMins = new Float64Array(n);
  const uMaxs = new Float64Array(n);
  const uOrder = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const it = items[i];
    uMins[i] = it.minX - it.maxY;
    uMaxs[i] = it.maxX - it.minY;
    uOrder[i] = i;
  }
  uOrder.sort((a, b) => uMins[a] - uMins[b]);

  const adj: number[][] = Array.from({ length: n }, () => []);
  const inDegree = new Int32Array(n);

  for (let p = 0; p < n; p++) {
    const i = uOrder[p];
    const a = items[i];
    const aMaxU = uMaxs[i];
    for (let q = p + 1; q < n; q++) {
      const j = uOrder[q];
      if (uMins[j] >= aMaxU) break;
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

  // Min-heap preserves depth ordering among independent items
  const ready: number[] = [];
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) heapPush(ready, i);
  }

  const result: T[] = new Array(n);
  let outIdx = 0;
  while (ready.length > 0) {
    const u = heapPop(ready);
    result[outIdx++] = items[u];

    const neighbors = adj[u];
    for (let k = 0; k < neighbors.length; k++) {
      const v = neighbors[k];
      inDegree[v]--;
      if (inDegree[v] === 0) {
        heapPush(ready, v);
      }
    }
  }

  // Fallback for any degenerate overlapping entities
  if (outIdx < n) {
    result.length = outIdx;
    const placed = new Set(result);
    for (const item of items) {
      if (!placed.has(item)) result.push(item);
    }
  }

  return result;
}
