# ASSET GENERATOR — 技術規範與實作指令（給 GPT Astra 6.3）

版本：v2.0（2026-12-17）
用途：把這份文件整份交給實作 AI（GPT Astra 6.3 或同級 coding agent），要求它照規格做出可運行的產品，而不是只給範例程式或截圖。
產品一句話：**參數化 3D 資產 + 地圖生成編輯器**——在瀏覽器裡用筆刷畫地形、森林、道路與村莊，調整參數即時改變建築/花草/道具/載具/人物，存成 map.json，匯出 GLB 給遊戲引擎使用；另有一條獨立的 Python + Sculta 批次資產管線。

---

## 0. 給實作 AI 的總指令（先讀這段）

你是一名資深前端/3D 工具工程師。請依本規格從零實作 ASSET GENERATOR，規則如下：

1. **照里程碑依序做**（第 12 節 M0→M7），每段通過驗收才進下一段；不要一次寫完所有功能再回報。
2. **參數是唯一真相**：場景中每個物件 = 一份 params JSON，幾何永遠由 params 重新生成，不直接改 mesh。
3. **確定性**：同 seed + 同 params 必須產生完全相同的幾何與布局；隨機只能用 seeded RNG（mulberry32 或同等），禁止 Math.random() 進入生成路徑。
4. **不要發明規格外功能**：第 3 節「非目標」列的東西一律不做，也不要在 UI 或文案中暗示已支援。
5. **誠實回報**：每段交付附報告（第 14 節格式）：做了什麼、驗收數字、截圖、哪些沒驗證。測試沒過就說沒過，不要把 FAIL 包裝成 PASS。
6. **技術棧固定**（第 4 節），不要擅自更換框架；需要新增依賴時先說明理由。
7. 介面文字使用繁體中文；程式碼識別字與 JSON 欄位使用英文 camelCase。
8. 所有數值驗收以本規格的數字為準；達不到時回報實際數字與原因，不要偷偷放寬預算。

---

## 1. 產品定義與使用者

使用者：獨立遊戲開發者、關卡設計者、想快速做 Low Poly 場景的創作者。
核心價值：不用建模軟體，用參數 + 筆刷 + seed，在幾分鐘內做出可編輯、可重現、可匯出的 3D 場景與資產。

產品由三個部分組成，邊界必須分清：

| 部分 | 形態 | 說明 |
|---|---|---|
| A. 地圖編輯器（主產品） | 瀏覽器 Web App | Three.js 視口 + 資產庫 + 參數面板 + 筆刷 + 小地圖 + 漫遊預覽 |
| B. 資產生成管線 | Python CLI | params JSON → 分類生成器 → Sculta 腳本 → GLB + 預覽圖 + 檢查報告 |
| C. 遊戲模式（第二階段，可選） | 編輯器內的遊戲模式 | 《世界畫筆》：造物主筆刷 + 村民需求 + 季節災害；M7 才做，不可阻塞 A |

A 與 B 共用同一套參數命名與 seed 語意，但幾何程式各寫一份（瀏覽器即時版 vs 生產精準版），交付報告必須標明每個產出是哪一邊生成的。

## 2. 功能需求總覽（對應產品影片六段）

1. **開場/生成**：空白地圖一鍵生成地形、河流、橋、森林、道路、村莊；換 seed 換一張圖。
2. **參數化資產**：building / flora / prop / vehicle / character 五類，滑桿即時改形體與顏色；seed 變體一鍵產生。
3. **筆刷**：地形筆刷（隆起/凹陷/平滑/整平/梯田/噪聲/地表繪製）、散佈筆刷（樹/松/草/花/岩/水晶/蘑菇/灌木/混合權重/橡皮擦）、道路筆刷。
4. **檢查與效能**：透視/俯視切換、小地圖點擊跳轉、漫遊/飛行預覽、效能面板（FPS/tris/物件數）、畫質檔位切換、同類零件 InstancedMesh 合批。
5. **保存/匯入/匯出**：map.json 下載與重新載入（完整還原）、複製 JSON、截圖 PNG、專案 ZIP、外部 GLB 靜態匯入、選取物件或全場景匯出 GLB（標準版與 GPU 實例化版）。
6. **管線與收尾**：Python 工具以 Sculta 批次產生 GLB + 預覽 + 報告；生成的 GLB 可匯入編輯器場景。

