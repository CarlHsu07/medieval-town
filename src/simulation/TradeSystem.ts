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
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { RESOURCES, RESOURCE_LIST } from './ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from './BuildingSystem';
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
    desc: '高價收購麵包、香腸、燻肉與麥酒，並帶來種豬、小麥與草藥補給',
    seasonPref: ['summer', 'autumn'],
    sellPool: ['wheat', 'flour', 'fish', 'pig', 'herbs', 'ale', 'bread'],
    buyPool: ['bread', 'sausage', 'cured_meat', 'ale', 'pottery', 'flour', 'raw_meat'],
  },
  {
    id: 'artisan',
    name: '馬可',
    title: '🧵 織錦精品商隊',
    desc: '交流毛布獸皮，並大量採購成衣、皮靴、家具、陶器與金銀飾品',
    seasonPref: ['autumn', 'winter'],
    sellPool: ['wool', 'fabric', 'hide', 'herbs', 'pottery', 'leather'],
    buyPool: ['clothes', 'boots', 'furniture', 'jewelry', 'gold_bar', 'leather', 'wool'],
  },
  {
    id: 'quartermaster',
    name: '奧德里奇',
    title: '⚔️ 皇家軍需採購官',
    desc: '向領地大量收購箭矢、刀劍、防具與耐用軍糧靴甲，偶爾釋出鐵錠炭料',
    seasonPref: ['summer', 'winter'],
    sellPool: ['arrows', 'iron_ingot', 'leather', 'charcoal', 'bread', 'tools'],
    buyPool: ['arrows', 'sword', 'armor', 'boots', 'cured_meat', 'sausage', 'tools', 'iron_goods'],
  },
  {
    id: 'peddler',
    name: '貝爾',
    title: '🧭 萬貨行腳商',
    desc: '四方走動的雜貨旅商，補缺多種基礎物資並平穩收購城鎮過剩產品',
    seasonPref: ['spring'],
    sellPool: ['log', 'plank', 'stone', 'herbs', 'wheat', 'wool', 'fish'],
    buyPool: ['plank', 'pottery', 'tools', 'clothes', 'ale', 'sausage', 'charcoal', 'hide', 'bread'],
  },
];

export interface TradingPostStats {
  builtCount: number;
  mannedCount: number;
  maxLevel: number;
  dailyQuota: number;
  sellBonusMult: number;
  stagingCapacity: number;
  stagedTotal: number;
}

export function ensureTradeState(state: GameState) {
  if (!state.trade) {
    state.trade = createDefaultTradeState(state.day);
  }
  state.trade.nextArrivalDay ??= state.day + 1;
  if (state.trade.activeMerchant === undefined) {
    state.trade.activeMerchant = null;
  }
  state.trade.stagedTargets ??= {};
  state.trade.autoStageExcess ??= true;
  state.trade.offers ??= [];
  state.trade.rules ??= {};
  state.trade.dailyUnitsUsed ??= 0;
  return state.trade;
}

