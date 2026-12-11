# 資料品質與可信度稽核（第二輪）

- 稽核日期：2026-12-10
- 範圍：`data/` 內 17 筆資料，以及引用它們的 `content/guides/first-hours.md`
- 本次只新增這份報告。`data/` 與攻略內容**未修改**，`data/human/` 沒有任何審核紀錄。
- 稽核者是 AI，**這份報告不等於人工審核**。
- 方法限制：原始頁面透過網頁讀取工具取得（轉成文字後由模型摘錄，部分為快取副本），不是用瀏覽器逐字閱讀。畫面、影片與動態載入的內容無法核對。

## 摘要

| 項目 | 結果 |
|---|---|
| 主要來源網址有打開 | 17 / 17（兩篇 Newswire 公告只讀得到標題與首句） |
| 建議降級 | 3 筆（B → C） |
| 建議修改內容、日期或來源 | 見「建議修改清單」 |
| 待查證 | GamesBeat 原始報導；藏錢地點在第一章結束後的行為 |

目前分布：S 8、A 0、B 3、C 3、D 1、X 2。
建議分布：S 8、A 0、B 0、C 6、D 1、X 2。

## 重要發現：藏錢建議不完整

`tip-stash-cash` 與新手攻略建議把現金藏在 Jason 臥室地板下，但沒有提到多篇報導指出的情況：**第一章結束時，藏在地板下的現金會消失**（BuckMe 活存也不保留，只有 Family Savings 留下）。照現有內容操作，讀者可能損失遊戲內金錢。