## 3. 非目標（明確不做，UI 與文案不得暗示支援）

- 雲端同步、跨裝置自動保存（保存 = 手動下載 map.json；分頁內快照僅防誤關）
- 多人即時協作
- 骨架編輯、骨骼動畫（人物只有程序化姿勢參數）
- 外部 GLB 的完整貼圖/動畫往返（匯入僅靜態模型；存檔只記檔名，原檔需另外保留）
- 雕刻建模、貼圖繪製、物理模擬
- 尚未推出的引擎專用匯出工具（Unity/Unreal 匯入器是未來項目，v1 只交付標準 GLB）
- 寫實材質與貼圖（v1 是 flat PBR 色塊 + flat shading）

## 4. 技術棧（固定）

| 項目 | 選擇 | 備註 |
|---|---|---|
| 語言 | TypeScript（strict） | 參數 schema 用 TS type + runtime 驗證 |
| 建置 | Vite | `npm run dev` / `npm run build` 產靜態站，可部署 GitHub Pages |
| 3D | Three.js 最新穩定版 | OrbitControls、GLTFLoader、GLTFExporter、InstancedMesh |
| UI | React + Zustand | 狀態單一來源；參數面板由 schema 自動生成 |
| 樣式 | Tailwind CSS | 深色編輯器主題 |
| 測試 | Vitest + Playwright | 確定性測試與 E2E 截圖必寫 |
| 管線 | Python 3.11+ | 分類生成器 + Sculta CLI；無 Sculta 時要有明確錯誤訊息 |
| 後端 | 無 | 存檔 = 下載檔案 + 分頁內快照 |

## 5. 核心架構

```
參數面板 UI ──params JSON──▶ Generator Registry ──THREE.Group(命名零件)──▶ Scene
     ▲                            │                                        │
     └── 選中物件回填 params        ▼                                        ▼
資產庫/風格預設              驗證 Gates（tris/材質/落地/seed）          存檔/匯出
```

鐵律：
1. 每個物件 = 一份 params；幾何由 params 重生，不直接改 mesh。
2. 同 seed + 同 params = 同幾何（確定性）。
3. 參數面板由 schema 生成；新增參數只改 schema + generator，不改 UI。
4. 零件命名且分件（door、roof_0、canopy_3、arm_l…），活動部位獨立；材質用 palette key，不硬編碼顏色。
5. 風格預設 = 色票 + 形體參數包（只換色不算預設，必須同時覆寫 form 參數）。
6. 散佈/筆刷實例進 objects 清單（帶 source 標記），可個別選取轉獨立物件。

## 6. 資料模型

### 6.1 參數 Schema

```ts
interface ParamDef {
  key: string;            // "floors"
  label: string;          // "樓層"
  type: 'number'|'int'|'bool'|'enum'|'color'|'palette';
  min?: number; max?: number; step?: number;
  options?: string[];
  default: unknown;
  layer: 'form'|'style'|'seed'|'budget';
  group: string;          // 面板分組
}
interface CategoryDef {
  id: string;             // "building"
  label: string;
  subtypes: string[];
  params: ParamDef[];
  generate(params, rng): THREE.Group;   // 純函數，零件命名
  budget: { trisMax: number; materialsMax: number };
}
```

### 6.2 地圖存檔 map.json v2（唯一正式格式）

