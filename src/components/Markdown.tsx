/**
 * Markdown 的安全渲染。把 marked 的語法樹直接轉成 React 元素，不產生 HTML 字串：
 * - 只會輸出下面列出的元素與屬性；文字與屬性值由 React 跳脫。
 * - 原始 HTML（區塊或行內標籤）一律丟棄，不做「清理後保留」。
 * - 連結與圖片網址依通訊協定白名單檢查，不合格時只留文字。
 */
import { Fragment, type ReactNode } from "react";
import { marked, type Token, type Tokens } from "marked";

marked.use({
  extensions: [{
    name: "spoiler",
    level: "block",
    start(source) {
      const index = source.search(/^:::spoiler(?:\s|$)/m);
      return index < 0 ? undefined : index;
    },
    tokenizer(source) {
      const match = /^:::spoiler(?:\s+([^\n]+))?\n([\s\S]*?)\n:::(?:\n|$)/.exec(source);
      if (!match) return undefined;
      return {
        type: "spoiler",
        raw: match[0],
        title: match[1] || "劇情暴雷，點擊顯示",
        tokens: this.lexer.blockTokens(match[2]!),
      } as Token;
    },
  }],
});

const PROTOCOLS = { link: ["https", "http", "mailto"], image: ["https"] } as const;

/** 可放行的網址回傳編碼後字串，否則回傳 null。沒有通訊協定的站內相對路徑可放行。 */
export function safeUrl(url: string, kind: keyof typeof PROTOCOLS): string | null {
  // 先還原可能藏在協定裡的 HTML 字元參照（含 &colon;、&Tab;、&NewLine;），再判斷。
  const value = url.trim().replace(/&(?:colon|tab|newline);/gi, (m) => ({ "&colon;": ":", "&tab;": "\t", "&newline;": "\n" })[m.toLowerCase()]!);
  // 瀏覽器會忽略網址中的控制字元、把反斜線當斜線，這類寫法直接拒絕。
  // 協定部分含百分比編碼（如 %6aavascript:、java%0ascript:）屬混淆寫法，一律拒絕。
  if (!value || value.startsWith("//") || /^[a-z0-9+.-]*%[0-9a-f]{2}[a-z0-9+.-]*:/i.test(value) || [...value].some((c) => c < " " || c === "\u007f" || c === "\\")) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1]?.toLowerCase();
  // 圖片只允許 HTTPS 絕對網址；相對路徑只放行給連結（站內路徑、錨點）。
  if (kind === "image" && scheme !== "https") return null;
  if (scheme && !(PROTOCOLS[kind] as readonly string[]).includes(scheme)) return null;
  try {
    return encodeURI(value).replace(/%25/g, "%");
  } catch {
    return null;
  }
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™",
  hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", times: "×",
};

/** 還原常見的 HTML 字元參照；不認得的照原文顯示。 */
function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] !== "#") return NAMED[ref] ?? whole;
    const code = ref[1]?.toLowerCase() === "x" ? parseInt(ref.slice(2), 16) : Number(ref.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const render = (tokens: Token[]): ReactNode[] => tokens.map((t, i) => <Fragment key={i}>{node(t)}</Fragment>);

function node(token: Token): ReactNode {
  switch (token.type) {
    case "space":
    case "def":
    case "html":
      return null;
    case "hr":
      return <hr />;
    case "br":
      return <br />;
    case "escape":
      return token.text;
    case "text":
      return (token as Tokens.Text).tokens ? render((token as Tokens.Text).tokens!) : decode(token.text);
    case "paragraph":
      return <p>{render(token.tokens!)}</p>;
    case "heading": {
      const Tag = `h${token.depth}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      return <Tag>{render(token.tokens!)}</Tag>;
    }
    case "strong":
      return <strong>{render(token.tokens!)}</strong>;
    case "em":
      return <em>{render(token.tokens!)}</em>;
    case "del":
      return <del>{render(token.tokens!)}</del>;
    case "spoiler": {
      const spoiler = token as Token & { title: string; tokens: Token[] };
      return (
        <details>
          <summary>{decode(spoiler.title)}</summary>
          {render(spoiler.tokens)}
        </details>
      );
    }
    case "blockquote":
      return <blockquote>{render(token.tokens!)}</blockquote>;
    case "codespan":
      return <code>{token.text}</code>;
    case "code": {
      const lang = (token as Tokens.Code).lang?.match(/^\S+/)?.[0];
      return (
        <pre>
          <code className={lang ? `language-${lang}` : undefined}>{`${token.text.replace(/\n$/, "")}\n`}</code>
        </pre>
      );
    }
    case "list": {
      const list = token as Tokens.List;
      const items = list.items.map((item, i) => <li key={i}>{render(item.tokens)}</li>);
      if (!list.ordered) return <ul>{items}</ul>;
      return <ol start={list.start === 1 || list.start === "" ? undefined : list.start}>{items}</ol>;
    }
    case "checkbox":
      return (
        <>
          <input type="checkbox" checked={(token as Tokens.Checkbox).checked} disabled readOnly />{" "}
        </>
      );
    case "table": {
      const table = token as Tokens.Table;
      return (
        <table>
          <thead>
            <tr>
              {table.header.map((cell, i) => (
                <th key={i} align={cell.align ?? undefined}>{render(cell.tokens)}</th>
              ))}
            </tr>
          </thead>
          {table.rows.length > 0 && (
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i} align={cell.align ?? undefined}>{render(cell.tokens)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          )}
        </table>
      );
    }
    case "link": {
      const link = token as Tokens.Link;
      const href = safeUrl(decode(link.href), "link");
      const children = render(link.tokens);
      return href ? <a href={href} title={link.title ? decode(link.title) : undefined}>{children}</a> : <>{children}</>;
    }
    case "image": {
      const image = token as Tokens.Image;
      const src = safeUrl(decode(image.href), "image");
      const alt = decode(image.text);
      // 靜態輸出沒有圖片最佳化服務，使用原生 img。
      // lazy 同時避免 React 產生 preload，讓圖片不會在讀者打開攻略前就被其他頁面抓取。
      // eslint-disable-next-line @next/next/no-img-element
      return src ? <img loading="lazy" src={src} alt={alt} title={image.title ? decode(image.title) : undefined} /> : alt;
    }
    default:
      // 不認得的語法只當純文字顯示。
      return token.raw;
  }
}

export function Markdown({ source }: { source: string }) {
  return <>{render(marked.lexer(source))}</>;
}
