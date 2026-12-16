# Three.js 地圖編輯器 + 參數化資產平台 — 完整開發規格書

版本：v1.0（2026-12-16）｜用途：交給 Claude Code / Claude Cowork 在本機實作
前置資產：ASSET_GENERATOR（Python 版參數管線，building/flora/prop/vehicle + mapgen 已驗證）

---

## 1. 產品定義

一個跑在瀏覽器的地圖編輯器平台：

- 中央是 Three.js 3D 視口，顯示地形、河流、建築、花草、道具、載具、人物。
- 左側是資產庫（類別 → 子類型 → 風格預設），點選後在地圖上放置。
- 右側是參數面板：選中任何 model，滑桿/選單/色票即時改變它的形體與風格，
  改完立刻在視口看到，不需要重新載入。
- 上方工具列：地圖生成（seed/地形/河流/對稱）、散佈、存檔/讀檔、匯出。
- 所有 model 都是**參數化程序生成**（不是固定模型檔），參數即資產；
  同一份參數 JSON 在編輯器、Python 管線、遊戲引擎三邊結果一致。

非目標（v1 不做）：多人協作、雕刻建模、貼圖繪製、骨骼動畫編輯（人物只做姿勢參數）、
物理模擬、遊戲邏輯（這是編輯器，不是遊戲本體）。

## 2. 技術棧（不要擅自更換）

| 項目 | 選擇 | 備註 |
|---|---|---|
| 語言 | TypeScript | 參數 schema 用 TS type + runtime 驗證 |
| 建置 | Vite | `npm run dev` 本機開發，`npm run build` 產靜態站 |
| 3D | Three.js（最新穩定版） | OrbitControls、GLTFLoader、GLTFExporter、InstancedMesh |
| UI | React + Zustand | 狀態單一來源；參數面板由 schema 自動生成，不手寫每個滑桿 |
| 樣式 | Tailwind CSS | 深色編輯器主題 |
| 測試 | Vitest（單元）+ Playwright（E2E 截圖） | 參數→幾何的確定性測試必寫 |
| 後端 | v1 無後端 | 存檔用下載 JSON + localStorage；雲端存檔是 v2 |

## 3. 核心架構：參數是唯一真相

```
┌─────────────┐   params JSON   ┌──────────────────┐   THREE.Group   ┌─────────────┐
│ 參數面板 UI  │ ──────────────▶ │ Generator Registry│ ──────────────▶ │ 場景 Scene  │
│ (schema 生成)│                 │ building/flora/   │   命名零件       │ 選取/變換    │
└─────────────┘                 │ prop/vehicle/     │                 └─────────────┘
       ▲                        │ character/map     │                        │
       │ 選中物件回填參數         └──────────────────┘                        ▼
┌─────────────┐                 ┌──────────────────┐                 ┌─────────────┐
│ 資產庫/預設  │                 │ 驗證 Gates        │                 │ 存檔/匯出    │
│ style preset│                 │ tris/材質/落地/seed│                 │ JSON/GLB    │
└─────────────┘                 └──────────────────┘                 └─────────────┘
```

鐵律：
1. **場景裡每個物件 = 一份 params**。幾何永遠由 params 重新生成，不直接改 mesh。
2. **同 seed + 同 params = 同幾何**（確定性）。隨機只能用 seeded RNG（mulberry32）。
3. **參數面板由 schema 生成**。新增參數只改 schema + generator，不改 UI 程式。
4. **零件命名且分件**（door、roof_0、canopy_3、arm_l...），活動部位獨立，
   之後才能做動畫/換件。材質用 palette key，不硬編碼顏色在幾何程式裡。
5. **風格預設 = 色票 + 形體參數包**（已實測：只換色救不了造型，
   medieval 車還是現代尾翼車）。Preset 必須同時覆寫 palette 與 form 參數。

## 4. 資料模型

### 4.1 參數 Schema（每個參數的合約）

```ts
interface ParamDef {
  key: string;                 // "floors"
  label: string;               // "樓層"
  type: 'number' | 'int' | 'bool' | 'enum' | 'color' | 'palette';
  min?: number; max?: number; step?: number;
  options?: string[];          // enum 用
  default: unknown;
  layer: 'form' | 'style' | 'seed' | 'budget';
  group: string;               // 面板分組："形體" | "風格" | "隨機" | "預算"
}
interface CategoryDef {
  id: string;                  // "building"
  label: string;
  subtypes: string[];          // ["house", "tower", "shop", ...]
  params: ParamDef[];
  generate(params, rng): THREE.Group;   // 純函數，零件命名
  budget: { trisMax: number; materialsMax: number };
}
```