export function getOperationalTradingPosts(state: GameState): BuildingInstance[] {
  return state.buildings.filter(
    (b) => b.type === 'trading_post' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
}

export function getSingleTradingPostStagingCap(post: BuildingInstance): number {
  const lvl = post.level ?? 1;
  return lvl >= 3 ? 140 : lvl === 2 ? 80 : 40;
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

export function getTradingPostStagedTotal(state: GameState): number {
  let sum = 0;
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
    dailyQuota += lvl >= 3 ? 35 : lvl === 2 ? 20 : 12;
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
  };
}

export function setTradingPostStageTarget(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  nextTarget: number
): number {
  if (RESOURCES[res].nonWarehouse) return 0;
  const trade = ensureTradeState(state);
  const stats = getTradingPostStats(state);
  const maxCap = Math.max(40, stats.stagingCapacity);

  let otherTargets = 0;
  for (const [k, v] of Object.entries(trade.stagedTargets)) {
    if (k !== res && v && v > 0) otherTargets += v;
  }
  const headroom = Math.max(0, maxCap - otherTargets);
  const clamped = Math.max(0, Math.min(headroom, Math.floor(nextTarget)));

  if (clamped <= 0) {
    delete trade.stagedTargets[res];
  } else {
    trade.stagedTargets[res] = clamped;
  }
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

function getBaseQuotaForResource(res: ResourceType): { buyQuota: number; sellStock: number } {
  const basePrice = RESOURCES[res].basePrice ?? 5;
  if (basePrice >= 20) return { buyQuota: 6, sellStock: 6 };
  if (basePrice >= 10) return { buyQuota: 10, sellStock: 10 };
  return { buyQuota: 16, sellStock: 15 };
}

function syncLegacyOffers(state: GameState): void {
  const trade = ensureTradeState(state);
  const m = trade.activeMerchant;
  if (!m) {
    trade.offers = [];
    return;
  }
  const offers: CaravanOffer[] = [];
  for (const b of m.buying) {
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
  trade.offers = offers;
}

export function spawnVisitingMerchant(
  state: GameState,
  forcedArchetype?: MerchantArchetypeId
): VisitingMerchant {
  const trade = ensureTradeState(state);
  const stats = getTradingPostStats(state);
  const lvl = Math.max(1, stats.maxLevel);
  const scale = lvl >= 3 ? 2.0 : lvl === 2 ? 1.45 : 1.0;
  const season = state.season ?? 'spring';
  const eventBonus = state.almanac?.activeEvent?.id === 'harvest_caravan' ? 1.2 : 1.0;

  let spec: MerchantArchetypeSpec;
  if (forcedArchetype) {
    spec = MERCHANT_ARCHETYPES.find((a) => a.id === forcedArchetype) ?? MERCHANT_ARCHETYPES[0];
  } else {
    const prevId = trade.activeMerchant?.archetype;
    const pool = MERCHANT_ARCHETYPES.filter((a) => a.id !== prevId);
    const seasonal = pool.filter((a) => a.seasonPref?.includes(season));
    const pickFrom = seasonal.length > 0 && (state.day % 3 !== 0) ? seasonal : pool;
    const idx = (state.day * 7 + state.townies.length) % pickFrom.length;
    spec = pickFrom[idx];
  }

  const sellCount = Math.min(spec.sellPool.length, lvl >= 3 ? 6 : lvl === 2 ? 5 : 4);
  const buyCount = Math.min(spec.buyPool.length, lvl >= 3 ? 8 : lvl === 2 ? 6 : 5);
  const sellShift = state.day % spec.sellPool.length;
  const buyShift = (state.day + 1) % spec.buyPool.length;

  const selling: MerchantSellOffer[] = [];
  for (let i = 0; i < sellCount; i++) {
    const res = spec.sellPool[(sellShift + i) % spec.sellPool.length];
    const base = RESOURCES[res].basePrice ?? 5;
    const isDiscount = i % 2 === 0;
    const price = Math.max(2, Math.round(base * (isDiscount ? 0.88 : 1.18)));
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
    const mult = (isHot ? 1.45 : 1.15) * stats.sellBonusMult * eventBonus;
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
  const merchant: VisitingMerchant = {
    id: `m_${spec.id}_${state.day}`,
    archetype: spec.id,
    name: spec.name,
    title: spec.title,
    desc: spec.desc,
    arrivalDay: state.day,
    departureDay: state.day + stayDays,
    selling,
    buying,
  };

  trade.activeMerchant = merchant;
  trade.lastRefreshDay = state.day;
  syncLegacyOffers(state);
  return merchant;
}

export function refreshCaravanOffers(state: GameState): void {
  spawnVisitingMerchant(state);
}

export function getTradeQuote(
  state: GameState,
  res: ResourceType
): { sellPrice: number; buyPrice: number; tag?: 'hot' | 'discount' } {
  const meta = RESOURCES[res];
  const base = meta.basePrice ?? 5;
  const m = state.trade?.activeMerchant;
  const demand = m?.buying.find((b) => b.resource === res);
  const offer = m?.selling.find((s) => s.resource === res);

  if (demand || offer) {
    return {
      sellPrice: demand?.price ?? Math.max(1, Math.round(base * 0.9)),
      buyPrice: offer?.price ?? Math.max(2, Math.round(base * 1.45)),
      tag: demand?.hot ? 'hot' : offer?.discount ? 'discount' : undefined,
    };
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

export function previewTradeCart(state: GameState, cart: TradeCart): TradeCartPreview {
  const trade = ensureTradeState(state);
  const stats = getTradingPostStats(state);
  const merchant = trade.activeMerchant;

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
    const staged = getTradingPostStagedAmount(state, res);
    if (qty > staged) {
      issues.push(`${RESOURCES[res].name} 驛站現貨不足 (${staged}/${qty})`);
    }
    if (qty > demand.quotaRemaining) {
      issues.push(`${RESOURCES[res].name} 超過商人買取額度 (${demand.quotaRemaining})`);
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

  let blockReason: string | undefined;
  if (stats.builtCount <= 0) {
    blockReason = '請先興建「🐎 馬車驛站」';
  } else if (stats.mannedCount <= 0) {
    blockReason = '請為「🐎 馬車驛站」指派人員';
  } else if (!merchant) {
    blockReason = `目前無商隊駐留（下班預計第 ${trade.nextArrivalDay} 天抵達）`;
  } else if (totalSellUnits + totalBuyUnits <= 0) {
    blockReason = '請先挑選買賣品項與數量';
  } else if (issues.length > 0) {
    blockReason = issues[0];
  } else if (goldAfter < 0) {
    blockReason = `金幣不足（還缺 ${Math.ceil(-goldAfter)} 💰）`;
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
    netWarehouseDelta: totalBuyUnits,
    unitsMoved: totalSellUnits + totalBuyUnits,
  };
}

export function executeTradeCart(
  state: GameState,
  bus: EventBus,
  cart: TradeCart
): boolean {
  const preview = previewTradeCart(state, cart);
  if (!preview.canConfirm) {
    if (preview.blockReason) {
      bus.emit('log:message', { message: `🐎 無法成交：${preview.blockReason}`, category: 'alert' });
    }
    return false;
  }

  const trade = ensureTradeState(state);
  const merchant = trade.activeMerchant!;

  for (const line of preview.sellLines) {
    const demand = merchant.buying.find((b) => b.resource === line.resource)!;
    const taken = deductStagedFromTradingPosts(state, line.resource, line.qty);
    demand.quotaRemaining = Math.max(0, demand.quotaRemaining - taken);
    if (trade.stagedTargets[line.resource] !== undefined) {
      const nextTarget = Math.max(0, (trade.stagedTargets[line.resource] ?? 0) - taken);
      if (nextTarget <= 0) delete trade.stagedTargets[line.resource];
      else trade.stagedTargets[line.resource] = nextTarget;
    }
  }

  for (const line of preview.buyLines) {
    const offer = merchant.selling.find((s) => s.resource === line.resource)!;
    offer.stock = Math.max(0, offer.stock - line.qty);
    state.resources[line.resource] = (state.resources[line.resource] ?? 0) + line.qty;
  }

  state.resources.gold += preview.netGold;
  state.economy.totalTradeGold =
    (state.economy.totalTradeGold ?? 0) + preview.goldIncome + preview.goldExpense;

  const parts: string[] = [];
  if (preview.sellLines.length > 0) parts.push(`售出 +${preview.goldIncome}💰`);
  if (preview.buyLines.length > 0) parts.push(`購入 -${preview.goldExpense}💰`);

  bus.emit('sound:play', 'coin');
  bus.emit('log:message', {
    message: `🐎 與「${merchant.name}」成交：${parts.join(' ｜ ')}（淨變動 ${preview.netGold >= 0 ? `+${preview.netGold}` : preview.netGold}💰）`,
    category: 'economy',
  });
  bus.emit('hud:update');
  return true;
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
    trade.rules[res] = {
      sellAbove: rule.sellAbove && rule.sellAbove > 0 ? Math.round(rule.sellAbove) : undefined,
      buyBelow: rule.buyBelow && rule.buyBelow > 0 ? Math.round(rule.buyBelow) : undefined,
    };
  }
  bus.emit('hud:update');
}

export function tickTradeDaily(state: GameState, bus: EventBus): void {
  const trade = ensureTradeState(state);
  trade.dailyUnitsUsed = 0;
  const stats = getTradingPostStats(state);

  // 1. Periodic merchant departure / arrival schedule
  if (trade.activeMerchant && state.day >= trade.activeMerchant.departureDay) {
    const departedName = trade.activeMerchant.name;
    const waitDays = stats.maxLevel >= 3 ? 1 : 2;
    trade.activeMerchant = null;
    trade.nextArrivalDay = state.day + waitDays;
    trade.offers = [];
    if (stats.builtCount > 0) {
      bus.emit('log:message', {
        message: `🐎 「${departedName}」商隊已滿載啟程，下班商隊預計第 ${trade.nextArrivalDay} 天抵達`,
        category: 'info',
      });
    }
  }

  if (!trade.activeMerchant && state.day >= trade.nextArrivalDay) {
    const arrived = spawnVisitingMerchant(state);
    if (stats.builtCount > 0) {
      bus.emit('log:message', {
        message: `🐎 新商隊進駐！${arrived.title}「${arrived.name}」抵達馬車驛站（停留 2 天）`,
        category: 'economy',
      });
    }
  }

  // 2. Auto-stage excess goods if player enabled autoStageExcess for sellAbove rules
  if (trade.autoStageExcess && stats.stagingCapacity > 0) {
    for (const res of RESOURCE_LIST) {
      if (RESOURCES[res].nonWarehouse) continue;
      const rule = trade.rules[res];
      if (!rule?.sellAbove) continue;
      const whCur = state.resources[res] ?? 0;
      const excess = Math.max(0, whCur - rule.sellAbove);
      const staged = getTradingPostStagedAmount(state, res);
      const desired = Math.min(20, staged + excess);
      if (excess > 0 && (trade.stagedTargets[res] ?? 0) < desired) {
        setTradingPostStageTarget(state, bus, res, desired);
      }
    }
  }

  // 3. Automated trades run ONLY while a visiting merchant is present & station is manned
  const merchant = trade.activeMerchant;
  if (!merchant || stats.mannedCount <= 0 || stats.dailyQuota <= 0) return;

  let remainingQuota = stats.dailyQuota;
  let soldGold = 0;
  let boughtGold = 0;

  for (const res of RESOURCE_LIST) {
    if (remainingQuota <= 0 || RESOURCES[res].nonWarehouse) continue;
    const rule = trade.rules[res];
    if (!rule) continue;

    // Auto-sell: strictly consumes physically staged goods at trading_post AND respects merchant demand quota
    if (rule.sellAbove !== undefined) {
      const demand = merchant.buying.find((b) => b.resource === res);
      if (demand && demand.quotaRemaining > 0) {
        const staged = getTradingPostStagedAmount(state, res);
        const whCur = state.resources[res] ?? 0;
        const maxCanKeepReserve = whCur >= rule.sellAbove ? staged : Math.max(0, staged - (rule.sellAbove - whCur));
        const qty = Math.min(remainingQuota, demand.quotaRemaining, maxCanKeepReserve);
        if (qty > 0) {
          const taken = deductStagedFromTradingPosts(state, res, qty);
          const earned = taken * demand.price;
          demand.quotaRemaining = Math.max(0, demand.quotaRemaining - taken);
          state.resources.gold += earned;
          soldGold += earned;
          remainingQuota -= taken;
          trade.dailyUnitsUsed += taken;
          state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + earned;
        }
      }
    }

    // Auto-buy: only from merchant's selling offers & limited by merchant stock
    if (rule.buyBelow !== undefined && remainingQuota > 0) {
      const cur = state.resources[res] ?? 0;
      if (cur < rule.buyBelow) {
        const offer = merchant.selling.find((s) => s.resource === res);
        if (offer && offer.stock > 0) {
          const space = Math.max(0, getWarehouseCapacity(state) - getTotalStoredResources(state));
          const maxAfford = Math.floor(state.resources.gold / offer.price);
          const qty = Math.min(
            remainingQuota,
            offer.stock,
            rule.buyBelow - cur,
            space,
            maxAfford
          );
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
  }

  if (soldGold > 0 || boughtGold > 0) {
    bus.emit('log:message', {
      message: `🐎 與「${merchant.name}」自動委託結算：售出 +${soldGold}💰 / 採購 -${boughtGold}💰`,
      category: 'economy',
    });
  }
}
