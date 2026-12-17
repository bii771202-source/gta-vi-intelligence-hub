import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { imageSource, readPhoneShare } from "./github-inbox.ts";
import { readVisionLines, interpretMap } from "./frame-ocr.ts";
import { videoText } from "./muse-sync.ts";
import { findDuplicate, saveToInbox, today } from "./lib.ts";
import { withRetry, RetryableRequestError, isTransientIoError } from "./retry.ts";

type Keys = { instagram?:string; threads?:string; youtube?:string; captions?:string };
type Result = { status:string; text?:string; captions?:string; chapters?:string[] };
type Receipt = { id:string; blob?:string; link?:string; status:string; attachment?:string };
const hash = (s:string) => createHash("sha256").update(s).digest("hex");
function store(dest:string,value:string) {
  fs.writeFileSync(dest+".tmp",value,{mode:0o600});
  fs.renameSync(dest+".tmp",dest);
}

async function request(url:URL, token:string, send:typeof fetch, key=false) {
  return withRetry(async()=>{
    if (/^(github_pat_|gh[pousr]_)/.test(token)) throw Error("credential");
    const r=await send(url,{headers:key?{"X-Goog-Api-Key":token}:{Authorization:"Bearer "+token},
      redirect:"manual",signal:AbortSignal.timeout(12000)});
    if (r.status>=500 || r.status===408 || (r.status===429 && !r.headers.has("retry-after"))) throw new RetryableRequestError("temporary");
    if (!r.ok) throw Error("http-"+r.status);
    const data=await r.text();
    if (data.length>2_000_000 || /^\s*<(?:html|!doctype)/i.test(data)) throw Error("restricted");
    return data;
  },{attempts:3,delayMs:750,shouldRetry:isTransientIoError});
}

// Only official endpoints. Never follow links returned in a post or send a GitHub credential.
export async function acquire(url:URL, keys:Keys, send=fetch):Promise<Result> {
  try {
    if (url.hostname==="youtube.com") {
      const id=url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})$/)?.[1];
      if (!id || !/^[\w-]{11}$/.test(id)) return {status:"unsupported"};
      const auth=keys.captions || keys.youtube;
      if (!auth) return {status:"needs-youtube-api"};
      const video=new URL("https://youtube.googleapis.com/youtube/v3/videos");
      video.search=new URLSearchParams({part:"snippet,status",id}).toString();
      const item=JSON.parse(await request(video,auth,send,!keys.captions)).items?.[0];
      if (item?.id!==id || item.status?.privacyStatus!=="public") return {status:"unavailable"};
      const text=String(item.snippet.description ?? "");
      const result:Result={status:"description",text,chapters:text.split("\n").filter(l=>/^\s*(?:\d+:)?\d{1,2}:\d{2}\s+/.test(l))};
      if (keys.captions) {
        try {
          const list=new URL("https://youtube.googleapis.com/youtube/v3/captions");
          list.search=new URLSearchParams({part:"snippet",videoId:id}).toString();
          const tracks=JSON.parse(await request(list,keys.captions,send)).items;
          const track=tracks?.find((t:{snippet:{videoId:string;isDraft:boolean}})=>t.snippet.videoId===id&&!t.snippet.isDraft);
          if (track?.id) result.captions=await request(new URL(list.origin+list.pathname+"/"+encodeURIComponent(track.id)+"?tfmt=vtt"),keys.captions,send);
        } catch { result.status="description-only"; }
      }
      return result;
    }
    const ig=url.hostname==="instagram.com";
    const match=ig ? url.pathname.match(/^\/(?:reel|p|tv)\/([\w-]+)$/) :
      url.pathname.match(/^\/@([\w.]+)\/post\/([\w-]+)$/);
    if (!match || (!ig && !["threads.net","threads.com"].includes(url.hostname))) return {status:"unsupported"};
    const token=ig?keys.instagram:keys.threads;
    if (!token) return {status:ig?"needs-instagram-authorization":"needs-threads-authorization"};
    const endpoint=new URL(ig?"https://graph.instagram.com/me/media":"https://graph.threads.net/v1.0/profile_posts");
    endpoint.searchParams.set("fields",ig?"id,permalink,caption":"id,permalink,text");
    if (!ig) endpoint.searchParams.set("username",match[1]);
    endpoint.searchParams.set("limit","50");
    const rows=JSON.parse(await request(endpoint,token,send)).data;
    for (const row of rows ?? []) {
      if (!row.permalink) continue;
      const link=new URL(row.permalink);
      const host=link.hostname.replace(/^www\./,"");
      if (ig?host!=="instagram.com":!["threads.net","threads.com"].includes(host)) continue;
      if (link.pathname.replace(/\/$/,"")!==url.pathname) continue;
      const text=ig?row.caption:row.text;
      if (typeof text==="string") return {status:"matched",text};
    }
    return {status:"not-in-authorized-results"};
  } catch (e) {
    return {status:e instanceof Error && /^http-\d+$/.test(e.message)?e.message:"unavailable"};
  }
}