### 4.2 場景物件與地圖存檔格式（map.json v2）

```jsonc
{
  "version": 2,
  "map": { /* mapgen 參數：size/grid/heightAmplitude/river/symmetry/seed... */ },
  "terrain": { "heightmap": [[...]], "river": {...}, "fords": [...],
               "spawns": [...], "resources": [...], "obstacleGrid": [[...]] },
  "objects": [
    { "id": "obj_001", "category": "building", "subtype": "house",
      "params": { "floors": 2, "roofType": "gable", "seed": 42, "palette": {...} },
      "transform": { "x": 40, "y": 60, "z": 1.2, "rotDeg": 30, "scale": 1 } }
  ]
}
```

- 座標系：地圖平面 X/Y（公尺），Z 朝上存檔；Three.js 場景轉 Y 朝上
  （x, z_height, -y），轉換只在渲染層做，存檔格式不跟著引擎變。
- 散佈產生的物件也進 objects（帶 `source: "scatter"`），可個別選取修改。
- 版本欄位必備；讀檔時做 migration，舊版不能直接 crash。

> **三種 map.json 不要混淆（2026-12-16 實查）**：(1) `examples/map.json` 是 mapgen 輸入參數；
> (2) `output/map_s*/map.json` 是 mapgen 地形輸出（無 version）；(3) 編輯器存檔才是本節 v2。
> Three.js 原型下載的是自訂 `version:1`（`{version,map,objects:[{type,params,pos:[x,z],rotDeg,scale}]}`，
> Three Y 朝上、原點在中心、無 terrain、散佈只存密度+seed），**不是 v2，也讀不了 v2**。
> 橋接工具已附：`tools/map_v2.py`（`convert` 地形輸出→v2、`convert-v1` 原型 v1→v2、`validate` 驗 v2），
> 金標準範例 `examples/starter-map.json`（seed 1001、508 物件、hash 1d2582e87f3141b6）。
> M5 驗收加一條：`python3 tools/map_v2.py validate <存檔>` 必須 PASS，且能讀 `examples/starter-map.json`
> 與原型 v1 檔（migration，不可 crash）。v1 轉 v2 的座標約定：x=pos[0]+size/2、y=-pos[1]+size/2、
> rotDeg 取負號、z=0 表示讀檔時由 heightmap 重算；朝向要在 M2 截圖驗收實測確認。

## 5. 生成器類別與參數表

每個類別參數分四層：form（形體）/ style（風格）/ seed（隨機）/ budget（預算）。
下表是 v1 必須實作的最小集；Python 版已驗證的參數直接移植，人物為新增。

### 5.1 building 建築
form：width 4–16、depth 4–16、floors 1–8、floorHeight 2.6–4、
roofType gable/hip/flat、roofHeight 0–5、roofOverhang 0–1.2、chimney bool、
doorWidth 0.9–2、windowCols 1–6、windowW/H、balcony bool、awning bool
style：palette{wall,roof,trim,door,glass,glassLit}、litWindowRatio 0–1
seed：seed int、litWindowRatio 決定亮窗分布
budget：trisMax 5000、materialsMax 6

### 5.2 flora 花草
subtype：tree / pine / crystal / mushroom / grass
form：height 0.5–9、trunkR、canopyR、canopyBlobs 1–12、branchCount 0–8、
stemCount 1–16、stemR、spreadR、leanDeg 0–30
style：palette{trunk,leaf,leafDark} 或 {crystal,crystalDark,rock}、glowIntensity 0–2
budget：trisMax 2000、materialsMax 4

### 5.3 prop 道具
subtype：crate / barrel / lamp / rock / fence / sign
form：size 0.3–3、height（lamp/fence）、count（fence 段數）
style：palette{wood,metal,glow...}
budget：trisMax 1500、materialsMax 4

### 5.4 vehicle 載具
form：length 2.5–7、width 1.4–2.6、bodyHeight、wheelR、cabinRatio、cabinOffset、spoiler bool
style：palette{paint,glass,tire,hub,trim,light,tail}
budget：trisMax 5000、materialsMax 8

