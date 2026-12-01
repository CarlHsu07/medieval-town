# 開發端更新紀錄 (CHANGELOG)

## v1.1.0 (Phase 1.5 — 行動端 UX 與工程化強化)
- **Architecture**: 新增 `src/core/MessageLog.ts`、`src/audio/SoundSynth.ts`、`tests/simulation.test.ts`。
- **UX**: 移除浮動 Toast，改採固定單行訊息列 `#msg-bar` + 歷史日誌彈窗（支援分類與座標跳轉）；次要選項統一收納於 `⚙️` 設定彈窗。
- **Performance**: `GameLoop` 與 `IsoRenderer` 新增省電模式（`1× DPR`、`30fps` 節流、停用粒子）；常態支援最高 `3× DPR`。
- **Safety**: `EconomySystem` 觸發 `alert:critical` 時自動將倍速降回 `1×`。
- **Deploy/PWA**: 加入 `public/manifest.webmanifest`、`public/sw.js`、`vercel.json` 與 `build:single` 雙模式建置。

## v1.0.0 (Phase 1 — MVP 初版)
- 建立 `Vite + TypeScript + Canvas 2D` 等角城鎮經營核心與雙閉環物流產線。
- 實作多欄位 `localStorage` 存檔與 JSON 匯出/匯入。
