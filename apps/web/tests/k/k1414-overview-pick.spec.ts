// K-1414「概要でグループを選んでいないとき、グループの札から選べる・作れる役には「＋ グループを作る」（R7・answer=c7917e261133）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-detail の v104-overview-empty（グループあり）・v104-overview-none（会社にグループが無い）。部品は K-1410 の features/F7/overview/pick-group。
//   札の元は外枠の口 getShell の groups（名前・番号の頭・開いている数 open_count）。色は左のメニューと同じ（口の color_key・K-1626）。口は足さない（外枠と同じ問い合わせ）。
//   作れるかは役（管理者 owner・admin＝R1・R2）。作る入口は /members?add=group（メンバーの頁で「グループを足す」の小窓を開いた形）。
//   口は網の手前で差し替える（tests/k/f7-list-mock.ts・メンバーの頁は f10-kit.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { mockMine, ok, SALES } from "./f7-list-mock";
import { gate, open } from "./list-mock";
import { shellData } from "./shell-answer";
import { rectOf } from "./peek-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { expectArrived } from "../_lib/arrive";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, mockApi, openAt } from "./f10-kit";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

const PATH = "/tickets?view=overview";
const DEV = "77777777-0000-4000-8000-000000000001";
const SALES_G = { id: SALES, name: "営業", ticket_prefix: "EG", color_key: "teal", writable: true, open_count: 18 };
const DEV_G = { id: DEV, name: "受託開発", ticket_prefix: "JD", color_key: "plum", writable: true, open_count: 0 };
const KR_G = {
  id: "88888888-0000-4000-8000-000000000001",
  name: "経理",
  ticket_prefix: "KR",
  color_key: "amber",
  writable: true,
  open_count: 9,
};
const cards = (p: Page) => p.getByRole("list", { name: "グループ" }).getByRole("link");
const createLink = (p: Page) => p.getByRole("link", { name: "グループを作る", exact: true });

interface Opts {
  /** 外枠の答えの member.role_id（作れるかは外枠の答えの役で決める・null は分からない） */
  role?: "owner" | "admin" | "staff" | "viewer" | "ops" | "unknown-role" | null;
  groups?: { id: string; name: string; ticket_prefix: string | null; writable: boolean; open_count: number }[];
  /** 外枠の口の答えの状態（回ごと。足りない回は最後の値） */
  shellStatus?: number[];
  /** 外枠の口の答えを止める門（開くまで答えない） */
  hold?: Promise<void>;
}
/** 概要の口を数え、外枠の口（groups・役）と /me の役を差し替える */
async function setup(page: Page, o: Opts = {}) {
  const m = await mockMine(page);
  const reads = { overview: 0 };
  await page.route(/\/api\/v1\/scopes\/[^/]+\/overview(\?|$)/, (route: Route) => {
    reads.overview += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { total: 0, stages: [], recent: [] } }),
    });
  });
  const role = o.role === undefined ? "owner" : o.role;
  const shell = { calls: 0 };
  await page.route(/\/api\/v1\/shell(\?|$)/, async (route: Route) => {
    shell.calls += 1;
    if (o.hold) await o.hold;
    const st = o.shellStatus ? (o.shellStatus[shell.calls - 1] ?? o.shellStatus.at(-1)!) : 200;
    return st !== 200
      ? route.fulfill({
          status: st,
          contentType: "application/json",
          body: JSON.stringify({ error: "server_error", code: "INTERNAL" }),
        })
      : route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ data: shellData({ roleId: role as string, groups: o.groups ?? [SALES_G, DEV_G] }) }),
        });
  });
  await page.route(/\/api\/auth-ext\/me(\?|$)/, (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        ok({ member_id: "me", tenant_id: "ws", display_name: "高本", role_id: role, scope_id: null }).body,
      ),
    }),
  );
  return { m, reads, shell };
}

