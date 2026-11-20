// K-447「画面：詳細の区画を書き直す（読む形の見出しの「書く」→ 区画ごとの紺の太線の枠・入力欄・自動保存の印・書きかけの印・書き終える・やめる・先に直されたとき 409 の帯と「比べる」・書いた中身は残る）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f4/f4-edit-section・f4-edit-conflict・f4-edit-session-lost（本番と同じ部品 features/F4/sections/edit-views.tsx・まとめ役の下絵の直しの後の形＝1 つの区画だけが枠になり、ほかの区画は読む形）。
//   詳細の画面と getTicket は前からの土台（approve-complete.harness.ts の mockApi）。区画を直す口 updateTicketSection は網の手前で差し替える
//   （口の葉 K-432 と同時に書いているため。答えの形は 11_tickets/K-432.md の「実施事項」）。差し替えの道具は sections-mock.ts（この葉が持つ・K-448 が使う）。
//   書き方は 11_tickets/K-447.md の「画面の形」「画面が送る値」。口は呼ぶだけで、本物の DB には触らない。本人の Bridge（127.0.0.1:38617）にも届かせない。
//   固定の待ちは使わない（要素と口の答えを待つ・二度押しは答えを止めて数える）。getByLabel・getByRole・getByText の name は exact。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { TICKET } from "../features/F5/approve-complete.harness";
import { countWrites, expectInert } from "./kit";
import {
  DEFAULT_SECTIONS,
  KIND_MOCK5,
  KIND_TASK,
  WIDTHS,
  cancelBtn,
  fieldOf,
  finishBtn,
  conflict as conflict409,
  frameOf,
  framesCount,
  mockSections,
  msg,
  notFound,
  openDetail,
  overflowX,
  readSection,
  sent,
  startBtn,
  statusOf,
  tools,
  type KindSec,
  type SecRow,
} from "./sections-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

/** この PC の書きかけの写しの鍵（K-447.md「画面の形」・区画ごと）。頭が kaname.ticket-draft ＝ ログアウトとほかの 401 の clearDraftCopies が消す頭（共有 PC で次の人に見せない） */
const COPY = (key: string): string => `kaname.ticket-draft.body.${TICKET}.${key}`;
const SAVED_AT = "2026-11-20T01:42:00Z"; // 日本時間 10:42
const SAVED_TEXT = "自動で保存しました（10:42）";
/** 409 の帯の字は決定 D-150.13（口の文の名前入り「〇〇さんが先に直しました。読み直してから、もう一度直してください」を 2 つに分けて出す。名前が分からないときは「ほかの人」） */
const BAND_TITLE = "佐藤さんが先に直しました";
const BAND_TITLE_NONAME = "ほかの人が先に直しました";
const BAND_SUB = "読み直してから、もう一度直してください。";
/** ログインが切れたときの赤い箱（下絵 f4-edit-session-lost の字。入り直すと書いている内容は消える） */
const LOST_TITLE = "ログインが切れました";
const LOST_SUB = "入り直すと、いま書いている内容は消えます。必要なら、先に別の場所へ写してください。";
const OPEN_VERSIONS = "kaname:f4:open-versions"; // 「比べる」が投げる合図（K-449 の版と差分の小窓が聞く・K-447.md）

const conflictBand = (page: Page, label: string, title = BAND_TITLE): Locator =>
  readSection(page, label).getByRole("alert").filter({ hasText: title });
const copyOf = (page: Page, key: string) =>
  page.evaluate((k) => {
    const v = window.localStorage.getItem(k);
    return v === null ? null : (JSON.parse(v) as { savedAt: string; text: string; base: number });
  }, COPY(key));
const begin = async (page: Page, label = "目的", width = 1440): Promise<void> => {
  await openDetail(page, width);
  await startBtn(page, label).click();
  await expect(frameOf(page, label)).toBeVisible();
};
/** 完了の条件（チェックリスト）の 1 件目の欄 */
const done1 = (page: Page): Locator => frameOf(page, "完了の条件").getByRole("textbox", { name: "1 件目", exact: true });

/** 完了の条件を直して書き終える：別の人が先に版 3 にしている（K-432 の 409・E-SEC-004） */
async function conflictOnDone(page: Page) {
  const m = await mockSections(page);
  m.before = (_n, key, mm) => {
    const s = mm.sections.find((x) => x.key === "done");
    if (key === "done" && s) {
      s.version = 3;
      s.text = "- 先方が請求書を受け取り、支払いも済んだ";
    }
  };
  await begin(page, "完了の条件");
  await done1(page).fill("先方が請求書を受け取った（PDF）");
  await finishBtn(page, "完了の条件").click();
  await expect(conflictBand(page, "完了の条件")).toBeVisible();
  return m;
}