### 5.5 character 人物（新增，程序化低多邊形）
form：height 1.4–2.1、bodyBuild 0.7–1.4（胖瘦）、headScale 0.8–1.3、
hairStyle none/short/long/hat/helmet、hairColor、skinTone（色票選單）、
outfitStyle casual/armor/robe/worker、topColor、bottomColor、shoeColor、
pose stand/walk/wave/sit（關節角度參數組）、armAngle、legAngle
零件：head、hair、torso、arm_l/r（upper/fore/hand 分件）、leg_l/r、foot_l/r
style：palette 由上述顏色參數組裝，materialsMax 8
budget：trisMax 3000
誠實限制：程序化人物是 stylized 比例人偶，沒有臉部細節與骨骼動畫；
pose 是靜態關節角度。要動畫需匯出後在 Blender 綁骨，或 v2 加骨架參數。

### 5.6 map 地形（移植 mapgen.py）
form：mapSize 80–400、grid 49–161、heightAmplitude 0–14、hillCount 0–14、
cliffBorder bool、symmetry rotational_180/mirror/none
river：riverEnabled、riverWidth 4–20、riverMeander 0–1、fordCount 0–4、fordWidth 8–28
gameplay：spawnInset、spawnFlatRadius、resourceNodeCount、neutralNodeCount、minPathWidth
scatter：treeDensity/rockDensity/crystalDensity 0–1、clearRadius
style：palette{low,mid,high,cliff,river,ford}（biome 預設：grassland/desert/snow/alien）
budget：terrainTrisMax 30000、scatterMax 1500
驗證閘門（移植 Python 版）：對稱誤差、出生連通、最寬路徑淨寬、資源可達、
出生平坦、可重現 hash。閘門結果顯示在編輯器狀態列，FAIL 時標紅並說明哪項。

## 6. 編輯器介面

```
┌──────────────────────────────────────────────────────────────┐
│ 工具列：生成地圖 | 散佈 | 存檔 | 讀檔 | 匯出GLB | 復原/重做     │
├──────────┬──────────────────────────────────┬────────────────┤
│ 資產庫    │        Three.js 視口              │ 參數面板        │
│ 建築      │  軌道相機 / 俯視切換               │ 選中物件名稱    │
│ 花草      │  點擊選取（高亮外框）               │ 形體滑桿...     │
│ 道具      │  拖曳移動 / R 旋轉 / Del 刪除       │ 風格色票...     │
│ 載具      │  放置模式：點地形放下               │ Seed + 隨機鈕   │
│ 人物      │  地形筆刷（v1.5）                  │ 預算 tris 顯示  │
├──────────┴──────────────────────────────────┴────────────────┤
│ 狀態列：物件數 / 總 tris / 閘門結果 / FPS                        │
└──────────────────────────────────────────────────────────────┘
```

互動規格：
- 相機：OrbitControls（旋轉/縮放/平移），按鍵 1/2/3 切俯視/斜視/自由。
- 選取：Raycaster 點選，選中顯示 bounding box 高亮，右側面板回填 params。
- 參數修改：滑桿拖動即時重建該物件幾何（dispose 舊 geometry），
  目標 <16ms/物件；顏色修改只換 material 不重建幾何。
- 放置：資產庫點子類型 → 進入放置模式 → 滑鼠在地形上顯示半透明預覽
  → 點擊放下（自動貼地高度），Esc 取消，Shift 連續放置。
- 變換：拖曳移動（貼地）、Q/E 或 R+拖曳旋轉、縮放滑桿、複製 Ctrl+D、刪除 Del。
- 復原/重做：所有操作進 command stack（params 變更、放置、刪除、變換），Ctrl+Z/Y。
- 地圖生成面板：seed 輸入 + 隨機、河流/對稱/散佈密度滑桿、「重新生成」按鈕，
  生成後閘門結果顯示在狀態列。

### 6.1 筆刷系統（散佈筆刷 + 地形筆刷）

兩種筆刷共用參數：brushRadius（半徑 m）、brushStrength 0–1、brushFalloff
（smooth/linear/flat 衰減曲線）、spacing（拖曳時每隔多少公尺觸發一次，避免疊爆）。
筆刷在地形上顯示圓形預覽圈，按住拖曳連續作用，放開記入 undo stack 一筆。

