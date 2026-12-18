"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";

type LocationItem = { category:string; places:string[]; id: string; titleZh: string; summaryZh: string };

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

export function useRecords() {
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

  return {visited,toggle};
}

export function Marks({id}:{id:string}) {
  const {visited,toggle}=useRecords();
  return <div className="marks">{["完成","收藏"].map((label,i)=>{
    const key=(i?"star:":"done:")+id;
    const active=visited.includes(key);
    return <button type="button" key={key} aria-pressed={active} onClick={()=>toggle(key)}>{i?"★":"✓"} {active?"已":""}{label}</button>
  })}</div>
}

export function LocationProgress({ locations }: { locations: LocationItem[] }) {
  const {visited,toggle}=useRecords();
  const [category,setCategory]=useState("");
  const [area,setArea]=useState("");
  const [todo,setTodo]=useState(false);
  const filtered=locations.filter(l=>(!category || l.category===category)&&(!todo||!visited.includes(l.id)));
  const nodes=[...new Set(filtered.flatMap(l=>l.places))];
  const selected=nodes.includes(area)?area:"";
  const visible=filtered.filter(l=>!selected||l.places.includes(selected));
  return (
    <section aria-labelledby="location-progress-heading" className="space-y-4">
      <div>
        <h2 id="location-progress-heading" className="text-xl font-bold">地點探索進度</h2>
        <p className="text-sm text-muted">進度只保存在這個瀏覽器，不會上傳。</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <select aria-label="地點分類" className="rounded-lg bg-panel p-3" value={category} onChange={e=>{setCategory(e.target.value);setArea("")}}>
          <option value="">全部分類</option>{[...new Set(locations.map(l=>l.category))].map(c=><option key={c}>{c}</option>)}
        </select>
        <label><input type="checkbox" checked={todo} onChange={e=>setTodo(e.target.checked)}/> 只看未探索</label>
        <strong>已探索 {locations.filter(l=>visited.includes(l.id)).length} / {locations.length} 筆</strong>
      </div>
      {nodes.length>0&&<div className="node-map">
        <svg viewBox="0 0 600 300" className="w-full max-w-2xl" aria-label="地名與情報的關聯圖，圓點代表地名，方塊代表情報">
          {filtered.map((l,i)=>{
            const x=300+Math.cos(i*2*Math.PI/filtered.length)*88;
            const y=150+Math.sin(i*2*Math.PI/filtered.length)*58;
            const bright=!selected||l.places.includes(selected);
            return <g key={l.id} opacity={bright?1:0.18}>
              {l.places.map((n,j)=>{
                const angle=nodes.indexOf(n)*2*Math.PI/nodes.length;
                return <line key={j} x1={x} y1={y} x2={300+225*Math.cos(angle)} y2={150+125*Math.sin(angle)} stroke={n===selected?"#ffbc80":"#6d94b5"} strokeWidth={n===selected?3:1}/>
              })}
              <rect x={x-5} y={y-5} width="10" height="10" rx="2" fill={visited.includes(l.id)?"#70e6cf":"#ff95ad"}><title>{l.titleZh}</title></rect>
            </g>
          })}
          {nodes.map((n,i)=>{
            const angle=i*2*Math.PI/nodes.length;
            return <g key={n} transform={`translate(${300+225*Math.cos(angle)} ${150+125*Math.sin(angle)})`} onClick={()=>setArea(n===selected?"":n)} className="cursor-pointer">
              <title>{n}</title><circle r="15" fill={selected===n?"#ffbc80":"#70e6cf"}/>
              <text textAnchor="middle" y="5" fontSize="14" fontWeight="bold" fill="#09111b">{i+1}</text>
            </g>
          })}
        </svg>
        <small className="w-full text-center text-muted">選擇圓點查看地名 · 方塊代表情報，綠色表示已探索</small>
        <button aria-pressed={!selected} onClick={()=>setArea("")}>全部線索 · {filtered.length}</button>
        {nodes.map((n,i)=><button key={n} aria-pressed={n===selected} onClick={()=>setArea(n===selected?"":n)}>{i+1}　{n} · {filtered.filter(l=>l.places.includes(n)).length}</button>)}
      </div>}
      <a className="text-signal underline" href="https://oplay.cc/gta6/map" target="_blank" rel="noopener noreferrer">開啟 Oplay 互動底圖 ↗（外部參考）</a>
      {visible.length === 0 ? (
        <p className="text-sm text-muted">目前篩選下沒有地點。</p>
      ) : (
        <ul className="space-y-3">
          {visible.map((location) => {
            const isVisited = visited.includes(location.id);
            return (
              <li key={location.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-panel p-4">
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
