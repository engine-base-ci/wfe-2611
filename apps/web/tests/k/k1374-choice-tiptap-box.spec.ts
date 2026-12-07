// K-1374「【v1.0.3・改善】文書の実施事項の tiptap の箱（読むだけの形・編集の形）を、部品に包めない例外の台帳（受け持ちの表の noparts）に訳つきで載せ、
//   編集の形も幅ごとに縦のずれを測る。幅ごとに測った数＝li の数で取りこぼしを赤にする」の試験（実装より先に積む・段 v1.0.3 の切る段）。
//   由来：段 PM-choice の K-1310 の精査（R5〜R7）の直し（c/PM-choice の 74aba57c17・0c620217ad・b8a9455487）が、段が本線に入った後に切る段の枝にだけ入り、本線に届かなかった。
//   決まりの正本：~/.claude/rules/common/design-system.md §9（丸・四角は共通の部品だけ・印は字の 1 行目の真ん中・1px を超えたら赤・何も測っていないのに緑にしない）。
//   受け持ちの表・測る道具は tests/_lib/choice-leaf.ts（CHOICE_FILES・taskBoxWidths・taskBoxAlign）。口は呼ばない（網の手前で 599・本人の Bridge は 404）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  CHOICE_FILES,
  directIn,
  filesOf,
  markOf,
  pageName,
  pageReaches,
  ROOT,
  taskBoxWidths,
  usesChoiceParts,
} from "../_lib/choice-leaf";

const ME = "K-1374" as const;
const W = "apps/web/";
/** 箱を tiptap の taskItem が描く 2 つ：読むだけの形（K-1310 の物）と編集の形（この葉の物） */
const VIEW_LIVE = `${W}features/F4/doc/editor/doc-view-live.tsx`;
const EDITOR = `${W}features/F4/doc/editor/extensions.ts`;
const READ_PAGE = "/dev/mock/f4v2-editor/f4v2-editor-tools?doc=colortask&mode=read";
const EDIT_PAGE = "/dev/mock/f4v2-editor/f4v2-editor-tools?doc=colortask&mode=edit";
const src = (f: string) => readFileSync(join(ROOT, f), "utf8");
/** ファイルのソースに自分の mark の目印（data-choice="<mark>" か "data-choice": "<mark>"）が在るか */
const hasMark = (f: string) => new RegExp(`data-choice["']?\\s*[=:]\\s*\\{?\\s*["'\`]${markOf(f)}["'\`]`).test(src(f));

test(`K1374-SRC-001 部品に包めない例外の台帳（受け持ちの表 CHOICE_FILES の noparts）：noparts を持つファイルはちょうど doc-view-live.tsx と extensions.ts の 2 つで、どれも訳が 10 字より長く、描くファイル（測る頁を持つ）で、tiptap を import し、共通の部品を使っていない（使い始めたのに残る例外は赤）。2 つとも自分の目印 data-choice（mark）をソースに書き、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所。この葉の受け持ちは extensions.ts の 1 つ`, () => {
  expect(filesOf(ME), "受け持ちの表の K-1374 のファイル").toEqual([EDITOR]);
  const noparts = Object.keys(CHOICE_FILES)
    .filter((f) => CHOICE_FILES[f]!.noparts !== undefined)
    .sort();
  expect(noparts, "noparts を持つファイル").toEqual([VIEW_LIVE, EDITOR].sort());
  const bad: string[] = [];
  for (const f of noparts) {
    const e = CHOICE_FILES[f]!;
    if (!existsSync(join(ROOT, f))) {
      bad.push(`${f} が無い`);
      continue;
    }
    if ((e.noparts ?? "").trim().length <= 10) bad.push(`${f} の noparts の訳が短い`);
    if (e.pages.length === 0) bad.push(`${f} は描かない（測る頁が無い）のに noparts を持つ`);
    if (!/from\s+["']@tiptap\//.test(src(f)))
      bad.push(`${f} は tiptap を import していない（部品に包めない訳が当たらない）`);
    if (usesChoiceParts(f)) bad.push(`${f} は部品を使い始めたのに noparts が残っている（例外を消す）`);
    if (!hasMark(f)) bad.push(`${f} に目印 data-choice="${markOf(f)}" が無い`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
  const hits = directIn(noparts);
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
});

test(`K1374-UI-003 受け持ちのファイルの測る頁：extensions.ts の測る頁は ${EDIT_PAGE} の 1 つで、頁のソースが在り、そのソースから import をたどって extensions.ts に届く`, () => {
  const e = CHOICE_FILES[EDITOR]!;
  expect(e.pages.map(pageName), `${EDITOR} の測る頁`).toEqual([EDIT_PAGE]);
  const p = e.pages[0]!;
  expect(p.kind).toBe("page");
  if (p.kind === "page")
    expect(existsSync(join(ROOT, p.source.split("?")[0]!)), `頁のソース ${p.source} が無い`).toBe(true);
  expect(pageReaches(p, EDITOR), `${pageName(p)} から ${EDITOR} に届かない`).toBe(true);
});

/** 行 ID・形の名前・頁・li が持つべき目印（読むだけの形は doc-view-live.tsx が extensions.ts の設定の上に重ねて上書きする） */
const TASK_PAGES = [
  { row: "K1374-UI-001", name: "読むだけの形", path: READ_PAGE, mark: markOf(VIEW_LIVE) },
  { row: "K1374-UI-002", name: "編集の形", path: EDIT_PAGE, mark: markOf(EDITOR) },
] as const;
for (const { row, name, path, mark } of TASK_PAGES) {
  test(`${row} 編集の部品 tiptap の実施事項の箱（${name}）：${path} を幅 1440 と 375 で開き（箱が見えた後と幅を替えた後に描き終わりを待つ）、幅ごとに ul[data-type="taskList"] > li の全部の箱を測って、li が 1 個以上・測れた箱の数＝li の数・どの箱も label の中の input の縦の真ん中と行の字（li > div）の 1 行目の縦の真ん中の差が 1px 以内（測れない箱は行の字を出して赤）。幅 375 の後に、どの li も目印 data-choice="${mark}" を持つ`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const r = await taskBoxWidths(page, path);
    expect(
      r.map((x) => x.w),
      "測った幅",
    ).toEqual([1440, 375]);
    for (const x of r) {
      expect(x.bad, x.bad.join("\n")).toEqual([]);
      expect(x.total, `${path}@${x.w} に実施事項の箱（ul[data-type="taskList"] > li）が無い`).toBeGreaterThan(0);
      expect(x.n, `${path}@${x.w} で測れた箱の数が li の数と違う（取りこぼし）`).toBe(x.total);
    }
    const items = page.locator('ul[data-type="taskList"] > li');
    const total = await items.count();
    expect(total).toBeGreaterThan(0);
    const marked = await page.locator(`ul[data-type="taskList"] > li[data-choice="${mark}"]`).count();
    expect(marked, `${path} の li ${total} 個のうち data-choice="${mark}" を持つ物`).toBe(total);
  });
}
