/** 重複資料辨識：網址正規化 + 英文標題相似度。 */
const TRACKING = /^(utm_.*|fbclid|gclid|igsh|si|feature|ref|ref_src)$/i;

export function normalizeUrl(input: string): string {
  const u = new URL(input.trim());
  u.protocol = "https:";
  u.hostname = u.hostname.toLowerCase().replace(/^(www|m|old)\./, "");
  u.hash = "";
  if (u.hostname === "youtu.be") {
    const v = u.pathname.slice(1);
    u.hostname = "youtube.com";
    u.pathname = "/watch";
    u.searchParams.set("v", v);
  }
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING.test(key)) u.searchParams.delete(key);
  }
  u.searchParams.sort();
  u.pathname = u.pathname.replace(/\/+$/, "") || "/";
  return u.toString();
}

function words(title: string): Set<string> {
  return new Set(title.toLowerCase().match(/[a-z0-9]+|[一-鿿]/g) ?? []);
}

export function titleSimilarity(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared);
}