// ---------------------------------------------------------------- 見た目の突き合わせの組（下絵と本番で同じセレクタ）
const BOX = ["width", "x", "y", "background-color", "border-top-color", "border-top-width", "border-top-left-radius"];
const TXT = ["font-size", "font-weight", "color", "line-height", "x", "y", "texts"];
const CTL = ["width", "height", "x", "y", "font-size", "color", "background-color", "border-top-color", "texts"];
const EDIT_PAIRS: FidelityPair[] = (
  [
    ["frame", ".k-f4-edit-frame", BOX],
    ["bar", ".k-f4-edit-bar", ["x", "y", "width", "height", "border-bottom-color"]],
    ["save", ".k-f4-edit-save", TXT],
    ["finish", '.k-f4-edit-bar button[data-variant="primary"]', CTL],
    ["cancel", '.k-f4-edit-bar button[data-variant="outlined"]', CTL],
    ["band", ".k-f4-edit-notice .k-band", [...BOX, "texts"]],
    ["compare", ".k-f4-edit-notice .k-band button", CTL],
    ["mark", ".k-f4-edit-frame .k-badge", [...BOX, "font-size", "color", "texts"]],
    ["ver", ".k-f4-edit-frame .k-f4-edit-ver", ["font-size", "color", "texts"]],
  ] as const
).map(([role, sel, props]) => ({ name: role, role, canvas: sel, app: sel, props: [...props] }));

/** 下絵（render-detail.tsx・detail-samples.tsx）の見本の区画（まとめ役の直しの後）：版はどれも 2・完了の条件だけが枠 */
const MOCK_GOAL = "山田様の問い合わせ（保守の範囲）に、今日中に一次返信する";
const MOCK_DONE = ["山田様に一次返信のメールが届いている", "詳しい回答の期日を伝えている"];
const mockSections5 = (): SecRow[] => [
  { key: "purpose", label: "目的", text: MOCK_GOAL, version: 2, position: 10 },
  { key: "done", label: "完了の条件", text: MOCK_DONE[0]!, version: 2, position: 20 },
  { key: "todo", label: "実施事項", text: "- 山田様の問い合わせを読む\n- [x] 保守の範囲を確かめる\n- 返信の文面を書く", version: 2, position: 50 },
];

async function driveEdit(page: Page, width: number, kind: "plain" | "conflict" | "session"): Promise<void> {
  const conflict = kind === "conflict";
  await page.clock.setFixedTime(new Date(SAVED_AT));
  const m = await mockSections(page, { sections: mockSections5(), kind: KIND_MOCK5 });
  m.before = (_n, key, mm) => {
    const s = mm.sections.find((x) => x.key === "done");
    if (conflict && key === "done" && s) s.version = 3;
  };
  if (conflict) m.next = [conflict409("鈴木さんが先に直しました。読み直してから、もう一度直してください")];
  if (kind === "session") m.next = [{ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } }];
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  expect((await page.goto(`/tickets/${TICKET}`))?.status()).toBe(200);
  await startBtn(page, "完了の条件").click();
  await expect(frameOf(page, "完了の条件")).toBeVisible();
  await fieldOf(page, "完了の条件").fill(MOCK_DONE.join("\n"));
  await expect(statusOf(page, "完了の条件")).toHaveText(SAVED_TEXT);
  if (conflict) {
    await finishBtn(page, "完了の条件").click();
    await expect(conflictBand(page, "完了の条件", "鈴木さんが先に直しました")).toBeVisible();
  }
  if (kind === "session") {
    await finishBtn(page, "完了の条件").click();
    await expect(readSection(page, "完了の条件").getByRole("alert").filter({ hasText: LOST_TITLE })).toBeVisible();
  }
}

// ---------------------------------------------------------------- 入口

test("K447-UI-001 入口：読む形では各区画の見出しの右に「〇〇を書く」（目的を書く・完了の条件を書く・実施事項を書く・押せる）。口が書けない区画（成果物・決定ログ。テスト仕様も）には「書く」が出ない（読むだけ）。区画は今の見た目のまま（見出しと本文）で、枠も帯も出ない。開いた時点の口は getTicket 1 回だけ（ticket_kinds も PATCH も 0 回）", async ({
  page,
}) => {
  const sections: SecRow[] = [
    ...DEFAULT_SECTIONS(),
    { key: "artifacts", label: "成果物", text: "11 月分の請求書（PDF）", version: 1, position: 60 },
    { key: "decisions", label: "決定ログ", text: "- 回答は今日中に一次返信する", version: 1, position: 70 },
  ];
  const m = await mockSections(page, { sections });
  await openDetail(page);
  for (const s of DEFAULT_SECTIONS()) {
    const sec = readSection(page, s.label);
    await expect(sec.locator("h2")).toContainText(s.label);
    await expect(sec.locator("p.k-pre")).toHaveText(s.text);
    await expect(startBtn(page, s.label)).toBeVisible();
    await expect(startBtn(page, s.label)).not.toHaveAttribute("aria-disabled", "true");
  }
  for (const label of ["成果物", "決定ログ"]) {
    await expect(readSection(page, label).locator("p.k-pre")).not.toHaveText("");
    await expect(startBtn(page, label)).toHaveCount(0);
    await expect(readSection(page, label).getByRole("button")).toHaveCount(0);
  }
  await expect(framesCount(page)).toHaveCount(0);
  expect(m.ticketReads).toBe(1);
  expect(m.kindReads).toBe(0);
  expect(m.patches).toHaveLength(0);
});

