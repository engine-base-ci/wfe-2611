// K-1934「運営の 1 社の画面：中を見ている間の［開く（見るだけ）］（DEV-18・D-192.17）」の画面の試験（実 Chrome）。
//   的：中を見ている間の箱の［開く（見るだけ）］→ 一覧（GET /api/v1/ops/workspaces/:id/peek_items?kind=…）→ 行の［開く］→ 1 件（GET /api/v1/ops/peek_items/:id・本文まで）。
//   見るだけ：小窓に変えるボタンは無い。口は小窓を開いたときに 1 回だけ（読むたびに記録が残るので読み直さない）。
//   口は網の手前で差し替える（ops-mock.ts・ops-ws-mock.ts の後ろに、この葉の 2 つの口を足す）。行 ID は 11_tickets/K-1934.md の表と 1 対 1。
import { expect, test, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { mockWs } from "./ops-ws-mock";
import { WS_ID, wsOf } from "./ops-ws-answers";

const PATH = `/ops/tenants/${WS_ID}`;
const CAPS = ["inquiry", "money", "peek", "stop", "notice"];
const PEEK_ID = "0193c5a0-0000-7000-8000-000000193401";
const T1 = "0193c5a0-0000-7000-8000-000000193411";
const T2 = "0193c5a0-0000-7000-8000-000000193412";
const ROWS = [
  {
    id: T1,
    kind: "tickets",
    ref: "MN-41",
    title: "請求書の送付先を変えて送る",
    state: "作業中",
    person: "湊 さくら",
    at: "2026-11-02T01:00:00Z",
  },
  {
    id: T2,
    kind: "tickets",
    ref: "MN-40",
    title: "10 月分の経費をまとめる",
    state: "未着手",
    person: null,
    at: "2026-11-01T01:00:00Z",
  },
];
const para = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const ITEM = {
  ...ROWS[0]!,
  workspace_id: WS_ID,
  sections: [
    { key: "body", body: { type: "doc", content: [para("送付先を経理の担当に変える。"), para("10 月分を送り直す")] } },
  ],
  note: null,
};
type Reply = { status: number; body: unknown };
interface PeekMock {
  calls: string[];
  list: (kind: string | null) => Reply;
  item: (id: string) => Reply;
}
const inMin = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
const dialog = (page: Page, title: string) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const count = (m: PeekMock, head: string) => m.calls.filter((c) => c.startsWith(head)).length;
const LIST = `GET /api/v1/ops/workspaces/${WS_ID}/peek_items`;
const ONE = `GET /api/v1/ops/peek_items/${T1}`;

async function open(page: Page, baseURL: string | undefined, peeking = true): Promise<PeekMock> {
  const ops = await mockOps(page);
  ops.on.shell = () => ({ status: 200, body: { data: shellOf({ operator: { member_id: "op", caps: CAPS } }) } });
  const ws = await mockWs(page);
  if (peeking)
    ws.on.ws = () => ({
      status: 200,
      body: { data: wsOf({ peek: { id: PEEK_ID, expires_at: inMin(38), reason: "請求の確認" } }) },
    });
  const m: PeekMock = {
    calls: [],
    list: () => ({ status: 200, body: { data: ROWS } }),
    item: () => ({ status: 200, body: { data: ITEM } }),
  };
  await page.route(/\/api\/v1\/ops\/(workspaces\/[^/]+\/peek_items|peek_items\/[^/]+)(\?.*)?$/, async (route, req) => {
    const u = new URL(req.url());
    m.calls.push(`${req.method()} ${u.pathname}${u.search}`);
    const r = u.pathname.includes("/workspaces/")
      ? m.list(u.searchParams.get("kind"))
      : m.item(u.pathname.split("/").pop()!);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  await signInOps(page, local(baseURL), PATH);
  await expect(page.locator(".k-page-head h1")).toHaveText("合同会社ミナト企画");
  return m;
}
const openBtn = (page: Page, label: string) =>
  page.getByRole("button", { name: `${label}を開く（見るだけ）`, exact: true });

test.describe("K-1934 開く（見るだけ）", () => {
  test("K1934-UI-001 中を見ている間：箱「いま見られる物（見るだけ）」に チケット・承認待ち・分身の実行の記録 の 3 行。［開く（見るだけ）］は 3 つとも押せる形（押せない形でない）。開くまで口は呼ばない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    for (const label of ["チケット", "承認待ち", "分身の実行の記録"]) {
      await expect(openBtn(page, label)).toBeEnabled();
      await expect(openBtn(page, label)).not.toHaveAttribute("aria-disabled", "true");
    }
    await expect(page.locator('#k-main [title="まだ使えません"]')).toHaveCount(0);
    expect(m.calls).toEqual([]);
  });

  test("K1934-UI-002 中を見ていないとき：箱も［開く（見るだけ）］も出ない・口は呼ばない", async ({ page, baseURL }) => {
    const m = await open(page, baseURL, false);
    await expect(page.getByText("いま見られる物（見るだけ）", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /開く（見るだけ）/ })).toHaveCount(0);
    expect(m.calls).toEqual([]);
  });

  test("K1934-UI-003 チケットの［開く（見るだけ）］：口を 1 回（kind=tickets）。小窓「チケット（見るだけ）」に 2 行（題と「状態 ・ 人 ・ 月/日」）と「見るだけです。何も変えられません」。一覧の中のボタンは行の［開く］の 2 つだけ（変えるボタンは無い）", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await openBtn(page, "チケット").click();
    const d = dialog(page, "チケット（見るだけ）");
    await expect(d).toBeVisible();
    await expect(d.locator(".k-op-reasons li")).toHaveCount(2);
    await expect(d.locator(".k-op-reasons li").first()).toContainText("MN-41 請求書の送付先を変えて送る");
    await expect(d.locator(".k-op-reasons li").first()).toContainText("作業中 ・ 湊 さくら ・ 11/02");
    await expect(d.locator(".k-op-reasons li").nth(1)).toContainText("未着手 ・ 11/01");
    await expect(d).toContainText("見るだけです。何も変えられません");
    await expect(d.locator(".k-op-form").getByRole("button")).toHaveCount(2);
    await expect.poll(() => m.calls).toEqual([`${LIST}?kind=tickets`]);
  });

  test("K1934-UI-004 承認待ち・分身の実行の記録：それぞれ kind=approvals・kind=runs で口を呼び、0 件なら「承認待ちはありません」「分身の実行の記録はありません」", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    m.list = () => ({ status: 200, body: { data: [] } });
    await openBtn(page, "承認待ち").click();
    const a = dialog(page, "承認待ち（見るだけ）");
    await expect(a).toContainText("承認待ちはありません");
    await a.getByRole("button", { name: "閉じる", exact: true }).click();
    await expect(a).toHaveCount(0);
    await openBtn(page, "分身の実行の記録").click();
    await expect(dialog(page, "分身の実行の記録（見るだけ）")).toContainText("分身の実行の記録はありません");
    await expect.poll(() => m.calls).toEqual([`${LIST}?kind=approvals`, `${LIST}?kind=runs`]);
  });

  test("K1934-UI-005 行の［開く］：1 件の口を 1 回。題・下の字・本文（段ごとに行）が出る。［一覧へ戻る］で一覧に戻り、一覧の口は呼び直さない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await openBtn(page, "チケット").click();
    const d = dialog(page, "チケット（見るだけ）");
    await d.getByRole("button", { name: "MN-41 請求書の送付先を変えて送る を開く", exact: true }).click();
    await expect(d.locator(".k-op-peek-body")).toHaveText("送付先を経理の担当に変える。\n10 月分を送り直す");
    await expect(d).toContainText("作業中 ・ 湊 さくら ・ 11/02");
    await expect.poll(() => count(m, ONE)).toBe(1);
    await d.getByRole("button", { name: "一覧へ戻る", exact: true }).click();
    await expect(d.locator(".k-op-reasons li")).toHaveCount(2);
    await expect.poll(() => count(m, LIST)).toBe(1);
  });

  test("K1934-UI-006 本文が無い 1 件：「本文はありません」", async ({ page, baseURL }) => {
    const m = await open(page, baseURL);
    m.item = () => ({ status: 200, body: { data: { ...ITEM, sections: [], note: null } } });
    await openBtn(page, "チケット").click();
    const d = dialog(page, "チケット（見るだけ）");
    await d.getByRole("button", { name: "MN-41 請求書の送付先を変えて送る を開く", exact: true }).click();
    await expect(d).toContainText("本文はありません");
  });

  test("K1934-UI-007 見る時間が終わっていた（409 E-OPS-002）：一覧でも 1 件でも「中を見る時間が終わりました。もう一度「中を見る」から開いてください」。行は出ない・読み直さない（口は 1 回）", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    m.item = () => ({ status: 409, body: { error: "conflict", code: "E-OPS-002" } });
    await openBtn(page, "チケット").click();
    const d = dialog(page, "チケット（見るだけ）");
    await d.getByRole("button", { name: "MN-41 請求書の送付先を変えて送る を開く", exact: true }).click();
    await expect(d).toContainText("中を見る時間が終わりました。もう一度「中を見る」から開いてください");
    await expect(d.locator(".k-op-peek-body")).toHaveCount(0);
    await expect.poll(() => count(m, ONE)).toBe(1);
    await d.getByRole("button", { name: "閉じる", exact: true }).click();
    m.list = () => ({ status: 409, body: { error: "conflict", code: "E-OPS-002" } });
    await openBtn(page, "承認待ち").click();
    const a = dialog(page, "承認待ち（見るだけ）");
    await expect(a).toContainText("中を見る時間が終わりました");
    await expect(a.locator(".k-op-reasons li")).toHaveCount(0);
    await expect.poll(() => count(m, `${LIST}?kind=approvals`)).toBe(1);
  });

  test("K1934-UI-008 読めなかった（500・404）：「読めませんでした。少し待ってから開き直してください」。行は出ない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    m.list = () => ({ status: 500, body: { error: "internal" } });
    await openBtn(page, "チケット").click();
    const d = dialog(page, "チケット（見るだけ）");
    await expect(d).toContainText("読めませんでした。少し待ってから開き直してください");
    await expect(d.locator(".k-op-reasons li")).toHaveCount(0);
    await d.getByRole("button", { name: "閉じる", exact: true }).click();
    m.list = () => ({ status: 200, body: { data: ROWS } });
    m.item = () => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
    await openBtn(page, "チケット").click();
    await d.getByRole("button", { name: "MN-41 請求書の送付先を変えて送る を開く", exact: true }).click();
    await expect(d).toContainText("読めませんでした。少し待ってから開き直してください");
  });
});

test.describe("K-1934 下絵", () => {
  test("K1934-UI-010 下絵：op-peek-list は小窓「チケット（見るだけ）」に 4 行・op-peek-item は 1 件（本文と［一覧へ戻る］）・op-peek-open の［開く（見るだけ）］は押せない形でない", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/mock/f12-ops/op-peek-list");
    await expect(dialog(page, "チケット（見るだけ）").locator(".k-op-reasons li")).toHaveCount(4);
    await page.goto("/dev/mock/f12-ops/op-peek-item");
    const d = dialog(page, "チケット（見るだけ）");
    await expect(d.locator(".k-op-peek-body")).toBeVisible();
    await expect(d.getByRole("button", { name: "一覧へ戻る", exact: true })).toBeVisible();
    await page.goto("/dev/mock/f12-ops/op-peek-open");
    // 外枠の下絵の物（探す欄など）は見ない。見るのは箱の［開く（見るだけ）］の 3 つ
    await expect(page.getByRole("button", { name: /を開く（見るだけ）$/ })).toHaveCount(3);
    await expect(page.locator('.k-op-reasons [title="まだ使えません"]')).toHaveCount(0);
  });
});