| 來源 | 說法 |
|---|---|
| [Tech4Gamers](https://gta.tech4gamers.com/gta-6/guides/store-cash-under-floorboards/) | 藏款在第一章結尾（Home Sweet Home）消失 |
| [VULKK](https://vulkk.com/2026/11/26/what-you-lose-and-keep-at-the-end-of-chapter-1-in-gta-6/) | 藏款消失；另有 $5,000 應急金可在第三章取回 |
| [GamesFuze](https://gamesfuze.com/guides/gta-6-things-youll-lose-after-chapter-1-and-what-to-do-before/) | 藏款消失，只有 Family Savings 保留（初始上限 $5,000） |
| [Player.One](https://www.player.one/gta-6-money-warning-your-cash-bank-balance-can-disappear-after-chapter-1-family-savings-survives-164634) | 同上；自述轉引 AllThingsHow，非自行測試 |

各家對應在哪個任務前處理的說法不完全一致，彼此是否獨立也未確認，Rockstar 支援頁沒有查到相關說明。建議以 **C 級警告**加註，細節維持待查證。

## B 級三筆的獨立性檢查

比對 [NAG](https://www.nag.co.za/2026/11/23/gta-6-beginners-guide-things-i-wish-i-knew-before-exploring-leonida/)（Arielle Pieterse）與 [MMO Culture](https://mmoculture.com/tips-guides/gta-6-beginners-guide/)（Adam Audy）：

| 檢查點 | 觀察 |
|---|---|
| 作者、網站 | 不同 |
| 發布日 | 同為 2026-11-23 |
| 互相引用或連結 | 沒有發現 |
| 文字與結構 | 不同；各有對方沒有的細節（NAG 列出 Focus 四種顏色；MMO Culture 提到錢包上限 $20,000） |
| 是否註明資料出處 | 兩篇都沒有 |
| 是否明說親自遊玩 | 兩篇都沒有。NAG 以第一人稱撰寫，暗示玩過；MMO Culture 全篇第二人稱 |

**結論：沒有發現互相轉載，但也無法證明兩者獨立。** 兩篇都可能取材自遊戲內教學、上市前官方資料或其他攻略。依本次稽核標準，三筆都建議降為 C。

要恢復 B 或升級，可以：找到附有自身實測證據（影片、步驟、版本）的獨立來源，或由真人實測後列為 A。

## PC 版傳聞追溯

| 層級 | 狀態 |
|---|---|
| 收錄來源：[IBTimes UK](https://www.ibtimes.co.uk/gta-vi-pc-release-early-2027-report-1833680)（Yari Chen，2026-11-20） | 已打開。稱 GamesBeat 報導 PC 版目標為 2027 年第一季，引述四名知情人士；10/13 首發、11/18 更新。文中**沒有**附 GamesBeat 連結 |
| 原始報導：[GamesBeat](https://gamesbeat.com/grand-theft-auto-vis-pc-release-is-slated-for-q1-2027/) | **待查證**。搜尋找到網址與標題，但網站拒絕讀取，內容未確認 |
| Rockstar / Take-Two | IBTimes 指出兩者均未證實。維持 D 與「官方未證實」標示 |

TechPowerUp、VideoCardz 的轉述頁也無法讀取，沒有拿來佐證；即使讀到，它們同樣源自 GamesBeat，不算獨立來源。

## 舊發售日期

`official-launch-date-may2026` 已正確保留：等級 X、`prelaunch: true`、內容註明已被取代。官方頁面標題與首句確認原定 2026-05-26。建議把 11 月公告加為第二來源，讓「被誰取代」可以追溯。

## publishedAt 檢查

| 資料 | 目前值 | 結果 |
|---|---|---|
| `official-out-now` | 2026-11-19 | **有誤**。頁面上的是遊戲發售日，不是網頁發布日，建議改 `null` |
| `official-title-update-930-087-001` | 2026-12-08 | 是該段修正的日期。但同一官方頁面標示「Last Updated: November 30, 2026」，兩者矛盾；建議保留並記錄 |
| 兩筆 Newswire 公告 | null | 正確。官方頁面讀不到日期。媒體記載為 [2025-05-02](https://maxfrequency.net/2025/05/02/gta-vi-release-date-may-2026/) 與 [2025-11-06](https://www.engadget.com/gaming/grand-theft-auto-vi-is-delayed-to-november-19-2026-211848530.html)，建議仍保留 null |
| 四筆 `/VI` 頁面資料 | null | 正確 |
| `official-day-one-sales` | 2026-11-20 | 與新聞稿電頭相符 |
| NAG、MMO Culture、IBTimes、Joking Joystick | 11-23、11-23、11-20、12-06 | 與頁面相符 |

## 逐筆結果

「相符」指網址、標題、內容與來源一致。所有資料都**尚未經人工審核**。

| 資料 ID | 中文標題 | 原始來源 | 查證結果 | 目前 | 建議 | 尚待確認事項 |
|---|---|---|---|---|---|---|
| `official-out-now` | GTA VI 已正式發售 | [Rockstar](https://www.rockstargames.com/VI/out-now) | 內容相符；publishedAt 有誤 | S | S | 日期改 null |
| `official-launch-date-nov2026` | 官方公告：發售日改為 2026 年 11 月 19 日 | [Rockstar Newswire](https://www.rockstargames.com/newswire/article/ak3ak31a49a221/grand-theft-auto-vi-is-now-set-to-launch-november-19-2026) | 標題、首句相符；全文讀不到 | S | S | 公告日期（保留 null） |
| `official-launch-date-may2026` | 舊公告：發售日 2026 年 5 月 26 日（已被取代） | [Rockstar Newswire](https://www.rockstargames.com/newswire/article/258aa538o412ok/grand-theft-auto-vi-is-now-coming-may-26-2026) | 標題、首句相符；全文讀不到 | X | X | 加入取代它的公告作第二來源 |
| `official-title-update-930-087-001` | 更新檔 930.087.001：任務卡關與自動存檔修正 | [Rockstar 支援](https://support.rockstargames.com/articles/2Xfk96a8GyQSMKFrogTzNL/gtavi-title-update-930-087-001-notes-ps5-xbox-series-x-or-s) | 相符 | S | S | 頁面日期矛盾 |
| `official-day-one-sales` | Take-Two：首日零售銷售額 37.9 億美元 | [Take-Two（SEC）](https://www.sec.gov/Archives/edgar/data/0000946581/000162828026075217/exhibit9918k.htm) | 相符，並已註明公司估計值 | S | S | 無 |
| `character-jason` | Jason | [Rockstar /VI](https://www.rockstargames.com/VI) | 相符 | S | S | 無 |
| `character-lucia` | Lucia | 同上 | 大致相符；原文是「彼此依靠」，摘要寫成「信任」 | S | S | 修正用詞 |
| `location-leonida` | Leonida（利奧尼達州） | 同上 | 相符 | S | S | 中文譯名「利奧尼達」非官方譯名，需人工確認 |
| `location-vice-city` | Vice City（罪惡城市） | 同上 | 原來源摘錄未直接寫出隸屬關係；[Only in Leonida](https://www.rockstargames.com/VI/only-in-leonida) 與 [Take-Two 公告](https://www.take2games.com/ir/news/rockstar-games-announces-grand-theft-auto-vi-coming-2025) 可佐證。「主要都市」無依據 | S | S | 補來源、刪「主要」；中文名「罪惡城市」需人工確認 |
| `tip-stash-cash` | 銀行功能開放前，把現金藏在 Jason 的安全屋 | NAG、MMO Culture | 兩篇內容相符；**缺第一章結束會消失的警告** | B | C | 獨立性；消失條件與時間點 |
| `tip-focus-mode` | 按下雙搖桿啟動 Focus 模式 | NAG、MMO Culture | 啟動方式一致。顏色標示出自 NAG；MMO Culture 只說戰鬥中減速 | B | C | 獨立性 |
| `tip-lower-heat` | 換裝可降低警方的指認線索（Heat） | NAG、MMO Culture | 相符 | B | C | 獨立性 |
| `vehicle-ganado` | Ganado：Jason 安全屋的初始車輛 | NAG | 相符 | C | C | 第一章後安全屋不可用，車與船是否保留 |
| `money-sunken-treasure` | 打撈沉沒寶藏賣給 Kenton 的潛水店 | NAG | 相符；原文註明需潛水店開放後 | C | C | 補上解鎖條件 |
| `weapon-suppressor` | 建議及早在 Ammu-Nation 購買消音器 | MMO Culture | 相符，屬作者建議 | C | C | 無 |
| `rumor-pc-q1-2027` | 傳聞：PC 版可能在 2027 年第一季推出 | IBTimes UK（轉述 GamesBeat） | 與 IBTimes 相符；原始報導**待查證** | D | D | GamesBeat 原文；`prelaunch` 應否改 true（傳聞 10/13 即出現） |
| `rumor-dec7-patch` | 過期推測：12 月 7 日（週一）推出更新檔 | [Joking Joystick](https://jokingjoystick.com/news/gta-vi/is-gta-vi-getting-a-december-7-patch-rockstar-has-not-confirmed-the-monday-rumor/) | 傳聞內容相符。「可能與時區有關」是 **AI 自行推測** | X | X | 刪除推測；加官方支援頁作第二來源 |

## 其他問題

1. `content/guides/first-hours.md` 寫「搜查**室內**時也很好用」，來源沒有「室內」。
2. 同一攻略與三筆 B 級的 `credibilityReason` 使用「獨立指南」字樣，與本次結論不符。
3. 現行資料格式沒有「待查證」欄位，目前只能記在本報告，網站畫面上看不出來。

## 建議修改清單（等待確認）

| 編號 | 修改 |
|---|---|
| 1 | `tip-stash-cash`、`tip-focus-mode`、`tip-lower-heat`：B → C，改寫分級理由 |
| 2 | `tip-stash-cash` 與新手攻略：加上「第一章結束時藏款可能消失」的 C 級警告，附上述來源 |
| 3 | `official-out-now`：`publishedAt` 改 null |
| 4 | `rumor-dec7-patch`：刪除時區推測，加官方支援頁來源 |
| 5 | `location-vice-city`：刪「主要」，補兩個官方來源 |
| 6 | `character-lucia`：「信任」改「依靠」 |
| 7 | `official-launch-date-may2026`：加 11 月公告為第二來源 |
| 8 | `money-sunken-treasure`：補潛水店解鎖條件 |
| 9 | 新手攻略：刪「室內」與「獨立」等無依據字樣 |
| 10 | `rumor-pc-q1-2027`：`prelaunch` 改 true |
| 11 | （小幅程式修改）資料格式新增選填的「待查證」欄位並在頁面顯示，套用於 PC 傳聞與藏款警告 |

修改時只更新 `raw`、`ai`、`entries` 與攻略；不刪除任何資料，不建立 `human` 紀錄。

## 修正紀錄（2026-12-10，第二階段）

上方內容是修正**前**的稽核結果。經使用者同意，11 項修改已套用；第 11 項改為四種 `verificationStatus`（見 verification-policy.md）。修改前檔案備份於 `backups/before-phase2-2026-12-10.tar.gz`。以上修改由 AI 執行，仍未經人工審核。

套用前重開 VULKK 一文：其提到的 $5,000 應急金是另外存放的款項，與地板下藏款不同。

## 修正紀錄（2026-12-11，第三次）

- 藏款：改為風險警告標題，分列地板下、BuckMe 一般帳戶、Family Savings。補上先前遺漏的限制：Tech4Gamers、GamesFuze、Player.One 指出 Family Savings 的錢無法提領或花用。
- BuckMe 一般帳戶的說法不完全一致：Tech4Gamers、GamesFuze 稱會失去；VULKK 稱 Lucia 動用該帳戶支付帳單，並提到可能有扣款上限。因此寫「可能無法保留」。
- Player.One 的摘錄另稱活存在死亡或被捕時也會損失，與其他來源的理解不同，未收錄、待查證。
- 新增 `expired` 與 `readLimit` 欄位。
- 修改前備份：`backups/before-phase3-2026-12-11.tar.gz`。仍未經人工審核。

## 修正紀錄（2026-12-11，v0.2.2）

- Family Savings：依使用者指示改為「$5,000 是第一個儲蓄目標，不代表帳戶最高存款上限」。
- 待確認：[GamesFuze](https://gamesfuze.com/guides/gta-6-things-youll-lose-after-chapter-1-and-what-to-do-before/)、[Player.One](https://www.player.one/gta-6-money-warning-your-cash-bank-balance-can-disappear-after-chapter-1-family-savings-survives-164634)、[Game Rant](https://gamerant.com/gta-6-deposit-5000-buckme-family-savings-account/) 指出第一章期間最多只能存入 $5,000，之後上限提高。網站目前寫「能否超過仍待查證」。Game Rant 僅用於本紀錄，未加入資料來源。
- 前台移除過期提示框；`expired` 欄位、資料值與驗證邏輯保留。

## 修正紀錄（2026-12-11，v0.2.3）

依使用者指示下架 `news` 與 `rumors` 共 7 筆，保留 10 筆。前文是歷史稽核紀錄，不代表目前收錄內容。
下架資料與修改前檔案在 `backups/v0.2.3/`（不納入 Git）。
`location-vice-city` 移除標題含舊發售年份的公告來源；官方頁面以「Only in Leonida」標題下的「Home to … Vice City」支持隸屬關係，並非直述句。
`money-sunken-treasure` 刪除來源未提及的「支線」一詞。

## 修正紀錄（2026-12-11，v0.2.4）

- 第一章 $5,000 上限：GamesFuze（initial savings limit is only $5,000）、Player.One（the Chapter 1 cap）、Game Rant（You can only add $5,000 during Chapter 1）原文支持，改為直述。新增 Game Rant 為警告依據。
- 一般帳戶餘額：GamesFuze、Player.One 明確指出不保留，VULKK 列為損失項目，改為直述。
- 各媒體是否彼此獨立仍無法確認，維持 C 級、部分核實。
- 消音器與 Focus 的作者觀點加上出處；Leonida、Vice City 移除中文譯名；空分類前台隱藏。
- 沉沒寶藏、Heat、Ganado 三筆核對後不修改。
