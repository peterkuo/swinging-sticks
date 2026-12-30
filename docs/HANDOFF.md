# swinging-sticks 接手紀錄

## 當下狀態摘要（`v002` · 實景桌面光學背景匯入、拉絲銀鋁與霧黑底座色溫反射、透明承影桌面與構圖鎖定升級完成）

- **版本與定位**：`v002`（全螢幕實物質感解壓小物系列：**雙棒擺｜Swinging Sticks**，極簡 A 字折角拉絲銀鋁星架＋霧黑緞面微倒影底座＋偏心 T 字雙鋁棒動能雕塑；於 `v001` 評審團 2.1 終審 `96/100` 基礎上，依 `R230` 已核准 `real-backdrop.js` 母版升級支援實景照片背景匯入、光學反射承影融合與借位構圖鎖定）。
- **評審團 2.1 審查與 R225 / R227 r2 逐項處置紀錄**：
  - 初審總分 **93 / 100**（實物擬真度 **94 / 100**，**0 P0 / 0 P1** / 4 P2 / 1 P3）。
  - 已於 `v001` 全數精修落實 5 項細節（`SS-01` 霧黑底座 `mapPlinth` 採 `0.0035` CNC 微倒角、底平面截齊 `Y = -0.35` 並升至 48 步消除左右底角微缺口；`SS-02` `#nudgeBtn` 與 `#calmBtn` 點擊後自動關閉彈窗進入沉浸舞台並確保靜止即停 `rAF`；`SS-03` `render2DFallback` 修正為先繪霧黑底座再繪支架銀管；`SS-04` `#share` 模態內 `textarea` 複製備援掛載至 `dialog` 並還原焦點 `R259`、`.dialog-head` 設為 `sticky` `R094`、將 `#language` 與 `#share` 上移至 `.guide-box` 前確保雙端彈窗首屏完整可見；`SS-05` 補上支架分支焊道夾縫微 AO 與 `<canvas aria-describedby="srStageDesc">`）。
  - **R227 r2 增量複驗終審分數（`v001`）**：現況體質總分 **`96 / 100`**｜實物擬真度與參考原圖對照獨立分 **`98 / 100`**｜**零 P0 / 零 P1 / 零 P2 / 零 P3**｜`SS-01`～`SS-05` **5 / 5 全數 PASS**。
  - **`v002` 實景背景光學融合評審團 2.1 終審（R230）**：現況體質總分 **`96 / 100`**｜實景光學融合獨立分 **`97 / 100`**｜**零 P0 / 零 P1 / 零 P2**（准予放行出廠）。
- **核心矩陣與知識宣告**：
  - 唯一測試範圍設定見 [核心任務與設備適用矩陣](../tools/test-profile.json)（`status: "confirmed"`，`checkedVersion: "v002"`）。
  - 專案四層知識庫見 [知識庫](KNOWLEDGE.md)，已依 `R223` 登記 `knowledge-links`（關聯 `docs/KNOWLEDGE-SENSOR-INSTRUMENT.md` 與 `newton-cradle` 設計參考）。
  - 產品原創理念與公關交接見 [PRODUCT-STORY.md](PRODUCT-STORY.md)。
- **公開目錄 1 行介紹草稿**：
  - 繁中：`極簡拉絲銀鋁雙轉子動能雕塑，支援底座電磁續航永動展示、純慣性停擺與隨手抓撥解壓。`
  - English: `Minimalist brushed-aluminium double-rotor kinetic sculpture with perpetual electromagnetic drive, pure inertia decay, and direct touch play.`

## 實物對照與技術架構重點

1. **解析圓柱＋斜切平面光線追蹤（WebGL 2 ＋ Canvas 2D 保底）**：
   - **A 字折角星形拉絲銀鋁支架（`Z = -0.105`）**：兩根底部斜撐自霧黑底座頂面 `(±0.715, 0.0)` 斜上匯聚至中央 `X = 0` 對稱斜切頂點 `(0, 0.395)`，兩根陡升主腿自 `(±0.430, 0.1574)` 斜上匯聚至 `X = 0` 斜切星尖 `(0, 1.604)`（自然露出於主樞軸 `Y = 1.475` 上方，100% 零步進破洞）。
   - **霧黑微倒角長方底座（`Y ∈ [-0.35, 0.0]`）**：頂面與四條垂直側稜具 `0.0035` 精密 CNC 微倒角、底面齊貼桌面零缺口，頂面採連續解析圓錐—線段緞面微反射（Satin Cone-Tube Reflection），忠實映出兩根銀白斜管柔和倒影與深邃接觸環境光遮蔽；桌面與底座陰影均採解析 2D 圓角矩形與高度展開線段半影。
   - **偏心 T 字雙鋁棒與三層防穿模**：主長棒（`Z = 0.0`，長尾 `1.415`、短頭 `0.525`）與副短棒（`Z = +0.095`，長端 `0.855`、短端 `0.715`，樞接於主棒短頭 `0.505` 處）全程 360° 零碰撞且與底座頂面維持安全空氣淨空。
2. **雙轉子拉格朗日 RK4 物理與硬體生命週期（`R188` / `R194`）**：
   - 預設開啟「底座電磁續航（永動展示）」，於長尾掠過底座感應區且總機械能低於目標巡航區間時平滑補能；可一鍵切為「純慣性」自然減速停擺（靜止後自動停 `rAF` 並 `suspend()` 音訊與釋放 Wake Lock）。
   - `visibilitychange` 與 `pagehide` 雙事件完整釋放 `requestAnimationFrame`、Web Audio 與 Screen Wake Lock；不支援 Wake Lock 時僅於首次互動低調 Toast 提示一次。

## 自動化驗證與雙端模擬實測

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/state-test.mjs
node ../webapp-kit/tools/test-profile.mjs . --require-confirmed
node ../webapp-kit/tools/stability-lint.mjs . --strict
node ../webapp-kit/tools/stability-smoke.mjs .
```

- **硬防線結果**：`verify.mjs` 20/20 通過（含 `./real-backdrop.js` 離線快取與 18 語說明同步）、`state-test.mjs` 4 大物理不變量全過（無阻尼 20s 能量誤差 `< 1e-7%`、純慣性單調收斂靜止、電磁續航 120s 穩定巡航零發散、50 輪隨機抓甩與背景時間跳躍零 `NaN`/`Infinity`）、`test-profile.mjs --require-confirmed`（`v002`）通過、`stability-lint.mjs --strict` 0 error / 0 warning、`stability-smoke.mjs` 8/8 關通過、`verify-backdrop-shots.mjs swinging-sticks` 雙端實景反射承影與構圖借位抓棒全數通過。
- **模擬截圖驗證（無頭 Chrome WebGL 2 隔離 Context）**：已實拍核對桌機 `1280×800`（首屏、經典斜 T 字構圖、動態交錯、`?` 彈窗）、手機直向 `390×844`（首屏、沉浸抓棒、阿拉伯文 `ar` RTL 彈窗）、手機橫向 `844×390` 與 `file://` 離線單檔 `offline.html`。
- **待實機補驗與發布狀態**：iOS / Android 實機實體靜音鍵與省電模式 Wake Lock 表現可於上架後日常巡檢確認；本案為新 App 首發（尚無遠端倉），完成獨立評審團 2.1 驗收與本機提交後，交由「GH 發布員」單線建倉、啟用 Pages 與同步公開目錄。
