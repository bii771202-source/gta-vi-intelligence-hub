// Site terminology only. Never infer spatial evidence from a glossary hit.
export const places = [
  ["Leonida Keys", "雷歐奈達群島"],
  ["Leonida", "雷歐奈達州", "里奧奈達"],
  ["Vice City", "罪惡市", "罪惡城市", "罪惡城"],
  ["Grassrivers", "格拉斯里弗斯"],
  ["Port Gellhorn", "蓋爾霍恩港"],
  ["Ambrosia", "安布羅西亞"],
  ["Mount Kalaga", "卡拉加山"],
  ["Ocean Beach", "海洋海灘"],
  ["Malibu Club", "馬利布俱樂部"],
] as const;

const fold = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export function place(text: string) {
  const key = fold(text);
  const row = places.find(names => names.some(n => fold(n) === key));
  return row && { english: row[0], zh: row[1] };
}

export function normalizeLabels(text: string) {
  for (const [, zh, ...aliases] of places) {
    for (const alias of aliases) text = text.replaceAll(alias, zh);
  }
  return text;
}

export function placePrompt(text: string) {
  return places.filter(([name]) => new RegExp("\\b" + name + "\\b", "i").test(text))
    .map(([name, zh]) => name + "=" + zh).join("、");
}

export function ocrPlace(text: string) {
  const clean = fold(text).replace(/[|1]/g, "i").replaceAll("0", "o");
  const key = (s: string) => fold(s).replace(/[il]/g, "i");
  return place(text) ?? places.filter(([name]) => key(name) === key(clean))
    .map(([name]) => place(name))[0];
}
