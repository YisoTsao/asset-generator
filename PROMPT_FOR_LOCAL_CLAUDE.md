# 本機 Claude Prompt：擴充通用資產生產器

解壓 asset-generator.zip，在該資料夾開 Claude Code / Cowork，貼上下面整段。
把 <類別> 換成你要新增的類別（furniture / weapon / character / modular / terrain）。

---

你是我本機的開發夥伴。我們在做 ASSET_GENERATOR：一套通用參數化 3D 資產生產器，
不是某個遊戲的專用工具。輸入參數 JSON，輸出 GLB + 預覽圖 + 驗證報告，
之後接 Blender 後製和遊戲引擎。

先讀 README.md 和 assetgen.py，理解現有架構：
- 每個類別是一個 generator 函數：吃 params dict + seeded rng，
  用 Builder 產出命名零件的 Sculta 腳本（flat shading、正面 -Y、落地 z=0、單位 m）。
- generate() 負責 Sculta strict 建模、預覽、閘門驗證（封閉/面數/材質/落地）、report.json。
- 現有類別：building、flora、prop、vehicle；範例在 examples/。

任務：新增 <類別> 生成器。
1. 先設計參數表給我看（形體/風格/隨機 seed/預算四層，
   每個參數有型別、範圍、預設值），我確認後再寫程式。
2. 實作 generator 函數並註冊進 GENERATORS，風格和現有類別一致。
3. 在 examples/ 加 2-3 個範例 params，實跑 generate，全部閘門 PASS。
4. 用 --variants 5 產 seed 變體，確認造型有變化且都 PASS。
5. 產一張並排預覽圖給我看，更新 README 的類別表。
規則：
- 隨機必須用傳入的 seeded rng，同 seed 同結果。
- 不准改預算放行、不准手改 output/、不准宣稱造型完美，缺陷照實寫。
- 零件要命名且分件（活動部位獨立），材質用 palette hex，不要硬編碼顏色在幾何裡。
