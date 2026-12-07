// K-1468「やり取りの欄と版の頁で、K-1462〜K-1466 が足した更新の行（誰が＝AI・自動の処理・新しい欄）を字で読めるようにする」の画面の試験（実 Chrome・実装より先に積む）。
//   純粋な文の表は apps/web/test/k1468-change-text.test.ts（K1468-UN-001〜006）。
//   やり取りの画面は K-392 の道具 thread-mock.ts（mockThread・openThread・change）で開き、更新の行の actor と changes だけを差し替える。
//   口の答えの形（K-1462）：人の行の actor は { member_id, display_name, call_name }・AI の行は { …持ち主, by: "ai" }（持ち主が無ければ null）・自動の処理は { by: "system" }
//   版の頁は K-449 の道具 versions-mock.ts（点に by_kind を足した）で開く。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { TAKA_W, change, mockThread, openThread, overflowX, panel, type TimelineItem, type Who } from "./thread-mock";
import { mockVersions, openVersions, verItems } from "./versions-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const lines = (page: Page) => panel(page).locator(".k-talk-line");
const asAi = (c: TimelineItem, owner: Who | null = TAKA_W): TimelineItem => ({
  ...c,
  actor: owner === null ? null : ({ ...owner, by: "ai" } as unknown as Who),
});
const asSystem = (c: TimelineItem): TimelineItem => ({ ...c, actor: { by: "system" } as unknown as Who });
const open = async (page: Page, items: TimelineItem[], w = 1440) => {
  await mockThread(page, { items });
  await openThread(page, w);
};
const STAGE = (from: string, to: string) => [{ field: "stage", from, to }];

test("K1468-UI-001 AI の更新の行（actor に持ち主と by ai）：名前は「高本のAI」・顔は「AI」の字で色は無し（人の色にしない）。持ち主の無い AI の行（actor が null）は今のまま「AI」", async ({
  page,
}) => {
  await open(page, [
    asAi(change(TAKA_W, "2025-11-21 10:41", STAGE("実行中", "作業中"))),
    asAi(change(TAKA_W, "2025-11-21 10:42", [{ field: "delegated_to_clone", from: "true", to: "false" }]), null),
  ]);
  const l = lines(page);
  await expect(l.nth(0)).toContainText(/高本のAI\s?が状態を\s?実行中 → 作業中\s?に変えた/);
  const face = l.nth(0).locator(".k-talk-avatar").first();
  await expect(face).toHaveAttribute("data-glyph", "AI");
  await expect(face).not.toHaveAttribute("data-tone", /.+/);
  await expect(l.nth(1)).toContainText(/^\s*AI\s?がAI に任せる印を外しました/);
});

test("K1468-UI-002 自動の処理の更新の行（actor が { by: system }）：名前は「自動の処理」・顔は「自」の字（人の色にしない）・画面が落ちない", async ({
  page,
}) => {
  await open(page, [asSystem(change(TAKA_W, "2025-11-21 11:00", STAGE("実行中", "承認待ち")))]);
  const l = lines(page);
  await expect(l.nth(0)).toContainText(/自動の処理\s?が状態を\s?実行中 → 承認待ち\s?に変えた/);
  const face = l.nth(0).locator(".k-talk-avatar").first();
  await expect(face).toHaveAttribute("data-glyph", "自");
  await expect(face).not.toHaveAttribute("data-tone", /.+/);
});

test("K1468-UI-003 足した欄の行が流れに並ぶ：作成・複製・グループ・リンク・ゲストへの共有・削除・元に戻した・仕様を書かない訳（名前・文・時刻）", async ({
  page,
}) => {
  await open(page, [
    change(TAKA_W, "2025-11-21 09:00", [
      { field: "created", from: null, to: "EG-129", note: "EG-128 を複製して作った" },
    ]),
    change(TAKA_W, "2025-11-21 09:05", [{ field: "scope", from: "営業", to: "受託開発" }]),
    change(TAKA_W, "2025-11-21 09:10", [{ field: "link", from: null, to: "EG-130", note: "related" }]),
    change(TAKA_W, "2025-11-21 09:15", [{ field: "guest_share", from: null, to: "サンプル商事の窓口" }]),
    change(TAKA_W, "2025-11-21 09:20", [{ field: "deleted", from: "false", to: "true" }]),
    change(TAKA_W, "2025-11-21 09:25", [{ field: "deleted", from: "true", to: "false" }]),
    change(TAKA_W, "2025-11-21 09:30", [{ field: "no_spec_reason", from: null, to: "確かめる物が無い" }]),
  ]);
  await expect(lines(page)).toHaveText([
    /^\s*高本\s?がEG-128 を複製して作りました\s*09:00\s*$/,
    /^\s*高本\s?がグループを 営業 → 受託開発 に変えました\s*09:05\s*$/,
    /^\s*高本\s?がEG-130 とリンクしました\s*09:10\s*$/,
    /^\s*高本\s?がゲストの「サンプル商事の窓口」に見せました\s*09:15\s*$/,
    /^\s*高本\s?がチケットを削除しました\s*09:20\s*$/,
    /^\s*高本\s?がチケットを元に戻しました\s*09:25\s*$/,
    /^\s*高本\s?が仕様を書かない訳を「確かめる物が無い」にしました\s*09:30\s*$/,
  ]);
});

