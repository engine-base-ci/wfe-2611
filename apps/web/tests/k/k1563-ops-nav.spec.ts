// K-1563「運営の左のメニューを、その人のできることに無い項目は出さない形にする（D-192.1）」の画面の試験（実 Chrome）。
//   正の絵：下絵 /dev/mock/f12-ops の op-nav-six・op-nav-inquiry・op-nav-none（本番の部品 OpsShell の show）。
//   入れ物 features/F12/ops/ops-frame.tsx が外枠の口の答えの operator.caps から opsNavShow（ops-nav-shape.ts）で出す key を決め、OpsShell の show に渡す。
//   答えを待つ間と答えが読めない（503・網の切れ・形が違う）ときは、この PC に残した運営の印（kaname.shell-view-ops）の前回のできること（caps）で出す（D-192.3）。
//   印が無い・caps を持たない古い印なら、メニューの所に棒（項目は出さない）。答えが届いたら答えのできることで出し直し、印を書き直す。
//   道を直に開いたときの「見る権限がありません」と口の 403 は変えない。右上の自分のメニュー・探す・鈴は K-1915 で使える形にした（UI-019 を書き替え）。
//   口は ops-mock.ts（外枠・ログイン）と ops-team-mock.ts（運営の人の一覧）が網の手前で差し替える。外枠の口はここで止める。固定の待ちは使わない。
//   「一瞬も出ない」は、頁を読む前に置いた MutationObserver が、描かれた左のメニューの項目の字を全部覚えて見る（描く前に走る）。
//   行 ID は 11_tickets/K-1563.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { MENU, local, mockOps, shellOf, signInOps, uid, type OpsMock } from "./ops-mock";
import { mockTeam } from "./ops-team-mock";

const DRAWER = 'nav[aria-label="運営のメニュー（引き出し）"]';
const CRUMBS = 'nav[aria-label="いまの場所"]';
const KEY = "kaname.shell-view-ops";
const TOKEN = "tok-k965";
const MEMBER = uid(0x9a1);
const NOTE = "顧客の画面とは別の場所。操作はすべて運営の記録に残る";
/** staging で確かめた運営の人のできること（2026-12-15・6 つ） */
const SIX = ["inquiry", "peek", "stop", "notice", "distribute", "plan_propose"];
/** できることの全部（ops-team-mock.ts の CAPS と同じ 9 つ） */
const ALL = ["inquiry", "peek", "money", "stop", "notice", "distribute", "plan_propose", "plan_decide", "ops_people"];
const NAV_ALL = ["ワークスペース", "問い合わせ", "お知らせ", "請求", "配るもの", "運営の人"];
const NAV_SIX = ["ワークスペース", "問い合わせ", "お知らせ", "配るもの"];
const HREF_SIX = ["/ops", "/ops/support", "/ops/notices", "/ops/skills"];
/** SIX の人に一度も描かれてはいけない字 */
const HIDDEN_SIX = ["請求", "運営の人"];

