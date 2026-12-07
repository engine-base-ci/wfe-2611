// K-1472「作る画面の頭の［下書き N］と下書きの一覧の小窓（開く・消す）」の画面の試験（実 Chrome・口は網の手前で差し替え・tests/k/create-mock.ts）。
//   決め（D-128.183・answer=f0f11d744245）：作る画面の頭に［下書き N］（N は本人の下書きの数）。押すと小窓に一覧（題名・書いた日時・［開く］［消す］）。
//   続きはここから開いたとき（/tickets?new=1&draft=<id>・K-1470）だけ出る。書きかけで［開く］なら K-1471 の確かめ。
//   正の絵：/dev/mock/v104-controls/create-drafts-open（D2 の下絵・写し .ticket-flow/out/v1.0.4/controls/shots/create-drafts-open-1440-light.png・-375-light.png）。
//   固定の待ちは使わない。行 ID は 11_tickets/K-1472.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { gate, loaded, mockCreate, openCreate } from "./create-mock";
import { matchMock } from "./stage2-match";

const D1 = "0193c5a0-0000-7000-8000-00000000e481";
const D2 = "0193c5a0-0000-7000-8000-00000000e482";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const P = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
/** 新しい順の 2 件（D1 が新しい）。一覧の口の答えは本物と同じく saved_at の新しい順 */
const ROWS = [
  {
    draft_id: D1,
    body: { title: "請求書を送る", body: { doc: P("本文 1"), edited: true, dismissed: true } },
    saved_at: "2026-12-02T01:42:00Z",
  },
  {
    draft_id: D2,
    body: { title: "", body: { doc: P("本文 2"), edited: true, dismissed: true } },
    saved_at: "2026-12-01T23:05:00Z",
  },
];
const head = (page: Page) => page.locator("header.k-page-head");
/** 頭の［下書き N］（data-part="drafts-open"・「下書きのまま閉じる」には当たらない） */
const draftsBtn = (page: Page) => head(page).locator("[data-part='drafts-open']");
const dlg = (page: Page) => page.getByRole("dialog", { name: "下書き", exact: true });
const rows = (page: Page) => dlg(page).getByRole("list", { name: "下書きの一覧" }).getByRole("listitem");
const titleBox = (page: Page) => page.getByRole("textbox", { name: "題名", exact: true });
const delConfirm = (page: Page) => page.getByRole("alertdialog", { name: "この下書きを消しますか" });
const discards = (m: { draftSaves: Record<string, unknown>[] }) => m.draftSaves.filter((b) => b["discard"] === true);

async function openWith(page: Page, drafts = ROWS, width = 1440) {
  const m = await mockCreate(page, { drafts: drafts.map((d) => ({ ...d })) });
  await openCreate(page, width);
  await loaded(page);
  return m;
}

