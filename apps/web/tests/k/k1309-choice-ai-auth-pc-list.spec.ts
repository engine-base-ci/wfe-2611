// K-1309「丸い選択・四角い選択を共通の部品に替える：AI の会話・同意・PC の行・チケットの作る面と一覧」の試験（実装より先に積む・K-642 の切る段から分けた葉）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9。部品（Checkbox・Radio・RadioGroup）は K-642 が作る（depends_on）。
//   直書きの検査は scripts/ci/choice_direct_gate.py（K-642 が写す）。測る関数は tests/_lib/choice-align.mjs、道具は tests/_lib/choice-leaf.ts。
//   口は呼ばない置き場（網の手前で 599・本人の Bridge は 404）と、突き合わせの組の道具で整えた本番の画面を測る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { choiceAlignLines, choiceAlignOf } from "../_lib/choice-align.mjs";
import {
  FIDELITY,
  MOCK_FLOWS,
  MOCK_OWNERS,
  ROOT,
  directIn,
  fidelityOwner,
  guard,
  open,
  measureFidelity,
  measureMockFlow,
  usesChoiceParts,
} from "../_lib/choice-leaf";

const ME = "K-1309";
/** この葉が置き換えるファイル（K-642 の切る段・本線 b05d95102c の直書きの検査の当たり） */
const FILES = [
  "apps/web/components/ai/composer.tsx",
  "apps/web/components/ai/settings.tsx",
  "apps/web/features/F1/consent-terms/consent-terms.tsx",
  "apps/web/features/F3/connect-pc/pc-row-parts.tsx",
  "apps/web/features/F4/create-ticket/notify-picker.tsx",
  "apps/web/features/F4/ticket-list/list-columns.tsx",
  "apps/web/features/F4/ticket-list/list-table.tsx",
];
/** 共通の部品を import して使うファイル */
const USES = [
  "apps/web/components/ai/composer.tsx",
  "apps/web/components/ai/settings.tsx",
  "apps/web/features/F1/consent-terms/consent-terms.tsx",
  "apps/web/features/F3/connect-pc/pc-row-parts.tsx",
  "apps/web/features/F4/create-ticket/notify-picker.tsx",
  "apps/web/features/F4/ticket-list/list-columns.tsx",
  "apps/web/features/F4/ticket-list/list-table.tsx",
];
const MINE = MOCK_FLOWS.filter((f) => MOCK_OWNERS[f] === ME);

test(`K1309-SRC-001 受け持ちの ${FILES.length} ファイルに、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所で、どのファイルも在る`, () => {
  const hits = directIn(FILES);
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
  for (const f of FILES) expect(() => readFileSync(join(ROOT, f)), f).not.toThrow();
});

test(`K1309-SRC-002 丸・四角を描くファイル（${USES.length} 個）は、どれも共通の部品（@/components/k の Checkbox・Radio・RadioGroup のどれか）を import して描いている（消して直書きを無くしたのではない）`, () => {
  const not = USES.filter((f) => !usesChoiceParts(f));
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

test(`K1309-UI-001 受け持ちの置き場の流れ（${MINE.join("・") || "なし"}）が 1 つ以上で、どれも表に載る（tests/_lib/choice-leaf.ts の MOCK_OWNERS）`, () => {
  expect(MINE.length).toBeGreaterThan(0);
});

for (const flow of MINE) {
  test(`K1309-UI-002 置き場 /dev/mock/${flow} の全部の状態（索引のリンクの先）：幅 1440 と 375 で、どの選択の印も字の 1 行目の真ん中・同じ並びの左端・印と字の間が 1px 以内（測った状態の数と印の数を注記に出す）`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const r = await measureMockFlow(page, flow);
    expect(r.states, `/dev/mock/${flow} の索引に状態のリンクが無い`).toBeGreaterThan(0);
    test.info().annotations.push({ type: "測った印", description: `${r.states} 状態・${r.measured} 個` });
    expect(r.bad, r.bad.join("\n")).toEqual([]);
  });
}

/** 本物の選択が必ず在る組と、測れる字のある印の下の数 */
const MUST: Record<string, number> = { "consent-terms": 1 };
const GROUPS = FIDELITY.filter((g) => fidelityOwner(g.id) === ME);

test(`K1309-UI-004 受け持ちの本番の画面の組（fidelity.json の入れた組のうち fidelityOwner が K-1309 の物）が 1 つ以上で、${Object.keys(MUST).join("・")} を含む`, () => {
  expect(GROUPS.length).toBeGreaterThan(0);
  expect(GROUPS.map((g) => g.id)).toEqual(expect.arrayContaining(Object.keys(MUST)));
});

for (const g of GROUPS) {
  test(`K1309-UI-005 本番の画面 ${g.id}（${g.app}）：組の道具で整え、組の幅の広い方と狭い方で、どの選択の印も 1px 以内${g.id in MUST ? `。字のある印を ${MUST[g.id]} 個以上測る` : ""}`, async ({
    browser,
  }) => {
    const r = await measureFidelity(browser, g);
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    if (g.id in MUST) expect(r.least, `${g.id} で測った印が少ない`).toBeGreaterThanOrEqual(MUST[g.id]!);
  });
}
