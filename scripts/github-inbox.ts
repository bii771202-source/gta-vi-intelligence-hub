import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { z } from "zod";
import { normalizeUrl } from "../src/lib/dedupe.ts";
import { validateArticleUrl } from "./article.ts";
import { findDuplicate, saveToInbox, today, type InboxItem } from "./lib.ts";

const repo = "bii771202-source/gta-vi-inbox";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const share = z.object({
  version: z.union([z.literal(1), z.literal("1")]),
  id: z.string().regex(/^[a-f0-9]{64}$/i),
  sharedAt: z.string().datetime({ offset: true }).or(z.literal("")),
  platform: z.string().trim().max(255),
  url: z.string().trim().max(4096),
  imageCount: z.coerce.number().int().min(1).max(1000).optional(),
  text: z.string().max(65536),
});

function api(route: string): unknown {
  const env = { ...process.env, GH_PROMPT_DISABLED: "1", GH_DEBUG: "" };
  try {
    return JSON.parse(execFileSync("gh", ["api", "--hostname", "github.com", "repos/" + repo + route],
      { env, encoding: "utf8", timeout: 25000, maxBuffer: 8 * 1024 * 1024, stdio: ["ignore","pipe","pipe"] }));
  } catch (cause) {
    const message = String((cause as {stderr?: string}).stderr);
    if (/429|rate limit/i.test(message)) throw new Error("rate-limit");
    if (/HTTP (401|403|404)|auth login/i.test(message)) throw new Error("access");
    throw new Error("unavailable");
  }
}

