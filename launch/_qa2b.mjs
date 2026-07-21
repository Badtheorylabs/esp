import { chromium } from "playwright";
import { pathToFileURL } from "node:url"; import { mkdirSync } from "node:fs"; import path from "node:path";
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),"..");
const SHOT=path.join(ROOT,"launch/frames_s2"); mkdirSync(SHOT,{recursive:true});
const b=await chromium.launch({args:["--allow-file-access-from-files","--disable-web-security"]});
const c=await b.newContext({viewport:{width:1280,height:720},deviceScaleFactor:2}); const p=await c.newPage();
const t0=Date.now(); await p.goto(pathToFileURL(path.join(ROOT,"launch/scene2.html")).href);
for(const m of [4500,7000,9300,10200,12000]){ const w=m-(Date.now()-t0); if(w>0)await p.waitForTimeout(w);
  await p.screenshot({path:path.join(SHOT,`b_${String(m).padStart(5,"0")}.png`)}); }
await b.close();
