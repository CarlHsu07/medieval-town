import { GameState } from '../core/types';
import { EventBus } from '../core/EventBus';
import { getResourceStoragePool, RESOURCES, RESOURCE_LIST } from './ResourceDef';
import { addGoldCapped, canBatchFitStoragePools } from './BuildingSystem';
import { ensureTradeState, getAvailableSellStock, getTradingPostStats, deductStagedFromTradingPosts, spawnVisitingCaravans, finalizeMerchantDepartureIfReady } from './trade/TradeCaravanCore';
import { resolveArrivedExpeditions, tryDispatchAutoExpeditions } from './trade/TradeExpeditions';

export * from './trade/TradeCaravanCore';
export * from './trade/TradeAutoRules';
export * from './trade/TradeExpeditions';
export * from './trade/TradeDockHelpers';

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

    // Auto-buy: buys from active merchant offers when stock < buyBelow (respecting storage pool rules)
    if (rule.buyBelow !== undefined && remainingQuota > 0) {
      for (const merchant of merchants) {
        if (merchant.awaitingDeparture || remainingQuota <= 0) continue;
        const cur = state.resources[res] ?? 0;
        if (cur >= rule.buyBelow) break;
        const offer = merchant.selling.find((s) => s.resource === res);
        if (!offer || offer.stock <= 0) continue;

        const fit = canBatchFitStoragePools(state);
        const targetPool = getResourceStoragePool(res);
        const space =
          targetPool === 'general'
            ? Math.max(0, fit.generalFreeAfter)
            : Math.max(0, fit.poolFreeAfter[targetPool] + Math.max(0, fit.generalFreeAfter));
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
