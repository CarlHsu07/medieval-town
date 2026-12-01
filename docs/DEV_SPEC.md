# 開發技術規格書 (DEV_SPEC) — 中世紀小鎮 (Medieval Town)

## 1. 技術架構
- **建置與語言**：Vite 5 + TypeScript 5（嚴格模式），支援標準靜態網頁 / PWA 部署（`npm run build`）與單檔便攜 HTML（`npm run build:single`），零外部 CDN 依賴。
- **核心與 UI 分離**：
  - `src/core/`、`src/world/`、`src/simulation/` 與 `src/storage/` 為純邏輯模組，不依賴 DOM，支援 `npm test` (`node --test`) 直接驗證。
  - `src/render/` 採用原生 HTML5 Canvas 2D + 離屏地形快取（`TerrainCache`），常態最高支援 `3× DPR`，省電模式降為 `1× DPR` / `30fps` 節流與關閉粒子。
  - `src/audio/SoundSynth.ts` 採用原生 Web Audio API 即時合成，預設靜音，零外部音檔。

## 2. 等角視角與 Z-Sorting
- 邏輯格 `TILE_W = 64`、`TILE_H = 32`（2:1 等角菱形）。
- 動態物件層（森林、多格建築、插值移動小人）採用矩形佔地比較（`a.maxX <= b.minX || a.maxY <= b.minY`）輔以深度鍵排序，消除 2×2 建築遮擋穿幫。

## 3. 物流預留制與防卡死
- `LogisticsManager` 針對來源輸出槽 (`reservedOut`) 與目標輸入槽 (`reservedIn`) 實施預留鎖定。
- 建築拆除或尋路失敗時，`cancelTownieJob` 必定釋放預留額度並安全歸還攜帶物資至全域倉庫。
- 不可達目標標記 5 秒冷卻，防止 A* 空轉。

## 4. 行動端 UX 與驗收標準（390×844）
- 禁止浮動 Toast 遮擋畫布；所有通知統一進入固定單行訊息列（`#msg-bar`），點擊開啟歷史城鎮日誌（可分類篩選與點擊跳轉座標）。
- 次要開關（省電、音效與鎖定式音量滑桿、說明書、玩家更新紀錄、重開）統一收納於 `⚙️` 設定彈窗。
- 觸發 `alert:critical`（斷糧或民心 < 30%）時，若倍速 > 1× 自動降回 1×。
