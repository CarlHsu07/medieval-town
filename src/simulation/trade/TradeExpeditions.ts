import {
  AutoExpeditionConfig,
  GameState,
  OutgoingExpedition,
  ResourceType,
  TradeCart,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { getResourceStoragePool, RESOURCES, RESOURCE_LIST } from '../ResourceDef';
import {
  addGoldCapped,
  canBatchFitStoragePools,
  getStoragePoolBreakdown,
} from '../BuildingSystem';
import { hasActiveExchequer } from '../economy/EconomyTreasury';
import { allocateId } from '../GameState';
import {
  getCharterExpeditionCargoBonus,
  getCharterExpeditionDays,
} from '../CharterSystem';
import {
  ensureTradeState,
  getAvailableSellStock,
  getTradingPostStats,
  deductStagedFromTradingPosts,
} from './TradeCaravanCore';
import { getRiverDockStats } from './TradeDockHelpers';
import { getFestivalTradeSellMult } from '../../data/festivals';

export const EXPEDITION_IMPORT_POOL: ResourceType[] = [
  'stone',
  'iron_ore',
  'gold_ore',
  'clay',
  'charcoal',
  'iron_ingot',
  'log',
  'plank',
  'wool',
  'hide',
  'herbs',
  'wheat',
  'grapes',
  'tools',
  'pottery',
];

export interface ExpeditionStats {
  builtCount: number;
  mannedCount: number;
  maxConcurrent: number;
  activeCount: number;
  cargoCapacity: number;
  tripDays: number;
  baseEscortFee: number;
  hasBasketBonus: boolean;
  hasCartBonus: boolean;
  hasRiverDockBonus: boolean;
}

export function getExpeditionStats(state: GameState): ExpeditionStats {
  const stats = getTradingPostStats(state);
  const dock = getRiverDockStats(state);
  const trade = ensureTradeState(state);
  const hasBasketBonus = (state.resources.baskets ?? 0) > 0;
  const hasCartBonus = (state.resources.carts ?? 0) > 0;
  const hasRiverDockBonus = dock.mannedCount > 0;
  const cargoCapacity =
    stats.builtCount <= 0
      ? 0
      : 60 +
        Math.max(0, stats.maxLevel - 1) * 35 +
        Math.max(0, stats.mannedCount - 1) * 30 +
        (hasBasketBonus ? 25 : 0) +
        (hasCartBonus ? 50 : 0) +
        dock.extraCargoCap +
        getCharterExpeditionCargoBonus(state);
  const maxConcurrent = stats.mannedCount > 0 ? Math.min(3, stats.mannedCount) : 0;
  const tripDays = Math.max(1, getCharterExpeditionDays(state) - dock.tripDaysReduction);
  return {
    builtCount: stats.builtCount,
    mannedCount: stats.mannedCount,
    maxConcurrent,
    activeCount: (trade.activeExpeditions ?? []).length,
    cargoCapacity,
    tripDays,
    baseEscortFee: 25,
    hasBasketBonus,
    hasCartBonus,
    hasRiverDockBonus,
  };
}

export function calcExpeditionEscortFee(state: GameState, totalUnits: number): number {
  if (totalUnits <= 0) return 0;
  const expStats = getExpeditionStats(state);
  const dock = getRiverDockStats(state);
  const activeSoldiers = (state.defense?.soldiers ?? []).filter(
    (s) => s.state !== 'WOUNDED' && s.state !== 'HEALING'
  ).length;
  const escortDiscount = Math.min(0.65, activeSoldiers * 0.12);
  const rawEscortFee = expStats.baseEscortFee + Math.floor(totalUnits * 0.4);
  return Math.round(rawEscortFee * (1 - escortDiscount) * (1 - dock.escortDiscountRate));
}

export function getExpeditionPrice(
  state: GameState,
  res: ResourceType
): { sellPrice: number; buyPrice: number } {
  const base = RESOURCES[res].basePrice ?? 5;
  const stats = getTradingPostStats(state);
  const eventBonus =
    (state.almanac?.activeEvent?.id === 'harvest_caravan' ? 1.2 : 1.0) *
    getFestivalTradeSellMult(state);
  const rawInf = Math.max(0, state.economy.inflationPct ?? 0);
  const infMult = 1 + (hasActiveExchequer(state) ? rawInf * 0.5 : rawInf) / 100;
  return {
    sellPrice: Math.max(1, Math.round(base * 1.25 * stats.sellBonusMult * eventBonus)),
    buyPrice: Math.max(2, Math.round(base * 1.15 * infMult)),
  };
}

export interface ExpeditionPreview {
  canDispatch: boolean;
  blockReason?: string;
  sellItems: { resource: ResourceType; qty: number; unitPrice: number; subtotal: number }[];
  buyItems: { resource: ResourceType; qty: number; unitPrice: number; subtotal: number }[];
  expectedGoldIncome: number;
  buyCostGold: number;
  escortFee: number;
  upfrontGoldCost: number;
  sellUnits: number;
  buyUnits: number;
  cargoCapacity: number;
  tripDays: number;
}

export function previewExpedition(state: GameState, cart: TradeCart): ExpeditionPreview {
  const expStats = getExpeditionStats(state);
  const sellItems: ExpeditionPreview['sellItems'] = [];
  const buyItems: ExpeditionPreview['buyItems'] = [];
  const buyMap: Partial<Record<ResourceType, number>> = {};
  const sellMap: Partial<Record<ResourceType, number>> = {};
  let expectedGoldIncome = 0;
  let buyCostGold = 0;
  let sellUnits = 0;
  let buyUnits = 0;
  const issues: string[] = [];

  for (const [k, rawQty] of Object.entries(cart.sell ?? {})) {
    const qty = Math.floor(rawQty ?? 0);
    if (qty <= 0) continue;
    const res = k as ResourceType;
    if (RESOURCES[res].nonWarehouse) continue;
    const avail = getAvailableSellStock(state, res);
    if (qty > avail) {
      issues.push(`${RESOURCES[res].name} 可派出庫存不足 (${avail}/${qty})`);
    }
    const { sellPrice } = getExpeditionPrice(state, res);
    const subtotal = qty * sellPrice;
    expectedGoldIncome += subtotal;
    sellUnits += qty;
    sellMap[res] = (sellMap[res] ?? 0) + qty;
    sellItems.push({ resource: res, qty, unitPrice: sellPrice, subtotal });
  }

  for (const [k, rawQty] of Object.entries(cart.buy ?? {})) {
    const qty = Math.floor(rawQty ?? 0);
    if (qty <= 0) continue;
    const res = k as ResourceType;
    if (RESOURCES[res].nonWarehouse) continue;
    const { buyPrice } = getExpeditionPrice(state, res);
    const subtotal = qty * buyPrice;
    buyCostGold += subtotal;
    buyUnits += qty;
    buyMap[res] = (buyMap[res] ?? 0) + qty;
    buyItems.push({ resource: res, qty, unitPrice: buyPrice, subtotal });
  }

  const escortFee = calcExpeditionEscortFee(state, sellUnits + buyUnits);
  const upfrontGoldCost = buyCostGold + escortFee;
  const poolFit = buyUnits > 0 ? canBatchFitStoragePools(state, buyMap, sellMap) : { ok: true, generalFreeAfter: 0, poolFreeAfter: { general: 0, grain: 0, cellar: 0, metal: 0 } };

  let blockReason: string | undefined;
  if (expStats.builtCount <= 0) {
    blockReason = '請先興建「🐎 馬車驛站」';
  } else if (expStats.mannedCount <= 0) {
    blockReason = '請為「🐎 馬車驛站」指派人員方可派遣自家商隊';
  } else if (expStats.activeCount >= expStats.maxConcurrent) {
    blockReason = `遠征商隊上限已滿 (${expStats.activeCount}/${expStats.maxConcurrent})，可擴建驛站增加名額`;
  } else if (sellUnits + buyUnits <= 0) {
    blockReason = '請先挑選要外銷的商品或遠方採購的礦產物資';
  } else if (issues.length > 0) {
    blockReason = issues[0];
  } else if (sellUnits > expStats.cargoCapacity) {
    blockReason = `外銷載貨超過商隊上限 (${sellUnits}/${expStats.cargoCapacity})`;
  } else if (buyUnits > expStats.cargoCapacity) {
    blockReason = `返程採購超過商隊上限 (${buyUnits}/${expStats.cargoCapacity})`;
  } else if (upfrontGoldCost > state.resources.gold) {
    blockReason = `金幣不足支付護衛費與採購預付款（需 ${upfrontGoldCost} 💰）`;
  } else if (!poolFit.ok) {
    const overName = poolFit.overflowRes ? RESOURCES[poolFit.overflowRes].name : '貨物';
    blockReason = `對應倉儲池空間不足容納返程 ${overName}（通用倉餘裕 ${Math.max(0, poolFit.generalFreeAfter)} 格，請擴建對應倉庫）`;
  }

  return {
    canDispatch: !blockReason,
    blockReason,
    sellItems,
    buyItems,
    expectedGoldIncome,
    buyCostGold,
    escortFee,
    upfrontGoldCost,
    sellUnits,
    buyUnits,
    cargoCapacity: expStats.cargoCapacity,
    tripDays: expStats.tripDays,
  };
}

export function dispatchExpedition(
  state: GameState,
  bus: EventBus,
  cart: TradeCart
): boolean {
  const trade = ensureTradeState(state);
  const p = previewExpedition(state, cart);
  if (!p.canDispatch) {
    if (p.blockReason) {
      bus.emit('log:message', { message: `🧭 無法派出自家商隊：${p.blockReason}`, category: 'alert' });
    }
    return false;
  }

  state.resources.gold = Math.max(0, state.resources.gold - p.upfrontGoldCost);
  for (const s of p.sellItems) {
    const whTake = Math.min(state.resources[s.resource] ?? 0, s.qty);
    state.resources[s.resource] = Math.max(0, (state.resources[s.resource] ?? 0) - whTake);
    const bufTake = s.qty - whTake;
    if (bufTake > 0) deductStagedFromTradingPosts(state, s.resource, bufTake);
  }

  const id = allocateId(state, 'exp');
  const leaders = ['羅蘭', '格雷戈', '瑪麗亞', '卡斯帕', '阿爾文', '露西亞'];
  const leaderName = leaders[(state.day + (trade.activeExpeditions?.length ?? 0)) % leaders.length];
  const sellRecord: Partial<Record<ResourceType, number>> = {};
  for (const s of p.sellItems) sellRecord[s.resource] = s.qty;
  const buyRecord: Partial<Record<ResourceType, number>> = {};
  for (const b of p.buyItems) buyRecord[b.resource] = b.qty;

  const exp: OutgoingExpedition = {
    id,
    leaderName,
    departDay: state.day,
    returnDay: state.day + p.tripDays,
    escortCost: p.escortFee,
    sellItems: sellRecord,
    buyItems: buyRecord,
    expectedSellGold: p.expectedGoldIncome,
    paidBuyGold: p.buyCostGold,
  };
  trade.activeExpeditions ??= [];
  trade.activeExpeditions.push(exp);

  const summaryParts: string[] = [];
  if (p.sellItems.length > 0) summaryParts.push(`外銷 ${p.sellUnits} 貨`);
  if (p.buyItems.length > 0) summaryParts.push(`採購 ${p.buyUnits} 貨`);
  bus.emit('log:message', {
    message: `🧭 已派出自家遠征商隊「${leaderName}隊」（${summaryParts.join('、')}，預付 ${p.upfrontGoldCost}💰），預計第 ${exp.returnDay} 天凱旋！`,
    category: 'economy',
  });
  bus.emit('sound:play', 'coin');
  bus.emit('hud:update');
  return true;
}

export function resolveArrivedExpeditions(state: GameState, bus: EventBus): void {
  const trade = ensureTradeState(state);
  const active = trade.activeExpeditions ?? [];
  if (active.length === 0) return;

  const remaining: OutgoingExpedition[] = [];
  for (const exp of active) {
    if (state.day < exp.returnDay) {
      remaining.push(exp);
      continue;
    }

    let gainedGold = 0;
    if (exp.expectedSellGold > 0) {
      const gRes = addGoldCapped(state, bus, exp.expectedSellGold);
      gainedGold = gRes.added;
    }
    const boughtEntries = Object.entries(exp.buyItems ?? {}) as [ResourceType, number][];
    let overflowed = false;
    for (const [res, rawQty] of boughtEntries) {
      const qty = Math.floor(rawQty ?? 0);
      if (qty <= 0 || RESOURCES[res].nonWarehouse) continue;
      state.resources[res] = (state.resources[res] ?? 0) + qty;
    }
    const poolsAfter = getStoragePoolBreakdown(state);
    if (poolsAfter.general.used > poolsAfter.general.cap) {
      overflowed = true;
    }
    state.economy.totalTradeGold =
      (state.economy.totalTradeGold ?? 0) + gainedGold + exp.paidBuyGold;

    const buyDesc = boughtEntries
      .filter(([, q]) => (q ?? 0) > 0)
      .map(([res, q]) => `${RESOURCES[res].name}×${q}`)
      .join('、');
    bus.emit('sound:play', 'coin');
    bus.emit('log:message', {
      message: `🧭 自家遠征商隊「${exp.leaderName}隊」滿載凱旋！${gainedGold > 0 ? `銷貨入帳 +${gainedGold}💰` : ''}${gainedGold > 0 && buyDesc ? '；' : ''}${buyDesc ? `帶回 ${buyDesc}` : ''}`,
      category: 'economy',
    });
    if (overflowed) {
      bus.emit('log:message', {
        message: '⚠️ 遠征貨物已暫放於滿載倉庫外（超出通用倉容量），請儘速擴建倉庫或對應專倉！',
        category: 'alert',
      });
    }
  }
  trade.activeExpeditions = remaining;
}

export function getAutoExpeditionConfig(state: GameState): AutoExpeditionConfig {
  return ensureTradeState(state).autoExpedition!;
}

export function setAutoExpeditionEnabled(
  state: GameState,
  bus: EventBus,
  enabled: boolean
): void {
  const trade = ensureTradeState(state);
  trade.autoExpedition!.enabled = enabled;
  bus.emit('hud:update');
}

export function setAutoExpeditionReserveGold(
  state: GameState,
  bus: EventBus,
  reserveGold: number
): void {
  const trade = ensureTradeState(state);
  trade.autoExpedition!.minReserveGold = Math.max(0, Math.round(reserveGold));
  bus.emit('hud:update');
}

export function setAutoExpeditionRule(
  state: GameState,
  bus: EventBus,
  mode: 'sell' | 'buy',
  res: ResourceType,
  threshold: number | undefined
): void {
  const trade = ensureTradeState(state);
  const cfg = trade.autoExpedition!;
  if (mode === 'sell') {
    if (threshold === undefined || threshold < 0) {
      delete cfg.sellAbove[res];
    } else {
      cfg.sellAbove[res] = Math.round(threshold);
    }
  } else {
    if (threshold === undefined || threshold <= 0) {
      delete cfg.buyBelow[res];
    } else {
      cfg.buyBelow[res] = Math.round(threshold);
    }
  }
  bus.emit('hud:update');
}

export function tryDispatchAutoExpeditions(state: GameState, bus: EventBus): boolean {
  const trade = ensureTradeState(state);
  const cfg = trade.autoExpedition!;
  if (!cfg.enabled) return false;

  const expStats = getExpeditionStats(state);
  if (
    expStats.builtCount <= 0 ||
    expStats.mannedCount <= 0 ||
    expStats.activeCount >= expStats.maxConcurrent ||
    expStats.cargoCapacity <= 0
  ) {
    return false;
  }

  const reserve = Math.max(0, cfg.minReserveGold ?? 150);
  const availableGoldAfterReserve = Math.max(0, state.resources.gold - reserve);

  const cart: TradeCart = { sell: {}, buy: {} };
  let sellUnits = 0;
  let buyUnits = 0;
  let buyCostGold = 0;

  // 1. Pack sellAbove surpluses (most surplus first so big backlogs clear cleanly)
  const sellCandidates: { res: ResourceType; excess: number }[] = [];
  for (const res of RESOURCE_LIST) {
    if (RESOURCES[res].nonWarehouse) continue;
    const th = cfg.sellAbove[res];
    if (th === undefined) continue;
    const avail = getAvailableSellStock(state, res);
    const excess = Math.max(0, avail - th);
    if (excess > 0) {
      sellCandidates.push({ res, excess });
    }
  }
  sellCandidates.sort((a, b) => b.excess - a.excess);
  for (const c of sellCandidates) {
    if (sellUnits >= expStats.cargoCapacity) break;
    const take = Math.min(c.excess, expStats.cargoCapacity - sellUnits);
    if (take > 0) {
      cart.sell[c.res] = take;
      sellUnits += take;
    }
  }

  // 2. Pack buyBelow deficits from remote expedition pool within cargo, storage pool space & gold reserve
  for (const res of EXPEDITION_IMPORT_POOL) {
    if (buyUnits >= expStats.cargoCapacity) break;
    const th = cfg.buyBelow[res];
    if (th === undefined || th <= 0) continue;
    const cur = state.resources[res] ?? 0;
    const deficit = Math.max(0, th - cur);
    if (deficit <= 0) continue;

    const poolFitNow = canBatchFitStoragePools(state, cart.buy, cart.sell);
    const targetPool = getResourceStoragePool(res);
    const maxPoolAvail =
      targetPool === 'general'
        ? Math.max(0, poolFitNow.generalFreeAfter)
        : Math.max(0, poolFitNow.poolFreeAfter[targetPool] + Math.max(0, poolFitNow.generalFreeAfter));
    const maxBySpace = Math.min(
      deficit,
      expStats.cargoCapacity - buyUnits,
      maxPoolAvail
    );
    if (maxBySpace <= 0) continue;

    const { buyPrice } = getExpeditionPrice(state, res);
    let qty = maxBySpace;
    while (qty > 0) {
      const nextBuyCost = buyCostGold + qty * buyPrice;
      const nextEscort = calcExpeditionEscortFee(state, sellUnits + buyUnits + qty);
      if (nextBuyCost + nextEscort <= availableGoldAfterReserve) break;
      qty--;
    }
    while (qty > 0) {
      const trialBuy = { ...cart.buy, [res]: (cart.buy[res] ?? 0) + qty };
      if (canBatchFitStoragePools(state, trialBuy, cart.sell).ok) break;
      qty--;
    }
    if (qty > 0) {
      cart.buy[res] = (cart.buy[res] ?? 0) + qty;
      buyUnits += qty;
      buyCostGold += qty * buyPrice;
    }
  }

  if (sellUnits + buyUnits <= 0) return false;

  // Ensure escort fee (using shared active-soldier discount) stays within gold reserve limit
  const totalEscort = calcExpeditionEscortFee(state, sellUnits + buyUnits);
  if (buyCostGold + totalEscort > availableGoldAfterReserve) {
    return false;
  }

  return dispatchExpedition(state, bus, cart);
}

