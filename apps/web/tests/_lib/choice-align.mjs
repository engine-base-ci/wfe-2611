#!/usr/bin/env node
/* global document, getComputedStyle, NodeFilter, process, console -- measureChoiceAlign はブラウザの中で動く（page.evaluate に渡す・外の変数を使わない） */
// 丸い選択・四角い選択（radio・checkbox・switch）の印と、つながる字の 1 行目のそろいを実ブラウザで測る。
//   決まりの正本：~/.claude/rules/common/design-system.md §9（印は字の 1 行目の高さの箱の縦の真ん中・同じ並びの左端と間はそろう）
//   測る関数はここ 1 か所だけ。プロジェクトはこのファイルを試験の道具の置き場に写し、試験・下絵の作り手・治具が同じ物を import する
//   （ui-mockup の make_state_rig.py もこの関数をそのまま治具に埋めて G13 で使う）。フレームワークに依らない（DOM だけを見る）
//
//   測ること（どれか 1 つでも上限を超えたら bad）：
//     mid  ：印の箱の縦の真ん中 − 字の 1 行目の箱の縦の真ん中（下が正）。字が 2 行以上でも 1 行目だけを見る
//     left ：同じ並び（同じ親の兄弟の行で、行の左端が上限の内の組）の中で、印の左端の幅（最も右 − 最も左）
//     gap  ：同じ並びの中の同じ字の大きさの行どうしで、印と字の間（字の 1 行目の左 − 印の右）の幅
//   数えない物：見えない印（幅か高さ 1px 以下・display:none・visibility:hidden・自分か先祖の不透明度 0）＝ hidden／
//               字の無い印（aria-label だけ・表の行の頭など）＝ bare（縦は測らない・並びに入れない）
//
//   使い方（Playwright・どの試験の道具でも page.evaluate があればよい）：
//     import { choiceAlignOf, choiceAlignLines } from "<写した場所>/choice_align.mjs";
//     const r = await choiceAlignOf(page);   // 字体が読み終わってから測る
//     expect(r.bad, choiceAlignLines(r, "画面名").join("\n")).toEqual([]);
//     expect(r.measured).toBeGreaterThan(0);  // 何も測っていないのに緑にしない
//   道具から（試験の外・下絵の確かめ）：
//     node choice_align.mjs <URL か HTML のファイル>... [--widths 375,1440] [--limit 1] [--min 1] [--pw <playwright を持つフォルダ>]
//     bad が 1 つでもあれば 1、測った印が --min より少なければ 2、playwright が読めなければ 3 で終わる

/** ずれの上限（px）。超えたら赤 */
export const CHOICE_ALIGN_LIMIT_PX = 1;

/**
 * ブラウザの中で測る（自分の中で全部を完結させる。toString() で治具に埋めても動く形）。
 * @param {number} limit 上限（px）
 */
export function measureChoiceAlign(limit) {
  const SEL = 'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [role="switch"]';
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    }
    return true;
  };
  const hostOf = (el) => {
    const wrap = el.closest("label");
    if (wrap) return wrap;
    if (el.labels && el.labels.length) return el.labels[0];
    for (const id of (el.getAttribute("aria-labelledby") || "").trim().split(/\s+/).filter(Boolean)) {
      const t = document.getElementById(id);
      if (t) return t;
    }
    return null;
  };
  const firstLine = (host, el) => {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent || !n.textContent.trim() || el.contains(n)) continue;
      if (!n.parentElement || !shown(n.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
      if (!rects.length) continue;
      const tops = rects.map((x) => x.top);
      const bottoms = rects.map((x) => x.bottom);
      return {
        rect: rects[0],
        text: n.textContent.trim().slice(0, 40),
        lines: new Set(tops.map((t) => Math.round(t))).size,
        blockMid: (Math.min(...tops) + Math.max(...bottoms)) / 2,
      };
    }
    return null;
  };
  const nameOf = (el, text) => {
    const kind = el.getAttribute("type") || el.getAttribute("role") || el.tagName.toLowerCase();
    const n = el.getAttribute("name");
    const v = el.getAttribute("value");
    return `${kind}${n ? `[name=${n}]` : ""}${v ? `[value=${v}]` : ""}「${text}」`;
  };
  const round = (x) => Math.round(x * 100) / 100;
  const rows = [];
  const marks = [];
  const bare = [];
  let hidden = 0;
  for (const el of new Set(document.querySelectorAll(SEL))) {
    if (!shown(el)) {
      hidden += 1;
      continue;
    }
    const host = hostOf(el);
    const line = host ? firstLine(host, el) : null;
    if (!line) {
      bare.push(nameOf(el, el.getAttribute("aria-label") || ""));
      continue;
    }
    const box = el.getBoundingClientRect();
    if (host.querySelectorAll(SEL).length === 1) {
      marks.push({
        row: host,
        left: box.left,
        gap: line.rect.left >= box.right - 1 ? line.rect.left - box.right : null,
        size: getComputedStyle(host).fontSize,
        name: nameOf(el, line.text),
      });
    }
    const boxMid = box.top + box.height / 2;
    const textMid = line.rect.top + line.rect.height / 2;
    rows.push({
      kind: "mid",
      where: nameOf(el, line.text),
      diff: round(boxMid - textMid),
      boxMid,
      textMid,
      lines: line.lines,
      blockMid: line.blockMid,
    });
  }
  const bad = rows.filter((r) => Math.abs(r.diff) > limit);
  const columns = [];
  for (const m of marks) {
    const scope = m.row.parentElement;
    const rowLeft = m.row.getBoundingClientRect().left;
    let col = columns.find((c) => c.scope === scope && Math.abs(c.rowLeft - rowLeft) <= limit);
    if (!col) columns.push((col = { scope, rowLeft, marks: [] }));
    col.marks.push(m);
  }
  const spread = (xs) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);
  const edges = [];
  for (const [i, c] of columns.entries()) {
    if (c.marks.length < 2) continue;
    const lefts = c.marks.map((m) => m.left);
    const bySize = new Map();
    for (const m of c.marks) if (m.gap !== null) bySize.set(m.size, [...(bySize.get(m.size) || []), m.gap]);
    const left = round(spread(lefts));
    const gap = round(Math.max(0, ...[...bySize.values()].map(spread)));
    const names = c.marks.map((m) => m.name);
    edges.push({ marks: c.marks.length, left, gap, names });
    const lo = Math.min(...lefts);
    if (left > limit) {
      const far = c.marks.reduce((a, b) => (Math.abs(b.left - lo) > Math.abs(a.left - lo) ? b : a));
      bad.push({ kind: "left", where: far.name, diff: round(far.left - lo), names });
    }
    if (gap > limit) bad.push({ kind: "gap", where: `並び ${i + 1}（${c.marks.length} 個）`, diff: gap, names });
  }
  return {
    limit,
    measured: rows.length,
    hidden,
    bare,
    rows,
    bad,
    columns: edges,
    leftMax: edges.reduce((a, e) => Math.max(a, e.left), 0),
    gapMax: edges.reduce((a, e) => Math.max(a, e.gap), 0),
  };
}

