import { GRADE_INFO } from "@/lib/grades";
import type { Grade } from "@/lib/types";

// 外框樣式本身代表確定程度：實心 → 外框 → 虛線 → 劃掉。
const STYLE: Record<Grade, string> = {
  S: "bg-signal text-ink border-signal",
  A: "bg-paper text-ink border-paper",
  B: "text-signal border-signal",
  C: "text-muted border-muted",
  D: "text-flare border-flare border-dashed",
  X: "text-muted border-line line-through decoration-2",
};

export function GradeBadge({ grade, withLabel = false }: { grade?: Grade; withLabel?: boolean }) {
  if (!grade) {
    return <span className="inline-flex shrink-0 items-center text-xs text-muted">未評級</span>;
  }
  const { label } = GRADE_INFO[grade];
  return (
    <span className="inline-flex shrink-0 items-center gap-2">
      <span
        className={`font-display grid size-7 place-items-center border-2 text-lg font-bold leading-none ${STYLE[grade]}`}
        title={`${grade}：${label}`}
        aria-hidden="true"
      >
        {grade}
      </span>
      <span className={withLabel ? "text-sm text-muted" : "sr-only"}>
        <span className="sr-only">可信度 {grade}：</span>
        {label}
      </span>
    </span>
  );
}
