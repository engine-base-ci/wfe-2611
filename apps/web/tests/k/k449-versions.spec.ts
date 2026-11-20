// K-449「画面：版と差分（本文の道具の帯の「版と差分」から開く小窓：版の一覧・差分・戻す確かめ・差分をコピー・確認が古くなる注意）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f4/f4-versions・f4-versions-restore（本番と同じ部品 features/F4/versions/views.tsx・まとめ役の下絵の直しの後の形＝詳細の上に開いた小窓）。
//   詳細の画面と getTicket は前からの土台（approve-complete.harness.ts の mockApi）。版を読む口 listTicketVersions と戻す口 restoreTicketVersion は
//   網の手前で差し替える（口の葉 K-433 と同時に書いているため。答えの形は 11_tickets/K-433.md の「実施事項」）。差し替えの道具は versions-mock.ts（この葉が持つ）。
//   書き方は 11_tickets/K-449.md の「画面の形」「画面が送る値」。固定の待ちは使わない（要素と口の答えを待つ・二度押しは答えを止めて数える）。
//   getByLabel・getByRole・getByText の name は exact（頭が決まった名前は正規表現）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import {
  CONFLICT_TEXT,
  DONE_V2,
  MANY_ROWS,
  WIDTHS,
  confirmOf,
  conflict,
  lines,
  listOf,
  mockVersions,
  msg,
  notFound,
  openDetail,
  openVersions,
  overflowX,
  restoreBtn,
  vdialog,
  verBtn,
  verItem,
  type VersionsMock,
} from "./versions-mock";
import { TICKET } from "../features/F5/approve-complete.harness";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const HERE = dirname(fileURLToPath(import.meta.url));
const BUTTON_SRC = join(HERE, "../../features/F4/versions/versions-button.tsx");
const ONLY = "版は 1 つだけです。本文を書き終えるたびに、版が増えます。";
const NOTICE_OUT = (n: number): string => `比べる元の版 ${n} は、一覧の外にあります。「前の版をもっと見る」で一覧に出せます。`;
const STALE = "版 3 で本文が変わったので、確認の結果は古くなった。承認の前に確認がやり直される";
const TOAST_COPIED = "差分をコピーしました";
const TOAST_COPY_FAILED = "差分をコピーできませんでした";
const toastRestored = (label: string, from: number, now: number): string =>
  `「${label}」を版 ${from} の中身に戻しました（新しい版 ${now}）`;
const readSection = (page: Page, label: string): Locator => page.locator(`section.k-section[aria-label="${label}"]`);
const alertWith = (page: Page, text: string): Locator => page.getByRole("alert").filter({ hasText: text });
const confirmBtn = (page: Page, n: number): Locator => confirmOf(page).getByRole("button", { name: `版 ${n} に戻す`, exact: true });
/** 完了の条件の版 3 が選ばれた状態（既定）で「版 2 に戻す」の確かめまで */
async function toConfirm(page: Page): Promise<{ d: Locator; m: VersionsMock }> {
  const m = await mockVersions(page);
  await openDetail(page);
  const d = await openVersions(page);
  await restoreBtn(d, 2).click();
  await expect(confirmOf(page)).toBeVisible();
  return { d, m };
}