test("K1472-UI-001 頭の［下書き N］：下書きが 2 件なら「下書き 2」（押せる）。押すと小窓「下書き」に新しい順の 2 行：題名（空なら「題名なし」）・書いた日時（日本時間の MM/DD HH:MM）・［開く］［消す］", async ({
  page,
}) => {
  await openWith(page);
  await expect(draftsBtn(page)).toHaveText("下書き 2");
  await draftsBtn(page).click();
  await expect(dlg(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText("請求書を送る");
  await expect(rows(page).nth(0)).toContainText("12/02 10:42");
  await expect(rows(page).nth(1)).toContainText("題名なし");
  await expect(rows(page).nth(1)).toContainText("12/02 08:05");
  for (const i of [0, 1]) {
    await expect(rows(page).nth(i).getByRole("button", { name: "開く", exact: true })).toBeVisible();
    await expect(rows(page).nth(i).getByRole("button", { name: "消す", exact: true })).toBeVisible();
  }
});

test("K1472-UI-002 下書きが 0 件：頭に「下書き 0」が押せない形（aria-disabled・灰）で出て、押しても小窓は開かない（隠さない）", async ({
  page,
}) => {
  await openWith(page, []);
  await expect(draftsBtn(page)).toHaveText("下書き 0");
  await expectDisabled(draftsBtn(page));
  await draftsBtn(page).click({ force: true });
  await expect(dlg(page)).toHaveCount(0);
});

test("K1472-UI-003 件数の読み込み：一覧の口の答えを止めている間も欄はすぐ出て、頭は「下書き」（数なし・押せない形）。答えが届くと「下書き 2」になり押せる", async ({
  page,
}) => {
  const slow = gate();
  await mockCreate(page, { drafts: ROWS.map((d) => ({ ...d })), holdDrafts: slow.wait });
  await openCreate(page);
  await loaded(page);
  await expect(titleBox(page)).toBeVisible();
  await expect(draftsBtn(page)).toHaveText("下書き");
  await expectDisabled(draftsBtn(page));
  slow.open();
  await expect(draftsBtn(page)).toHaveText("下書き 2");
  await expect(draftsBtn(page)).toBeEnabled();
});

test("K1472-UI-004 ［開く］（書きかけでない）：小窓が閉じ、道が /tickets?new=1&draft=<その id> になり、その下書きの題名と本文が欄に出る（K-1470 の下書きから開く形）", async ({
  page,
}) => {
  await openWith(page);
  await draftsBtn(page).click();
  await rows(page).nth(0).getByRole("button", { name: "開く", exact: true }).click();
  await expect(dlg(page)).toHaveCount(0);
  await expectArrived(page, new RegExp(`/tickets\\?new=1&draft=${D1}$`));
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("請求書を送る");
  await expect(page.getByRole("textbox", { name: "本文", exact: true })).toContainText("本文 1");
});

test("K1472-UI-005 ［開く］（書きかけ）：K-1471 の確かめの小窓（題「この頁から移りますか」）。［戻って書き続ける］なら書いたまま道もそのまま。［移る（書いた内容を捨てる）］ならその下書きを開く", async ({
  page,
}) => {
  await openWith(page);
  await titleBox(page).click();
  await titleBox(page).fill("書きかけ");
  await draftsBtn(page).click();
  await rows(page).nth(0).getByRole("button", { name: "開く", exact: true }).click();
  const leave = page.getByRole("alertdialog", { name: "この頁から移りますか" });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: "戻って書き続ける", exact: true }).click();
  await expectArrived(page, /\/tickets\?new=1$/);
  await expect(titleBox(page)).toHaveValue("書きかけ");
  await draftsBtn(page).click();
  await rows(page).nth(0).getByRole("button", { name: "開く", exact: true }).click();
  await leave.getByRole("button", { name: "移る（書いた内容を捨てる）", exact: true }).click();
  await expectArrived(page, new RegExp(`/tickets\\?new=1&draft=${D1}$`));
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("請求書を送る");
});

test("K1472-UI-006 ［消す］：確かめの小窓（題「この下書きを消しますか」・説明「消した下書きは元に戻せません」・［消す］）→ 残す口に { draft_id: その id, discard: true } を 1 回。行が消え、頭は「下書き 1」", async ({
  page,
}) => {
  const m = await openWith(page);
  await draftsBtn(page).click();
  await rows(page).nth(1).getByRole("button", { name: "消す", exact: true }).click();
  await expect(delConfirm(page)).toBeVisible();
  await expect(delConfirm(page)).toContainText("消した下書きは元に戻せません");
  await delConfirm(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect.poll(() => discards(m).map((b) => b["draft_id"])).toEqual([D2]);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).nth(0)).toContainText("請求書を送る");
  await expect(draftsBtn(page)).toHaveText("下書き 1");
});

