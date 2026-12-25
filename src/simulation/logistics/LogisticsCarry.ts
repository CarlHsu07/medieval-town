import { BuildingInstance, GameState, ResourceType } from '../../core/types';
import {
  BASKET_CARRYABLE_RESOURCES,
  BUILDINGS,
  HEAVY_CART_RESOURCES,
} from '../ResourceDef';

export function getBufferAmount(
  buf: Partial<Record<ResourceType, number>>,
  res: ResourceType
): number {
  return buf[res] ?? 0;
}

export function addBufferAmount(
  buf: Partial<Record<ResourceType, number>>,
  res: ResourceType,
  delta: number
): void {
  buf[res] = Math.max(0, (buf[res] ?? 0) + delta);
}

export function getBasketLogisticsInfo(state: GameState): {
  active: boolean;
  stock: number;
  carryMult: number;
} {
  const stock = state.resources.baskets ?? 0;
  return {
    active: stock > 0,
    stock,
    carryMult: stock > 0 ? 2 : 1,
  };
}

export function getCartLogisticsInfo(state: GameState): {
  active: boolean;
  stock: number;
  heavyMult: number;
  speedBonusPct: number;
} {
  const stock = state.resources.carts ?? 0;
  return {
    active: stock > 0,
    stock,
    heavyMult: stock > 0 ? 3 : 1,
    speedBonusPct: stock > 0 ? 12 : 0,
  };
}

export function getHaulBatchLimit(state: GameState, res: ResourceType, baseAmt = 2): number {
  const hasBasket = (state.resources.baskets ?? 0) > 0 && BASKET_CARRYABLE_RESOURCES.has(res);
  const hasCart = (state.resources.carts ?? 0) > 0;
  if (hasCart && HEAVY_CART_RESOURCES.has(res)) {
    return baseAmt * 3;
  }
  if (hasCart && hasBasket) {
    return baseAmt * 3;
  }
  if (hasCart || hasBasket) {
    return baseAmt * 2;
  }
  return baseAmt;
}

export function getNearestWarehouse(
  state: GameState,
  gx: number,
  gy: number
): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged) continue;
    if ((BUILDINGS[b.type].storageCapacity ?? 0) <= 0) continue;
    const d = Math.hypot(b.x + b.width * 0.5 - gx, b.y + b.height * 0.5 - gy);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

/**
 * Returns nearest Warehouse, Granary, Cellar, Market, or Town Hall for hungry townies to fetch food quickly.
 */
export function getNearestFoodHub(
  state: GameState,
  gx: number,
  gy: number
): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged) continue;
    if (
      b.type !== 'warehouse' &&
      b.type !== 'granary' &&
      b.type !== 'cellar' &&
      b.type !== 'market' &&
      b.type !== 'town_hall'
    ) {
      continue;
    }
    const d = Math.hypot(b.x + b.width * 0.5 - gx, b.y + b.height * 0.5 - gy);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}
