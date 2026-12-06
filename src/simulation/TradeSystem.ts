import {
  AutoExpeditionConfig,
  AutoTradeRule,
  BuildingInstance,
  CaravanOffer,
  GameState,
  MerchantArchetypeId,
  MerchantBuyDemand,
  MerchantSellOffer,
  OutgoingExpedition,
  PendingTradeDelivery,
  ResourceType,
  SeasonType,
  TradeCart,
  VisitingMerchant,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { RESOURCES, RESOURCE_LIST } from './ResourceDef';
import { addGoldCapped, getTotalStoredResources, getWarehouseCapacity } from './BuildingSystem';
import { createDefaultTradeState } from './GameState';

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
  return Math.min(MAX_TRADE_WISHLIST, 6 + built * 2);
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
  return {
    builtCount: posts.length,
    mannedCount: manned.length,
    maxLevel,
    dailyQuota,
    sellBonusMult,
    stagingCapacity,
    stagedTotal: getTradingPostStagedTotal(state),
    maxMerchants: posts.length > 0 ? getMaxSimultaneousMerchants(maxLevel, posts.length) : 0,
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

function deductStagedFromTradingPosts(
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

function syncLegacyOffers(state: GameState): void {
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
  const exchActive =
    (state.economy.unpaidSalaryDays ?? 0) === 0 &&
    state.buildings.some(
      (b) =>
        b.type === 'exchequer' &&
        b.isConstructed &&
        !b.isDamaged &&
        !b.isOnFire &&
        b.assignedWorkerIds.length > 0 &&
        (b.targetWorkers ?? 1) > 0
    );
  const infMult = 1 + (exchActive ? rawInf * 0.5 : rawInf) / 100;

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

  const buying: MerchantBuyDemand[] = [];
  for (let i = 0; i < buyCount; i++) {
    const res = spec.buyPool[(buyShift + i) % spec.buyPool.length];
    const base = RESOURCES[res].basePrice ?? 5;
    const isHot = i < 2;
    const mult = (isHot ? 1.45 : 1.15) * sellBonusMult * eventBonus;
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

function resolveTargetMerchant(state: GameState, merchantId?: string): VisitingMerchant | null {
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
    buyLines.push({ resource: res, qty, unitPrice: offer.price, subtotal });
  }

  const netGold = goldIncome - goldExpense;
  const goldAfter = state.resources.gold + netGold;
  const whSpace = Math.max(0, getWarehouseCapacity(state) - getTotalStoredResources(state));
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
  } else if (totalBuyUnits > whSpace) {
    blockReason = `倉庫剩餘空間不足（剩餘 ${whSpace} 格）`;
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

function finalizeMerchantDepartureIfReady(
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
}

export function getExpeditionStats(state: GameState): ExpeditionStats {
  const stats = getTradingPostStats(state);
  const trade = ensureTradeState(state);
  const hasBasketBonus = (state.resources.baskets ?? 0) > 0;
  const hasCartBonus = (state.resources.carts ?? 0) > 0;
  const cargoCapacity =
    stats.builtCount <= 0
      ? 0
      : 60 +
        Math.max(0, stats.maxLevel - 1) * 35 +
        Math.max(0, stats.mannedCount - 1) * 30 +
        (hasBasketBonus ? 25 : 0) +
        (hasCartBonus ? 50 : 0);
  const maxConcurrent = stats.mannedCount > 0 ? Math.min(3, stats.mannedCount) : 0;
  return {
    builtCount: stats.builtCount,
    mannedCount: stats.mannedCount,
    maxConcurrent,
    activeCount: (trade.activeExpeditions ?? []).length,
    cargoCapacity,
    tripDays: 2,
    baseEscortFee: 25,
    hasBasketBonus,
    hasCartBonus,
  };
}

export function getExpeditionPrice(
  state: GameState,
  res: ResourceType
): { sellPrice: number; buyPrice: number } {
  const base = RESOURCES[res].basePrice ?? 5;
  const stats = getTradingPostStats(state);
  const eventBonus = state.almanac?.activeEvent?.id === 'harvest_caravan' ? 1.2 : 1.0;
  const rawInf = Math.max(0, state.economy.inflationPct ?? 0);
  const exchActive =
    (state.economy.unpaidSalaryDays ?? 0) === 0 &&
    state.buildings.some(
      (b) =>
        b.type === 'exchequer' &&
        b.isConstructed &&
        !b.isDamaged &&
        !b.isOnFire &&
        b.assignedWorkerIds.length > 0 &&
        (b.targetWorkers ?? 1) > 0
    );
  const infMult = 1 + (exchActive ? rawInf * 0.5 : rawInf) / 100;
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
    buyItems.push({ resource: res, qty, unitPrice: buyPrice, subtotal });
  }

  const trainedSoldiers = (state.defense?.soldiers ?? []).length;
  const escortDiscount = Math.min(0.65, trainedSoldiers * 0.12);
  const rawEscortFee =
    sellUnits + buyUnits > 0
      ? expStats.baseEscortFee + Math.floor((sellUnits + buyUnits) * 0.4)
      : 0;
  const escortFee = Math.round(rawEscortFee * (1 - escortDiscount));
  const upfrontGoldCost = buyCostGold + escortFee;
  const whSpace = Math.max(0, getWarehouseCapacity(state) - getTotalStoredResources(state));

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
  } else if (buyUnits > whSpace + sellUnits) {
    blockReason = `倉庫預計剩餘空間不足容納返程貨物（剩餘 ${whSpace} 格）`;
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

  const id = `exp_${state.day}_${(trade.activeExpeditions?.length ?? 0) + 1}_${Math.floor(Math.random() * 1000)}`;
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

function resolveArrivedExpeditions(state: GameState, bus: EventBus): void {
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
    for (const [res, rawQty] of boughtEntries) {
      const qty = Math.floor(rawQty ?? 0);
      if (qty <= 0 || RESOURCES[res].nonWarehouse) continue;
      state.resources[res] = (state.resources[res] ?? 0) + qty;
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
  const whSpace = Math.max(0, getWarehouseCapacity(state) - getTotalStoredResources(state));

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

  // 2. Pack buyBelow deficits from remote expedition pool within cargo, warehouse space & gold reserve
  for (const res of EXPEDITION_IMPORT_POOL) {
    if (buyUnits >= expStats.cargoCapacity) break;
    const th = cfg.buyBelow[res];
    if (th === undefined || th <= 0) continue;
    const cur = state.resources[res] ?? 0;
    const deficit = Math.max(0, th - cur);
    if (deficit <= 0) continue;

    const maxBySpace = Math.min(
      deficit,
      expStats.cargoCapacity - buyUnits,
      Math.max(0, whSpace + sellUnits - buyUnits)
    );
    if (maxBySpace <= 0) continue;

    const { buyPrice } = getExpeditionPrice(state, res);
    let qty = maxBySpace;
    while (qty > 0) {
      const nextBuyCost = buyCostGold + qty * buyPrice;
      const nextEscort = expStats.baseEscortFee + Math.floor((sellUnits + buyUnits + qty) * 0.4);
      if (nextBuyCost + nextEscort <= availableGoldAfterReserve) break;
      qty--;
    }
    if (qty > 0) {
      cart.buy[res] = qty;
      buyUnits += qty;
      buyCostGold += qty * buyPrice;
    }
  }

  if (sellUnits + buyUnits <= 0) return false;

  // Ensure escort fee for even sell-only runs stays within gold reserve limit
  const totalEscort = expStats.baseEscortFee + Math.floor((sellUnits + buyUnits) * 0.4);
  if (buyCostGold + totalEscort > availableGoldAfterReserve) {
    return false;
  }

  return dispatchExpedition(state, bus, cart);
}

export function tickTradeDaily(state: GameState, bus: EventBus): void {
  const trade = ensureTradeState(state);
  resolveArrivedExpeditions(state, bus);
  tryDispatchAutoExpeditions(state, bus);
  trade.dailyUnitsUsed = 0;
  const stats = getTradingPostStats(state);

  // 1. Periodic merchant departure / anti-stuck grace period
  for (const m of [...(trade.activeMerchants ?? [])]) {
    if (state.day < m.departureDay && !m.awaitingDeparture) continue;
    const graceCap = m.graceDepartureDay ?? m.departureDay + 1;
    const pendingForM = (trade.pendingDeliveries ?? []).filter(
      (d) => d.merchantId === m.id && d.qtyRemaining > 0
    );

    if (pendingForM.length === 0) {
      finalizeMerchantDepartureIfReady(
        state,
        bus,
        m,
        `🐎 「${m.name}」商隊任期屆滿啟程，下班商隊預計第 ${Math.max(trade.nextArrivalDay, state.day + (stats.maxLevel >= 3 ? 1 : 2))} 天抵達`
      );
    } else if (state.day < graceCap) {
      if (!m.awaitingDeparture) {
        m.awaitingDeparture = true;
        if (stats.builtCount > 0) {
          bus.emit('log:message', {
            message: `⏳ 「${m.name}」正寬限等待待運貨物送抵驛站（最遲第 ${graceCap} 天啟程）`,
            category: 'info',
          });
        }
      }
    } else {
      // Anti-stuck hard deadline: cancel un-hauled deliveries & depart cleanly
      for (const d of pendingForM) {
        const dem = m.buying.find((b) => b.resource === d.resource);
        if (dem) dem.quotaRemaining = Math.min(dem.quotaMax, dem.quotaRemaining + d.qtyRemaining);
      }
      trade.pendingDeliveries = (trade.pendingDeliveries ?? []).filter(
        (d) => d.merchantId !== m.id
      );
      finalizeMerchantDepartureIfReady(
        state,
        bus,
        m,
        `🐎 「${m.name}」寬限期滿強制啟程，未及送達的待運貨單已自動取消`
      );
    }
  }

  // 2. Spawn new caravans if none are present and arrival day reached
  if ((trade.activeMerchants?.length ?? 0) === 0 && state.day >= trade.nextArrivalDay) {
    const arrived = spawnVisitingCaravans(state);
    if (stats.builtCount > 0) {
      const names = arrived.map((m) => `${m.title}「${m.name}」`).join('、');
      bus.emit('log:message', {
        message: `🐎 新商隊進駐馬車驛站：${names}（停留 2 天）`,
        category: 'economy',
      });
    }
  }

  // 3. Automated trades run ONLY when Trading Post >= Lv.2, manned, and merchants are present
  const merchants = trade.activeMerchants ?? [];
  if (!stats.autoTradeUnlocked || merchants.length === 0 || stats.mannedCount <= 0 || stats.dailyQuota <= 0) {
    return;
  }

  let remainingQuota = stats.dailyQuota;
  let soldGold = 0;
  let boughtGold = 0;

  for (const res of RESOURCE_LIST) {
    if (remainingQuota <= 0 || RESOURCES[res].nonWarehouse) continue;
    const rule = trade.rules[res];
    if (!rule || rule.enabled === false) continue;

    // Auto-sell: sells available warehouse stock above sellAbove threshold into active merchant demands
    if (rule.sellAbove !== undefined) {
      for (const merchant of merchants) {
        if (merchant.awaitingDeparture || remainingQuota <= 0) continue;
        const demand = merchant.buying.find((b) => b.resource === res);
        if (!demand || demand.quotaRemaining <= 0) continue;

        const avail = getAvailableSellStock(state, res);
        const excess = Math.max(0, avail - rule.sellAbove);
        const qty = Math.min(remainingQuota, demand.quotaRemaining, excess);
        if (qty > 0) {
          const whTake = Math.min(state.resources[res] ?? 0, qty);
          state.resources[res] = Math.max(0, (state.resources[res] ?? 0) - whTake);
          const bufTake = qty - whTake;
          if (bufTake > 0) deductStagedFromTradingPosts(state, res, bufTake);

          const earned = qty * demand.price;
          demand.quotaRemaining = Math.max(0, demand.quotaRemaining - qty);
          const gRes = addGoldCapped(state, bus, earned);
          soldGold += gRes.added;
          remainingQuota -= qty;
          trade.dailyUnitsUsed += qty;
          state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + gRes.added;
        }
      }
    }

    // Auto-buy: buys from active merchant offers when stock < buyBelow
    if (rule.buyBelow !== undefined && remainingQuota > 0) {
      for (const merchant of merchants) {
        if (merchant.awaitingDeparture || remainingQuota <= 0) continue;
        const cur = state.resources[res] ?? 0;
        if (cur >= rule.buyBelow) break;
        const offer = merchant.selling.find((s) => s.resource === res);
        if (!offer || offer.stock <= 0) continue;

        const space = Math.max(0, getWarehouseCapacity(state) - getTotalStoredResources(state));
        const maxAfford = Math.floor(state.resources.gold / offer.price);
        const qty = Math.min(remainingQuota, offer.stock, rule.buyBelow - cur, space, maxAfford);
        if (qty > 0) {
          const spent = qty * offer.price;
          offer.stock = Math.max(0, offer.stock - qty);
          state.resources.gold -= spent;
          state.resources[res] = cur + qty;
          boughtGold += spent;
          remainingQuota -= qty;
          trade.dailyUnitsUsed += qty;
          state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + spent;
        }
      }
    }
  }

  if (soldGold > 0 || boughtGold > 0) {
    bus.emit('log:message', {
      message: `🐎 馬車驛站自動委託結算：售出 +${soldGold}💰 / 採購 -${boughtGold}💰`,
      category: 'economy',
    });
  }
}
