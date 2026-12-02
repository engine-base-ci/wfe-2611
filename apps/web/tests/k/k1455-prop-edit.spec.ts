// K-1455「属性の値をその場で直す（R15・answer=995d11b3a16a）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：/dev/mock/v104-notion の v104-notion-prop-stage（状態を押して開いた）・v104-notion-prop-due（期限を押して開いた）。
//   状態＝今の段の札のメニュー（StageMenu・訳の字つき・CS-E の決め 案 A。下絵の選ぶ欄との違いは決める人に確かめる）を属性の行に置き、送るのは今の updateTicket の段の組（stage_key・保留は今の小窓・完了は F5 の完了の流れ）／優先度＝K-1427 のマスタの顔（理由が要る段は理由の小窓）／
//   期限＝値（日付の欄の形の button「期限を変える」）を押すと今の「期限を変える」の小窓（早見・月の格子・理由）が開く（理由が必須の決まりは変えない・D-151.11）／
//   開始日＝選べば送る（理由は要らない・なくせる）／担当者＝直に書き換えない（D-148.3・D-128.202：今の段 9 の入口の小窓のまま）。
//   口は網の手前で差し替える（tests/k/notion-detail-mock.ts・優先度のマスタは tests/k/priorities-mock.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { errorText } from "../../components/k/error-of";
import { mockPriorities } from "./priorities-mock";
import { mockList } from "./list-mock";
import { expectPeek, peek } from "./peek-kit";
import { ME, err, mockNotion, ok, openNotion, propValue, props, ticketPart } from "./notion-detail-mock";