function parseShare(raw: Buffer, filename: string) {
  const s = share.parse(JSON.parse(new TextDecoder("utf8",{fatal:true}).decode(raw)));
  const image = s.platform==="image-v1";
  if (image && !s.imageCount) throw Error();
  if (filename !== "inbox/" + s.id + ".json" || (!s.url && !s.text.trim())) throw Error();
  // iOS can deliver the URL only in text and leave computed fields empty.
  // Keep the original bytes and distinguish receipt time from unknown share time.
  if (!s.url) s.url = s.text.match(/https?:\/\/[^\s<>"“”]+/i)?.[0] ?? "";
  if (s.url.length > 4096) throw Error();
  let url = "";
  let article = false;
  let excerpt = "";
  if (s.url) {
    const u = new URL(s.url);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port ||
        !u.hostname.includes(".") || /^(?:[\d.]+|.*\.local)$/.test(u.hostname)) throw Error();
    url = normalizeUrl(s.url);
    const clean = new URL(url);
    const video = clean.searchParams.get("v");
    clean.search = "";
    if (clean.hostname === "youtube.com" && video && /^[\w-]{11}$/.test(video)) clean.searchParams.set("v",video);
    try { validateArticleUrl(clean.href); article = true; } catch { /* Never fetch unregistered hosts. */ }
    const social = ["instagram.com","threads.net","threads.com","youtube.com"].includes(clean.hostname);
    if (social || image) {
      excerpt = [...s.text.matchAll(/^公開摘錄[：:]([^\r\n]+)/gm)].map(m=>m[1].trim()).join("\n");
      if (/https?:\/\/|github_pat_|ghp_/i.test(excerpt)) excerpt = "";
    }
    if (article || social) url = clean.href;
  }
  if (image && !s.url) {
    excerpt = [...s.text.matchAll(/^公開摘錄[：:]([^\r\n]+)/gm)].map(m=>m[1].trim()).join("\n");
  }
  const body = s.text.replace(/https?:\/\/\S+/gi,"").replace(/\s+/g," ").trim();
  return { id:s.id.toLowerCase(), url, article, excerpt, body, imageCount:image?s.imageCount:undefined,
    firstReel:image && /^原reel$/im.test(s.text.trim()),
    platform:s.platform || (url ? new URL(url).hostname : "text"), sharedAt:s.sharedAt || null };
}

export function imageSource(digest:string) {
  return "https://bii771202-source.github.io/gta-vi-intelligence-hub/sources/?submission="+digest.slice(0,24)+"#submitted-image";
}

const attachment = /^inbox\/([a-f0-9]{64})\/((?:public-)?[a-z0-9_-]{1,70}\.(?:png|jpe?g|srt|vtt|txt))$/i;
type Receipt = { blob?:string; attachment?:string; parser?:number; platform?:string; receivedAt?:string; status:string; id?:string; link?:string; digest?:string; file?:string };
type State = { parser?:number; tree?:string; retryAt?:number; items:Record<string,Receipt> };
const listing = z.object({sha:z.string(), truncated:z.literal(false), tree:z.array(z.object({
  path:z.string(), type:z.string(), mode:z.string(), sha:z.string().regex(/^[a-f0-9]{40}$/), size:z.number().optional()
}))});
const directory = (root:string) => path.join(root,".automation","github-inbox");

export function readPhoneShare(root:string, note:string) {
  const [sha, revision] = note.slice("phone:".length).split(":");
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error("invalid receipt");
  const raw = fs.readFileSync(path.join(directory(root),sha+".raw"));
  const original = parseShare(raw,"inbox/"+share.parse(JSON.parse(raw.toString())).id+".json");
  if (revision) {
    if (!/^[a-f0-9]{64}$/.test(revision)) throw Error("invalid evidence");
    const excerpt = fs.readFileSync(path.join(directory(root),sha+"-"+revision+".evidence"),"utf8");
    if (hash(excerpt)!==revision) throw Error("evidence mismatch");
    original.excerpt=excerpt;
    if (original.imageCount && !original.article && (!original.url ||
        !["instagram.com","threads.net","threads.com","youtube.com"].includes(new URL(original.url).hostname))) {
      original.url=imageSource(revision);
    }
  }
  return original;
}

export function syncPhone(root:string, request=api, save:(item:InboxItem)=>string=item=>saveToInbox(item,root), duplicate=findDuplicate) {
  const stats = { queued:0, duplicate:0, invalid:0, error:"" };
  try {
    const dir = directory(root);
    fs.mkdirSync(dir,{ recursive:true, mode:0o700 });
    const file = path.join(dir,"state.json");
    const state:State = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,"utf8")) : {items:{}};
    function write(dest:string, data:string|Buffer) {
      fs.writeFileSync(dest+".tmp",data,{mode:0o600});
      fs.renameSync(dest+".tmp",dest);
    }
    const checkpoint = () => write(file,JSON.stringify(state));
    if ((state.retryAt ?? 0)>Date.now()) return {...stats,error:"backoff"};
    try {
      z.object({private:z.literal(true),full_name:z.literal(repo)}).parse(request(""));
      const tree = listing.parse(request("/git/trees/main?recursive=1"));
      const parser = 4;
      const entryKey=(f:{path:string;sha:string})=>attachment.test(f.path)?hash(f.path+":"+f.sha):f.sha;
      if (state.parser===parser && state.tree===tree.sha) return stats;
      const pending = tree.tree.filter(f=>f.path.startsWith("inbox/") &&
        (f.path.endsWith(".json") || attachment.test(f.path)) &&
        (!state.items[entryKey(f)] || (state.items[entryKey(f)].status==="invalid" && state.items[entryKey(f)].parser!==parser)));
      for (const f of pending.slice(0,20)) {
        let row:Receipt = {status:"invalid"};
        const media = attachment.exec(f.path);
        if (f.type==="blob" && f.mode==="100644" && f.size && f.size<=(media ? 4*1024*1024 : 65536)) {
          const dest = path.join(dir,f.sha+".raw");
          const raw = fs.existsSync(dest) ? fs.readFileSync(dest) : Buffer.from(
            z.object({encoding:z.literal("base64"),content:z.string()}).parse(request("/git/blobs/"+f.sha)).content,"base64");
          if (raw.length!==f.size || createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex")!==f.sha) throw Error();
          if (!fs.existsSync(dest)) write(dest,raw);
          if (media) {
            state.items[entryKey(f)]={status:"attachment",blob:f.sha,id:media[1].toLowerCase(),attachment:media[2],receivedAt:new Date().toISOString()};
            checkpoint();
            continue;
          }
          let s;
          try { s = parseShare(raw,f.path); } catch { /* retain invalid bytes privately */ }
          if (s) {
            const link = s.url ? hash(s.url) : undefined;
            const digest = s.excerpt ? hash(s.excerpt) : s.body && (!link || s.body.length>=64) ? hash(s.body) : undefined;
            const publishable = s.article || !!s.excerpt;
            const known = Object.values(state.items).some(r=>r.status!=="attachment" && (r.id===s.id ||
              (!(publishable && r.status==="private") && ((link && r.link===link && (!s.excerpt || r.digest===digest)) || (digest && r.digest===digest)))));
            const titleOriginal = "phone-"+s.id.slice(0,32);
            row = {id:s.id,link,digest,status:"duplicate",platform:s.platform};
            if (s.imageCount) {
              row.status="images";
            } else if (!known && !(publishable && duplicate(s.url,titleOriginal,"phone-"+f.sha+".json"))) {
              row.file = save({url:publishable?s.url:"", titleOriginal,language:"en",publishedAt:null,
                retrievedAt:today(),note:"phone:"+f.sha});
              row.status = publishable ? "queued" : "private";
            }
          }
        }
        if (row.status!=="images") stats[row.status==="private"?"queued":row.status as "queued"|"duplicate"|"invalid"]++;
        state.items[entryKey(f)]={...row,parser,receivedAt:new Date().toISOString()};
        checkpoint();
      }
      if (pending.length<=20) { state.tree=tree.sha; state.parser=parser; }
      delete state.retryAt;
      checkpoint();
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      stats.error = ["rate-limit","access"].includes(code)?code:"unavailable";
      state.retryAt=Date.now()+(stats.error==="rate-limit"?3600000:60000);
      checkpoint();
    }
  } catch { stats.error="storage"; }
  return stats;
}