// ---------------------------------------------------------------- 見た目の突き合わせの組
const BOX = ["width", "height", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const TXT = ["font-size", "font-weight", "color", "line-height", "x", "texts"];
const CTL = ["width", "height", "x", "font-size", "color", "background-color", "border-top-color", "texts"];
const mk = (rows: readonly (readonly [string, string, readonly string[]])[]): FidelityPair[] =>
  rows.map(([role, sel, props]) => ({ name: role, role, canvas: sel, app: sel, props: [...props] }));
const V_PAIRS = mk([
  ["dialog", '.k-dialog:not([data-size="confirm"])', ["x", "width", "background-color", "border-top-left-radius"]],
  ["list", ".k-f4-ver-list", ["x", "width", "background-color", "border-right-color"]],
  ["list-title", ".k-f4-ver-list-title", TXT],
  ["item", ".k-f4-ver-item", ["x", "width", "height", "border-top-color", "background-color"]],
  ["name", ".k-f4-ver-name", TXT],
  ["meta", ".k-f4-ver-meta", TXT],
  ["what", ".k-f4-ver-what", TXT],
  ["range", ".k-f4-ver-range", ["x", "width", "height"]],
  ["toggle", ".k-f4-ver-toggle button", CTL],
  ["acts", ".k-f4-ver-acts .k-btn", CTL],
  ["sum", ".k-f4-ver-sum .k-badge", ["x", "width", "height", "color", "background-color", "texts"]],
  ["sum-text", ".k-f4-ver-sum-text", TXT],
  ["line", ".k-f4-ver-line", ["x", "width", "color", "background-color", "texts"]],
  ["callout", ".k-f4-ver .k-callout", ["x", "width", "background-color", "texts"]],
]);
const C_PAIRS = mk([
  ["confirm", '[role="alertdialog"]', BOX],
  ["confirm-title", '[role="alertdialog"] .k-dialog-title', TXT],
  ["confirm-body", '[role="alertdialog"] .k-dialog-describe', TXT],
  ["confirm-acts", '[role="alertdialog"] .k-btn', CTL],
]);
const M_PAIRS = mk([
  ["dialog", '.k-dialog:not([data-size="confirm"])', ["x", "width", "background-color", "border-top-left-radius"]],
  ["list", ".k-f4-ver-list", ["x", "width", "background-color", "border-right-color"]],
  ["list-title", ".k-f4-ver-list-title", ["font-size", "font-weight", "color", "line-height", "x"]],
  ["item", ".k-f4-ver-item", ["x", "width", "height", "border-top-color", "background-color"]],
  ["more", ".k-f4-ver-list > .k-btn", CTL],
  ["hint", ".k-f4-ver-hint", [...TXT, "background-color"]],
]);
/** 下絵 f4-versions-more：一覧は新しい版 230〜219 の 12 件（口が返した上限）・比べる元の版 205 は一覧の外 */
async function driveMore(page: Page, width: number): Promise<void> {
  const m = await mockVersions(page, { rows: MANY_ROWS(230) });
  m.cap = 12;
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  expect((await page.goto(`/tickets/${TICKET}`))?.status()).toBe(200);
  await expect(page.locator(".k-detail-doc")).toBeVisible();
  const d = await openVersions(page);
  await expect(listOf(d).locator(".k-f4-ver-item")).toHaveCount(12);
  await d.getByRole("combobox", { name: "比べる元の版", exact: true }).click();
  await page.getByRole("option", { name: "版 205", exact: true }).click();
  await expect(d.getByRole("status").filter({ hasText: NOTICE_OUT(205) })).toBeVisible();
}

async function driveVersions(page: Page, width: number, restore: boolean): Promise<void> {
  await mockVersions(page);
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  expect((await page.goto(`/tickets/${TICKET}`))?.status()).toBe(200);
  await expect(page.locator(".k-detail-doc")).toBeVisible();
  const d = await openVersions(page);
  if (restore) {
    await restoreBtn(d, 2).click();
    await expect(confirmOf(page)).toBeVisible();
  }
}

// ---------------------------------------------------------------- 入口・一覧

test("K449-UI-001 入口：本文の道具の帯の「版と差分」（押せる）。開くまでは口 0 回。押すと小窓「版と差分」が開き、版の一覧の口に 1 回（区画の指定なし・limit=50）。一覧の見出しは「本文の版 ・ 6 つ」", async ({
  page,
}) => {
  const m = await mockVersions(page);
  await openDetail(page);
  await expect(verBtn(page)).toBeVisible();
  await expect(verBtn(page)).not.toHaveAttribute("aria-disabled", "true");
  expect(m.lists).toHaveLength(0);
  const d = await openVersions(page);
  await expect.poll(() => m.lists.length).toBe(1);
  expect(m.lists[0]!.get("section_key")).toBeNull();
  expect(m.lists[0]!.get("limit")).toBe("50");
  await expect(listOf(d).getByRole("heading", { level: 2, name: "本文の版 ・ 6 つ", exact: true })).toBeVisible();
  await expect(d.getByRole("heading", { name: "版と差分", exact: true })).toHaveCount(1);
  expect(m.ticketReads).toBe(1);
});

test("K449-UI-002 対象の状態：版の一覧は新しい順（同じ時刻は区画の位置の順）：完了の条件 版 3（いま）・完了の条件 版 2・実施事項 版 2（いま）・目的 版 1（いま）・完了の条件 版 1・実施事項 版 1。それぞれ「直した人 ・ 日時（日本時間）」と、前の版との差の要約（版 1 は「作成」・AI の人は「〇〇のAI」）", async ({
  page,
}) => {
  await mockVersions(page);
  await openDetail(page);
  const d = await openVersions(page);
  await expect(listOf(d).getByRole("button")).toHaveCount(6);
  await expect(listOf(d).locator(".k-f4-ver-name")).toHaveText([
    "完了の条件 ・ 版 3（いま）",
    "完了の条件 ・ 版 2",
    "実施事項 ・ 版 2（いま）",
    "目的 ・ 版 1（いま）",
    "完了の条件 ・ 版 1",
    "実施事項 ・ 版 1",
  ]);
  await expect(listOf(d).locator(".k-f4-ver-meta")).toHaveText([
    "高本 ・ 11/20 10:42",
    "高本のAI ・ 11/20 10:20",
    "鈴木 ・ 11/20 10:05",
    "高本 ・ 11/20 09:40",
    "高本 ・ 11/20 09:40",
    "高本 ・ 11/20 09:40",
  ]);
  await expect(listOf(d).locator(".k-f4-ver-what")).toHaveText([
    "＋ 1 行 ・ − 2 行",
    "＋ 1 行",
    "＋ 1 行",
    "作成",
    "作成",
    "作成",
  ]);
});

// ---------------------------------------------------------------- 差分

test("K449-UI-003 入力：開いた直後は新しい版（完了の条件 版 3）が選ばれ、版 2 → 版 3 の差分が出る：「− 2 行」「＋ 1 行」「1 か所 ・ 高本 11/20 10:42」。「変わったところだけ」は変わった行だけ（削除 2 行・追加 1 行）で、読み上げに「削除：」「追加：」が付く", async ({
  page,
}) => {
  await mockVersions(page);
  await openDetail(page);
  const d = await openVersions(page);
  await expect(verItem(d, "完了の条件", 3)).toHaveAttribute("aria-current", "true");
  await expect(d.getByRole("combobox", { name: "比べる元の版", exact: true })).toContainText("版 2");
  await expect(d.getByRole("combobox", { name: "比べる先の版", exact: true })).toContainText("版 3");
  await expect(d.getByRole("region", { name: "完了の条件", exact: true })).toBeVisible();
  await expect(d.locator(".k-f4-ver-sum .k-badge")).toHaveText(["− 2 行", "＋ 1 行"]);
  await expect(d.locator(".k-f4-ver-sum-text")).toHaveText("1 か所 ・ 高本 11/20 10:42");
  expect(await lines(d)).toEqual(["del:- 電話で確認している", "del:- 経理に控えを渡す", "add:- 期日を伝えている"]);
  await expect(d.getByRole("button", { name: "変わったところだけ", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("K449-UI-004 入力：「全文」を押すと変わらない行（同じ）も出る（同じ 1 行・削除 2 行・追加 1 行）。「変わったところだけ」に戻すと元の 3 行", async ({
  page,
}) => {
  await mockVersions(page);
  await openDetail(page);
  const d = await openVersions(page);
  await d.getByRole("button", { name: "全文", exact: true }).click();
  await expect(d.getByRole("button", { name: "全文", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await lines(d)).toEqual([
    "same:- 先方が請求書を受け取った",
    "del:- 電話で確認している",
    "del:- 経理に控えを渡す",
    "add:- 期日を伝えている",
  ]);
  await d.getByRole("button", { name: "変わったところだけ", exact: true }).click();
  expect((await lines(d)).length).toBe(3);
});

test("K449-UI-005 入力：別の版を選ぶ：実施事項 版 2 を押すと、その区画の版 1 → 版 2 の差分（「＋ 1 行」「− 0 行」・追加 1 行）・「版 1 に戻す」。完了の条件 版 3 の「比べる元の版」を版 1 にすると、版 1 → 版 3 の差分（削除 1・追加 1）・「版 1 に戻す」。選べる版はその区画の版だけ（実施事項は 2 つ）", async ({
  page,
}) => {
  await mockVersions(page);
  await openDetail(page);
  const d = await openVersions(page);
  await verItem(d, "実施事項", 2).click();
  await expect(verItem(d, "実施事項", 2)).toHaveAttribute("aria-current", "true");
  await expect(d.getByRole("region", { name: "実施事項", exact: true })).toBeVisible();
  await expect(d.locator(".k-f4-ver-sum .k-badge")).toHaveText(["− 0 行", "＋ 1 行"]);
  expect(await lines(d)).toEqual(["add:- 先方に送る"]);
  await expect(restoreBtn(d, 1)).toBeVisible();
  await d.getByRole("combobox", { name: "比べる元の版", exact: true }).click();
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await verItem(d, "完了の条件", 3).click();
  await d.getByRole("combobox", { name: "比べる元の版", exact: true }).click();
  await page.getByRole("option", { name: "版 1", exact: true }).click();
  expect(await lines(d)).toEqual(["del:- 電話で確認している", "add:- 期日を伝えている"]);
  await expect(restoreBtn(d, 1)).toBeVisible();
});

test("K449-UI-006 対象の状態：版が 1 つだけの区画（目的 版 1）：差分の所に「版は 1 つだけです。本文を書き終えるたびに、版が増えます。」（role=status）。「版 N に戻す」と「この差分をコピー」は出ない", async ({
  page,
}) => {
  await mockVersions(page);
  await openDetail(page);
  const d = await openVersions(page);
  await verItem(d, "目的", 1).click();
  await expect(d.getByRole("status").filter({ hasText: ONLY })).toBeVisible();
  await expect(d.getByRole("button", { name: /に戻す$/ })).toHaveCount(0);
  await expect(d.getByRole("button", { name: "この差分をコピー", exact: true })).toHaveCount(0);
  await expect(d.locator(".k-f4-ver-line")).toHaveCount(0);
});

test("K449-UI-007 対象の状態：確認が古くなる注意：「確認の結果」に使う区画（完了の条件）の版 2 以降を見ているときだけ、差分の下に「版 3 で本文が変わったので、確認の結果は古くなった。承認の前に確認がやり直される」。実施事項では出ない。種別の区画が答えに無い（前の口）ときも出ない", async ({
  page,
}) => {
  const m = await mockVersions(page);
  await openDetail(page);
  const d = await openVersions(page);
  await expect(d.getByText(STALE, { exact: true })).toBeVisible();
  await verItem(d, "実施事項", 2).click();
  await expect(d.getByText(/確認の結果は古くなった/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(vdialog(page)).toHaveCount(0);
  m.withKindSections = false;
  await page.reload();
  const d2 = await openVersions(page);
  await expect(verItem(d2, "完了の条件", 3)).toHaveAttribute("aria-current", "true");
  await expect(d2.getByText(/確認の結果は古くなった/)).toHaveCount(0);
});

// ---------------------------------------------------------------- 差分をコピー

test("K449-UI-008 入力：「この差分をコピー」：クリップボードに「完了の条件 ・ 版 2 → 版 3」の行と、見えている行（削除：…・追加：…）が入り、小さな知らせ「差分をコピーしました」が出る。口は呼ばない（書く口 0 回）", async ({
  page,
}) => {
  const m = await mockVersions(page);
  await openDetail(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  const d = await openVersions(page);
  await d.getByRole("button", { name: "この差分をコピー", exact: true }).click();
  await expect(page.getByText(TOAST_COPIED, { exact: true })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toBe(
    "完了の条件 ・ 版 2 → 版 3\n削除：- 電話で確認している\n削除：- 経理に控えを渡す\n追加：- 期日を伝えている",
  );
  await d.getByRole("button", { name: "全文", exact: true }).click();
  await d.getByRole("button", { name: "この差分をコピー", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
    "完了の条件 ・ 版 2 → 版 3\n同じ：- 先方が請求書を受け取った\n削除：- 電話で確認している\n削除：- 経理に控えを渡す\n追加：- 期日を伝えている",
  );
  expect(m.restores).toHaveLength(0);
});

test("K449-UI-009 失敗：クリップボードが断る：小さな知らせ「差分をコピーできませんでした」（自分で閉じるまで残る）。「差分をコピーしました」は出ない。小窓は開いたまま", async ({
  page,
}) => {
  await mockVersions(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new Error("denied")) });
  });
  await openDetail(page);
  const d = await openVersions(page);
  await d.getByRole("button", { name: "この差分をコピー", exact: true }).click();
  await expect(page.getByText(TOAST_COPY_FAILED, { exact: true })).toBeVisible();
  await expect(page.getByText(TOAST_COPIED, { exact: true })).toHaveCount(0);
  await expect(d).toBeVisible();
});

// ---------------------------------------------------------------- 戻す

test("K449-UI-010 入口：「版 2 に戻す」を押すと確かめ「「完了の条件」を版 2 に戻しますか」・説明「版 2 の本文で、新しい版（版 4）を作ります。いまの版 3 は消えず、版の一覧に残ります。確認の結果は古くなり、承認の前にやり直されます。」・足に「やめる」「版 2 に戻す」。開いただけでは戻す口 0 回", async ({
  page,
}) => {
  const { m } = await toConfirm(page);
  const c = confirmOf(page);
  await expect(c.getByRole("heading", { name: "「完了の条件」を版 2 に戻しますか", exact: true })).toBeVisible();
  await expect(c).toContainText(
    "版 2 の本文で、新しい版（版 4）を作ります。いまの版 3 は消えず、版の一覧に残ります。確認の結果は古くなり、承認の前にやり直されます。",
  );
  await expect(c.getByRole("button", { name: "やめる", exact: true })).toBeVisible();
  await expect(confirmBtn(page, 2)).toBeVisible();
  expect(m.restores).toHaveLength(0);
});

test("K449-UI-011 操作の揺れ：確かめを「やめる」・Esc：戻す口 0 回・確かめだけが閉じて版と差分の小窓は開いたまま・焦点は「版 2 に戻す」に戻る", async ({
  page,
}) => {
  const { d, m } = await toConfirm(page);
  await confirmOf(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(confirmOf(page)).toHaveCount(0);
  await expect(d).toBeVisible();
  await expect(restoreBtn(d, 2)).toBeFocused();
  await restoreBtn(d, 2).click();
  await page.keyboard.press("Escape");
  await expect(confirmOf(page)).toHaveCount(0);
  await expect(d).toBeVisible();
  expect(m.restores).toHaveLength(0);
});

test("K449-UI-012 入力：確かめで「版 2 に戻す」：口に 1 回（POST /versions/2/restore・体は { section_key: done, current_version: 3 }・Idempotency-Key つき）。確かめが閉じ、版の一覧を読み直して（別の GET）「完了の条件 ・ 版 4（いま）」が出て版 3 の「いま」が消え、見出しは「7 つ」・小さな知らせ「「完了の条件」を版 2 の中身に戻しました（新しい版 4）」。詳細も読み直し、小窓を閉じると読む形の完了の条件が版 2 の中身", async ({
  page,
}) => {
  const { d, m } = await toConfirm(page);
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toHaveCount(0);
  expect(m.restores).toHaveLength(1);
  expect(m.restores[0]!.v).toBe("2");
  expect(m.restores[0]!.body).toEqual({ section_key: "done", current_version: 3 });
  expect(m.restores[0]!.headers["idempotency-key"]).toBeTruthy();
  await expect(page.getByText(toastRestored("完了の条件", 2, 4), { exact: true })).toBeVisible();
  await expect(verItem(d, "完了の条件", 4)).toContainText("（いま）");
  await expect(listOf(d).locator(".k-f4-ver-name").filter({ hasText: "完了の条件 ・ 版 3" })).toHaveText("完了の条件 ・ 版 3");
  await expect(listOf(d).getByRole("heading", { level: 2, name: "本文の版 ・ 7 つ", exact: true })).toBeVisible();
  expect(m.lists).toHaveLength(2);
  await expect.poll(() => m.ticketReads).toBe(2);
  await page.keyboard.press("Escape");
  await expect(vdialog(page)).toHaveCount(0);
  await expect(readSection(page, "完了の条件").locator("p.k-pre")).toHaveText(DONE_V2);
});

test("K449-UI-013 手順 S1 の失敗：失敗：戻す前に別の人が完了の条件を直していて口が 409（E-SEC-004・版 4）：確かめは開いたまま、中の赤い箱に口の文（先に直した人の名前入り）。版の一覧を読み直す（2 回目）。もう一度「版 2 に戻す」を押すと現在の版 4 を付けて送れて、新しい版 5 ができる", async ({
  page,
}) => {
  const { d, m } = await toConfirm(page);
  m.before = (n, mm) => {
    if (n === 1)
      mm.rows.push({ key: "done", label: "完了の条件", version: 4, text: "- 別の人が書いた", by: "佐藤", at: "2026-11-20T02:00:00Z" });
  };
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toContainText(CONFLICT_TEXT);
  await expect(confirmOf(page)).toBeVisible();
  await expect.poll(() => m.lists.length).toBe(2);
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toHaveCount(0);
  expect(m.restores.map((r) => r.body["current_version"])).toEqual([3, 4]);
  await expect(verItem(d, "完了の条件", 5)).toContainText("（いま）");
});

test("K449-UI-014 手順 S1 の失敗：失敗：口が 409（E-SEC-020・もう同じ中身）：確かめの中の赤い箱に正本の文「もう同じ中身です」。確かめは開いたまま・版は増えない。口 1 回", async ({
  page,
}) => {
  const { d, m } = await toConfirm(page);
  m.next = [conflict("E-SEC-020")];
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toContainText(msg("E-SEC-020"));
  await expect(confirmOf(page)).toBeVisible();
  expect(m.restores).toHaveLength(1);
  await expect(listOf(d).getByRole("button")).toHaveCount(6);
});

test("K449-UI-015 手順 S1 の失敗：失敗：口が 503（E-PAGE-003）：確かめの中の赤い箱に正本の文・確かめは開いたまま。もう一度押すと同じ体で送れて、確かめが閉じる", async ({
  page,
}) => {
  const { m } = await toConfirm(page);
  m.next = [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: msg("E-PAGE-003") } }];
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toContainText(msg("E-PAGE-003"));
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toHaveCount(0);
  expect(m.restores.map((r) => r.body)).toEqual([
    { section_key: "done", current_version: 3 },
    { section_key: "done", current_version: 3 },
  ]);
});

test("K449-UI-016 手順 S1 の失敗：失敗：口が 401・403・404（code E-PAGE-001＝消えた・NOT_FOUND＝入口の無い id）：確かめの中の赤い箱に 401＝E-PAGE-005・403＝E-PAGE-002・404（どちらの code も）＝E-PAGE-001 の正本の文。401 でも入り直しへ移さない（道が変わらない）。どれも「やめる」で閉じられる", async ({
  page,
}) => {
  const { m } = await toConfirm(page);
  const url = page.url();
  const cases: [number, Record<string, unknown>, string][] = [
    [401, { error: "unauthenticated", code: "UNAUTHENTICATED" }, "E-PAGE-005"],
    [403, { error: "forbidden", code: "FORBIDDEN" }, "E-PAGE-002"],
    [404, notFound().body as Record<string, unknown>, "E-PAGE-001"],
    [404, notFound("NOT_FOUND").body as Record<string, unknown>, "E-PAGE-001"],
  ];
  for (const [i, [status, body, code]] of cases.entries()) {
    m.next = [{ status, body }];
    await confirmBtn(page, 2).click();
    await expect(confirmOf(page)).toContainText(msg(code));
    expect(page.url()).toBe(url);
    await confirmOf(page).getByRole("button", { name: "やめる", exact: true }).click();
    await expect(confirmOf(page)).toHaveCount(0);
    if (i < cases.length - 1) {
      await restoreBtn(vdialog(page), 2).click();
      await expect(confirmOf(page)).toBeVisible();
    }
  }
  expect(m.restores).toHaveLength(4);
});

test("K449-UI-017 手順 S1 の失敗：失敗：網が切れた（口に届かない）：確かめの中の赤い箱に正本 E-PAGE-008 の文。もう一度押すと送れて確かめが閉じる（口は合計 2 回）", async ({
  page,
}) => {
  const { m } = await toConfirm(page);
  m.abort = 1;
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toContainText(msg("E-PAGE-008"));
  await confirmBtn(page, 2).click();
  await expect(confirmOf(page)).toHaveCount(0);
  expect(m.restores).toHaveLength(2);
});

test("K449-UI-018 操作の揺れ：二度押し：答えを止めた間に確かめの「版 2 に戻す」を押し、口に 1 回届いたのを待ってからボタンが押せない（busy）のを見てもう 1 回押す。口は 1 回だけ。答えを返すと確かめが閉じる", async ({
  page,
}) => {
  const { m } = await toConfirm(page);
  const release = m.hold();
  await confirmBtn(page, 2).click();
  await expect.poll(() => m.restores.length).toBe(1);
  await expect(confirmBtn(page, 2)).toBeDisabled();
  await confirmBtn(page, 2).click({ force: true });
  expect(m.restores).toHaveLength(1);
  release();
  await expect(confirmOf(page)).toHaveCount(0);
  expect(m.restores).toHaveLength(1);
});

// ---------------------------------------------------------------- 一覧の失敗・ページ

test("K449-UI-019 手順 S2 の失敗：失敗：版の一覧の口が 503（E-PAGE-003）：小窓の中の赤い箱に正本の文と「もう一度読む」。差分も戻すも出ない。「もう一度読む」を押すと口をもう 1 回読み、一覧が出る", async ({
  page,
}) => {
  const m = await mockVersions(page);
  m.nextList = [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: msg("E-PAGE-003") } }];
  await openDetail(page);
  await verBtn(page).click();
  const d = vdialog(page);
  await expect(d.getByRole("alert").filter({ hasText: msg("E-PAGE-003") })).toBeVisible();
  await expect(d.getByRole("button", { name: /に戻す$/ })).toHaveCount(0);
  await d.getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(listOf(d).getByRole("button")).toHaveCount(6);
  expect(m.lists).toHaveLength(2);
});

test("K449-UI-020 手順 S2 の失敗：失敗：版の一覧の口が 404（code E-PAGE-001／NOT_FOUND の 2 通り）：どちらも小窓の中の赤い箱に E-PAGE-001 の正本の文。一覧は出ない", async ({ page }) => {
  const m = await mockVersions(page);
  await openDetail(page);
  for (const code of ["E-PAGE-001", "NOT_FOUND"] as const) {
    m.nextList = [notFound(code)];
    await verBtn(page).click();
    await expect(vdialog(page).getByRole("alert").filter({ hasText: msg("E-PAGE-001") })).toBeVisible();
    await expect(vdialog(page).getByRole("complementary", { name: "版の一覧", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(vdialog(page)).toHaveCount(0);
  }
  expect(m.lists).toHaveLength(2);
});

test("K449-UI-021 対象の状態：版が多い（目的が 120 版・続きの先頭が前のページと重なる答え）：1 回目は 50 件・見出し「本文の版 ・ 50 つ」と「前の版をもっと見る」。いちばん古い版 71 を選ぶと、比べる元の版 70 が一覧の外なので「比べる元の版 70 は、一覧の外にあります。「前の版をもっと見る」で一覧に出せます。」（role=status）が出て、差分・戻す・コピーは出ない。「前の版をもっと見る」を押すと続きの鍵（cursor=50）で読み、版 71 が重なっても 1 行だけ（見出し「100 つ」）・注意が消えて版 70 → 71 の差分が出る。もう一度で 120 になりボタンが消える", async ({
  page,
}) => {
  const m = await mockVersions(page, { rows: MANY_ROWS(120) });
  m.overlap = true;
  await openDetail(page);
  const d = await openVersions(page);
  const items = listOf(d).locator(".k-f4-ver-item");
  await expect(listOf(d).getByRole("heading", { level: 2, name: "本文の版 ・ 50 つ", exact: true })).toBeVisible();
  await expect(items).toHaveCount(50);
  await verItem(d, "目的", 71).click();
  await expect(d.getByRole("status").filter({ hasText: NOTICE_OUT(70) })).toBeVisible();
  expect(await lines(d)).toEqual([]);
  await expect(d.getByRole("button", { name: /に戻す$/ })).toHaveCount(0);
  await expect(d.getByRole("button", { name: "この差分をコピー", exact: true })).toHaveCount(0);
  await d.getByRole("button", { name: "前の版をもっと見る", exact: true }).click();
  await expect(listOf(d).getByRole("heading", { level: 2, name: "本文の版 ・ 100 つ", exact: true })).toBeVisible();
  await expect(items).toHaveCount(100);
  await expect(d.getByText(NOTICE_OUT(70))).toHaveCount(0);
  expect(await lines(d)).toEqual(["del:目的の 70 回目", "add:目的の 71 回目"]);
  await expect(restoreBtn(d, 70)).toBeVisible();
  await d.getByRole("button", { name: "前の版をもっと見る", exact: true }).click();
  await expect(listOf(d).getByRole("heading", { level: 2, name: "本文の版 ・ 120 つ", exact: true })).toBeVisible();
  await expect(d.getByRole("button", { name: "前の版をもっと見る", exact: true })).toHaveCount(0);
  expect(m.lists[1]!.get("cursor")).toBe("50");
  const names = await items.locator(".k-f4-ver-name").allTextContents();
  expect(new Set(names).size).toBe(120);
});

// ---------------------------------------------------------------- 外から開く・キーボード・幅

test("K449-UI-022 外から開ける形（ファイルを読む）：versions-button.tsx は VersionsDialog（open・onOpenChange を props で受け、小窓の開閉を外から決める＝K-458 の「…」の項目からも開ける）と、VersionsButton（K-431 の `{ ticket, version }` に、任意の open・onOpenChange を足した形）を書き出す。VersionsButton は押して開く道を自分で持つ", () => {
  const src = readFileSync(BUTTON_SRC, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  expect(src).toMatch(/export function VersionsButton\b/);
  expect(src).toMatch(/export (interface|type) VersionsButtonProps\b/);
  expect(src).toMatch(/export function VersionsDialog\b/);
  expect(src).toMatch(/export (interface|type) VersionsDialogProps\b/);
  expect(src).toMatch(/\bopen\??\s*:\s*boolean/);
  expect(src).toMatch(/\bonOpenChange\??\s*:\s*\(\s*open\s*:\s*boolean\s*\)\s*=>\s*void/);
  expect(src).not.toMatch(/useRouter|router\.push/);
});

test("K449-UI-023 入口：キーボードだけ：「版と差分」に焦点 → Enter で小窓が開き、焦点は小窓の中。Esc で閉じて焦点が「版と差分」に戻る。口の書き込みは 0 回", async ({
  page,
}) => {
  const m = await mockVersions(page);
  await openDetail(page);
  await verBtn(page).focus();
  await page.keyboard.press("Enter");
  await expect(vdialog(page)).toBeVisible();
  expect(await vdialog(page).evaluate((e) => e.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(vdialog(page)).toHaveCount(0);
  await expect(verBtn(page)).toBeFocused();
  expect(m.restores).toHaveLength(0);
});

test("K449-UI-024 入力：幅 375・768・1440：小窓と戻す確かめを開いても横溢れ 0。小窓は画面の中（左が 0 以上・右が幅以下）で、「版 2 に戻す」「この差分をコピー」「閉じる」が画面の中。確かめの足のボタンが見える。幅 3 つを 1 本で流すので 180 秒", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await mockVersions(page);
  for (const w of WIDTHS) {
    await openDetail(page, w);
    const d = await openVersions(page);
    const r = (await d.boundingBox())!;
    expect(r.x, `幅 ${w} の小窓の左`).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width, `幅 ${w} の小窓の右`).toBeLessThanOrEqual(w);
    expect(await overflowX(page), `幅 ${w} の横溢れ`).toBe(0);
    for (const b of [restoreBtn(d, 2), d.getByRole("button", { name: "この差分をコピー", exact: true }), d.getByRole("button", { name: "閉じる", exact: true })]) {
      const x = (await b.boundingBox())!;
      expect(x.x + x.width, `幅 ${w} のボタンの右`).toBeLessThanOrEqual(w);
    }
    await restoreBtn(d, 2).click();
    await expect(confirmOf(page)).toBeVisible();
    const c = (await confirmBtn(page, 2).boundingBox())!;
    expect(c.x + c.width, `幅 ${w} の確かめの足の右`).toBeLessThanOrEqual(w);
    expect(await overflowX(page), `確かめ 幅 ${w}`).toBe(0);
    await confirmOf(page).getByRole("button", { name: "やめる", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(vdialog(page)).toHaveCount(0);
  }
});

test("K449-UI-027 入口：本文の区画の「比べる」（K-447・先に直された帯）が投げる合図（window の kaname:f4:open-versions・detail に ticketId と sectionKey「todo」）を受けると、小窓が開き、その区画の最新の版（実施事項 版 2）が選ばれ、版 1 → 版 2 の差分が出る。合図を受けても口は版の一覧の 1 回だけ。ticketId が違う合図は無視する", async ({
  page,
}) => {
  const m = await mockVersions(page);
  await openDetail(page);
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("kaname:f4:open-versions", { detail: { ticketId: "00000000-0000-4000-8000-000000000000", sectionKey: "todo" } }),
    ),
  );
  await expect(vdialog(page)).toHaveCount(0);
  await page.evaluate((id) => window.dispatchEvent(new CustomEvent("kaname:f4:open-versions", { detail: { ticketId: id, sectionKey: "todo" } })), TICKET);
  const d = vdialog(page);
  await expect(d).toBeVisible();
  await expect(verItem(d, "実施事項", 2)).toHaveAttribute("aria-current", "true");
  expect(await lines(d)).toEqual(["add:- 先方に送る"]);
  expect(m.lists).toHaveLength(1);
});

// ---------------------------------------------------------------- 見た目（モックとの突き合わせ）

test("K449-UI-028 見た目：モック f4-versions-more（版の一覧が長い・比べる元が一覧の外）と本番の同じ状態を幅 375・768・1440 で比べる：小窓の箱・版の一覧（題・行の大きさ）・「前の版をもっと見る」・一覧の外の注意の値が同じ（px は ±2）。差分と要約の中身は比べない", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  for (const w of MATCH_WIDTHS) {
    const { bad } = await matchMock(browser, "f4-versions-more", w, (app) => driveMore(app, w), {
      pairs: M_PAIRS,
      base: "/dev/mock/f4",
    });
    expect(bad, bad.join("\n")).toEqual([]);
  }
});

for (const [rowId, id, restore] of [
  ["K449-UI-025", "f4-versions", false],
  ["K449-UI-026", "f4-versions-restore", true],
] as const) {
  test(`${rowId} 見た目：モック ${id} と本番の同じ状態を幅 375・768・1440 で比べる：版と差分の小窓の箱・版の一覧（題・行・名前・日時・要約）・比べる範囲と見せ方・戻す／コピー・要約の札・差分の行・確認が古くなる注意${restore ? "・戻す確かめの箱・題・説明・足のボタン" : ""}の値が同じ（px は ±2）`, async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    for (const w of MATCH_WIDTHS) {
      const { bad } = await matchMock(browser, id, w, (app) => driveVersions(app, w, restore), {
        pairs: restore ? [...V_PAIRS, ...C_PAIRS] : V_PAIRS,
        base: "/dev/mock/f4",
      });
      expect(bad, bad.join("\n")).toEqual([]);
    }
  });
}
