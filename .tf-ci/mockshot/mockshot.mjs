// 下絵の置き場を本物の web（next dev）で描いて撮る（台の mockshot.yml が apps/web/ に写して流す・この Mac では流さない）。
//   node mockshot.mjs <出す置き場> <名前>[,<名前>…]
//   名前ごとに app/(dev)/dev/mock/<名前>/mocks.tsx の MOCKS（{ id, …, label } の並び）から id と label を取り、
//   /dev/mock/<名前>/<id> を 幅 1440・375 × 明るい・暗い（cookie k-theme と prefers-color-scheme）で全頁を撮る。
//   一覧は <出す置き場>/index.json（名前・id・no・label・幅・見た目・ファイル・ok・エラー）。撮れない状態が 1 つでもあれば 1 で終わる。
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.MS_BASE || "http://127.0.0.1:3124";
const WIDTHS = [
  { w: 1440, h: 900 },
  { w: 375, h: 812 },
];
const THEMES = ["light", "dark"];
const [outDir, namesArg] = process.argv.slice(2);
if (!outDir || !namesArg) {
  console.error("使い方：node mockshot.mjs <出す置き場> <名前>[,<名前>…]");
  process.exit(2);
}
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;

function readMocks(name) {
  const file = path.join("app", "(dev)", "dev", "mock", name, "mocks.tsx");
  const src = fs.readFileSync(file, "utf8");
  // MOCKS と、版ごとに足した MOCKS_<名前>（例 MOCKS_V105）の並びを全部読む
  const starts = [...src.matchAll(/export const MOCKS\w*\b[^=]*=\s*\[/g)].map((m) => m.index);
  if (!starts.length) throw new Error(`${file} に export const MOCKS が無い`);
  const body = starts.map((st) => src.slice(st, src.indexOf("];", st))).join("\n");
  const out = [];
  const entryRe = /\{([^{}]*)\}/g;
  let m;
  while ((m = entryRe.exec(body))) {
    const f = {};
    for (const k of ["id", "no", "label", "ticket", "leaf", "screen"]) {
      const v = new RegExp(`\\b${k}:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(m[1]);
      if (v) f[k] = JSON.parse(`"${v[1]}"`);
    }
    if (f.id) out.push(f);
  }
  if (!out.length) throw new Error(`${file} の MOCKS から id が 1 つも取れない`);
  return out;
}

async function shotOne(page, url, id, file) {
  const errs = [];
  const onErr = (e) => errs.push(`pageerror: ${String(e.message || e).slice(0, 300)}`);
  const onCon = (msg) => {
    if (msg.type() === "error") errs.push(`console: ${msg.text().slice(0, 300)}`);
  };
  page.on("pageerror", onErr);
  page.on("console", onCon);
  try {
    const res = await page.goto(url, { waitUntil: "networkidle", timeout: 180_000 });
    const status = res ? res.status() : 0;
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const hasMock = (await page.locator(`[data-mock="${id}"]`).count()) > 0;
    const overlay = await page.evaluate(() => {
      const p = document.querySelector("nextjs-portal");
      const t = p && p.shadowRoot ? p.shadowRoot.textContent || "" : "";
      return /Unhandled Runtime Error|Build Error|Failed to compile|Runtime Error/.test(t) ? t.slice(0, 600) : "";
    });
    // 開発の印（左下の N の丸）は写さない
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await page.screenshot({ path: file, fullPage: true, animations: "disabled", caret: "hide" });
    const problems = [];
    if (status >= 400) problems.push(`HTTP ${status}`);
    if (!hasMock) problems.push(`[data-mock="${id}"] が無い`);
    if (overlay) problems.push(`next の赤い枠：${overlay}`);
    return { ok: problems.length === 0, status, problems, console: errs.slice(0, 20) };
  } catch (e) {
    return { ok: false, status: 0, problems: [`撮れない：${String(e.message || e).slice(0, 400)}`], console: errs.slice(0, 20) };
  } finally {
    page.off("pageerror", onErr);
    page.off("console", onCon);
  }
}

const names = namesArg.split(",").map((s) => s.trim()).filter(Boolean);
for (const n of names) if (!NAME_RE.test(n)) throw new Error(`名前が使えない：${n}`);
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const rows = [];
const started = Date.now();
let ONLY = "";
try { ONLY = fs.readFileSync(path.join("..", "..", ".tf-ci", "mockshot", "only.txt"), "utf8").trim(); } catch {}
for (const name of names) {
  let mocks;
  try {
    mocks = readMocks(name);
  } catch (e) {
    // 索引が MOCKS を集める形（require.context など）で字から読めないときは、描いた索引の頁のリンクから取る
    try {
      const idx = await browser.newPage();
      await idx.goto(`${BASE}/dev/mock/${name}`, { waitUntil: "networkidle", timeout: 120000 });
      mocks = await idx.$$eval(`a[href^="/dev/mock/${name}/"]`, (as) =>
        as.map((a) => ({ id: decodeURIComponent(a.getAttribute("href").split(/[?#]/)[0].split("/").pop()), label: (a.textContent || "").trim() })),
      );
      // 同じ状態への 2 本目のリンク（?theme=dark など）は 1 つにまとめる（見た目は台が明るい・暗いの両方で撮る）
      mocks = mocks.filter((m, i) => m.id && mocks.findIndex((x) => x.id === m.id) === i);
      await idx.close();
      if (!mocks.length) throw new Error(`索引 /dev/mock/${name} にも状態のリンクが無い`);
    } catch (e2) {
      rows.push({ name, id: "", ok: false, problems: [String(e.message || e), String(e2.message || e2)] });
      continue;
    }
  }
  if (ONLY) {
    // 前の下絵に足した版の行だけ撮る。足した行の無い置き場（新しい画面）は全部撮る
    const hit = mocks.filter((m) => (m.label || "").includes(ONLY) || (m.id || "").includes(ONLY));
    if (hit.length) mocks = hit;
  }
  fs.mkdirSync(path.join(outDir, name), { recursive: true });
  const ctx = {};
  for (const t of THEMES) {
    ctx[t] = await browser.newContext({ colorScheme: t, viewport: { width: 1440, height: 900 }, locale: "ja-JP", timezoneId: "Asia/Tokyo" });
    await ctx[t].addCookies([{ name: "k-theme", value: t, url: BASE }]);
  }
  const pages = { light: await ctx.light.newPage(), dark: await ctx.dark.newPage() };
  for (const m of mocks) {
    const url = `${BASE}/dev/mock/${name}/${encodeURIComponent(m.id)}`;
    for (const t of THEMES) {
      for (const { w, h } of WIDTHS) {
        await pages[t].setViewportSize({ width: w, height: h });
        const rel = `${name}/${m.id}__${w}__${t}.png`;
        const r = await shotOne(pages[t], url, m.id, path.join(outDir, rel));
        rows.push({ name, id: m.id, no: m.no || "", label: m.label || "", width: w, theme: t, file: rel, url, ...r });
        console.log(`${r.ok ? "撮った" : "赤    "} ${name}/${m.id} ${w} ${t}${r.ok ? "" : " — " + r.problems.join(" / ")}`);
      }
    }
  }
  for (const t of THEMES) await ctx[t].close();
}
await browser.close();
const bad = rows.filter((r) => !r.ok);
fs.writeFileSync(
  path.join(outDir, "index.json"),
  JSON.stringify({ names, widths: WIDTHS.map((x) => x.w), themes: THEMES, seconds: Math.round((Date.now() - started) / 1000), shots: rows.filter((r) => r.file).length, bad: bad.length, rows }, null, 1),
);
console.log(`撮った ${rows.length - bad.length} 枚・赤 ${bad.length}（${Math.round((Date.now() - started) / 1000)} 秒）`);
process.exit(bad.length ? 1 : 0);
