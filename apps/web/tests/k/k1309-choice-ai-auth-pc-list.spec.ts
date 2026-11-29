// K-1309「丸い選択・四角い選択を共通の部品に替える：AI の会話・同意・PC の行・チケットの作る面と一覧」の試験（実装より先に積む・K-642 の切る段から分けた葉・2026-11-29 精査の差し戻しで直した）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9。部品（Checkbox・Radio・RadioGroup）は K-642 が作る（depends_on）。
//   直書きの検査は scripts/ci/choice_direct_gate.py（K-642 が写す）。測る関数は tests/_lib/choice-align.mjs、道具と受け持ちの表は tests/_lib/choice-leaf.ts。
//   1 つの置き場に別の葉の物が出ても、この葉の当て先（LEAF_SCOPES）に当たる印だけを測る（ほかの葉の印は見えなくしてから測る）。
//   口は呼ばない（網の手前で 599・本人の Bridge は 404）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { choiceAlignLines, choiceAlignOf } from "../_lib/choice-align.mjs";
import {
  CHOICE_FILES,
  directIn,
  FIDELITY,
  fidelityOwner,
  filesOf,
  guard,
  measureFidelity,
  measurePage,
  open,
  pageName,
  pageReaches,
  pagesOf,
  ROOT,
  usesChoiceParts,
} from "../_lib/choice-leaf";

const ME = "K-1309" as const;
/** この葉が置き換えるファイル（受け持ちの表 CHOICE_FILES・本線 b05d95102c の直書きの検査の当たり） */
const FILES = filesOf(ME);
/** 丸・四角を描くファイル（測る頁を持つ物） */
const RENDER = FILES.filter((f) => CHOICE_FILES[f]!.pages.length > 0 && !f.endsWith(".html"));
const PAGES = pagesOf(ME);

test(`K1309-SRC-001 受け持ちの 7 ファイル（受け持ちの表の K-1309 の物）に、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所で、どのファイルも在る`, () => {
  expect(FILES, "受け持ちの表の K-1309 のファイルの数").toHaveLength(7);
  for (const f of FILES) expect(existsSync(join(ROOT, f)), f).toBe(true);
  const hits = directIn(FILES.filter((f) => !f.endsWith(".html")));
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
});

test(`K1309-SRC-002 丸・四角を描くファイル（${RENDER.length} 個）は、どれも共通の部品（@/components/k の Checkbox・Radio・RadioGroup のどれか）を import して描いている（消して直書きを無くしたのではない）`, () => {
  expect(RENDER.length).toBeGreaterThan(0);
  const not = RENDER.filter((f) => !usesChoiceParts(f));
  expect(not, `部品を使っていない：\n${not.join("\n")}`).toEqual([]);
});

test(`K1309-UI-003 部品を使った本物の選択：/dev/mock/f3-pc/pc-browser-pick の group「AI が使うブラウザ」の丸 3 個が、どれも部品（label.k-choice）の中にあり、頁の丸を 3 個以上測って 1px 超えが 0（幅 1440）`, async ({
  page,
}) => {
  await guard(page);
  await open(page, "/dev/mock/f3-pc/pc-browser-pick", 1440);
  const radios = page.getByRole("group", { name: "AI が使うブラウザ", exact: true }).first().getByRole("radio");
  await expect(radios).toHaveCount(3);
  for (const el of await radios.all())
    expect(await el.evaluate((x) => x.closest("label")?.classList.contains("k-choice") ?? false), "丸が部品の外").toBe(
      true,
    );
  const r = await choiceAlignOf(page);
  expect(r.rows.filter((x) => x.where.startsWith("radio")).length).toBeGreaterThanOrEqual(3);
  expect(r.bad, choiceAlignLines(r, "pc-browser-pick").join("\n")).toEqual([]);
});

test(`K1309-UI-001 受け持ちのファイルの測る頁：どのファイルも測る頁を 1 つ以上持つか描かない訳（10 字より長い）を持ち、どの頁もそのファイルに届く（置き場は流れのフォルダから・開発用の頁はその頁のソースから import をたどる・組は fidelity.json の入れた組・頁のソースが在る）。測る頁が 1 つ以上`, () => {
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

for (const { page: cp, floor, why } of PAGES) {
  test(`K1309-UI-002 ${pageName(cp)}（下限 ${floor}・${why}）：${cp.kind === "mock" ? "索引のリンクの先の全部の状態を" : "頁を"}幅 1440 と 375 で、この葉の印だけを測り、印の縦の真ん中・同じ並びの左端・印と字の間の 1px 超えが 0。幅 1440 で測ったこの葉の印（字のある印＋字の無い印）が下限以上`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const r = await measurePage(page, cp, ME);
    test.info().annotations.push({ type: "測った印", description: `${r.pages} 状態・幅 1440 で ${r.count} 個` });
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    expect(
      r.count,
      `${pageName(cp)} で測ったこの葉の印が下限 ${floor} より少ない（選択が消えた・隠れた・当て先のクラスが無い）`,
    ).toBeGreaterThanOrEqual(floor);
  });
}

/** 本物の選択が必ず在る組と、この葉の印（字のある印＋字の無い印）の下の数。ほかの組は選択が無い（下限 0） */
const MUST: Record<string, number> = { "consent-terms": 1 };
const GROUPS = FIDELITY.filter((g) => fidelityOwner(g.id) === ME);

test(`K1309-UI-004 受け持ちの本番の画面の組（fidelity.json の入れた組のうち fidelityOwner が K-1309 の物）が 1 つ以上で、${Object.keys(MUST).join("・")} を含む`, () => {
  expect(GROUPS.length).toBeGreaterThan(0);
  expect(GROUPS.map((g) => g.id)).toEqual(expect.arrayContaining(Object.keys(MUST)));
});

for (const g of GROUPS) {
  test(`K1309-UI-005 本番の画面 ${g.id}（${g.app}）：組の道具で整え、組の幅の広い方と狭い方で、この葉の印だけを測って 1px 超えが 0。${g.id in MUST ? `この葉の印を ${MUST[g.id]} 個以上測る` : "選択の無い組（下限 0）"}`, async ({
    browser,
  }) => {
    const r = await measureFidelity(browser, g, ME);
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    expect(r.least, `${g.id} で測ったこの葉の印が少ない`).toBeGreaterThanOrEqual(MUST[g.id] ?? 0);
  });
}
