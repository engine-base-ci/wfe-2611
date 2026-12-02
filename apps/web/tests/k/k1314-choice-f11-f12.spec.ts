// K-1314「丸い選択・四角い選択を共通の部品に替える：F11・F12」の試験（実装より先に積む・K-642 の切る段から分けた葉・2026-11-29 精査の差し戻しで直した）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9。部品（Checkbox・Radio・RadioGroup）は K-642 が作る（depends_on）。
//   直書きの検査は scripts/ci/choice_direct_gate.py（K-642 が写す）。測る関数は tests/_lib/choice-align.mjs、道具と受け持ちの表は tests/_lib/choice-leaf.ts。
//   1 つの置き場に別の葉の物が出ても、印の目印（data-choice の mark・受け持ちの表 CHOICE_FILES）でこの葉の物だけを測る（ほかの葉の印は見えなくしてから測る）。受け持ちのファイルごとに数える頁で 1 個以上
//   口は呼ばない（網の手前で 599・本人の Bridge は 404）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  CHOICE_FILES,
  directIn,
  filesOf,
  markOf,
  measurePage,
  missingFiles,
  pageName,
  pageReaches,
  pagesOf,
  ROOT,
  usesChoiceParts,
} from "../_lib/choice-leaf";

const ME = "K-1314" as const;
/** この葉が置き換えるファイル（受け持ちの表 CHOICE_FILES・本線 b05d95102c の直書きの検査の当たり） */
const FILES = filesOf(ME);
/** 丸・四角を描くファイル（測る頁を持つ物） */
const RENDER = FILES.filter((f) => CHOICE_FILES[f]!.pages.length > 0 && !f.endsWith(".html"));
const PAGES = pagesOf(ME);
/** ファイルのソースに自分の mark の目印（data-choice="<mark>" か "data-choice": "<mark>"）が在るか */
const hasMark = (f: string) =>
  new RegExp(`data-choice["']?\\s*[=:]\\s*\\{?\\s*["'\`]${markOf(f)}["'\`]`).test(readFileSync(join(ROOT, f), "utf8"));
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test(`K1314-SRC-001 受け持ちの 8 ファイル（受け持ちの表の K-1314 の物）に、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所で、どのファイルも在る`, () => {
  expect(FILES, "受け持ちの表の K-1314 のファイルの数").toHaveLength(8);
  for (const f of FILES) expect(existsSync(join(ROOT, f)), f).toBe(true);
  const hits = directIn(FILES.filter((f) => !f.endsWith(".html")));
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
});

test(`K1314-SRC-002 丸・四角を描くファイル（${RENDER.length} 個）は、どれも共通の部品（@/components/k の Checkbox・Radio・RadioGroup のどれか）を import して描き（消して直書きを無くしたのではない）、自分の印の目印 data-choice="<mark>"（受け持ちの表の mark）を書く`, () => {
  expect(RENDER.length).toBeGreaterThan(0);
  const not = RENDER.filter((f) => !usesChoiceParts(f));
  expect(not, `部品を使っていない：\n${not.join("\n")}`).toEqual([]);
  const noMark = RENDER.filter((f) => !hasMark(f));
  expect(noMark, `data-choice の目印が無い：\n${noMark.map((f) => `${f}（${markOf(f)}）`).join("\n")}`).toEqual([]);
});

test(`K1314-SRC-003 段ごとの自前の並べ方 features/F11/choice.css と features/F12/shared/choice.css は無く、受け持ちのファイルのどれも import しない（並べ方は部品の 1 か所）`, () => {
  for (const f of ["apps/web/features/F11/choice.css", "apps/web/features/F12/shared/choice.css"])
    expect(existsSync(join(ROOT, f)), `${f} が残っている`).toBe(false);
  for (const f of FILES) {
    const s = noComments(readFileSync(join(ROOT, f), "utf8"));
    expect(s, f).not.toMatch(/choice\.css["']/);
  }
});

test(`K1314-SRC-004 お知らせを書く面（features/F12/ops2/notice-write-view.tsx）に自前の選択の部品（function Choice・Picks の中の input）が無く、呼び手は共通の部品 Radio・Checkbox を直に使う（prop の名前を替えて検査を避けない：kind="radio" や type={…} を部品に渡さない）`, () => {
  const s = noComments(readFileSync(join(ROOT, "apps/web/features/F12/ops2/notice-write-view.tsx"), "utf8"));
  expect(s, "自前の Choice が残っている").not.toMatch(/function\s+Choice\b|const\s+Choice\s*=/);
  expect(s, "<Choice … が残っている").not.toMatch(/<Choice\b/);
  expect(s, "部品に type か kind で丸・四角を渡している").not.toMatch(/<(?:Radio|Checkbox)\b[^>]*\b(?:type|kind)=/);
  expect((s.match(/<Radio\b/g) ?? []).length, "Radio の数").toBeGreaterThanOrEqual(5);
  expect((s.match(/<Checkbox\b/g) ?? []).length, "Checkbox の数").toBeGreaterThanOrEqual(3);
});

test(`K1314-UI-001 受け持ちのファイルの測る頁：どのファイルも測る頁を 1 つ以上持つか描かない訳（10 字より長い）を持ち、どの頁もそのファイルに届く（置き場は流れのフォルダから・開発用の頁はその頁のソースから import をたどる・組は fidelity.json の入れた組・頁のソースが在る）。測る頁が 1 つ以上`, () => {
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
  test(`K1314-UI-002 ${pageName(cp)}（${why}）：${cp.kind === "mock" ? "索引のリンクの先の全部の状態を" : "頁を"}幅 1440 と 375 で、この葉の印だけを測り、印の縦の真ん中・同じ並びの左端・印と字の間の 1px 超えが 0。この頁で数えるファイルごとに、そのファイルの印（data-choice の mark・不透明度 0 も数える）が幅 1440 で 1 個以上`, async ({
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
