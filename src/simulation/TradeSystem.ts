import {
  AutoTradeRule,
  CaravanOffer,
  GameState,
  ResourceType,
  SeasonType,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { RESOURCES, RESOURCE_LIST } from './ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from './BuildingSystem';
import { createDefaultTradeState } from './GameState';

const SEASON_HOT_GOODS: Record<SeasonType, ResourceType[]> = {
  spring: ['plank', 'tools', 'wheat', 'arrows'],
  summer: ['ale', 'bread', 'fish', 'pottery'],
  autumn: ['clothes', 'leather', 'furniture', 'sausage'],
  winter: ['charcoal', 'cured_meat', 'clothes', 'boots', 'jewelry'],
};

const CARAVAN_DISCOUNT_POOL: ResourceType[] = [
  'stone',
  'iron_ore',
  'clay',
  'gold_ore',
  'log',
  'tools',
  'herbs',
  'arrows',
];

export interface TradingPostStats {
  builtCount: number;
  mannedCount: number;
  maxLevel: number;
  dailyQuota: number;
  sellBonusMult: number;
}

export function getTradingPostStats(state: GameState): TradingPostStats {
  const posts = state.buildings.filter(
    (b) => b.type === 'trading_post' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
  const manned = posts.filter((b) => b.assignedWorkerIds.length > 0);
  let dailyQuota = 0;
  let maxLevel = 0;
  for (const p of manned) {
    const lvl = p.level ?? 1;
    maxLevel = Math.max(maxLevel, lvl);
    dailyQuota += lvl === 1 ? 10 : lvl === 2 ? 20 : 35;
  }
  const sellBonusMult = maxLevel >= 3 ? 1.16 : maxLevel === 2 ? 1.08 : 1.0;
  return {
    builtCount: posts.length,
    mannedCount: manned.length,
    maxLevel,
    dailyQuota,
    sellBonusMult,
  };
}

export function refreshCaravanOffers(state: GameState): void {
  state.trade ??= createDefaultTradeState(state.day);
  const season = state.season ?? 'spring';
  const hotPool = SEASON_HOT_GOODS[season];
  const shift = state.day % hotPool.length;
  const offers: CaravanOffer[] = [];

  for (let i = 0; i < 3; i++) {
    const res = hotPool[(shift + i) % hotPool.length];
    offers.push({
      resource: res,
      sellMult: i === 0 ? 1.5 : 1.35,
      buyMult: 1.45,
      tag: 'hot',
    });
  }

  const dShift = state.day % CARAVAN_DISCOUNT_POOL.length;
  for (let i = 0; i < 3; i++) {
    const res = CARAVAN_DISCOUNT_POOL[(dShift + i * 2) % CARAVAN_DISCOUNT_POOL.length];
    if (offers.some((o) => o.resource === res)) continue;
    offers.push({
      resource: res,
      sellMult: 0.9,
      buyMult: 0.85,
      tag: 'discount',
    });
  }

  state.trade.offers = offers;
  state.trade.lastRefreshDay = state.day;
}

export function getTradeQuote(
  state: GameState,
  res: ResourceType
): { sellPrice: number; buyPrice: number; tag?: 'hot' | 'discount' } {
  const meta = RESOURCES[res];
  const base = meta.basePrice ?? 5;
  const stats = getTradingPostStats(state);
  const offer = state.trade?.offers.find((o) => o.resource === res);
  const eventBonus = state.almanac?.activeEvent?.id === 'harvest_caravan' ? 1.2 : 1.0;

  const sellRaw = offer
    ? base * offer.sellMult * stats.sellBonusMult * eventBonus
    : base * 0.85 * stats.sellBonusMult * eventBonus;
  const buyRaw = offer ? base * offer.buyMult : base * 1.45;

  return {
    sellPrice: Math.max(1, Math.round(sellRaw)),
    buyPrice: Math.max(2, Math.round(buyRaw)),
    tag: offer?.tag,
  };
}

export function executeManualTrade(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  side: 'buy' | 'sell',
  amount: number
): boolean {
  if (RESOURCES[res].nonWarehouse) return false;
  const stats = getTradingPostStats(state);
  if (stats.builtCount <= 0) {
    bus.emit('log:message', { message: '請先興建「🐎 馬車驛站」方可進行貿易', category: 'alert' });
    return false;
  }
  if (stats.mannedCount <= 0) {
    bus.emit('log:message', { message: '「🐎 馬車驛站」尚未指派商站人力！', category: 'alert' });
    return false;
  }

  const qty = Math.max(1, Math.floor(amount));
  const quote = getTradeQuote(state, res);

  if (side === 'sell') {
    const stock = state.resources[res] ?? 0;
    const sellQty = Math.min(qty, stock);
    if (sellQty <= 0) {
      bus.emit('log:message', { message: `倉庫沒有足夠的「${RESOURCES[res].name}」可出售`, category: 'alert' });
      return false;
    }
    const earned = sellQty * quote.sellPrice;
    state.resources[res] -= sellQty;
    state.resources.gold += earned;
    state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + earned;
    bus.emit('sound:play', 'coin');
    bus.emit('log:message', {
      message: `🐎 商站售出 ${sellQty} 份「${RESOURCES[res].name}」獲得 +${earned} 金幣`,
      category: 'economy',
    });
    bus.emit('hud:update');
    return true;
  } else {
    const spaceLeft = Math.max(0, getWarehouseCapacity(state) - getTotalStoredResources(state));
    const maxAffordable = Math.floor(state.resources.gold / quote.buyPrice);
    const buyQty = Math.min(qty, spaceLeft, maxAffordable);
    if (spaceLeft <= 0) {
      bus.emit('log:message', { message: '倉庫已滿，無法再購入物資！', category: 'alert' });
      return false;
    }
    if (buyQty <= 0) {
      bus.emit('log:message', { message: `金幣不足以購買「${RESOURCES[res].name}」`, category: 'alert' });
      return false;
    }
    const cost = buyQty * quote.buyPrice;
    state.resources.gold -= cost;
    state.resources[res] = (state.resources[res] ?? 0) + buyQty;
    state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + cost;
    bus.emit('sound:play', 'coin');
    bus.emit('log:message', {
      message: `🐎 商站購入 ${buyQty} 份「${RESOURCES[res].name}」花費 ${cost} 金幣`,
      category: 'economy',
    });
    bus.emit('hud:update');
    return true;
  }
}

export function setAutoTradeRule(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  rule: AutoTradeRule | null
): void {
  state.trade ??= createDefaultTradeState(state.day);
  if (!rule || (!rule.sellAbove && !rule.buyBelow)) {
    delete state.trade.rules[res];
  } else {
    state.trade.rules[res] = {
      sellAbove: rule.sellAbove && rule.sellAbove > 0 ? Math.round(rule.sellAbove) : undefined,
      buyBelow: rule.buyBelow && rule.buyBelow > 0 ? Math.round(rule.buyBelow) : undefined,
    };
  }
  bus.emit('hud:update');
}

export function tickTradeDaily(state: GameState, bus: EventBus): void {
  state.trade ??= createDefaultTradeState(state.day);
  state.trade.dailyUnitsUsed = 0;

  if (state.day - state.trade.lastRefreshDay >= 2) {
    refreshCaravanOffers(state);
  }

  const stats = getTradingPostStats(state);
  if (stats.mannedCount <= 0 || stats.dailyQuota <= 0) return;

  let remainingQuota = stats.dailyQuota;
  let soldGold = 0;
  let boughtGold = 0;

  for (const res of RESOURCE_LIST) {
    if (remainingQuota <= 0 || RESOURCES[res].nonWarehouse) continue;
    const rule = state.trade.rules[res];
    if (!rule) continue;

    const quote = getTradeQuote(state, res);
    const cur = state.resources[res] ?? 0;

    if (rule.sellAbove !== undefined && cur > rule.sellAbove) {
      const qty = Math.min(remainingQuota, cur - rule.sellAbove);
      if (qty > 0) {
        const earned = qty * quote.sellPrice;
        state.resources[res] -= qty;
        state.resources.gold += earned;
        soldGold += earned;
        remainingQuota -= qty;
        state.trade.dailyUnitsUsed += qty;
        state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + earned;
      }
    } else if (rule.buyBelow !== undefined && cur < rule.buyBelow && remainingQuota > 0) {
      const space = Math.max(0, getWarehouseCapacity(state) - getTotalStoredResources(state));
      const maxAfford = Math.floor(state.resources.gold / quote.buyPrice);
      const qty = Math.min(remainingQuota, rule.buyBelow - cur, space, maxAfford);
      if (qty > 0) {
        const spent = qty * quote.buyPrice;
        state.resources.gold -= spent;
        state.resources[res] = cur + qty;
        boughtGold += spent;
        remainingQuota -= qty;
        state.trade.dailyUnitsUsed += qty;
        state.economy.totalTradeGold = (state.economy.totalTradeGold ?? 0) + spent;
      }
    }
  }

  if (soldGold > 0 || boughtGold > 0) {
    bus.emit('log:message', {
      message: `🐎 馬車驛站自動貿易結算：售出 +${soldGold}💰 / 採購 -${boughtGold}💰`,
      category: 'economy',
    });
  }
}
