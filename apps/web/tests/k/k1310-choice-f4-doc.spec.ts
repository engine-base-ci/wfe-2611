// K-1310「丸い選択・四角い選択を共通の部品に替える：F4 の文書・複製・つながり・親・項目・仕様」の試験（実装より先に積む・K-642 の切る段から分けた葉・2026-11-29 精査の差し戻しで直した）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9。部品（Checkbox・Radio・RadioGroup）は K-642 が作る（depends_on）。
//   直書きの検査は scripts/ci/choice_direct_gate.py（K-642 が写す）。測る関数は tests/_lib/choice-align.mjs、道具と受け持ちの表は tests/_lib/choice-leaf.ts。
//   1 つの置き場に別の葉の物が出ても、印の目印（data-choice の mark・受け持ちの表 CHOICE_FILES）でこの葉の物だけを測る（ほかの葉の印は見えなくしてから測る）。受け持ちのファイルごとに数える頁で 1 個以上
//   口は呼ばない（網の手前で 599・本人の Bridge は 404）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { CHOICE_ALIGN_LIMIT_PX } from "../_lib/choice-align.mjs";
import {
  CHOICE_FILES,
  directIn,
  filesOf,
  guard,
  markOf,
  measurePage,
  missingFiles,
  open,
  pageName,
  pageReaches,
  pagesOf,
  settled,
  ROOT,
  taskBoxAlign,
  usesChoiceParts,
} from "../_lib/choice-leaf";

const ME = "K-1310" as const;
/** この葉が置き換えるファイル（受け持ちの表 CHOICE_FILES・本線 b05d95102c の直書きの検査の当たり） */
const FILES = filesOf(ME);
/** 丸・四角を描くファイル（測る頁を持つ物） */
const RENDER = FILES.filter((f) => CHOICE_FILES[f]!.pages.length > 0 && !f.endsWith(".html"));
const PAGES = pagesOf(ME);
/** ファイルのソースに自分の mark の目印（data-choice="<mark>" か "data-choice": "<mark>"）が在るか */
const hasMark = (f: string) =>
  new RegExp(`data-choice["']?\\s*[=:]\\s*\\{?\\s*["'\`]${markOf(f)}["'\`]`).test(readFileSync(join(ROOT, f), "utf8"));
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test(`K1310-SRC-001 受け持ちの 11 ファイル（受け持ちの表の K-1310 の物）に、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所で、どのファイルも在る`, () => {
  expect(FILES, "受け持ちの表の K-1310 のファイルの数").toHaveLength(11);
  for (const f of FILES) expect(existsSync(join(ROOT, f)), f).toBe(true);
  const hits = directIn(FILES.filter((f) => !f.endsWith(".html")));
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
});

test(`K1310-SRC-002 丸・四角を描くファイル（${RENDER.length} 個）は、受け持ちの表の noparts（部品に包めない訳・10 字より長い）を持つファイルを除いて、どれも共通の部品（@/components/k の Checkbox・Radio・RadioGroup のどれか）を import して描き（消して直書きを無くしたのではない）、noparts のファイルは部品を使っていない（使われなくなった例外は赤）。noparts のファイルも含めて全部が自分の印の目印 data-choice="<mark>"（受け持ちの表の mark）を書く`, () => {
  expect(RENDER.length).toBeGreaterThan(0);
  // 部品の検査から外す例外の台帳は受け持ちの表の noparts（訳つき）。今は tiptap の taskItem が描く箱の 2 つ（読むだけの形と編集の形）
  const noparts = RENDER.filter((f) => CHOICE_FILES[f]!.noparts !== undefined);
  for (const f of noparts)
    expect((CHOICE_FILES[f]!.noparts ?? "").trim().length, `${f} の noparts の訳が短い`).toBeGreaterThan(10);
  const stale = noparts.filter((f) => usesChoiceParts(f));
  expect(stale, `部品を使い始めたのに noparts が残っている（例外を消す）：\n${stale.join("\n")}`).toEqual([]);
  const not = RENDER.filter((f) => !noparts.includes(f) && !usesChoiceParts(f));
  expect(not, `部品を使っていない：\n${not.join("\n")}`).toEqual([]);
  const noMark = RENDER.filter((f) => !hasMark(f));
  expect(noMark, `data-choice の目印が無い：\n${noMark.map((f) => `${f}（${markOf(f)}）`).join("\n")}`).toEqual([]);
});

