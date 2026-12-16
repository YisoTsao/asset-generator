# 給本機 Claude 的 Prompt：實作 Three.js 地圖編輯器

把 asset-generator 資料夾放進你的工作目錄，開 Claude Code / Cowork，貼上下面整段。

---

你是我本機的開發夥伴。請實作 Three.js 地圖編輯器 + 參數化資產平台，
規格在 asset-generator/docs/THREEJS_MAP_EDITOR_SPEC.md，先完整讀完再動手。
Python 版參數管線在 asset-generator/（assetgen.py、mapgen.py、examples/），
參數定義和驗證閘門以它為準，移植到 TypeScript，不要重新發明。

工作方式：
1. 依規格 §10 里程碑 M0→M6 依序做，一次只做一個里程碑。
2. 每個里程碑完成後：跑測試、啟動 dev server、截圖給我看、寫一段驗收報告，
   等我確認再進下一段。不要一次全做完才回報。
3. 技術棧照規格 §2（Vite + TypeScript + React + Zustand + Three.js + Tailwind），
   不要擅自更換；要換先說明理由等我同意。

鐵律（規格 §3，違反就重做）：
- 場景每個物件 = 一份 params，幾何永遠由 params 重新生成，不直接改 mesh。
- 同 seed + 同 params = 同幾何；隨機只能用 seeded RNG。
- 參數面板由 schema 自動生成；新增參數只改 schema + generator。
- 零件命名且分件；材質用 palette key。
- 風格預設 = 色票 + 形體參數包，不是只換色。

驗收標準照規格 §10 每段寫的數字與流程，不准自己放寬。
遇到規格沒寫清楚的地方，停下來問我，不要猜。
不要 git commit / push，除非我叫你。

存檔格式先讀規格 §4.2 的警告框：原型下載是 version:1、不是 v2。金標準範例在
`examples/starter-map.json`，驗證用 `python3 tools/map_v2.py validate <檔案>`，M5 必須 PASS。
