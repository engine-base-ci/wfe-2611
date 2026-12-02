// v1.0.4 K-1443（R4）「作る面の開始日・期限を共通の日付の欄 DateField にする」の画面の試験（実 Chrome・実装より先に積む）。決め D-128.192。
//   正の絵は /dev/mock/v104-controls/create-start-open・create-due-open（写し .ticket-flow/out/v1.0.4/controls/shots/create-*-open*）。
//   下絵の今日は 2026-12-02（水）。本番の作る面も時計を 2026-12-02 の日本時間の昼に止めて開く（page.clock.setFixedTime・今日の決めは作る面の todayJst）。
//   口は create-mock.ts の mockCreate と v104-create-kit.ts の下絵の選択肢で網の手前で差し替える。作り物の口の記録は expect.poll で待つ。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { kPick } from "../_lib/kselect";
import { draftRow, form, mockCreate, openDraft, type Reply } from "./create-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { CREATE_PAIRS, dateBox, datePop, openV104Create, pick, pickDay, useV104Choices } from "./v104-create-kit";

const HERE = dirname(fileURLToPath(import.meta.url));
const F4 = join(HERE, "../../features/F4");
const D1 = "0193c5a0-0000-7000-8000-00000000e443";
/** 2026-12-02（水）12:00 の日本時間 */
const NOON_JST = new Date("2026-12-02T03:00:00Z");
const make = (page: Page) => page.getByRole("button", { name: "作る", exact: true });
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const errOf = (page: Page, name: string) =>
  form(page)
    .locator(".k-datefield")
    .filter({ has: page.locator(`#${name}-label`) })
    .locator(".k-err");

async function openAtNoon(page: Page, width = 1440, o: Parameters<typeof openV104Create>[2] = {}) {
  await page.clock.setFixedTime(NOON_JST);
  return openV104Create(page, width, o);
}
async function fillOthers(page: Page): Promise<void> {
  await form(page).getByRole("textbox", { name: "題名", exact: true }).fill("請求書を送る");
  await kPick(page, pick(page, "担当者"), /高本 聖斗/);
}

