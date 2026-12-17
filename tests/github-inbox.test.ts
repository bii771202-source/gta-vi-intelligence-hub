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
  function add(n:number,url:string,text="",blank=false) {
    const id=n.toString(16).padStart(64,"0");
    const raw=Buffer.from(JSON.stringify({version:"1",id,url,text,sharedAt:blank?"":"2026-12-17T12:45:10+08:00",platform:blank?"":"text"}));
    const sha=createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex");
    blobs.set(sha,raw);
    tree.push({path:"inbox/"+id+".json",type:"blob",mode:"100644",sha,size:raw.length});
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