test("K1472-UI-007 ［消す］をやめる（確かめの小窓の［やめる］・Esc）：残す口は呼ばず、行も件数もそのまま", async ({
  page,
}) => {
  const m = await openWith(page);
  await draftsBtn(page).click();
  await rows(page).nth(0).getByRole("button", { name: "消す", exact: true }).click();
  await delConfirm(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(delConfirm(page)).toHaveCount(0);
  await rows(page).nth(0).getByRole("button", { name: "消す", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(delConfirm(page)).toHaveCount(0);
  expect(discards(m)).toEqual([]);
  await expect(rows(page)).toHaveCount(2);
});

test("K1472-UI-008 ［消す］が失敗（500・通信の失敗）：小窓の中に role=alert「下書きを消せませんでした。もう一度押してください」・行と件数はそのまま。直って押し直すと消える", async ({
  page,
}) => {
  const m = await openWith(page);
  let how: "500" | "network" | null = "500";
  let posts = 0;
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts += 1;
    if (how === "network") return route.abort("failed");
    if (how === "500")
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "x" }) });
    return route.fallback();
  });
  await draftsBtn(page).click();
  for (const [i, h] of (["500", "network"] as const).entries()) {
    how = h;
    await rows(page).nth(0).getByRole("button", { name: "消す", exact: true }).click();
    await delConfirm(page).getByRole("button", { name: "消す", exact: true }).click();
    await expect.poll(() => posts, h).toBe(i + 1);
    await expect(dlg(page).getByRole("alert"), h).toHaveText("下書きを消せませんでした。もう一度押してください");
    await expect(rows(page), h).toHaveCount(2);
    await expect(draftsBtn(page), h).toHaveText("下書き 2");
  }
  how = null;
  await rows(page).nth(0).getByRole("button", { name: "消す", exact: true }).click();
  await delConfirm(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect.poll(() => discards(m).map((b) => b["draft_id"])).toEqual([D1]);
  await expect(rows(page)).toHaveCount(1);
  await expect(dlg(page).getByRole("alert")).toHaveCount(0);
});

test("K1472-UI-009 ［消す］の二度押し：確かめの［消す］を続けて 2 回押しても、残す口は 1 本", async ({ page }) => {
  const m = await openWith(page);
  const hold = gate();
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, async (route) => {
    if (route.request().method() === "POST") await hold.wait;
    await route.fallback();
  });
  await draftsBtn(page).click();
  await rows(page).nth(0).getByRole("button", { name: "消す", exact: true }).click();
  await delConfirm(page).getByRole("button", { name: "消す", exact: true }).dblclick();
  hold.open();
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(() => discards(m).length).toBe(1);
});

