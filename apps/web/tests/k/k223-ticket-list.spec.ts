// K-223「チケットの一覧の画面をキャンバスに合わせる」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：04_design/canvas の OnHome（はじめて・0 件）・Main（自分に関わるもの）・List（グループで絞った一覧）。
//   口（API）は網の手前（page.route）で差し替える。一覧の口の形は K-92（GET /api/v1/tickets：view・q・scope_id・limit・cursor →
//   { data: [{ id, number, title, kind, stage, assignee, delegated_to_clone, due_on, overdue, updated_at, parent_ticket_id, depth }], meta: { next_cursor } }）。
//   本人の Bridge（127.0.0.1:38617）に届かせない（網の手前で 404）。
//   期待は決める人の答えのおすすめ（K-223.md の決定ログ）：見え方のタブは キャンバスの 5 つを出し、作っていない 3 つ（概要・カレンダー・ガント）は押せない／
//   空の箱の従ボタン「分身と話して作る」とおすすめは出さない／はじめにやることと 1900 の右の欄は口ができるまで出さない／ようこそは名前だけ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import {
  compareFonts,
  compareRows,
  loadedFonts,
  mismatches,
  readVals,
  type FidelityPair,
} from "../../../../scripts/ci/fidelity_compare.mjs";
import { FIDELITY_STATES, routeCanvasFonts } from "../_lib/fidelity-states";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const API_RE = /\/api\/(v1|auth-ext|auth)\//;
const WS = "aaaaaaaa-0000-4000-8000-000000000001";
const ME = "11111111-0000-4000-8000-000000000001";
const SALES = "22222222-0000-4000-8000-000000000001";
const TASK = "44444444-0000-4000-8000-000000000001";
const WIDTHS = [320, 375, 768, 1024, 1440] as const;

type Reply = { status: number; body: unknown };
const ok = (data: unknown, meta: Record<string, unknown> = {}): Reply => ({ status: 200, body: { data, meta } });
const idOf = (i: number) => `0193c5a0-0000-7000-8000-${String(100000000000 + i).slice(1)}`;
const item = (i: number, o: Record<string, unknown> = {}) => ({
  id: idOf(i),
  number: `EG-${100 + i}`,
  title: `チケット ${i}`,
  kind: { id: TASK, name: "タスク" },
  stage: { id: "st", name: "未着手", key: "todo" },
  assignee: { id: ME, display_name: "高本" },
  delegated_to_clone: false,
  due_on: "2026-12-01",
  overdue: false,
  updated_at: "2026-11-15T00:00:00Z",
  parent_ticket_id: null,
  depth: 1,
  ...o,
});
const items = (n: number, from = 1) => Array.from({ length: n }, (_, k) => item(from + k));

/** はじめにやることの口（K-250：GET /api/v1/me/setup-tasks）の 1 件 */
interface SetupTask {
  key: string;
  label: string;
  desc: string;
  done: boolean;
  href: string;
}
const TASKS: SetupTask[] = [
  { key: "passkey", label: "パスキーを付ける", desc: "登録のときに付けました", done: true, href: "/mfa-setup" },
  { key: "pc", label: "PC をつなぐ", desc: "分身はあなたの PC で動く。つなぐまで、分身は話すだけで実行はしない", done: false, href: "/setup/bridge" },
  { key: "credentials", label: "ログイン情報を預ける", desc: "分身に使わせるメール・サービスのログイン。値は誰にも見せない", done: false, href: "/settings/credentials" },
];
/** 使えない状態の不透明度（正本の components.state-disabled・外枠のチケットが足す） */
const DISABLED_OPACITY = "0.55";

interface Mock {
  writable: string[];
  tasks: SetupTask[];
  dismissed: boolean;
  dismissCalls: number;
  /** 一覧の口のほかに呼ばれた口（押せない物が口を呼ばないことを見る） */
  otherCalls: string[];
  /** 一覧の口の答え（問い合わせを見て返す） */
  list: (q: URLSearchParams, call: number) => Reply | Promise<Reply>;
  listCalls: URLSearchParams[];
}

