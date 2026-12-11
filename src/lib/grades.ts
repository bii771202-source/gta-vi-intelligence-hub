import type { Grade } from "./types";

export const GRADE_INFO: Record<Grade, { label: string; rule: string }> = {
  S: { label: "官方確認", rule: "Rockstar 或發行商 Take-Two 的官方頁面、公告、支援文件。" },
  A: { label: "遊戲實測", rule: "本站或貢獻者在遊戲中重現，並記錄平台、版本與步驟。" },
  B: { label: "多方佐證", rule: "至少兩個彼此獨立的來源說法一致。" },
  C: { label: "單一玩家情報", rule: "只有一個玩家或媒體來源，尚未交叉比對。" },
  D: { label: "未證實爆料", rule: "匿名爆料、推測或無法查證的說法。" },
  X: { label: "否定或過期", rule: "已被官方否定、被新資訊取代，或時效已過。" },
};
