import { XMLParser, XMLValidator } from "fast-xml-parser";

/** 解析 RSS 2.0 / Atom 的標題、連結、日期、摘要與文章內容。 */
export interface FeedItem {
  title: string;
  url: string;
  publishedAt: string | null;
  summary?: string;
  content?: string;
}

type XmlRecord = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  cdataPropName: "__cdata",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
});

function asRecord(value: unknown): XmlRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  return value as XmlRecord;
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function readText(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }

  const record = asRecord(value);
  if (!record) return "";

  const text = record["#text"];
  const cdata = record.__cdata;

  if (typeof text === "string" || typeof text === "number") {
    return String(text).trim();
  }

  if (typeof cdata === "string") {
    return cdata.trim();
  }

  return "";
}

function readContent(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }

  const record = asRecord(value);
  if (!record) return "";

  const text = readText(value);
  if (text) return text;

  return "";
}

function limitText(value: string, maxLength: number): string {
  return value.slice(0, maxLength);
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname)
    );
  } catch {
    return false;
  }
}

function readLink(value: unknown): string {
  const links = asArray(value);

  // Atom 可能有多個 link，優先使用 alternate。
  const selected =
    links.find((link) => {
      const record = asRecord(link);
      return !record?.["@_rel"] || record["@_rel"] === "alternate";
    }) ?? links[0];

  const record = asRecord(selected);

  if (record) {
    return readText(record["@_href"]) || readText(record["#text"]);
  }

  return readText(selected);
}

function readItems(parsed: XmlRecord): unknown[] {
  const rss = asRecord(parsed.rss);
  const channel = asRecord(rss?.channel);

  if (channel && channel.item !== undefined) {
    return asArray(channel.item);
  }

  // 相容部分直接將 item 放在 rss 底下的 Feed。
  if (rss && rss.item !== undefined) {
    return asArray(rss.item);
  }

  const feed = asRecord(parsed.feed);

  if (feed && feed.entry !== undefined) {
    return asArray(feed.entry);
  }

  return [];
}

export function parseFeed(xml: string): FeedItem[] {
  // 限制 XML 大小，避免過大的 Feed 消耗過多記憶體與解析時間。
  const MAX_XML_BYTES = 2 * 1024 * 1024;

  if (new TextEncoder().encode(xml).byteLength > MAX_XML_BYTES) {
    throw new Error("XML 內容超過 2 MiB 上限");
  }
  if (!xml.trim()) {
    throw new Error("XML 內容為空");
  }

  // 不接受 DTD 或自訂 Entity 宣告，避免外部實體及實體擴展風險。
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new Error("XML 不允許 DOCTYPE 或 ENTITY 宣告");
  }

  const validation = XMLValidator.validate(xml);

  if (validation !== true) {
    throw new Error("XML 格式錯誤");
  }

  const parsed = parser.parse(xml) as XmlRecord;
  const items = readItems(parsed);

  return items.flatMap((value) => {
    const item = asRecord(value);
    if (!item) return [];

    const title = readText(item.title);
    const url = readLink(item.link);

    const rawDate = readText(
      item.pubDate ?? item.published ?? item.updated,
    );

    const time = rawDate ? Date.parse(rawDate) : Number.NaN;
    const summary = readContent(item.description ?? item.summary);
    const content = readContent(
      item["content:encoded"] ?? item.content ?? item.description ?? item.summary,
    );

    if (!title || !isHttpUrl(url)) return [];
    return [{
      title,
      url,
      publishedAt: Number.isNaN(time)
        ? null
        : new Date(time).toISOString().slice(0, 10),
      ...(summary ? { summary: limitText(summary, 3000) } : {}),
      ...(content ? { content: limitText(content, 10000) } : {}),
    }];
  });
}
