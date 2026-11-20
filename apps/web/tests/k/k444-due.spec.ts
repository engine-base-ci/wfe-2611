// K-444「画面：期限を決める小窓（作る面）と変える小窓（詳細・理由が必須）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f4 の f4-due-dialog・f4-due-reason・f4-due-past（下絵・2026-11-20）。
//   口は網の手前で差し替える（作る面は前からの土台 create-mock.ts の mockCreate・詳細は前からの土台 mockApi ＋ tests/k/due-mock.ts の setupDue）。
//   口の形は K-440（updateTicket の期限の組・E-TKT-004・E-VAL-012）の md に合わせた。形が変わったら due-mock.ts だけを直す。
//   作る面は下書きから戻した値（期限以外の必須）で開く。時計は 2026-11-23（月）10:00（日本時間）に止める。
//   今日は日本時間の日付で、小窓を開くたびに数える。期限は日付だけ（時刻の行は押せない形）・過去は選べない・期限をなくす道は無い。
//   画面は役の名前で出し分けず、口の答えで出し分ける（書けない人は押すと口が 403）。
//   固定の待ちは使わない（要素と答えを待つ・二度押しは答えを止めて見る）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { TICKET } from "../features/F5/approve-complete.harness";
import { ME, SCOPE, TASK, loaded, mockCreate, openCreate, overflowX, settledDetail } from "./create-mock";
import {
  DUE_PAIRS,
  NUMBER,
  SERVER_ERROR,
  TITLE,
  errReply,
  firstOf,
  msgOf,
  ok,
  setupDue,
  type DueOptions,
} from "./due-mock";
import { countWrites } from "./kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-23T10:00:00+09:00";
const BODY = {
  title: "請求書を送る",
  scope_id: SCOPE,
  kind_id: TASK,
  assignee_member_id: ME,
  priority: "mid",
  sections: { purpose: "月末の請求を出す", done: "先方が請求書を受け取った", todo: "- 請求書を作る" },
  notify_member_ids: [],
};
const REASON = "先方の返事が来週になるため";
const NEED_REASON = "期限を変える理由を書いてください";

const dueBtn = (p: Page) => p.getByRole("button", { name: "期限", exact: true });
const dlgC = (p: Page) => p.getByRole("dialog", { name: "期限を決める", exact: true });
const dlgD = (p: Page) => p.getByRole("dialog", { name: "期限を変える", exact: true });
const day = (d: Locator, name: string) => d.getByRole("button", { name, exact: true });
const quick = (d: Locator, label: string) => d.getByRole("button", { name: new RegExp(`^${label}`) });
const ok0 = (d: Locator, text: string) => d.getByRole("button", { name: text, exact: true });
const cancel = (d: Locator) => d.getByRole("button", { name: "やめる", exact: true });
const reasonBox = (d: Locator) => d.getByRole("textbox", { name: "理由", exact: true });
const makeBtn = (p: Page) => p.getByRole("button", { name: "作る", exact: true });
const dueRow = (p: Page) =>
  p
    .locator('aside[aria-label="チケットのパネル"] .k-detail-field')
    .filter({ has: p.locator("dt", { hasText: /^期限$/ }) });