test("K1414-UI-001 管理者（owner）で /tickets?view=overview を開く：見出し「グループを選んでください」・札は外枠のグループ 2 つ（営業 EG 18 件・受託開発 JD 0 件）で行き先は /tickets?view=overview&scope=<id>・札の下に「グループを作る」（/members?add=group）。概要の口は 0 回", async ({
  page,
}) => {
  const { reads } = await setup(page);
  await open(page, PATH);
  await expect(page.getByRole("heading", { name: "グループを選んでください" })).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await expect(cards(page).nth(0)).toContainText("営業");
  await expect(cards(page).nth(0)).toContainText("EG");
  await expect(cards(page).nth(0)).toContainText("18 件");
  await expect(cards(page).nth(1)).toContainText("0 件");
  await expect(cards(page).nth(0)).toHaveAttribute("href", `/tickets?view=overview&scope=${SALES}`);
  await expect(cards(page).nth(1)).toHaveAttribute("href", `/tickets?view=overview&scope=${DEV}`);
  await expect(createLink(page)).toHaveAttribute("href", "/members?add=group");
  await expect(page.getByText("グループを選ぶと、概要が見られます", { exact: true })).toHaveCount(0);
  await expectArrived(page, /view=overview/);
  expect(reads.overview).toBe(0);
});

test("K1414-UI-002 札の色と頭字は左のメニューのグループと同じ（data-color が同じ・頭字は番号の頭）", async ({
  page,
}) => {
  await setup(page);
  await open(page, PATH);
  await expect(cards(page)).toHaveCount(2);
  const nav = page.getByRole("navigation", { name: "メニュー", exact: true });
  for (const [name, color] of [
    ["営業", "teal"],
    ["受託開発", "plum"],
  ] as const) {
    const toneCard = await cards(page)
      .filter({ hasText: name })
      .locator(".k-list-scope-mark")
      .getAttribute("data-color");
    const toneNav = await nav
      .getByRole("link", { name })
      .first()
      .locator("[data-color]")
      .first()
      .getAttribute("data-color");
    expect(toneCard, name).toBe(toneNav);
    expect(toneCard, name).toBe(color);
  }
});

test("K1414-UI-003 札（営業）を押す：概要が開き URL は view=overview と scope=営業・概要の口は 1 回・札は消える", async ({
  page,
}) => {
  const { reads } = await setup(page);
  await open(page, PATH);
  await cards(page).filter({ hasText: "営業" }).click();
  await expectArrived(page, new RegExp(`view=overview.*scope=${SALES}|scope=${SALES}.*view=overview`));
  await expect.poll(() => reads.overview).toBe(1);
  await expect(page.getByRole("list", { name: "グループ" })).toHaveCount(0);
});

for (const role of ["staff", "viewer"] as const)
  test(`K1414-UI-004 作れない役（${role}）：札は出る・「グループを作る」は出ない`, async ({ page }) => {
    await setup(page, { role });
    await open(page, PATH);
    await expect(cards(page)).toHaveCount(2);
    await expect(createLink(page)).toHaveCount(0);
  });

test("K1414-UI-005 会社にグループが無い・管理者（admin）：見出し「グループがまだありません」・札の並びは無い・「グループを作る」と「まずグループを作ってください」", async ({
  page,
}) => {
  await setup(page, { role: "admin", groups: [] });
  await open(page, PATH);
  await expect(page.getByRole("heading", { name: "グループがまだありません" })).toBeVisible();
  await expect(page.getByRole("list", { name: "グループ" })).toHaveCount(0);
  await expect(createLink(page)).toBeVisible();
  await expect(
    page.getByText("概要はグループごとに見ます。まずグループを作ってください。", { exact: true }),
  ).toBeVisible();
});

test("K1414-UI-006 会社にグループが無い・作れない役（staff）：「グループがまだありません」・作る入口は無く「グループは管理者が作ります」", async ({
  page,
}) => {
  await setup(page, { role: "staff", groups: [] });
  await open(page, PATH);
  await expect(page.getByRole("heading", { name: "グループがまだありません" })).toBeVisible();
  await expect(createLink(page)).toHaveCount(0);
  await expect(
    page.getByText("概要はグループごとに見ます。グループは管理者が作ります。", { exact: true }),
  ).toBeVisible();
});