```jsonc
{
  "version": 2,
  "map": { "size": 240, "grid": 121, "seed": 1001, "terrainForm": "hills",
           "heightAmplitude": 8, "river": {"enabled": true, "width": 10, "meander": 0.4},
           "symmetry": "none", "biome": "grassland" },
  "terrain": { "heightmap": [[...]], "surfaceWeights": [[...]],
               "river": {...}, "fords": [...], "spawns": [...],
               "resources": [...], "obstacleGrid": [[...]] },
  "environment": { "timeOfDay": 0.5, "fog": 0.2, "weather": "clear", "shadows": true },
  "objects": [
    { "id": "obj_001", "category": "building", "subtype": "house",
      "source": "manual",               // manual | scatter | brush | village | import
      "params": { "floors": 2, "roofType": "gable", "seed": 42, "palette": {...} },
      "transform": { "x": 40, "y": 60, "z": 1.2, "rotDeg": 30, "scale": 1 } }
  ],
  "imports": [ { "id": "imp_001", "fileName": "barrel.glb" } ]
}
```

規則：
- 座標系：存檔平面 X/Y（公尺）、Z 朝上；Three.js 渲染層轉 Y 朝上，轉換只在渲染層。
- `version` 必備；讀檔做 migration，舊版/壞檔給明確錯誤，不可 crash。
- 散佈與筆刷實例全部進 objects，讀檔後數量與位置必須完全一致。
- 外部 GLB 只記錄 `fileName`，不內嵌檔案；UI 明示「外部 GLB 請另外保留原檔」。
- 注意三種同名檔案不要混淆：mapgen 輸入參數、地形輸出、編輯器存檔 v2。本規格的存檔一律指 v2。

### 6.3 座標與單位
- 1 unit = 1 公尺；物件原點在地面中心，落地 z=地形高度。
- GLB 匯出轉 Y 朝上，在匯出報告註明朝向與單位。

## 7. 生成器類別與參數表（v1 最小集，四層：form/style/seed/budget）

### 7.1 building 建築
form：width 4–16、depth 4–16、floors 1–8、floorHeight 2.6–4、roofType gable/hip/flat、
roofHeight 0–5、roofOverhang 0–1.2、chimney bool、doorWidth 0.9–2、windowCols 1–6、
windowW/H、balcony bool、awning bool
style：palette{wall,roof,trim,door,glass,glassLit}、litWindowRatio 0–1
budget：trisMax 5000、materialsMax 6

### 7.2 flora 花草（tree/pine/crystal/mushroom/grass/bush/flower）
form：height 0.5–9、trunkR、canopyR、canopyBlobs 1–12、branchCount 0–8、
stemCount 1–16、stemR、spreadR、leanDeg 0–30
style：palette{trunk,leaf,leafDark} 或 {crystal,crystalDark,rock}、glowIntensity 0–2
budget：trisMax 2000、materialsMax 4

### 7.3 prop 道具（crate/barrel/lamp/rock/fence/sign）
form：size 0.3–3、height（lamp/fence）、count（fence 段數）
style：palette{wood,metal,glow}
budget：trisMax 1500、materialsMax 4

### 7.4 vehicle 載具
form：length 2.5–7、width 1.4–2.6、bodyHeight、wheelR、cabinRatio、cabinOffset、spoiler bool
style：palette{paint,glass,tire,hub,trim,light,tail}
budget：trisMax 5000、materialsMax 8

### 7.5 character 人物（程序化 Low Poly）
form：height 1.4–2.1、bodyBuild 0.7–1.4、headScale 0.8–1.3、
hairStyle none/short/long/hat/helmet、hairColor、skinTone、
outfitStyle casual/armor/robe/worker、topColor、bottomColor、shoeColor、
pose stand/walk/wave/sit、armAngle、legAngle
零件：head、hair、torso、arm_l/r（upper/fore/hand 分件）、leg_l/r、foot_l/r
budget：trisMax 3000、materialsMax 8
誠實限制：stylized 比例人偶，無臉部細節、無骨骼動畫，pose 是靜態關節角度。