**散佈筆刷（產生 model）**：選筆刷類型後在地形上刷，依密度隨機產生實例：
- 類型：rock 岩石、tree 樹、pine 松、grass 草、flower 花、crystal 水晶、
  mushroom 蘑菇、bush 灌木，及「混合」模式（多類型權重比例，如 樹60%/石25%/草15%）。
- 參數：density（每平方公尺期望數量）、scaleMin/scaleMax、rotRandom bool、
  slopeLimit（坡度太陡不生）、waterAvoid bool（水面下不生）、seed（可重現同一片刷痕）。
- 實例進 objects（source:"brush"），同類型同參數群用 InstancedMesh；
  個別點選後可轉獨立物件改參數。橡皮擦模式：刷過刪除該類型散佈實例。
- 規則：不生在建築/出生點 clearRadius 內；數量受 scatterMax 預算擋，超了狀態列警告。

**地形筆刷（改變地形樣貌）**：直接改 heightmap，物件自動貼地重算高度：
- raise 隆起 / lower 凹陷：依 falloff 加減高度，strength 控制速率。
- smooth 平滑：鄰域平均，削尖角。
- flatten 整平：刷向筆刷中心高度（做建築平台）。
- terrace 梯田：高度量化到階梯（stepHeight 參數）。
- noise 粗糙：加 seeded 噪聲，做自然起伏。
- paint 地表繪製：刷 biome 材質色（草/沙/雪/岩石/泥土），存進地表權重圖，
  與高度分開，換色不改形。
- 隨時切換地形樣貌：biome 預設（grassland/desert/snow/alien/volcano）一鍵換
  palette + 散佈權重 + 水位；地圖 seed 重新生成保留已放置建築/人物（只換地形與散佈）。
- 地形修改後重跑閘門（連通/淨寬/出生平坦），FAIL 在狀態列標紅，不阻止編輯。
- 存檔：heightmap 與地表權重圖進 map.json v2 terrain 欄位；
  筆刷產生的實例進 objects，讀檔完整還原。
- 風格預設：medieval / sci-fi / cyberpunk / pastel 一鍵套用到選中物件或全場景，
  預設 = palette + form 覆寫包（見鐵律 5）。

## 7. 效能規格

- 散佈物件（樹/石/水晶同參數群）用 InstancedMesh；個別編輯過的物件轉為獨立 mesh。
- 目標：500 個物件、總 tris < 500k、60 FPS（中階筆電）。
- 幾何快取：params hash 相同共用 geometry；改參數只重建該物件。
- 材質共用：palette 相同共用 MeshStandardMaterial，flatShading: true。
- 陰影：單一方向光 + 陰影貼圖 2048，可開關；低效能模式關陰影。

## 8. 匯入/匯出

- 存檔/讀檔：map.json v2（下載/上傳 + localStorage 自動存檔）。
- 匯出 GLB：GLTFExporter 匯出全場景或選中物件（零件命名保留）。
- 匯入 GLB：外部模型可放進場景當「static 物件」（無參數，只能變換），
  與參數物件並存，存檔時記錄來源檔名（v1 不內嵌檔案本體）。
- 與 Python 管線互通：params JSON 欄位命名與 ASSET_GENERATOR 一致
  （camelCase 轉 snake_case 的對照表寫在 docs），編輯器調好的參數可回 Python 產 GLB。

## 9. 專案結構

```
map-editor/
  src/
    core/        rng.ts, schema.ts, registry.ts, gates.ts, store.ts (Zustand)
    generators/  building.ts, flora.ts, prop.ts, vehicle.ts, character.ts, map.ts
    presets/     medieval.ts, scifi.ts, cyberpunk.ts, pastel.ts, biomes.ts
    editor/      Viewport.tsx, AssetLibrary.tsx, ParamPanel.tsx, Toolbar.tsx,
                 StatusBar.tsx, picking.ts, placement.ts, commands.ts (undo)
    io/          saveLoad.ts, exportGlb.ts, importGlb.ts
  tests/         generators.test.ts（確定性/預算）, map.test.ts（閘門）
  examples/      starter-map.json
```

## 10. 里程碑與驗收（依序做，每段驗收才進下一段）

- **M0 骨架**：Vite+TS+React+Three 專案，視口 + OrbitControls + 一塊地形平面。
  驗收：`npm run dev` 開得起來，相機可動。
