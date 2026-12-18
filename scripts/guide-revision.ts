import fs from "node:fs";
import {execFileSync} from "node:child_process";
import path from "node:path";
import {rawSchema,intakeAiSchema,entrySchema} from "../src/lib/types.ts";
import {hash} from "./discovery.ts";

type Row=readonly [string,unknown];
export function mergeGuide(rows:readonly Row[], prior:string[]){
  const raw=rawSchema.parse(rows[0][1]),ai=intakeAiSchema.parse(rows[1][1]),meta=entrySchema.parse(rows[2][1]);
  const previous=rawSchema.parse(JSON.parse(prior[0])),analysis=intakeAiSchema.parse(JSON.parse(prior[1])),info=entrySchema.parse(JSON.parse(prior[2]));
  if([previous,analysis,info,ai,meta].some(r=>r.id!==raw.id)||!/^intake-guide-[a-f0-9]{20}$/.test(raw.id))throw Error("攻略 ID 不符");
  const version=raw.sources[0].sourceRef!;
  if(previous.sources.some(r=>r.sourceRef===version))throw Error("相同版本已處理");
  raw.sources=[...previous.sources,...raw.sources];
  ai.titleZh=analysis.titleZh;
  ai.summaryZh=analysis.summaryZh;
  ai.claims=[...analysis.claims,...ai.claims.map(c=>({...c,id:version+"-"+c.id}))];
  ai.steps=[...analysis.steps??[],...ai.steps??[]];
  meta.category=info.category;
  meta.tags=[...new Set([...info.tags,...meta.tags])];
  meta.spatialEvidence=[...info.spatialEvidence??[],...meta.spatialEvidence??[]];
  for(const field of ["locations","mapInfo"] as const){
    const values=[...new Set(meta.spatialEvidence.filter(e=>e.field===field).map(e=>e.value))];
    if(values.length)meta[field]=values;
  }
  meta.locationTranslations=[...new Map([...info.locationTranslations??[],...meta.locationTranslations??[]].map(t=>[t.spatialValue,t])).values()];
  if(!meta.locationTranslations.length)delete meta.locationTranslations;
  return [rawSchema.parse(raw),intakeAiSchema.parse(ai),entrySchema.parse(meta)];
}

// Only replace an unchanged, tracked intake triple. Keep every original version in Git.
export function revision(root:string,rows:readonly Row[]){
  const prior=rows.map(([file])=>{
    if(fs.realpathSync(file)!==file)throw Error("拒絕連結");
    const original=execFileSync("git",["show","HEAD:"+path.relative(root,file)],{cwd:root,encoding:"utf8"});
    if(fs.readFileSync(file,"utf8")!==original)throw Error("攻略檔案已被修改");
    return original;
  });
  const merged=mergeGuide(rows,prior);
  return {prior,base:Object.fromEntries(rows.map(([file],i)=>[path.relative(root,file),hash(prior[i])])),files:rows.map(([file],i)=>[file,merged[i]] as const)};
}
