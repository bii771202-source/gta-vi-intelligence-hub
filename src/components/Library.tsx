"use client";

import Link from "next/link";
import { useState,useSyncExternalStore } from "react";
import {groups,groupFor,label,reading,topic} from "@/lib/library";
import type {SiteDoc} from "@/lib/search";
import {Marks,useRecords} from "./LocationProgress";

const baseClothes = [
  ["西裝外套","諾拉",569],["亮片馬甲","諾拉",369],
  ["黑色長裙","諾拉",539],["紅色高跟鞋","費魯喬圖奇",1695]
] as const;

function Outfit({docs}:{docs:SiteDoc[]}){
  const clothes=[...new Map([...baseClothes,...docs.flatMap(d=>d.shopItems??[])].map(row=>[row[0],row])).values()];
  const {visited,toggle}=useRecords();
  const [shop,setShop]=useState("");
  const cost=clothes.reduce((sum,[name,,price])=>sum+(visited.includes("wear:"+name)?0:price),0);
  return <section className="box">
    <h3 className="text-xl font-bold">露西亞 · 單品預算</h3>
    <p className="text-sm text-muted">依本站選錄單品估算，勾選已擁有的項目。新增單品依情報原文標價，初始價格及店名取自 <a href="https://oplay.cc/gta6/fits/o/uhssrco" className="underline">Oplay 穿搭投稿 ↗</a>，尚待查證。</p>
    <select aria-label="選擇店家" className="my-3 rounded bg-ink p-2" value={shop} onChange={e=>setShop(e.target.value)}><option value="">所有店家</option>{[...new Set(clothes.map(c=>c[1]))].map(s=><option key={s}>{s}</option>)}</select>
    {clothes.filter(c=>!shop||shop===c[1]).map(([name,vendor,price])=><label className="flex flex-wrap gap-3 border-t border-line py-2" key={name}><input type="checkbox" checked={visited.includes("wear:"+name)} onChange={()=>toggle("wear:"+name)}/>{name}<small className="text-muted">{vendor}</small><b className="ml-auto">${price}</b></label>)}
    <strong className="text-signal">全套尚需 ${cost.toLocaleString("en-US")}</strong>
  </section>
}

const subscribe=(cb:()=>void)=>{window.addEventListener("hashchange",cb);return ()=>window.removeEventListener("hashchange",cb)};
const snapshot=()=>window.location.hash.slice(1);
export function Library({docs}:{docs:(SiteDoc & {chapter?:string})[]}){
  const view=useSyncExternalStore(subscribe,snapshot,()=>"");
  return <Browser key={view} view={view} docs={docs}/>;
}