test("K447-UI-002 入口：「目的を書く」を押すと、目的だけが紺の太線（2px）の枠になる（名前「目的を書いている」）。上の帯に「やめる」「書き終える」・自動保存の印は空。目的の欄に今の本文が入り焦点が行く・見出しの札「版 2」・「目的を書く」は消える。ほかの区画は読む形のまま。口は 0 回", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  const frame = frameOf(page, "目的");
  expect(await frame.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe("2px");
  await expect(cancelBtn(page, "目的")).toBeVisible();
  await expect(finishBtn(page, "目的")).toBeVisible();
  await expect(statusOf(page, "目的")).toHaveText("");
  await expect(fieldOf(page, "目的")).toHaveValue("月末の請求を出す");
  await expect(fieldOf(page, "目的")).toBeFocused();
  await expect(frame.getByText("版 2", { exact: true })).toBeVisible();
  await expect(startBtn(page, "目的")).toHaveCount(0);
  await expect(startBtn(page, "完了の条件")).toBeVisible();
  await expect(framesCount(page)).toHaveCount(1);
  expect(m.kindReads).toBe(0);
  expect(m.patches).toHaveLength(0);
});

// ---------------------------------------------------------------- 書き終える（正常）

test("K447-UI-003 入力：目的を直して「書き終える」：口に 1 回（PATCH /sections/purpose・{ version: 2, text }・Idempotency-Key つき）。枠が閉じ、getTicket をもう一度読み（別の GET）、読む形の目的が新しい文。開き直しても新しい文・写し無し", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("月末の請求書を、今日中に出す");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  await expect(readSection(page, "目的").locator("p.k-pre")).toHaveText("月末の請求書を、今日中に出す");
  expect(sent(m)).toEqual([{ key: "purpose", version: 2, text: "月末の請求書を、今日中に出す" }]);
  expect(m.patches[0]!.headers["idempotency-key"]).toBeTruthy();
  expect(m.ticketReads).toBe(2);
  expect(m.sections.find((s) => s.key === "purpose")!.version).toBe(3);
  await page.reload();
  await expect(readSection(page, "目的").locator("p.k-pre")).toHaveText("月末の請求書を、今日中に出す");
  expect(await copyOf(page, "purpose")).toBeNull();
});

test("K447-UI-004 操作の揺れ：目的と完了の条件を同時に書いている：それぞれが自分の枠・自分の帯。目的を書き終えても、完了の条件の枠と書いた字はそのまま（口は目的の分だけ・版 2）。続けて完了の条件を書き終えると、その分が版 2 で送られる", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  await startBtn(page, "完了の条件").click();
  await expect(framesCount(page)).toHaveCount(2);
  await fieldOf(page, "目的").fill("月末の請求書を出す");
  await done1(page).fill("先方が請求書を受け取り、受領の返事が来た");
  await finishBtn(page, "目的").click();
  await expect(frameOf(page, "目的")).toHaveCount(0);
  await expect(frameOf(page, "完了の条件")).toBeVisible();
  await expect(done1(page)).toHaveValue("先方が請求書を受け取り、受領の返事が来た");
  expect(sent(m)).toEqual([{ key: "purpose", version: 2, text: "月末の請求書を出す" }]);
  await finishBtn(page, "完了の条件").click();
  await expect(framesCount(page)).toHaveCount(0);
  expect(sent(m)).toEqual([
    { key: "purpose", version: 2, text: "月末の請求書を出す" },
    { key: "done", version: 2, text: "- 先方が請求書を受け取り、受領の返事が来た" },
  ]);
  await expect(readSection(page, "完了の条件").locator("p.k-pre")).toHaveText("- 先方が請求書を受け取り、受領の返事が来た");
});

test("K447-UI-005 入力：チェックリスト（実施事項）：2 件目を済みにし、項目を 1 つ足して書き終える。文字は「- 」（未）と「- [x] 」（済）の行（口の葉 K-432・K-442 の形）で 1 回だけ送り、読む形にそのまま出る", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "実施事項");
  const frame = frameOf(page, "実施事項");
  await frame.getByRole("checkbox", { name: "2 件目を済みにする", exact: true }).check();
  await frame.getByRole("button", { name: "＋ 項目を足す", exact: true }).click();
  await frame.getByRole("textbox", { name: "3 件目", exact: true }).fill("控えを残す");
  await finishBtn(page, "実施事項").click();
  await expect(framesCount(page)).toHaveCount(0);
  const text = "- 請求書を作る\n- [x] 先方に送る\n- 控えを残す";
  expect(sent(m)).toEqual([{ key: "todo", version: 4, text }]);
  await expect(readSection(page, "実施事項").locator("p.k-pre")).toHaveText(text);
});

