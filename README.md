# ASSET_GENERATOR - 通用 3D 資產生產器

## 造景室

[開啟線上編輯器](https://yisotsao.github.io/asset-generator/site/) · [開啟原型與世界畫筆](https://yisotsao.github.io/asset-generator/editor/prototype.html)

在「資產工作區」套用風格預設，或進入「地圖生成」編輯場景。按 1、2、3 切換俯視、斜視與自由視角，點小地圖定位。漫遊與飛行以 WASD 移動、拖曳轉向、Shift 加速，飛行時按 Q／E 降低或升高，Esc 回到編輯視角。預覽無碰撞。用「檔案與匯出」保存 map.json v2，外部 GLB 需另外保留。

使用 Node.js 22.22 或相容版本。執行 `npm ci` 後以 `npm run dev -- --port 5186 --strictPort` 啟動。另開終端執行 `npm test` 和 `npm run e2e`，瀏覽器測試使用本機 Chrome。Apple Silicon 可用 `METAL_TEST=1 npm run e2e` 測試 Metal。

Vite 以 `editor/entry.html` 作為編輯器入口。`npm run build` 產出本機 `dist/`。GitHub Pages 從 main 根目錄發布，根頁導向 `site/`。更新正式版時執行 `npm run pages` 並提交整個 `site/` 和原始碼。

## Python 資產管線

不是某個遊戲的專用工具。目標：一套參數化生產線，輸入參數（或文字/參考圖由 Claude 轉成參數），
輸出可直接進遊戲引擎的 3D 資產：GLB + 預覽圖 + 驗證報告，之後接 Blender 後製與 Unity/Unreal 匯入。

```
文字描述 / 參考圖 / 參數面板
        │  Claude 把需求轉成參數 JSON（設計層）
        ▼
params.json ──► assetgen.py ──► model.sculta ──► Sculta strict 建模
        （形體/風格/隨機seed/預算）                    │
                                                      ▼
                              model.glb + preview + report.json（驗證閘門）
                                                      │
                              Blender 後製（LOD/FBX/骨架）→ Unity / Unreal / Godot
```

## 目前能產的類別（v0.2 原型，已實跑驗證）

| 類別 | 子類型 | 範例 | 結果 |
|---|---|---|---|
| building 建築 | gable/hip/flat 屋頂、樓層、窗格、門、煙囪 | house | PASS 72 tris |
| flora 花草 | tree / crystal / mushroom / grass | tree, crystal | PASS 568 / 248 tris |
| prop 道具 | crate / barrel / lamp / rock | barrel, lamp | PASS 572 / 184 tris |
| vehicle 載具 | 車身、座艙、輪、燈、尾翼 | car | PASS 224 tris |

每個類別都吃參數 JSON，`seed` 決定隨機變體：同 seed 同結果，換 seed 出新造型。
`--variants N` 一次產 N 個 seed 變體，做資產包批次生產。

```bash
python3 assetgen.py generate examples/house.json
python3 assetgen.py generate examples/tree.json --variants 10
python3 assetgen.py categories
```

## 參數系統（四層）

1. **形體**：width/depth/floors/roof_type、height/stem_count/canopy_r、length/wheel_r...
2. **風格**：palette（hex 色票 + emissive/metallic/roughness）、segment 密度
3. **隨機**：seed + 各類 jitter（亮窗比例、樹冠位置、水晶傾斜...）
4. **預算**：budget.tris_max / materials_max，超了閘門 FAIL，不默默放行

## 驗證閘門（每個資產自動跑）

- Sculta strict：所有零件封閉、無非流形邊、無破面（WT=ok NM=0 B=0）
- 面數 ≤ budget、材質槽 ≤ budget、最低點落地 z≈0
- report.json 記錄 tris/零件/尺寸/hash/seed，可重現、可追溯

## 地圖產生器（mapgen.py，已實跑驗證）

```bash
python3 mapgen.py examples/map.json --variants 3
```

參數：map_size/grid、height_amplitude、hill_count、cliff_border、symmetry
（rotational_180/mirror/none）、river_width/meander、ford_count/width、spawn_inset/flat_radius、
resource_node_count/neutral/per_node、scatter 密度（tree/rock/crystal）與 clear_radius、
min_path_width、palette、budget。
產出：`map.json`（高度圖、河流路徑、淺灘、出生點、資源點、散佈放置清單含資產類別/seed/縮放/旋轉、障礙格）、
`preview.png` 俯視圖、`terrain.obj`（vertex color 地形 mesh）、`report.json`。
閘門：可重現 hash、對稱誤差、出生點連通、最寬路徑淨寬、資源可達、出生區平坦、地形/散佈預算。
實測 3 seed 全 PASS：240×240、地形 18,432 tris、散佈 508、資源 8、路徑淨寬 20m、對稱誤差 0。
散佈清單直接引用本生產器的 flora/prop 類別，引擎端依清單 instancing 放置。
未做：Unity/Unreal 建圖腳本（讀 map.json 建場景），等預覽圖確認後再加。

## 世界配方（editor/prototype.html，一鍵生成城鎮／山林）

右側「世界」分頁，三張配方卡＋「給我驚喜」。配方是一串 seeded 步驟（地形 → 水系 → 道路 → 聚落 → 野外），
產出的仍是一般地圖資料（地形參數、雕刻層、地表繪製、道路折線、生態參數、物件清單），可點選編輯、復原、存 map.json、匯出 GLB；同配方＋同 seed 結果相同。

| 配方 | 內容 |
|---|---|
| 城牆城鎮 | 放射狀幹道＋環狀街道＋巷道；街廓細分（道路圍出的區域 flood-fill 成街廓 → 太深先切成背對背兩排 → 再依臨街面寬切成一戶一戶）；每塊臨街地塊一棟建築、對齊地塊並面朝街道，後院放樹／雜物／圍籬，不臨街的內側地塊當庭院綠地；依離中心距離分區（市中心較高較密）；城牆段＋城門＋角樓；城外農田與森林；河流避開市中心，過河自動架橋 |
| 山林 | 新地形 `alpine`（低頻 domain-warp 稜線）；河流用最低成本路徑沿山谷流；依海拔分布闊葉林／針葉林／林線、陡坡落石；山徑用坡度成本自然形成之字形，從營地山屋爬到山頂瞭望塔 |
| 山谷小鎮 | 盆地＋整平的鎮中心台地，河流穿鎮而過，山坡茂密森林 |

底層新增：道路是貼地 mesh（不受 65×65 繪製格解析度限制）、`biome` 生態散佈（地圖分頁也能對任意地圖開啟）、
新物件「城牆」「城門」、雕刻／繪製格可升到 129×129。

### 用一句話生成世界

世界分頁最上方的輸入框，例如「霧中的山城，有瀑布」：

- **有 Anthropic API 金鑰**：Claude 用強制 tool use（`build_world`）把描述轉成配方參數：配方、大小、密度、森林、林線、地形起伏、河流、城牆、侵蝕、色票、時段、霧、天氣、瀑布數。
  金鑰只從瀏覽器直接送到 `api.anthropic.com`（`anthropic-dangerous-direct-browser-access`）；勾選「記住金鑰」才會存進這個瀏覽器的 localStorage。
- **沒有金鑰或呼叫失敗**：自動改用離線關鍵字解析（霧、雪、秋、沙漠、黃昏、山城、瀑布、沒有城牆……）。

Claude 只決定參數，世界本身仍由程序化配方生成，而且 seed 取自描述文字，所以同一句話會得到同一個世界。

**瀑布**（新物件，也是配方步驟）：在離建築與道路夠遠的陡坡找落差，依序雕出崖頂缺口、垂直落差、水潭與峽谷，
再用最低成本路徑讓溪流一路往低處流進河湖（溪流是新的道路種類 `stream`，顏色跟著色票）。
水幕是捲動貼圖動畫，水潭、泡沫與岩石仍走零件合批渲染。

### 合批渲染（零件 InstancedMesh）

每個物件的零件（方塊、圓柱、圓錐、球、多面體、山牆屋頂）都是共用單位幾何的一個 instance，用矩陣縮放、顏色放 instanceColor；
整張地圖每種（零件形狀 × 材質類別）只有一個 InstancedMesh。有動畫的人物骨架保留做運算但不繪製，肢體每幀寫回 instance 矩陣。
物件紀錄（參數、位置）不變，所以選取、編輯、復原、存檔、GLB 匯出（含每個 instance 顏色）都照常。地圖分頁「編輯與效能」可開關比較。

| 場景 | 關閉 | 開啟 |
|---|---|---|
| 城牆城鎮 150 m（169 物件） | 2,329 draw calls | 129 |
| 城牆城鎮 220 m（333 物件、4,951 零件） | 4,390 draw calls | 183 |

### 水力侵蝕

模擬雨滴從坡上往下流：陡處帶走泥沙、流速變慢時沉積，雨滴到水邊會把泥沙堆成沖積扇。效果是稜線變銳利、沖蝕溝變深、谷底變平。
結果寫進雕刻層，所以會存檔、可復原，也能再用筆刷修改。
防呆規則：每格最多挖低 2.5 m、堆高 1.8 m，不會挖到水位以下（不會憑空多出湖），相同 seed 結果相同。
山林與山谷小鎮配方預設開啟（世界分頁可選關閉／輕微／標準／強烈），地圖分頁「水力侵蝕一次」可套用到任何地圖。

### GLB 匯出

- 「匯出 GLB」：每個 instance 攤平成獨立節點，任何 viewer 都能開。
- 「匯出 GLB（GPU 實例化，引擎用）」：同形狀同顏色的 instance 合併成一個節點，transform 寫在 `EXT_mesh_gpu_instancing`。
  預設城鎮從 10.17 MB 降到 4.10 MB；兩種格式都通過 Khronos glTF Validator（0 錯誤、0 警告）。
  Blender、Unity glTFast、Godot 都支援這個 extension；不支援的 viewer 只會在原點顯示一份。

## 路線圖（依價值排序）

1. **更多類別**：furniture（桌椅櫃）、weapon（劍槍盾）、character/creature（身體比例參數+分件，骨架在 Blender）、modular kit（牆/地板/門窗模組拼建築）
2. **風格預設**：low-poly / stylized / sci-fi / medieval / cyberpunk 色票與比例包，一鍵換風格
3. **參數面板 UI**：滑桿即時預覽（params schema 自動生成 UI），不用手改 JSON
4. **文字/圖片入口**：文字 → 世界已完成（見上）；單一資產的文字／參考圖 → params.json 仍待做
5. **引擎匯出**：Blender headless 產 FBX LOD0/LOD1 + 碰撞體，Unity/Unreal/Godot 匯入腳本與 Prefab
6. **資產庫**：產出自動編目（類別/風格/tris/縮圖），可搜尋、可批次重跑

## 誠實限制

- 現在是 stylized low-poly 程序化建模，剪影和比例可控，但不是雕刻級細節；
  角色臉部、有機生物細節需要 Blender 修整或 AI 生成當底再清理。
- Sculta 是 GPL-3.0：當外部工具產 GLB 沒問題；嵌入產品散布需確認授權。
- 材質目前是純色 PBR 參數（color/roughness/metallic/emissive），貼圖生成是後續階段。