for (const [id, field] of [
  ["create-start-open", "start_on"],
  ["create-due-open", "due_on"],
] as const) {
  for (const w of MATCH_WIDTHS) {
    test(`K1443-UI-001 ${id} 幅 ${w}：開始日 12/02・期限 12/04 の作る面で日付の欄を開いた形（引き金・小窓の幅と地・頭・早見 6 つ・日の升・選んだ丸・間の帯・月・足）が下絵と同じ（matchMock の bad が 0）`, async ({
      browser,
    }) => {
      const { bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await openAtNoon(page, w);
          await kPick(page, pick(page, "担当者"), /高本 聖斗/);
          await pickDay(page, "start_on", "2026-12-02");
          await pickDay(page, "due_on", "2026-12-04");
          await page.evaluate(() => window.scrollTo(0, 0));
          await dateBox(page, field).click();
          await expect(datePop(page)).toBeVisible();
        },
        // 位置は比べない（作る面の上の段の並びが下絵と違う・v104-create-kit.ts）
        { pairs: CREATE_PAIRS, base: "/dev/mock/v104-controls", blur: false },
      );
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

test("K1443-UI-002 開始日と期限を日付の欄で決めて作る：開始日は早見「今日」・期限は格子の 12/04 を 1 回ずつ押す → 欄の字は「12/02（水）」「12/04（金）」、作る口の体は start_on 2026-12-02・due_on 2026-12-04", async ({
  page,
}) => {
  const m = await openAtNoon(page);
  await fillOthers(page);
  await dateBox(page, "start_on").click();
  await datePop(page)
    .getByRole("group", { name: "すぐ決める" })
    .getByRole("button", { name: /^今日 / })
    .click();
  await expect(datePop(page)).toBeHidden();
  await pickDay(page, "due_on", "2026-12-04");
  await expect(dateBox(page, "start_on")).toContainText("12/02（水）");
  await expect(dateBox(page, "due_on")).toContainText("12/04（金）");
  await make(page).click();
  await expect.poll(() => [m.creates[0]?.start_on, m.creates[0]?.due_on]).toEqual(["2026-12-02", "2026-12-04"]);
});

test("K1443-UI-003 期限は今日より前を選べない：期限の小窓で 12月1日（火）は aria-disabled・押しても欄は空のまま。開始日の小窓では選べる", async ({
  page,
}) => {
  await openAtNoon(page);
  await dateBox(page, "due_on").click();
  const past = datePop(page).getByRole("button", { name: "12月1日（火）", exact: true });
  await expect(past).toHaveAttribute("aria-disabled", "true");
  await past.click({ force: true });
  await expect(datePop(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dateBox(page, "due_on")).toContainText("日付を選ぶ");
  await pickDay(page, "start_on", "2026-12-01");
  await expect(dateBox(page, "start_on")).toContainText("12/01（火）");
});

test("K1443-UI-004 開始日の「日付をなくす」：開始日を 12/03 に決めた後になくして作ると、作る口の体に start_on が無い。期限の小窓に「日付をなくす」は無い", async ({
  page,
}) => {
  const m = await openAtNoon(page);
  await fillOthers(page);
  await pickDay(page, "start_on", "2026-12-03");
  await dateBox(page, "start_on").click();
  await datePop(page).getByRole("button", { name: "日付をなくす", exact: true }).click();
  await expect(datePop(page)).toBeHidden();
  await expect(dateBox(page, "start_on")).toContainText("日付を選ぶ");
  await dateBox(page, "due_on").click();
  await expect(datePop(page).getByRole("button", { name: "日付をなくす", exact: true })).toHaveCount(0);
  await datePop(page).getByRole("button", { name: "12月4日（金）", exact: true }).click();
  await make(page).click();
  await expect.poll(() => m.creates[0]?.due_on).toBe("2026-12-04");
  // 作る口の体が届いてから鍵を見る（届く前は null）
  await expect.poll(() => (m.creates[0] ? Object.keys(m.creates[0]).includes("start_on") : null)).toBe(false);
});

test("K1443-UI-005 開始日と期限は 1 つの範囲：開始日 12/03・期限 12/08 のとき、期限の小窓に間の帯（12/04〜12/07）・開始日の輪（12/03）、開始日の小窓に期限の丸の外の印（12/08 が data-other）と足の「期限 12/08（火）」", async ({
  page,
}) => {
  await openAtNoon(page);
  await pickDay(page, "start_on", "2026-12-03");
  await pickDay(page, "due_on", "2026-12-08");
  await dateBox(page, "due_on").click();
  const range = await datePop(page)
    .locator(".k-datefield-day[data-range]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(range).toEqual(["12月4日（金）", "12月5日（土）", "12月6日（日）", "12月7日（月）"]);
  await expect(datePop(page).getByRole("button", { name: "12月3日（木）", exact: true })).toHaveAttribute(
    "data-other",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(datePop(page)).toBeHidden();
  await dateBox(page, "start_on").click();
  await expect(datePop(page).getByRole("button", { name: "12月8日（火）", exact: true })).toHaveAttribute(
    "data-other",
    "true",
  );
  await expect(datePop(page).locator(".k-datefield-other")).toHaveText("期限 12/08（火）");
});

test("K1443-UI-006 期限が空のまま「作る」：期限の欄の下に「期限を入れてください」・欄は data-invalid・焦点は期限の引き金。作る口は呼ばない。期限を決めると誤りが消える", async ({
  page,
}) => {
  const m = await openAtNoon(page);
  await fillOthers(page);
  await make(page).click();
  await expect(errOf(page, "due_on")).toHaveText("期限を入れてください");
  await expect(dateBox(page, "due_on")).toBeFocused();
  expect(m.creates).toHaveLength(0);
  await pickDay(page, "due_on", "2026-12-04");
  await expect(errOf(page, "due_on")).toHaveCount(0);
});

test("K1443-UI-007 開始日が期限より後：開始日 12/10・期限 12/04 で「作る」→ 開始日の欄の下に「開始は期限より前の日にしてください」・焦点は開始日の引き金・作る口は呼ばない", async ({
  page,
}) => {
  const m = await openAtNoon(page);
  await fillOthers(page);
  await pickDay(page, "start_on", "2026-12-10");
  await pickDay(page, "due_on", "2026-12-04");
  await make(page).click();
  await expect(errOf(page, "start_on")).toHaveText("開始は期限より前の日にしてください");
  await expect(dateBox(page, "start_on")).toBeFocused();
  expect(m.creates).toHaveLength(0);
});

test("K1443-UI-008 下書きに残った過去の期限（11/30）：欄の字は「11/30（月）」。「作る」で期限の欄の下に正本 E-VAL-012 の文「期限は今日か、それより後の日にしてください」・作る口は呼ばない。小窓を開くと 11/30 の月は出るが、選び直せるのは今日から", async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON_JST);
  const m = await mockCreate(page, {
    drafts: [
      draftRow(D1, {
        title: "請求書を送る",
        priority: "mid",
        due_on: "2026-11-30",
        notify_member_ids: [],
        fields: {},
        specs: [],
      }),
    ],
  });
  await useV104Choices(page);
  await openDraft(page, D1);
  await expect(dateBox(page, "due_on")).toContainText("11/30（月）");
  await kPick(page, pick(page, "担当者"), /高本 聖斗/);
  await make(page).click();
  await expect(errOf(page, "due_on")).toHaveText("期限は今日か、それより後の日にしてください");
  expect(m.creates).toHaveLength(0);
  await dateBox(page, "due_on").click();
  await expect(datePop(page).locator(".k-datefield-month [aria-live]")).toHaveText("2026年 11月");
  await expect(datePop(page).getByRole("button", { name: "11月30日（月）", exact: true })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("K1443-UI-009 作る口が 409 E-VAL-012（期限が過去）を返す：期限の欄の下に正本 E-VAL-012 の文「期限は今日か、それより後の日にしてください」が出て、書いたものは残る", async ({
  page,
}) => {
  const reply: Reply = { status: 409, body: { error: "conflict", code: "E-VAL-012" } };
  const m = await openAtNoon(page, 1440, { createReplies: [reply] });
  await fillOthers(page);
  await pickDay(page, "due_on", "2026-12-04");
  await make(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expect(errOf(page, "due_on")).toHaveText("期限は今日か、それより後の日にしてください");
  await expect(form(page).getByRole("textbox", { name: "題名", exact: true })).toHaveValue("請求書を送る");
});

test("K1443-UI-010 前の形が残っていない：作る面に素の日付の欄（input[type=date]）・「期限の早見」・小窓「期限を決める」が無い", async ({
  page,
}) => {
  await openAtNoon(page);
  await expect(form(page).locator('input[type="date"]')).toHaveCount(0);
  await expect(form(page).getByRole("button", { name: "期限の早見", exact: true })).toHaveCount(0);
  await dateBox(page, "due_on").click();
  await expect(page.getByRole("dialog", { name: "期限を決める", exact: true })).toHaveCount(0);
});

for (const w of [375, 768, 1440]) {
  test(`K1443-UI-011 幅 ${w}：作る面の開始日・期限の小窓を開いても頁が横にはみ出さない（scrollWidth − clientWidth が 0）`, async ({
    page,
  }) => {
    await openAtNoon(page, w);
    for (const name of ["start_on", "due_on"]) {
      await dateBox(page, name).click();
      await expect(datePop(page)).toBeVisible();
      expect(await overflowX(page), name).toBe(0);
      await page.keyboard.press("Escape");
      await expect(datePop(page)).toBeHidden();
    }
  });
}

test('K1443-MK-001 作る面のコード：create-ticket.tsx と items-table.tsx に type="date" と DueSlot が無く DateField を使う。作る面だけが使っていた期限の欄（due/due-field.tsx・due/create-slot.tsx）は消えている（期限の小窓 due/views.tsx は複製と下絵が使うので残る）', async () => {
  for (const f of ["create-ticket/create-ticket.tsx", "items/items-table.tsx"]) {
    const src = readFileSync(join(F4, f), "utf8");
    expect(src, f).not.toContain('type="date"');
    expect(src, f).not.toMatch(/\bDueSlot\b/);
    expect(src, f).toMatch(/<DateField\b/);
  }
  expect(existsSync(join(F4, "due/due-field.tsx"))).toBe(false);
  expect(existsSync(join(F4, "due/create-slot.tsx"))).toBe(false);
  expect(existsSync(join(F4, "due/views.tsx"))).toBe(true);
});