test("K447-UI-006 入力：箇条書き（前提と制約）と表（請求の内訳）に行を足して書き終える。箇条書きは「- 」の行、表は「| 列 | 列 |」の行（先頭は列の名前）で、口には文字 1 つで 1 区画ずつ送る", async ({
  page,
}) => {
  const kind: KindSec[] = [
    ...KIND_TASK,
    { key: "breakdown", label: "請求の内訳", mode: "show", content_type: "table", hint: null, used_for_acceptance: false },
  ];
  const sections: SecRow[] = [
    ...DEFAULT_SECTIONS(),
    { key: "constraints", label: "前提と制約", text: "- 月末まで", version: 1, position: 30 },
    { key: "breakdown", label: "請求の内訳", text: "| 項目 | 数量 | 単価 |\n| 保守費 | 1 | 50000 |", version: 1, position: 40 },
  ];
  const m = await mockSections(page, { sections, kind });
  await begin(page, "前提と制約");
  const bullets = frameOf(page, "前提と制約");
  await bullets.getByRole("button", { name: "＋ 行を足す", exact: true }).click();
  await bullets.getByRole("textbox", { name: "2 行目", exact: true }).fill("送り方は PDF");
  await finishBtn(page, "前提と制約").click();
  await expect(framesCount(page)).toHaveCount(0);
  await startBtn(page, "請求の内訳").click();
  const table = frameOf(page, "請求の内訳");
  await table.getByRole("button", { name: "＋ 行を足す", exact: true }).click();
  await table.getByRole("textbox", { name: "2 行目の項目", exact: true }).fill("追加対応");
  await table.getByRole("textbox", { name: "2 行目の数量", exact: true }).fill("2");
  await table.getByRole("textbox", { name: "2 行目の単価", exact: true }).fill("20000");
  await finishBtn(page, "請求の内訳").click();
  await expect(framesCount(page)).toHaveCount(0);
  expect(sent(m)).toEqual([
    { key: "constraints", version: 1, text: "- 月末まで\n- 送り方は PDF" },
    { key: "breakdown", version: 1, text: "| 項目 | 数量 | 単価 |\n| 保守費 | 1 | 50000 |\n| 追加対応 | 2 | 20000 |" },
  ]);
});

test("K447-UI-007 入力：何も直さずに「書き終える」：口に 0 回・枠が閉じる・getTicket は読み直さない（開いた 1 回のまま）・この PC の写しも残らない", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  await expect(startBtn(page, "目的")).toBeVisible();
  expect(m.patches).toHaveLength(0);
  expect(m.ticketReads).toBe(1);
  expect(await copyOf(page, "purpose")).toBeNull();
});

test("K447-UI-030 入力：表記ゆらぎ：前後の全角空白は画面で削らず、打ったとおり送る（整えるのは入口の共通の整え＝口の側）。全角空白だけの違いも「直した」として 1 回送る", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("　月末の請求を出す　");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  expect(sent(m)).toEqual([{ key: "purpose", version: 2, text: "　月末の請求を出す　" }]);
});

// ---------------------------------------------------------------- 必須の区画

test("K447-UI-008 入力：必須の区画（目的）を空にして書き終える：口に 0 回・目的の欄の下に「この区画は書かないと残せません」（E-SEC-005 の文）・欄は aria-invalid・枠は開いたまま・書いた中身（空）が残る。字を入れ直すと書き終えられる", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("");
  await finishBtn(page, "目的").click();
  await expect(frameOf(page, "目的").locator(".k-err")).toHaveText(msg("E-SEC-005"));
  await expect(fieldOf(page, "目的")).toHaveAttribute("aria-invalid", "true");
  await expect(frameOf(page, "目的")).toBeVisible();
  expect(m.patches).toHaveLength(0);
  await fieldOf(page, "目的").fill("入れ直した目的");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  expect(sent(m)).toEqual([{ key: "purpose", version: 2, text: "入れ直した目的" }]);
});

test("K447-UI-009 失敗：種別の区画が答えに無い（前の口）でも書ける：区画は文章の欄で出る。必須かどうかは口が決め、409・E-SEC-005 は口の文を目的の欄の下に出す。口に 1 回・枠は開いたまま・空の欄が残る", async ({
  page,
}) => {
  const m = await mockSections(page, { withKindSections: false });
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("");
  await finishBtn(page, "目的").click();
  await expect(frameOf(page, "目的").locator(".k-err")).toHaveText(msg("E-SEC-005"));
  await expect(fieldOf(page, "目的")).toHaveValue("");
  await expect(frameOf(page, "目的")).toBeVisible();
  expect(sent(m)).toEqual([{ key: "purpose", version: 2, text: "" }]);
  await cancelBtn(page, "目的").click();
  await startBtn(page, "完了の条件").click();
  await expect(fieldOf(page, "完了の条件")).toHaveValue("- 先方が請求書を受け取った");
});

// ---------------------------------------------------------------- 先に直された（409・E-SEC-004）