test("K1414-UI-007 外枠の口が読めない（500）：札の代わりに概要の箱に E-PAGE-007 と「もう一度」。「グループを選んでください」も「グループがまだありません」も出さない。「もう一度」で外枠をもう 1 回読み（2 回目は 200）、札 2 つが出る", async ({
  page,
}) => {
  const { shell } = await setup(page, { shellStatus: [500, 200] });
  await open(page, PATH);
  const err = page.locator('.k-list-body .k-state[data-code="E-PAGE-007"]');
  await expect(err).toBeVisible();
  await expect(page.getByRole("heading", { name: "グループを選んでください" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "グループがまだありません" })).toHaveCount(0);
  const before = shell.calls;
  await err.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(cards(page)).toHaveCount(2);
  await expectArrived(page, /view=overview/);
  await expect.poll(() => shell.calls).toBe(before + 1);
});

test("K1414-UI-008 幅 320・375・768・1440・札 8 つ（40 字の名前を 1 つ含む）：横溢れ 0・札と「グループを作る」は本文の中で高さ 24px 以上", async ({
  page,
}) => {
  const many = Array.from({ length: 8 }, (_, i) => ({
    id: `99999999-0000-4000-8000-00000000000${i}`,
    name: i === 0 ? "とても長い名前のグループ".repeat(4).slice(0, 40) : `グループ ${i}`,
    ticket_prefix: `G${i}`,
    writable: true,
    open_count: i,
  }));
  await setup(page, { groups: many });
  const bad: string[] = [];
  for (const w of [320, 375, 768, 1440] as const) {
    await open(page, PATH, w);
    await expect(cards(page)).toHaveCount(8);
    // 横の溢れは数で測る（document の scrollWidth − clientWidth・0 が正）
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 0) bad.push(`幅 ${w}：溢れ ${o}px`);
    for (const l of [...(await cards(page).all()), createLink(page)]) {
      const r = await rectOf(l);
      if (r.h < 24 || r.x < 0 || r.right > w) bad.push(`幅 ${w}：${await l.innerText()} ${JSON.stringify(r)}`);
    }
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

// ---- 作る入口の先（メンバーの頁） ----

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.describe("K-1414 作る入口の先", () => {
  test.beforeAll(async () => {
    owner = await signupViaApi(WS_NAME);
  });
  test("K1414-UI-009 /members?add=group を管理者で開く：「グループを足す」の小窓が開いて名前に焦点・URL から add が外れる。小窓を閉じて読み直しても開き直さない", async ({
    page,
  }) => {
    await mockApi(page);
    await openAt(page, owner.token, "/members?add=group");
    const dlg = page.getByRole("dialog", { name: "グループを足す", exact: true });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole("textbox").first()).toBeFocused();
    await expect.poll(() => new URL(page.url()).searchParams.get("add")).toBeNull();
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".k-f10m-group").first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
  });

  test("K1414-UI-010 管理者で概要（グループを選んでいない）から「グループを作る」を押す：/members に着いて「グループを足す」の小窓が開く。閉じて戻るを押すと概要に戻り、/members?add=group には戻らない（URL の add は置き換えで外す）", async ({
    page,
  }) => {
    await mockApi(page);
    await openAt(page, owner.token, PATH);
    await createLink(page).click();
    await expectArrived(page, (u) => u.pathname === "/members");
    const dlg = page.getByRole("dialog", { name: "グループを足す", exact: true });
    await expect(dlg).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await page.goBack();
    await expectArrived(page, (u) => u.pathname === "/tickets" && u.searchParams.get("view") === "overview");
    await expect(page.getByRole("dialog", { name: "グループを足す", exact: true })).toHaveCount(0);
  });

  test("K1414-UI-011 作れない役（staff）で /members?add=group を直に開く：「見られない」の形（この画面を見る権限がありません・E-PAGE-002 の箱）で、「グループを足す」の小窓は出ない", async ({
    page,
  }) => {
    await mockApi(page);
    await page.route(/\/api\/auth-ext\/me(\?|$)/, (route: Route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { member_id: "m", tenant_id: "w", display_name: "鈴木", role_id: "staff", scope_id: null },
        }),
      }),
    );
    await openAt(page, owner.token, "/members?add=group");
    await expect(page.locator('.k-state[data-state="error"][data-code="E-PAGE-002"]')).toBeVisible();
    await expect(page.getByRole("dialog", { name: "グループを足す", exact: true, includeHidden: true })).toHaveCount(0);
  });
});

