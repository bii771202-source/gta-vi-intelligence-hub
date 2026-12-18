import fs from "node:fs";
import path from "node:path";
import {parse,serialize} from "parse5";
import {reading} from "../src/lib/library.ts";
import {normalizeLabels} from "../src/lib/places.ts";
import {extractArticle,readLimitedResponse} from "./article.ts";
import {findDuplicate,saveToInbox,today} from "./lib.ts";
import {cachePath,hash,write,defaults} from "./discovery.ts";

const sites={
  oplay:"https://oplay.cc/gta6/notes",
  entertainment14:"https://www.entertainment14.net/blog/post/111014428-俠盜獵車手-6-gta-6-攻略匯集"
};
type Site=keyof typeof sites;
const hour=3600000;
const policies={
  oplay:"user-agent:* disallow:/api/ disallow:/maps/ disallow:/data/ark-map- disallow:/data/ul-poi/ disallow:/data/sotf-locations-detail.json disallow:/gta6/c/*/part$ allow:/maps/gta6/snips/ allow:/maps/gta6/shots/",
  entertainment14:"user-agent:* disallow:/wp-admin/"
};
export function permitted(site:Site,robots:string){
  const rules=robots.toLowerCase().split(/\r?\n/).map(l=>l.split("#")[0].trim().replace(/\s*:\s*/,":")).filter(l=>l&&!l.startsWith("sitemap:"));
  const start=rules.indexOf("user-agent:*");
  return start>=0 && !rules.some(l=>l.startsWith("user-agent:gta")) &&
    rules.slice(start).join(" ")===policies[site] &&
    (!start || rules[start-1]==="disallow:/");
}
export function guideKey(title:string){
  return normalizeLabels(title.normalize("NFKC")).toLowerCase().replace(/俠盜獵車手\s*6|gta\s*(6|vi)|全部|所有|攻略|一覽|方法|介紹|[\s\p{P}]/gu,"");
}
const urlKey=(url:string)=>decodeURI(new URL(url).href);
function bodyOnly(html:string){
  const doc=parse(html);
  type Node=import("parse5").DefaultTreeAdapterMap["childNode"];
  function find(node:Node):string|undefined{
    if("attrs" in node&&node.attrs.some(a=>a.name==="class"&&a.value.split(/\s+/).includes("entry-content")))return serialize(node);
    if("childNodes" in node)for(const child of node.childNodes){
      const found=find(child);
      if(found)return found;
    }
  }
  for(const node of doc.childNodes){
    const found=find(node);
    if(found)return "<title>"+(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]??"")+"</title><article>"+found+"</article>";
  }
  return html;
}
export function guideLinks(site:Site,html:string,index=sites[site] as string){
  const links=new Map<string,string>();
  type Node={nodeName:string;attrs?:{name:string;value:string}[];childNodes?:Node[];value?:string};
  const text=(n:Node):string=>n.value??n.childNodes?.map(text).join("")??"";
  function visit(n:Node){
    if(n.nodeName==="a"){
      const href=n.attrs?.find(a=>a.name==="href")?.value;
      if(!href)return;
      try{
        const u=new URL(href,index);
        if(u.origin!==new URL(sites[site]).origin||u.username||u.password||u.search||u.hash)return;
        const key=urlKey(u.href);
        if(site==="oplay"?!/^https:\/\/oplay.cc\/gta6\/(notes\/[a-z0-9-]+|fits\/o\/[a-z0-9-]+|cards\/[a-z0-9-]+|chapters\/[1-5]\/[a-z0-9-]+|c\/mission\.[a-z0-9-]+)$/.test(key):
          !/^https:\/\/www\.entertainment14\.net\/blog\/post\/\d+-俠盜獵車手-6-gta-6-[^/]+$/i.test(key)||key===sites[site])return;
        const title=text(n).trim().replace(/\s+/g," ").slice(0,150);
        if(title&&!/GTA\s*(?:5|IV|Online|V\b)|俠盜獵車手\s*[345]|修改器|外掛|更新檔|硬體|save-editor|patches/i.test(key+" "+title))links.set(key,title);
      }catch{return}
    }
    n.childNodes?.forEach(visit);
  }
  visit(parse(site==="entertainment14"?bodyOnly(html):html));return links;
}
type RecordState={next:number;failures:number;stop?:string;turn:number;checked:Record<string,number>;versions:Record<string,string>;blocked:string[];entities?:Record<string,string>};
const blank=():RecordState=>({next:0,failures:0,turn:0,checked:{},versions:{},blocked:[]});
export async function guideDiscovery(root:string,deps=defaults){
  const dir=path.join(root,".automation/discovery");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,"guides.json");
  const state:{oplay:RecordState;entertainment14:RecordState;hashes:Record<string,string>;topics:Record<string,string>}=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):{oplay:blank(),entertainment14:blank(),hashes:{},topics:{}};
  const results=[];
  for(const site of ["oplay","entertainment14"] as const){
    const s=state[site],now=deps.now();
    const stat={site,requests:0,indexed:0,skipped:0,added:0,result:"paused",url:""};
    results.push(stat);
    if(s.stop||now<s.next){stat.result=s.stop??"paused";continue}
    let delay=0;
    async function get(url:string){
      if(stat.requests>=4)throw Error("limit");
      if(stat.requests++)await deps.wait();
      const r=await deps.request(url,{redirect:"manual",signal:AbortSignal.timeout(20000),headers:{"user-agent":"GTA-VI-Intelligence-Hub/1.0 (+https://bii771202-source.github.io/gta-vi-intelligence-hub/)"}});
      if(r.status!==200||r.redirected){
        const retry=r.headers.get("retry-after")??"";
        delay=Number(retry)*1000||Date.parse(retry)-now||0;
        if([401,403,451].includes(r.status)||r.status<400)s.stop="restricted "+r.status;
        if([404,410].includes(r.status)){if(stat.url)s.blocked.push(stat.url);else s.stop="missing index"}
        await r.body?.cancel();throw Error("HTTP "+r.status);
      }
      const body=await readLimitedResponse(r);
      if(/cf-chl-|<title>[^<]*(captcha|just a moment|sign in|log in)|<form[^>]+captcha/i.test(body)){s.stop="challenge";throw Error(s.stop)}
      if(!url.endsWith("robots.txt")&&!r.headers.get("content-type")?.includes("text/html"))throw Error("not HTML");
      return body;
    }
    try{
      const origin=new URL(sites[site]).origin;
      if(!permitted(site,await get(origin+"/robots.txt"))){s.stop="robots changed";throw Error(s.stop)}
      const index=site==="oplay"&&s.turn%2?origin+"/gta6/"+(["chapters/1","chapters/2","chapters/3","chapters/4","chapters/5","fits","cards","eggs","radio"][Math.floor(s.turn/2)%9]):sites[site];
      const links=guideLinks(site,await get(index),index);
      stat.indexed=links.size;
      const queue=[...links].filter(([url,title])=>{
        if(s.blocked.includes(url)||now-(s.checked[url]??0)<24*hour)return false;
        const listed=reading.find(r=>r.href===url);
        if(site==="entertainment14"&&!listed){
          const key=guideKey(title);
          if(!state.oplay.turn||!key||state.topics[key]||reading.some(r=>guideKey(r.title)===key))return false;
          if(!/(雕塑|街機|棋盤|燈塔|克隆器|房屋翻修|轉交物品|一天時長|謎題|謎底|解謎|隱藏房間|刺青位置|服飾店位置|髮型|物品位置|球車位置|專屬載具位置|唱片位置)/.test(title))return false;
        }
        return true;
      }).sort(([a],[b])=>(s.checked[a]??0)-(s.checked[b]??0)||
        reading.findIndex(r=>r.href===a)+Number(!reading.some(r=>r.href===a))*1000-
        (reading.findIndex(r=>r.href===b)+Number(!reading.some(r=>r.href===b))*1000));
      stat.skipped=links.size-queue.length;
      if(site==="oplay")for(const [url,title] of links){
        state.topics[guideKey(title)]=url;
        const ref=reading.find(r=>r.href===url);
        if(ref)state.topics[guideKey(ref.title)]=url;
      }
      stat.result="no candidates";
      for(const [url,title] of queue.slice(0,2)){
        stat.url=url;
        const html=await get(url);
        s.checked[url]=now;
        let article;
        try{article=extractArticle(site==="entertainment14"?bodyOnly(html):html)}catch{stat.result="index only";stat.skipped++;continue}
        if(!/(gta\s*(6|vi\b)|俠盜獵車手\s*6)/i.test(article.title)||/GTA\s*(?:5|IV|Online|V\b)|俠盜獵車手\s*[345]/i.test(article.title)){stat.result="other game";stat.skipped++;continue}
        const digest=hash(article.content.normalize("NFKC").replace(/\s+/g," ").trim());
        const old=s.versions[url];
        if(old===digest||state.hashes[digest]){stat.result="unchanged or duplicate";stat.skipped++;continue}
        const ref=reading.find(r=>r.href===url);
        const match=reading.find(r=>guideKey(r.title)===guideKey(title));
        const topic=guideKey(ref?.mission??ref?.entity??ref?.title??match?.mission??match?.entity??title);
        s.entities??={};
        const entity=s.entities[url]??=hash(topic||url).slice(0,20);
        const canonical=new URL(url).href;
        const name=ref?.title??title;
        const id="intake-guide-"+entity;
        if(deps.duplicate(canonical,name)&&!fs.existsSync(path.join(root,"data/raw",id+".json"))){stat.result="existing";stat.skipped++;continue}
        write(cachePath(root,canonical),{...article,url:canonical,entity,digest,category:ref?.category??(url.includes("/fits/o/")?"clothing":undefined)});
        deps.save({url:canonical,titleOriginal:name,language:"zh-TW",publishedAt:null,retrievedAt:today(),sourceId:site,note:"discovery:guide"});
        s.versions[url]=digest;state.hashes[digest]=url;stat.added++;stat.result=old?"revision":"inbox";break;
      }
      s.turn++;s.next=now+hour-60000;s.failures=0;
    }catch(e){stat.result=s.stop??String(e);s.next=now+Math.max(delay,Math.min(24,2**Math.min(++s.failures,5))*hour)}
    write(file,state);
  }
  return results;
}
