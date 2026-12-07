// K-1473「作る画面のログイン切れの字」の画面の試験（実 Chrome・口は網の手前で差し替え・tests/k/create-mock.ts）。
//   決め（D-128.184 の ⑦・answer=202d095f085f）：作る画面でログインが切れたら「ログインが切れました。入り直してください。書いていた内容は残っていません」
//   （正本 E-PAGE-009）。作る画面の外のログイン切れは今の E-PAGE-005 のまま。
//   ログインが切れると、画面は入り直しの頁へ移す（lib/api/query.tsx の router.replace）。その間に作る画面が出す字を見るため、
//   入り直しの頁の読み込み（/login の RSC と HTML）を試験が止めておき、字を確かめてから開ける（固定の待ちは使わない）。
//   行 ID は 11_tickets/K-1473.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { fillRequired, gate, loaded, mockCreate, openCreate } from "./create-mock";
import { msgOf } from "./due-create-mock";

const TEXT = "ログインが切れました。入り直してください。書いていた内容は残っていません";
const OLD = "書きかけのものはこの PC に残っています";
const UNAUTH = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };

/** 入り直しの頁（/login）の読み込みを止める。返した関数で開ける */
async function holdLogin(page: Page): Promise<() => void> {
  const g = gate();
  await page.route(/\/login(\?|$)/, async (route) => {
    await g.wait;
    await route.fallback();
  });
  return g.open;
}
const main = (page: Page) => page.locator("#k-main");

test("K1473-UI-001 正本の字：E-PAGE-009 の文が決めの字（「ログインが切れました。入り直してください。書いていた内容は残っていません」）で、作る画面の外の E-PAGE-005 の文は今のまま（「書きかけのものはこの PC に残っています」を含む）", async () => {
  expect(msgOf("E-PAGE-009")).toBe(TEXT);
  expect(msgOf("E-PAGE-005")).toContain(OLD);
});

test("K1473-UI-002 「作る」でログインが切れた（作る口が 401）：作る画面に E-PAGE-009 の字と［入り直す］が出て、E-PAGE-005 の「書きかけのものはこの PC に残っています」は出ない。入り直しの頁が読めたら /login?next=%2Ftickets%3Fnew%3D1 へ移る", async ({
  page,
}) => {
  const m = await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  const open = await holdLogin(page);
  m.createReplies.push(UNAUTH);
  await fillRequired(page, "切れる前の題名");
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expect(main(page).getByText(TEXT)).toBeVisible();
  await expect(
    main(page)
      .getByRole("link", { name: "入り直す" })
      .or(main(page).getByRole("button", { name: "入り直す" })),
  ).toBeVisible();
  await expect(page.getByText(OLD)).toHaveCount(0);
  open();
  await expectArrived(page, /\/login\?next=%2Ftickets%3Fnew%3D1$/);
});

test("K1473-UI-003 「下書きのまま閉じる」でログインが切れた（残す口が 401）：作る画面に E-PAGE-009 の字。E-PAGE-005 の字は出ない", async ({
  page,
}) => {
  const m = await mockCreate(page, { draftSaveStatus: 401 });
  await openCreate(page);
  await loaded(page);
  const open = await holdLogin(page);
  await page.getByRole("textbox", { name: "題名", exact: true }).fill("切れる前の題名");
  await page.getByRole("button", { name: "下書きのまま閉じる", exact: true }).click();
  await expect.poll(() => m.draftSaves.length).toBe(1);
  await expect(main(page).getByText(TEXT)).toBeVisible();
  await expect(page.getByText(OLD)).toHaveCount(0);
  open();
  await expectArrived(page, /\/login\?next=/);
});

test("K1473-UI-004 作る画面を開くときにログインが切れていた（本人の口 /api/auth-ext/me が 401）：作る画面の読み込みの所に E-PAGE-009 の字。E-PAGE-005 の字も、読み込めなかった E-PAGE-007 の字も出ない", async ({
  page,
}) => {
  await mockCreate(page);
  const open = await holdLogin(page);
  await page.route(/\/api\/auth-ext\/me$/, (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify(UNAUTH.body) }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tickets?new=1");
  await expect(main(page).getByText(TEXT)).toBeVisible();
  await expect(page.getByText(OLD)).toHaveCount(0);
  await expect(page.getByText(msgOf("E-PAGE-007").split("。")[0]!)).toHaveCount(0);
  open();
});

for (const width of [375, 768, 1440]) {
  test(`K1473-UI-006 幅 ${width}：作る画面を開くときにログインが切れていた（本人の口が 401）とき、E-PAGE-009 の字が出た作る画面の横の溢れ（document.documentElement.scrollWidth − clientWidth）が 0`, async ({
    page,
  }) => {
    await mockCreate(page);
    const open = await holdLogin(page);
    await page.route(/\/api\/auth-ext\/me$/, (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify(UNAUTH.body) }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tickets?new=1");
    await expect(main(page).getByText(TEXT)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    open();
  });
}

test("K1473-UI-005 一覧の頁から作る画面を開くときに、本人の答えは前に読んであり（口を呼ばない）、種別の口（/api/v1/ticket_kinds）と人の口（/api/v1/members）だけが 401：作る画面に E-PAGE-009 の字。E-PAGE-005・E-PAGE-007 の字は出ない", async ({
  page,
}) => {
  await mockCreate(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  // 本人の答えが読めた（200）のを待ってから 401 を置く（見えた物から裏の終わりを推さない）
  const meRead = page.waitForResponse((r) => /\/api\/auth-ext\/me$/.test(r.url()) && r.status() === 200);
  await page.goto("/tickets");
  await meRead;
  await expect(page.getByRole("navigation", { name: "メニュー", exact: true })).toBeVisible();
  const open = await holdLogin(page);
  await page.route(/\/api\/v1\/(ticket_kinds|members)(\?|$)/, (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify(UNAUTH.body) }),
  );
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る" })
    .click();
  await expect(main(page).getByText(TEXT)).toBeVisible();
  await expect(page.getByText(OLD)).toHaveCount(0);
  await expect(page.getByText(msgOf("E-PAGE-007").split("。")[0]!)).toHaveCount(0);
  open();
});
