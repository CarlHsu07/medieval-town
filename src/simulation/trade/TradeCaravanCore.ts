import {
  AutoTradeRule,
  BuildingInstance,
  CaravanOffer,
  GameState,
  MerchantArchetypeId,
  MerchantBuyDemand,
  MerchantSellOffer,
  ResourceType,
  SeasonType,
  TradeCart,
  VisitingMerchant,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { RESOURCES } from '../ResourceDef';
import {
  addGoldCapped,
  canBatchFitStoragePools,
} from '../BuildingSystem';
import { hasActiveExchequer } from '../economy/EconomyTreasury';
import { getCharterMerchantSellMult, getCharterWishlistBonus } from '../CharterSystem';
import { createDefaultTradeState } from '../GameState';
import { getRiverDockStats } from './TradeDockHelpers';
import { getFestivalTradeSellMult } from '../../data/festivals';

interface MerchantArchetypeSpec {
  id: MerchantArchetypeId;
  name: string;
  title: string;
  desc: string;
  seasonPref?: SeasonType[];
  sellPool: ResourceType[];
  buyPool: ResourceType[];
}

const MERCHANT_ARCHETYPES: MerchantArchetypeSpec[] = [
  {
    id: 'miner',
    name: '托林',
    title: '⛰️ 北境矮人礦商',
    desc: '專營礦石原料供應，並高價收購鐵製品、工具、武器與磚陶木料',
    seasonPref: ['spring', 'winter'],
    sellPool: ['stone', 'iron_ore', 'clay', 'gold_ore', 'charcoal', 'tools', 'iron_ingot'],
    buyPool: ['iron_goods', 'tools', 'sword', 'armor', 'pottery', 'plank', 'log', 'furniture'],
  },
  {
    id: 'agri',
    name: '艾琳',
    title: '🌾 河谷農酒大盤商',
    desc: '高價收購麵包、香腸、燻肉、煙燻魚乾、葡萄酒、乳酪與麥酒，並帶來小麥、葡萄、蜂蜜與鮮奶補給',
    seasonPref: ['summer', 'autumn'],
    sellPool: ['wheat', 'flour', 'fish', 'pig', 'herbs', 'ale', 'bread', 'grapes', 'honey', 'milk'],
    buyPool: ['bread', 'sausage', 'cured_meat', 'smoked_fish', 'ale', 'wine', 'cheese', 'grape_juice', 'honey', 'pottery'],
  },
  {
    id: 'artisan',
    name: '馬可',
    title: '🧵 織錦精品商隊',
    desc: '交流毛布獸皮蜂蠟，並大量採購成衣、皮靴、家具、陶器、蠟燭與金銀飾品',
    seasonPref: ['autumn', 'winter'],
    sellPool: ['wool', 'fabric', 'hide', 'herbs', 'pottery', 'leather', 'beeswax', 'candles'],
    buyPool: ['clothes', 'boots', 'furniture', 'jewelry', 'gold_bar', 'candles', 'wine', 'leather', 'wool'],
  },
  {
    id: 'quartermaster',
    name: '奧德里奇',
    title: '⚔️ 皇家軍需採購官',
    desc: '向領地大量收購箭矢、刀劍、防具與耐儲燻肉燻魚，偶爾釋出鐵錠炭料',
    seasonPref: ['summer', 'winter'],
    sellPool: ['arrows', 'iron_ingot', 'leather', 'charcoal', 'bread', 'tools'],
    buyPool: ['arrows', 'sword', 'armor', 'boots', 'cured_meat', 'smoked_fish', 'sausage', 'tools'],
  },
  {
    id: 'peddler',
    name: '貝爾',
    title: '🧭 萬貨行腳商',
    desc: '四方走動的雜貨旅商，補缺多種基礎物資並平穩收購城鎮過剩產品',
    seasonPref: ['spring'],
    sellPool: ['log', 'plank', 'stone', 'herbs', 'wheat', 'wool', 'fish', 'grapes', 'honey', 'beeswax'],
    buyPool: ['plank', 'pottery', 'tools', 'clothes', 'ale', 'wine', 'candles', 'cheese', 'sausage', 'smoked_fish', 'charcoal', 'bread'],
  },
];

export interface TradingPostStats {
  builtCount: number;
  mannedCount: number;
  maxLevel: number;
  dailyQuota: number;
  sellBonusMult: number;
  stagingCapacity: number; // max pending dispatch capacity across all operational trading posts
  stagedTotal: number; // total currently pending + buffered units
  maxMerchants: number;
  autoTradeUnlocked: boolean;
}

export function ensureTradeState(state: GameState) {
  if (!state.trade) {
    state.trade = createDefaultTradeState(state.day);
  }
  state.trade.nextArrivalDay ??= state.day + 1;
  if (!state.trade.activeMerchants) {
    state.trade.activeMerchants = state.trade.activeMerchant ? [state.trade.activeMerchant] : [];
  }
  state.trade.activeMerchant = state.trade.activeMerchants[0] ?? null;
  state.trade.activeExpeditions ??= [];
  state.trade.pendingDeliveries ??= [];
  state.trade.stagedTargets ??= {};
  state.trade.autoStageExcess ??= true;
  state.trade.offers ??= [];
  state.trade.rules ??= {};
  state.trade.requestedResources ??= [];
  state.trade.dailyUnitsUsed ??= 0;
  state.trade.autoExpedition ??= {
    enabled: false,
    sellAbove: {},
    buyBelow: {},
    minReserveGold: 150,
  };
  state.trade.autoExpedition.sellAbove ??= {};
  state.trade.autoExpedition.buyBelow ??= {};
  state.trade.autoExpedition.minReserveGold ??= 150;
  return state.trade;
}

export const MAX_TRADE_WISHLIST = 12;

export function getMaxWishlistCount(state: GameState): number {
  const built = getOperationalTradingPosts(state).length;
  return Math.min(MAX_TRADE_WISHLIST, 6 + built * 2) + getCharterWishlistBonus(state);
}

export function toggleRequestedResource(
  state: GameState,
  bus: EventBus,
  res: ResourceType
): boolean {
  if (RESOURCES[res].nonWarehouse) return false;
  const trade = ensureTradeState(state);
  const list = trade.requestedResources ?? [];
  const idx = list.indexOf(res);
  if (idx >= 0) {
    list.splice(idx, 1);
    trade.requestedResources = list;
    bus.emit('hud:update');
    return true;
  }
  if (list.length >= getMaxWishlistCount(state)) {
    return false;
  }
  list.push(res);
  trade.requestedResources = list;
  bus.emit('hud:update');
  return true;
}

export function getOperationalTradingPosts(state: GameState): BuildingInstance[] {
  return state.buildings.filter(
    (b) => b.type === 'trading_post' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
}

export function getSingleTradingPostStagingCap(post: BuildingInstance): number {
  const lvl = post.level ?? 1;
  return lvl >= 3 ? 280 : lvl === 2 ? 160 : 80;
}

export function getMaxSimultaneousMerchants(maxLevel: number, builtCount = 1): number {
  const base = maxLevel >= 3 ? 3 : maxLevel === 2 ? 2 : 1;
  return Math.min(4, base + Math.max(0, builtCount - 1));
}

export function getCaravanWaitDays(maxLevel: number, builtCount = 1): number {
  const baseWait = maxLevel >= 3 ? 1 : 2;
  return Math.max(0, baseWait - Math.max(0, builtCount - 1));
}

export function getVisitingMerchants(state: GameState): VisitingMerchant[] {
  const trade = ensureTradeState(state);
  return trade.activeMerchants ?? [];
}

export function getTradingPostStagedAmount(state: GameState, res: ResourceType): number {
  let sum = 0;
  for (const post of getOperationalTradingPosts(state)) {
    sum += post.inputBuffer[res] ?? 0;
  }
  return sum;
}

export function getTradingPostPendingIn(state: GameState, res: ResourceType): number {
  let sum = 0;
  for (const post of getOperationalTradingPosts(state)) {
    sum += post.reservedIn[res] ?? 0;
  }
  return sum;
}

export function getPendingDeliveryQty(state: GameState, res?: ResourceType): number {
  const trade = ensureTradeState(state);
  let sum = 0;
  for (const d of trade.pendingDeliveries ?? []) {
    if (!res || d.resource === res) {
      sum += Math.max(0, d.qtyRemaining);
    }
  }
  return sum;
}

export function getAvailableSellStock(state: GameState, res: ResourceType): number {
  if (RESOURCES[res].nonWarehouse) return 0;
  const wh = state.resources[res] ?? 0;
  const staged = getTradingPostStagedAmount(state, res);
  const committed = getPendingDeliveryQty(state, res);
  return Math.max(0, wh + staged - committed);
}

export function getTradingPostStagedTotal(state: GameState): number {
  let sum = getPendingDeliveryQty(state);
  for (const post of getOperationalTradingPosts(state)) {
    for (const val of Object.values(post.inputBuffer)) {
      sum += val ?? 0;
    }
  }
  return sum;
}

export function getTradingPostStats(state: GameState): TradingPostStats {
  const posts = getOperationalTradingPosts(state);
  const manned = posts.filter((b) => b.assignedWorkerIds.length > 0);
  let dailyQuota = 0;
  let maxLevel = 0;
  let stagingCapacity = 0;

  for (const p of posts) {
    const lvl = p.level ?? 1;
    maxLevel = Math.max(maxLevel, lvl);
    stagingCapacity += getSingleTradingPostStagingCap(p);
  }
  for (const p of manned) {
    const lvl = p.level ?? 1;
    if (lvl >= 2) {
      dailyQuota += lvl >= 3 ? 50 : 25;
    }
  }

  const sellBonusMult = maxLevel >= 3 ? 1.16 : maxLevel === 2 ? 1.08 : 1.0;
  const dock = getRiverDockStats(state);
  const baseMaxMerchants = posts.length > 0 ? getMaxSimultaneousMerchants(maxLevel, posts.length) : 0;
  return {
    builtCount: posts.length,
    mannedCount: manned.length,
    maxLevel,
    dailyQuota,
    sellBonusMult,
    stagingCapacity: stagingCapacity + (posts.length > 0 ? dock.extraStagingCap : 0),
    stagedTotal: getTradingPostStagedTotal(state),
    maxMerchants: posts.length > 0 ? Math.min(5, baseMaxMerchants + dock.extraMerchantCap) : 0,
    autoTradeUnlocked: maxLevel >= 2,
  };
}

export function isAutoTradeUnlocked(state: GameState): boolean {
  return getTradingPostStats(state).autoTradeUnlocked;
}

export function setTradingPostStageTarget(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  nextTarget: number
): number {
  if (RESOURCES[res].nonWarehouse) return 0;
  const trade = ensureTradeState(state);
  const clamped = Math.max(0, Math.floor(nextTarget));
  if (clamped <= 0) delete trade.stagedTargets[res];
  else trade.stagedTargets[res] = clamped;
  bus.emit('hud:update');
  return clamped;
}

export function setAutoStageExcess(
  state: GameState,
  bus: EventBus,
  enabled: boolean
): void {
  const trade = ensureTradeState(state);
  trade.autoStageExcess = enabled;
  bus.emit('hud:update');
}

export function deductStagedFromTradingPosts(
  state: GameState,
  res: ResourceType,
  amount: number
): number {
  let left = Math.max(0, Math.floor(amount));
  if (left <= 0) return 0;
  let deducted = 0;

  for (const post of getOperationalTradingPosts(state)) {
    if (left <= 0) break;
    const avail = post.inputBuffer[res] ?? 0;
    if (avail <= 0) continue;
    const take = Math.min(avail, left);
    const nextAmt = avail - take;
    if (nextAmt <= 0) {
      delete post.inputBuffer[res];
    } else {
      post.inputBuffer[res] = nextAmt;
    }
    left -= take;
    deducted += take;
  }
  return deducted;
}

function getBaseQuotaForResource(res: ResourceType): { sellStock: number; buyQuota: number } {
  const base = RESOURCES[res].basePrice ?? 5;
  if (base >= 18) return { sellStock: 8, buyQuota: 8 };
  if (base >= 10) return { sellStock: 12, buyQuota: 14 };
  if (base >= 5) return { sellStock: 18, buyQuota: 20 };
  return { sellStock: 26, buyQuota: 28 };
}

export function syncLegacyOffers(state: GameState): void {
  const trade = ensureTradeState(state);
  const primary = trade.activeMerchants?.[0] ?? null;
  trade.activeMerchant = primary;
  if (!primary) {
    trade.offers = [];
    return;
  }
  const offers: CaravanOffer[] = [];
  for (const m of trade.activeMerchants ?? []) {
    for (const b of m.buying) {
      if (offers.some((o) => o.resource === b.resource)) continue;
      const base = RESOURCES[b.resource].basePrice ?? 5;
      offers.push({
        resource: b.resource,
        sellMult: Number((b.price / Math.max(1, base)).toFixed(2)),
        buyMult: 1.45,
        tag: b.hot ? 'hot' : 'discount',
      });
    }
    for (const s of m.selling) {
      if (offers.some((o) => o.resource === s.resource)) continue;
      const base = RESOURCES[s.resource].basePrice ?? 5;
      offers.push({
        resource: s.resource,
        sellMult: 0.9,
        buyMult: Number((s.price / Math.max(1, base)).toFixed(2)),
        tag: s.discount ? 'discount' : 'hot',
      });
    }
  }
  trade.offers = offers;
}

function buildMerchantInstance(
  state: GameState,
  spec: MerchantArchetypeSpec,
  lvl: number,
  sellBonusMult: number,
  slotIndex: number
): VisitingMerchant {
  const scale = lvl >= 3 ? 2.0 : lvl === 2 ? 1.45 : 1.0;
  const eventBonus = state.almanac?.activeEvent?.id === 'harvest_caravan' ? 1.2 : 1.0;

  const sellCount = Math.min(spec.sellPool.length, lvl >= 3 ? 6 : lvl === 2 ? 5 : 4);
  const buyCount = Math.min(spec.buyPool.length, lvl >= 3 ? 8 : lvl === 2 ? 6 : 5);
  const sellShift = (state.day + slotIndex * 2) % spec.sellPool.length;
  const buyShift = (state.day + 1 + slotIndex * 2) % spec.buyPool.length;

  const rawInf = Math.max(0, state.economy.inflationPct ?? 0);
  const infMult = 1 + (hasActiveExchequer(state) ? rawInf * 0.5 : rawInf) / 100;

  const selling: MerchantSellOffer[] = [];
  const requested = state.trade?.requestedResources ?? [];
  if (requested.length > 0) {
    requested.forEach((res, idx) => {
      if (RESOURCES[res].nonWarehouse) return;
      if (slotIndex > 0 && idx % 2 !== slotIndex % 2) return;
      const base = RESOURCES[res].basePrice ?? 5;
      const price = Math.max(2, Math.round(base * 1.12 * infMult));
      const { sellStock } = getBaseQuotaForResource(res);
      const mult = slotIndex === 0 ? 2.5 : 2.0;
      const maxStock = Math.max(10, Math.round(sellStock * scale * mult));
      selling.push({
        resource: res,
        price,
        stock: maxStock,
        maxStock,
        discount: false,
      });
    });
  }
  for (let i = 0; i < sellCount; i++) {
    const res = spec.sellPool[(sellShift + i) % spec.sellPool.length];
    if (selling.some((s) => s.resource === res)) continue;
    const base = RESOURCES[res].basePrice ?? 5;
    const isDiscount = i % 2 === 0;
    const price = Math.max(2, Math.round(base * (isDiscount ? 0.88 : 1.18) * infMult));
    const { sellStock } = getBaseQuotaForResource(res);
    const maxStock = Math.max(4, Math.round(sellStock * scale));
    selling.push({
      resource: res,
      price,
      stock: maxStock,
      maxStock,
      discount: isDiscount,
    });
  }

  const charterSellMult = getCharterMerchantSellMult(state) * getFestivalTradeSellMult(state);
  const buying: MerchantBuyDemand[] = [];
  for (let i = 0; i < buyCount; i++) {
    const res = spec.buyPool[(buyShift + i) % spec.buyPool.length];
    const base = RESOURCES[res].basePrice ?? 5;
    const isHot = i < 2;
    const mult = (isHot ? 1.45 : 1.15) * sellBonusMult * eventBonus * charterSellMult;
    const price = Math.max(1, Math.round(base * mult));
    const { buyQuota } = getBaseQuotaForResource(res);
    const quotaMax = Math.max(4, Math.round(buyQuota * scale));
    buying.push({
      resource: res,
      price,
      quotaRemaining: quotaMax,
      quotaMax,
      hot: isHot,
    });
  }

  const stayDays = 2;
  return {
    id: `m_${spec.id}_${state.day}_${slotIndex}`,
    archetype: spec.id,
    name: spec.name,
    title: spec.title,
    desc: spec.desc,
    arrivalDay: state.day,
    departureDay: state.day + stayDays,
    graceDepartureDay: state.day + stayDays + 1,
    awaitingDeparture: false,
    selling,
    buying,
  };
}

export function spawnVisitingCaravans(state: GameState): VisitingMerchant[] {
  const trade = ensureTradeState(state);
  const stats = getTradingPostStats(state);
  const lvl = Math.max(1, stats.maxLevel);
  const count = getMaxSimultaneousMerchants(lvl, Math.max(1, stats.builtCount));
  const season = state.season ?? 'spring';

  const prevArchetypes = new Set((trade.activeMerchants ?? []).map((m) => m.archetype));
  const used = new Set<MerchantArchetypeId>();
  const spawned: VisitingMerchant[] = [];

  for (let i = 0; i < count; i++) {
    let pool = MERCHANT_ARCHETYPES.filter((a) => !used.has(a.id) && !prevArchetypes.has(a.id));
    if (pool.length === 0) {
      pool = MERCHANT_ARCHETYPES.filter((a) => !used.has(a.id));
    }
    const seasonal = pool.filter((a) => a.seasonPref?.includes(season));
    const pickFrom = seasonal.length > 0 && ((state.day + i) % 3 !== 0) ? seasonal : pool;
    const idx = (state.day * 7 + state.townies.length + i * 3) % pickFrom.length;
    const spec = pickFrom[idx];
    used.add(spec.id);
    spawned.push(buildMerchantInstance(state, spec, lvl, stats.sellBonusMult, i));
  }

  trade.activeMerchants = spawned;
  trade.lastRefreshDay = state.day;
  syncLegacyOffers(state);
  return spawned;
}

export function spawnVisitingMerchant(
  state: GameState,
  forcedArchetype?: MerchantArchetypeId
): VisitingMerchant {
  const trade = ensureTradeState(state);
  const stats = getTradingPostStats(state);
  const lvl = Math.max(1, stats.maxLevel);

  let spec: MerchantArchetypeSpec;
  if (forcedArchetype) {
    spec = MERCHANT_ARCHETYPES.find((a) => a.id === forcedArchetype) ?? MERCHANT_ARCHETYPES[0];
  } else {
    const prevId = trade.activeMerchants?.[0]?.archetype;
    const pool = MERCHANT_ARCHETYPES.filter((a) => a.id !== prevId);
    const idx = (state.day * 7 + state.townies.length) % pool.length;
    spec = pool[idx];
  }

  const merchant = buildMerchantInstance(state, spec, lvl, stats.sellBonusMult, 0);
  trade.activeMerchants = [merchant];
  trade.lastRefreshDay = state.day;
  syncLegacyOffers(state);
  return merchant;
}

export function refreshCaravanOffers(state: GameState): void {
  spawnVisitingCaravans(state);
}

export function getTradeQuote(
  state: GameState,
  res: ResourceType
): { sellPrice: number; buyPrice: number; tag?: 'hot' | 'discount' } {
  const meta = RESOURCES[res];
  const base = meta.basePrice ?? 5;
  const merchants = getVisitingMerchants(state);
  for (const m of merchants) {
    const demand = m.buying.find((b) => b.resource === res);
    const offer = m.selling.find((s) => s.resource === res);
    if (demand || offer) {
      return {
        sellPrice: demand?.price ?? Math.max(1, Math.round(base * 0.9)),
        buyPrice: offer?.price ?? Math.max(2, Math.round(base * 1.45)),
        tag: demand?.hot ? 'hot' : offer?.discount ? 'discount' : undefined,
      };
    }
  }
  return {
    sellPrice: Math.max(1, Math.round(base * 0.9)),
    buyPrice: Math.max(2, Math.round(base * 1.45)),
  };
}

export interface TradeCartLine {
  resource: ResourceType;
  qty: number;
  unitPrice: number;
  subtotal: number;
}

export interface TradeCartPreview {
  canConfirm: boolean;
  blockReason?: string;
  sellLines: TradeCartLine[];
  buyLines: TradeCartLine[];
  goldIncome: number;
  goldExpense: number;
  netGold: number;
  goldAfter: number;
  netWarehouseDelta: number;
  unitsMoved: number;
}

export function resolveTargetMerchant(state: GameState, merchantId?: string): VisitingMerchant | null {
  const list = getVisitingMerchants(state);
  if (list.length === 0) return null;
  if (merchantId) {
    return list.find((m) => m.id === merchantId) ?? list[0];
  }
  return list[0];
}

export function previewTradeCart(
  state: GameState,
  cart: TradeCart,
  merchantId?: string
): TradeCartPreview {
  const trade = ensureTradeState(state);
  const stats = getTradingPostStats(state);
  const merchant = resolveTargetMerchant(state, merchantId);

  const sellLines: TradeCartLine[] = [];
  const buyLines: TradeCartLine[] = [];
  const buyMap: Partial<Record<ResourceType, number>> = {};
  const sellMap: Partial<Record<ResourceType, number>> = {};
  let goldIncome = 0;
  let goldExpense = 0;
  let totalBuyUnits = 0;
  let totalSellUnits = 0;
  const issues: string[] = [];

  for (const [k, rawQty] of Object.entries(cart.sell ?? {})) {
    const qty = Math.floor(rawQty ?? 0);
    if (qty <= 0) continue;
    const res = k as ResourceType;
    if (RESOURCES[res].nonWarehouse) continue;

    const demand = merchant?.buying.find((b) => b.resource === res);
    if (!demand) {
      issues.push(`${RESOURCES[res].name} 不在此商隊收購清單`);
      continue;
    }
    const avail = getAvailableSellStock(state, res);
    if (qty > avail) {
      issues.push(`${RESOURCES[res].name} 可賣庫存不足 (${avail}/${qty})`);
    }
    if (qty > demand.quotaRemaining) {
      issues.push(`${RESOURCES[res].name} 超過商人收購額度 (${demand.quotaRemaining})`);
    }
    const subtotal = qty * demand.price;
    goldIncome += subtotal;
    totalSellUnits += qty;
    sellMap[res] = (sellMap[res] ?? 0) + qty;
    sellLines.push({ resource: res, qty, unitPrice: demand.price, subtotal });
  }

  for (const [k, rawQty] of Object.entries(cart.buy ?? {})) {
    const qty = Math.floor(rawQty ?? 0);
    if (qty <= 0) continue;
    const res = k as ResourceType;
    if (RESOURCES[res].nonWarehouse) continue;

    const offer = merchant?.selling.find((s) => s.resource === res);
    if (!offer) {
      issues.push(`${RESOURCES[res].name} 不在此商隊販售清單`);
      continue;
    }
    if (qty > offer.stock) {
      issues.push(`${RESOURCES[res].name} 超過商隊可售庫存 (${offer.stock})`);
    }
    const subtotal = qty * offer.price;
    goldExpense += subtotal;
    totalBuyUnits += qty;
    buyMap[res] = (buyMap[res] ?? 0) + qty;
    buyLines.push({ resource: res, qty, unitPrice: offer.price, subtotal });
  }

  const netGold = goldIncome - goldExpense;
  const goldAfter = state.resources.gold + netGold;
  const poolFit =
    totalBuyUnits > 0
      ? canBatchFitStoragePools(state, buyMap, sellMap)
      : {
          ok: true,
          generalFreeAfter: 0,
          poolFreeAfter: { general: 0, grain: 0, cellar: 0, metal: 0 },
        };
  const pendingTotal = getPendingDeliveryQty(state);
  const dispatchSpaceLeft = Math.max(0, stats.stagingCapacity - pendingTotal);

  let blockReason: string | undefined;
  if (stats.builtCount <= 0) {
    blockReason = '請先興建「🐎 馬車驛站」';
  } else if (stats.mannedCount <= 0) {
    blockReason = '請為「🐎 馬車驛站」指派人員';
  } else if (!merchant) {
    blockReason = `目前無商隊駐留（下班預計第 ${trade.nextArrivalDay} 天抵達）`;
  } else if (merchant.awaitingDeparture) {
    blockReason = `「${merchant.name}」正在等待最後交貨啟程，無法新增訂單`;
  } else if (totalSellUnits + totalBuyUnits <= 0) {
    blockReason = '請先挑選買賣品項與數量';
  } else if (issues.length > 0) {
    blockReason = issues[0];
  } else if (goldExpense > state.resources.gold) {
    blockReason = `現有金幣不足以支付採購（還缺 ${Math.ceil(goldExpense - state.resources.gold)} 💰）`;
  } else if (totalSellUnits > dispatchSpaceLeft) {
    blockReason = `驛站待運容量不足（剩餘 ${dispatchSpaceLeft} 格，可升級驛站擴容）`;
  } else if (!poolFit.ok) {
    const overName = poolFit.overflowRes ? RESOURCES[poolFit.overflowRes].name : '貨物';
    blockReason = `對應倉儲池空間不足容納 ${overName}（通用倉餘裕 ${Math.max(0, poolFit.generalFreeAfter)} 格）`;
  }

  return {
    canConfirm: !blockReason,
    blockReason,
    sellLines,
    buyLines,
    goldIncome,
    goldExpense,
    netGold,
    goldAfter,
    netWarehouseDelta: totalBuyUnits - totalSellUnits,
    unitsMoved: totalSellUnits + totalBuyUnits,
  };
}

export function finalizeMerchantDepartureIfReady(
  state: GameState,
  bus: EventBus,
  merchant: VisitingMerchant,
  reason: string
): boolean {
  const trade = ensureTradeState(state);
  const hasPending = (trade.pendingDeliveries ?? []).some(
    (d) => d.merchantId === merchant.id && d.qtyRemaining > 0
  );
  if (hasPending) return false;

  trade.activeMerchants = (trade.activeMerchants ?? []).filter((m) => m.id !== merchant.id);
  syncLegacyOffers(state);
  if ((trade.activeMerchants?.length ?? 0) === 0) {
    const stats = getTradingPostStats(state);
    const waitDays = getCaravanWaitDays(stats.maxLevel, stats.builtCount);
    trade.nextArrivalDay = Math.max(trade.nextArrivalDay, state.day + waitDays);
  }
  bus.emit('log:message', {
    message: reason,
    category: 'info',
  });
  return true;
}

export function executeTradeCart(
  state: GameState,
  bus: EventBus,
  cart: TradeCart,
  merchantId?: string
): boolean {
  const preview = previewTradeCart(state, cart, merchantId);
  if (!preview.canConfirm) {
    if (preview.blockReason) {
      bus.emit('log:message', { message: `🐎 無法成交：${preview.blockReason}`, category: 'alert' });
    }
    return false;
  }

  const trade = ensureTradeState(state);
  const merchant = resolveTargetMerchant(state, merchantId)!;
  trade.pendingDeliveries ??= [];

  let immediateIncome = 0;
  let queuedUnits = 0;

  for (const line of preview.sellLines) {
    const demand = merchant.buying.find((b) => b.resource === line.resource)!;
    demand.quotaRemaining = Math.max(0, demand.quotaRemaining - line.qty);

    // If any leftover stock is already in trading_post.inputBuffer, settle it immediately
    const instantTaken = deductStagedFromTradingPosts(state, line.resource, line.qty);
    if (instantTaken > 0) {
      const earned = instantTaken * demand.price;
      const gRes = addGoldCapped(state, bus, earned);
      immediateIncome += gRes.added;
      state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + gRes.added;
    }

    const toHaul = line.qty - instantTaken;
    if (toHaul > 0) {
      queuedUnits += toHaul;
      const existing = trade.pendingDeliveries.find(
        (d) => d.merchantId === merchant.id && d.resource === line.resource && d.unitPrice === demand.price
      );
      if (existing) {
        existing.qtyRemaining += toHaul;
      } else {
        trade.pendingDeliveries.push({
          merchantId: merchant.id,
          resource: line.resource,
          qtyRemaining: toHaul,
          unitPrice: demand.price,
        });
      }
    }
  }

  for (const line of preview.buyLines) {
    const offer = merchant.selling.find((s) => s.resource === line.resource)!;
    offer.stock = Math.max(0, offer.stock - line.qty);
    state.resources[line.resource] = (state.resources[line.resource] ?? 0) + line.qty;
  }

  if (preview.goldExpense > 0) {
    state.resources.gold -= preview.goldExpense;
    state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + preview.goldExpense;
  }

  const parts: string[] = [];
  if (preview.buyLines.length > 0) parts.push(`買入入庫 -${preview.goldExpense}💰`);
  if (immediateIncome > 0) parts.push(`現貨入帳 +${immediateIncome}💰`);
  if (queuedUnits > 0) parts.push(`已排程自動送貨 ${queuedUnits} 件（送達驛站即撥款）`);

  bus.emit('sound:play', 'coin');
  bus.emit('log:message', {
    message: `🐎 與「${merchant.name}」成立交易：${parts.join(' ｜ ')}`,
    category: 'economy',
  });

  // Only depart if ALL items sold by this merchant have been bought out
  const allBoughtOut =
    merchant.selling.length > 0 && merchant.selling.every((s) => s.stock <= 0);
  if (allBoughtOut) {
    merchant.awaitingDeparture = true;
    finalizeMerchantDepartureIfReady(
      state,
      bus,
      merchant,
      `🐎 「${merchant.name}」商品已被掃購一空，滿載啟程離開！`
    );
  }

  bus.emit('hud:update');
  return true;
}

export function onTradingPostDeliveryArrived(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  amount: number
): void {
  const trade = ensureTradeState(state);
  const deliveries = trade.pendingDeliveries ?? [];
  let left = Math.max(0, Math.floor(amount));
  let paid = 0;

  for (const d of deliveries) {
    if (left <= 0) break;
    if (d.resource !== res || d.qtyRemaining <= 0) continue;
    const settled = Math.min(d.qtyRemaining, left);
    d.qtyRemaining -= settled;
    left -= settled;
    paid += settled * d.unitPrice;
  }

  trade.pendingDeliveries = deliveries.filter((d) => d.qtyRemaining > 0);

  if (paid > 0) {
    const gRes = addGoldCapped(state, bus, paid);
    state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + gRes.added;
    bus.emit('sound:play', 'coin');
    bus.emit('log:message', {
      message: `🐎 貨物 ${RESOURCES[res].name}×${amount - left} 送抵驛站，商隊撥款 +${gRes.added}💰`,
      category: 'economy',
    });
  }

  // Check if any awaiting-departure merchant has now completed all deliveries
  for (const m of [...(trade.activeMerchants ?? [])]) {
    if (m.awaitingDeparture) {
      finalizeMerchantDepartureIfReady(
        state,
        bus,
        m,
        `🐎 最後一批貨物已裝車，「${m.name}」商隊滿載啟程！`
      );
    }
  }
  bus.emit('hud:update');
}

export function executeManualTrade(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  side: 'buy' | 'sell',
  amount: number
): boolean {
  const qty = Math.max(1, Math.floor(amount));
  const cart: TradeCart =
    side === 'sell'
      ? { sell: { [res]: qty }, buy: {} }
      : { sell: {}, buy: { [res]: qty } };
  return executeTradeCart(state, bus, cart);
}

export function setAutoTradeRule(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  rule: AutoTradeRule | null
): void {
  const trade = ensureTradeState(state);
  if (!rule || (!rule.sellAbove && !rule.buyBelow)) {
    delete trade.rules[res];
  } else {
    const prev = trade.rules[res];
    trade.rules[res] = {
      enabled: rule.enabled ?? prev?.enabled ?? true,
      sellAbove: rule.sellAbove && rule.sellAbove > 0 ? Math.round(rule.sellAbove) : undefined,
      buyBelow: rule.buyBelow && rule.buyBelow > 0 ? Math.round(rule.buyBelow) : undefined,
    };
  }
  bus.emit('hud:update');
}

export function toggleAutoTradeRuleEnabled(
  state: GameState,
  bus: EventBus,
  res: ResourceType
): boolean {
  const trade = ensureTradeState(state);
  const existing = trade.rules[res];
  if (!existing) {
    trade.rules[res] = { enabled: true };
    bus.emit('hud:update');
    return true;
  }
  const next = existing.enabled === false;
  existing.enabled = next;
  bus.emit('hud:update');
  return next;
}

