# swinging-sticks 專案規則

R232 開工及發布前讀 [產品原創理念](docs/PRODUCT-STORY.md)。主動保留可公開的創作者用語、動機與取捨。私人原話不入庫，交付依同層 webapp-kit/docs/PRODUCT-STORY.md 辦理。

開工先核對 [任務與裝置設定](tools/test-profile.json)、真人定案及領域原則。由 `node ../webapp-kit/tools/test-profile.mjs .` 產生摘要，獨立初審以 `--packet` 提供中性依據。依 R219、R220 記錄主力、次要、待實機、待判定與不適用原因，真實故障仍列。

此為獨立的 GitHub Pages Web App。先讀全域指示指定的共用庫，或相鄰的 ../webapp-kit/NEW-APP-PLAYBOOK.md 與共用章節。無法存取時，讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案的具體例外優先。用繁體中文溝通。

- 每次施工先按固定順序查本專案的 `AGENTS.md`、`README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`（**必先完整讀完第一層「願景／憲法／真人定案」與第二層「給人看的技術真相」，絕不擅改真人定案與憲法**）、`docs/RIGHTS.md` 和 Git 工作區；預設嚴格隔離不讀其他專案。
- 修改後依序執行 `node tools/prepare-preview.mjs`、`node --test tools/verify.mjs`、`node tools/state-test.mjs`、`node ../webapp-kit/tools/test-profile.mjs . --require-confirmed`、`node ../webapp-kit/tools/stability-lint.mjs . --strict` 與 `node ../webapp-kit/tools/stability-smoke.mjs .` 確認全綠。

## 本專案特有需求

- **視覺與幾何憲法**：嚴格忠於實物雙棒擺動能雕塑——A 字折角拉絲銀鋁圓管星架（含頂端尖角微露與中段折角對稱斜切）、霧黑微倒角長方底座（頂面具斜管柔和緞面微倒影）、無外露螺母與無鏤空方孔的偏心 T 字平頭微倒角雙圓鋁棒（分居三層 Z 軸確保 360° 零碰撞穿模且不擦撞底座）。
- **物理與硬體守則**：保留「底座電磁續航（永動展示）」與「純慣性（自然減速停擺，靜止自動停 `rAF` 零耗電）」雙模式；`visibilitychange` 與 `pagehide` 必完整釋放動畫迴圈、Web Audio 與 Screen Wake Lock（`R188` / `R194`）。