### 7.6 map 地形
form：mapSize 80–400、grid 49–161、heightAmplitude 0–14、hillCount 0–14、
terrainForm plain/hills/mountain/canyon/island/volcano/basin/plateau/dunes、
cliffBorder bool、symmetry rotational_180/mirror/none
river：riverEnabled、riverWidth 4–20、riverMeander 0–1、fordCount 0–4、fordWidth 8–28、bridge bool
gameplay：spawnInset、spawnFlatRadius、resourceNodeCount、neutralNodeCount、minPathWidth
scatter：treeDensity/rockDensity/crystalDensity 0–1、clearRadius
style：biome grassland/desert/snow/alien/volcano（palette + 散佈權重 + 水位一起換）
budget：terrainTrisMax 30000、scatterMax 1500
驗證閘門：對稱誤差、出生連通、最寬路徑淨寬、資源可達、出生平坦、可重現 hash。
閘門結果顯示在狀態列，FAIL 標紅並說明哪一項，但不阻止編輯。

## 8. 編輯器介面與互動

版面：上方工具列（生成/筆刷/存檔/讀檔/匯出/復原重做）、左資產庫、
中央 Three.js 視口、右參數面板、底部狀態列（物件數/總 tris/閘門/FPS）、
右下小地圖、效能面板（可開關）。

互動規格：
- 相機：OrbitControls；按鍵 1/2/3 切俯視/斜視/自由；透視↔俯視平滑切換。
- 小地圖：俯視縮圖顯示物件點與相機位置/朝向，點擊跳轉相機到該位置（如橋邊）。
- 漫遊/飛行預覽：第一人稱走路與飛行兩種，無碰撞（明示為視角預覽），Esc 返回編輯視角。
- 選取：Raycaster 點選 + bounding box 高亮，右側回填 params；Shift 加選、框選多選。
- 參數修改：滑桿即時重建該物件（dispose 舊 geometry），目標 <16ms/物件；
  只改顏色時只換 material 不重建幾何。
- 放置：資產庫選子類型 → 地形上半透明預覽 → 點擊放下（自動貼地），
  Esc 取消，Shift 連續放置；格線吸附 0.5/1/2m 可切換。
- 變換：拖曳移動（貼地）、Q/E 旋轉、縮放滑桿、Ctrl+D 複製、Del 刪除、Ctrl+C/V。
- 圖層/物件清單：依類別顯示/隱藏/鎖定，清單搜尋、點選定位。
- 復原/重做：所有操作進 command stack（含一筆筆刷 = 一個單位），Ctrl+Z/Y。
- 環境：日夜時間滑桿、霧、天氣（晴/雨/雪）、陰影開關；環境狀態存進 map.json。
- 一鍵村莊：seed 生成道路網 + 沿路建築 + 散佈，可重現。
- 狀態列即時顯示：物件數、總 tris、閘門 PASS/FAIL、FPS。

## 9. 筆刷系統

共用參數：brushRadius（m）、brushStrength 0–1、brushFalloff smooth/linear/flat、
spacing（拖曳觸發間距）。地形上顯示圓形預覽圈，按住拖曳連續作用，放開記一筆 undo。

散佈筆刷：rock/tree/pine/grass/flower/crystal/mushroom/bush + 混合模式（權重比例，
如樹 60%/石 25%/草 15%）+ 橡皮擦。參數：density、scaleMin/Max、rotRandom、
slopeLimit、waterAvoid、seed。規則：不生在建築/出生點 clearRadius 內；
超過 scatterMax 預算時停止並在狀態列警告；實例可個別選取改參數。

地形筆刷（直接改 heightmap，物件自動貼地重算）：
raise 隆起 / lower 凹陷 / smooth 平滑 / flatten 整平（建築平台）/
terrace 梯田（stepHeight）/ noise 粗糙（seeded）/ paint 地表繪製
（草/沙/雪/岩/泥土權重圖，與高度分開存）。
地形修改後重跑閘門（連通/淨寬/出生平坦），FAIL 標紅不阻止編輯。

道路筆刷：沿拖曳路徑整平地形 + 鋪路面色，寬度可調，可連接建築與橋。

