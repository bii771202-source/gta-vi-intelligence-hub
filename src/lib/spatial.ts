export interface SpatialInfoItem {
  locations?: unknown;
  mapInfo?: unknown;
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

export function spatialDetails(item: SpatialInfoItem): { label: string; value: string }[] {
  return [
    { label: "地點", value: spatialInfoText(item.locations) },
    { label: "地圖資訊", value: spatialInfoText(item.mapInfo) },
  ].filter((detail) => detail.value.length > 0);
}

export function hasPublishableSpatialInformation(item: SpatialInfoItem): boolean {
  return hasSpatialInformation(item.locations) || hasSpatialInformation(item.mapInfo);
}