test("K1472-UI-010 いま開いている下書きを消す：下書きから開いた面で、その下書きを［消す］→ 欄の中身はそのまま。その後に直して「下書きのまま閉じる」と、消した id でなく新しい id で残す（消した下書きが生き返らない）。閉じた道に draft は残らず（/tickets）、左のメニューの［チケットを作る］は空の作る面（/tickets?new=1・題名が空・「下書き 2」＝新しい id の 1 件と D2）", async ({
  page,
}) => {
  const m = await mockCreate(page, { drafts: ROWS.map((d) => ({ ...d })) });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/tickets?new=1&draft=${D1}`);
  await loaded(page);
  await draftsBtn(page).click();
  await rows(page).nth(0).getByRole("button", { name: "消す", exact: true }).click();
  await delConfirm(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(titleBox(page)).toHaveValue("請求書を送る");
  await titleBox(page).fill("消した後に直した");
  await page.getByRole("button", { name: "下書きのまま閉じる", exact: true }).click();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => String(m.draftSaves.filter((b) => !b["discard"]).at(-1)?.["draft_id"])).toMatch(UUID);
  expect(m.draftSaves.filter((b) => !b["discard"]).map((b) => b["draft_id"])).not.toContain(D1);
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る" })
    .click();
  await expectArrived(page, /\/tickets\?new=1$/);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  await expect(draftsBtn(page)).toHaveText("下書き 2");
});

test("K1472-UI-011 一覧の口が読めない（500）：頭は「下書き」（数なし・押せる）。押すと小窓に「下書きを読み込めませんでした」と［もう一度］。［もう一度］で読めたら行が出て頭は「下書き 2」", async ({
  page,
}) => {
  await mockCreate(page, { drafts: ROWS.map((d) => ({ ...d })) });
  let fail = true;
  let gets = 0;
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    gets += 1;
    if (!fail) return route.fallback();
    return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "x" }) });
  });
  await openCreate(page);
  await loaded(page);
  await expect.poll(() => gets).toBe(1);
  await expect(draftsBtn(page)).toHaveText("下書き");
  await expect(draftsBtn(page)).toBeEnabled();
  await draftsBtn(page).click();
  await expect(dlg(page)).toContainText("下書きを読み込めませんでした");
  fail = false;
  await dlg(page).getByRole("button", { name: "もう一度", exact: true }).click();
  await expect.poll(() => gets).toBe(2);
  await expect(rows(page)).toHaveCount(2);
  await expect(draftsBtn(page)).toHaveText("下書き 2");
});

test("K1472-UI-012 閉じて残した後に開き直すと件数が増える：0 件 → 書いて「下書きのまま閉じる」→ 左のメニューの［チケットを作る］で開き直すと「下書き 1」・行に書いた題名", async ({
  page,
}) => {
  await openWith(page, []);
  await expect(draftsBtn(page)).toHaveText("下書き 0");
  await titleBox(page).fill("閉じて残した題名");
  await page.getByRole("button", { name: "下書きのまま閉じる", exact: true }).click();
  await expectArrived(page, /\/tickets$/);
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る" })
    .click();
  await loaded(page);
  await expect(draftsBtn(page)).toHaveText("下書き 1");
  await draftsBtn(page).click();
  await expect(rows(page).nth(0)).toContainText("閉じて残した題名");
});

test("K1472-UI-013 キーボード：作り方の「過去のチケットから複製」から Tab 1 回で［下書き 2］に届き Enter で小窓が開き、焦点は小窓の中。Esc で閉じて焦点は［下書き 2］に戻る", async ({
  page,
}) => {
  await openWith(page);
  await page.locator(".k-create-how").getByRole("button", { name: "過去のチケットから複製", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(draftsBtn(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dlg(page)).toBeVisible();
  expect(await dlg(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dlg(page)).toHaveCount(0);
  await expect(draftsBtn(page)).toBeFocused();
});

test("K1472-UI-014 幅 375・768・1440：頭の［下書き N］が見えて押せ、小窓を開いても横溢れ 0・小窓は画面の中・幅 375 で行の［開く］［消す］が画面の中に収まる（高さは下絵どおりの sm・UI-015 が下絵と比べる）", async ({
  page,
}) => {
  await openWith(page, ROWS, 375);
  for (const w of [375, 768, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    await expect(draftsBtn(page), `幅 ${w}`).toBeVisible();
    await draftsBtn(page).click();
    await expect(dlg(page)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      `幅 ${w}`,
    ).toBe(0);
    const box = await dlg(page).boundingBox();
    expect(box!.x + box!.width, `幅 ${w}`).toBeLessThanOrEqual(w);
    if (w === 375)
      for (const n of ["開く", "消す"]) {
        const bb = (await rows(page).nth(0).getByRole("button", { name: n, exact: true }).boundingBox())!;
        expect(bb.x, n).toBeGreaterThanOrEqual(0);
        expect(bb.x + bb.width, n).toBeLessThanOrEqual(375);
      }
    await page.keyboard.press("Escape");
    await expect(dlg(page)).toHaveCount(0);
  }
});

const DRAFTS_PAIRS: FidelityPair[] = [
  {
    name: "head-btn",
    role: "head-btn",
    canvas: "header.k-page-head [data-part='drafts-open']",
    app: "header.k-page-head [data-part='drafts-open']",
    props: ["height", "font-size", "color", "background-color", "texts"],
  },
  {
    name: "dialog",
    role: "dialog",
    canvas: ".k-dialog",
    app: ".k-dialog",
    props: ["width", "x", "y", "background-color", "border-top-left-radius"],
  },
  {
    name: "title",
    role: "title",
    canvas: ".k-dialog .k-dialog-title",
    app: ".k-dialog .k-dialog-title",
    props: ["font-size", "font-weight", "color", "texts"],
  },
  {
    name: "row",
    role: "row",
    canvas: ".k-dialog [aria-label='下書きの一覧'] li",
    app: ".k-dialog [aria-label='下書きの一覧'] li",
    props: ["height", "font-size", "color", "texts"],
  },
  {
    name: "row-btn",
    role: "row-btn",
    canvas: ".k-dialog [aria-label='下書きの一覧'] li button",
    app: ".k-dialog [aria-label='下書きの一覧'] li button",
    props: ["height", "font-size", "color", "background-color", "texts"],
  },
];
for (const w of [375, 1440] as const)
  test(`K1472-UI-015 下絵との突き合わせ（幅 ${w}）：頭の［下書き N］・小窓・題・行・行のボタンの値が下絵 /dev/mock/v104-controls/create-drafts-open と同じ（写し create-drafts-open-${w}-light.png）`, async ({
    browser,
  }) => {
    const { rows: got, bad } = await matchMock(
      browser,
      "create-drafts-open",
      w,
      async (page) => {
        await openWith(page, ROWS, w);
        await draftsBtn(page).click();
        await expect(dlg(page)).toBeVisible();
      },
      { base: "/dev/mock/v104-controls", pairs: DRAFTS_PAIRS, blur: true },
    );
    expect(got.length, `幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
    expect(bad, bad.join("\n")).toEqual([]);
  });