async function mockApi(page: Page, o: Partial<Mock> = {}): Promise<Mock> {
  const m: Mock = {
    writable: [SALES],
    tasks: TASKS,
    dismissed: false,
    dismissCalls: 0,
    otherCalls: [],
    list: () => ok(items(3), { next_cursor: null }),
    listCalls: [],
    ...o,
  };
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS}`);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(API_RE, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const p = u.pathname;
    let r: Reply = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
    if (p === "/api/auth/get-session")
      r = {
        status: 200,
        body: {
          session: { id: "s1", userId: ME, token: "t", expiresAt: "2099-01-01T00:00:00Z" },
          user: { id: ME, email: "me@example.com", name: "高本", emailVerified: true },
        },
      };
    else if (p === "/api/auth-ext/me")
      r = ok({ member_id: ME, tenant_id: WS, display_name: "高本", role_id: "owner", scope_id: null });
    else if (p === "/api/v1/scopes")
      r = ok([{ id: SALES, name: "営業", tenant_id: WS, ticket_prefix: "EG" }], { limit: 200, writable: m.writable });
    else if (p === "/api/v1/ticket_kinds")
      r = ok([{ id: TASK, name: "タスク", sections: [] }], { limit: 50 });
    else if (p === "/api/v1/members") r = ok([{ id: ME, display_name: "高本", kind_id: "human" }], { limit: 200 });
    else if (p === "/api/v1/approvals/queue") r = ok([], { limit: 1, counts: { total: 0 }, cursor: null });
    else if (p === "/api/v1/bridge/devices") r = ok([]);
    else if (p === "/api/v1/me/ticket-drafts") r = ok([]);
    else if (p === "/api/v1/me/setup-tasks") r = ok(m.tasks, { dismissed: m.dismissed });
    else if (p === "/api/v1/me/setup-tasks/dismiss" && req.method() === "POST") {
      m.dismissCalls += 1;
      m.dismissed = true;
      r = { status: 204, body: null };
    }
    if (req.method() !== "GET" || !["/api/v1/tickets", "/api/v1/me/setup-tasks"].includes(p)) m.otherCalls.push(`${req.method()} ${p}`);
    else if (p === "/api/v1/tickets" && req.method() === "GET") {
      m.listCalls.push(u.searchParams);
      r = await m.list(u.searchParams, m.listCalls.length);
    } else if (/^\/api\/v1\/tickets\/[^/]+$/.test(p)) {
      const id = p.split("/").pop()!;
      const n = Number(id.slice(-11));
      r = ok({
        ticket: { id, number: `EG-${100 + n}`, title: `チケット ${n}`, due_on: null, start_on: null, priority: "mid" },
        sections: [{ key: "purpose", label: "目的", body: { text: "目的の本文" }, version: 1 }],
        kind: { name: "タスク" },
        stage: { name: "未着手" },
        assignee: { display_name: "高本" },
      });
    } else if (/^\/api\/v1\/tickets\/[^/]+\/runs$/.test(p)) r = ok([]);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

async function open(page: Page, path = "/tickets", width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  const res = await page.goto(path);
  expect(res?.status()).toBe(200);
}
const head = (page: Page) => page.locator("header.k-page-head");
const views = (page: Page) => page.getByRole("navigation", { name: "チケットの見え方" });
const table = (page: Page) => page.getByRole("table", { name: "チケットの一覧" });
const rowsOf = (page: Page) => table(page).locator("tbody tr");
const css = (page: Page, sel: string, prop: string) =>
  page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const gate = () => {
  let release!: () => void;
  const wait = new Promise<void>((r) => (release = r));
  return { wait, open: () => release() };
};

test("K223-UI-001 帯：白い帯の中に h1「チケット」18px・700 と「すべてのグループ」。帯に「＋ チケットを作る」は無い（主は 1 つ）", async ({
  page,
}) => {
  await mockApi(page);
  await open(page);
  const h1 = head(page).locator("h1");
  await expect(h1).toHaveText("チケット");
  expect(await css(page, "header.k-page-head h1", "font-size")).toBe("18px");
  expect(await css(page, "header.k-page-head h1", "font-weight")).toBe("700");
  expect(await css(page, "header.k-page-head", "background-color")).toBe("rgb(255, 255, 255)");
  await expect(head(page)).toContainText("すべてのグループ");
  await expect(head(page).getByRole("button", { name: /チケットを作る/ })).toHaveCount(0);
});

test("K223-UI-002 見え方のタブ：自分に関わるもの（今いる）・概要・一覧・カレンダー・ガントの順。概要・カレンダー・ガントは押せない（title に準備中）", async ({
  page,
}) => {
  await mockApi(page);
  await open(page);
  const names = await views(page)
    .locator(":scope > *")
    .evaluateAll((els) => els.map((e) => e.textContent?.trim()));
  expect(names).toEqual(["自分に関わるもの", "概要", "一覧", "カレンダー", "ガント"]);
  await expect(views(page).getByRole("link", { name: "自分に関わるもの" })).toHaveAttribute("aria-current", "page");
  for (const name of ["概要", "カレンダー", "ガント"]) {
    await expect(views(page).getByRole("link", { name }), name).toHaveCount(0);
    const it = views(page).locator('[aria-disabled="true"]', { hasText: name });
    await expect(it, name).toHaveCount(1);
    expect(await it.getAttribute("title"), name).toContain("準備中");
    expect(await it.evaluate((e) => getComputedStyle(e).opacity), name).toBe(DISABLED_OPACITY);
    const before = page.url();
    await it.click({ force: true });
    expect(page.url(), name).toBe(before);
  }
});

test("K223-UI-003 「一覧」を押すと口に view=all・URL が ?view=all・一覧が今いるタブ。再読み込みしても一覧のまま", async ({
  page,
}) => {
  const m = await mockApi(page);
  await open(page);
  await views(page).getByRole("link", { name: "一覧" }).click();
  await expect(page).toHaveURL(/\/tickets\?view=all$/);
  await expect(views(page).getByRole("link", { name: "一覧" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => m.listCalls.at(-1)?.get("view")).toBe("all");
  await page.reload();
  await expect(views(page).getByRole("link", { name: "一覧" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => m.listCalls.at(-1)?.get("view")).toBe("all");
});

test("K223-UI-004 タブを素早く切り替える：遅れて届いた前のタブの答えで上書きしない", async ({ page }) => {
  const slow = gate();
  await mockApi(page, {
    list: async (q) => {
      if ((q.get("view") ?? "mine") === "mine") {
        await slow.wait;
        return ok([item(1, { title: "自分の分" })], { next_cursor: null });
      }
      return ok([item(2, { title: "全部の分" })], { next_cursor: null });
    },
  });
  await open(page);
  await views(page).getByRole("link", { name: "一覧" }).click();
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(table(page)).toContainText("全部の分");
  const late = page.waitForResponse((r) => r.url().includes("/api/v1/tickets") && !r.url().includes("view=all"));
  slow.open();
  await late;
  await expect(table(page)).toContainText("全部の分");
  await expect(table(page)).not.toContainText("自分の分");
});

test("K223-UI-005 表：列の見出しは 番号・題名・種別・状態・担当者・期限・更新 の 7 つ。行は口の答えの並び・番号はリンク", async ({
  page,
}) => {
  await mockApi(page, { list: () => ok([item(3), item(1), item(2)], { next_cursor: null }) });
  await open(page);
  const heads = await table(page).getByRole("columnheader").allInnerTexts();
  expect(heads.map((h) => h.trim())).toEqual(["番号", "題名", "種別", "状態", "担当者", "期限", "更新"]);
  const numbers = await rowsOf(page).locator("td:first-child").allInnerTexts();
  expect(numbers.map((x) => x.trim())).toEqual(["EG-103", "EG-101", "EG-102"]);
  await expect(rowsOf(page).first().getByRole("link", { name: "EG-103" })).toHaveAttribute("href", `/tickets/${idOf(3)}`);
});

test("K223-UI-006 期限切れの行だけに炎の印（読み上げ「期限切れ」）", async ({ page }) => {
  await mockApi(page, { list: () => ok([item(1, { overdue: true, due_on: "2026-11-01" }), item(2)], { next_cursor: null }) });
  await open(page);
  await expect(rowsOf(page).nth(0).getByLabel("期限切れ")).toHaveCount(1);
  await expect(rowsOf(page).nth(1).getByLabel("期限切れ")).toHaveCount(0);
});

test("K223-UI-007 AI に任せている行：担当者の列に「高本のAI」とロボットの印", async ({ page }) => {
  await mockApi(page, { list: () => ok([item(1, { delegated_to_clone: true })], { next_cursor: null }) });
  await open(page);
  const cell = rowsOf(page).first().locator("td").nth(4);
  await expect(cell).toHaveText(/高本のAI/);
  await expect(cell.locator("svg")).toHaveCount(1);
});

test("K223-UI-008 もっと見る：50 件 → 押すと 51 件・次が無ければ消える。2 回押しても口は 1 回", async ({ page }) => {
  const m = await mockApi(page, {
    list: (q) =>
      q.get("cursor") ? ok([item(51)], { next_cursor: null }) : ok(items(50), { next_cursor: "c1" }),
  });
  await open(page);
  await expect(rowsOf(page)).toHaveCount(50);
  const more = page.getByRole("button", { name: "もっと見る" });
  await more.dblclick();
  await expect(rowsOf(page)).toHaveCount(51);
  await expect(more).toHaveCount(0);
  expect(m.listCalls.filter((q) => q.get("cursor") === "c1")).toHaveLength(1);
});

test("K223-UI-009 もっと見るが失敗：読んだ 50 件は残り「もう一度」。押すと次の分が足される", async ({ page }) => {
  let fail = true;
  await mockApi(page, {
    list: (q) => {
      if (!q.get("cursor")) return ok(items(50), { next_cursor: "c1" });
      if (fail) return { status: 503, body: { error: "unavailable", code: "E-PAGE-007" } };
      return ok([item(51)], { next_cursor: null });
    },
  });
  await open(page);
  await page.getByRole("button", { name: "もっと見る" }).click();
  const again = page.getByRole("button", { name: "もう一度" });
  await expect(again).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(50);
  fail = false;
  await again.click();
  await expect(rowsOf(page)).toHaveCount(51);
});

test("K223-UI-010 幅 1440 で行を押す：一覧の右に詳細が開き URL が ?open=<番号>・列は 7 つのまま", async ({ page }) => {
  await mockApi(page);
  await open(page);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expect(page).toHaveURL(/\/tickets\?open=EG-101$/);
  const side = page.getByRole("complementary", { name: "チケットの詳細" });
  await expect(side).toContainText("チケット 1");
  const t = await table(page).boundingBox();
  const s = await side.boundingBox();
  expect(s!.x).toBeGreaterThanOrEqual(t!.x + t!.width - 1);
  await expect(table(page).getByRole("columnheader")).toHaveCount(7);
});

test("K223-UI-011 幅 1200 で行を押す：詳細が右に開き、列は 番号・題名・種別・状態・担当者 の 5 つ・左のメニューは 56px", async ({
  page,
}) => {
  await mockApi(page);
  await open(page, "/tickets", 1200);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expect(page.getByRole("complementary", { name: "チケットの詳細" })).toBeVisible();
  const heads = (await table(page).getByRole("columnheader").allInnerTexts()).map((h) => h.trim());
  expect(heads).toEqual(["番号", "題名", "種別", "状態", "担当者"]);
  const nav = page.getByRole("navigation", { name: "メニュー", exact: true });
  await expect.poll(() => nav.evaluate((e) => Math.round(e.getBoundingClientRect().width))).toBe(56);
});

test("K223-UI-012 幅 768 で行を押す：/tickets/<id> に移る", async ({ page }) => {
  await mockApi(page);
  await open(page, "/tickets", 768);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expect(page).toHaveURL(new RegExp(`/tickets/${idOf(1)}$`));
});

test("K223-UI-013 題名か番号で絞る欄：続けて打っても口は打ち終わってから 1 回（最後の字で）・答えの 1 件だけが出る", async ({ page }) => {
  const m = await mockApi(page, {
    list: (q) => {
      const word = q.get("q") ?? "";
      return word === "" ? ok(items(3), { next_cursor: null }) : ok(word === "EG-102" ? [item(2)] : [item(9)], { next_cursor: null });
    },
  });
  await open(page);
  await views(page).getByRole("link", { name: "一覧" }).click();
  await expect(rowsOf(page)).toHaveCount(3);
  const before = m.listCalls.length;
  await page.getByRole("textbox", { name: "題名か番号で絞る" }).pressSequentially("EG-102", { delay: 30 });
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(table(page)).toContainText("EG-102");
  const typed = m.listCalls.slice(before).map((q) => q.get("q"));
  expect(typed).toEqual(["EG-102"]);
  expect(m.listCalls.at(-1)?.get("view")).toBe("all");
});

test("K223-UI-014 0 件・書ける人（はじめて）：あいさつは名前だけ・点線の箱の真ん中に「まだチケットはありません」・主「＋ チケットを作る」1 つ（押すと作る面）・従「分身と話して作る」と 3 つの提案も在る", async ({
  page,
}) => {
  await mockApi(page, { list: () => ok([], { next_cursor: null }) });
  await open(page);
  await expect(page.getByText("ようこそ、高本さん")).toBeVisible();
  await expect(page.getByText("ワークスペースができました")).toHaveCount(0); // 会社の名前を出さない（D-145.4）
  const empty = page.locator('[data-state="empty"]');
  await expect(empty.getByRole("heading", { name: "まだチケットはありません" })).toBeVisible();
  expect(await css(page, '[data-state="empty"]', "border-top-style")).toBe("dashed");
  const create = empty.getByRole("button", { name: "＋ チケットを作る" });
  await expect(create).toHaveCount(1);
  await expect(empty.getByText("分身と話して作る")).toHaveCount(1);
  for (const t of ["今月の請求書を送る", "問い合わせに返す", "見積を作る"]) await expect(empty.getByText(t), t).toHaveCount(1);
  await expect(page.locator("main").getByRole("button", { name: "＋ チケットを作る" })).toHaveCount(1);
  await create.click();
  await expect(page).toHaveURL(/\/tickets\?new=1$/);
});

test("K223-UI-015 0 件・閲覧のみの人：空の箱に作るボタンが無い", async ({ page }) => {
  await mockApi(page, { writable: [], list: () => ok([], { next_cursor: null }) });
  await open(page);
  const empty = page.locator('[data-state="empty"]');
  await expect(empty.getByRole("heading", { name: "まだチケットはありません" })).toBeVisible();
  await expect(empty.getByRole("button")).toHaveCount(0);
});

for (const status of [500, 503, 501]) {
  test(`K223-UI-016 一覧の口が ${status}：「読み込めませんでした」ともう一度。「まだチケットはありません」は出ない（D-142.2）`, async ({ page }) => {
    let fail = true;
    await mockApi(page, {
      list: () => (fail ? { status, body: { error: "x", code: "E-PAGE-007" } } : ok(items(2), { next_cursor: null })),
    });
    await open(page);
    await expect(page.getByText("読み込めませんでした")).toBeVisible();
    await expect(page.getByText("まだチケットはありません")).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "もう一度" }).click();
    await expect(rowsOf(page)).toHaveCount(2);
  });
}

test("K223-UI-017 読み込み中：帯とタブはすぐ出て、文言は 3 秒たっても終わらないときだけ（D-144.8）", async ({ page }) => {
  const slow = gate();
  await page.clock.install();
  await mockApi(page, {
    list: async () => {
      await slow.wait;
      return ok(items(1), { next_cursor: null });
    },
  });
  await open(page);
  await expect(head(page).locator("h1")).toHaveText("チケット");
  await expect(views(page)).toBeVisible();
  await page.clock.runFor(2900);
  await expect(page.getByText("読み込んでいます")).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(page.getByText("読み込んでいます…")).toBeVisible();
  slow.open();
  await expect(rowsOf(page)).toHaveCount(1);
});

test("K223-UI-018 ログインしていない：/tickets を開くと /login?next=%2Ftickets に移る", async ({ page }) => {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(API_RE, (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ code: "UNAUTHENTICATED" }) }),
  );
  await page.goto("/tickets");
  await expect(page).toHaveURL(/\/login\?next=%2Ftickets$/);
});

test("K223-UI-019 もっと見るでログインが切れた（401）：「ログインが切れました」・読んだ 50 件は残る", async ({ page }) => {
  await mockApi(page, {
    list: (q) =>
      q.get("cursor")
        ? { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } }
        : ok(items(50), { next_cursor: "c1" }),
  });
  await open(page);
  await page.getByRole("button", { name: "もっと見る" }).click();
  await expect(page.getByText("ログインが切れました")).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(50);
});

test("K223-UI-020 題名に HTML とスクリプト：文字として出し、要素は増えない", async ({ page }) => {
  const evil = '<img src=x onerror="window.__k223=1"><b>太字</b>';
  await mockApi(page, { list: () => ok([item(1, { title: evil })], { next_cursor: null }) });
  await open(page);
  await expect(table(page)).toContainText(evil);
  await expect(table(page).locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __k223?: number }).__k223)).toBeUndefined();
});

test("K223-UI-021 作った後に一覧へ戻ると、読み直して作った 1 件が出る", async ({ page }) => {
  let made = false;
  await mockApi(page, {
    list: () => ok(made ? [item(7, { title: "作った 1 件" })] : [], { next_cursor: null }),
  });
  await open(page);
  await expect(page.getByText("まだチケットはありません")).toBeVisible();
  made = true;
  await page.goto("/tickets");
  await expect(table(page)).toContainText("作った 1 件");
});

test("K223-UI-022 グループで絞った一覧（/tickets?scope=<id>）：h1 はグループの名前・口に scope_id", async ({ page }) => {
  const m = await mockApi(page);
  await open(page, `/tickets?scope=${SALES}`);
  await expect(head(page).locator("h1")).toHaveText("営業");
  await expect.poll(() => m.listCalls.at(-1)?.get("scope_id")).toBe(SALES);
});

test("K223-UI-023 一覧（51 件）と横の詳細を開いた形を 320・375・768・1024・1440 で開き、どれも横溢れ 0", async ({ page }) => {
  test.setTimeout(120_000);
  await mockApi(page, { list: (q) => (q.get("cursor") ? ok([item(51)]) : ok(items(50), { next_cursor: "c1" })) });
  const bad: string[] = [];
  for (const w of WIDTHS)
    for (const path of ["/tickets", "/tickets?view=all", "/tickets?open=EG-101"]) {
      await open(page, path, w);
      await expect(rowsOf(page)).toHaveCount(50);
      const o = await overflowX(page);
      if (o !== 0) bad.push(`${path} 幅 ${w}：${o}px`);
    }
  expect(bad).toEqual([]);
});

test("K223-UI-024 幅 375・1440：本文の押せるもの（タブ・行のリンク・もっと見る・絞る欄）は 24px 以上", async ({ page }) => {
  await mockApi(page, { list: () => ok(items(50), { next_cursor: "c1" }) });
  for (const w of [375, 1440]) {
    await open(page, "/tickets", w);
    await expect(rowsOf(page)).toHaveCount(50);
    const small = await page.$$eval("#k-main a[href], #k-main button, #k-main input", (els) =>
      els
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24);
        })
        .map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim()),
    );
    expect(small, `幅 ${w}`).toEqual([]);
  }
});

interface Group {
  id: string;
  canvas: string;
  app: string;
  state: string;
  widths: number[];
  pairs: FidelityPair[];
  owner: string;
  enrolled: boolean;
}
const CFG = JSON.parse(readFileSync(join(ROOT, "04_design/fidelity.json"), "utf8")) as { groups: Group[] };
const MINE = ["tickets-first", "tickets-main", "tickets-list"] as const;

for (const id of MINE) {
  const g = CFG.groups.find((x) => x.id === id);
  for (const w of g?.widths ?? [1440]) {
    test(`K223-UI-026 ${id}（${g?.canvas ?? "?"}）幅 ${w}：組が enrolled・持ち主 K-223・鍵が在り、組の値と読み込んだ書体がキャンバスと同じ`, async ({ browser }) => {
      expect(g, id).toBeTruthy();
      expect(g!.enrolled, `${id} が enrolled`).toBe(true);
      expect(g!.owner, id).toBe("K-223");
      expect(FIDELITY_STATES[g!.state], `${id} の state ${g!.state}`).toBeTruthy();
      const canvasPage = await browser.newPage({ viewport: { width: w, height: 1000 }, colorScheme: "light" });
      await routeCanvasFonts(canvasPage);
      await canvasPage.goto(pathToFileURL(join(ROOT, `04_design/canvas/${g!.canvas}.dc.html`)).href);
      for (const p of g!.pairs) await canvasPage.locator(p.canvas).first().waitFor({ state: "visible" });
      await canvasPage.evaluate(() => document.fonts.ready);
      const canvasVals = await readVals(canvasPage, g!.pairs, "canvas");
      const canvasFonts = await loadedFonts(canvasPage);
      await canvasPage.close();

      const appPage = await browser.newPage({ viewport: { width: w, height: 1000 }, colorScheme: "light" });
      await appPage.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
      await FIDELITY_STATES[g!.state]!(appPage, g!.app);
      for (const p of g!.pairs) await appPage.locator(p.app).first().waitFor({ state: "visible" });
      await appPage.evaluate(() => document.fonts.ready);
      const appVals = await readVals(appPage, g!.pairs, "app");
      const appFonts = await loadedFonts(appPage);
      await appPage.close();

      const rows = [...compareRows(g!.pairs, canvasVals, appVals), compareFonts(canvasFonts, appFonts)];
      const bad = rows.filter((r) => !r.ok).map((r) => `${r.part}・${r.prop}：キャンバス ${r.canvas} ／ 画面 ${r.app}`);
      expect(mismatches(rows), bad.join("\n")).toBe(0);
    });
  }
}

test("K223-UI-025 はじめにやること（0 件の画面の右の列）：見出しと「1 ／ 3」・3 つの項目の名前と説明・済みは ✓・まだの物の「つなぐ」「預ける」を押すとその画面へ", async ({
  page,
}) => {
  await mockApi(page, { list: () => ok([], { next_cursor: null }) });
  await open(page);
  const box = page.getByRole("region", { name: "はじめにやること" });
  await expect(box.getByRole("heading", { name: "はじめにやること" })).toBeVisible();
  await expect(box).toContainText("1 ／ 3");
  for (const t of TASKS) {
    await expect(box, t.label).toContainText(t.label);
    await expect(box, t.label).toContainText(t.desc);
  }
  const done = box.locator('[data-done="true"]');
  await expect(done).toHaveCount(1);
  await expect(done).toContainText("✓");
  await expect(done.getByRole("link")).toHaveCount(0);
  await box.getByRole("link", { name: "つなぐ" }).click();
  await expect(page).toHaveURL(/\/setup\/bridge$/);
  await page.goBack();
  await box.getByRole("link", { name: "預ける" }).click();
  await expect(page).toHaveURL(/\/settings\/credentials$/);
});

test("K223-UI-027 0 件の画面の「分身と話して作る」と 3 つの提案は押せない：押しても・Enter でも移らず口も呼ばない・aria-disabled・グレー（D-145.2）", async ({
  page,
}) => {
  const m = await mockApi(page, { list: () => ok([], { next_cursor: null }) });
  await open(page);
  const empty = page.locator('[data-state="empty"]');
  const before = page.url();
  for (const t of ["分身と話して作る", "今月の請求書を送る", "問い合わせに返す", "見積を作る"]) {
    const it = empty.locator('[aria-disabled="true"]', { hasText: t });
    await expect(it, t).toHaveCount(1);
    await expect(empty.getByRole("link", { name: t }), t).toHaveCount(0);
    expect(await it.evaluate((e) => getComputedStyle(e).opacity), t).toBe(DISABLED_OPACITY);
    await it.click({ force: true });
    await it.press("Enter");
    expect(page.url(), t).toBe(before);
  }
  expect(m.otherCalls.filter((c) => !c.startsWith("GET "))).toEqual([]);
});

test("K223-UI-028 はじめにやることを「いまは閉じる」：閉じる口を 1 回呼び、箱が消える。開き直しても出ない。全部済んだ人・一覧にチケットが在る画面には出ない", async ({
  page,
}) => {
  const m = await mockApi(page, { list: () => ok([], { next_cursor: null }) });
  await open(page);
  const box = page.getByRole("region", { name: "はじめにやること" });
  await box.getByRole("button", { name: "いまは閉じる" }).click();
  await expect(box).toHaveCount(0);
  expect(m.dismissCalls).toBe(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "まだチケットはありません" })).toBeVisible();
  await expect(page.getByRole("region", { name: "はじめにやること" })).toHaveCount(0);

  const all = await page.context().newPage();
  await mockApi(all, { list: () => ok([], { next_cursor: null }), tasks: TASKS.map((t) => ({ ...t, done: true })) });
  await open(all);
  await expect(all.getByRole("heading", { name: "まだチケットはありません" })).toBeVisible();
  await expect(all.getByRole("region", { name: "はじめにやること" })).toHaveCount(0);

  const some = await page.context().newPage();
  await mockApi(some);
  await open(some);
  await expect(some.getByRole("table", { name: "チケットの一覧" }).locator("tbody tr")).toHaveCount(3);
  await expect(some.getByRole("region", { name: "はじめにやること" })).toHaveCount(0);
});

for (const w of [1440, 1900]) {
  test(`K223-UI-029 幅 ${w}：右の列は本文の右に在り幅 340 以下。「いつでもできること」の 3 つはグレーで押せない・ひな形の行は固定の字だけで値は空`, async ({
    page,
  }) => {
    await mockApi(page, { list: () => ok([], { next_cursor: null }) });
    await open(page, "/tickets", w);
    const col = page.locator("aside.k-list-side");
    const body = (await page.locator('[data-state="empty"]').boundingBox())!;
    const c = (await col.boundingBox())!;
    expect(c.x).toBeGreaterThanOrEqual(body.x + body.width);
    expect(c.width).toBeLessThanOrEqual(340);
    const any = col.getByRole("region", { name: "いつでもできること" });
    for (const t of ["メンバーを招く", "ナレッジのページを書く", "チケットの形を自社に合わせる"]) {
      const it = any.locator('[aria-disabled="true"]', { hasText: t });
      await expect(it, t).toHaveCount(1);
      await expect(any.getByRole("link", { name: t }), t).toHaveCount(0);
      expect(await it.evaluate((e) => getComputedStyle(e).opacity), t).toBe(DISABLED_OPACITY);
    }
    const tpl = any.locator("[data-part=\"template\"]");
    await expect(tpl).toContainText("のひな形");
    await expect(tpl.locator("[data-value]")).toHaveCount(4);
    for (const v of await tpl.locator("[data-value]").allInnerTexts()) expect(v.trim()).toBe("");
  });
}
