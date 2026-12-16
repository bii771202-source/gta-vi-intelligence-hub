import fs from "node:fs";
import path from "node:path";

export type IntakeContentNature =
  | "factual_claim"
  | "community_speculation"
  | "rumor";

export function plainUrl(value: string): string {
  const match = value.match(/\]\((https:\/\/[^)]+)\)/);
  return match?.[1] ?? value;
}

export function inferContentNature(
  claims: readonly { contentNature: IntakeContentNature }[],
): IntakeContentNature {
  if (claims.some((claim) => claim.contentNature === "rumor")) return "rumor";
  if (claims.some((claim) => claim.contentNature === "community_speculation")) {
    return "community_speculation";
  }
  return "factual_claim";
}


export function moveFileExclusive(source: string, destination: string): void {
  fs.linkSync(source, destination);
  try {
    fs.unlinkSync(source);
  } catch (error) {
    try {
      fs.unlinkSync(destination);
    } catch {
      // 保留原始錯誤，避免掩蓋移除來源檔失敗的原因。
    }
    throw error;
  }
}

export function quarantineFileExclusive(
  source: string,
  destination: string,
  reason: string,
): string {
  const parsed = path.parse(destination);
  let index = 0;

  while (true) {
    const suffix = index === 0 ? "" : `-${index}`;
    const target = path.join(parsed.dir, `${parsed.name}${suffix}${parsed.ext}`);
    const reasonPath = `${target}.reason.txt`;

    try {
      fs.writeFileSync(reasonPath, `${reason}\n`, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        index++;
        continue;
      }
      throw error;
    }

    try {
      moveFileExclusive(source, target);
      return target;
    } catch (error) {
      try {
        fs.unlinkSync(reasonPath);
      } catch {
        // 保留原始錯誤。
      }

      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        index++;
        continue;
      }
      throw error;
    }
  }
}