test("K1468-UI-004 幅 375・768・1440：AI・自動の処理・長い題名の行があっても横にはみ出さない（scrollWidth − clientWidth が 0）", async ({
  page,
}) => {
  const items = [
    asAi(change(TAKA_W, "2025-11-21 10:41", STAGE("実行中", "作業中"))),
    asSystem(change(TAKA_W, "2025-11-21 11:00", STAGE("実行中", "承認待ち"))),
    change(TAKA_W, "2025-11-21 11:05", [{ field: "title", from: "あ".repeat(60), to: "い".repeat(60) }]),
  ];
  for (const w of [375, 768, 1440]) {
    await open(page, items, w);
    await expect(lines(page)).toHaveCount(3);
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
  }
});

test("K1468-UI-005 版の頁の項目の変更：点の誰がは by_kind で、自動の処理は「自動の処理」・AI は持ち主が在れば「高本のAI」・無ければ「AI」（answer=ca6e30bdb31e）・人は名前（by_kind の無い前の答えは今のまま）", async ({
  page,
}) => {
  await mockVersions(page, {
    points: [
      { n: 1, at: "2026-11-21T00:40:00Z", by: "高本", summary: "作成" },
      { n: 2, at: "2026-11-21T01:05:00Z", by: "高本", ai: true, kind: "ai", summary: "状態を変えた" },
      { n: 3, at: "2026-11-21T01:42:00Z", by: null, ai: true, kind: "ai", summary: "状態を変えた" },
      { n: 4, at: "2026-11-21T01:50:00Z", by: null, kind: "system", summary: "状態を変えた" },
    ],
    diffs: { "3-4": [] },
  });
  await openVersions(page, "?of=items");
  await expect(verItems(page).locator("small")).toHaveText([
    "自動の処理 ・ 11/21 10:50 ・ 状態を変えた",
    "AI ・ 11/21 10:42 ・ 状態を変えた",
    "高本のAI ・ 11/21 10:05 ・ 状態を変えた",
    "高本 ・ 11/21 09:40 ・ 作成",
  ]);
});

test("K1468-UI-007 知らない形の actor（member_id も by の ai／system も無い物・by の字が違う物）：画面は落ちず、名前は「AI」（actor が null と同じ）・顔は「AI」", async ({
  page,
}) => {
  await open(page, [
    { ...change(TAKA_W, "2025-11-21 12:00", STAGE("作業中", "完了")), actor: { by: "robot" } as unknown as Who },
    { ...change(TAKA_W, "2025-11-21 12:01", STAGE("完了", "作業中")), actor: {} as unknown as Who },
  ]);
  const l = lines(page);
  await expect(l).toHaveCount(2);
  for (const i of [0, 1]) {
    await expect(l.nth(i)).toContainText(/^\s*AI\s?が状態を/);
    await expect(l.nth(i).locator(".k-talk-avatar").first()).toHaveAttribute("data-glyph", "AI");
  }
});

test("K1468-UI-008 正のモックと本番の突き合わせ：/dev/mock/f4v2/f4v2-detail-thread-auto（本番の部品で並べた状態）の行の字が、同じ答えを本番のやり取りの欄に置いたときの行の字と 1 行ずつ同じ（10 行・幅 1440）", async ({
  page,
}) => {
  const res = await page.goto("/dev/mock/f4v2/f4v2-detail-thread-auto");
  expect(res?.status() ?? 0).toBeLessThan(400);
  const mockLines = page.locator(".k-talk-line");
  await expect(mockLines).toHaveCount(10);
  const fromMock = (await mockLines.allInnerTexts()).map((x) => x.replace(/\s+/g, ""));
  await open(page, [
    change(TAKA_W, "2025-11-21 09:00", [
      { field: "created", from: null, to: "EG-129", note: "EG-128 を複製して作った" },
    ]),
    change(TAKA_W, "2025-11-21 09:05", [{ field: "scope", from: "営業", to: "受託開発" }]),
    change(TAKA_W, "2025-11-21 09:10", [{ field: "link", from: null, to: "EG-130", note: "related" }]),
    change(TAKA_W, "2025-11-21 09:15", [{ field: "guest_share", from: null, to: "サンプル商事の窓口" }]),
    change(TAKA_W, "2025-11-21 09:30", [{ field: "no_spec_reason", from: null, to: "確かめる物が無い" }]),
    asAi(change(TAKA_W, "2025-11-21 10:41", STAGE("実行中", "作業中"))),
    asAi(change(TAKA_W, "2025-11-21 10:42", [{ field: "delegated_to_clone", from: "true", to: "false" }])),
    asSystem(change(TAKA_W, "2025-11-21 11:00", STAGE("実行中", "承認待ち"))),
    change(TAKA_W, "2025-11-21 11:20", [{ field: "deleted", from: "false", to: "true" }]),
    change(TAKA_W, "2025-11-21 11:25", [{ field: "deleted", from: "true", to: "false" }]),
  ]);
  await expect(lines(page)).toHaveCount(10);
  const fromApp = (await lines(page).allInnerTexts()).map((x) => x.replace(/\s+/g, ""));
  expect(fromMock).toEqual(fromApp);
});

test("K1468-UI-006 人が確かめる：AI と自動の処理の顔の色と字の並び（「自」の顔が人の顔と見分けられ、名前と文の間の空白が人の行と同じ）・版の頁の「自動の処理」の字の大きさが人の名前と同じ", async ({
  page,
}) => {
  test.skip(true, "judge-skip：見た目は段 v1.0.4 の人の確認の表で代表が見る（人が確かめる）");
  await open(page, []);
});
