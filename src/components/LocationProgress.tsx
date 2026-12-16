"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";

type LocationItem = { id: string; titleZh: string; summaryZh: string };

const STORAGE_KEY = "gta-vi-location-progress-v1";
const CHANGE_EVENT = "gta-vi-location-progress-change";

function readProgress(): string {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return JSON.stringify(Array.isArray(stored) && stored.every((id) => typeof id === "string") ? stored : []);
  } catch {
    return "[]";
  }
}

function subscribeProgress(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

export function LocationProgress({ locations }: { locations: LocationItem[] }) {
  const snapshot = useSyncExternalStore(subscribeProgress, readProgress, () => "[]");
  const [storageFallback, setStorageFallback] = useState<string[] | null>(null);
  const visited = storageFallback ?? JSON.parse(snapshot) as string[];

  function toggle(id: string) {
    const next = visited.includes(id) ? visited.filter((item) => item !== id) : [...visited, id];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setStorageFallback(null);
    } catch {
      // Keep progress for this page session when browser storage is unavailable.
      setStorageFallback(next);
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return (
    <section aria-labelledby="location-progress-heading" className="space-y-4">
      <div>
        <h2 id="location-progress-heading" className="text-xl font-bold">地點探索進度</h2>
        <p className="text-sm text-muted">進度只保存在這個瀏覽器，不會上傳。</p>
      </div>
      {locations.length === 0 ? (
        <p className="text-sm text-muted">目前沒有可追蹤的已收錄地點。</p>
      ) : (
        <ul className="space-y-3">
          {locations.map((location) => {
            const isVisited = visited.includes(location.id);
            return (
              <li key={location.id} className="flex flex-wrap items-start justify-between gap-3 border border-line bg-panel p-4">
                <div className="min-w-0 flex-1">
                  <Link href={`/intel/${location.id}/`} className="font-bold text-signal underline">
                    {location.titleZh}
                  </Link>
                  <p className="mt-1 text-sm text-muted">{location.summaryZh}</p>
                </div>
                <button
                  type="button"
                  aria-pressed={isVisited}
                  onClick={() => toggle(location.id)}
                  className="border border-line px-3 py-2 text-sm hover:border-signal"
                >
                  {isVisited ? "已探索" : "標記已探索"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
