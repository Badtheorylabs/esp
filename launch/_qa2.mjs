import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { mkdirSync } from "node:fs";
import path from "node:path";
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),"..");
const SHOT=path.join(ROOT,"launch/frames_s2"); mkdirSync(SHOT,{recursive:true});
const b=await chromium.launch({args:["--allow-file-access-from-files","--disable-web-security"]});
const c=await b.newContext({viewport:{width:1280,height:720},deviceScaleFactor:2});
const p=await c.newPage();
const errs=[]; p.on("console",m=>{if(m.type()==="error")errs.push(m.text());}); p.on("pageerror",e=>errs.push("PAGEERR: "+e.message));
const t0=Date.now();
await p.goto(pathToFileURL(path.join(ROOT,"launch/scene2.html")).href);
for(const m of [2200,5000,8300,9200,11200]){ const w=m-(Date.now()-t0); if(w>0)await p.waitForTimeout(w);
  await p.screenshot({path:path.join(SHOT,`s_${String(m).padStart(5,"0")}.png`)}); }
await p.waitForFunction(()=>window.__ESP_DONE===true,null,{timeout:22000}).catch(()=>{});
console.log("DUR:",((Date.now()-t0)/1000).toFixed(1)+"s","ERRORS:",errs.length?errs.slice(0,6):"none");
await b.close();