export function attachmentText(bytes:Buffer,name:string,ocr=readVisionLines) {
  if (/\.(png|jpe?g)$/i.test(name)) {
    if (!bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")) && bytes.readUInt16BE(0)!==0xffd8) throw Error("image");
    const lines=ocr(bytes);
    let map=null;
    try { map=interpretMap(lines); } catch { /* still retain legible text */ }
    return {text:lines.filter(l=>l.confidence>=0.8).map(l=>l.text).join("\n"),map};
  }
  const raw=new TextDecoder("utf8",{fatal:true}).decode(bytes);
  if (/\.txt$/i.test(name)) return {text:raw};
  return {text:videoText({subtitles:raw}).map(c=>c.text).join("\n")};
}

export async function social(root:string,keys:Keys={},send=fetch,duplicate=findDuplicate) {
  const dir=path.join(root,".automation/github-inbox");
  const stateFile=path.join(dir,"state.json");
  const stats={checked:0,queued:0,errors:0,attachments:0};
  if (!fs.existsSync(stateFile)) return stats;
  const cfg=path.join(root,".automation/social.json");
  if (fs.existsSync(cfg)) {
    const stat=fs.lstatSync(cfg);
    if (stat.isFile() && !(stat.mode&0o077)) {
      try { keys=JSON.parse(fs.readFileSync(cfg,"utf8")) ?? {}; }
      catch { stats.errors++; }
    }
  }
  for (const account of ["youtube","threads","instagram","captions"] as const) {
    if (!fs.existsSync(path.join(root,".automation","keychain-"+account))) continue;
    try {
      keys[account]=execFileSync("/usr/bin/security",["find-generic-password","-s",
        "com.gta-vi-intelligence-hub.social."+account,"-a",account,"-w"],
        {encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:5000}).trim();
    } catch { stats.errors++; }
  }
  const rows:Record<string,Receipt>=JSON.parse(fs.readFileSync(stateFile,"utf8")).items;
  const entries=Object.entries(rows);
  const considered=new Set<string>();
  const linked=new Set<string>();
  const reelFile=path.join(dir,"first-reel");
  if (!fs.existsSync(reelFile)) {
    const reel=entries.find(([sha,r])=>{
      if (r.status!=="private") return false;
      try { return /^https:\/\/instagram\.com\/reel\//.test(readPhoneShare(root,"phone:"+sha).url); }
      catch { return false; }
    });
    if (reel) store(reelFile,reel[0]);
  }
  const reel=fs.existsSync(reelFile)?fs.readFileSync(reelFile,"utf8"):"";
  for (const [key,r] of entries) {
    if (r.status!=="images") continue;
    try {
      const image=readPhoneShare(root,"phone:"+key);
      if (image.firstReel) linked.add(r.id);
    } catch { stats.errors++; }
  }
  for (const [sha,row] of entries) {
    if (!["private","queued","images"].includes(row.status) || !/^[a-f0-9]{64}$/.test(row.id)) continue;
    try {
      const s=readPhoneShare(root,"phone:"+sha);
      if (s.firstReel || (!s.url && !s.imageCount)) continue;
      if (s.imageCount && s.url && !s.article && !["instagram.com","threads.net","threads.com","youtube.com"].includes(new URL(s.url).hostname)) s.url="";
      if (!s.url) s.url=imageSource(hash(sha));
      const url=new URL(s.url);
      const platform=["youtube.com","threads.com","threads.net","instagram.com"].includes(url.hostname);
      if (!platform && !s.imageCount) continue;
      if (considered.has(s.url)) continue;
      considered.add(s.url);
      const prefix=path.join(dir,sha);
      const cache=prefix+".social";
      const revision=hash(JSON.stringify(url.hostname==="instagram.com"?keys.instagram??"":url.hostname==="youtube.com"?[keys.youtube,keys.captions]:keys.threads??""));
      let remote:Result & {revision?:string}=fs.existsSync(cache)?JSON.parse(fs.readFileSync(cache,"utf8")):{status:"new"};
      if (platform && remote.revision!==revision && stats.checked<6) {
        remote={...await acquire(url,keys,send),revision};
        store(cache,JSON.stringify(remote));
        stats.checked++;
      }
      const link=hash(s.url);
      const related=new Set(entries.filter(([key,other])=>other.status!=="attachment" &&
        (key===sha || other.link===link)).map(([,other])=>other.id));
      if (sha===reel) for (const id of linked) related.add(id);
      const attachments=entries.filter(([,a])=>a.status==="attachment" && related.has(a.id));
      for (const [key,other] of entries) {
        if (other.status!=="images" || !related.has(other.id)) continue;
        const image=readPhoneShare(root,"phone:"+key);
        const count=attachments.filter(([,a])=>a.id===other.id && /^public-\d+\.jpg$/.test(a.attachment??"")).length;
        if (image.imageCount!==count) related.delete(other.id);
      }
      const parts=[remote.text, ...videoText({subtitles:remote.captions}).map(c=>c.text)];
      for (const [key,a] of attachments) {
        const blob=a.blob??key;
        if (!/^[a-f0-9]{40}$/.test(blob) || a.status!=="attachment" || !related.has(a.id) || !a.attachment) continue;
        const output=path.join(dir,blob+".ocr");
        try {
          if (!fs.existsSync(output)) {
            const bytes=fs.readFileSync(path.join(dir,blob+".raw"));
            const result=await withRetry(async()=>attachmentText(bytes,a.attachment!),{
              attempts:2, shouldRetry:e=>e instanceof Error && e.message.startsWith("Apple Vision")
            });
            store(output,JSON.stringify({...result,sha256:createHash("sha256").update(bytes).digest("hex")}));
            stats.attachments++;
          }
          if (a.attachment.startsWith("public-")) {
            const {text,map}=JSON.parse(fs.readFileSync(output,"utf8"));
            if (map?.spatial?.length) parts.push(map.spatial[0].evidenceQuote);
            else parts.push(text);
          }
        } catch {
          store(output,JSON.stringify({status:"unreadable"}));
          stats.errors++;
        }
      }
      // A local video named public-<share id> is explicitly associated with this source.
      const base=path.join(root,".automation/muse"), id="public-"+row.id;
      for (const ext of ["srt","vtt"]) {
        const sidecar=path.join(base,"videos",id+"."+ext);
        if (fs.existsSync(sidecar) && fs.statSync(sidecar).size<=1024*1024) {
          parts.push(...videoText({subtitles:fs.readFileSync(sidecar,"utf8")}).map(c=>c.text));
        }
      }
      const progress=path.join(base,"videos","."+id+".progress.json");
      if (fs.existsSync(progress)) {
        const v=JSON.parse(fs.readFileSync(progress,"utf8"));
        for (const c of videoText({chapters:v.chapters,captions:v.captions})) parts.push(c.text);
        const frames=path.join(base,"frame-quarantine");
        if (fs.existsSync(frames)) for (const f of fs.readdirSync(frames).filter(n=>n.endsWith(".json"))) {
          const frame=JSON.parse(fs.readFileSync(path.join(frames,f),"utf8"));
          if (frame.videoId===id && frame.frameHash && frame.spatial?.length) parts.push(frame.spatial[0].evidenceQuote);
        }
      }
      for (const [key,other] of entries) {
        if (other.status==="images" && related.has(other.id)) parts.push(readPhoneShare(root,"phone:"+key).excerpt);
      }
      if (s.excerpt && !s.imageCount && parts.some(Boolean)) parts.push(s.excerpt);
      const evidence=[...new Set(parts.filter(Boolean))].join("\n").trim().slice(0,16000);
      if (!evidence || /github_pat_|gh[pousr]_|-----BEGIN .*PRIVATE KEY|Bearer\s+\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(evidence)) continue;
      const digest=hash(evidence);
      if (s.imageCount && !platform && !s.article) s.url=imageSource(digest);
      const done=prefix+"-"+digest+".queued";
      if (fs.existsSync(done) || duplicate(s.url,"")) continue;
      store(prefix+"-"+digest+".evidence",evidence);
      saveToInbox({url:s.url,titleOriginal:"social-"+digest.slice(0,24),language:"en",publishedAt:null,
        retrievedAt:today(),note:"phone:"+sha+":"+digest},root);
      store(done,"queued");
      stats.queued++;
    } catch { stats.errors++; }
  }
  return stats;
}
