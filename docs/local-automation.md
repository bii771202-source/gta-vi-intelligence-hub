# 本機單次自動化

用 `npm run automation:status` 唯讀查看上次結果及目前 launchd 狀態。首次執行前 lastRun 為 null。部署資訊來自上次執行時的 GitHub Actions 唯讀查詢，查詢失敗時 previous 保留最近可用結果。

`npm run automation:run` 只執行一輪。執行前確認 data/inbox 頂層的 JSON 都可處理。Muse 候選、processed 和 quarantine 子目錄不會被掃描。RSS 來源預設全停用。本機 Ollama 必須已有 qwen2.5:3b，模型檢查失敗時會保留待處理檔案。

成功匯入的資料會寫入本機正式資料夾並觸發建置。失敗或重複項目會隔離，可在 lastRun.analysis.errors 查看原因。published 表示本機寫入筆數。流程不會提交、推送、部署或安裝排程。

沒有新資料時只跑 validate。若建置失敗，修正問題後重跑同一指令，.automation/build.pending 會觸發補建。狀態及逐次紀錄保存在 .automation/status.json 和 .automation/automation.log。

## Muse 本機匯入與影片

[指定網站](https://muse.ai/) 目前介紹 Meta 個人助理，[條款頁](https://muse.ai/terms) 需要登入。尚未確認免費影片 API、匯出權限或自動讀取授權。本流程不登入 Muse，也不連線下載影片。若要遠端同步，需先提供正確產品的官方免費介面文件、帳號可用權限和唯讀授權。請勿把憑證貼到匯出檔或 Git。

把合法取得的 JSON 放進 `.automation/muse/exports/`，每次 `npm run automation:run` 掃描一次。可先用其他副檔名寫完，再改為 .json。沿用本專案 items、videos 陣列格式，可分檔。以下為合成格式範例。

```json
{
  "videos": [{
    "video_id": "demo",
    "titleOriginal": "Synthetic example",
    "description": "Synthetic test only",
    "url": "https://example.org/demo",
    "subtitles": [{"start": "00:01", "text": "The town of QA Harbor is on the map."}],
    "translations": {"QA Harbor": "測試港"},
    "chapters": [{"timestamp": "00:00", "title": "Intro"}]
  }]
}
```

保留 ID、原始 metadata、網址及標題。影片可附 description、subtitles、captions、transcript、chapters、segments。字幕欄位可直接放 SRT 或 WebVTT 文字。文字每批最多 4000 個字元，跨片段引句不採用。地點和地圖候選沿用逐字證據與語境檢查，保留英文、時間戳及來源類型。優先保留匯出檔的繁中對照，模型暫譯標為不確定，沒有譯名則留空。標題只供識別。字幕、描述及章節均為文字證據。

qwen2.5:3b 僅處理文字。macOS 使用內建 Apple Vision OCR，需有 Swift 命令列工具。把有權處理的 PNG 或 JPEG 放進 .automation/muse/frames/。影片影格命名為「影片ID--毫秒.png」，如 demo--1250.png。其他檔名視為獨立圖片，時間留空。單張上限 16 MiB。影格時間由提供者標明。工具不下載影片，不接受匯出檔指定任意檔案，也不解析縮圖。

OCR 只接受同一畫面可讀的 MAP、區域文字（Region、Area、District）和標記文字（Map Marker、Map Pin、Marker、Waypoint），區域與標記需以冒號分隔名稱。只記錄約略區域，不從圖示推算座標。內建小型詞表提供暫譯，其餘保留英文。結果、信心值、引句及 SHA-256 存在 .automation/muse/frame-quarantine/。文字不足時隔離。執行錯誤下次重試。所有 Muse 及圖片結果只供審核。

版本按 ID 或正規化網址及內容雜湊去重。原檔保留，候選分版寫入 `.automation/muse/quarantine/`，不進入正式情報或 Inbox。進度及最後成功掃描時間在 `.automation/muse/progress.json`。檔案解析失敗會有限重試，離線或中斷後下次掃描會跳過已存入的版本。修正錯誤檔或模型連線後重跑。舊 data/muse 資料不自動遷移。

## macOS 使用者排程

先在專案根目錄執行 `npm run automation:agent -- verify`。只在 .automation 產生設定並用 plutil 檢查。範本使用 /usr/local/bin 下的 node、npm、ollama，若換機需核對路徑。排程直接用絕對路徑啟動 npm，不讀 shell 啟動檔。

| 操作 | 指令 |
|---|---|
| 安裝，預設停用 | `npm run automation:agent -- install 60` |
| 啟用 | `npm run automation:agent -- enable` |
| 查看安裝及載入狀態 | `npm run automation:agent -- status` |
| 停用 | `npm run automation:agent -- disable` |
| 移除設定，保留紀錄 | `npm run automation:agent -- remove` |

週期以分鐘計，省略時為 60。改週期先停用並移除，再安裝及啟用。先確認沒有進行中的作業再停用。loaded 代表已載入，active 表示當下正在執行。標準輸出與錯誤分別寫入 .automation/launchd.log 及 launchd-error.log。使用同一把 runner 鎖。Mac 睡眠、關機或使用者未登入時無法持續處理，恢復後等下一輪或手動執行，不保證補跑每個錯過的時段。排程不啟動 Ollama 伺服器，只使用 127.0.0.1:11434。離線時檢查失敗會保留未處理的 Inbox。

## 自動發布與復原

在獨立 main 副本操作。授權只對設定中指明的絕對路徑有效。未設定時停用。完成網站版本驗證後，在該副本執行以下指令一次。

```sh
mkdir -p .automation
node -e 'require("node:fs").writeFileSync(".automation/release.json",JSON.stringify({enabled:true,policy:"validated-intake-v1",root:process.cwd()}),{flag:"wx",mode:0o600})'
```

停用遠端寫入可執行 `mv .automation/release.json .automation/release.paused`，恢復執行 `mv .automation/release.paused .automation/release.json`。請勿在停用期間將資料手工放進正式目錄。停用時產生的本機資料不會自動追認。執行中的 Git 推送無法撤回。

把來源網址透過現有 add-url 寫到此副本的 data/inbox/。每輪只接受既有流程通過 schema、來源及逐字空間驗證後新建的 intake 三件組。內容門檻維持有效 locations 或 mapInfo，攻略規則未變。程式使用記憶體中的資料與 HEAD 生成 .automation/batch.json，驗證路徑與 SHA-256，執行完整 npm run check，重新比對後才提交。無須逐批核准。其他改動或遠端分歧會停止寫入。不要自行編輯批次檔或提交私人目錄。歷史清單在 .automation/manifest-*.json。

推送後既有 Actions 負責建置和部署。下一輪按提交 SHA 查詢執行結果並驗證正式首頁、sitemap、情報頁、搜尋、隔離頁及 CSS、JS 路徑。查看 lastRun.publication 和 .automation/verified-*.json。submitted 或 waiting 仍未驗證完成。部署失敗不清除現有網站。若已部署後才發現驗證失敗，工具不會自動回滾，須由維護者決定復原版本。

推送失敗時先停用寫入，核對本機 HEAD、遠端 main、Actions 執行紀錄和 .automation/pages.pending.json。若已有提交，保留紀錄供下一輪唯讀查詢，禁止重複提交或強制推送。若遠端未收到提交且基準未變，啟用狀態下下一輪會重新驗證並重試同一提交。若兩端分歧，先停用並人工整合，不要強推。若鎖檔損壞，先確認沒有 runner 存活，再移走損壞鎖檔。有效但已離線的 PID 會自動回收。

`npm run automation:e2e` 會在系統暫存目錄建立獨立副本，以合成文章測試本機模型、正式資料生成、頁面、搜尋和隔離。無地點與虛構地點使用受控模型輸出。測試停用真實來源、發布和部署查詢。

## 地名、原文與多影格紀錄

src/lib/places.ts 收錄本站用語與舊譯別名，並非官方中文地名。保留英文原名、來源網址及逐字引句。原文僅保存於本機 .automation/originals/情報ID/正文SHA256.json，內容為既有擷取器取得的正文，並非整頁 HTML。請勿提交此目錄。

同一影片的圖片請使用相同影片 ID 及不同毫秒數。OCR 只對能匹配詞表的英文字樣修正常見字元混淆，原始辨識行仍保留。含有衝突標示或無法確認的結果留在隔離區。每輪 .automation/muse/frame-groups.json 依影片、區域和標記合併可用影格，保留時間、雜湊及最新匯出中同時段的字幕。字幕僅作對照，不能取代影格證據。獨立圖片不當作影片。沒有文字的圖示或地形仍待人工確認。

## 自主搜尋

營運副本在 .automation/discovery.enabled 存在時啟用搜尋。若需要停止搜尋，可把它改名為 discovery.paused，恢復時改回。停用搜尋不會清空 Inbox。已有待處理資料、發布批次或等待驗證的部署時，先完成該項工作。

每輪先讀 gta.guide 的 robots.txt，僅接受已檢查的開放規則與同站 sitemap。使用公開 GTA VI 地點、攻略與任務分類，輪替分類並優先比對詞表。每輪最多四次請求，間隔至少 3.5 秒，單次逾時 20 秒。每輪最多加入一篇，原文快照只在本機供既有匯入器使用。來源標記更新時重新評估，已收錄網址記錄為重複，不自動改寫正式文章。未核准網域只保存來源候選，不發出請求。搜尋清單、版本與暫停期限保存在 .automation/discovery/state.json，單輪統計在 lastRun.discovery。規則變動、存取遭拒或驗證挑戰會暫停，失敗按排程退避。

## 本機影片

將合法取得且無保護的 MP4、MOV 或 M4V 放入 .automation/muse/videos/。以英數、連字號或底線命名，檔名主體即影片 ID。不同版本使用不同 ID。可附同名 .vtt 或 .srt。AVFoundation 讀取章節及支援的 tx3g 字幕，外掛字幕優先。內嵌字幕只取第一個可讀軌的前 400 筆或約 32000 字元。每輪取一批，每十秒取一格，最多三格。以實際取樣毫秒命名，保留檔名、進度及影格雜湊。生成的本機匯出檔交由 Muse 匯入器處理，影格交由原有 OCR。來源圖片不推測時間。這些結果維持隔離。

### 社群分享與附件

「情報收件 4」照常使用。要補充可公開引用的來源原文，可將網址與下一行「公開摘錄：原文」一起分享。多行請每行加上「公開摘錄：」。沒有標示的私人文字不公開。

在私人 gta-vi-inbox 的 inbox/ 下，以原始 JSON 檔名去掉 .json 作資料夾名。上傳 PNG、JPG、JPEG、TXT、SRT 或 VTT，每檔最多 4 MiB，使用英文、數字、底線和連字號命名。只有 public- 開頭的附件會提供給情報發布流程，例如 public-map.png。請先裁掉私人資訊，僅提供可公開引用的內容。保留原檔，修訂請換檔名和內容。圖片不等同影片影格。

有權處理的影片可放在營運副本 .automation/muse/videos/public-<原分享 ID>.mp4，亦支援 mov、m4v 和同名 vtt、srt。沿用現有 AVFoundation、字幕和 Vision 流程。辨識紀錄及原始附件留在 .automation，補收不覆蓋既有隔離紀錄。

選用官方授權時，營運副本 .automation/social.json 僅限擁有者讀寫（0600），各欄皆可略過。instagram 為 Instagram API 已授權公開專業帳號的權杖，只查該帳號最近 50 筆媒體。threads 為可讀公開個人檔案貼文的權杖，依帳號查最近 50 筆。兩者皆須匹配原貼文路徑。youtube 為 YouTube Data API 金鑰，captions 為對該片具字幕編輯權限的 OAuth access token。只配置允許公開使用的來源，請勿使用 GitHub 權杖。沒有平台授權時不抓網頁、不下載受限影音。存取結果記在 .automation/github-inbox/*.social，更新授權後會重新檢查。新附件會獨立處理。

### 情報收件 4 圖片

保留原捷徑處理網址與文字。從私人庫下載「情報收件 4 圖片」，只在 iPhone 將舊捷徑第一個文字動作的值複製到圖片版的第一個文字動作。不要匯出已填入權杖的捷徑。從「照片」選取一張或多張已裁掉個資、同意公開引用的圖片，分享給圖片版。輸入「圖片」單獨投稿、貼來源網址，或輸入「原Reel」關聯第一次隔離的 Instagram Reel。僅需指定一項。先逐張去除 EXIF，縮放、上傳並讀回，再寫收件記錄。Mac 收齊後才處理圖片。單獨投稿公開頁連向站內投稿說明，沒有虛構外部來源。原圖與 GitHub 私人連結不公開。

### 平台授權

在營運副本執行 scripts/social-auth.command，依提示選 y 或按 Return 略過。憑證由 macOS security 隱藏輸入並存入登入鑰匙圈，捷徑 GitHub 權杖不可用於這裡。Keychain 優先於舊的本機設定。更新權杖時重跑同一指令，下一輪會重新核對。Mac 登入鑰匙圈必須可用。不要將憑證寫入命令列或聊天紀錄。

YouTube 公開影片需啟用 YouTube Data API v3 並限制金鑰只可用此 API。第三方影片不授予字幕下載權。Threads 需自己的 Meta 應用、threads_basic 與核准的 threads_profile_discovery。Instagram me/media 僅用於自己有權管理的公開專業帳號，第三方 Reel 以合法截圖或公開摘錄補充。
