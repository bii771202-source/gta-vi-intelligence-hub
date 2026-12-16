# 社群平台 API 初步審查

審查日期：2026-12-16

本文件記錄官方文件的初步工程與條款檢查，不是法律意見，也不代表已申請、獲准或啟用任何 API。網站目前是靜態匯出；任何需保密的 token 都不能放進前端或 Git。啟用前仍須由帳號持有人接受平台條款、建立應用程式、完成平台要求的審查，並確認資料用途符合該應用程式的核准範圍。

| 平台 | 官方文件觀察 | 本專案狀態與阻擋事項 |
|---|---|---|
| YouTube | YouTube API Services 有專屬開發者政策與 API 條款；不同服務要求建立 Google Cloud 專案和 API credentials，且須遵守配額與資料使用規則。 | 未建立 API 專案或 credentials；目前只接受人工提交的網址，不讀取非官方頁面資料。 |
| Reddit | Data API 條款要求提供準確身分資訊、使用 Reddit 提供的 access info，並限制使用與保存 User Content；商業用途或未明確允許的用途需另行協議。 | 未申請 API access、未接受相關條款，亦未評估本站保存或展示內容是否符合獲准用途。保持停用。 |
| Threads | Meta 提供官方 Threads API 文件與開發者平台；使用需依 Meta 平台條款、開發者政策與所申請的權限。 | 未建立 Meta app 或取得權限；需確認 API 能否支援本專案所需的公開內容搜尋與展示，不能假設可讀取任意公開貼文。 |
| Instagram | Meta 官方 Instagram Platform 文件描述其 API 與帳號/權限要求；使用受平台條款與開發者政策約束。 | 未建立 Meta app 或取得權限；目前不具備任意公開內容搜尋的核准或憑證。保持停用。 |

## 實作前必須完成

1. 由帳號持有人逐平台接受現行條款、確認用途、資料保留/刪除與必要隱私揭露。
2. 建立平台 app/project、申請必要權限並完成要求的審查；取得憑證後只放在受限的 server-side/CI secrets。
3. 確認本靜態網站的發布流程不會把 token 或未核准的個人資料寫入 `out/`。
4. 以合規測試帳號驗證配額、刪除通知、內容更新與 attribution 規則，再決定是否開發整合。

## 官方文件

- [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
- [Reddit Data API Terms](https://redditinc.com/policies/data-api-terms)
- [Meta Threads API documentation](https://developers.facebook.com/docs/threads/)
- [Meta Instagram Platform documentation](https://developers.facebook.com/docs/instagram-platform/)
