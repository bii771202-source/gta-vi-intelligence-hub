import { place, normalizeLabels } from "./places.ts";
export interface SpatialInfoItem {
  locations?: unknown;
  mapInfo?: unknown;
  locationTranslations?: {
    original: string;
    traditionalChinese: string;
    kind: "proper_name" | "location_description";
    spatialValue: string;
  }[];
  spatialEvidence?: SpatialEvidenceItem[];
  sources?: {
    sourceRef?: string;
    sourceName?: string;
    titleOriginal: string;
    url: string;
  }[];
}

export interface SpatialEvidenceItem {
  field: "locations" | "mapInfo";
  value: string;
  sourceRef: string;
  evidenceQuote?: string;
}

interface SpatialEvidenceSource {
  sourceRef?: string;
  relation?: string;
}

/** Converts authored spatial metadata to text while treating blanks as absent. */
export function spatialInfoText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (Array.isArray(value)) {
    return value.map(spatialInfoText).filter(Boolean).join("、");
  }
  if (value && typeof value === "object") {
    return Object.entries(value)
      .map(([key, child]) => {
        const text = spatialInfoText(child);
        return text ? `${key.trim()}: ${text}` : "";
      })
      .filter(Boolean)
      .join("；");
  }
  return "";
}

export function hasSpatialInformation(value: unknown): boolean {
  return spatialInfoText(value).length > 0;
}

export function spatialDetails(item: SpatialInfoItem): {
  label: string;
  value: string;
  sources: NonNullable<SpatialInfoItem["sources"]>;
}[] {
  const translationByValue = new Map((item.locationTranslations ?? []).map((translation) => [
    translation.spatialValue,
    `${translation.original}（${translation.traditionalChinese}${translation.kind === "location_description" ? "；地點描述，非正式地名" : ""}）`,
  ]));
  const displaySpatial = (value: unknown, translate: boolean): string => {
    if (typeof value === "string") {
      const trimmed = value.trim();
      const term = place(trimmed);
      if (term) return (trimmed.toLowerCase()===term.english.toLowerCase()?trimmed:term.english) + "（" + term.zh + "）";
      if (!translate) return normalizeLabels(trimmed);
      const authored = translationByValue.get(trimmed);
      return authored ? normalizeLabels(authored) : trimmed + "（譯名待確認）";
    }
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    if (Array.isArray(value)) return value.map((child) => displaySpatial(child, translate)).filter(Boolean).join("、");
    if (value && typeof value === "object") {
      return Object.entries(value).map(([key, child]) => {
        const text = displaySpatial(child, translate);
        return text ? `${key.trim()}: ${text}` : "";
      }).filter(Boolean).join("；");
    }
    return "";
  };
  return ([
    { label: "地點", field: "locations", value: displaySpatial(item.locations, true) },
    { label: "地圖資訊", field: "mapInfo", value: displaySpatial(item.mapInfo, false) },
  ] as const)
    .filter((detail) => detail.value.length > 0)
    .map((detail) => {
      const refs = new Set((item.spatialEvidence ?? [])
        .filter((evidence) => evidence.field === detail.field)
        .map((evidence) => evidence.sourceRef));
      return {
        label: detail.label,
        value: detail.value,
        sources: (item.sources ?? []).filter((source) => source.sourceRef && refs.has(source.sourceRef)),
      };
    });
}

export function hasPublishableSpatialInformation(item: SpatialInfoItem): boolean {
  return hasSpatialInformation(item.locations) || hasSpatialInformation(item.mapInfo);
}

/** Flatten meaningful leaf values so each can be tied to a specific source. */
export function spatialInfoValues(value: unknown): string[] {
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  if (typeof value === "number") return Number.isFinite(value) ? [String(value)] : [];
  if (Array.isArray(value)) return value.flatMap(spatialInfoValues);
  if (value && typeof value === "object") return Object.values(value).flatMap(spatialInfoValues);
  return [];
}

/**
 * Checks provenance without considering source readability. Every meaningful
 * leaf must be supported by a direct raw source with an unambiguous sourceRef.
 */
export function spatialEvidenceProblems(
  item: SpatialInfoItem & { spatialEvidence?: SpatialEvidenceItem[] },
  sources: SpatialEvidenceSource[],
): string[] {
  const problems: string[] = [];
  const evidence = item.spatialEvidence ?? [];
  const fields = ["locations", "mapInfo"] as const;
  const leaves = new Map(fields.map((field) => [field, spatialInfoValues(item[field])]));
  const sourceRefs = new Map<string, SpatialEvidenceSource[]>();

  for (const source of sources) {
    if (!source.sourceRef) continue;
    sourceRefs.set(source.sourceRef, [...(sourceRefs.get(source.sourceRef) ?? []), source]);
  }

  for (const field of fields) {
    for (const value of leaves.get(field) ?? []) {
      const supported = evidence.some((itemEvidence) => {
        const matches = sourceRefs.get(itemEvidence.sourceRef) ?? [];
        return itemEvidence.field === field && itemEvidence.value === value &&
          matches.length === 1 && !matches[0]!.relation;
      });
      if (!supported) problems.push(`${field} 值「${value}」缺少有效的直接來源參照`);
    }
  }

  for (const itemEvidence of evidence) {
    const matches = sourceRefs.get(itemEvidence.sourceRef) ?? [];
    if (matches.length !== 1) {
      problems.push(`空間來源參照「${itemEvidence.sourceRef}」不存在或不唯一`);
    } else if (matches[0]!.relation) {
      problems.push(`空間來源參照「${itemEvidence.sourceRef}」不是直接來源`);
    }
    if (!(leaves.get(itemEvidence.field) ?? []).includes(itemEvidence.value)) {
      problems.push(`${itemEvidence.field} 的空間來源證據沒有對應欄位值「${itemEvidence.value}」`);
    }
    if (itemEvidence.evidenceQuote && !itemEvidence.evidenceQuote.includes(itemEvidence.value)) {
      problems.push(`${itemEvidence.field} 的證據引句沒有包含欄位值「${itemEvidence.value}」`);
    }
  }

  return [...new Set(problems)];
}

/** Translation labels may annotate existing locations, but cannot introduce one. */
export function locationTranslationProblems(item: SpatialInfoItem): string[] {
  const existingLocations = new Set(spatialInfoValues(item.locations));
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const translation of item.locationTranslations ?? []) {
    if (!existingLocations.has(translation.spatialValue)) {
      problems.push(`地點翻譯「${translation.original}」未對應既有 locations 值「${translation.spatialValue}」`);
    }
    if (seen.has(translation.spatialValue)) {
      problems.push(`locations 值「${translation.spatialValue}」有重複翻譯`);
    }
    seen.add(translation.spatialValue);
  }
  return problems;
}
