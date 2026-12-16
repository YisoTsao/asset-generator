# ASSET_GENERATOR - 通用 3D 資產生產器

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

## 路線圖（依價值排序）

1. **更多類別**：furniture（桌椅櫃）、weapon（劍槍盾）、character/creature（身體比例參數+分件，骨架在 Blender）、modular kit（牆/地板/門窗模組拼建築）
2. **風格預設**：low-poly / stylized / sci-fi / medieval / cyberpunk 色票與比例包，一鍵換風格
3. **參數面板 UI**：滑桿即時預覽（params schema 自動生成 UI），不用手改 JSON
4. **文字/圖片入口**：Claude 讀描述或參考圖，輸出 params.json，再走同一條管線
5. **引擎匯出**：Blender headless 產 FBX LOD0/LOD1 + 碰撞體，Unity/Unreal/Godot 匯入腳本與 Prefab
6. **資產庫**：產出自動編目（類別/風格/tris/縮圖），可搜尋、可批次重跑

## 誠實限制

- 現在是 stylized low-poly 程序化建模，剪影和比例可控，但不是雕刻級細節；
  角色臉部、有機生物細節需要 Blender 修整或 AI 生成當底再清理。
- Sculta 是 GPL-3.0：當外部工具產 GLB 沒問題；嵌入產品散布需確認授權。
- 材質目前是純色 PBR 參數（color/roughness/metallic/emissive），貼圖生成是後續階段。