async function createWith(page: Page, over: Record<string, unknown> = {}, o: { now?: string; width?: number } = {}) {
  await page.clock.setFixedTime(o.now ?? NOW);
  const m = await mockCreate(page, {
    drafts: [
      {
        draft_id: "0193c5a0-0000-7000-8000-00000000c4d1",
        body: { ...BODY, ...over },
        saved_at: "2026-11-16T01:42:00Z",
      },
    ],
  });
  await openCreate(page, o.width ?? 1440);
  await loaded(page);
  return m;
}
async function detailWith(page: Page, o: DueOptions = {}, width = 1440) {
  await page.clock.setFixedTime(NOW);
  const r = await setupDue(page, o);
  await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
  const res = await page.goto(`/tickets/${TICKET}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: o.title ?? TITLE })).toBeVisible();
  await expect(page.locator('#k-main [aria-busy="true"]')).toHaveCount(0);
  return r;
}
async function openDue(page: Page) {
  await page.getByRole("button", { name: "期限を変える", exact: true }).click();
  await expect(dlgD(page)).toBeVisible();
}
/** 詳細で小窓を開き、来週の月曜（11/30）と理由を入れる */
async function fillChange(page: Page, reason = REASON) {
  await openDue(page);
  await quick(dlgD(page), "来週の月曜").click();
  await reasonBox(dlgD(page)).fill(reason);
}

// ================================================================ 作る面
test("K444-UI-001 入口：作る面の期限の欄は「日付を選ぶ」のボタン（必須の印つき）。押すと小窓「期限を決める」（すぐ決める 4 つ・カレンダー・時刻の行は押せない・「決める」は押せない）が開く。口は呼ばない", async ({
  page,
}) => {
  const m = await createWith(page, { due_on: undefined });
  const writes = countWrites(page);
  await expect(dueBtn(page)).toContainText("日付を選ぶ");
  await expect(
    page
      .locator(".k-create-assign-row")
      .filter({ has: dueBtn(page) })
      .locator(".k-req"),
  ).toHaveCount(1);
  await dueBtn(page).click();
  const d = dlgC(page);
  await expect(d).toBeVisible();
  for (const l of ["今日", "明日", "今週の金曜", "来週の月曜"]) await expect(quick(d, l)).toBeVisible();
  await expect(d.getByRole("group", { name: "カレンダー" })).toBeVisible();
  const time = d.locator(".k-f4-due-time");
  await expect(time).toHaveAttribute("aria-disabled", "true");
  await expect(time).toHaveAttribute("title", "まだ使えません");
  await expect(ok0(d, "決める")).toBeDisabled();
  await expect(cancel(d)).toBeEnabled();
  expect(writes.n).toBe(0);
  expect(m.creates).toEqual([]);
});

test("K444-UI-002 入力：すぐ決める 4 つは今日 11/23（月）・明日 11/24（火）・今週の金曜 11/27（金）・来週の月曜 11/30（月）。押すと選ばれ、「11/27 にする」が押せる", async ({
  page,
}) => {
  await createWith(page, { due_on: undefined });
  await dueBtn(page).click();
  const d = dlgC(page);
  const want: [string, string][] = [
    ["今日", "11/23（月）"],
    ["明日", "11/24（火）"],
    ["今週の金曜", "11/27（金）"],
    ["来週の月曜", "11/30（月）"],
  ];
  for (const [l, date] of want) await expect(quick(d, l)).toContainText(date);
  await quick(d, "今週の金曜").click();
  await expect(quick(d, "今週の金曜")).toHaveAttribute("aria-pressed", "true");
  await expect(ok0(d, "11/27 にする")).toBeEnabled();
});

test("K444-UI-003 時間の流れ：今日が金曜（11/27）のとき、今週の金曜は今日と同じ 11/27（金）・明日は 11/28（土）・来週の月曜は 11/30（月）", async ({
  page,
}) => {
  await createWith(page, { due_on: undefined }, { now: "2026-11-27T10:00:00+09:00" });
  await dueBtn(page).click();
  const d = dlgC(page);
  await expect(quick(d, "今日")).toContainText("11/27（金）");
  await expect(quick(d, "今週の金曜")).toContainText("11/27（金）");
  await expect(quick(d, "明日")).toContainText("11/28（土）");
  await expect(quick(d, "来週の月曜")).toContainText("11/30（月）");
});

test("K444-UI-004 入力：カレンダーは今月から。今日の日に印があり、前の月は押せない。次の月で 12 月になり、12/01 を押すと「12/01 にする」が押せる", async ({
  page,
}) => {
  await createWith(page, { due_on: undefined });
  await dueBtn(page).click();
  const d = dlgC(page);
  await expect(d.getByText("2026年 11月", { exact: true })).toBeVisible();
  await expect(day(d, "11月23日（月）")).toHaveAttribute("aria-current", "date");
  await expect(day(d, "前の月")).toHaveAttribute("aria-disabled", "true");
  await day(d, "次の月").click();
  await expect(d.getByText("2026年 12月", { exact: true })).toBeVisible();
  await day(d, "12月1日（火）").click();
  await expect(day(d, "12月1日（火）")).toHaveAttribute("aria-pressed", "true");
  await expect(ok0(d, "12/01 にする")).toBeEnabled();
});

test("K444-UI-005 守り：今日より前の日（11/20）は押せない形（理由が title）。押すと選ばれず、赤い理由「期限は今日か、それより後の日にしてください」が出て「決める」は押せない。今日以降の日を選ぶと理由が消える", async ({
  page,
}) => {
  await createWith(page, { due_on: undefined });
  await dueBtn(page).click();
  const d = dlgC(page);
  const past = day(d, "11月20日（金）");
  await expect(past).toHaveAttribute("aria-disabled", "true");
  await expect(past).toHaveAttribute("title", "今日より前の日は選べません");
  await past.click({ force: true });
  await expect(d.getByRole("alert")).toHaveText(msgOf("E-VAL-012"));
  await expect(past).toHaveAttribute("aria-pressed", "false");
  await expect(ok0(d, "決める")).toBeDisabled();
  await day(d, "11月24日（火）").click();
  await expect(d.getByRole("alert")).toHaveCount(0);
  await expect(ok0(d, "11/24 にする")).toBeEnabled();
});

test("K444-UI-006 入力：12/01 を選んで「12/01 にする」を押すと小窓が閉じ、欄が「12/01（火）」になり、作ると作る口に due_on が 2026-12-01 で届く（口は作る 1 回）", async ({
  page,
}) => {
  const m = await createWith(page, { due_on: undefined });
  await dueBtn(page).click();
  const d = dlgC(page);
  await day(d, "次の月").click();
  await day(d, "12月1日（火）").click();
  await ok0(d, "12/01 にする").click();
  await expect(dlgC(page)).toHaveCount(0);
  await expect(dueBtn(page)).toContainText("12/01（火）");
  // 決めた期限は下書きに残る（書きかけで戻っても続きから）
  await expect
    .poll(() => m.draftSaves.some((b) => (b["body"] as Record<string, unknown>)["due_on"] === "2026-12-01"))
    .toBe(true);
  await makeBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(m.creates[0]!["due_on"]).toBe("2026-12-01");
  await settledDetail(page);
});

test("K444-UI-007 入力：値がある欄を開くと、その月が出て選ばれた日に印があり「12/01 にする」が押せる。別の日を選んでも「やめる」なら欄は変わらず、作る口へも元の日が届く", async ({
  page,
}) => {
  const m = await createWith(page, { due_on: "2026-12-01" });
  await expect(dueBtn(page)).toContainText("12/01（火）");
  await dueBtn(page).click();
  const d = dlgC(page);
  await expect(d.getByText("2026年 12月", { exact: true })).toBeVisible();
  await expect(day(d, "12月1日（火）")).toHaveAttribute("aria-pressed", "true");
  await expect(ok0(d, "12/01 にする")).toBeEnabled();
  await day(d, "12月3日（木）").click();
  await expect(ok0(d, "12/03 にする")).toBeEnabled();
  await cancel(d).click();
  await expect(dlgC(page)).toHaveCount(0);
  await expect(dueBtn(page)).toContainText("12/01（火）");
  await makeBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(m.creates[0]!["due_on"]).toBe("2026-12-01");
  await settledDetail(page);
});

test("K444-UI-008 時間の流れ（切り替わりの瞬間）：今日は日本時間の日付。日本時間 11/22 23:59 に開くと今日は 11/22（日）、0:00 を過ぎて開き直すと 11/23（月）", async ({
  page,
}) => {
  await createWith(page, { due_on: undefined }, { now: "2026-11-22T14:59:00Z" });
  await dueBtn(page).click();
  await expect(quick(dlgC(page), "今日")).toContainText("11/22（日）");
  await cancel(dlgC(page)).click();
  await expect(dlgC(page)).toHaveCount(0);
  await page.clock.setFixedTime("2026-11-22T15:00:00Z");
  await dueBtn(page).click();
  await expect(quick(dlgC(page), "今日")).toContainText("11/23（月）");
});

test("K444-UI-009 失敗：作る口が期限を断ると（422・E-VAL-012・開いたまま日が替わった）、正本の理由が期限の欄のすぐ下に出て欄は aria-invalid、書いた中身は残る", async ({
  page,
}) => {
  const m = await createWith(page, { due_on: "2026-12-01" });
  await page.route(/\/api\/v1\/tickets$/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify(errReply(422, "E-VAL-012", "due_on").body),
        })
      : route.fallback(),
  );
  await makeBtn(page).click();
  const row = page.locator(".k-create-assign-row").filter({ has: dueBtn(page) });
  await expect(row.getByText(msgOf("E-VAL-012"), { exact: true })).toBeVisible();
  await expect(dueBtn(page)).toHaveAttribute("aria-invalid", "true");
  await expect(dueBtn(page)).toContainText("12/01（火）");
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("請求書を送る");
  expect(m.creates).toEqual([]);
});

test("K444-UI-010 入口：下書きから戻した過去の期限（11/20）は欄に出て、作ると口へ送らず欄の下に正本の理由が出る。小窓は選び直す形で開き（赤い理由・選ばれた日なし）、11/24 を選ぶと作れる", async ({
  page,
}) => {
  const m = await createWith(page, { due_on: "2026-11-20" });
  await expect(dueBtn(page)).toContainText("11/20（金）");
  await makeBtn(page).click();
  const row = page.locator(".k-create-assign-row").filter({ has: dueBtn(page) });
  await expect(row.getByText(msgOf("E-VAL-012"), { exact: true })).toBeVisible();
  expect(m.creates).toEqual([]);
  await dueBtn(page).click();
  const d = dlgC(page);
  await expect(d.getByText("2026年 11月", { exact: true })).toBeVisible();
  await expect(d.getByRole("alert")).toHaveText(msgOf("E-VAL-012"));
  await expect(ok0(d, "決める")).toBeDisabled();
  await day(d, "11月24日（火）").click();
  await ok0(d, "11/24 にする").click();
  await expect(dlgC(page)).toHaveCount(0);
  await makeBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(m.creates[0]!["due_on"]).toBe("2026-11-24");
  await settledDetail(page);
});

test("K444-UI-011 入口：キーボードで開き（Enter）、Esc で閉じて焦点が期限の欄に戻る", async ({ page }) => {
  await createWith(page, { due_on: undefined });
  await dueBtn(page).focus();
  await page.keyboard.press("Enter");
  await expect(dlgC(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlgC(page)).toHaveCount(0);
  await expect(dueBtn(page)).toBeFocused();
});

// ================================================================ 詳細
test("K444-UI-012 入口：詳細のパネルの「期限を変える」を押すと小窓「期限を変える」（対象の行にチケットと今の期限・理由の欄は必須の印つきで空・「決める」は押せない・時刻の行は押せない）。開いても口は増えない", async ({
  page,
}) => {
  const a = await detailWith(page);
  const writes = countWrites(page);
  await expect(dueRow(page)).toContainText("11/27（金）");
  await openDue(page);
  const d = dlgD(page);
  await expect(d).toContainText("EG-119 問い合わせ（山田様）に一次返信する ・ いまの期限 11/27（金）");
  await expect(d.getByText("2026年 11月", { exact: true })).toBeVisible();
  await expect(reasonBox(d)).toHaveValue("");
  await expect(d.locator(".k-label").filter({ hasText: "理由" }).locator(".k-req")).toHaveCount(1);
  await expect(ok0(d, "決める")).toBeDisabled();
  await expect(d.locator(".k-f4-due-time")).toHaveAttribute("aria-disabled", "true");
  await expect(d.locator(".k-f4-due-note")).toHaveText("期限を延ばすと、承認する人（高本）に知らせが出る");
  expect(a.d.ticketReads).toBe(1);
  expect(a.d.patches).toEqual([]);
  expect(writes.n).toBe(0);
});

test("K444-UI-013 入力：担当者（＝承認する人）がいない詳細では、注記「期限を延ばすと、承認する人（…）に知らせが出る」を出さない", async ({
  page,
}) => {
  await detailWith(page, { band: { stage: "doing", assignee: null } });
  await openDue(page);
  await expect(dlgD(page)).toBeVisible();
  await expect(dlgD(page).locator(".k-f4-due-note")).toHaveCount(0);
});

test("K444-UI-014 入力：理由が空・空白だけのまま「11/30 にする」を押すと口へ送らず、理由の欄の下に「期限を変える理由を書いてください」が出て欄は aria-invalid。理由を書くと送れる", async ({
  page,
}) => {
  const a = await detailWith(page);
  await openDue(page);
  const d = dlgD(page);
  await quick(d, "来週の月曜").click();
  await ok0(d, "11/30 にする").click();
  await expect(d.getByText(NEED_REASON, { exact: true })).toBeVisible();
  await expect(reasonBox(d)).toHaveAttribute("aria-invalid", "true");
  await reasonBox(d).fill("   ");
  await ok0(d, "11/30 にする").click();
  await expect(d.getByText(NEED_REASON, { exact: true })).toBeVisible();
  expect(a.d.patches).toEqual([]);
  await reasonBox(d).fill(REASON);
  await ok0(d, "11/30 にする").click();
  await expect(dlgD(page)).toHaveCount(0);
  expect(a.d.patches).toHaveLength(1);
});

test("K444-UI-015 入力：来週の月曜と理由を入れて「11/30 にする」を押すと updateTicket が 1 回（期限と理由だけ・Idempotency-Key つき）、小窓が閉じ「期限を 11/30（月）に変えました」が出て、読み直した getTicket の期限がパネルと頭の行に出る", async ({
  page,
}) => {
  const a = await detailWith(page);
  await fillChange(page);
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page)).toHaveCount(0);
  expect(a.d.patches).toHaveLength(1);
  expect(a.d.patches[0]!.body).toEqual({ due_on: "2026-11-30", due_reason: REASON });
  expect(a.d.patches[0]!.key).toBeTruthy();
  await expect(page.getByText("期限を 11/30（月）に変えました", { exact: true })).toBeVisible();
  await expect.poll(() => a.d.ticketReads).toBe(2);
  await expect(dueRow(page)).toContainText("11/30（月）");
  await expect(page.locator('[data-part="due"]')).toContainText("11/30");
});

test("K444-UI-016 守り：期限をなくす道は無い。小窓に「なくす」「空にする」「クリア」の操作は無く、日付を選ぶまで「決める」は押せず、理由だけでは口へ送れない（期限を null で送る要求は 1 回も出ない）", async ({
  page,
}) => {
  const a = await detailWith(page);
  await openDue(page);
  const d = dlgD(page);
  await expect(d.getByRole("button", { name: /なくす|空にする|クリア|消す|削除|未定/ })).toHaveCount(0);
  await expect(d.getByRole("link")).toHaveCount(0);
  await reasonBox(d).fill(REASON);
  await expect(ok0(d, "決める")).toBeDisabled();
  await ok0(d, "決める").click({ force: true });
  expect(a.d.patches).toEqual([]);
  await expect(d).toBeVisible();
});

test("K444-UI-017 入力：今の期限と同じ日・同じ理由を送ると口は 200（changed false）。小窓は閉じ、「に変えました」の知らせは出ない", async ({
  page,
}) => {
  const a = await detailWith(page);
  a.d.on.patch = () =>
    ok({
      ticket: { id: TICKET, number: NUMBER, updated_at: "2026-11-23T01:00:00.000Z", due_on: "2026-11-27" },
      changed: false,
      message_id: null,
    });
  await openDue(page);
  await quick(dlgD(page), "今週の金曜").click();
  await reasonBox(dlgD(page)).fill(REASON);
  await ok0(dlgD(page), "11/27 にする").click();
  await expect(dlgD(page)).toHaveCount(0);
  expect(a.d.patches).toHaveLength(1);
  expect(a.d.patches[0]!.body).toEqual({ due_on: "2026-11-27", due_reason: REASON });
  await expect(page.getByText(/に変えました/)).toHaveCount(0);
  await expect(dueRow(page)).toContainText("11/27（金）");
});

test("K444-UI-018 失敗：口が親の期限より後だと断る（409・E-TKT-004）と、正本の文が小窓の上の赤い箱に出て、小窓は開いたまま・選んだ日と理由は残り、期限は変わらず知らせも出ない", async ({
  page,
}) => {
  const a = await detailWith(page);
  a.d.on.patch = () => errReply(409, "E-TKT-004", "due_on");
  await fillChange(page);
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page).getByRole("alert")).toHaveText(msgOf("E-TKT-004"));
  await expect(reasonBox(dlgD(page))).toHaveValue(REASON);
  await expect(quick(dlgD(page), "来週の月曜")).toHaveAttribute("aria-pressed", "true");
  await expect(dueRow(page)).toContainText("11/27（金）");
  await expect(page.getByText(/に変えました/)).toHaveCount(0);
  expect(a.d.patches).toHaveLength(1);
});

test("K444-UI-019 失敗：口が過去の日と断る（422・E-VAL-012）と日付の下に正本の理由。書けない人は 403 でページ共通の権限の文の 1 文目、選ぶ前に消えた・見えないチケットは 404 の E-PAGE-001 の文が小窓の上の赤い箱に出る（赤は 1 つだけ）", async ({
  page,
}) => {
  const a = await detailWith(page);
  a.d.on.patch = () => errReply(422, "E-VAL-012", "due_on");
  await fillChange(page);
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page).getByRole("alert")).toHaveText(msgOf("E-VAL-012"));
  a.d.on.patch = () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page).getByRole("alert")).toHaveText(firstOf("E-PAGE-002"));
  a.d.on.patch = () => errReply(404, "E-PAGE-001");
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page).getByRole("alert")).toHaveText(msgOf("E-PAGE-001"));
  await expect(reasonBox(dlgD(page))).toHaveValue(REASON);
  await expect(dueRow(page)).toContainText("11/27（金）");
  expect(a.d.patches).toHaveLength(3);
});

test("K444-UI-020 失敗：口が 500 だと小窓の上にページ共通の「読み込めませんでした。」。押し直すと同じ Idempotency-Key で 2 回目を送り、通ると小窓が閉じて期限が替わる", async ({
  page,
}) => {
  const a = await detailWith(page);
  let n = 0;
  a.d.on.patch = (req) => (++n === 1 ? SERVER_ERROR : a.d.ok(req));
  await fillChange(page);
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page).getByRole("alert")).toHaveText(firstOf("E-PAGE-007"));
  await expect(reasonBox(dlgD(page))).toHaveValue(REASON);
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page)).toHaveCount(0);
  expect(a.d.patches).toHaveLength(2);
  expect(a.d.patches[1]!.key).toBe(a.d.patches[0]!.key);
  await expect(dueRow(page)).toContainText("11/30（月）");
});

test("K444-UI-021 操作の揺れ：答えを止めた間に「11/30 にする」を押し直しても口へは 1 回だけ届き（押せない形になる）、答えると小窓が閉じる", async ({
  page,
}) => {
  const a = await detailWith(page);
  const release = a.d.hold();
  await fillChange(page);
  await ok0(dlgD(page), "11/30 にする").click();
  await expect.poll(() => a.d.patches.length).toBe(1);
  await expect(ok0(dlgD(page), "11/30 にする")).toBeDisabled();
  await ok0(dlgD(page), "11/30 にする").click({ force: true });
  expect(a.d.patches).toHaveLength(1);
  release();
  await expect(dlgD(page)).toHaveCount(0);
  expect(a.d.patches).toHaveLength(1);
});

test("K444-UI-022 入力：幅 1440・768・375 のどれでも、作る面の小窓を開いて 12/01 を選んだ状態で横溢れ 0・小窓は画面の中（左右の端と足のボタンが画面の内側）", async ({
  page,
}) => {
  await createWith(page, { due_on: "2026-12-01" });
  await dueBtn(page).click();
  await expect(dlgC(page)).toBeVisible();
  for (const w of [1440, 768, 375]) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    const vh = page.viewportSize()!.height;
    const b = (await dlgC(page).boundingBox())!;
    expect(b.x, `幅 ${w} の小窓の左`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `幅 ${w} の小窓の右`).toBeLessThanOrEqual(w);
    const f = (await ok0(dlgC(page), "12/01 にする").boundingBox())!;
    expect(f.y + f.height, `幅 ${w} の足のボタン`).toBeLessThanOrEqual(vh);
    expect(await overflowX(page), `幅 ${w} の横溢れ`).toBe(0);
  }
});

test("K444-UI-023 入力：詳細の小窓（理由つき）も幅 1440・768・375 で横溢れ 0・小窓は画面の中", async ({ page }) => {
  await detailWith(page);
  await fillChange(page);
  for (const w of [1440, 768, 375]) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    const vh = page.viewportSize()!.height;
    const b = (await dlgD(page).boundingBox())!;
    expect(b.x, `幅 ${w} の小窓の左`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `幅 ${w} の小窓の右`).toBeLessThanOrEqual(w);
    const f = (await ok0(dlgD(page), "11/30 にする").boundingBox())!;
    expect(f.y + f.height, `幅 ${w} の足のボタン`).toBeLessThanOrEqual(vh);
    expect(await overflowX(page), `幅 ${w} の横溢れ`).toBe(0);
  }
});

test("K444-UI-026 入口：いまの期限が過去（11/10・13 日過ぎ）の詳細で、小窓は今月（2026年 11月）・選ばれた日なし・赤い理由は出さず・「決める」は押せない。対象の行は「いまの期限 11/10（火）」。来週の月曜と理由で変えられる", async ({
  page,
}) => {
  const a = await detailWith(page, { due_on: "2026-11-10" });
  await expect(dueRow(page)).toContainText("11/10（火）");
  await openDue(page);
  const d = dlgD(page);
  await expect(d).toContainText("いまの期限 11/10（火）");
  await expect(d.getByText("2026年 11月", { exact: true })).toBeVisible();
  await expect(d.locator(".k-f4-due-day[aria-pressed='true']")).toHaveCount(0);
  await expect(d.getByRole("alert")).toHaveCount(0);
  await expect(ok0(d, "決める")).toBeDisabled();
  await quick(d, "来週の月曜").click();
  await reasonBox(d).fill(REASON);
  await ok0(d, "11/30 にする").click();
  await expect(dlgD(page)).toHaveCount(0);
  expect(a.d.patches).toHaveLength(1);
  expect(a.d.patches[0]!.body).toEqual({ due_on: "2026-11-30", due_reason: REASON });
  await expect(dueRow(page)).toContainText("11/30（月）");
});

test("K444-UI-027 入口：期限が空の古い詳細（due_on が null）では、頭の行とパネルの期限は空で、小窓の対象の行に「いまの期限」は出ない。今月・選びなしで開き、日付と理由で決められる（送る体は due_on と due_reason）", async ({
  page,
}) => {
  const a = await detailWith(page, { due_on: null });
  await expect(page.locator('[data-part="due"]')).not.toContainText("/");
  await openDue(page);
  const d = dlgD(page);
  await expect(d).toContainText(`${NUMBER} ${TITLE}`);
  await expect(d).not.toContainText("いまの期限");
  await expect(d.getByText("2026年 11月", { exact: true })).toBeVisible();
  await expect(ok0(d, "決める")).toBeDisabled();
  await quick(d, "来週の月曜").click();
  await reasonBox(d).fill(REASON);
  await ok0(d, "11/30 にする").click();
  await expect(dlgD(page)).toHaveCount(0);
  expect(a.d.patches[0]!.body).toEqual({ due_on: "2026-11-30", due_reason: REASON });
  await expect(dueRow(page)).toContainText("11/30（月）");
});

// ================================================================ モックとの突き合わせ（共通の道具 matchMock・base は /dev/mock/f4）
const STATES: Record<string, (page: Page, w: number) => Promise<void>> = {
  "f4-due-dialog": async (page, w) => {
    await createWith(page, { due_on: "2026-12-01", start_on: "2026-11-30" }, { width: w });
    await dueBtn(page).click();
    await expect(dlgC(page)).toBeVisible();
  },
  "f4-due-reason": async (page, w) => {
    await detailWith(page, {}, w);
    await openDue(page);
    await quick(dlgD(page), "来週の月曜").click();
    await reasonBox(dlgD(page)).fill("先方の返事が来週になると連絡があったため");
  },
  "f4-due-past": async (page, w) => {
    await createWith(page, { due_on: undefined }, { width: w });
    await dueBtn(page).click();
    await day(dlgC(page), "11月20日（金）").click({ force: true });
    await expect(dlgC(page).getByRole("alert")).toBeVisible();
  },
};
for (const [id, drive] of Object.entries(STATES)) {
  for (const w of MATCH_WIDTHS) {
    test(`K444-UI-024 ${id} 幅 ${w}：小窓（箱・頭・すぐ決める・月・日・時刻・理由・注記・欄・ボタン）の値がモックと同じ`, async ({
      browser,
    }) => {
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await drive(page, w);
          await page.evaluate(() => {
            window.scrollTo(0, 0);
            document.querySelectorAll(".k-dialog-body").forEach((e) => {
              e.scrollTop = 0;
            });
          });
        },
        { pairs: DUE_PAIRS, base: "/dev/mock/f4", blur: true },
      );
      expect(new Set(rows.map((r) => r.part)), "小窓の役で比べた").toContain("dialog");
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

test("K444-UI-025 守り（口の数）：詳細で小窓を開いて日付と理由を入れるまで、書く口も読み直しも起きない（getTicket 1 回・書く要求 0）。「11/30 にする」の後は updateTicket が 1 回・getTicket は 2 回で、ほかの書く要求は無い", async ({
  page,
}) => {
  const a = await detailWith(page);
  const writes = countWrites(page);
  await fillChange(page);
  expect(a.d.ticketReads).toBe(1);
  expect(writes.n).toBe(0);
  await ok0(dlgD(page), "11/30 にする").click();
  await expect(dlgD(page)).toHaveCount(0);
  await expect.poll(() => a.d.ticketReads).toBe(2);
  expect(writes.paths).toEqual([`PATCH /api/v1/tickets/${TICKET}`]);
  expect(a.d.patches).toHaveLength(1);
});
