import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {guideDiscovery,guideLinks,guideKey,permitted} from "../scripts/guide-discovery.ts";
import {mergeGuide} from "../scripts/guide-revision.ts";

test("攻略來源限定同站 GTA VI 正文，排除碎片、受限路徑及其他遊戲",()=>{
  const links=guideLinks("oplay",["/api/foo","/gta6/c/mission.x/part","/gta6/notes/melee#abc","https://example.com/gta6/notes/a","/gta6/notes/melee"].map(h=>'<a href="'+h+'">格鬥</a>').join(""));
  assert.deepEqual([...links.keys()],["https://oplay.cc/gta6/notes/melee"]);
  assert.equal(guideKey("GTA 6 全部雕塑掃描位置"),guideKey("雕塑掃描位置攻略"));
  assert.equal(permitted("entertainment14","User-agent: *\nDisallow: /"),false);
});

test("永久封鎖不重試，另一站仍可取得且相同雜湊不重送",async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"guide-discovery-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  let now=Date.now(),blocked=0,saved=0;
  const deps={now:()=>now,wait:async()=>{},duplicate:()=>null,save:()=>String(++saved),
    request:async(input:Parameters<typeof fetch>[0])=>{
      const url=decodeURI(String(input));
      if(url.includes("oplay.cc")){blocked++;return new Response("",{status:403})}
      return new Response(url.endsWith("robots.txt")?"User-agent: *\nDisallow: /wp-admin/":url.includes("111014428")?
        '<a href="/blog/post/111014448-俠盜獵車手-6-gta-6-鑰匙克隆器獲得方法">鑰匙克隆器</a>':
        '<title>GTA 6 鑰匙克隆器</title><article><p>'+"文章".repeat(300)+'</p></article>',{headers:{"content-type":"text/html"}});
    }};
  await guideDiscovery(root,deps);now+=25*3600000;await guideDiscovery(root,deps);
  assert.deepEqual([blocked,saved],[1,1]);
});

test("不同來源沿用同一 ID 並保留相異說法與其證據",()=>{
  const id="intake-guide-12345678901234567890",date="2026-12-18";
  const triple=(ref:string)=>[
    {id,sources:[{sourceId:ref,sourceRef:ref,titleOriginal:ref,url:"https://example.com/"+ref,language:"zh",publishedAt:null,retrievedAt:date}]},
    {id,titleZh:"測試",summaryZh:"測試",claims:[{id:"claim",text:ref,sourceRefs:[ref],contentNature:"factual_claim"}],generatedBy:"test",generatedAt:date},
    {id,category:"tips",prelaunch:false,tags:[],updatedAt:date,locations:["Vice City"],spatialEvidence:[{field:"locations",value:"Vice City",sourceRef:ref,evidenceQuote:"in Vice City"}]}];
  const merged=mergeGuide(triple("second").map(v=>["",v]),triple("first").map(v=>JSON.stringify(v)));
  assert.deepEqual((merged[1] as {claims:{text:string}[]}).claims.map(c=>c.text),["first","second"]);
});

import {groundedNames} from "../scripts/spatial-extraction.ts";
test("中文攻略只把明確方位與逐字地名配對",()=>{
  assert.deepEqual(groundedNames(["罪惡市在東南，地圖另標郡名","罪惡市在排行榜上","雷歐奈達州"]),
    [{field:"locations",value:"罪惡市",segment:0}]);
});
