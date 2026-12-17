import test, {type TestContext} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {syncPhone, readPhoneShare} from "../scripts/github-inbox.ts";

function setup(t:TestContext) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"phone-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const blobs=new Map<string,Buffer>();
  const tree:{path:string;type:string;mode:string;sha:string;size:number}[]=[];
  function add(n:number,url:string,text="",blank=false,attachment="",imageCount?:number) {
    const id=n.toString(16).padStart(64,"0");
    const raw=Buffer.from(attachment?text:JSON.stringify({version:"1",id,url,text,sharedAt:blank?"":"2026-12-17T12:45:10+08:00",platform:imageCount?"image-v1":blank?"":"text",imageCount}));
    const sha=createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex");
    blobs.set(sha,raw);
    tree.push({path:"inbox/"+id+(attachment?"/"+attachment:".json"),type:"blob",mode:"100644",sha,size:raw.length});
    return sha;
  }
  function api(route:string) {
    if (!route) return {private:true,full_name:"bii771202-source/gta-vi-inbox"};
    if (route.startsWith("/git/trees/")) return {tree,sha:String(tree.length),truncated:false};
    return {encoding:"base64",content:blobs.get(route.slice(-40))!.toString("base64")};
  }
  const run=(request:(route:string)=>unknown=api)=>syncPhone(root,request,undefined,()=>null);
  return {root,run,api,add};
}

test("offline backlog, dedupe, quarantine and private share boundaries", t=>{
  const {root,run,add}=setup(t);
  add(1,"https://gta.guide/example?utm_source=x","private note");
  add(2,"https://gta.guide/example");
  add(1,"https://gta.guide/second");
  add(3,"file:///etc/passwd");
  add(4,"","private note");
  add(5,"","private note");
  const social=add(6,"https://youtu.be/ABCDEFGHIJK?si=secret","private note\n公開摘錄：Vice City\nprivate note");
  assert.deepEqual(run(),{queued:3,duplicate:3,invalid:1,error:""});
  assert.equal(run().queued,0);
  assert.equal(readPhoneShare(root,"phone:"+social).excerpt,"Vice City");
  const dir=path.join(root,"data/inbox");
  const files=fs.readdirSync(dir).map(f=>fs.readFileSync(path.join(dir,f),"utf8"));
  assert.equal(files.length,3);
  assert.match(files.join(""),/gta\.guide\/example/);
  assert.doesNotMatch(files.join(""),/private note|secret|utm_source/);
});

test("API failure resumes from checkpoint without credentials or duplicate writes",t=>{
  const {root,run,api,add}=setup(t);
  add(1,"https://gta.guide/a");
  const second=add(2,"https://gta.guide/b");
  const result=run(route=>{
    if (route.endsWith(second)) throw Error("Bearer should-never-be-logged");
    return api(route);
  });
  assert.equal(result.queued,1);
  assert.equal(result.error,"unavailable");
  assert.equal(run().error,"backoff");
  const file=path.join(root,".automation/github-inbox/state.json");
  const raw=fs.readFileSync(file,"utf8");
  assert.doesNotMatch(raw+JSON.stringify(result),/Bearer|never-be-logged/);
  fs.writeFileSync(file,JSON.stringify({...JSON.parse(raw),retryAt:0}));
  assert.equal(run().queued,1);
  assert.equal(fs.readdirSync(path.join(root,"data/inbox")).length,2);
});

test("refuse nonprivate repositories and respect rate limits",t=>{
  const a=setup(t);
  assert.equal(a.run(()=>({private:false,full_name:"bii771202-source/gta-vi-inbox"})).error,"unavailable");
  const b=setup(t);
  assert.equal(b.run(()=>{throw Error("rate-limit")}).error,"rate-limit");
  assert.equal(b.run().error,"backoff");
});

test("recover iOS URL-only shares from an unchanged tree once, without inventing evidence",t=>{
  const {root,run,add}=setup(t);
  const sha=add(1,"","https://www.instagram.com/reel/example/?igsh=abc",true);
  const dir=path.join(root,".automation/github-inbox");
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,"state.json"),JSON.stringify({tree:"1",items:{[sha]:{status:"invalid"}}}));
  assert.equal(run().queued,1);
  const item=readPhoneShare(root,"phone:"+sha);
  assert.equal(item.platform,"instagram.com");
  assert.equal(item.sharedAt,null);
  assert.equal(item.body,"");
  assert.equal(item.excerpt,"");
  assert.equal(item.article,false);
  assert.equal(run().queued,0);
  add(2,"","https://instagram.com/reel/example/?igsh=other",true);
  assert.equal(run().duplicate,1);
});

import { acquire, attachmentText, social } from "../scripts/social.ts";
import { normalizeLabels, placePrompt } from "../src/lib/places.ts";

