import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { getEntries, getPublicEntries } from "../src/lib/data.ts";
import { verifyPages } from "./pages-release.ts";

const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const published = getPublicEntries().map(e => e.id).sort();
const excluded = getEntries().map(e => e.id).filter(id => !published.includes(id));
const xml = fs.readFileSync("out/sitemap.xml", "utf8");
const sitemap = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).sort();
await verifyPages({ sha, published, excluded, ids: published, sitemap });
console.log({ sha, published, excluded, urls: sitemap.length, result: "verified" });
