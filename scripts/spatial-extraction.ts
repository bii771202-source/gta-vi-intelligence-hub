import { places } from "../src/lib/places.ts";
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

function hasLocationContext(value: string, quote: string): boolean {
  const escaped = escapeRegExp(value);
  if (new RegExp("\\b" + escaped + "\\s*(?:[—–-]|is|was)\\s*(?:a |the )?(?:city|town|island|region|district|state)\\s+(?:in|of|near)\\b", "i").test(quote)) return true;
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
      const match = new RegExp("\\b(" + english + ")\\s*(?:[—–-]|is|was)\\s*(?:a |the )?(?:city|town|island|region|district|state)\\s+(?:in|of|near)\\b", "i").exec(sentence);
      if (!match || found.has(english)) continue;
      const [candidate] = validateSpatialCandidates([{ field: "locations", value: match[1], evidenceQuote: sentence }], text);
      found.set(english, candidate);
    }
  }
  return [...found.values()];
}
