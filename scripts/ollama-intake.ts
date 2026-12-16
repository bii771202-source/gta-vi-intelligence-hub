import path from "node:path";
import { pathToFileURL } from "node:url";

import { getSources } from "../src/lib/data.ts";
import { fetchArticle } from "./article.ts";
import { findDuplicate, INBOX } from "./lib.ts";
import { runOllamaIntake } from "./ollama-intake-runner.ts";

const ROOT = process.cwd();
const MODEL = "qwen2.5:3b";
const OLLAMA_URL = "http://127.0.0.1:11434/api/chat";
const TODAY = new Date().toISOString().slice(0, 10);

async function askOllama(title: string, content: string, sourceRef: string) {
  const prompt = `你是 GTA VI 情報整理器。只能根據提供的文章內容回答，不可使用常識補充、不可推測、不可捏造遊戲機制或來源。
不得臆造地點名稱、地點關係、地圖內容或座標；文章未明確提供的地點與地圖資訊不要補寫。
請輸出一個 JSON 物件，欄位必須完全符合以下格式：
{
  "titleZh": "繁體中文標題",
  "summaryZh": "繁體中文摘要，清楚標明資訊來自本文，勿聲稱已獨立實測",
  "category": "tips",
  "tags": ["標籤"],
  "claims": [
    {
      "id": "英文小寫連字號 ID",
      "text": "一項可獨立理解的繁體中文主張",
      "sourceRefs": ["${sourceRef}"],
      "contentNature": "factual_claim"
    }
  ]
}
category 只能是：tips、money、vehicles、weapons、characters、locations、main-missions、side-missions、collectibles、easter-eggs、clothing、hairstyles、businesses、properties、activities。
逐項判斷 contentNature：文章明確當作事實報導的內容標 factual_claim；明確標示為社群猜測或玩家推論的內容標 community_speculation；明確標示為未證實消息或傳聞的內容標 rumor。不得把推測或傳聞改寫成事實。無法判斷性質時，不要產生該主張。分類只代表文章呈現方式，不代表內容已獲本站證實。每項主張都必須引用唯一來源 ${sourceRef}。至少一項主張。不得輸出 Markdown 或其他文字。
文章標題：${title}
文章全文：
${content}`;

  const response = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      format: "json",
      messages: [
        { role: "system", content: "你必須嚴格遵守 JSON 格式及來源限制。只輸出 JSON。" },
        { role: "user", content: prompt },
      ],
      options: { temperature: 0.1 },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) throw new Error(`Ollama 回應失敗：HTTP ${response.status}`);
  const result = await response.json() as { message?: { content?: string } };
  if (!result.message?.content) throw new Error("Ollama 沒有回傳內容。");
  return JSON.parse(result.message.content) as Record<string, unknown>;
}


async function main() {
  const results = await runOllamaIntake({
    root: ROOT,
    inbox: INBOX,
    processed: path.join(INBOX, "processed"),
    quarantine: path.join(INBOX, "quarantine"),
    sources: getSources(),
    findDuplicate,
    fetchArticle,
    generate: askOllama,
    today: () => TODAY,
  });

  if (results.length === 0) {
    console.log("沒有待處理項目。");
    return;
  }

  for (const result of results) {
    if (result.status === "processed") {
      console.log(`完成：${result.id}`);
    } else {
      console.error(`隔離 ${result.name}：${result.reason}`);
    }
  }
}

const invokedPath = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : "";

if (import.meta.url === invokedPath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
