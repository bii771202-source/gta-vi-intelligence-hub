import type { Metadata } from "next";
import fs from "node:fs";
import path from "node:path";
import { marked } from "marked";

export const metadata: Metadata = { title: "更新紀錄" };

export default function ChangelogPage() {
  const md = fs.readFileSync(path.join(process.cwd(), "CHANGELOG.md"), "utf8");
  return (
    <>
      <h1 className="text-3xl font-bold">更新紀錄</h1>
      <div className="prose-guide max-w-3xl" dangerouslySetInnerHTML={{ __html: marked.parse(md, { async: false }) }} />
    </>
  );
}