test("social recovery isolates access failures and only publishes explicit new evidence to intake",async t=>{
  const {root,run,add}=setup(t);
  const id=add(1,"https://www.instagram.com/reel/abc/?igsh=private");
  add(2,"https://www.threads.com/@author/post/xyz");
  add(1,"","private text",false,"note.txt");
  assert.equal(run().queued,2);
  let calls=0;
  const send:typeof fetch=async input=>{
    calls++;
    if (String(input).includes("instagram")) return new Response("",{status:403});
    return Response.json({data:[{permalink:"https://www.threads.net/@author/post/xyz/",text:"Public content"}]});
  };
  const check=()=>social(root,{instagram:"test",threads:"test"},send,()=>null);
  assert.equal((await check()).queued,1);
  assert.equal((await check()).queued,0);
  assert.equal(calls,2);
  add(1,"","WEBVTT\n\n00:01.000 --> 00:03.000\nLake Leonida",false,"public-cue.vtt");
  run();
  assert.equal((await check()).queued,1);
  const dir=path.join(root,"data/inbox");
  const file=fs.readdirSync(dir).find(name=>name.startsWith("phone-"+id+"-"))!;
  const item=JSON.parse(fs.readFileSync(path.join(dir,file),"utf8"));
  assert.equal(readPhoneShare(root,item.note).excerpt,"Lake Leonida");
  assert.equal((await check()).queued,0);
  assert.equal(calls,2);
});

test("authorized YouTube metadata, timestamped chapters and bounded retry",async()=>{
  let calls=0;
  const result=await acquire(new URL("https://youtube.com/watch?v=ABCDEFGHIJK"),{youtube:"test"},async()=>{
    if (++calls===1) return new Response("",{status:503});
    return Response.json({items:[{id:"ABCDEFGHIJK",status:{privacyStatus:"public"},snippet:{description:"00:00 Intro\n01:30 Lake Leonida"}}]});
  });
  assert.equal(calls,2);
  assert.deepEqual(result.chapters,["00:00 Intro","01:30 Lake Leonida"]);
});

test("Vision attachment adapter preserves OCR and compound names take priority",()=>{
  const image=attachmentText(Buffer.from("89504e470d0a1a0a","hex"),"map.png",()=>[
    {text:"Lake Leonida",confidence:0.96,centerX:0,centerY:0}]);
  assert.equal(image.text,"Lake Leonida");
  assert.equal(placePrompt(image.text),"Lake Leonida=雷歐奈達湖");
  assert.equal(normalizeLabels("Lake 雷歐奈達州"),"雷歐奈達湖");
});

test("image-only shares wait for all blobs and use a public provenance page without disclosing the share ID", async t=>{
  const {root,run,add}=setup(t);
  const original=add(1,"","圖片",false,"",2);
  const first=add(1,"","fixture",false,"public-1.jpg");
  run();
  const check=()=>social(root,{},fetch,()=>null);
  const dir=path.join(root,".automation/github-inbox");
  fs.writeFileSync(path.join(dir,first+".ocr"),JSON.stringify({text:"Lake Leonida"}));
  assert.equal((await check()).queued,0);
  add(1,"","fixture",false,"public-2.jpg");
  run();
  assert.equal((await check()).queued,1);
  const inbox=path.join(root,"data/inbox");
  const file=fs.readdirSync(inbox)[0];
  const item=JSON.parse(fs.readFileSync(path.join(inbox,file),"utf8"));
  assert.match(item.url,/sources\/\?submission=[a-f0-9]{24}#submitted-image$/);
  assert.ok(!item.url.includes(original));
  const share=readPhoneShare(root,item.note);
  assert.equal(share.url,item.url);
  assert.equal(share.excerpt,"Lake Leonida");
  assert.equal((await check()).queued,0);
});

test("image supplement targets original private reel without a new URL or duplicate public entry",async t=>{
  const {root,run,add}=setup(t);
  const ref=add(1,"https://www.instagram.com/reel/sample/");
  run();
  const check=()=>social(root,{},fetch,()=>null);
  assert.equal((await check()).queued,0);
  add(2,"","原Reel",false,"",1);
  const picture=add(2,"","attachment",false,"public-1.jpg");
  run();
  fs.writeFileSync(path.join(root,".automation/github-inbox",picture+".ocr"),JSON.stringify({text:"Map marker: Vice City"}));
  assert.equal((await check()).queued,1);
  const dir=path.join(root,"data/inbox");
  const name=fs.readdirSync(dir).find(f=>f.startsWith("phone-"+ref+"-"))!;
  const item=JSON.parse(fs.readFileSync(path.join(dir,name),"utf8"));
  assert.equal(item.url,"https://instagram.com/reel/sample");
  assert.equal(readPhoneShare(root,item.note).excerpt,"Map marker: Vice City");
  assert.equal((await check()).queued,0);
});
