import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const b = await chromium.launch();
const c = await b.newContext({ viewport:{width:1280,height:720}, deviceScaleFactor:2 });
const p = await c.newPage();
await p.goto(pathToFileURL(path.join(ROOT,"launch/hero.html")).href);
await p.waitForTimeout(1600);              // app shown, initial state, before any action
const win = await p.$(".win");
await win.screenshot({ path: path.join(ROOT,"launch/assets/app.png") });
console.log("saved launch/assets/app.png");
await b.close();
