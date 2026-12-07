// K-1404「頁の外枠（会社の帯・第 2 ナビ・見出し・タブ）は読み込み中も出したまま、データの所だけ棒」のメンバーとチケットの一覧の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading の v104-loading-members・v104-loading-members-guest・v104-loading-tickets・v104-loading-tickets-group（下絵の置き場ごとこの葉が運ぶ）。
//   メンバー：ログイン・外枠・役は本物（signupViaApi）、メンバーの口は f10-kit が網の手前で差し替えて止める。役の元の口（/api/auth-ext/me）はここで止める・役を差し替える。
//   一覧：list-mock.ts の作り物で止める（グループの口は外枠の口 getShell と同じ問い合わせ）。
//   行 ID は 11_tickets/K-1404.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, mockApi, openAt } from "./f10-kit";
import { SALES, gate, items, mockList, ok, open as openList, rowsOf } from "./list-mock";
import { expectDisabled, hydrated } from "../_lib/hydrated";

const tabs = (page: Page) => page.getByRole("navigation", { name: "メンバーとゲスト", exact: true });
const sub = (page: Page) => page.getByRole("complementary", { name: "ワークスペースの管理の中", exact: true });
const loadingBody = (page: Page) => page.locator('.k-page-loading-body[aria-busy="true"]');
const headActs = (page: Page) => page.locator("header.k-page-head .k-page-acts button");
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const ME_RE = /\/api\/auth-ext\/me$/;
const MOCK = (id: string) => `/dev/mock/v104-loading/${id}`;
/** 下絵の置き場の状態（mocks.tsx の MOCKS の id と同じ並び） */
const STATES = [
  "v104-ops-live",
  "v104-audit-live",
  "v104-list-live",
  "v104-loading-first",
  "v104-loading-kept",
  "v104-page-loading",
  "v104-loading-members",
  "v104-loading-members-guest",
  "v104-loading-tickets",
  "v104-loading-tickets-group",
  "v104-loading-knowledge",
] as const;

/** 役の元の口（/api/auth-ext/me）を止める。放すと本物の答え（role を渡せば role_id だけ差し替えた答え） */
async function holdMe(page: Page): Promise<(role?: string) => void> {
  let go!: (role?: string) => void;
  const held = new Promise<string | undefined>((r) => (go = r));
  await page.route(ME_RE, async (route) => {
    const role = await held;
    const response = await route.fetch();
    if (role === undefined) return route.fulfill({ response });
    const json = (await response.json()) as { data: Record<string, unknown> };
    return route.fulfill({ response, json: { ...json, data: { ...json.data, role_id: role } } });
  });
  return (role) => go(role);
}

/** 読み込み中のメンバーの頁の形（絵と本番で比べる物） */
const membersShape = async (page: Page) => {
  await hydrated(page);
  return {
    sub: await sub(page).locator(".k-inv-sub-trigger").innerText(),
    tabs: await tabs(page).getByRole("link").allInnerTexts(),
    h1: await page.locator("header.k-page-head h1").innerText(),
    acts: await headActs(page).allInnerTexts(),
    inviteDisabled: await page.getByRole("button", { name: "＋ 招く", exact: true }).isDisabled(),
    boxes: await loadingBody(page).locator(".k-skel-box").count(),
    rows: await loadingBody(page).locator(".k-skel-box .k-skel-row").count(),
    subCount: await sub(page).locator(".k-inv-sub-count").count(),
  };
};
/** 読み込み中のチケットの一覧の形 */
const ticketsShape = async (page: Page) => ({
  h1: await page.locator("header.k-page-head h1").innerText(),
  mark: await page.locator("header.k-page-head .k-list-scope-mark").innerText(),
  views: await page.getByRole("navigation", { name: "チケットの見え方" }).getByRole("link").allInnerTexts(),
  search: await page.getByRole("searchbox", { name: "題名か番号で絞る" }).count(),
  boxes: await loadingBody(page).locator(".k-skel-box").count(),
  rows: await loadingBody(page).locator(".k-skel-box .k-skel-row").count(),
});

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