## 10. 效能與實例化

- 同類型同參數群的散佈/筆刷實例用 InstancedMesh 合批渲染；
  個別編輯過的物件自動轉獨立 mesh，轉換不改變外觀與存檔內容。
- 幾何快取：params hash 相同共用 geometry；材質共用（palette 相同共用
  MeshStandardMaterial，flatShading: true）。
- 目標：500 個物件、總 tris < 500k、中階筆電 60 FPS。
- 效能面板：FPS、frame time、draw calls、總 tris、物件數、實例數；
  畫質檔位（高/中/低）控制陰影貼圖尺寸、像素比、陰影開關，即時生效。
- 匯出分兩種：標準 GLB（逐物件 mesh，相容性優先）與 GPU 實例化 GLB
  （EXT_mesh_gpu_instancing，適合支援該擴充的目標工具），UI 標明差異。

## 11. 保存、匯入、匯出

- 下載 map.json（v2）/ 上傳載入 / 複製 JSON 到剪貼簿；載入後場景完整還原
  （物件數、params、transform、地形高度、散佈實例、環境），以 hash 比對驗證。
- 操作歷史只留在目前分頁；未下載就離開時顯示警告。分頁內快照僅防誤關，
  不宣稱跨裝置或重整自動還原（若實作 localStorage 還原，需在報告標明並實測）。
- 截圖 PNG：輸出目前視角（可選解析度），不含 UI。
- 專案 ZIP：index.html + 必要資源 + 目前 map.json + README，解壓可離線開啟。
- 匯入外部 GLB：靜態物件放置/變換，存檔只記檔名，UI 小字提醒保留原檔；
  不支援貼圖/骨骼/動畫往返，遇到不支援內容給明確訊息而非默默丟棄。
- 匯出 GLB：選取物件或全場景，零件命名保留，朝向/單位寫入匯出報告。

## 12. Python + Sculta 資產管線（獨立模組）

```
params JSON ─▶ 分類生成器（building/flora/prop/vehicle）─▶ Sculta 腳本
            ─▶ Sculta strict build ─▶ GLB + preview_iso.png + preview_quad.png + report.json
```

- CLI：`python3 assetgen.py examples/house.json --variants 3`（seed 變體批次）。
- report.json 必含：seed、params hash、尺寸、tris、材質數、閘門結果
  （watertight 封閉、tris/材質預算、落地高度）。
- 地圖產生器：`python3 mapgen.py examples/map.json --variants 3`，
  輸出地形資料 + 預覽圖 + 報告，閘門同 7.6。
- 參數命名與編輯器一致（camelCase ↔ snake_case 對照表寫在 docs）。
- Sculta 是參數化 Low Poly blockout 引擎，不是 Blender 替代品；
  rigging/動畫/雕刻不在範圍。Sculta 為 GPL-3.0-or-later，
  嵌入產品前需另行確認授權，報告中標明。
- 生成的 GLB 可經編輯器「匯入外部 GLB」加入場景（靜態物件）。

## 13. 里程碑與驗收（依序，每段附截圖 + 數字）

- **M0 骨架**：Vite+TS+React+Three，視口 + OrbitControls + 地形平面。
  驗收：`npm run dev` 可開、相機可動、build 成功。
- **M1 生成器核心**：schema/registry/rng + building/flora，面板由 schema 生成。
  驗收：改 floors/roofType/canopyBlobs 立刻變化；同 seed 重整造型相同；
  單物件重建 <16ms（報告附量測）。
- **M2 地圖生成**：地形/河流/淺灘/橋/對稱/散佈/閘門，換 seed 重新生成。
  驗收：3 個 seed 閘門全 PASS；散佈物件可點選；狀態列顯示閘門結果。
- **M3 編輯操作**：放置/選取/拖曳/旋轉/複製/刪除/多選/圖層/undo-redo。
  驗收：Playwright E2E 跑完「放房子→改樓層→移動→復原→刪除」並截圖。
