// K-1311「丸い選択・四角い選択を共通の部品に替える：F5 の承認・確かめ・まとめて・部屋と F7 の消す・期限・日程・知らせ・保存」の試験（実装より先に積む・K-642 の切る段から分けた葉）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9。部品（Checkbox・Radio・RadioGroup）は K-642 が作る（depends_on）。
//   直書きの検査は scripts/ci/choice_direct_gate.py（K-642 が写す）。測る関数は tests/_lib/choice-align.mjs、道具は tests/_lib/choice-leaf.ts。
//   口は呼ばない置き場（網の手前で 599・本人の Bridge は 404）と、突き合わせの組の道具で整えた本番の画面を測る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  FIDELITY,
  MOCK_FLOWS,
  MOCK_OWNERS,
  ROOT,
  directIn,
  fidelityOwner,
  measureFidelity,
  measureMockFlow,
  usesChoiceParts,
} from "../_lib/choice-leaf";

const ME = "K-1311";
/** この葉が置き換えるファイル（K-642 の切る段・本線 b05d95102c の直書きの検査の当たり） */
const FILES = [
  "apps/web/features/F5/approve-complete/approve-confirm.tsx",
  "apps/web/features/F5/approve-complete/return-dialog.tsx",
  "apps/web/features/F5/checks/approve-pending.tsx",
  "apps/web/features/F5/more/choice.tsx",
  "apps/web/features/F5/more/fills/queue-bulk.tsx",
  "apps/web/features/F5/room/proposal.tsx",
  "apps/web/features/F7/delete/delete-dialogs.tsx",
  "apps/web/features/F7/due/due-popover.tsx",
  "apps/web/features/F7/gantt/move-impact-dialog.tsx",
  "apps/web/features/F7/notice/notice-filter.tsx",
  "apps/web/features/F7/saved/parts.tsx",
];
/** 共通の部品を import して使うファイル */
const USES = [
  "apps/web/features/F5/approve-complete/approve-confirm.tsx",
  "apps/web/features/F5/approve-complete/return-dialog.tsx",
  "apps/web/features/F5/checks/approve-pending.tsx",
  "apps/web/features/F5/more/choice.tsx",
  "apps/web/features/F5/more/fills/queue-bulk.tsx",
  "apps/web/features/F5/room/proposal.tsx",
  "apps/web/features/F7/delete/delete-dialogs.tsx",
  "apps/web/features/F7/due/due-popover.tsx",
  "apps/web/features/F7/gantt/move-impact-dialog.tsx",
  "apps/web/features/F7/notice/notice-filter.tsx",
  "apps/web/features/F7/saved/parts.tsx",
];
const MINE = MOCK_FLOWS.filter((f) => MOCK_OWNERS[f] === ME);
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test(`K1311-SRC-001 受け持ちの ${FILES.length} ファイルに、丸・四角の直書き（choice_direct_gate.py の当たり）が 0 か所で、どのファイルも在る`, () => {
  const hits = directIn(FILES);
  expect(hits, `部品を使わずに直に書いている：\n${hits.join("\n")}`).toEqual([]);
  for (const f of FILES) expect(() => readFileSync(join(ROOT, f)), f).not.toThrow();
});

test(`K1311-SRC-002 丸・四角を描くファイル（${USES.length} 個）は、どれも共通の部品（@/components/k の Checkbox・Radio・RadioGroup のどれか）を import して描いている（消して直書きを無くしたのではない）`, () => {
  const not = USES.filter((f) => !usesChoiceParts(f));
  expect(not, `部品を使っていない：\n${not.join("\n")}`).toEqual([]);
});

test(`K1311-SRC-003 受け持ちのファイル と features/F5/more/more.css（注を除く）に、部品に替えて消した小窓の印のクラス k-dialog-check が 0 か所`, () => {
  for (const f of [...FILES, ...["apps/web/features/F5/more/more.css"]]) {
    const s = noComments(readFileSync(join(ROOT, f), "utf8"));
    expect(s.includes("k-dialog-check"), `${f} に k-dialog-check が残っている`).toBe(false);
  }
});

test(`K1311-UI-001 受け持ちの置き場の流れ（${MINE.join("・") || "なし"}）が 1 つ以上で、どれも表に載る（tests/_lib/choice-leaf.ts の MOCK_OWNERS）`, () => {
  expect(MINE.length).toBeGreaterThan(0);
});

for (const flow of MINE) {
  test(`K1311-UI-002 置き場 /dev/mock/${flow} の全部の状態（索引のリンクの先）：幅 1440 と 375 で、どの選択の印も字の 1 行目の真ん中・同じ並びの左端・印と字の間が 1px 以内（測った状態の数と印の数を注記に出す）`, async ({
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
const MUST: Record<string, number> = { "return-modal": 2 };
const GROUPS = FIDELITY.filter((g) => fidelityOwner(g.id) === ME);

test(`K1311-UI-003 受け持ちの本番の画面の組（fidelity.json の入れた組のうち fidelityOwner が K-1311 の物）が 1 つ以上で、${Object.keys(MUST).join("・")} を含む`, () => {
  expect(GROUPS.length).toBeGreaterThan(0);
  expect(GROUPS.map((g) => g.id)).toEqual(expect.arrayContaining(Object.keys(MUST)));
});

for (const g of GROUPS) {
  test(`K1311-UI-004 本番の画面 ${g.id}（${g.app}）：組の道具で整え、組の幅の広い方と狭い方で、どの選択の印も 1px 以内${g.id in MUST ? `。字のある印を ${MUST[g.id]} 個以上測る` : ""}`, async ({
    browser,
  }) => {
    const r = await measureFidelity(browser, g);
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    if (g.id in MUST) expect(r.least, `${g.id} で測った印が少ない`).toBeGreaterThanOrEqual(MUST[g.id]!);
  });
}