test.describe("K-1404 メンバー", () => {
  test("K1404-UI-001 メンバーの口を待つ間：会社の帯（会社名）・第 2 ナビ（数なし）・タブ「メンバー」「ゲスト」（数なし）は出たまま、並びの所だけ表の形の棒（箱 1 つ）。答えが来たらタブと第 2 ナビに数・棒は消える", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = mk.hold("members");
    await openAt(page, owner.token, "/members");
    await expect(page.locator(".k-inv-ws-name")).toHaveText(WS_NAME);
    await expect(sub(page)).toBeVisible();
    await expect(sub(page).locator(".k-inv-sub-count")).toHaveCount(0);
    await expect(tabs(page).getByRole("link")).toHaveText(["メンバー", "ゲスト"]);
    await expect(loadingBody(page)).toBeVisible();
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(1);
    await expect(page.locator(".k-brand-loading")).toHaveCount(0);
    release();
    await expect(tabs(page).getByRole("link").first()).toHaveText(/^メンバー \d+$/);
    await expect(sub(page).locator(".k-inv-sub-count")).toHaveText(/^\d+$/);
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1404-UI-002 メンバーの口を待つ間の頭のボタンは読み終わった後と同じ並び（［＋ グループ］［並びを替える］［＋ 招く］）で、どれも押せない形・小窓は開いていない", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = mk.hold("members");
    await openAt(page, owner.token, "/members");
    await expect(loadingBody(page)).toBeVisible();
    await expect(headActs(page)).toHaveText(["＋ グループ", "並びを替える", "＋ 招く"]);
    const invite = page.getByRole("button", { name: "＋ 招く", exact: true });
    await expect(invite).toBeVisible();
    await expectDisabled(invite);
    await expectDisabled(page.getByRole("button", { name: "＋ グループ", exact: true }));
    await expectDisabled(page.getByRole("button", { name: "並びを替える", exact: true }));
    await expect(page.getByRole("dialog")).toHaveCount(0);
    release();
    await expect(loadingBody(page)).toHaveCount(0);
    await expect(headActs(page)).toHaveText(["＋ グループ", "並びを替える", "＋ 招く"]);
  });

  test("K1404-UI-003 幅 375・768・1440：メンバーの読み込み中も横溢れ 0（scrollWidth − clientWidth）", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    mk.hold("members");
    for (const width of [375, 768, 1440]) {
      await openAt(page, owner.token, "/members", width);
      await expect(loadingBody(page), `/members 幅 ${width}`).toBeVisible();
      expect(await overflow(page), `/members 幅 ${width}`).toBe(0);
    }
  });

  test("K1404-UI-006 ゲストのタブ（/members?tab=guests）でメンバーの口を待つ間：見出し「ゲスト」・タブ「ゲスト」が今（aria-current=page）・タブに数なし・棒の箱 1。答えの後も見出しは「ゲスト」のまま・棒は消える", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = mk.hold("members");
    await openAt(page, owner.token, "/members?tab=guests");
    await expect(page.locator("header.k-page-head h1")).toHaveText("ゲスト");
    await expect(tabs(page).getByRole("link", { name: "ゲスト", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(tabs(page).getByRole("link")).toHaveText(["メンバー", "ゲスト"]);
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(1);
    release();
    await expect(tabs(page).getByRole("link").last()).toHaveText(/^ゲスト \d+$/);
    await expect(page.locator("header.k-page-head h1")).toHaveText("ゲスト");
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1404-UI-007 役が分からない間（役の元の口を待つ）：会社の帯は会社名の所が棒・補足は「ワークスペースの管理」だけ（「あなたは管理者」は出さない）・第 2 ナビは出さない・棒の箱 1。メンバーの口はまだ呼ばない。役が分かると会社名・第 2 ナビ・並び", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, "/members");
    await expect(page.locator(".k-inv-ws-name .k-skel-bar")).toBeVisible();
    await expect(page.locator(".k-inv-ws .k-inv-sub")).toHaveText("ワークスペースの管理");
    await expect(sub(page)).toHaveCount(0);
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(1);
    expect(mk.count("members")).toBe(0);
    release();
    await expect(page.locator(".k-inv-ws-name")).toHaveText(WS_NAME);
    await expect(page.locator(".k-inv-ws .k-inv-sub")).toContainText("あなたは管理者");
    await expect(sub(page)).toBeVisible();
    await expect.poll(() => mk.count("members")).toBeGreaterThanOrEqual(1);
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1404-UI-008 見られない人（閲覧 viewer）：役が分かるまでは UI-007 と同じ形、分かったら「見られない」の箱（data-state=error）に替わり、棒は消え、メンバーの口は 0 回", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, "/members");
    await expect(loadingBody(page)).toBeVisible();
    await expect(sub(page)).toHaveCount(0);
    release("viewer");
    await expect(page.locator('[data-state="error"]')).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
    await expect(sub(page)).toHaveCount(0);
    expect(mk.count("members")).toBe(0);
  });

  test("K1404-UI-009 ゲスト（requester）：役が分かるまでは UI-007 と同じ形、分かったら「いまの権限では開けません」の門に替わり、棒は消え、メンバーの口は 0 回", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, "/members");
    await expect(loadingBody(page)).toBeVisible();
    release("requester");
    await expect(page.getByText(/いまの権限では開けません/)).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
    expect(mk.count("members")).toBe(0);
  });
});

