import { parse } from "parse5";
import { isTransientIoError, RetryableRequestError, withRetry } from "./retry.ts";

const ALLOWED_ARTICLE_HOSTS = new Set([
  "mmoculture.com",
  "tech4gamers.com",
  "gamerant.com",
  "screenrant.com",
  "gta.guide",
  "insider-gaming.com",
]);

const MAX_ARTICLE_BYTES = 2 * 1024 * 1024;
const MAX_ARTICLE_CHARS = 40_000;
const TIMEOUT_MS = 20_000;

interface HtmlNode {
  nodeName: string;
  tagName?: string;
  value?: string;
  attrs?: { name: string; value: string }[];
  childNodes?: HtmlNode[];
}

export interface ArticleContent {
  title: string;
  content: string;
  url: string;
}

export function validateArticleUrl(value: string): URL {
  const url = new URL(value);

  if (
    url.protocol !== "https:" ||
    !ALLOWED_ARTICLE_HOSTS.has(url.hostname) ||
    url.username !== "" ||
    url.password !== "" ||
    (url.port !== "" && url.port !== "443")
  ) {
    throw new Error("文章網址不符合允許的 HTTPS 網域或連線規則。");
  }

  return url;
}

export async function readLimitedResponse(response: Response): Promise<string> {
  if (!response.body) {
    throw new Error("文章回應沒有可讀取的內容。");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_ARTICLE_BYTES) {
        await reader.cancel();
        throw new Error("文章回應超過 2 MB 上限。");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8").decode(bytes);
}

function findFirst(node: HtmlNode, tag: string): HtmlNode | null {
  if (node.tagName === tag) return node;

  for (const child of node.childNodes ?? []) {
    const found = findFirst(child, tag);
    if (found) return found;
  }

  return null;
}

function getAttribute(node: HtmlNode, name: string): string {
  return node.attrs?.find((attr) => attr.name === name)?.value ?? "";
}

function getMetaContent(root: HtmlNode, key: string): string {
  let result = "";

  function visit(node: HtmlNode): void {
    if (result) return;

    if (
      node.tagName === "meta" &&
      (
        getAttribute(node, "property") === key ||
        getAttribute(node, "name") === key
      )
    ) {
      result = getAttribute(node, "content").trim();
      return;
    }

    for (const child of node.childNodes ?? []) visit(child);
  }

  visit(root);
  return result;
}

const IGNORED_TAGS = new Set([
  "script", "style", "nav", "footer", "header", "aside",
  "form", "noscript", "svg", "iframe", "button",
]);

function textContent(node: HtmlNode): string {
  if (IGNORED_TAGS.has(node.tagName ?? "")) return "";
  if (node.nodeName === "#text") return node.value ?? "";

  return (node.childNodes ?? [])
    .map(textContent)
    .join(" ");
}

function collectParagraphs(node: HtmlNode, output: string[]): void {
  if (IGNORED_TAGS.has(node.tagName ?? "")) return;

  if (node.tagName === "p") {
    const value = textContent(node).replace(/\s+/g, " ").trim();
    if (value.length >= 40) output.push(value);
    return;
  }

  for (const child of node.childNodes ?? []) {
    collectParagraphs(child, output);
  }
}

export function extractArticle(html: string): {
  title: string;
  content: string;
} {
  const document = parse(html) as unknown as HtmlNode;

  const titleNode = findFirst(document, "title");
  const title =
    getMetaContent(document, "og:title") ||
    getMetaContent(document, "twitter:title") ||
    (titleNode ? textContent(titleNode).replace(/\s+/g, " ").trim() : "");

  const root =
    findFirst(document, "article") ??
    findFirst(document, "main") ??
    findFirst(document, "body") ??
    document;

  const paragraphs: string[] = [];
  collectParagraphs(root, paragraphs);

  let content = paragraphs.join("\n\n");

  if (content.length < 500) {
    content = textContent(root).replace(/\s+/g, " ").trim();
  }

  content = content.slice(0, MAX_ARTICLE_CHARS).trim();

  if (title.length < 2 || content.length < 500) {
    throw new Error("無法取得足夠的文章正文，已拒絕交給 AI 推測。");
  }

  return { title, content };
}

export async function fetchArticle(url: string): Promise<ArticleContent> {
  const validatedUrl = validateArticleUrl(url);

  const response = await withRetry(async () => {
    const result = await fetch(validatedUrl, {
      headers: {
        "user-agent": "gta-vi-intelligence-hub article reader",
        accept: "text/html",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
    if (result.status === 429 || result.status >= 500) {
      throw new RetryableRequestError(`文章讀取暫時失敗：HTTP ${result.status}`);
    }
    if (!result.ok) throw new Error(`文章讀取失敗：HTTP ${result.status}`);
    return result;
  }, { shouldRetry: isTransientIoError });

  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.toLowerCase().includes("text/html")) {
    throw new Error("文章回應不是 HTML，已拒絕解析。");
  }

  const html = await readLimitedResponse(response);
  const article = extractArticle(html);

  return {
    ...article,
    url: validatedUrl.toString(),
  };
}