const JST = 9 * 3_600_000;
const todayJst = (): string => new Date(Date.now() + JST).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number): string =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** ymd の次の月の 15 日 */
const next15 = (ymd: string): string => {
  const [y, m] = ymd.split("-").map(Number) as [number, number];
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-15`;
};
const md = (ymd: string): string => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
const combo = (page: Page, name: string) => props(page).getByRole("combobox", { name, exact: true });
/** 状態は今の段の札のメニュー（StageMenu・訳の字つき・answer=fabd031f9b37）を属性の行に置く（CS-E の決め 案 A） */
const stageRow = (page: Page) => props(page).locator('.k-prop-row[data-prop="stage"]');
const stageBtn = (page: Page) => stageRow(page).getByRole("button", { name: /^状態：/ });
const stageItem = (page: Page, key: string) =>
  page.getByRole("menuitem").filter({ has: page.locator(`.k-detail-stage[data-stage="${key}"]`) });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
/** 日付の欄を開いて、次の月の 15 日を押す */
async function pickNext15(page: Page, row: "開始日"): Promise<void> {
  await propValue(page, row).locator(".k-datefield-trigger").click();
  const pop = page.getByRole("dialog", { name: `${row}を選ぶ` });
  await pop.getByRole("button", { name: "次の月" }).click();
  await pop.getByRole("group", { name: "カレンダー" }).locator(".k-datefield-day").filter({ hasText: /^15$/ }).click();
}

test("K1455-UI-001 状態（書ける人・未着手）：属性の「状態」の行に段の札のメニュー（button「状態：未着手（変える）」）。開くと 未着手・作業中・保留（理由を書く）・完了（作業中にしてから・押せない）。作業中を選ぶと updateTicket に { stage_key: doing } を 1 回送り、詳細を読み直して札が「作業中」", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await expect(stageBtn(page)).toHaveAccessibleName("状態：未着手（変える）");
  await stageBtn(page).click();
  for (const k of ["todo", "doing", "hold", "done"]) await expect(stageItem(page, k), k).toHaveCount(1);
  await expect(stageItem(page, "hold")).toContainText("理由を書く");
  await expect(stageItem(page, "done")).toContainText("作業中にしてから");
  await expect(stageItem(page, "done")).toHaveAttribute("aria-disabled", "true");
  await stageItem(page, "doing").click();
  await expect.poll(() => m.patches).toEqual([{ stage_key: "doing" }]);
  await expect.poll(() => m.reads).toBe(2);
  await expect(stageBtn(page)).toHaveAccessibleName("状態：作業中（変える）");
});

test("K1455-UI-002 二度押し：答えが来るまで状態の札は押せず（disabled）、口は 1 回。答えの後に押せる形に戻る", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  const open = m.hold();
  await stageBtn(page).click();
  await stageItem(page, "doing").click();
  await expect.poll(() => m.patches.length).toBe(1);
  await expect(stageBtn(page)).toBeDisabled();
  open();
  await expect(stageBtn(page)).toBeEnabled();
  await expect.poll(() => m.patches.length).toBe(1);
});

test("K1455-UI-003 保留を選ぶ：口は呼ばずに今の小窓「保留にします」が開く。理由と再開の条件を書いて送ると { stage_key: hold, hold_reason, resume_condition } を 1 回", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await stageBtn(page).click();
  await stageItem(page, "hold").click();
  const dlg = page.getByRole("dialog", { name: "保留にします" });
  await expect(dlg).toBeVisible();
  expect(m.patches).toEqual([]);
  const boxes = dlg.locator("textarea");
  await boxes.nth(0).fill("先方の返事待ち");
  await boxes.nth(1).fill("返事が来たら");
  await dlg.getByRole("button", { name: "保留にする" }).click();
  await expect
    .poll(() => m.patches)
    .toEqual([{ stage_key: "hold", hold_reason: "先方の返事待ち", resume_condition: "返事が来たら" }]);
});

test("K1455-UI-004 仕組みの段（承認待ち）：状態は押せるメニューでなく鍵の印の字の札（title は訳）。口は呼ばない", async ({
  page,
}) => {
  const m = await mockNotion(page, { t: { stage: { key: "awaiting_approval", name: "承認待ち" } } });
  await openNotion(page, 1440);
  await expect(stageBtn(page)).toHaveCount(0);
  await expect(propValue(page, "状態").locator(".k-prog-stage-locked")).toHaveAttribute(
    "title",
    "AI が動いている間と承認待ちの間は、状態を変えられません",
  );
  await propValue(page, "状態").click();
  expect(m.patches).toEqual([]);
});

test("K1455-UI-017 書けない人（can.progress・can.actual・can.due が偽）：状態は押せる札でなく字・優先度は選ぶ欄でなく字（未着手・中）。押しても口は呼ばない", async ({
  page,
}) => {
  await mockPriorities(page);
  const m = await mockNotion(page, {
    t: { can: { delegate: false, complete: false, progress: false, actual: false, due: false } },
  });
  await openNotion(page, 1440);
  await expect(stageBtn(page)).toHaveCount(0);
  await expect(combo(page, "優先度")).toHaveCount(0);
  await expect(propValue(page, "状態")).toContainText("未着手");
  await expect(propValue(page, "優先度")).toContainText("中");
  await propValue(page, "状態").click();
  await propValue(page, "優先度").click();
  expect(m.patches).toEqual([]);
});

test("K1455-UI-005 状態の口が 409（E-CONF-030・ほかの人が AI に任せた）で断る：帯の入れ物の知らせ（role=alert）に正本の文が出て、詳細を読み直す", async ({
  page,
}) => {
  const m = await mockNotion(page);
  m.reply = () => err(409, "E-CONF-030");
  await openNotion(page, 1440);
  await stageBtn(page).click();
  await stageItem(page, "doing").click();
  await expect(page.locator('.k-detail-bands [role="alert"]')).toHaveText(
    "AI が動いている間と承認待ちの間は、状態を変えられません",
  );
  await expect.poll(() => m.reads).toBe(2);
});

test("K1455-UI-006 優先度：マスタの並びの顔（高・中・低）で選ぶ。理由の要らない「低」を選ぶと { priority: low } だけを送る（priority_reason を送らない）", async ({
  page,
}) => {
  await mockPriorities(page);
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await combo(page, "優先度").click();
  const names = (await page.getByRole("option").allTextContents()).map((s) => s.replace("✓", "").trim());
  expect(names).toEqual(["高", "中", "低"]);
  await option(page, "低").click();
  await expect.poll(() => m.patches).toEqual([{ priority: "low" }]);
  await expect(combo(page, "優先度")).toContainText("低");
});

test("K1455-UI-007 理由の要る「高」：口は呼ばずに小窓「高にする理由」が開き、理由が空（空白だけ）の間は「高にする」を押せない。書いて押すと { priority: high, priority_reason } を 1 回", async ({
  page,
}) => {
  await mockPriorities(page);
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await combo(page, "優先度").click();
  await option(page, "高").click();
  const dlg = page.getByRole("dialog", { name: "高にする理由" });
  await expect(dlg).toBeVisible();
  const go = dlg.getByRole("button", { name: "高にする" });
  await dlg.locator("textarea").fill("　 ");
  await expect(go).toBeDisabled();
  await dlg.locator("textarea").fill("先方の締めが早まった");
  await go.click();
  await expect.poll(() => m.patches).toEqual([{ priority: "high", priority_reason: "先方の締めが早まった" }]);
});

test("K1455-UI-008 理由の小窓を「やめる」か Esc で閉じる：口は呼ばず、優先度は「中」のまま", async ({ page }) => {
  await mockPriorities(page);
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  for (const close of ["button", "esc"] as const) {
    await combo(page, "優先度").click();
    await option(page, "高").click();
    const dlg = page.getByRole("dialog", { name: "高にする理由" });
    await expect(dlg).toBeVisible();
    if (close === "button") await dlg.getByRole("button", { name: "やめる" }).click();
    else await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await expect(combo(page, "優先度")).toContainText("中");
  }
  expect(m.patches).toEqual([]);
});

test("K1455-UI-009 優先度の口が 403：知らせ「この操作をする権限がありません…」が出て、値は「中」に戻る", async ({
  page,
}) => {
  await mockPriorities(page);
  const m = await mockNotion(page);
  m.reply = () => err(403, "FORBIDDEN");
  await openNotion(page, 1440);
  await combo(page, "優先度").click();
  await option(page, "低").click();
  await expect(page.getByText(/この操作をする権限がありません/)).toBeVisible();
  await expect(combo(page, "優先度")).toContainText("中");
});

test("K1455-UI-010 期限：属性の「期限」の値（日付の欄の形・button「期限を変える」）を押すと、口は呼ばずに今の「期限を変える」の小窓（早見・月の格子・理由）が開く。次の月の 15 日を選び理由を書いて送ると { due_on, due_reason, expected_due_on } を 1 回", async ({
  page,
}) => {
  const due = addDays(todayJst(), 3);
  const m = await mockNotion(page, { t: { ticket: { ...ticketPart().ticket, due_on: due } } });
  await openNotion(page, 1440);
  const to = next15(due);
  const btn = propValue(page, "期限").getByRole("button", { name: "期限を変える", exact: true });
  await expect(btn).toContainText(md(due));
  await btn.click();
  const pop = page.getByRole("dialog", { name: "期限を変える", exact: true });
  await expect(pop).toBeVisible();
  expect(m.patches).toEqual([]);
  await pop.getByRole("button", { name: "次の月" }).click();
  await pop.getByRole("button", { name: `${Number(to.slice(5, 7))}月15日`, exact: true }).click();
  await pop.locator("textarea[name='due-reason']").fill("先方の都合で延ばす");
  await pop.getByRole("button", { name: `${md(to)} にする` }).click();
  await expect.poll(() => m.patches).toEqual([{ due_on: to, due_reason: "先方の都合で延ばす", expected_due_on: due }]);
});

test("K1455-UI-011 期限：小窓を開いて日を選んだ後に Esc で閉じると口は呼ばず、期限の値は元の日のまま・焦点は「期限を変える」に戻る", async ({
  page,
}) => {
  const due = addDays(todayJst(), 3);
  const m = await mockNotion(page, { t: { ticket: { ...ticketPart().ticket, due_on: due } } });
  await openNotion(page, 1440);
  const btn = propValue(page, "期限").getByRole("button", { name: "期限を変える", exact: true });
  await btn.click();
  const pop = page.getByRole("dialog", { name: "期限を変える", exact: true });
  await expect(pop).toBeVisible();
  await pop.getByRole("button", { name: "次の月" }).click();
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(btn).toBeFocused();
  await expect(propValue(page, "期限")).toContainText(md(due));
  expect(m.patches).toEqual([]);
});

test("K1455-UI-012 開始日：日を選ぶと理由なしで { start_on, expected_start_on } を 1 回送り、読み直した値が出る。「日付をなくす」は { start_on: null, expected_start_on }", async ({
  page,
}) => {
  const due = addDays(todayJst(), 60);
  const start = addDays(todayJst(), 1);
  const m = await mockNotion(page, { t: { ticket: { ...ticketPart().ticket, due_on: due, start_on: start } } });
  await openNotion(page, 1440);
  const to = next15(start);
  await pickNext15(page, "開始日");
  await expect.poll(() => m.patches).toEqual([{ start_on: to, expected_start_on: start }]);
  await expect(propValue(page, "開始日")).toContainText(md(to));
  await propValue(page, "開始日").locator(".k-datefield-trigger").click();
  await page.getByRole("dialog", { name: "開始日を選ぶ" }).getByRole("button", { name: "日付をなくす" }).click();
  await expect.poll(() => m.patches.length).toBe(2);
  await expect.poll(() => m.patches[1]).toEqual({ start_on: null, expected_start_on: to });
});

test("K1455-UI-013 開始日の口が 422 E-VAL-028（期限より後）：開始日の欄の下に正本の文が出て、値は元の日に戻る", async ({
  page,
}) => {
  const start = addDays(todayJst(), 1);
  const m = await mockNotion(page, {
    t: { ticket: { ...ticketPart().ticket, due_on: addDays(todayJst(), 60), start_on: start } },
  });
  m.reply = () => err(422, "E-VAL-028", [{ field: "start_on", message: "開始は期限より前の日にしてください" }]);
  await openNotion(page, 1440);
  await pickNext15(page, "開始日");
  await expect(propValue(page, "開始日").locator(".k-err")).toHaveText(errorText("E-VAL-028").entry.message);
  await expect(propValue(page, "開始日")).toContainText(md(start));
});

test("K1455-UI-014 期限・開始日を変えられない人（can.due が偽）：期限の値のボタン「期限を変える」と開始日の日付の欄は出ず字だけ。押しても小窓は開かず口を呼ばない", async ({
  page,
}) => {
  const m = await mockNotion(page, {
    t: { can: { delegate: false, complete: false, progress: true, actual: true, due: false } },
  });
  await openNotion(page, 1440);
  await expect(propValue(page, "期限").getByRole("button", { name: "期限を変える", exact: true })).toHaveCount(0);
  await expect(propValue(page, "期限")).toContainText("12/01");
  await expect(propValue(page, "開始日").locator(".k-datefield-trigger")).toHaveCount(0);
  await propValue(page, "期限").click();
  await expect(page.getByRole("dialog", { name: "期限を変える", exact: true })).toHaveCount(0);
  expect(m.patches).toEqual([]);
});

test("K1455-UI-015 担当者：直に書き換える選ぶ欄は無い（combobox「担当者」が無い）。担当者本人には「担当者 高本（担当者を変える）」の入口があり、押すと段 9 の渡す小窓が開く。updateTicket に担当者を送らない", async ({
  page,
}) => {
  const m = await mockNotion(page, { t: { handover_kinds: ["pass"], assignee: { id: ME, display_name: "高本" } } });
  await openNotion(page, 1440);
  await expect(combo(page, "担当者")).toHaveCount(0);
  await propValue(page, "担当者").getByRole("button", { name: "担当者 高本（担当者を変える）" }).click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
  expect(m.patches.filter((b) => "assignee_member_id" in b)).toEqual([]);
});

test("K1455-UI-016 右の窓の中でも同じ欄で直せる：一覧から ① を開き、状態を作業中にすると updateTicket に { stage_key: doing } を 1 回", async ({
  page,
}) => {
  await mockList(page);
  const sent: unknown[] = [];
  // 一覧の道具の詳細の答えには段の鍵と can が無いので、この試験の詳細の口だけ答えを替える（後に付けた物が先に当たる）
  await page.route(/\/api\/v1\/tickets\/[^/?]+$/, async (route, req) => {
    const id = new URL(req.url()).pathname.split("/").pop() ?? "";
    if (req.method() === "PATCH") {
      sent.push(req.postDataJSON());
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(ok({}).body) });
    }
    if (req.method() !== "GET") return route.fallback();
    const t = ticketPart();
    const n = Number(id.slice(-12));
    const body = ok({
      ...t,
      ticket: { ...t.ticket, id, number: `EG-${100 + n}`, title: `チケット ${n}` },
      sections: [],
    }).body;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tickets?view=all&sort=-due_on");
  await page.getByRole("link", { name: "EG-101" }).first().click();
  await expectPeek(page, "side");
  const w = peek(page);
  await w
    .getByRole("region", { name: "属性" })
    .getByRole("button", { name: /^状態：/ })
    .click();
  await stageItem(page, "doing").click();
  await expect.poll(() => sent).toEqual([{ stage_key: "doing" }]);
});

test("K1455-UI-019 右の窓の中でも期限と優先度を直せる：一覧から ① を開き、属性の「期限を変える」を押すと今の小窓が開く。優先度は選ぶ欄（窓でもマスタを詳細と同時に読む・K-1427 の読みは詳細の入口で頁と窓の両方）", async ({
  page,
}) => {
  await mockList(page);
  await mockPriorities(page);
  // 一覧の道具の詳細の答えには can が無いので、この試験の詳細の口だけ答えを替える（後に付けた物が先に当たる）
  await page.route(/\/api\/v1\/tickets\/[^/?]+$/, async (route, req) => {
    if (req.method() !== "GET") return route.fallback();
    const id = new URL(req.url()).pathname.split("/").pop() ?? "";
    const t = ticketPart();
    const n = Number(id.slice(-12));
    const due = addDays(todayJst(), 3);
    const body = ok({
      ...t,
      ticket: { ...t.ticket, id, number: `EG-${100 + n}`, title: `チケット ${n}`, due_on: due },
      sections: [],
    }).body;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tickets?view=all&sort=-due_on");
  await page.getByRole("link", { name: "EG-101" }).first().click();
  await expectPeek(page, "side");
  const w = peek(page);
  await w.getByRole("region", { name: "属性" }).getByRole("button", { name: "期限を変える", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "期限を変える", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    w.getByRole("region", { name: "属性" }).getByRole("combobox", { name: "優先度", exact: true }),
  ).toBeVisible();
});
