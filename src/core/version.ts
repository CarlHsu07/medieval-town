export const APP_VERSION = '3.6.1';

export const APP_RELEASE_HIGHLIGHTS = [
  '🚀 大圖（128–160 格）效能與記憶體大躍進：新增道路與森林地塊快取（消除每 tick 全圖 25,600 格掃描）、單趟民心統計、10-tick 民心目標節流與 `SimIndex` 單幀複用；`TerrainCache` 改用整數鍵、導入 `36` 塊 LRU 上限並針對 `≥128` 格地圖關閉雙畫布跨季漸層，大幅降低大圖行動端記憶體峰值。',
  '📦 PWA 主包深度瘦身：將貿易（`TradeModal`）、城防（`DefenseModal`）、存檔（`SaveModal`）與建築總覽（`BuildCatalogModal`）升級為動態按需載入，大幅縮小首屏主執行檔並維持單檔離線版 `playable.html` 完整相容。',
  '🛡️ 資安與雲端同步併發加固：修復設定面板 Google 顯示名稱跳脫並強化檢視窗／人力／熱點防禦；`LocalStore` 與 `SaveManager` 補齊 IndexedDB 寫入一致性、清除存檔全槽位鎖定、15 秒雲端中繼資料快取與單次批次列刷新（消除每次存檔 6 倍重複查詢），`CloudSync` 改為非阻塞登入刷新並修復 PWA 更新重載競態。',
  '🧹 架構零循環與零 `any`：徹底打破 `EconomyMorale ⇄ EconomyWeatherAndTax` 唯一循環相依、消除 `EventBus` 最後一處 `<any>`、統一共用 `MinHeap` 與 `FOOD_EAT_ORDER`／`absorbSelfUpgradeMaterials` 單一來源，全專案達 `0` 循環、`0` `any` 與 `106/106` 無頭測試穩定全過。',
];
