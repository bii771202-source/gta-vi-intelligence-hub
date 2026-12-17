# 資料格式

以 `src/lib/types.ts` 的 zod schema 為準。每筆情報以同一個 `id`（小寫英數與連字號）對應多個檔案。

| 需求欄位 | 位置 |
|---|---|
| ID | 各檔 `id`（須等於檔名） |
| 中文標題、繁中摘要 | `ai/` 的 `titleZh`、`summaryZh`，可被 `human/` 覆蓋 |
| 英文原始標題、原始網址、原始語言、發布日期 | `raw/` 的 `sources[]`（第一個為主要來源） |
| 原始來源 | `raw/` 的 `sourceId` → `sources.json` |
| 分類、標籤、可信度、最後更新、上市前、地點與地圖資訊 | `entries/` |
| 既有地點值的繁中翻譯（保留英文原名；不新增空間主張） | `entries.locationTranslations[]` |
| A 級實測紀錄（平台、遊戲版本、測試日期、重現步驟） | `entries.testRecords[]`（只能由實測者提供） |
| A 級實測紀錄（平台、遊戲版本、測試日期、重現步驟） | `entries.testRecords[]`（只能由實測者提供） |
| 查證狀態（選填 `verificationStatus`） | `entries/`，定義見 verification-policy.md |
| 時效（選填 `expired.note`，僅限 X 級） | `entries/` |
| 閱讀限制（選填 `readLimit`） | `raw/` 的 `sources[]` |
| 來源關係（選填 `relation`：`warning`／`context`／`supersedes`） | `raw/` 的 `sources[]` |
| 人工審核 | `human/<id>.json` 存在即為已審核 |

`entries/<id>.json` 可選填 `locations` 與 `mapInfo`。至少一欄有非空白文字或有限數字（可巢狀放在陣列／物件內）才符合情報發布條件；兩欄都缺漏、空白、null 或只含空陣列／空物件時不發布。可信度、查證狀態、過期、步驟、章節、來源可讀性和人工審核不構成發布門檻。這兩欄只能依來源由編輯整理，AI 不得補造地點、地圖內容或座標；AI 輸出 schema 刻意不接受這些欄位。

每個 `locations`／`mapInfo` 的有效文字或數值葉節點，都必須在同一 metadata 檔加入 `spatialEvidence`：`{ "field": "locations", "value": "與欄位值完全相同", "sourceRef": "raw.sources[].sourceRef" }`。`field` 可為 `locations` 或 `mapInfo`；`value` 必須對應該欄的實際值；`sourceRef` 必須唯一指向同筆情報的直接來源。Ollama intake 的空間擷取只接受原文逐字引句，會檢查值與引句相符，並要求明確地理或地圖語境；`evidenceQuote` 保存不超過 400 字元的核對片段。來源閱讀狀態不影響來源參照有效性。來源關係為 `warning`、`context` 或 `supersedes` 的記錄不能作為空間資訊依據。缺少、無法匹配或指向非直接來源的空間證據會讓資料驗證失敗。此文字擷取器不讀取或辨識影片畫面。

`locationTranslations[]` 是編輯者維護的顯示／搜尋翻譯，包含 `original`、`traditionalChinese`、`kind`（`proper_name` 或 `location_description`）和 `spatialValue`。`spatialValue` 必須完全對應同一筆資料既有的 `locations` 值；翻譯只作名稱呈現，不改寫位置欄位或來源證據。`location_description` 會顯示「地點描述，非正式地名」。

## 範例
`data/raw/example.json`
```json
{ "id": "example", "sources": [ { "sourceId": "rockstar", "titleOriginal": "Original title", "url": "https://…", "language": "en", "publishedAt": null, "retrievedAt": "2026-12-10" } ] }
```
`data/ai/example.json`
```json
{ "id": "example", "titleZh": "中文標題", "summaryZh": "用自己的話寫的摘要", "generatedBy": "Claude", "generatedAt": "2026-12-10" }
```
`data/entries/example.json`
```json
{ "id": "example", "category": "tips", "tags": ["新手"], "credibility": "C", "credibilityReason": "僅單一來源", "prelaunch": false, "updatedAt": "2026-12-10" }
```
標為 A 級時，至少提供一筆 `testRecords`，含 `platform`、`gameVersion`、`testedAt` 和一個以上 `steps`，並須有人工作為審核者建立 `data/human/<id>.json`。缺少紀錄或人工審核的 A 級資料會被發布檢查擋下；AI 不得代填實測結果或人工審核檔。

標為 A 級時，至少提供一筆 `testRecords`，含 `platform`、`gameVersion`、`testedAt` 和一個以上 `steps`。缺少紀錄的 A 級資料會被發布檢查擋下；AI 不得代填實測結果。

`data/human/example.json`（只由真人建立）
```json
{ "id": "example", "reviewedBy": "你的名字", "reviewedAt": "2026-12-11", "titleZh": "修正後標題", "note": "修正原因" }
```

「英文原始資料」指原始標題、網址與日期等中繼資料。基於著作權，不保存文章或影片全文。

## 攻略發布核准（content/guides）

三個核准欄位都沒有的攻略是草稿，不會出現在首頁、搜尋、分類、導覽或公開頁面。

審核步驟（由審核者本人操作）：

1. 讀完攻略內容。
2. 執行 `npm run validate`，複製該草稿的「目前內容 hash」。
3. 在 frontmatter 加上：

```yaml
approvedBy: "審核者名稱"   # 會公開於 GitHub
approvedAt: "YYYY-MM-DD"  # 不可早於 updatedAt
approvedHash: "64 碼 SHA-256"
```

- hash 涵蓋檔名、正文、`title`、`summary`、`category`、`updatedAt`、`refs`。任何一項改動，原核准即失效。
- 三欄不完整、日期錯誤、hash 不符：建置失敗。要下架重審，移除三欄即回到草稿。
- 不認得的欄位名稱（例如拼錯）也會讓建置失敗。
- `refs` 只能引用通過發布檢查的情報 ID；草稿也會檢查。
- hash 只能證明內容沒變，不能證明是誰核准。引用的情報事後修改也不會讓核准失效。

### 攻略 Markdown 支援範圍

由 `src/components/Markdown.tsx` 渲染，更新紀錄頁（`CHANGELOG.md`）也用同一套。

- 支援：標題、粗體、斜體、刪除線、清單、待辦清單、表格、引用、分隔線、程式碼、連結、圖片。劇情暴雷可用 `:::spoiler 標題` 開始、`:::` 結束，內容預設收合。
- **原始 HTML 不會顯示。** 寫成 HTML 區塊時，整個區塊（含其中文字）會被丟棄。
- 連結只接受 `https`、`http`、`mailto` 與站內相對路徑；圖片只接受 `https` 與站內相對路徑。
- 以 `/` 開頭的路徑不會自動加上 GitHub Pages 子路徑，請使用完整 `https` 網址。
