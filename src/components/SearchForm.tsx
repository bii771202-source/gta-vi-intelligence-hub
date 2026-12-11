"use client";

import { useRouter } from "next/navigation";

export function SearchForm() {
  const router = useRouter();
  return (
    <form
      role="search"
      className="flex max-w-2xl border-2 border-line focus-within:border-signal"
      onSubmit={(event) => {
        event.preventDefault();
        const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
        router.push(q ? `/search/?q=${encodeURIComponent(q)}` : "/search/");
      }}
    >
      <label htmlFor="home-q" className="sr-only">
        搜尋全站情報
      </label>
      <input
        id="home-q"
        name="q"
        type="search"
        placeholder="搜尋金錢、車輛、地點"
        className="min-w-0 flex-1 bg-panel px-4 py-3 outline-none"
      />
      <button className="bg-signal px-6 font-bold text-ink">搜尋</button>
    </form>
  );
}