- **M1 生成器核心**：schema/registry/rng + building/flora 兩個類別，
  參數面板由 schema 自動生成，滑桿即時改變視口中的房子和樹。
  驗收：改 floors/roofType/canopyBlobs 立刻看到變化；同 seed 重整頁面造型相同。
- **M2 地圖生成**：移植 mapgen（地形/河流/淺灘/對稱/散佈/閘門），
  地圖面板可換 seed 重新生成，狀態列顯示閘門結果。
  驗收：3 個 seed 地圖都 PASS；散佈物件可點選。
- **M3 編輯操作**：資產庫放置、選取、拖曳、旋轉、複製、刪除、undo/redo。
  驗收：Playwright E2E 跑完「放一棟房子→改樓層→移動→復原→刪除」全流程。
- **M3.5 筆刷**：散佈筆刷（岩石/樹/草/花/水晶/蘑菇/混合權重/橡皮擦）與
  地形筆刷（隆起/凹陷/平滑/整平/梯田/噪聲/地表繪製），biome 一鍵換樣貌。
  驗收：刷一片森林→換 desert biome→地形隆起一座山→undo 三次全部還原；
  筆刷實例存檔讀檔後數量與位置一致；地形修改後閘門重跑並顯示結果。
- **M4 人物 + 其餘類別**：character（含 pose）、prop、vehicle 全部上線。
  驗收：每個類別 3 個 seed 變體截圖，閘門 PASS。
- **M5 存檔/匯出**：map.json 存讀、GLB 匯出/匯入、localStorage 自動存檔。
  驗收：存檔→重整→讀檔，場景完全一致（物件數/參數/位置 hash 相同）。
- **M6 風格預設 + 效能**：四種風格預設（色票+形體包）、InstancedMesh 散佈、
  FPS 顯示。驗收：500 物件 60 FPS；一鍵換風格全場景造型+顏色一起變。

## 11. 測試規格

- 單元：每個 generator 同 params+seed 兩次生成，零件數/tris/包圍盒相同；
  參數拉到 min/max 極限不 crash、tris 不超預算（超了要自動降 segment 並回報）。
- 地圖：對稱誤差 <0.6、出生連通、淨寬 ≥ minPathWidth*0.6、資源可達。
- E2E：放置/修改/存讀檔流程截圖比對。
- 閘門本身要被測：餵一個不可能預算，確認 UI 顯示 FAIL 而不是默默通過。

## 11.5 補強功能清單（原型缺口，正式版必備）

依價值排序，M3.5 之後依序補：
1. **自動存檔**：localStorage 定期存 map.json，重整頁面自動還原；手動存檔仍可下載。
2. **截圖匯出 PNG**：一鍵輸出目前視角高解析圖（分享/做封面）。
3. **環境控制**：日夜時間滑桿、霧濃度、天氣（晴/雨/雪粒子）、陰影開關。
4. **小地圖**：俯視縮圖顯示物件點與相機位置，點擊跳轉。
5. **道路/小徑筆刷**：刷出路徑地表（自動整平+鋪面色），連接建築。
6. **圖層與物件清單**：依類別顯示/隱藏/鎖定，清單搜尋、點選定位。
7. **格線吸附**：放置/移動吸附 0.5/1/2m 格線，建築對齊街道。
8. **多選**：框選、Shift 加選、群組移動/旋轉/刪除、複製貼上。
9. **GLB 匯出/匯入**：匯出全場景或選中物件；匯入外部 GLB 當靜態物件。
10. **一鍵村莊生成**：隨機道路網 + 沿路建築 + 散佈，seed 可重現，當起手式。
11. **漫遊預覽**：第一人稱/飛行模式走進地圖檢查比例。
12. **效能面板**：FPS、tris、物件數、品質檔位（陰影/像素比）。

## 12. 風險與誠實限制

- 程序化 model 是 stylized low-poly，剪影比例可控，不是雕刻級細節；
  人物沒有臉、沒有骨骼動畫（pose 是靜態角度）。
- 參數越多，組合爆炸的破圖風險越高；靠極限參數測試 + 閘門擋，不靠人工全測。
- Three.js 匯出的 GLB 進 Unity/Unreal 需確認朝向與單位（存檔用公尺、Z 朝上，
  匯出時轉 Y 朝上並在報告註明）。
- v1 無後端：存檔在本機，換電腦要自己帶 map.json。