test("K1472-UI-016 ［消す］でログインが切れていた（残す口が 401）：確かめの小窓は閉じ、入り直しへ（/login?next=）。行は消さない", async ({
  page,
}) => {
  const m = await openWith(page);
  await draftsBtn(page).click();
  m.draftSaveStatus = 401;
  await rows(page).nth(0).getByRole("button", { name: "消す", exact: true }).click();
  await delConfirm(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect.poll(() => m.draftSaves.length).toBe(1);
  await expectArrived(page, /\/login\?next=/);
});

test("K1472-UI-017 消した後に別の下書きを［開く］：作る面を作り直しても、消した下書きは一覧に戻らない（作り直すときは一覧の口を読み直す）。頭は「下書き 1」", async ({
  page,
}) => {
  const m = await openWith(page);
  await draftsBtn(page).click();
  await rows(page).nth(1).getByRole("button", { name: "消す", exact: true }).click();
  await delConfirm(page).getByRole("button", { name: "消す", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  const before = m.draftGets;
  await rows(page).nth(0).getByRole("button", { name: "開く", exact: true }).click();
  await expectArrived(page, new RegExp(`/tickets\\?new=1&draft=${D1}$`));
  await loaded(page);
  await expect.poll(() => m.draftGets).toBeGreaterThan(before);
  await expect(draftsBtn(page)).toHaveText("下書き 1");
  await draftsBtn(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).nth(0)).toContainText("請求書を送る");
});

test("K1472-UI-018 いま開いている下書きの行：［開く］は押せない形（aria-disabled）で、押しても移らず小窓も閉じない。ほかの行の［開く］は押せる", async ({
  page,
}) => {
  await mockCreate(page, { drafts: ROWS.map((d) => ({ ...d })) });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/tickets?new=1&draft=${D1}`);
  await loaded(page);
  await draftsBtn(page).click();
  const own = rows(page).nth(0).getByRole("button", { name: "開く", exact: true });
  await expectDisabled(own);
  await own.click({ force: true });
  await expect(dlg(page)).toBeVisible();
  await expectArrived(page, new RegExp(`/tickets\\?new=1&draft=${D1}$`));
  await expect(rows(page).nth(1).getByRole("button", { name: "開く", exact: true })).toBeEnabled();
});
