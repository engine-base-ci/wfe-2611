// K-1402「外枠をすぐ出す：答えを一度も持っていないときは会社名と項目の場所に棒（Shell の pending）、一度読んだらこの PC に残した表示の値で描く」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-loading-first。口は list-mock.ts（外枠の口 getShell を含む）が網の手前で差し替え、getShell だけここで止める。
//   行 ID は 11_tickets/K-1402.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { WS, items, mockList, ok, open } from "./list-mock";
import { shellReply, type ShellOpts } from "./shell-answer";

const KEY = "kaname.shell-view";
const SHELL_RE = /\/api\/v1\/shell$/;
const nav = (page: Page) => page.getByRole("navigation", { name: "メニュー", exact: true });
const company = (page: Page) => page.locator(".k-ws-name-t");
const roleItems = (page: Page) => nav(page).locator(".k-nav-item:not(:has(.k-group-mark))");

/** getShell の答えを止める（開けると list-mock の答えに渡す・status を渡すとその答え） */
async function holdShell(page: Page): Promise<(status?: number) => void> {
  let go!: (s?: number) => void;
  const gate = new Promise<number | undefined>((r) => (go = r));
  await page.route(SHELL_RE, async (route) => {
    const s = await gate;
    if (s === undefined) return route.fallback();
    return route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify({ code: "INTERNAL" }) });
  });
  return (s) => go(s);
}
/** getShell の答えを替える（後から足した route が先に効く。holdShell を後に足せば、放した答えはこれになる） */
const answerShell = (page: Page, o: ShellOpts) =>
  page.route(SHELL_RE, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(shellReply(o).body) }),
  );
const keys = (page: Page) => page.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)), KEY);
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k) ?? "", `${KEY}.${WS}`);
/** getShell の要求が終わる（答えを読み終えた・切れた）のを待つ。その後に描きを 2 回回して、答えで書く所まで進める */
const shellSettled = (page: Page) =>
  Promise.race([
    page.waitForEvent("requestfinished", { predicate: (r) => SHELL_RE.test(r.url()) }),
    page.waitForEvent("requestfailed", { predicate: (r) => SHELL_RE.test(r.url()) }),
  ]);
const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const me = (page: Page) => page.getByRole("button", { name: "自分のメニュー" }).first();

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

