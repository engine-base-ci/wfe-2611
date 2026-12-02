// K-1404「頁の外枠（会社の帯・第 2 ナビ・見出し・タブ）は読み込み中も出したまま、データの所だけ棒」のメンバーとチケットの一覧の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-loading-members・v104-loading-tickets（下絵の置き場ごとこの葉が運ぶ）。
//   メンバー：ログイン・外枠・役は本物（signupViaApi）、メンバーの口は f10-kit が網の手前で差し替えて止める。一覧：list-mock.ts の作り物で止める。
//   行 ID は 11_tickets/K-1404.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, mockApi, openAt } from "./f10-kit";
import { gate, items, mockList, ok, open as openList, rowsOf } from "./list-mock";

const tabs = (page: Page) => page.getByRole("navigation", { name: "メンバーとゲスト", exact: true });
const loadingBody = (page: Page) => page.locator('.k-page-loading-body[aria-busy="true"]');

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

test.describe("K-1404 メンバー", () => {
  test("K1404-UI-001 メンバーの口を待つ間：会社の帯（会社名）・第 2 ナビ・タブ「メンバー」「ゲスト」（数なし）は出たまま、並びの所だけ表の形の棒（箱 1 つ）。答えが来たらタブに数・行が出て棒は消える", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = mk.hold("members");
    await openAt(page, owner.token, "/members");
    await expect(page.locator(".k-inv-ws-name")).toHaveText(WS_NAME);
    await expect(page.getByRole("complementary", { name: "ワークスペースの管理の中", exact: true })).toBeVisible();
    await expect(tabs(page).getByRole("link")).toHaveText(["メンバー", "ゲスト"]);
    await expect(loadingBody(page)).toBeVisible();
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(1);
    await expect(page.locator(".k-brand-loading")).toHaveCount(0);
    release();
    await expect(tabs(page).getByRole("link").first()).toHaveText(/^メンバー \d+$/);
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1404-UI-002 メンバーの口を待つ間の［＋ 招く］は見えて押せない形（inviteDisabled）・小窓は開いていない", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    mk.hold("members");
    await openAt(page, owner.token, "/members");
    await expect(loadingBody(page)).toBeVisible();
    const invite = page.getByRole("button", { name: "＋ 招く", exact: true });
    await expect(invite).toBeVisible();
    await expect(invite).toBeDisabled();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("K1404-UI-003 幅 375：読み込み中も横溢れ 0", async ({ page }) => {
    const mk = await mockApi(page);
    mk.hold("members");
    await openAt(page, owner.token, "/members", 375);
    await expect(loadingBody(page)).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBe(0);
  });
});

test.describe("K-1404 チケットの一覧", () => {
  test("K1404-UI-004 一覧の口を待つ間：見出し・見え方のタブ・言葉の欄は出たまま、並びの所は表の形の棒（箱 1 つ・行 6）。答えが来たら行が出て棒は消える", async ({
    page,
  }) => {
    const g = gate();
    await mockList(page, {
      list: async () => {
        await g.wait;
        return ok(items(3), { next_cursor: null });
      },
    });
    await openList(page, "/tickets?view=all");
    await expect(page.locator("header.k-page-head h1")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "チケットの見え方" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "題名か番号で絞る" })).toBeVisible();
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(1);
    await expect(loadingBody(page).locator(".k-skel-box .k-skel-row")).toHaveCount(7);
    g.open();
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1404-UI-005 自分に関わるもの（/tickets）の一覧の口を待つ間も表の形の棒（箱 1 つ）", async ({ page }) => {
    const g = gate();
    await mockList(page, {
      list: async () => {
        await g.wait;
        return ok(items(1), { next_cursor: null });
      },
    });
    await openList(page, "/tickets");
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(1);
    g.open();
    await expect(loadingBody(page)).toHaveCount(0);
  });
});
