# 資料格式

以 `src/lib/types.ts` 的 zod schema 為準。每筆情報以同一個 `id`（小寫英數與連字號）對應多個檔案。

| 需求欄位 | 位置 |
|---|---|
| ID | 各檔 `id`（須等於檔名） |
| 中文標題、繁中摘要 | `ai/` 的 `titleZh`、`summaryZh`，可被 `human/` 覆蓋 |
| 英文原始標題、原始網址、原始語言、發布日期 | `raw/` 的 `sources[]`（第一個為主要來源） |
| 原始來源 | `raw/` 的 `sourceId` → `sources.json` |
| 分類、標籤、可信度、最後更新、上市前 | `entries/` |
| 查證狀態（選填 `verificationStatus`） | `entries/`，定義見 verification-policy.md |
| 時效（選填 `expired.note`，僅限 X 級） | `entries/` |
| 閱讀限制（選填 `readLimit`） | `raw/` 的 `sources[]` |
| 來源關係（選填 `relation`：`warning`／`context`／`supersedes`） | `raw/` 的 `sources[]` |
| 人工審核 | `human/<id>.json` 存在即為已審核 |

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
`data/human/example.json`（只由真人建立）
```json
{ "id": "example", "reviewedBy": "你的名字", "reviewedAt": "2026-12-11", "titleZh": "修正後標題", "note": "修正原因" }
```

「英文原始資料」指原始標題、網址與日期等中繼資料。基於著作權，不保存文章或影片全文。