- **M3.5 筆刷**：散佈/地形/道路筆刷 + biome 切換 + 一鍵村莊。
  驗收：刷森林→換 desert→隆起山→undo 三次全還原；存讀檔後實例數一致。
- **M4 其餘類別**：character（含 pose）/prop/vehicle 全上線。
  驗收：每類別 3 個 seed 變體截圖，閘門 PASS，tris 在預算內。
- **M5 保存/匯出**：map.json v2 存讀、複製 JSON、PNG、ZIP、GLB 匯入/匯出（兩種）。
  驗收：存檔→重整→載入，hash 一致；匯出 GLB 可被外部檢視器開啟（附截圖）；
  壞檔/舊版檔載入給明確錯誤不 crash。
- **M6 效能與檢查工具**：InstancedMesh、小地圖跳轉、漫遊/飛行、效能面板、畫質檔位、
  風格預設（medieval/sci-fi/cyberpunk/pastel，色票+形體包）。
  驗收：500 物件場景 FPS 數字（附硬體說明）；一鍵換風格造型與顏色一起變；
  小地圖點擊跳到橋邊、飛行穿過河道街區（錄影或連續截圖證明）。
- **M7（可選）遊戲模式《世界畫筆》**：與編輯器共用同一地圖，造物主筆刷 +
  村民需求 AI + 四季 + 災害 + 任務鏈。獨立驗收，不可破壞 M0–M6 功能。

## 14. 測試規格

- 單元：每 generator 同 params+seed 兩次生成，零件數/tris/包圍盒相同；
  參數拉到 min/max 極限不 crash、tris 不超預算（超了自動降 segment 並回報）。
- 地圖：對稱誤差 <0.6、出生連通、淨寬 ≥ minPathWidth*0.6、資源可達。
- 存讀檔 round-trip：物件數/params/transform/heightmap hash 一致。
- 閘門本身要被測：餵不可能預算，UI 必須顯示 FAIL。
- E2E：放置/修改/筆刷/存讀檔流程截圖比對；畫布拖曳類互動若自動化測不了，
  在報告明列「未自動驗證」清單，不要假裝測過。

## 15. 交付格式（每段里程碑都要）

```
## Mx 交付報告
- 完成項目：（對照規格條目逐項）
- 驗收數字：（FPS/tris/物件數/閘門/重建毫秒，附量測方式）
- 截圖/錄影：（檔案路徑）
- 測試結果：（指令與輸出摘要，FAIL 要原文呈現）
- 未驗證清單：（測不了的互動、需人工確認的項目）
- 已知限制：（與規格的差距，誠實列出）
- 下一段計畫：M(x+1) 的範圍
```

## 16. 產品方向（第二階段，寫進 roadmap 不寫進 v1 功能）

以下為商業化方向，v1 只需在架構上不擋路（參數格式公開、存檔可攜、匯出標準 GLB）：
1. 獨立遊戲開發者的快速關卡/資產生產工具（免費版 + 資產包/進階預設付費）。
2. UGC 地圖工坊：玩家做地圖、分享 map.json、他人下載遊玩（需後端，v2）。
3. 造物主遊戲《世界畫筆》：筆刷即玩法（M7）。
4. 教育/原型驗證：課堂與 game jam 快速場景搭建。

## 17. 風險與誠實限制（寫進產品文案與報告）

- 程序化資產是 stylized Low Poly：剪影比例可控，非雕刻級細節，無貼圖。
- 人物無臉部細節、無骨骼動畫；漫遊無碰撞，僅視角預覽。
- 參數組合爆炸靠極限測試 + 閘門擋，不靠人工全測。
- 外部 GLB 匯入僅靜態、存檔只記檔名；實例化 GLB 需目標工具支援該擴充。
- Sculta 授權（GPL-3.0-or-later）嵌入產品前需確認；瀏覽器版與 Python 版
  幾何程式不同，同一 params 的造型可能有小幅差異，報告需標明來源。
