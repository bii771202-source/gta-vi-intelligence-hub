# GTA VI Intelligence Hub

附來源與可信度分級的 GTA VI 繁體中文攻略、彩蛋與實用技巧資料庫。非官方玩家網站。

## 本機啟動
需要 Node.js 22 以上。

```bash
npm ci
npm run dev      # http://localhost:3000
```

## 本機資料流程

- `npm run add-url -- <文章網址>`：把網址保存到 `data/inbox/`；僅允許登錄且受支援的來源進入後續流程。
- `npm run ollama-intake`：使用本機 Ollama `qwen2.5:3b` 讀取文章、去重及整理 claims；只有原文逐字引句且通過地理語境檢查的空間候選會寫入 metadata。沒有空間資料的項目不會進入公開清單，失敗項目會隔離。
- `npm run muse-convert`：把 `data/muse/` 中已保存的兩份 Muse 匯出檔轉成隔離報告；不核准或發布候選。
- `npm run validate && npm run build`：驗證資料並產生靜態網站。新內容要部署到 Pages，仍須依 repository 的 GitHub Actions 發布流程推送到 main。

目前沒有 Muse 官方同步 connector、帳號授權或自動擷取工作流；影片畫面也不會被 Ollama 文字流程檢視。RSS feeds 全部停用，執行流程不會啟用它們。

預覽正式靜態檔：`npm run build && npm run preview`

## 上傳到 GitHub
1. 在 github.com 建立**新的空白** repository（不要勾 README / .gitignore）。免費方案要用 GitHub Pages，repo 必須是 Public。
2. 在專案資料夾執行（替換 `<帳號>`、`<repo>`）：

```bash
git init -b main
git add .
git commit -m "feat: GTA VI Intelligence Hub 第一階段"
git remote add origin https://github.com/<帳號>/<repo>.git
git push -u origin main
```

`.github/` 是隱藏資料夾。若改用網頁拖拉上傳，容易漏掉它而導致無法自動部署。

## 開啟 GitHub Pages
1. Repo → **Settings → Pages**
2. **Build and deployment → Source** 選 **GitHub Actions**
3. 到 **Actions** 分頁，開啟 `Deploy to GitHub Pages` → **Run workflow**（若第一次推送時失敗，設定完重跑即可）
4. 網址通常是 `https://<帳號>.github.io/<repo>/`

子路徑（basePath）由 workflow 自動帶入，不需手改。

## 文件
- [架構](docs/architecture.md)
- [資料格式](docs/data-schema.md)
- [來源政策](docs/source-policy.md)
- [查證政策](docs/verification-policy.md)
- [開發路線](docs/development-roadmap.md)