test.describe("K-1404 チケットの一覧", () => {
  test("K1404-UI-004 一覧の口を待つ間：見出し・見え方のタブ・言葉の欄は出たまま、並びの所は表の形の棒（箱 1 つ・行 7）。答えが来たら行が出て棒は消える", async ({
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
    await expect(page.getByRole("searchbox", { name: "題名か番号で絞る" })).toBeVisible();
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

  test("K1404-UI-010 グループの一覧（/tickets?scope=<id>）でグループの口（外枠の口と同じ）を待つ間：見出しの名前の所は棒（「チケット」と出さない）・見え方のタブ・言葉の欄・表の形の棒（箱 1）。答えで見出し「営業」・行・棒 0", async ({
    page,
  }) => {
    const g = gate();
    await mockList(page, { list: () => ok(items(2), { next_cursor: null }) });
    await page.route(/\/api\/v1\/shell$/, async (route) => {
      await g.wait;
      await route.fallback();
    });
    await openList(page, `/tickets?scope=${SALES}`);
    await expect(page.locator("header.k-page-head h1 .k-skel-bar")).toBeVisible();
    await expect(page.locator("header.k-page-head h1")).not.toContainText("チケット");
    await expect(page.getByRole("navigation", { name: "チケットの見え方" })).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "題名か番号で絞る" })).toBeVisible();
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(1);
    g.open();
    await expect(page.locator("header.k-page-head h1")).toHaveText("営業");
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1404-UI-014 グループの見え方のタブ（/tickets?scope=<id>&view=calendar）でグループの口を待つ間：見出しの名前の所は棒（「チケット」と出さない）・言葉の欄は出さない・本文は既定の棒（表の形の箱 0）。答えで見出し「営業」・カレンダーの道具・帯（検索条件）の言葉の欄 1（K-1447 の後はカレンダーの上に帯）", async ({
    page,
  }) => {
    const g = gate();
    await mockList(page, { list: () => ok(items(2), { next_cursor: null }) });
    await page.route(/\/api\/v1\/shell$/, async (route) => {
      await g.wait;
      await route.fallback();
    });
    await openList(page, `/tickets?scope=${SALES}&view=calendar`);
    const search = page.getByRole("searchbox", { name: "題名か番号で絞る" });
    await expect(page.locator("header.k-page-head h1 .k-skel-bar")).toBeVisible();
    await expect(page.locator("header.k-page-head h1")).not.toContainText("チケット");
    await expect(loadingBody(page)).toHaveCount(1);
    await expect(loadingBody(page).locator(".k-skel-box")).toHaveCount(0);
    await expect(search).toHaveCount(0);
    g.open();
    await expect(page.locator("header.k-page-head h1")).toHaveText("営業");
    await expect(page.getByRole("group", { name: "カレンダーの道具", exact: true })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "検索条件", exact: true }).getByRole("searchbox", { name: "題名か番号で絞る" }),
    ).toHaveCount(1);
  });
});

test.describe("K-1404 下絵の置き場", () => {
  test("K1404-UI-011 下絵の置き場 /dev/mock/v104-loading の 11 の状態が幅 1440 と 375 で開け、「この状態はまだありません」が出ず、横溢れ 0。索引に 11 の状態への行", async ({
    page,
  }) => {
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      for (const id of STATES) {
        expect((await page.goto(MOCK(id)))?.status(), id).toBe(200);
        await expect(page.locator(`[data-mock="${id}"]`), id).toBeVisible();
        await expect(page.getByText("この状態はまだありません", { exact: false }), id).toHaveCount(0);
        expect(await overflow(page), `${id} 幅 ${width}`).toBe(0);
      }
    }
    await page.goto("/dev/mock/v104-loading");
    for (const id of STATES) await expect(page.locator(`main li a[href="${MOCK(id)}"]`), id).toHaveCount(1);
  });

  test("K1404-UI-012 メンバーの読み込み中：下絵 v104-loading-members と本番の /members（メンバーの口を待つ間）で、第 2 ナビの今の項目・タブの字・見出し・頭のボタンの並び・［＋ 招く］の押せなさ・棒の箱と行の数・第 2 ナビの数なしが同じ", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(MOCK("v104-loading-members"));
    await expect(loadingBody(page)).toBeVisible();
    const drawn = await membersShape(page);
    const mk = await mockApi(page);
    mk.hold("members");
    await openAt(page, owner.token, "/members");
    await expect(loadingBody(page)).toBeVisible();
    expect(await membersShape(page)).toEqual(drawn);
  });

  test("K1404-UI-013 一覧の読み込み中：下絵 v104-loading-tickets と本番の /tickets?scope=<営業>（一覧の口を待つ間）で、見出し・札・見え方のタブの字・言葉の欄・棒の箱と行の数が同じ", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(MOCK("v104-loading-tickets"));
    await expect(loadingBody(page)).toBeVisible();
    const drawn = await ticketsShape(page);
    const g = gate();
    await mockList(page, {
      list: async () => {
        await g.wait;
        return ok(items(1), { next_cursor: null });
      },
    });
    await openList(page, `/tickets?scope=${SALES}`);
    await expect(page.locator("header.k-page-head h1")).toHaveText("営業");
    await expect(loadingBody(page)).toBeVisible();
    expect(await ticketsShape(page)).toEqual(drawn);
    g.open();
  });
});
