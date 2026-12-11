# 架構

## 選型評估：Next.js 靜態匯出 + GitHub Pages
| 限制 | 影響 | 作法 |
|---|---|---|
| 沒有伺服器 | 不能用 Server Actions、Cookies、rewrites、redirects、headers、ISR | 全部於建置時產生 |
| 動態路由 | 需 `generateStaticParams` | 分類、情報、攻略頁皆預先列出，`dynamicParams = false` |
| 圖片最佳化需伺服器 | 預設 loader 不可用 | `images.unoptimized` |
| 專案網站在子路徑 | 資源路徑會 404 | `basePath` 由 configure-pages 帶入 |
| 重新整理子頁 | 無法改寫路由 | `trailingSlash`，每頁輸出 `index.html` |
| Jekyll 忽略 `_next` | 僅「從分支部署」時發生 | 用 Actions 部署，另附 `.nojekyll` |

結論：可行。替代方案 Astro 更輕量，但需求指定偏好 Next.js，且之後的地圖與篩選需要較多互動。

GitHub Pages 限制（[官方文件](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)）：發布網站上限 1 GB、每月流量軟上限 100 GB；免費方案僅公開 repo；不得作為電商或商業 SaaS 主機。

## 資料流
```
來源網址 / RSS → data/inbox（待整理）
             → data/raw + data/ai + data/entries（+ data/human 人工修正）
             → npm run validate → next build → out/ → GitHub Pages
```

## 搜尋
索引於建置時嵌入搜尋頁，瀏覽器端子字串比對，中英文皆可。資料量達數千筆後，改為分片 JSON 或 Pagefind。

## 版本注意
TypeScript 固定 5.9、ESLint 固定 9：目前的 `eslint-config-next` 尚不支援更新的主版本組合，升級前先確認相容性。
