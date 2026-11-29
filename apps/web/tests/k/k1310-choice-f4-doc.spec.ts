// K-1310「丸い選択・四角い選択を共通の部品に替える：F4 の文書・複製・つながり・親・項目・仕様」の試験（実装より先に積む・K-642 の切る段から分けた葉）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9。部品（Checkbox・Radio・RadioGroup）は K-642 が作る（depends_on）。
//   直書きの検査は scripts/ci/choice_direct_gate.py（K-642 が写す）。測る関数は tests/_lib/choice-align.mjs、道具は tests/_lib/choice-leaf.ts。
//   口は呼ばない置き場（網の手前で 599・本人の Bridge は 404）と、突き合わせの組の道具で整えた本番の画面を測る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { MOCK_FLOWS, MOCK_OWNERS, ROOT, directIn, measureMockFlow, usesChoiceParts } from "../_lib/choice-leaf";

const ME = "K-1310";
/** この葉が置き換えるファイル（K-642 の切る段・本線 b05d95102c の直書きの検査の当たり） */
const FILES = [
  "apps/web/features/F4/doc/create-views.tsx",
  "apps/web/features/F4/doc/detail-extra.tsx",
  "apps/web/features/F4/doc/editor/doc-view-live.tsx",
  "apps/web/features/F4/doc/editor/doc-view.tsx",
  "apps/web/features/F4/doc/views.tsx",
  "apps/web/features/F4/duplicate/views.tsx",
  "apps/web/features/F4/items/custom-input.tsx",
  "apps/web/features/F4/links/views.tsx",
  "apps/web/features/F4/parent/views.tsx",
  "apps/web/features/F4/specs/spec-row.tsx",
];
/** 共通の部品を import して使うファイル */
const USES = [
  "apps/web/features/F4/doc/create-views.tsx",
  "apps/web/features/F4/doc/detail-extra.tsx",
  "apps/web/features/F4/doc/editor/doc-view-live.tsx",
  "apps/web/features/F4/doc/editor/doc-view.tsx",
  "apps/web/features/F4/doc/views.tsx",
  "apps/web/features/F4/duplicate/views.tsx",
  "apps/web/features/F4/items/custom-input.tsx",
  "apps/web/features/F4/links/views.tsx",
  "apps/web/features/F4/parent/views.tsx",
  "apps/web/features/F4/specs/spec-row.tsx",
];
const MINE = MOCK_FLOWS.filter((f) => MOCK_OWNERS[f] === ME);
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test(`K1310-SRC-001 受け持ちの ${FILES.length} ファイルに、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所で、どのファイルも在る`, () => {
  const hits = directIn(FILES);
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
  for (const f of FILES) expect(() => readFileSync(join(ROOT, f)), f).not.toThrow();
});

test(`K1310-SRC-002 丸・四角を描くファイル（${USES.length} 個）は、どれも共通の部品（@/components/k の Checkbox・Radio・RadioGroup のどれか）を import して描いている（消して直書きを無くしたのではない）`, () => {
  const not = USES.filter((f) => !usesChoiceParts(f));
  expect(not, `部品を使っていない：\n${not.join("\n")}`).toEqual([]);
});

test(`K1310-SRC-003 受け持ちのファイル（注を除く）に、部品に替えて消した小窓の印のクラス k-dialog-check が 0 か所`, () => {
  for (const f of [...FILES, ...[]]) {
    const s = noComments(readFileSync(join(ROOT, f), "utf8"));
    expect(s.includes("k-dialog-check"), `${f} に k-dialog-check が残っている`).toBe(false);
  }
});

test(`K1310-UI-001 受け持ちの置き場の流れ（${MINE.join("・") || "なし"}）が 1 つ以上で、どれも表に載る（tests/_lib/choice-leaf.ts の MOCK_OWNERS）`, () => {
  expect(MINE.length).toBeGreaterThan(0);
});

for (const flow of MINE) {
  test(`K1310-UI-002 置き場 /dev/mock/${flow} の全部の状態（索引のリンクの先）：幅 1440 と 375 で、どの選択の印も字の 1 行目の真ん中・同じ並びの左端・印と字の間が 1px 以内（測った状態の数と印の数を注記に出す）`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const r = await measureMockFlow(page, flow);
    expect(r.states, `/dev/mock/${flow} の索引に状態のリンクが無い`).toBeGreaterThan(0);
    test.info().annotations.push({ type: "測った印", description: `${r.states} 状態・${r.measured} 個` });
    expect(r.bad, r.bad.join("\n")).toEqual([]);
  });
}