test("K447-UI-010 失敗：完了の条件を書き終えると 409（E-SEC-004・別の人が先に版 3）：その区画の枠の上に、口の文を 2 つに分けた帯「佐藤さんが先に直しました」「読み直してから、もう一度直してください。」と「比べる」「読み直す」・見出しの札「先に直されました（版 3）」・書いた分は残る。getTicket は 2 回目。ほかの区画は読む形のまま", async ({
  page,
}) => {
  const m = await conflictOnDone(page);
  expect(sent(m)).toEqual([{ key: "done", version: 2, text: "- 先方が請求書を受け取った（PDF）" }]);
  const band = conflictBand(page, "完了の条件");
  await expect(band.getByRole("button", { name: "比べる", exact: true })).toBeVisible();
  await expect(band.getByRole("button", { name: "読み直す", exact: true })).toBeVisible();
  await expect(band).toContainText(BAND_SUB);
  await expect(frameOf(page, "完了の条件").getByText("先に直されました（版 3）", { exact: true })).toBeVisible();
  await expect(done1(page)).toHaveValue("先方が請求書を受け取った（PDF）");
  await expect(frameOf(page, "完了の条件")).toBeVisible();
  await expect(readSection(page, "目的").locator("p.k-pre")).toHaveText("月末の請求を出す");
  expect(m.ticketReads).toBe(2);
});

test("K447-UI-011 操作の揺れ：先に直された帯が出たあと、もう一度「書き終える」：新しい版（3）で送って 200・枠と帯が閉じ、読む形の完了の条件が自分の文。PATCH は合計 2 回", async ({
  page,
}) => {
  const m = await conflictOnDone(page);
  await finishBtn(page, "完了の条件").click();
  await expect(framesCount(page)).toHaveCount(0);
  await expect(conflictBand(page, "完了の条件")).toHaveCount(0);
  expect(sent(m)).toEqual([
    { key: "done", version: 2, text: "- 先方が請求書を受け取った（PDF）" },
    { key: "done", version: 3, text: "- 先方が請求書を受け取った（PDF）" },
  ]);
  await expect(readSection(page, "完了の条件").locator("p.k-pre")).toHaveText("- 先方が請求書を受け取った（PDF）");
  expect(m.sections.find((s) => s.key === "done")!.version).toBe(4);
});

test("K447-UI-012 操作の揺れ：帯の「比べる」を押すと、版と差分の小窓を開く合図（window の kaname:f4:open-versions・detail に ticketId と sectionKey「done」）を 1 回投げる。書いた分・札・帯・口（PATCH・getTicket）は変わらない・道も変わらない（開く先は K-449）。「読み直す」を押すと、書いた字を捨てて先に直された本文を欄に読み込み、帯と札が消える（口は呼ばない・枠は開いたまま）", async ({
  page,
}) => {
  const m = await conflictOnDone(page);
  await page.evaluate((name) => {
    const w = window as unknown as { __opened: unknown[] };
    w.__opened = [];
    window.addEventListener(name, (e) => w.__opened.push((e as CustomEvent).detail));
  }, OPEN_VERSIONS);
  const url = page.url();
  const before = { patches: m.patches.length, reads: m.ticketReads };
  await conflictBand(page, "完了の条件").getByRole("button", { name: "比べる", exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __opened: unknown[] }).__opened)).toEqual([
    { ticketId: TICKET, sectionKey: "done" },
  ]);
  expect(page.url()).toBe(url);
  await expect(conflictBand(page, "完了の条件")).toBeVisible();
  await expect(done1(page)).toHaveValue("先方が請求書を受け取った（PDF）");
  expect(m.patches).toHaveLength(before.patches);
  expect(m.ticketReads).toBe(before.reads);
  await conflictBand(page, "完了の条件").getByRole("button", { name: "読み直す", exact: true }).click();
  await expect(done1(page)).toHaveValue("先方が請求書を受け取り、支払いも済んだ");
  await expect(conflictBand(page, "完了の条件")).toHaveCount(0);
  await expect(frameOf(page, "完了の条件").getByText(/先に直されました/)).toHaveCount(0);
  await expect(frameOf(page, "完了の条件")).toBeVisible();
  expect(m.patches).toHaveLength(before.patches);
  expect(m.ticketReads).toBe(before.reads);
});

test("K447-UI-013 手順 S1 の失敗：失敗：口が 403（書けない人）：その区画の枠の上の赤い箱（role=alert）に正本 E-PAGE-002 の文。枠は開いたまま・書いた中身は残る・口 1 回・読み直さない", async ({
  page,
}) => {
  const m = await mockSections(page);
  m.next = [{ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } }];
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書いた目的");
  await finishBtn(page, "目的").click();
  await expect(readSection(page, "目的").getByRole("alert").filter({ hasText: msg("E-PAGE-002") })).toBeVisible();
  await expect(frameOf(page, "目的")).toBeVisible();
  await expect(fieldOf(page, "目的")).toHaveValue("書いた目的");
  expect(m.patches).toHaveLength(1);
  expect(m.ticketReads).toBe(1);
});

