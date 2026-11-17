// 段 2 のモックを全部の状態 × 幅 375・768・1440 で撮り、横のはみ出し（scrollWidth − clientWidth）を測る。
//   apps/web の中で: node ../../07_functional/段2-F1/mock-shots.mjs <出す場所>（モックの置き場を 3242 で立ててから）
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
const out = process.argv[2];
const src = readFileSync("app/(dev)/dev/mock/f1/mocks.tsx", "utf8");
const ids = [...src.matchAll(/\{ id: "([^"]+)", screen/g)].map((m) => m[1]);
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const res = [];
for (const w of [375, 768, 1440]) {
  const p = await b.newPage({ viewport: { width: w, height: w === 375 ? 812 : 900 } });
  for (const id of ids) {
    await p.goto(`http://localhost:3242/dev/mock/f1/${id}`, { waitUntil: "load", timeout: 180000 });
    await p.waitForTimeout(400);
    const m = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, h1: [...document.querySelectorAll("h1")].map((h) => h.textContent).join("|") }));
    res.push({ id, w, ...m });
    await p.screenshot({ path: `${out}/${id}-${w}.png`, fullPage: true });
  }
  await p.close();
}
await b.close();
writeFileSync(`${out}/measure.json`, JSON.stringify(res, null, 1));
console.log(ids.length, "states;", "overflow>0:", res.filter((r) => r.over > 0).map((r) => `${r.id}@${r.w}:${r.over}`).join(" ") || "none");
