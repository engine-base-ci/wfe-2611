// K-1402「外枠をすぐ出す：答えを一度も持っていないときは会社名と項目の場所に棒（Shell の pending）、一度読んだらこの PC に残した表示の値で描く」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-loading-first。口は list-mock.ts（外枠の口 getShell を含む）が網の手前で差し替え、getShell だけここで止める。
//   行 ID は 11_tickets/K-1402.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { WS, items, mockList, ok, open } from "./list-mock";

const KEY = "kaname.shell-view";
const nav = (page: Page) => page.getByRole("navigation", { name: "メニュー", exact: true });
const company = (page: Page) => page.locator(".k-ws-name-t");
const roleItems = (page: Page) => nav(page).locator(".k-nav-item:not(:has(.k-group-mark))");

/** getShell の答えを止める（開けると list-mock の答えに渡す・status を渡すとその答え） */
async function holdShell(page: Page): Promise<(status?: number) => void> {
  let go!: (s?: number) => void;
  const gate = new Promise<number | undefined>((r) => (go = r));
  await page.route(/\/api\/v1\/shell$/, async (route) => {
    const s = await gate;
    if (s === undefined) return route.fallback();
    return route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify({ code: "INTERNAL" }) });
  });
  return (s) => go(s);
}
const keys = (page: Page) => page.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)), KEY);

test("K1402-UI-001 初めて（この PC に値が無い）で外枠の答えを待つ間：会社名の所と左のメニューの項目の所に棒（.k-nav-skel 5 つ以上）・役の項目は 0・外枠（.k-shell）は出る。答えが来たら会社名と項目に替わり棒は消える", async ({
  page,
}) => {
  await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  const release = await holdShell(page);
  await open(page);
  await expect(page.locator(".k-shell")).toBeVisible();
  await expect(company(page).locator(".k-skel-bar")).toBeVisible();
  expect(await nav(page).locator(".k-nav-skel").count()).toBeGreaterThanOrEqual(5);
  await expect(roleItems(page)).toHaveCount(0);
  release();
  await expect(company(page)).toHaveText("ENGINE BASE");
  await expect(nav(page).locator(".k-nav-skel")).toHaveCount(0);
  await expect(roleItems(page).first()).toBeVisible();
});

test("K1402-UI-002 一度読んだ後：この PC に kaname.shell-view（今のワークスペースの id）と kaname.shell-view.<id> の 2 つだけ。値は会社名・名前・役・グループで、数・メールは無い", async ({
  page,
}) => {
  await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  await open(page);
  await expect(company(page)).toHaveText("ENGINE BASE");
  await expect.poll(() => keys(page)).toEqual(expect.arrayContaining([KEY, `${KEY}.${WS}`]));
  expect((await keys(page)).length).toBe(2);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(WS);
  const raw = (await page.evaluate((k) => localStorage.getItem(k), `${KEY}.${WS}`))!;
  expect(raw).toContain("ENGINE BASE");
  expect(raw).toContain("営業");
  for (const k of ["approvals_waiting", "notifications_unread", "open_count", "saved_views", "service_status", "email"])
    expect(raw, k).not.toContain(k);
});

test("K1402-UI-003 再読み込みで外枠の答えを待つ間：残した値で会社名・役の項目・グループをすぐ出す（棒は出さない）。承認待ちの数と作るボタンは答えが来てから", async ({
  page,
}) => {
  const m = await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  m.approvals = [{ id: "a1" }];
  await open(page);
  await expect(company(page)).toHaveText("ENGINE BASE");
  await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
  const release = await holdShell(page);
  await page.reload();
  await expect(company(page)).toHaveText("ENGINE BASE");
  await expect(nav(page).locator(".k-nav-skel")).toHaveCount(0);
  await expect(roleItems(page).first()).toBeVisible();
  await expect(nav(page).getByText("営業", { exact: true })).toBeVisible();
  await expect(nav(page).locator(".k-nav-badge")).toHaveCount(0);
  await expect(nav(page).getByText("チケットを作る", { exact: true })).toHaveCount(0);
  release();
  await expect(nav(page).getByText("チケットを作る", { exact: true }).first()).toBeVisible();
  await expect(nav(page).locator(".k-nav-badge").first()).toHaveText("1");
});

test("K1402-UI-004 別のタブで開く（同じ PC・同じログイン）：外枠の答えを待つ間も、残した値ですぐ会社名を出す", async ({
  page,
  context,
}) => {
  await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  await open(page);
  await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
  const tab = await context.newPage();
  await mockList(tab, { list: () => ok(items(1), { next_cursor: null }) });
  await holdShell(tab);
  await open(tab);
  await expect(company(tab)).toHaveText("ENGINE BASE");
  await expect(tab.locator(".k-nav-skel")).toHaveCount(0);
});

test("K1402-UI-005 ログインが切れた（一覧の口が 401）：この PC の kaname.shell-view の値を全部消して入り直しへ", async ({
  page,
}) => {
  let expired = false;
  await mockList(page, {
    list: () => (expired ? { status: 401, body: { code: "UNAUTHENTICATED" } } : ok(items(1), { next_cursor: null })),
  });
  await open(page);
  await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
  expired = true;
  await page.reload();
  await page.waitForURL(/\/login/);
  await expect.poll(() => keys(page)).toEqual([]);
});

test("K1402-UI-006 残した値があっても外枠の口が 500：答えの無い外枠の今の決め（役の項目・会社名を出さない）に戻る。外枠は出たまま", async ({
  page,
}) => {
  await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  await open(page);
  await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
  const release = await holdShell(page);
  await page.reload();
  await expect(company(page)).toHaveText("ENGINE BASE");
  release(500);
  await expect(roleItems(page)).toHaveCount(0);
  await expect(company(page)).toHaveText("");
  await expect(page.locator(".k-shell")).toBeVisible();
});
