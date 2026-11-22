// 段 6 のモックを全部の状態 × 幅 375・768・1440 で開き、横のはみ出し（scrollWidth − clientWidth）を測る。
//   apps/web の中で: node ../../07_functional/段6-F5/mock-shots.mjs <出す場所> [id の頭] [口]（モックの置き場を立ててから。口の既定は 3466）
//   写しは 375 と 1440 を PNG で撮り、下絵の頁に埋め込む JPEG（品質 82）も同じ名前で置く。768 は測るだけ（SHOT_768=1 を付けると 768 も撮る）。
//   小窓が開いている状態は画面の高さのまま撮り、足のボタンが画面の中にあるかも測る。
//   段 7 の 07_functional/段7-F6/mock-shots.mjs と同じ形（置き場と、画面の誤りを集める所だけ違う）
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
// @playwright/test は apps/web の依存。台本の置き場（07_functional）からは辿れないので、立てた場所（apps/web）から読む
const { chromium } = createRequire(`${process.cwd()}/package.json`)("@playwright/test");
const out = process.argv[2];
const head = process.argv[3] ?? "";
const PORT = process.argv[4] ?? "3466";
const src = readFileSync("app/(dev)/dev/mock/f5/mocks.tsx", "utf8");
const ids = [...new Set([...src.matchAll(/\{\s*id: "([^"]+)",\s*screen:/g)].map((m) => m[1]))].filter((id) => id.startsWith(head));
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const res = [];
const errors = [];
for (const w of [375, 768, 1440]) {
  const base = w === 375 ? 812 : 900;
  const p = await b.newPage({ viewport: { width: w, height: base } });
  let now = "";
  p.on("pageerror", (e) => errors.push(`${now}@${w} pageerror: ${e.message.slice(0, 200)}`));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(`${now}@${w} console: ${m.text().slice(0, 200)}`);
  });
  for (const id of ids) {
    now = id;
    await p.goto(`http://localhost:${PORT}/dev/mock/f5/${id}`, { waitUntil: "load", timeout: 180000 });
    // 開発の立ち上げの印（Next の左下の丸）は写しに入れない（画面の部品ではない）
    await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await p.waitForTimeout(500);
    const m = await p.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"], [role="alertdialog"]');
      const act = dlg?.querySelector(".k-dialog-actions");
      const r = act?.getBoundingClientRect();
      const missing = document.body.innerText.includes("この状態はまだありません");
      // 切れている要素：右端が画面の幅を越える物（横に流せる箱 overflow-x auto/scroll の中は数えない。hidden・clip で切られた物は数える）
      const W = document.documentElement.clientWidth;
      const inScroller = (el) => {
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          const o = getComputedStyle(a).overflowX;
          if (o === "auto" || o === "scroll") return true;
        }
        return false;
      };
      const clipped = [];
      for (const el of document.body.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > W + 0.5 && !inScroller(el)) clipped.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`);
      }
      // 重なり：固定・貼り付く帯（position fixed）が画面の端に付いていない物
      const misplaced = [];
      for (const el of document.body.querySelectorAll("*")) {
        const cs = getComputedStyle(el);
        if (cs.position !== "fixed" || el.closest('[role="dialog"], [role="alertdialog"]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const atEdge = r.top <= 0.5 || Math.abs(r.bottom - innerHeight) <= 0.5 || r.left <= 0.5 || Math.abs(r.right - W) <= 0.5;
        if (!atEdge) misplaced.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`);
      }
      // 丸い選択・四角い選択の中心と、字の 1 行目の中心のずれ（px・代表の指摘 2026-11-22。1 以下にする）
      const choices = [];
      const sel = 'input[type="radio"], input[type="checkbox"], [role="radio"], [role="checkbox"]';
      for (const c of document.querySelectorAll(sel)) {
        let box = c.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) {
          const vis = c.nextElementSibling;
          if (!vis) continue;
          box = vis.getBoundingClientRect();
          if (box.width < 2 || box.height < 2) continue;
        }
        const lab = c.closest("label") || (c.id && document.querySelector(`label[for="${c.id}"]`)) || c.parentElement;
        if (!lab) continue;
        const tw = document.createTreeWalker(lab, NodeFilter.SHOW_TEXT, {
          acceptNode: (n) => (n.textContent.trim() && !c.contains(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
        });
        const t = tw.nextNode();
        if (!t) continue;
        const i = t.textContent.search(/\S/);
        const rg = document.createRange();
        rg.setStart(t, i);
        rg.setEnd(t, i + 1);
        const line = rg.getClientRects()[0];
        if (!line) continue;
        const d = Math.abs((box.top + box.bottom) / 2 - (line.top + line.bottom) / 2);
        choices.push({ text: t.textContent.trim().slice(0, 16), d: Math.round(d * 10) / 10 });
      }
      return {
        choices,
        choiceMax: choices.length ? Math.max(...choices.map((x) => x.d)) : null,
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        dialog: !!dlg,
        buttonsSeen: r ? r.top >= 0 && r.bottom <= innerHeight : null,
        missing,
        clipped: clipped.length,
        clippedAt: [...new Set(clipped)].slice(0, 5),
        misplaced: misplaced.length,
      };
    });
    res.push({ id, w, ...m });
    if (w !== 768 || process.env.SHOT_768 === "1") {
      // 固定の部品（左のメニュー・下のタブ）がページの途中に写らないように、画面の高さをページの高さに合わせてから撮る
      const full = m.dialog ? base : await p.evaluate(() => document.documentElement.scrollHeight);
      await p.setViewportSize({ width: w, height: Math.max(base, full) });
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${out}/${id}-${w}.png` });
      await p.screenshot({ path: `${out}/${id}-${w}.jpg`, type: "jpeg", quality: 82 });
      await p.setViewportSize({ width: w, height: base });
    }
  }
  await p.close();
}
await b.close();
writeFileSync(`${out}/measure.json`, JSON.stringify({ states: res, errors }, null, 1));
const bad = (f) => res.filter(f).map((r) => `${r.id}@${r.w}${r.over ? `:${r.over}` : ""}`).join(" ") || "none";
console.log(ids.length, "states; overflow>0:", bad((r) => r.over > 0));
console.log("clipped>0:", bad((r) => r.clipped > 0));
console.log("fixed misplaced>0:", bad((r) => r.misplaced > 0));
console.log("buttons hidden:", bad((r) => r.buttonsSeen === false));
console.log("choice off>1px:", bad((r) => r.choiceMax !== null && r.choiceMax > 1));
console.log("missing:", bad((r) => r.missing));
console.log("errors:", errors.length ? `\n${[...new Set(errors)].join("\n")}` : "none");
