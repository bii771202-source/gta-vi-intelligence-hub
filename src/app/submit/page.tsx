import type { Metadata } from "next";

export const metadata: Metadata = { title: "提交情報" };

export default function SubmitPage() {
  const repo = process.env.NEXT_PUBLIC_REPO_URL;
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">提交情報</h1>
      <p>找到值得收錄的攻略、彩蛋或技巧？請提供原始網址、重點摘要，以及你是否親自在遊戲中試過。</p>
      <ul className="list-disc pl-5 text-muted">
        <li>只提交公開可瀏覽的內容，請勿貼上整篇文章或影片逐字稿。</li>
        <li>送出後會由維護者查證、分級，再決定是否收錄。</li>
      </ul>
      {repo ? (
        <a href={`${repo}/issues/new?template=intel.yml`} className="inline-block bg-signal px-5 py-3 font-bold text-ink">
          在 GitHub 提交（需登入）
        </a>
      ) : (
        <p className="border border-dashed border-line p-4 text-muted">
          尚未連結 GitHub Repository。部署到 GitHub Pages 後，這裡會出現提交按鈕。
        </p>
      )}
    </div>
  );
}