test("K447-UI-014 手順 S1 の失敗：失敗：口が 503（E-PAGE-003）：赤い箱に正本の文・書いた中身は残る。もう一度「書き終える」を押すと同じ中身で 2 回目を送り、通ると枠が閉じて赤い箱も消える", async ({
  page,
}) => {
  const m = await mockSections(page);
  m.next = [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: msg("E-PAGE-003") } }];
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書いた目的");
  await finishBtn(page, "目的").click();
  await expect(readSection(page, "目的").getByRole("alert").filter({ hasText: msg("E-PAGE-003") })).toBeVisible();
  await expect(fieldOf(page, "目的")).toHaveValue("書いた目的");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-003") })).toHaveCount(0);
  expect(sent(m)).toEqual([
    { key: "purpose", version: 2, text: "書いた目的" },
    { key: "purpose", version: 2, text: "書いた目的" },
  ]);
});

test("K447-UI-015 利用者の状態：口が 401（ログインが切れた）：入り直しへは勝手に移さず、その区画の上に赤い箱（題「ログインが切れました」・「入り直すと、いま書いている内容は消えます。必要なら、先に別の場所へ写してください。」・ボタン「ログインし直す」）。書いた中身は欄に残り枠は開いたまま。「ログインし直す」を押すと、この PC の写しを消してログインの画面へ移る（続きから書けるとは約束しない）", async ({
  page,
}) => {
  const m = await mockSections(page);
  m.next = [{ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } }];
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書いた目的");
  await expect(statusOf(page, "目的")).toHaveText(/^自動で保存しました（\d\d:\d\d）$/);
  const url = page.url();
  await finishBtn(page, "目的").click();
  const box = readSection(page, "目的").getByRole("alert").filter({ hasText: LOST_TITLE });
  await expect(box).toBeVisible();
  await expect(box).toContainText(LOST_SUB);
  expect(page.url()).toBe(url);
  await expect(fieldOf(page, "目的")).toHaveValue("書いた目的");
  await expect(frameOf(page, "目的")).toBeVisible();
  expect(m.patches).toHaveLength(1);
  const login = page.waitForRequest((r) => /\/login/.test(r.url()) && /next=/.test(r.url()));
  await box.getByRole("button", { name: "ログインし直す", exact: true }).click();
  await login;
  await expect.poll(() => copyOf(page, "purpose")).toBeNull();
});

test("K447-UI-016 手順 S1 の失敗：失敗：口が 404（code E-PAGE-001＝消えた・NOT_FOUND＝入口の無い id の 2 通り）：どちらも赤い箱に正本 E-PAGE-001 の文・書いた中身は残る・枠は開いたまま。2 回目の書き終えるも同じ（PATCH は合計 2 回）", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書いた目的");
  for (const code of ["E-PAGE-001", "NOT_FOUND"] as const) {
    m.next = [notFound(code)];
    await finishBtn(page, "目的").click();
    await expect(readSection(page, "目的").getByRole("alert").filter({ hasText: msg("E-PAGE-001") })).toBeVisible();
    await expect(fieldOf(page, "目的")).toHaveValue("書いた目的");
    await expect(frameOf(page, "目的")).toBeVisible();
  }
  expect(m.patches).toHaveLength(2);
});

test("K447-UI-017 手順 S1 の失敗：失敗：網が切れた（口に届かない）：赤い箱に正本 E-PAGE-008 の文・書いた中身は残る。もう一度押すと送れて枠が閉じる（PATCH は合計 2 回）", async ({
  page,
}) => {
  const m = await mockSections(page);
  m.abort = 1;
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書いた目的");
  await finishBtn(page, "目的").click();
  await expect(readSection(page, "目的").getByRole("alert").filter({ hasText: msg("E-PAGE-008") })).toBeVisible();
  await expect(fieldOf(page, "目的")).toHaveValue("書いた目的");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  expect(m.patches).toHaveLength(2);
});

test("K447-UI-018 操作の揺れ：二度押し：答えを止めた間に「書き終える」を押し、口に 1 回届いたのを待ってからボタンが押せない（busy）のを見てもう 1 回押す。口は 1 回だけ。答えを返すと枠が閉じる", async ({
  page,
}) => {
  const m = await mockSections(page);
  const release = m.hold();
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書いた目的");
  await finishBtn(page, "目的").click();
  await expect.poll(() => m.patches.length).toBe(1);
  await expect(finishBtn(page, "目的")).toBeDisabled();
  await finishBtn(page, "目的").click({ force: true });
  expect(m.patches).toHaveLength(1);
  release();
  await expect(framesCount(page)).toHaveCount(0);
  expect(m.patches).toHaveLength(1);
});

// ---------------------------------------------------------------- 自動保存・書きかけ

