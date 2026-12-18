import Link from "next/link";
import { Library } from "@/components/Library";
import { ResultList } from "@/components/ResultList";
import { SearchForm } from "@/components/SearchForm";
import { getPublicEntries } from "@/lib/data";
import { reading } from "@/lib/library";
import { getSiteDocs, latestUpdates } from "@/lib/siteIndex";

export default function Home() {
  const entries=getPublicEntries();
  const docs=getSiteDocs();
  const chapters=new Map(entries.map(e=>[e.id,e.chapter]));
  const latest=latestUpdates(docs,5);
  return <div className="space-y-7">
    <section className="horizon">
      <svg className="coast" viewBox="0 0 610 330" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#322453"/><stop offset=".67" stopColor="#f06a87"/><stop offset=".8" stopColor="#ffbc7c"/><stop offset="1" stopColor="#32617c"/></linearGradient>
          <linearGradient id="sun" x2="0" y2="1"><stop stopColor="#fff6b4"/><stop offset="1" stopColor="#ff8e53"/></linearGradient>
          <pattern id="lights" width="11" height="13" patternUnits="userSpaceOnUse"><path stroke="#ffc58b" opacity=".5" d="M1 3h4"/></pattern>
          <g id="palm" fill="#101526"><path d="M0 0Q-27-115 6-206Q-16-110 14 0Z"/>
            {[0,36,77,130,170,204,236].map(a=><path key={a} transform={`translate(5 -198) rotate(${a})`} d="M0 0Q45-42 91 10L64-1 65 4 48-5 49 1 31-6 33-2Z"/>)}
          </g>
        </defs>
        <path fill="url(#sky)" d="M0 0h610v330H0z"/>
        <circle cx="315" cy="154" r="103" fill="url(#sun)"/>
        {[0,1,2,3,4,5].map(i=><path key={i} stroke="#f47683" strokeWidth={i+1} d={`M208 ${137+i*15}h214`}/>)}
        {[63,89,40,105,127,72,88,56,73,47,57,93,151,122,67,98,62,88,139,90,71].map((h,i)=><g key={i} transform={`translate(${i*30} ${254-h})`}><rect width="32" height={h} fill={i%2?"#262340":"#483256"}/><rect x="5" y="6" width="21" height={h-7} fill="url(#lights)"/><path stroke="#261e37" d="M8 0v-13"/></g>)}
        <path d="M0 240H610v90H0z" fill="#123046"/>
        {Array.from({length:33},(_,i)=><path key={i} stroke={i%3?"#7cf4d7":"#ffb473"} opacity=".48" strokeWidth="2" d={`M${(i*171)%570} ${247+(i*19)%80}h${20+i*2}`}/>)}
        <use href="#palm" transform="translate(517 345) scale(1.37)"/><use href="#palm" transform="translate(580 345) scale(.86)"/>
        <path d="M0 330Q210 297 358 315Q538 291 610 282V330Z" fill="#101526"/>
      </svg>
      <div className="relative max-w-lg">
        <p className="kicker">GTA VI　 /　 LEONIDA</p>
        <h1 className="my-3 text-3xl font-black tracking-tight md:text-5xl">雷歐奈達攻略站</h1>
        <p className="mb-6 text-sm text-slate-200">{entries.length} 筆公開情報　{docs.filter(d=>d.type==="guide").length} 篇本站攻略　{reading.filter(r=>!docs.some(d=>d.referenceUrls?.includes(r.href))).length} 篇外部參考</p>
        <SearchForm/>
      </div>
    </section>
    <div className="grid gap-3 sm:grid-cols-2">
      <Link className="shortcut" href="/map/"><b>◎　互動地圖</b><span>探索地點與關聯情報 →</span></Link>
      <a className="shortcut" href="#progress"><b>◴　我的進度</b><span>查看完成度與收藏 →</span></a>
    </div>
    <h2 className="text-xl font-bold">依主題探索</h2>
    <Library docs={docs.map(d=>({...d,chapter:d.type==="intel"?chapters.get(d.id):undefined}))}/>
    <section id="updates" className="scroll-mt-32">
      <h2 className="mb-4 text-2xl font-bold">近期更新</h2>
      <ResultList docs={latest} compact/>
      <Link className="mt-3 inline-block text-signal" href="/changelog/">查看更新紀錄 →</Link>
    </section>
  </div>;
}
