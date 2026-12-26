import { AutoTradeRule, GameState, ResourceType, TradeCart } from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { RESOURCES } from '../ResourceDef';
import { addGoldCapped } from '../BuildingSystem';
import {
  ensureTradeState,
  executeTradeCart,
  finalizeMerchantDepartureIfReady,
} from './TradeCaravanCore';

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