test("K1414-UI-012 外枠の口の答えを止めた間：「グループがまだありません」も「グループを選んでください」も札も出ず、読み込み中の形。答えを放すと札 2 つ", async ({
  page,
}) => {
  const g = gate();
  await setup(page, { hold: g.wait });
  await page.setViewportSize({ width: 1440, height: 900 });
  const res = page.goto(PATH);
  await expect(page.locator(".k-list-body").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "グループがまだありません" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "グループを選んでください" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "グループ" })).toHaveCount(0);
  g.open();
  await res;
  await expect(cards(page)).toHaveCount(2);
});

for (const [row, role] of [
  ["K1414-UI-013", "ops"],
  ["K1414-UI-014", null],
] as const)
  test(`${row} 外枠の答えの役が ${role ?? "分からない（null）"}：札は出る・「グループを作る」は出ない（作れるかが分からないうちは出さない）`, async ({
    page,
  }) => {
    await setup(page, { role });
    await open(page, PATH);
    await expect(cards(page)).toHaveCount(2);
    await expectArrived(page, /view=overview/);
    await expect(createLink(page)).toHaveCount(0);
  });

test("K1414-UI-015 番号の頭（ticket_prefix）が無いグループ（総務）：札の頭字は名前の 1 字目「総」で、左のメニューの同じグループと同じ頭字", async ({
  page,
}) => {
  const somu = {
    id: "aaaaaaaa-1111-4000-8000-000000000001",
    name: "総務",
    ticket_prefix: null,
    writable: true,
    open_count: 1,
  };
  await setup(page, { groups: [SALES_G, somu] });
  await open(page, PATH);
  const card = cards(page).filter({ hasText: "総務" });
  await expect(card.locator(".k-list-scope-mark")).toHaveText("総");
});

// ---- 見た目 ----

const PAIRS: FidelityPair[] = [
  ["state", ".k-pick-group-body .k-state", ["width", "x", "y", "background-color", "border-top-left-radius"]],
  ["title", ".k-pick-group-body .k-state h2", ["x", "y", "font-size", "font-weight", "texts"]],
  [
    "card",
    ".k-pick-group-item",
    ["height", "font-size", "background-color", "border-top-left-radius", "border-top-color"],
  ],
  ["mark", ".k-pick-group-item .k-list-scope-mark", ["width", "height"]],
  ["create", ".k-pick-group-create", ["height", "font-size", "color", "border-top-color", "texts"]],
].map(([role, sel, props]) => ({
  name: String(role),
  role: String(role),
  canvas: String(sel),
  app: String(sel),
  props: props as string[],
}));

for (const [row, id, groups] of [
  ["K1414-UI-016", "v104-overview-empty", null],
  ["K1414-UI-017", "v104-overview-none", "none"],
] as const)
  for (const w of MATCH_WIDTHS)
    test(`${row} ${id} とモックが同じ（空の箱・見出し・札・作る入口・幅 ${w}）`, async ({ browser }) => {
      const { bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          // モックの札は 3 つ（営業・受託開発・経理）。数をそろえて比べる
          await setup(page, { groups: groups === null ? [SALES_G, DEV_G, KR_G] : [] });
          expect((await page.goto(PATH))?.status()).toBe(200);
          await expect(page.locator(".k-pick-group-body h2")).toBeVisible();
        },
        { base: "/dev/mock/v104-detail", pairs: PAIRS },
      );
      expect(bad, bad.join("\n")).toEqual([]);
    });
