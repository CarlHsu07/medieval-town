export const APP_VERSION = '3.3.0';

export const APP_RELEASE_HIGHLIGHTS = [
  '🧹 全專案零 any 型別斷言與嚴格型別防護：徹底清除 src/ 與 tests/ 剩餘 9 處 any 轉型（涵蓋 SoundSynth、FirebaseConfig、LocalStore、CloudSync、SaveModal、HudController、BuildingSystem 與礦脈查詢），並對登入失敗訊息補齊 escapeHtml 防護。',
  '🏗️ Phase 3B 核心模擬層全面模組化重構：將 BuildingSystem（1,903 行）、TradeSystem（1,434 行）、EconomySystem（1,301 行）拆解為 building/、trade/、economy/ 領域子模組，原檔保留 Re-export Barrel，維持 100% 舊存檔與外部 API 相容。',
  '⚡ SimIndex O(1) 查詢完整貫通：補齊 TownieTasks 各分支與工地支援對 freeCarriers 及 tryDispatchHaulWithFallback 的索引下傳，進一步降低多人口城鎮每 tick 計算開銷。',
  '📦 Phase 4 PWA 分包與按需載入：將 Firebase Firestore/Core 與精靈貼圖拆分為獨立快取 chunk，並將遊戲百科手冊（ManualModal）改為開啟時動態載入，主應用體積大幅縮小超過 60%，同時完整保留 dist-single 單檔離線版！',
];