const labels = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-item .k-nav-label`);
const items = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-item`);
const skels = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-skel`);
const badges = (page: Page) => page.locator(`${MENU} .k-nav-badge`);
const hrefs = (page: Page, nav = MENU) =>
  items(page, nav).evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shellCalls = (m: OpsMock) => m.calls.filter((c) => c === "GET /api/v1/ops/shell").length;
const capsShell = (caps: string[]) => ({
  status: 200,
  body: { data: shellOf({ operator: { member_id: MEMBER, caps } }) },
});

/** 頁を読む前に、左のメニュー（バーと引き出し）に描かれた項目の字を全部覚える見張りを置く（読み直しでも置き直す） */
async function watchNav(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __k1563Seen: string[] };
    w.__k1563Seen = [];
    const grab = () => {
      for (const el of Array.from(document.querySelectorAll("nav .k-nav-item .k-nav-label"))) {
        const t = (el.textContent ?? "").trim();
        if (t && !w.__k1563Seen.includes(t)) w.__k1563Seen.push(t);
      }
    };
    new MutationObserver(grab).observe(document, { childList: true, subtree: true, characterData: true });
  });
}
const seen = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __k1563Seen?: string[] }).__k1563Seen ?? []);

/** 残した運営の印（D-192.3 の形：前回のできることも持つ） */
const keptOf = (caps: string[]) => ({ v: 1, member_id: MEMBER, caps });
/** caps を持たない古い印（K-1409 の形・捨てずに読む） */
const OLD_KEPT = { v: 1, member_id: MEMBER };
const storedMark = async (page: Page): Promise<unknown> =>
  JSON.parse((await page.evaluate((k) => window.localStorage.getItem(k), KEY)) ?? "null");

/** 開く前に 1 回だけ印と残した運営の印を置く（同じタブの読み直しでは置き直さない）。kept が null なら残した印を置かない */
async function seed(page: Page, kept: object | null): Promise<void> {
  await page.addInitScript(
    ({ token, key, value }) => {
      if (window.sessionStorage.getItem("k1563-seeded")) return;
      window.sessionStorage.setItem("k1563-seeded", "1");
      window.localStorage.setItem("kaname.token", token);
      if (value) window.localStorage.setItem(key, value);
    },
    { token: TOKEN, key: KEY, value: kept ? JSON.stringify(kept) : "" },
  );
}
/** 外枠の口を止める（放すと ops-mock の答え） */
async function holdShell(page: Page): Promise<() => void> {
  let go!: () => void;
  const held = new Promise<void>((r) => (go = r));
  await page.route(/\/api\/v1\/ops\/shell$/, async (route) => {
    await held;
    await route.fallback();
  });
  return () => go();
}
async function openOps(page: Page, path = "/ops", width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  expect((await page.goto(path))?.status()).toBe(200);
}
/** 読み直して、外枠の口の答えが届き、頁の見出しが出るまで待つ */
async function reloadAnswered(page: Page): Promise<void> {
  const done = page.waitForResponse((r) => /\/api\/v1\/ops\/shell$/.test(r.url()));
  await page.reload();
  await done;
  await expect(page.locator("#k-main h1").first()).toBeVisible();
}
/** できることを決めて運営のログインを通し、next の道に入る */
async function signedIn(page: Page, baseURL: string | undefined, caps: string[], next = "/ops", width = 1440) {
  const m = await mockOps(page);
  m.on.shell = () => capsShell(caps);
  await signInOps(page, local(baseURL), next, width);
  return m;
}

test.describe("K-1563 できることで出す左のメニュー", () => {
  test("K1563-UI-001 できること 6 つの人（staging の再現）で /ops：左のメニューは ワークスペース・問い合わせ・お知らせ・配るもの の 4 つ。請求（/ops/billing）と運営の人（/ops/team）の項目は無い。下の注記は出る・今の項目は ワークスペース", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, SIX);
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(page.locator(`${MENU} a[href="/ops/billing"]`)).toHaveCount(0);
    await expect(page.locator(`${MENU} a[href="/ops/team"]`)).toHaveCount(0);
    await expect(page.locator(MENU).getByText(NOTE, { exact: true })).toBeVisible();
    await expect(page.locator(`${MENU} .k-nav-item[aria-current="page"]`)).toHaveText(/ワークスペース/);
  });

  test("K1563-UI-002 できることが inquiry だけ：ワークスペース・問い合わせ の 2 つ。数の印は問い合わせの 3 だけ（請求の 2 は出ない）", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, ["inquiry"]);
    await expect(labels(page)).toHaveText(["ワークスペース", "問い合わせ"]);
    await expect(items(page).filter({ hasText: "問い合わせ" }).locator(".k-nav-badge")).toHaveText("3");
    await expect(badges(page)).toHaveCount(1);
  });

  test("K1563-UI-003 できることが 0：ワークスペース だけ。数の印 0・下の注記は出る", async ({ page, baseURL }) => {
    await signedIn(page, baseURL, []);
    await expect(labels(page)).toHaveText(["ワークスペース"]);
    await expect(badges(page)).toHaveCount(0);
    await expect(page.locator(MENU).getByText(NOTE, { exact: true })).toBeVisible();
  });

  test("K1563-UI-004 できることの全部：6 つが上から ワークスペース・問い合わせ・お知らせ・請求・配るもの、下に 運営の人。行き先は /ops の道・数の印は 問い合わせ 3・請求 2", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, ALL);
    await expect(labels(page)).toHaveText(NAV_ALL);
    expect(await hrefs(page)).toEqual([
      "/ops",
      "/ops/support",
      "/ops/notices",
      "/ops/billing",
      "/ops/skills",
      "/ops/team",
    ]);
    await expect(items(page).filter({ hasText: "問い合わせ" }).locator(".k-nav-badge")).toHaveText("3");
    await expect(items(page).filter({ hasText: "請求" }).locator(".k-nav-badge")).toHaveText("2");
  });

  test("K1563-UI-005 できることを 1 つだけ持つ人（money・notice・distribute・ops_people・peek）：ワークスペース とその項目だけ（peek は ワークスペース だけ）。money のときは請求の数の印 2", async ({
    page,
    baseURL,
  }) => {
    const m = await signedIn(page, baseURL, ["money"]);
    await expect(labels(page)).toHaveText(["ワークスペース", "請求"]);
    await expect(items(page).filter({ hasText: "請求" }).locator(".k-nav-badge")).toHaveText("2");
    for (const [cap, want] of [
      ["notice", ["ワークスペース", "お知らせ"]],
      ["distribute", ["ワークスペース", "配るもの"]],
      ["ops_people", ["ワークスペース", "運営の人"]],
      ["peek", ["ワークスペース"]],
    ] as const) {
      m.on.shell = () => capsShell([cap]);
      await reloadAnswered(page);
      await expect(labels(page), cap).toHaveText([...want]);
    }
  });
});

test.describe("K-1563 道を直に開く・幅", () => {
  test("K1563-UI-006 できること 6 つの人が /ops/billing を直に開く：本文は「見る権限がありません」のまま。左のメニューに請求は無く、今の印の項目は 0・いまの場所は「請求」", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, SIX, "/ops/billing");
    await expect(page.getByText("見る権限がありません", { exact: false }).first()).toBeVisible();
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(page.locator(`${MENU} .k-nav-item[aria-current="page"]`)).toHaveCount(0);
    await expect(page.locator(`${CRUMBS} li`)).toHaveText(["請求"]);
  });

  test("K1563-UI-007 できること 6 つの人が /ops/team を直に開く：運営の人の一覧の口 GET /api/v1/ops/members は 403 のまま、本文は「この権限では見えない」。左のメニューに運営の人は無い", async ({
    page,
    baseURL,
  }) => {
    const m = await mockOps(page);
    m.on.shell = () => capsShell(SIX);
    const team = await mockTeam(page);
    team.on.list = () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
    const list = page.waitForResponse(
      (r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/v1/ops/members",
    );
    await signInOps(page, local(baseURL), "/ops/team", 1440);
    expect((await list).status()).toBe(403);
    await expect(page.getByText("この権限では見えない", { exact: false }).first()).toBeVisible();
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(page.locator(`${MENU} a[href="/ops/team"]`)).toHaveCount(0);
  });

  test("K1563-UI-008 幅 375・できること 6 つ：左のバーは出ず、引き出しに同じ 4 つ。［配るもの］を押すと /ops/skills に移り引き出しが閉じる", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, SIX, "/ops", 375);
    await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
    await expect(page.locator(MENU)).toBeHidden();
    await expect(labels(page, DRAWER)).toHaveText(NAV_SIX);
    await items(page, DRAWER).filter({ hasText: "配るもの" }).click();
    await page.waitForURL((u) => u.pathname === "/ops/skills");
    await expect(page.locator(DRAWER)).toHaveCount(0);
  });

  test("K1563-UI-009 幅 768（字を隠すレール）・できること 6 つ：項目は 4 つで行き先は /ops・/ops/support・/ops/notices・/ops/skills", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, SIX, "/ops", 768);
    await expect(items(page)).toHaveCount(4);
    expect(await hrefs(page)).toEqual(HREF_SIX);
  });

  for (const w of [320, 375, 768, 1024, 1440])
    test(`K1563-UI-010 横にはみ出さない（幅 ${w}・できること 6 つ・できること 0 の /ops）`, async ({
      page,
      baseURL,
    }) => {
      const m = await signedIn(page, baseURL, SIX, "/ops", w);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      m.on.shell = () => capsShell([]);
      await reloadAnswered(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test.describe("K-1563 答えを待つ間・読めないとき", () => {
  test("K1563-UI-011 この PC に運営の印（前回のできること 6 つ）があり外枠の口を待つ間：左のメニューは残したできることの 4 つ（棒 0・数の印 0）。答え（できること 6 つ）でも 4 つで数の印が付き、請求・運営の人 は一度も描かれない（D-192.3）", async ({
    page,
  }) => {
    const m = await mockOps(page);
    m.on.shell = () => capsShell(SIX);
    await watchNav(page);
    await seed(page, keptOf(SIX));
    const release = await holdShell(page);
    await openOps(page);
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(skels(page)).toHaveCount(0);
    await expect(badges(page)).toHaveCount(0);
    release();
    await expect(items(page).filter({ hasText: "問い合わせ" }).locator(".k-nav-badge")).toHaveText("3");
    await expect(labels(page)).toHaveText(NAV_SIX);
    const s = await seen(page);
    for (const t of HIDDEN_SIX) expect(s, t).not.toContain(t);
  });

  test("K1563-UI-012 印が無く外枠の口を待つ間：メニューに棒 6・項目 0（K-1409 のまま）。答え（できること 6 つ）で 4 つになり、請求・運営の人 は一度も描かれない", async ({
    page,
  }) => {
    const m = await mockOps(page);
    m.on.shell = () => capsShell(SIX);
    await watchNav(page);
    await seed(page, null);
    const release = await holdShell(page);
    await openOps(page);
    await expect(skels(page)).toHaveCount(6);
    await expect(items(page)).toHaveCount(0);
    release();
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(skels(page)).toHaveCount(0);
    const s = await seen(page);
    for (const t of HIDDEN_SIX) expect(s, t).not.toContain(t);
  });

  test("K1563-UI-013 運営の印（前回のできること 6 つ）があり外枠の口が 503：残したできることの 4 つ・数の印 0・頁の見出しは出る。請求・運営の人 は一度も描かれず、後から増えも減りもしない。残した印は替わらない（D-192.3）", async ({
    page,
  }) => {
    const m = await mockOps(page);
    m.on.shell = () => ({ status: 503, body: { code: "E-PAGE-003" } });
    await watchNav(page);
    await seed(page, keptOf(SIX));
    await openOps(page);
    await expect(page.locator("#k-main h1").first()).toBeVisible();
    await expect.poll(() => shellCalls(m)).toBeGreaterThan(0);
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(badges(page)).toHaveCount(0);
    expect([...(await seen(page))].sort()).toEqual([...NAV_SIX].sort());
    expect(await storedMark(page)).toEqual(keptOf(SIX));
  });

  test("K1563-UI-014 運営の印（前回のできること 6 つ）があり外枠の口が網で切れる（abort）：UI-013 と同じ（残したできることの 4 つ・数の印 0・頁の見出し・請求・運営の人 は一度も描かれない・残した印は替わらない）", async ({
    page,
  }) => {
    const m = await mockOps(page);
    m.on.shell = () => "abort";
    await watchNav(page);
    await seed(page, keptOf(SIX));
    await openOps(page);
    await expect(page.locator("#k-main h1").first()).toBeVisible();
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(badges(page)).toHaveCount(0);
    expect([...(await seen(page))].sort()).toEqual([...NAV_SIX].sort());
    expect(await storedMark(page)).toEqual(keptOf(SIX));
  });

  test("K1563-UI-015 外枠の口が 200 でも operator.caps が並びでない（字の 1 つ・operator が無い）：答えが読めないので、入ったときの答え（できること 6 つ）で残した前回のできることの 4 つ。残した印は書き替えない（D-192.3）", async ({
    page,
    baseURL,
  }) => {
    const m = await signedIn(page, baseURL, SIX);
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect.poll(() => storedMark(page)).toEqual(keptOf(SIX));
    const base = shellOf();
    m.on.shell = () => ({ status: 200, body: { data: { ...base, operator: { member_id: MEMBER, caps: "inquiry" } } } });
    await reloadAnswered(page);
    await expect(labels(page)).toHaveText(NAV_SIX);
    expect(await storedMark(page)).toEqual(keptOf(SIX));
    const noOperator = Object.fromEntries(Object.entries(base).filter(([k]) => k !== "operator"));
    m.on.shell = () => ({ status: 200, body: { data: noOperator } });
    await reloadAnswered(page);
    await expect(labels(page)).toHaveText(NAV_SIX);
    expect(await storedMark(page)).toEqual(keptOf(SIX));
  });

  test("K1563-UI-021 caps を持たない古い印（K-1409 の形）があり外枠の口を待つ間：メニューの所に棒 6・項目 0（入り直しを求めない）。答え（できること 6 つ）で 4 つ・棒 0、請求・運営の人 は一度も描かれず、印は前回のできることを持つ形に書き直る（D-192.3）", async ({
    page,
  }) => {
    const m = await mockOps(page);
    m.on.shell = () => capsShell(SIX);
    await watchNav(page);
    await seed(page, OLD_KEPT);
    const release = await holdShell(page);
    await openOps(page);
    await expect(skels(page)).toHaveCount(6);
    await expect(items(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/ops");
    release();
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect(skels(page)).toHaveCount(0);
    const s = await seen(page);
    for (const t of HIDDEN_SIX) expect(s, t).not.toContain(t);
    await expect.poll(() => storedMark(page)).toEqual(keptOf(SIX));
  });

  for (const [kind, kept] of [
    ["caps を持たない古い印", OLD_KEPT],
    ["残した印が無い", null],
  ] as const)
    test(`K1563-UI-022 ${kind}で外枠の口が 503：メニューの所に棒 6・項目 0・数の印 0（項目は一度も描かれない）。頁の見出しは出る（D-192.3）`, async ({
      page,
    }) => {
      const m = await mockOps(page);
      m.on.shell = () => ({ status: 503, body: { code: "E-PAGE-003" } });
      await watchNav(page);
      await seed(page, kept);
      await openOps(page);
      await expect(page.locator("#k-main h1").first()).toBeVisible();
      await expect.poll(() => shellCalls(m)).toBeGreaterThan(0);
      await expect(skels(page)).toHaveCount(6);
      await expect(items(page)).toHaveCount(0);
      await expect(badges(page)).toHaveCount(0);
      expect(await seen(page)).toEqual([]);
    });

  for (const [kind, kept] of [
    ["残した印（前回のできることの全部）がある", keptOf(ALL)],
    ["残した印が無い", null],
  ] as const)
    test(`K1563-UI-023 ${kind}とき外枠の口が 503 で /ops/billing/template を開く：いまの場所は頁が渡した「請求」「請求書の型」のまま（答えの後の枝は Provider と crumbs を残す）。左のメニューは印ありなら 6 つ・印なしなら棒 6（D-192.3）`, async ({
      page,
    }) => {
      // 請求書の型の口の答えは問わない（ops-mock の既定の答え 501 で、頁は見出しと読めない形を出す）
      const m = await mockOps(page);
      m.on.shell = () => ({ status: 503, body: { code: "E-PAGE-003" } });
      await seed(page, kept);
      await openOps(page, "/ops/billing/template");
      await expect(page.locator("#k-main h1").first()).toHaveText("請求書の型");
      await expect.poll(() => shellCalls(m)).toBeGreaterThan(0);
      // 2 つ目からの li は区切りの字（span.k-crumb-sep・aria-hidden の「›」）を持つので、区切りを除いた字を見る
      await expect(page.locator(`${CRUMBS} li > :not(.k-crumb-sep)`)).toHaveText(["請求", "請求書の型"]);
      if (kept) {
        await expect(labels(page)).toHaveText(NAV_ALL);
        await expect(skels(page)).toHaveCount(0);
      } else {
        await expect(skels(page)).toHaveCount(6);
        await expect(items(page)).toHaveCount(0);
      }
      await expect(badges(page)).toHaveCount(0);
    });
});

test.describe("K-1563 できることが変わった直後", () => {
  test("K1563-UI-016 外した：全部を持つ人が /ops/team を開いた後に money・ops_people を外された。外枠の口を読み直すまで（頁の中で移るだけでは読み直さない）メニューは 6 つのまま。読み直した直後の 1 回は答えまで残した前回のできることの 6 つ（D-192.3）、答えで 請求・運営の人 が消えて 4 つになり、印も 6 つのできることに書き直る", async ({
    page,
    baseURL,
  }) => {
    const m = await mockOps(page);
    m.on.shell = () => capsShell(ALL);
    await mockTeam(page);
    await signInOps(page, local(baseURL), "/ops/team", 1440);
    await expect(labels(page)).toHaveText(NAV_ALL);
    await expect(page.locator(`${MENU} .k-nav-item[aria-current="page"]`)).toHaveText(/運営の人/);
    const before = shellCalls(m);
    const lists = () => m.calls.filter((c) => c.startsWith("GET /api/v1/ops/workspaces")).length;
    const listBefore = lists();
    m.on.shell = () => capsShell(SIX);
    await items(page).filter({ hasText: "ワークスペース" }).click();
    await page.waitForURL((u) => u.pathname === "/ops");
    await expect(page.locator("#k-main h1").first()).toBeVisible();
    // 移った先の頁が自分の口（全社の一覧）を呼び終えるのを待ってから、外枠の口の回数が増えていないことを見る
    await expect.poll(lists).toBeGreaterThan(listBefore);
    await expect.poll(() => shellCalls(m)).toBe(before);
    await expect(labels(page)).toHaveText(NAV_ALL);
    await expect.poll(() => storedMark(page)).toEqual(keptOf(ALL));
    const release = await holdShell(page);
    await page.reload();
    await expect(labels(page)).toHaveText(NAV_ALL);
    await expect(badges(page)).toHaveCount(0);
    release();
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect.poll(() => storedMark(page)).toEqual(keptOf(SIX));
  });

  test("K1563-UI-017 付けた：できること 6 つの人に money・ops_people が付いた。読み直すと 請求（数の印 2）と 運営の人 が出て 6 つ", async ({
    page,
    baseURL,
  }) => {
    const m = await signedIn(page, baseURL, SIX);
    await expect(labels(page)).toHaveText(NAV_SIX);
    m.on.shell = () => capsShell(ALL);
    await reloadAnswered(page);
    await expect(labels(page)).toHaveText(NAV_ALL);
    await expect(items(page).filter({ hasText: "請求" }).locator(".k-nav-badge")).toHaveText("2");
  });
});

test.describe("K-1563 守り・下絵", () => {
  test("K1563-UI-018 答えの後の置き場：kaname.shell-view-ops は { v: 1, member_id, caps } だけ（caps は答えの operator.caps の並びのまま・数やほかの欄は置かない・D-192.3）", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, SIX);
    await expect(labels(page)).toHaveText(NAV_SIX);
    await expect.poll(() => storedMark(page)).toEqual(keptOf(SIX));
  });

  test("K1563-UI-019 右上（K-1915 で書き替え）：できること 0 の人でも、自分のメニューは開いて名前と「ログアウト」が出る・探す欄は打てる。鈴は問い合わせを見られないので押せない形のまま", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, []);
    const me = page.getByRole("button", { name: "高本 聖斗のメニュー", exact: true });
    await expect(me).not.toHaveAttribute("aria-disabled", "true");
    await me.click();
    await expect(page.getByRole("menuitem", { name: "ログアウト", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('form[role="search"] input[name="q"]')).toBeEnabled();
    await expect(page.locator("button.k-bell")).toHaveAttribute("aria-disabled", "true");
  });

  test("K1915-UI-001 できること 6 つの人：探す欄に「ミナト」と打って Enter で /ops?q=ミナト へ。鈴は /ops/support へのリンク", async ({
    page,
    baseURL,
  }) => {
    await signedIn(page, baseURL, SIX);
    await expect(page.locator("a.k-bell")).toHaveAttribute("href", "/ops/support");
    const box = page.locator('form[role="search"] input[name="q"]');
    await box.fill("ミナト");
    await box.press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("ミナト");
    expect(new URL(page.url()).pathname).toBe("/ops");
  });

  for (const [id, caps] of [
    ["op-nav-six", SIX],
    ["op-nav-inquiry", ["inquiry"]],
    ["op-nav-none", [] as string[]],
  ] as const)
    for (const w of [1440, 375])
      test(`K1563-UI-020 下絵 ${id} と本番（同じできること・幅 ${w}）：左のメニュー（375 は引き出し）の項目の字の並び・運営の人の行の有無・下の注記の有無が同じ。どちらも横溢れ 0`, async ({
        page,
        baseURL,
      }) => {
        const nav = w < 768 ? DRAWER : MENU;
        const shape = async () => ({
          labels: await labels(page, nav).allInnerTexts(),
          team: await items(page, nav).filter({ hasText: "運営の人" }).count(),
          note: await page.locator(nav).getByText(NOTE, { exact: true }).count(),
        });
        await page.setViewportSize({ width: w, height: w < 768 ? 812 : 900 });
        expect((await page.goto(`/dev/mock/f12-ops/${id}`))?.status()).toBe(200);
        await expect(labels(page, nav).first()).toBeAttached();
        const drawn = await shape();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await signedIn(page, baseURL, [...caps], "/ops", w);
        if (w < 768) await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
        await expect(labels(page, nav)).toHaveCount(drawn.labels.length);
        expect(await shape()).toEqual(drawn);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      });
});