test(`K1310-SRC-003 受け持ちのファイル（注を除く）に、部品に替えて消した小窓の印のクラス k-dialog-check が 0 か所。文書の実施事項の箱を付け外しする的は ul[data-type="taskList"] input で、検査に当たる字を書かない（K1310-SRC-001 が当たりの 0 を見る）`, () => {
  for (const f of FILES) {
    const s = noComments(readFileSync(join(ROOT, f), "utf8"));
    expect(s.includes("k-dialog-check"), `${f} に k-dialog-check が残っている`).toBe(false);
  }
});

/** tiptap の実施事項の箱を描く頁：読むだけの形（doc-view-live.tsx）と編集の形（extensions.ts の TaskItem・DocEditor） */
const TASK_PAGES = [
  "/dev/mock/f4v2-editor/f4v2-editor-tools?doc=colortask&mode=read",
  "/dev/mock/f4v2-editor/f4v2-editor-tools?doc=colortask&mode=edit",
];
for (const st of TASK_PAGES) {
  test(`K1310-UI-003 編集の部品 tiptap の実施事項の箱（${st.endsWith("read") ? "読むだけの形" : "編集の形"}）：${st} を幅 1440 と 375 で開き（箱が見えた後と幅を替えた後に描き終わりを待つ）、幅ごとに、ul[data-type="taskList"] > li の全部の箱を測って、測った数が li の数と同じで 1 以上、どの箱も label の中の input の縦の真ん中と行の字（li > div）の 1 行目の縦の真ん中の差が 1px 以内。測れない箱（描かれていない・字の 1 行目が取れない）は名前を出して赤（tiptap の箱は label に字が無く、測る関数では字の無い印になって縦を測らないので、この行で測る）`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    await guard(page);
    await open(page, st, 1440);
    await page.locator('ul[data-type="taskList"] > li').first().waitFor({ state: "visible" });
    await settled(page, `${st}@1440`);
    for (const w of [1440, 375]) {
      if (w === 375) {
        await page.setViewportSize({ width: 375, height: 812 });
        await settled(page, `${st}@375`);
      }
      await page.evaluate(() => document.fonts.ready);
      const r = await page.evaluate(taskBoxAlign, CHOICE_ALIGN_LIMIT_PX);
      expect(r.bad, r.bad.map((b) => `${st}@${w}：${b}`).join("\n")).toEqual([]);
      expect(r.total, `${st}@${w} に実施事項の箱（ul[data-type="taskList"] > li）が無い`).toBeGreaterThan(0);
      expect(r.n, `${st}@${w} で測った箱の数が li の数と違う`).toBe(r.total);
    }
  });
}

test(`K1310-UI-001 受け持ちのファイルの測る頁：どのファイルも測る頁を 1 つ以上持つか描かない訳（10 字より長い）を持ち、どの頁もそのファイルに届く（置き場は流れのフォルダから・開発用の頁はその頁のソースから import をたどる・組は fidelity.json の入れた組・頁のソースが在る）。測る頁が 1 つ以上`, () => {
  const none: string[] = [];
  for (const f of FILES) {
    const e = CHOICE_FILES[f]!;
    if (e.pages.length === 0) {
      if ((e.norender ?? "").trim().length <= 10) none.push(`${f}：測る頁も訳も無い`);
      continue;
    }
    for (const p of e.pages) {
      if (p.kind === "page" && !existsSync(join(ROOT, p.source.split("?")[0]!)))
        none.push(`${f}：頁のソース ${p.source} が無い`);
      else if (!pageReaches(p, f)) none.push(`${f}：${pageName(p)} から届かない`);
    }
  }
  expect(none, none.join("\n")).toEqual([]);
  expect(PAGES.length).toBeGreaterThan(0);
});

for (const { page: cp, files, why } of PAGES) {
  test(`K1310-UI-002 ${pageName(cp)}（${why}）：${cp.kind === "mock" ? "索引のリンクの先の全部の状態を" : "頁を"}幅 1440 と 375 で、この葉の印だけを測り、印の縦の真ん中・同じ並びの左端・印と字の間の 1px 超えが 0。この頁で数えるファイルごとに、そのファイルの印（data-choice の mark・不透明度 0 も数える）が幅 1440 で 1 個以上`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const r = await measurePage(page, cp, ME);
    test.info().annotations.push({ type: "測った印", description: `${r.pages} 状態・${JSON.stringify(r.seen)}` });
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    const miss = missingFiles(files, r.seen);
    expect(
      miss,
      `${pageName(cp)} に印が 1 個も出ないファイル（選択が消えた・data-choice を付け忘れた）：\n${miss.join("\n")}`,
    ).toEqual([]);
  });
}
