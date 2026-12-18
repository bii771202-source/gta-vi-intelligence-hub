import { place, places } from "../src/lib/places.ts";
import { z } from "zod";

const candidateSchema = z.strictObject({
  field: z.enum(["locations", "mapInfo"]),
  value: z.string().trim().min(1).max(200),
  evidenceQuote: z.string().trim().min(1).max(400),
});

export type SpatialCandidate = z.infer<typeof candidateSchema>;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const definitionSuffix = "\\s*(?:[—–-]|is|was)\\s*(?:a |the )?(?:city|town|island|region|district|state)\\s+(?:(?:featured|located)\\s+)?(?:in|of|near)\\b";

function hasLocationContext(value: string, quote: string): boolean {
  const escaped = escapeRegExp(value);
  if(/[一-鿿]/.test(value)&&place(value)){
    return new RegExp("(?:^|[，。；：、！？」\\s])"+escaped+"(?:位於|座落在|在)(?:地圖)?(?:東南|西南|東北|西北|東邊|西邊|南邊|北邊|中部|北部|南部|東部|西部)(?=$|[，。；、！？」\\s])").test(quote);
  }
  if (new RegExp("\\b" + escaped + definitionSuffix, "i").test(quote)) return true;
  const nameAfterPreposition = new RegExp(
    `\\b(?:in|at|near|within|inside|outside|north of|south of|east of|west of|located in|located at|located near|part of|home to)\\s+(?:the\\s+)?${escaped}\\b`,
    "i",
  );
  const namedGeographicFeature = new RegExp(
    `\\b${escaped}\\b(?:\\s*[,—-]?\\s*(?:is|was|are|the)\\s+)?\\s+(?:city|town|state|region|island|county|district|neighborhood|neighbourhood|road|street|beach|airport|bridge|port|river|lake|highway|building|landmark)\\b`,
    "i",
  );
  const featureOfName = new RegExp(
    `\\b(?:city|town|state|region|island|county|district|neighborhood|neighbourhood|road|street|beach|airport|bridge|port|river|lake|highway|building|landmark)\\s+of\\s+(?:the\\s+)?${escaped}\\b`,
    "i",
  );
  const geographicFeatureBeforeName = new RegExp(
    `\\b(?:city|town|state|region|island|county|district|neighborhood|neighbourhood|road|street|beach|airport|bridge|port|river|lake|highway|building|landmark)\\s+(?:named\\s+)?(?:the\\s+)?${escaped}\\b`,
    "i",
  );
  return nameAfterPreposition.test(quote) || namedGeographicFeature.test(quote) || featureOfName.test(quote) || geographicFeatureBeforeName.test(quote);
}

/**
 * Accepts only model proposals that point to verbatim article text and include
 * explicit geographic/map wording. Invalid proposals fail the whole intake.
 */
export function validateSpatialCandidates(
  input: unknown,
  articleText: string,
): SpatialCandidate[] {
  const parsed = z.array(candidateSchema).max(30).parse(input);
  const seen = new Set<string>();

  for (const candidate of parsed) {
    if (!articleText.includes(candidate.evidenceQuote)) {
      throw new Error(`空間證據引句不在原文中：${candidate.evidenceQuote}`);
    }
    if (!candidate.evidenceQuote.includes(candidate.value)) {
      throw new Error(`空間值「${candidate.value}」不在其證據引句內`);
    }
    if (candidate.field === "locations" && !hasLocationContext(candidate.value, candidate.evidenceQuote)) {
      throw new Error(`地點「${candidate.value}」的原文引句沒有明確地理語境`);
    }
    if (candidate.field === "mapInfo" && !/\b(?:map|mini[- ]?map|marker|marked|pin|gps|map icon)\b/i.test(candidate.evidenceQuote)) {
      throw new Error(`地圖資訊「${candidate.value}」的原文引句未提及地圖標示`);
    }
    const key = `${candidate.field}\0${candidate.value}`;
    if (seen.has(key)) throw new Error(`重複的空間資料：${candidate.field}「${candidate.value}」`);
    seen.add(key);
  }

  return parsed;
}

// A glossary entry alone is not evidence. Require an explicit geographic definition.
export function definedPlaces(text: string): SpatialCandidate[] {
  const found = new Map<string, SpatialCandidate>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    if (sentence.length > 400) continue;
    for (const [english] of places) {
      const match = new RegExp("\\b(" + english + ")" + definitionSuffix, "i").exec(sentence);
      if (!match || found.has(english)) continue;
      const [candidate] = validateSpatialCandidates([{ field: "locations", value: match[1], evidenceQuote: sentence }], text);
      found.set(english, candidate);
    }
  }
  return [...found.values()];
}

// Split before inference. Never combine unrelated lines (including subtitle cues).
export function evidenceSegments(content: string) {
  const segments = new Set<string>();
  for (const line of content.split(/\r?\n|(?<=[.!?。！？])\s+/u)) {
    const sentence = line.trim();
    for (let start = 0; start < sentence.length; start += 300) {
      const quote = sentence.slice(start, start + 400).trim();
      if (quote) segments.add(quote);
      if (start + 400 >= sentence.length) break;
    }
  }
  return [...segments];
}

export function groundedNames(segments: string[]) {
  return segments.flatMap((evidenceQuote, segment) => places.flatMap(([english,zh]) => {
    if(evidenceQuote.includes(zh)&&hasLocationContext(zh,evidenceQuote))return [{field:"locations",value:zh as string,segment}];
    const value = new RegExp("\\b"+escapeRegExp(english)+"\\b","i").exec(evidenceQuote)?.[0];
    if (!value || !hasLocationContext(value,evidenceQuote)) return [];
    return [{field:"locations",value,segment}];
  }));
}

const selection = z.strictObject({
  field: z.enum(["locations", "mapInfo"]),
  value: z.string().trim().min(1).max(200),
  segment: z.number().int().nonnegative(),
});

export async function groundAnalysis(content: string, segments: string[],
  generate: (feedback: string) => Promise<Record<string, unknown>>) {
  let feedback = "";
  for (;;) {
    const output = await generate(feedback);
    try {
      const proposals = z.array(selection).max(30).parse(output.spatialCandidates);
      if (!feedback && !proposals.length && groundedNames(segments).length) {
        throw Error("原文有地理語境，請檢查漏選的片段");
      }
      const candidates = proposals.map(({field, value, segment}) => {
        const evidenceQuote = segments[segment];
        if (!evidenceQuote) throw Error("片段編號不存在");
        // Resolve a translated glossary label only to a unique spelling in this very segment.
        const name = place(value)?.english;
        const matches = name ? [...evidenceQuote.matchAll(new RegExp("\\b"+escapeRegExp(name)+"\\b","gi"))] : [];
        if (!evidenceQuote.includes(value) && matches.length===1) value=matches[0][0];
        return {field,value,evidenceQuote};
      });
      return {...output, spatialCandidates:validateSpatialCandidates(candidates,content)} as Record<string,unknown>;
    } catch (error) {
      if (feedback) throw error;
      const reason = error instanceof z.ZodError ? "欄位或片段編號格式錯誤" : String(error).split("：")[0];
      feedback = "上次驗證失敗："+reason+"。僅修正一次，請重新核對地理語境、原名及對應片段編號，刪除無法確認的候選。";
    }
  }
}
