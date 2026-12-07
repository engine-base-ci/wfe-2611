// K-1311「丸い選択・四角い選択を共通の部品に替える：F5・F7」の試験（実装より先に積む・K-642 の切る段から分けた葉・2026-11-29 精査の差し戻しで直した）。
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
  countPageOf,
  directIn,
  FIDELITY,
  fidelityOwner,
  filesOf,
  markOf,
  measureFidelity,
  measurePage,
  missingFiles,
  pageName,
  pageReaches,
  pagesOf,
  ROOT,
  usesChoiceParts,
} from "../_lib/choice-leaf";

const ME = "K-1311" as const;
/** この葉が置き換えるファイル（受け持ちの表 CHOICE_FILES・本線 b05d95102c の直書きの検査の当たり） */
const FILES = filesOf(ME);
/** 丸・四角を描くファイル（測る頁を持つ物） */
const RENDER = FILES.filter((f) => CHOICE_FILES[f]!.pages.length > 0 && !f.endsWith(".html"));
const PAGES = pagesOf(ME);
/** ファイルのソースに自分の mark の目印（data-choice="<mark>" か "data-choice": "<mark>"）が在るか */
const hasMark = (f: string) =>
  new RegExp(`data-choice["']?\\s*[=:]\\s*\\{?\\s*["'\`]${markOf(f)}["'\`]`).test(readFileSync(join(ROOT, f), "utf8"));
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test(`K1311-SRC-001 受け持ちの 11 ファイル（受け持ちの表の K-1311 の物）に、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所で、どのファイルも在る`, () => {
  expect(FILES, "受け持ちの表の K-1311 のファイルの数").toHaveLength(11);
  for (const f of FILES) expect(existsSync(join(ROOT, f)), f).toBe(true);
  const hits = directIn(FILES.filter((f) => !f.endsWith(".html")));
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
});

test(`K1311-SRC-002 丸・四角を描くファイル（${RENDER.length} 個）は、どれも共通の部品（@/components/k の Checkbox・Radio・RadioGroup のどれか）を import して描き（消して直書きを無くしたのではない）、自分の印の目印 data-choice="<mark>"（受け持ちの表の mark）を書く`, () => {
  expect(RENDER.length).toBeGreaterThan(0);
  const not = RENDER.filter((f) => !usesChoiceParts(f));
  expect(not, `部品を使っていない：\n${not.join("\n")}`).toEqual([]);
  const noMark = RENDER.filter((f) => !hasMark(f));
  expect(noMark, `data-choice の目印が無い：\n${noMark.map((f) => `${f}（${markOf(f)}）`).join("\n")}`).toEqual([]);
});

test(`K1311-SRC-003 受け持ちのファイル と features/F5/more/more.css（注を除く）に、部品に替えて消した小窓の印のクラス k-dialog-check が 0 か所`, () => {
  for (const f of [...FILES, "apps/web/features/F5/more/more.css"]) {
    const s = noComments(readFileSync(join(ROOT, f), "utf8"));
    expect(s.includes("k-dialog-check"), `${f} に k-dialog-check が残っている`).toBe(false);
  }
});

test(`K1311-UI-001 受け持ちのファイルの測る頁：どのファイルも測る頁を 1 つ以上持つか描かない訳（10 字より長い）を持ち、どの頁もそのファイルに届く（置き場は流れのフォルダから・開発用の頁はその頁のソースから import をたどる・組は fidelity.json の入れた組・頁のソースが在る）。測る頁が 1 つ以上`, () => {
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
  test(`K1311-UI-002 ${pageName(cp)}（${why}）：${cp.kind === "mock" ? "索引のリンクの先の全部の状態を" : "頁を"}幅 1440 と 375 で、この葉の印だけを測り、印の縦の真ん中・同じ並びの左端・印と字の間の 1px 超えが 0。この頁で数えるファイルごとに、そのファイルの印（data-choice の mark・不透明度 0 も数える）が幅 1440 で 1 個以上`, async ({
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

/** 本物の選択が必ず在る組と、この葉の印（字のある印＋字の無い印）の下の数。ほかの組は選択が無い（下限 0） */
const MUST: Record<string, number> = { "return-modal": 2, "approve-modal": 1, approvals: 1 };
const GROUPS = FIDELITY.filter((g) => fidelityOwner(g.id) === ME);
/** 組を数える頁に持つ受け持ちのファイル（組 → ファイル） */
const COUNTED: Record<string, string[]> = {};
for (const f of FILES) {
  const p = countPageOf(f);
  if (p?.kind === "fid") COUNTED[p.id] = [...(COUNTED[p.id] ?? []), f];
}

test(`K1311-UI-003 受け持ちの本番の画面の組（fidelity.json の入れた組のうち fidelityOwner が K-1311 の物）が 1 つ以上で、${Object.keys(MUST).join("・")} を含む`, () => {
  expect(GROUPS.length).toBeGreaterThan(0);
  expect(GROUPS.map((g) => g.id)).toEqual(expect.arrayContaining(Object.keys(MUST)));
});

for (const g of GROUPS) {
  test(`K1311-UI-004 本番の画面 ${g.id}（${g.app}）：組の道具で整え、組の幅の広い方と狭い方で、この葉の印だけを測って 1px 超えが 0。${g.id in MUST ? `この葉の印を ${MUST[g.id]} 個以上測る` : "選択の無い組（下限 0）"}`, async ({
    browser,
  }) => {
    const r = await measureFidelity(browser, g, ME);
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    expect(r.least, `${g.id} で測ったこの葉の印が少ない`).toBeGreaterThanOrEqual(MUST[g.id] ?? 0);
    const miss = missingFiles(COUNTED[g.id] ?? [], r.seen);
    expect(miss, `${g.id} に印が 1 個も出ないファイル：\n${miss.join("\n")}`).toEqual([]);
  });
}