function Browser({view,docs}:{view:string;docs:(SiteDoc & {chapter?:string})[]}){
  const {visited}=useRecords();
  const all=[...docs.filter(d=>d.type!=="community").map(d=>({
    title:d.titleZh,summary:d.summaryZh,href:d.href,category:d.category,detail:topic(d,d.chapter),
    source:(d.type==="guide"?"本站攻略":"本站情報")+" · "+d.verification,external:false
  })),...reading.filter(r=>!docs.some(d=>d.referenceUrls?.includes(r.href))).map(r=>({...r,external:true,source:(r.href.includes("oplay.cc")?"Oplay":"娛樂計程車")+" · 外部參考，待查證",
    detail:r.title.match(/^第.章/)?.[0]??topic({category:r.category,titleZh:r.title,tags:[]})}))];
  const active=groups.find(g=>g[0]===view);
  const list=active?all.filter(d=>groupFor(d.category)===active):all;
  const done=list.filter(d=>visited.includes("done:"+d.href)).length;
  const [filter,setFilter]=useState("");
  const [sub,setSub]=useState("");
  const [state,setState]=useState("");
  const [limit,setLimit]=useState(view?24:9);
  const [term,setTerm]=useState("");
  const cats=[...new Set(list.map(d=>d.category))];
  const current=cats.some(c=>c===filter)?filter:"";
  const details=[...new Set(list.filter(d=>d.category===current).map(d=>d.detail))];
  const visible=list.filter(d=>(!current||current===d.category)&&(!details.includes(sub)||sub===d.detail)&&
    (!state||(state==="todo"?!visited.includes("done:"+d.href):visited.includes(state+":"+d.href)))&&
    [d.title,d.summary,d.detail,label(d.category),groupFor(d.category)[1]].join(" ").toLowerCase().includes(term.trim().toLowerCase()));
  const reset=()=>{setFilter("");setState("");setSub("");setTerm("")};
  return <section className="space-y-5">
    <div className="gate-grid">
      {groups.map(([id,name,,icon])=>{
        const items=all.filter(d=>groupFor(d.category)[0]===id);
        if(!items.length)return null;
        return <a key={id} className="gate" href={"#"+id} onClick={reset} aria-current={view===id}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon}/></svg>
          <span><strong>{name}</strong><small>{items.length} 筆 · {new Set(items.map(i=>i.category)).size} 類</small></span><i>↗</i>
        </a>
      })}
    </div>
    <div className="relative">{[...groups.map(g=>g[0]),"progress","library"].map(id=><span className="anchor absolute top-0" id={id} key={id}/>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">{active?.[1]??(view==="progress"?"我的進度":"攻略資料庫")}</h2>
    <a className="text-sm text-signal" href="#library" onClick={reset}>全部主題 ↗</a></div>
    {active?.[0]==="style"&&<Outfit docs={docs}/>}
    <div className="box">
      <div className="flex flex-wrap items-center justify-between gap-2"><b>已完成 {done} / {list.length} 筆 · {list.length?Math.round(100*done/list.length):0}%</b>
      <small>收藏 {list.filter(d=>visited.includes("star:"+d.href)).length} 筆 · 已探索 {docs.filter(d=>d.type==="intel"&&visited.includes(d.id)).length} 筆地圖情報</small></div>
      <progress max={list.length||1} value={done} aria-label="本站清單完成率"/>
      <small className="text-muted">僅計算本站清單，包含外部閱讀項目。進度保存在此瀏覽器，與遊戲存檔分開。</small>
    </div>
    {active&&<div className="tools">
      <button aria-pressed={!current} onClick={()=>{setFilter("");setSub("")}}>全部</button>
      {cats.map(c=><button key={c} aria-pressed={current===c} onClick={()=>{setFilter(c);setSub("")}}>{label(c)} · {list.filter(d=>d.category===c).length}</button>)}
    </div>}
    <div className="tools">
      <input type="search" placeholder="篩選任務、物品、店家…" aria-label="篩選清單" value={term} onChange={e=>setTerm(e.target.value)}/>
      {!active&&<select aria-label="選擇分類" value={current} onChange={e=>{setFilter(e.target.value);setSub("")}}><option value="">全部分類</option>{cats.map(c=><option key={c} value={c}>{label(c)}</option>)}</select>}
      {details.length>1&&<select aria-label="子分類與章節" value={sub} onChange={e=>setSub(e.target.value)}><option value="">所有子類與章節</option>{details.map(d=><option key={d}>{d}</option>)}</select>}
      <select aria-label="進度篩選" value={state} onChange={e=>setState(e.target.value)}><option value="">全部進度</option><option value="todo">未完成</option><option value="done">已完成</option><option value="star">我的收藏</option></select>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {visible.slice(0,limit).map(d=><article key={d.href} className="box flex flex-col gap-2">
        <small className="text-signal">{label(d.category)}{d.detail!==label(d.category)?" / "+d.detail:""}</small>
        <h3 className="text-lg font-bold hover:text-signal">{d.external?<a href={d.href} target="_blank" rel="noopener noreferrer">{d.title} ↗</a>:<Link href={d.href}>{d.title}</Link>}</h3>
        <p className="mb-2 line-clamp-3 text-sm text-muted">{d.summary}</p>
        <small className="mt-auto text-muted">{d.source}</small><Marks id={d.href}/>
      </article>)}
    </div>
    {visible.length>limit&&<button className="w-full rounded-xl border border-line py-3 text-signal" onClick={()=>setLimit(limit+24)}>顯示更多 · 尚有 {visible.length-limit} 筆</button>}
    {!visible.length&&<button className="text-signal" onClick={reset}>沒有符合項目，清除篩選</button>}
  </section>
}