/**
 * Playwright（か同じ形の page.evaluate を持つ道具）の page で測る。字体が読み終わってから。
 * @param {{evaluate: Function}} page
 * @param {number} [limit]
 */
export async function choiceAlignOf(page, limit = CHOICE_ALIGN_LIMIT_PX) {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(measureChoiceAlign, limit);
}

/** 人が読む行（試験の失敗の文・下絵の頁の注に載せる） */
export function choiceAlignLines(r, where = "") {
  const head = `${where ? `${where}：` : ""}選択の印 ${r.measured} 個を測った（字の無い印 ${r.bare.length}・見えない印 ${r.hidden}・並び ${(r.columns || []).length}）・${r.limit}px 超え ${r.bad.length} 個`;
  const line = (b) => {
    const dir = (pos, neg) => `${b.diff > 0 ? pos : neg} ${Math.abs(b.diff)}px`;
    if (b.kind === "left")
      return `  ${b.where}：同じ並びの印の左端から ${dir("右へ", "左へ")}（並び：${b.names.join("・")}）`;
    if (b.kind === "gap") return `  ${b.where}：印と字の間が行ごとに ${b.diff}px 違う（並び：${b.names.join("・")}）`;
    return `  ${b.where}：印が字の 1 行目の真ん中から ${dir("下へ", "上へ")}`;
  };
  return [head, ...r.bad.map(line)];
}

// ---- 道具として流すとき ----
async function main(argv) {
  const { createRequire } = await import("node:module");
  const { pathToFileURL } = await import("node:url");
  const path = await import("node:path");
  const fs = await import("node:fs");
  const opt = { widths: [375, 1440], limit: CHOICE_ALIGN_LIMIT_PX, min: 1, pw: process.cwd(), targets: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--widths") opt.widths = argv[++i].split(",").map(Number);
    else if (a === "--limit") opt.limit = Number(argv[++i]);
    else if (a === "--min") opt.min = Number(argv[++i]);
    else if (a === "--pw") opt.pw = argv[++i];
    else opt.targets.push(a);
  }
  if (!opt.targets.length) {
    console.error(
      "使い方: node choice_align.mjs <URL か HTML のファイル>... [--widths 375,1440] [--limit 1] [--min 1] [--pw <フォルダ>]",
    );
    return 2;
  }
  let chromium;
  try {
    const req = createRequire(path.join(path.resolve(opt.pw), "noop.js"));
    for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
      try {
        ({ chromium } = req(name));
        break;
      } catch {
        /* 次の名前 */
      }
    }
  } catch {
    /* 下で止める */
  }
  if (!chromium) {
    console.error(`playwright が ${opt.pw} から読めない（--pw に playwright を入れたフォルダを渡す）`);
    return 3;
  }
  const browser = await chromium.launch();
  let code = 0;
  try {
    for (const t of opt.targets) {
      const url = fs.existsSync(t) ? pathToFileURL(path.resolve(t)).href : t;
      for (const w of opt.widths) {
        const page = await browser.newPage({ viewport: { width: w, height: 900 } });
        await page.goto(url, { waitUntil: "load" });
        const r = await choiceAlignOf(page, opt.limit);
        for (const l of choiceAlignLines(r, `${t} 幅 ${w}`)) console.log(l);
        if (r.bad.length) code = Math.max(code, 1);
        else if (r.measured < opt.min) {
          console.log(`  測った印が ${r.measured} 個で、${opt.min} 個より少ない（何も見ていないのに緑にしない）`);
          code = Math.max(code, 2);
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  return code;
}

const isMain = await (async () => {
  if (!process.argv[1]) return false;
  const { pathToFileURL } = await import("node:url");
  const { realpathSync } = await import("node:fs");
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();
if (isMain) process.exitCode = await main(process.argv.slice(2));