test("K447-UI-019 対象の状態：打つと「自動で保存しました（10:42）」が出て、この PC の写し（欄の字と元の版 2）が残る。口は 0 回・版は増えない。直した区画の見出しに「書きかけ（版 2 → 3）」・直していない区画（書いている別の区画）には出ない", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(SAVED_AT));
  const m = await mockSections(page);
  await begin(page, "目的");
  await startBtn(page, "完了の条件").click();
  await expect(frameOf(page, "完了の条件")).toBeVisible();
  await fieldOf(page, "目的").fill("書きかけの目的");
  await expect(statusOf(page, "目的")).toHaveText(SAVED_TEXT);
  await expect(frameOf(page, "目的").getByText("書きかけ（版 2 → 3）", { exact: true })).toBeVisible();
  await expect(frameOf(page, "完了の条件").getByText(/書きかけ/)).toHaveCount(0);
  expect(await copyOf(page, "purpose")).toEqual({ savedAt: SAVED_AT, text: "書きかけの目的", base: 2 });
  expect(await copyOf(page, "done")).toBeNull();
  expect(m.patches).toHaveLength(0);
  expect(m.sections.find((s) => s.key === "purpose")!.version).toBe(2);
});

test("K447-UI-020 入口：再読み込み・開き直し：写しがある区画だけが書く形で開き直り、書きかけの字・「書きかけ（版 2 → 3）」・「自動で保存しました（10:42）」が戻る。写しの無い区画は読む形のまま。口は PATCH 0 回", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(SAVED_AT));
  const m = await mockSections(page);
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書きかけの目的");
  await expect(statusOf(page, "目的")).toHaveText(SAVED_TEXT);
  await page.reload();
  await expect(frameOf(page, "目的")).toBeVisible();
  await expect(fieldOf(page, "目的")).toHaveValue("書きかけの目的");
  await expect(frameOf(page, "目的").getByText("書きかけ（版 2 → 3）", { exact: true })).toBeVisible();
  await expect(statusOf(page, "目的")).toHaveText(SAVED_TEXT);
  await expect(startBtn(page, "完了の条件")).toBeVisible();
  await expect(framesCount(page)).toHaveCount(1);
  expect(m.patches).toHaveLength(0);
});

test("K447-UI-021 時間の流れ：写しを作ったあとに別の人が版を進めていた（写しの元の版 2・今は 3）：開き直すと、その区画が書く形で開き、「先に直されました（版 3）」と帯。書きかけの字は残る。口は PATCH 0 回", async ({
  page,
}) => {
  const sections = DEFAULT_SECTIONS().map((s) =>
    s.key === "purpose" ? { ...s, text: "別の人が直した目的", version: 3 } : s,
  );
  const m = await mockSections(page, { sections });
  await page.addInitScript(
    ([k, v]) => window.localStorage.setItem(k!, v!),
    [COPY("purpose"), JSON.stringify({ savedAt: SAVED_AT, text: "書きかけの目的", base: 2 })],
  );
  await openDetail(page);
  await expect(frameOf(page, "目的")).toBeVisible();
  await expect(conflictBand(page, "目的", BAND_TITLE_NONAME)).toBeVisible();
  await expect(frameOf(page, "目的").getByText("先に直されました（版 3）", { exact: true })).toBeVisible();
  await expect(fieldOf(page, "目的")).toHaveValue("書きかけの目的");
  expect(m.patches).toHaveLength(0);
});

test("K447-UI-022 操作の揺れ：「やめる」：書いた字を捨てて読む形に戻り（確かめの小窓は出さない）、この PC の写しも消える。口は 0 回。もう一度書くを押すと、欄は元の本文", async ({
  page,
}) => {
  const m = await mockSections(page);
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("捨てる目的");
  await expect(statusOf(page, "目的")).toHaveText(/^自動で保存しました/);
  await cancelBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(readSection(page, "目的").locator("p.k-pre")).toHaveText("月末の請求を出す");
  expect(await copyOf(page, "purpose")).toBeNull();
  await startBtn(page, "目的").click();
  await expect(fieldOf(page, "目的")).toHaveValue("月末の請求を出す");
  expect(m.patches).toHaveLength(0);
});

test("K447-UI-023 手順 S2 の失敗：失敗：この PC に写しを置けない（保存先がいっぱい・非公開の窓）：帯の印が「保存できませんでした。つながったら自動でもう一度保存します」（data-kind=failed）。書き続けられ、「書き終える」は押せて口に 1 回送れて枠が閉じる", async ({
  page,
}) => {
  const m = await mockSections(page);
  await page.addInitScript(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (String(k).startsWith("kaname.ticket-draft.body.")) throw new DOMException("quota", "QuotaExceededError");
      return orig.call(this, k, v);
    };
  });
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("書いた目的");
  await expect(statusOf(page, "目的")).toHaveText("保存できませんでした。つながったら自動でもう一度保存します");
  await expect(statusOf(page, "目的")).toHaveAttribute("data-kind", "failed");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  expect(sent(m)).toEqual([{ key: "purpose", version: 2, text: "書いた目的" }]);
});

// ---------------------------------------------------------------- 押せない形・守り