test("K1402-UI-003 再読み込みで外枠の答えを待つ間：残した値で会社名・役の項目・グループをすぐ出す（会社名と項目の棒は出さない）。承認待ちの数・作るボタン・PC の印は答えが来てから（PC の印の所は棒・自分のメニューの PC の行は「確かめています」。嘘の「つないでいない」を出さない）", async ({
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
  await expect(company(page).locator(".k-skel-bar")).toHaveCount(0);
  await expect(roleItems(page).first()).toBeVisible();
  await expect(nav(page).getByText("営業", { exact: true })).toBeVisible();
  await expect(nav(page).locator(".k-nav-badge")).toHaveCount(0);
  await expect(nav(page).getByText("チケットを作る", { exact: true })).toHaveCount(0);
  await expect(nav(page).locator(".k-pc")).toHaveCount(0);
  await expect(nav(page).locator(".k-nav-skel")).toHaveCount(1);
  await me(page).click();
  await expect(page.getByText("PC の状態を確かめています", { exact: true })).toBeVisible();
  await expect(page.getByText("PC をまだつないでいない", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  release();
  await expect(nav(page).getByText("チケットを作る", { exact: true }).first()).toBeVisible();
  await expect(nav(page).locator(".k-nav-badge").first()).toHaveText("1");
  await expect(nav(page).locator(".k-pc")).toBeVisible();
  await expect(nav(page).locator(".k-nav-skel")).toHaveCount(0);
});

test("K1402-UI-004 別のタブで開く（同じ PC・同じログイン）：外枠の答えを待つ間も、残した値ですぐ会社名と役の項目を出す（会社名の棒 0・項目の棒 0・.k-nav-skel は PC の所の 1 つだけ）", async ({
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
  // 再読み込み（UI-003）と同じ状態：会社名と項目の所に棒は無く、PC の印の所だけ棒 1（PC の状態は答えまで分からない）
  await expect(company(tab).locator(".k-skel-bar")).toHaveCount(0);
  await expect(nav(tab).locator(".k-nav-skel")).toHaveCount(1);
  await expect(roleItems(tab).first()).toBeVisible();
});

test("K1402-UI-005 ログインが切れた（一覧の口が 401）：この PC の kaname.shell-view の値を全部消して入り直しへ。入り直しへ移った後に外枠の口の答え（200）が遅れて届いても書き戻さない（読み始めの印と今の印が違う）", async ({
  page,
}) => {
  let expired = false;
  await mockList(page, {
    list: () => (expired ? { status: 401, body: { code: "UNAUTHENTICATED" } } : ok(items(1), { next_cursor: null })),
  });
  await open(page);
  await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
  expired = true;
  const release = await holdShell(page);
  await page.reload();
  await page.waitForURL(/\/login/);
  await expect.poll(() => keys(page)).toEqual([]);
  const settled = shellSettled(page);
  release();
  await settled;
  await twoFrames(page);
  expect(await keys(page)).toEqual([]);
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

test("K1402-UI-007 別のタブ：古い答えを持つタブ（1 つ目）で頁を移っても、置き場を古い答えで書き直さない。2 つ目のタブで替わった後の値（別の会社）が残り、2 つ目を読み直すと前の会社名は出ない", async ({
  page,
  context,
}) => {
  await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  await open(page);
  await expect(company(page)).toHaveText("ENGINE BASE");
  await expect.poll(() => stored(page)).toContain("ENGINE BASE");
  const tab = await context.newPage();
  await mockList(tab, { list: () => ok(items(1), { next_cursor: null }) });
  await answerShell(tab, { company: "別の会社" });
  await open(tab);
  await expect(company(tab)).toHaveText("別の会社");
  await expect.poll(() => stored(tab)).toContain("別の会社");
  await nav(page)
    .getByRole("link", { name: /^承認待ち/ })
    .click();
  await page.waitForURL(/\/approvals/);
  await expect(company(page)).toHaveText("ENGINE BASE");
  await twoFrames(page);
  expect(await stored(page)).not.toContain("ENGINE BASE");
  await holdShell(tab);
  await tab.reload();
  await expect(company(tab)).toHaveText("別の会社");
});

test("K1402-UI-008 役が替わった：残した値は owner、外枠の口の答えは staff。答えの前は残した役の項目（届いた依頼）を出し、答えで staff の項目に替わり（届いた依頼が 0）、置き場の役も staff に替わる", async ({
  page,
}) => {
  await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  await open(page);
  await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
  await answerShell(page, { roleId: "staff" });
  const release = await holdShell(page);
  await page.reload();
  await expect(nav(page).getByRole("link", { name: /^届いた依頼/ })).toBeVisible();
  release();
  await expect(nav(page).getByRole("link", { name: /^届いた依頼/ })).toHaveCount(0);
  await expect(roleItems(page).first()).toBeVisible();
  await expect.poll(() => stored(page)).toContain('"role_id":"staff"');
});

test("K1402-UI-009 印が切れたまま閉じた PC（前の人がログアウトしないで閉じた）：残した値（前の人の印のまま）で外枠を出し、外枠の口が 401 を返したらこの PC の値を全部消して入り直しへ。入り直しの画面に前の会社名は出ない", async ({
  page,
}) => {
  await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
  await open(page);
  await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
  const release = await holdShell(page);
  await page.reload();
  await expect(company(page)).toHaveText("ENGINE BASE");
  release(401);
  await page.waitForURL(/\/login/);
  await expect.poll(() => keys(page)).toEqual([]);
  await expect(page.getByText("ENGINE BASE", { exact: true })).toHaveCount(0);
});

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [375, 768, 1440]) {
  test(`K1402-UI-010 幅 ${width}：外枠の棒の間（値が無く答えを待つ）・残した値で描く間（再読み込みで答えを待つ）・答えの後のどれでも、頁が横に溢れない（document の scrollWidth − clientWidth が 0）`, async ({
    page,
  }) => {
    await mockList(page, { list: () => ok(items(1), { next_cursor: null }) });
    const first = await holdShell(page);
    await open(page, "/tickets", width);
    // 外枠の口は止めてある（答えは来ない）。幅 767 以下は左のメニューが引き出しに入るので、棒の数は見ず外枠が出たことだけ待つ
    await expect(page.locator(".k-shell")).toBeVisible();
    await expect(keys(page)).resolves.toEqual([]);
    expect(await overflowX(page), "棒の間").toBe(0);
    first();
    await expect.poll(() => keys(page)).toContain(`${KEY}.${WS}`);
    expect(await overflowX(page), "答えの後").toBe(0);
    const kept = await holdShell(page);
    await page.reload();
    await expect(page.locator(".k-shell")).toBeVisible();
    expect(await overflowX(page), "残した値で描く間").toBe(0);
    kept();
  });
}
