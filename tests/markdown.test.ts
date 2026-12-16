/** 一律檢查最終輸出的 HTML，不檢查輸入字串。 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import matter from "gray-matter";
import { marked } from "marked";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown, safeUrl } from "../src/components/Markdown.tsx";

const html = (source: string) => renderToStaticMarkup(createElement(Markdown, { source }));

const TAGS = "h1 h2 h3 h4 h5 h6 p strong em del blockquote code pre ul ol li input table thead tbody tr th td a img hr br details summary span".split(" ");
const ATTRS = ["href", "title", "src", "alt", "class", "start", "align", "type", "checked", "disabled", "readonly", "loading"];

/** 輸出中的每個元素與屬性都必須在白名單內。React 會跳脫文字中的 < 與引號，所以可以這樣解析。 */
function assertSafe(output: string, input: string) {
  for (const [, tag, rest] of output.matchAll(/<([a-zA-Z][^\s/>]*)((?:\s+[^\s=/>]+(?:="[^"]*")?)*)\s*\/?>/g)) {
    assert.ok(TAGS.includes(tag!), `不允許的元素 <${tag}>：${input}`);
    for (const [, name, value] of rest!.matchAll(/([^\s=/>]+)(?:="([^"]*)")?/g)) {
      assert.ok(ATTRS.includes(name!.toLowerCase()), `不允許的屬性 ${name}：${input}`);
      if (name === "href" || name === "src") {
        const v = value!.replace(/&amp;/g, "&").replace(/&quot;/g, '"');
        assert.ok(!v.startsWith("//") && !v.includes("\\") && ![...v].some((c) => c < " "), `危險網址 ${v}：${input}`);
        assert.doesNotMatch(v, /^[a-z0-9+.-]*%[0-9a-f]{2}[a-z0-9+.-]*:/i, input);
        const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v)?.[1]?.toLowerCase();
        if (name === "src") assert.equal(scheme, "https", `圖片只允許 HTTPS：${v}（${input}）`);
        else assert.ok(!scheme || ["https", "http", "mailto"].includes(scheme), `連結協定不在白名單：${v}（${input}）`);
      }
    }
  }
}

const ATTACKS = [
  "<script>alert(1)</script>",
  "文字 <script>alert(1)</script> 文字",
  "<img src=x onerror=alert(1)>",
  "段落裡 <img src=x onerror=alert(1)> 圖片",
  '<iframe src="https://example.com"></iframe>',
  '<div onclick="alert(1)">按我</div>',
  '<a href="https://example.com" onclick="alert(1)">按我</a>',
  '<body onload="alert(1)">',
  '<svg onload="alert(1)"></svg>',
  '<object data="x"></object><embed src="x"><form action="x"><input></form>',
  "<style>body{display:none}</style>",
  '<meta http-equiv="refresh" content="0;url=https://example.com">',
  "[a](javascript:alert(1))",
  "[a](JaVaScRiPt:alert(1))",
  "[a](&#106;avascript:alert(1))",
  "[a](<javascript&#x3A;alert(1)>)",
  "[a](<java&#9;script:alert(1)>)",
  "[a](vbscript:msgbox)",
  "[a](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
  "<javascript:alert(1)>",
  "[a][r]\n\n[r]: javascript:alert(1)",
  "![a](javascript:alert(1))",
  "![a](data:image/svg+xml,<svg onload=alert(1)>)",
  '[a](https://example.com/" onmouseover="alert(1))',
  '![" onerror="alert(1)](https://example.com/a.png \'" onload="alert(1)\')',
  '```"><script>alert(1)</script>\nx\n```',
  "| <img src=x onerror=alert(1)> |\n|---|\n| [a](javascript:alert(1)) |",
  "> <script>alert(1)</script>\n\n- <iframe></iframe>\n\n# <img src=x onerror=alert(1)>",
  "[a](<//evil.example/x>)",
  "[a](</\\evil.example>)",
  "[a](<%6aavascript:alert(1)>)",
  "[a](<java%0ascript:alert(1)>)",
  "[a](<javascript&colon;alert(1)>)",
  "[a](<java&Tab;script:alert(1)>)",
  "[a](<java&NewLine;script:alert(1)>)",
  "[a](<data&colon;text/html,x>)",
  "![a](guide.png)",
  "![a](/local.png)",
  "![a](http://example.com/a.png)",
  "![a](<//evil.example/a.png>)",
];

test("攻擊內容的最終輸出只含白名單元素與屬性", () => {
  for (const input of ATTACKS) assertSafe(html(input), input);
});

test("script、iframe 與事件屬性被移除", () => {
  assert.equal(html("<script>alert(1)</script>"), "");
  assert.equal(html('<iframe src="https://example.com"></iframe>'), "");
  assert.equal(html("<img src=x onerror=alert(1)>"), "");
  assert.equal(html('<body onload="alert(1)">'), "");
  assert.equal(html('<div onclick="alert(1)">按我</div>'), "");
  assert.equal(html('前 <span onclick="alert(1)">中</span> 後'), "<p>前 中 後</p>");
});

test("javascript: 與 data: 連結只留下文字", () => {
  for (const url of ["javascript:alert(1)", "data:text/html,x", "data:text/html;base64,PGI+", "&#106;avascript:alert(1)"]) {
    assert.equal(html(`[文字](<${url}>)`), "<p>文字</p>", url);
  }
  assert.equal(html("![說明](data:image/png;base64,AAAA)"), "<p>說明</p>");
});

test("網址白名單", () => {
  for (const ok of ["/search/", "#段落", "guide.png"]) assert.ok(safeUrl(ok, "link"), ok);
  assert.ok(safeUrl("https://example.com/a?b=1&c=2", "link"));
  assert.ok(safeUrl("https://example.com/a.png", "image"));
  for (const rel of ["/search/", "#段落", "guide.png", "/local.png"]) assert.equal(safeUrl(rel, "image"), null, rel);
  assert.ok(safeUrl("mailto:a@example.com", "link"));
  assert.ok(safeUrl("http://example.com", "link"));
  assert.equal(safeUrl("http://example.com/a.png", "image"), null);
  for (const bad of ["javascript:x", " JAVASCRIPT:x", "java\tscript:x", "data:x", "file:x", "//evil.example", "/\\evil.example", "", "%6aavascript:x", "java%0ascript:x", "javascript&colon;x", "java&Tab;script:x", "java&NewLine;script:x", "data&colon;x"]) {
    assert.equal(safeUrl(bad, "link"), null, JSON.stringify(bad));
    assert.equal(safeUrl(bad, "image"), null, JSON.stringify(bad));
  }
});

test("正常 HTTPS 連結與圖片保留", () => {
  assert.equal(html("[來源](https://example.com/a)"), '<p><a href="https://example.com/a">來源</a></p>');
  assert.match(html("![地圖](https://example.com/m.png)"), /^<p><img loading="lazy" src="https:\/\/example\.com\/m\.png" alt="地圖"\/><\/p>$/);
});

test("標題、強調、清單、表格、引用與程式碼正常呈現", () => {
  assert.equal(html("## 標題"), "<h2>標題</h2>");
  assert.equal(html("**粗** *斜* ~~刪~~"), "<p><strong>粗</strong> <em>斜</em> <del>刪</del></p>");
  assert.equal(html("- 甲\n- 乙"), "<ul><li>甲</li><li>乙</li></ul>");
  assert.equal(html("3. 甲\n4. 乙"), '<ol start="3"><li>甲</li><li>乙</li></ol>');
  assert.equal(
    html("| 甲 | 乙 |\n|:--|--:|\n| 1 | 2 |"),
    '<table><thead><tr><th align="left">甲</th><th align="right">乙</th></tr></thead><tbody><tr><td align="left">1</td><td align="right">2</td></tr></tbody></table>',
  );
  assert.equal(html("> 引用"), "<blockquote><p>引用</p></blockquote>");
  assert.equal(html('```js\n<script>a && "b"\n```'), '<pre><code class="language-js">&lt;script&gt;a &amp;&amp; &quot;b&quot;\n</code></pre>');
  assert.equal(html("`<b>` &amp; &copy;"), "<p><code>&lt;b&gt;</code> &amp; ©</p>");
});

test("暴雷文字預設收合，展開後仍以安全的 Markdown 元素呈現", () => {
  const output = html(":::spoiler 結局劇透\n**主角存活**並達成[結局](https://example.com)。\n:::");
  assert.equal(
    output,
    '<details><summary>結局劇透</summary><p><strong>主角存活</strong>並達成<a href="https://example.com">結局</a>。</p></details>',
  );
  assertSafe(output, "spoiler");
});

/** 對沒有原始 HTML 與危險網址的內容，畫面結構應和原本的 marked 輸出相同。 */
test("安全內容的輸出與 marked 一致", () => {
  const source = [
    "# 一", "### 三", "段落 **粗 *斜*** 與 `code`，[連結](https://example.com/x \"標題\")。\\* 跳脫",
    "- 甲\n  - 子項\n- 乙", "1. 一\n\n2. 二", "- [x] 完成\n- [ ] 未完成", "> 引用\n> - 清單", "---",
    "| a | b |\n|---|---|\n| 1 | **2** |", "```\n縮排  保留\n```", "行一  \n行二", "<https://example.com/y>",
  ].join("\n\n");
  const normalize = (s: string) =>
    s.replace(/\n(?=<)|(?<=>)\n/g, "").replace(/<(br|hr|input|img)([^>]*?)\/?>/g, "<$1$2>")
      .replace(/ readonly=""/gi, "").replace(/&#x27;|&#39;/g, "'")
      .replace(/<input[^>]*>/g, (tag) => (tag.includes("checked") ? "[x]" : "[ ]"));
  const guides = fs
    .readdirSync("content/guides")
    .filter((f) => f.endsWith(".md"))
    .map((f) => matter(fs.readFileSync(path.join("content/guides", f), "utf8")).content);
  const changelog = fs.readFileSync("CHANGELOG.md", "utf8");
  for (const text of [source, changelog, ...guides]) {
    assert.equal(normalize(html(text)), normalize(marked.parse(text, { async: false })));
  }
});

test("src（含 src/app 所有頁面）不使用 dangerouslySetInnerHTML", () => {
  const files = fs.readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.[jt]sx?$/.test(f));
  assert.ok(files.includes(path.join("app", "changelog", "page.tsx")));
  const users = files.filter((f) => fs.readFileSync(path.join("src", f), "utf8").includes("dangerouslySetInnerHTML"));
  assert.deepEqual(users, []);
});
