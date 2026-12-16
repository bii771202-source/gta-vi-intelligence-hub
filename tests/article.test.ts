import assert from "node:assert/strict";
import { test } from "node:test";
import { extractArticle, validateArticleUrl } from "../scripts/article.ts";

const paragraph = "Grand Theft Auto VI introduces a detailed game world with new characters, locations and activities. ".repeat(4);

test("擷取文章標題與正文", () => {
  const html = `
    <html>
      <head><meta property="og:title" content="GTA VI News"></head>
      <body>
        <article>
          <h1>GTA VI</h1>
          <p>${paragraph}</p>
          <p>${paragraph}</p>
        </article>
      </body>
    </html>
  `;

  const result = extractArticle(html);

  assert.equal(result.title, "GTA VI News");
  assert.ok(result.content.includes("Grand Theft Auto VI"));
  assert.ok(result.content.length >= 500);
});

test("排除 script、導覽列與頁尾內容", () => {
  const html = `
    <html>
      <head><title>GTA VI Article</title></head>
      <body>
        <nav><p>${paragraph}</p></nav>
        <article>
          <script>alert("ignore")</script>
          <p>${paragraph}</p>
          <p>${paragraph}</p>
        </article>
        <footer><p>${paragraph}</p></footer>
      </body>
    </html>
  `;

  const result = extractArticle(html);

  assert.ok(!result.content.includes("alert"));
  assert.ok(!result.content.includes("ignore"));
  assert.equal(result.content.includes("ignore"), false);
});

test("正文不足時拒絕交給 AI", () => {
  const html = `
    <html>
      <head><title>Short Article</title></head>
      <body><article><p>Too short.</p></article></body>
    </html>
  `;

  assert.throws(
    () => extractArticle(html),
    /無法取得足夠的文章正文/
  );
});

test("沒有標題時拒絕處理", () => {
  const html = `
    <html><body><article>
      <p>${paragraph}</p>
      <p>${paragraph}</p>
    </article></body></html>
  `;

  assert.throws(
    () => extractArticle(html),
    /無法取得足夠的文章正文/
  );
});


test("文章網址只允許六個核准 HTTPS 網域", () => {
  const allowed = [
    "https://mmoculture.com/article",
    "https://tech4gamers.com/article",
    "https://gamerant.com/article",
    "https://screenrant.com/article",
    "https://gta.guide/article",
    "https://insider-gaming.com/article",
  ];

  for (const url of allowed) {
    assert.equal(validateArticleUrl(url).protocol, "https:");
  }

  const rejected = [
    "http://gamerant.com/article",
    "https://example.com/article",
    "https://subdomain.screenrant.com/article",
    "https://evil-gta.guide.example.com/article",
    "https://gamerant.com:8443/article",
    "https://user:pass@gamerant.com/article",
  ];

  for (const url of rejected) {
    assert.throws(
      () => validateArticleUrl(url),
      /不符合允許的 HTTPS 網域或連線規則/
    );
  }
});
