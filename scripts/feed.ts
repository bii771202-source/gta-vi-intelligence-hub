/** 精簡的 RSS 2.0 / Atom 解析，只取標題、連結、日期。 */
export interface FeedItem { title: string; url: string; publishedAt: string | null }

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(s: string): string {
  return s
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex: string, n: string) => {
      const code = parseInt(n, hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, k: string) => ENTITIES[k]!)
    .trim();
}

const tag = (block: string, name: string) =>
  new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block)?.[1];

export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
  return blocks.flatMap((b) => {
    const title = decode(tag(b, "title") ?? "");
    const url = decode(tag(b, "link") ?? /<link\b[^>]*href="([^"]+)"/i.exec(b)?.[1] ?? "");
    const rawDate = decode(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? "");
    const time = Date.parse(rawDate);
    if (!title || !/^https?:\/\//i.test(url)) return [];
    return [{ title, url, publishedAt: Number.isNaN(time) ? null : new Date(time).toISOString().slice(0, 10) }];
  });
}