test("K447-UI-024 守り：書いている間も、まだ使えない物は押せない形のまま（本文の道具の「太字」「チェックリスト」「表」「チケットを引く」「人を呼ぶ」・書いている区画の見出しの左のつまみ）。押しても口は呼ばれず、小窓も開かず、道も変わらない。「見ている人」の顔や字は出ない", async ({
  page,
}) => {
  await mockSections(page);
  await begin(page, "目的");
  const writes = countWrites(page);
  for (const n of ["太字", "チェックリスト", "表", "チケットを引く", "人を呼ぶ"])
    await expectInert(page, tools(page).getByRole("button", { name: n, exact: true }), n, writes);
  await expectInert(
    page,
    frameOf(page, "目的").getByRole("button", { name: "目的を並べ替える", exact: true }),
    "目的のつまみ",
    writes,
  );
  await expect(page.getByText(/見ています/)).toHaveCount(0);
  await expect(page.locator('[data-part="presence"]')).toHaveCount(0);
  expect(writes.n).toBe(0);
});

test("K447-UI-025 守り：完了したチケットも書き直せる：段が完了でも「目的を書く」が出て、直して書き終えると口に 1 回・読む形が新しい文", async ({
  page,
}) => {
  const m = await mockSections(page, { stage: "done" });
  await begin(page, "目的");
  await fieldOf(page, "目的").fill("完了後に直した目的");
  await finishBtn(page, "目的").click();
  await expect(framesCount(page)).toHaveCount(0);
  await expect(readSection(page, "目的").locator("p.k-pre")).toHaveText("完了後に直した目的");
  expect(m.patches).toHaveLength(1);
});

test("K447-UI-026 入口：キーボードだけで書いて保存：「目的を書く」に焦点 → Enter で目的の欄に焦点。字を打ち、Shift+Tab で「書き終える」に焦点が行き（つまみは Tab で止まらない）、Enter で保存される", async ({
  page,
}) => {
  const m = await mockSections(page);
  await openDetail(page);
  await startBtn(page, "目的").focus();
  await page.keyboard.press("Enter");
  await expect(fieldOf(page, "目的")).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type("（急ぎ）");
  await page.keyboard.press("Shift+Tab");
  await expect(finishBtn(page, "目的")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(framesCount(page)).toHaveCount(0);
  expect(sent(m)).toEqual([{ key: "purpose", version: 2, text: "月末の請求を出す（急ぎ）" }]);
});

test("K447-UI-027 入力：幅 375・768・1440：読む形も書く形も横溢れ 0・「書く」が押せる大きさ（24px 以上）・上の帯の「やめる」「書き終える」が画面の中・欄が画面の幅の中（幅 3 つを 1 本で流すので 180 秒）", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await mockSections(page);
  for (const w of WIDTHS) {
    await openDetail(page, w);
    expect(await overflowX(page), `読む形 幅 ${w}`).toBe(0);
    const s = (await startBtn(page, "目的").boundingBox())!;
    expect(s.height, `幅 ${w} の「書く」の高さ`).toBeGreaterThanOrEqual(24);
    await startBtn(page, "目的").click();
    await expect(frameOf(page, "目的")).toBeVisible();
    expect(await overflowX(page), `書く形 幅 ${w}`).toBe(0);
    for (const b of [cancelBtn(page, "目的"), finishBtn(page, "目的")]) {
      const r = (await b.boundingBox())!;
      expect(r.x, `幅 ${w} の左`).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width, `幅 ${w} の右`).toBeLessThanOrEqual(w);
    }
    const f = (await fieldOf(page, "目的").boundingBox())!;
    expect(f.x + f.width, `幅 ${w} の欄の右`).toBeLessThanOrEqual(w);
    await cancelBtn(page, "目的").click();
    await expect(framesCount(page)).toHaveCount(0);
  }
});

// ---------------------------------------------------------------- 見た目（モックとの突き合わせ）

for (const [rowId, id, kind] of [
  ["K447-UI-028", "f4-edit-section", "plain"],
  ["K447-UI-029", "f4-edit-conflict", "conflict"],
  ["K447-UI-029", "f4-edit-session-lost", "session"],
] as const) {
  test(`${rowId} 見た目：モック ${id} と本番の同じ状態を幅 375・768・1440 で比べる：太線の枠・上の帯・自動保存の印・やめる／書き終える・版の札・書きかけの札${kind === "conflict" ? "・先に直されたの帯（D-150.13 の字）と「比べる」「読み直す」・見出しの札" : ""}${kind === "session" ? "・ログインが切れた赤い箱とボタン" : ""}の値が同じ（px は ±2）。つまみ・入力欄の中身・読む形の見出しは比べない`, async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    for (const w of MATCH_WIDTHS) {
      const { bad } = await matchMock(browser, id, w, (app) => driveEdit(app, w, kind), {
        pairs: EDIT_PAIRS,
        base: "/dev/mock/f4",
      });
      expect(bad, bad.join("\n")).toEqual([]);
    }
  });
}
