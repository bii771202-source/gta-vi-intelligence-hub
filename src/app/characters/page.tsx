import type { Metadata } from "next";
import { GradeBadge } from "@/components/GradeBadge";
import { getPublicEntries } from "@/lib/data";
import { VERIFICATION_LABEL } from "@/lib/types";

export const metadata: Metadata = {
  title: "角色資料",
  description: "GTA VI 角色資料與官方來源。",
};

export default function CharactersPage() {
  const characters = getPublicEntries().filter((entry) => entry.category === "characters");

  return (
    <section className="max-w-4xl space-y-6">
      <header className="space-y-3">
        <p className="text-sm text-signal">CHARACTERS</p>
        <h1 className="font-display text-4xl font-bold">角色資料</h1>
        <p className="text-sm text-muted">
          角色描述依已列出的來源整理；目前收錄內容尚未經人工審核。
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {characters.map((character) => (
          <article key={character.id} className="space-y-4 border border-line bg-panel p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">{character.titleZh}</h2>
                {character.tags.includes("主角") && (
                  <p className="mt-1 text-sm text-muted">角色定位：主角</p>
                )}
              </div>
              <GradeBadge grade={character.credibility} withLabel />
            </div>
            <p className="whitespace-pre-line text-sm leading-7">{character.summaryZh}</p>
            <p className="text-xs text-muted">
              查證狀態：{character.verificationStatus
                ? VERIFICATION_LABEL[character.verificationStatus]
                : "未設定"}
            </p>
            <div className="border-t border-line pt-3">
              <h3 className="text-xs text-muted">原始來源</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {character.sources.map((source) => (
                  <li key={source.url}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-signal underline"
                    >
                      {source.titleOriginal}
                    </a>
                    <span className="block text-xs text-muted">
                      {source.sourceName}・查閱於 {source.retrievedAt}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
