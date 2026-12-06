// K-1520「Claude の中のカード：1 本を確かめる」の画面の試験（実 Chrome）。
//   K-1519 の偽の器（openCard）で apps/mcp-ui/dist/ticket.html を開き、道具の入力と答えを渡し、
//   カードからの tools/call・ui/message・ui/open-link を偽の器が受けて数える。下絵との突き合わせは K-1519 の matchCard。
//   行 ID は 11_tickets/K-1520.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test } from "@playwright/test";
import { matchCard, openCard, type CardHost, type ToolReply } from "./_lib/card-host";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const WEB = "https://kaname.example";
// 物語の今日は 2026-11-02 10:30（日本の時刻）
const NOW = "2026-11-02T01:30:00Z";

function detail(over: Record<string, unknown> = {}, ticket: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ticket: {
      id: ID,
      number: "EG-119",
      title: "問い合わせ（山田様）に一次返信する",
      due_on: "2026-11-04",
      updated_at: "2026-11-02T01:12:00Z",
      completed_at: null,
      ...ticket,
    },
    stage: { id: "s1", key: "doing", name: "作業中" },
    assignee: { id: "m1", display_name: "高本" },
    completed: null,
    spec_count: 3,
    spec_unchecked: 2,
    ...over,
  };
}
const DONE = detail(
  {
    stage: { id: "s9", key: "done", name: "完了" },
    assignee: { id: "m2", display_name: "鈴木" },
    completed: { at: "2026-10-30T08:20:00Z", by: "鈴木" },
    spec_count: 2,
    spec_unchecked: 0,
  },
  { number: "JD-112", title: "京蟻 10 月の定例の議事録を送る", due_on: "2026-10-31", completed_at: "2026-10-30T08:20:00Z" },
);
const ok = (data: unknown): ToolReply => ({ isError: false, structuredContent: { data }, content: [{ type: "text", text: "{}" }] });
const bad = (status: number, code: string | null = null): ToolReply => ({
  isError: true,
  structuredContent: { status, code },
  content: [{ type: "text", text: "x" }],
});
function run(over: Record<string, unknown> = {}): ToolReply {
  return ok({
    ticket: { id: ID, number: "EG-119", title: "t", stage: "doing", assignee: null },
    todo: { total: 2, open: 2, items: [] },
    checks: { total: 3, items: [] },
    run: null,
    busy: null,
    can: { start: true, why: null, stop: false },
    ...over,
  });
}
const why = (w: string) => run({ can: { start: false, why: w, stop: false } });

/** カードを開き、get_ticket の入力と答えを渡す。run_get は answers に無ければ待たせる */
async function open(page: import("@playwright/test").Page, result: ToolReply | null, answers: Record<string, ToolReply | "hold"> = {}) {
  const host = await openCard(page, "ticket", { now: NOW, webBase: WEB, answers });
  await host.sendInput("get_ticket", { ticket_id: ID });
  if (result) await host.sendResult(result);
  return host;
}
const card = (host: CardHost) => host.frame.locator("[data-card-state]");
const askBtn = (host: CardHost) => host.frame.getByRole("button", { name: "Claude に頼む" });
const openBtn = (host: CardHost) => host.frame.getByRole("button", { name: "Kaname で開く" });

test.describe("K-1520 1 本のカード", () => {
  test("K1520-UI-001 下絵 one-* の 10 状態 × 幅 700・375 × 明るい・暗い の突き合わせ", async ({ page }) => {
    const ids = ["one-normal", "one-sent", "one-loading", "one-notfound", "one-error", "one-viewer", "one-plan", "one-busy", "one-done", "one-auth"];
    for (const id of ids) {
      for (const width of [700, 375] as const) {
        for (const theme of ["light", "dark"] as const) {
          const r = await matchCard(page, { card: "ticket", mock: `/dev/mock/v105-claude-cards/${id}`, state: id, width, theme });
          expect(r.bad, `${id} ${width} ${theme}`).toEqual([]);
        }
      }
    }
  });

  test("K1520-UI-002 普通：題名・番号・値 5 つ・run_get 1 回・頼むは押せる", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: run() });
    await expect(card(host)).toHaveAttribute("data-card-state", "one-normal");
    await expect(host.frame.getByRole("heading", { name: "問い合わせ（山田様）に一次返信する" })).toBeVisible();
    await expect(host.frame.getByText("EG-119", { exact: true })).toBeVisible();
    const terms = host.frame.locator("dl dt");
    await expect(terms).toHaveText(["状態", "担当", "期限", "確認項目", "最後の更新"]);
    await expect(host.frame.locator("dl dd")).toHaveText(["作業中", "高本", "11/04（あと 2 日）", "3 つのうち 1 つ済み", "11/02 10:12"]);
    await expect(askBtn(host)).toBeEnabled();
    expect(await host.toolCalls()).toEqual([{ name: "run_get", arguments: { ticket_id: ID } }]);
  });

  test("K1520-UI-003 入力だけ届いて答えがまだ：棒・ボタン無し・道具の呼び出し無し", async ({ page }) => {
    const host = await open(page, null);
    const skel = host.frame.getByRole("status", { name: "読み込んでいます" });
    await expect(skel).toHaveAttribute("aria-busy", "true");
    await expect(card(host)).toHaveAttribute("data-card-state", "one-loading");
    await expect(host.frame.getByRole("button")).toHaveCount(0);
    expect(await host.toolCalls()).toEqual([]);
  });

  test("K1520-UI-004 run_get を待つ間は頼むが押せない形（理由の字なし）・届くと押せる", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: "hold" });
    await expect(askBtn(host)).toHaveAttribute("aria-disabled", "true");
    await expect(host.frame.locator(".ccc-why")).toHaveCount(0);
    await host.release("run_get", run());
    await expect(askBtn(host)).toBeEnabled();
  });

  test("K1520-UI-005 頼むを押す：会話に 1 回・送った字・押せない形・run_start を呼ばない", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: run() });
    await expect(askBtn(host)).toBeEnabled();
    await askBtn(host).click();
    await askBtn(host).click({ force: true });
    await askBtn(host).click({ force: true });
    await expect(host.frame.getByRole("status").filter({ hasText: "「EG-119 を進めて」を会話に送りました" })).toBeVisible();
    await expect(card(host)).toHaveAttribute("data-card-state", "one-sent");
    expect(await host.messages()).toEqual([
      { role: "user", content: [{ type: "text", text: "EG-119「問い合わせ（山田様）に一次返信する」を進めて" }] },
    ]);
    await expect(askBtn(host)).toBeDisabled();
    expect((await host.toolCalls()).map((c) => c.name)).toEqual(["run_get"]);
  });

  test("K1520-UI-006 会話に送れない → 理由の字・押せる形に戻る → もう一度で送れる", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: run() });
    await host.failNext("ui/message");
    await askBtn(host).click();
    await expect(host.frame.getByText("会話に送れませんでした。もう一度押してください。")).toBeVisible();
    await expect(host.frame.getByText("「EG-119 を進めて」を会話に送りました")).toHaveCount(0);
    await expect(askBtn(host)).toBeEnabled();
    await askBtn(host).click();
    await expect(host.frame.getByText("「EG-119 を進めて」を会話に送りました")).toBeVisible();
    expect(await host.messages()).toHaveLength(2);
  });

  test("K1520-UI-007 Kaname で開く：そのチケットの道を 1 回・開けないと理由の字", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: run() });
    await openBtn(host).click();
    await expect.poll(() => host.links()).toEqual([`${WEB}/tickets/${ID}`]);
    await host.failNext("ui/open-link");
    await openBtn(host).click();
    await expect(host.frame.getByText("Kaname を開けませんでした。もう一度押してください。")).toBeVisible();
    await expect(openBtn(host)).toBeEnabled();
  });

  test("K1520-UI-008 get_ticket が 404：開けない形・一覧を開く・run_get なし", async ({ page }) => {
    const host = await open(page, bad(404, "NOT_FOUND"));
    await expect(card(host)).toHaveAttribute("data-card-state", "one-notfound");
    await expect(host.frame.getByRole("heading", { name: "このチケットは開けません" })).toBeVisible();
    await expect(host.frame.getByText("番号を確かめてください。消されたか、見る権限がありません。")).toBeVisible();
    await expect(host.frame.getByRole("button")).toHaveText(["Kaname で一覧を開く"]);
    await host.frame.getByRole("button", { name: "Kaname で一覧を開く" }).click();
    await expect.poll(() => host.links()).toEqual([`${WEB}/tickets`]);
    expect(await host.toolCalls()).toEqual([]);
  });

  test("K1520-UI-009 get_ticket が 503：読めない形 → もう一度読む（2 回押しても 1 回）→ 成功／また 503", async ({ page }) => {
    const host = await open(page, bad(503, "E-PAGE-003"), { get_ticket: "hold", run_get: run() });
    await expect(card(host)).toHaveAttribute("data-card-state", "one-error");
    await expect(host.frame.getByRole("heading", { name: "チケットを読み込めませんでした" })).toBeVisible();
    const retry = host.frame.getByRole("button", { name: "もう一度読む" });
    await retry.click();
    await retry.click({ force: true }).catch(() => undefined);
    await expect(host.frame.getByRole("status", { name: "読み込んでいます" })).toBeVisible();
    expect((await host.toolCalls()).filter((c) => c.name === "get_ticket")).toEqual([{ name: "get_ticket", arguments: { ticket_id: ID } }]);
    await host.release("get_ticket", ok(detail()));
    await expect(card(host)).toHaveAttribute("data-card-state", "one-normal");
    expect((await host.toolCalls()).filter((c) => c.name === "run_get")).toHaveLength(1);

    const again = await open(page, bad(503, "E-PAGE-003"), { get_ticket: bad(503, "E-PAGE-003") });
    await again.frame.getByRole("button", { name: "もう一度読む" }).click();
    await expect.poll(async () => (await again.toolCalls()).length).toBe(1);
    await expect(card(again)).toHaveAttribute("data-card-state", "one-error");
  });

  test("K1520-UI-010 get_ticket が 401：ログイン切れの形・ログインを開く・run_get なし", async ({ page }) => {
    const host = await open(page, bad(401));
    await expect(card(host)).toHaveAttribute("data-card-state", "one-auth");
    await expect(host.frame.getByRole("heading", { name: "Kaname へのログインが切れました" })).toBeVisible();
    await expect(host.frame.getByRole("button")).toHaveText(["Kaname にログインする"]);
    await host.frame.getByRole("button", { name: "Kaname にログインする" }).click();
    await expect.poll(() => host.links()).toEqual([`${WEB}/login`]);
    expect(await host.toolCalls()).toEqual([]);
  });

  test("K1520-UI-011 閲覧のみ（can.why role）：押せない形と理由・押しても送らない", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: why("role") });
    await expect(card(host)).toHaveAttribute("data-card-state", "one-viewer");
    const text = "閲覧のみの役割では Claude に頼めません。役割は管理者が変えられます。";
    await expect(host.frame.getByText(text)).toBeVisible();
    await expect(askBtn(host)).toBeDisabled();
    const describedBy = await askBtn(host).getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(host.frame.locator(`[id="${describedBy}"]`)).toContainText(text);
    await askBtn(host).click({ force: true });
    expect(await host.messages()).toEqual([]);
  });

  test("K1520-UI-012 実行がプランで閉じた：押せない形と理由", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: bad(403, "MCP_PLAN_CLOSED") });
    await expect(card(host)).toHaveAttribute("data-card-state", "one-plan");
    await expect(
      host.frame.getByText("このワークスペースのプランでは、Claude にチケットを頼めません。プランは管理者が変えられます。"),
    ).toBeVisible();
    await expect(askBtn(host)).toBeDisabled();
    await askBtn(host).click({ force: true });
    expect(await host.messages()).toEqual([]);
  });

  test("K1520-UI-013 見るがプランで閉じた：見られない形・Kaname で開く・run_get なし", async ({ page }) => {
    const host = await open(page, bad(403, "MCP_PLAN_CLOSED"));
    await expect(card(host)).toHaveAttribute("data-card-state", "one-view-plan");
    await expect(host.frame.getByRole("heading", { name: "このプランでは使えません" })).toBeVisible();
    await expect(
      host.frame.getByText("このワークスペースのプランでは、Claude からチケットを見られません。プランは管理者が変えられます。"),
    ).toBeVisible();
    await expect(host.frame.getByRole("button")).toHaveText(["Kaname で開く"]);
    await openBtn(host).click();
    await expect.poll(() => host.links()).toEqual([`${WEB}/tickets/${ID}`]);
    expect(await host.toolCalls()).toEqual([]);
  });

  test("K1520-UI-014 もう進めている：Claude（始めた時刻）／PC の AI", async ({ page }) => {
    const busy = run({
      run: { id: "r1", status: "running", started_at: "2026-11-02T01:42:00Z" },
      busy: { run_id: "r1", agent: "claude", by: { id: "m1", name: "高本" } },
      can: { start: false, why: "busy", stop: true },
    });
    const host = await open(page, ok(detail({ stage: { id: "s7", key: "running", name: "実行中" } })), { run_get: busy });
    await expect(card(host)).toHaveAttribute("data-card-state", "one-busy");
    await expect(host.frame.getByText("Claude が 10:42 から進めています。1 本のチケットで頼めるのは 1 つずつです。")).toBeVisible();
    await expect(askBtn(host)).toBeDisabled();

    const pc = run({ busy: { run_id: "r3", agent: "pc", by: { id: "m1", name: "高本" } }, can: { start: false, why: "busy", stop: false } });
    const host2 = await open(page, ok(detail()), { run_get: pc });
    await expect(host2.frame.getByText("PC の AI が進めています。1 本のチケットで頼めるのは 1 つずつです。")).toBeVisible();
    await expect(askBtn(host2)).toBeDisabled();
  });

  test("K1520-UI-015 完了：札・期限は日付だけ・全部済み・押せない形・run_get なし", async ({ page }) => {
    const host = await open(page, ok(DONE));
    await expect(card(host)).toHaveAttribute("data-card-state", "one-done");
    await expect(host.frame.locator("dl dd")).toHaveText(["完了", "鈴木", "10/31", "2 つ全部済み", "10/30 17:20"]);
    await expect(host.frame.getByText("完了したチケットです。頼むことはありません。")).toBeVisible();
    await expect(askBtn(host)).toBeDisabled();
    expect(await host.toolCalls()).toEqual([]);
  });

  test("K1520-UI-016 段で頼めない（確認中）／実施事項が無い", async ({ page }) => {
    const host = await open(page, ok(detail({ stage: { id: "s4", key: "checking", name: "確認中" } })), { run_get: why("stage") });
    await expect(card(host)).toHaveAttribute("data-card-state", "one-stage");
    await expect(host.frame.getByText("「確認中」のチケットは Claude に頼めません。")).toBeVisible();
    await expect(askBtn(host)).toBeDisabled();
    const host2 = await open(page, ok(detail()), { run_get: why("empty") });
    await expect(card(host2)).toHaveAttribute("data-card-state", "one-empty");
    await expect(host2.frame.getByText("実施事項がまだありません。Kaname で実施事項を書いてから頼んでください。")).toBeVisible();
    await expect(askBtn(host2)).toBeDisabled();
  });

  test("K1520-UI-017 run_get の失敗：503 は押せる・401 はログイン切れ・404 は開けない", async ({ page }) => {
    const h503 = await open(page, ok(detail()), { run_get: bad(503, "E-PAGE-003") });
    await expect(askBtn(h503)).toBeEnabled();
    await expect(h503.frame.locator(".ccc-why")).toHaveCount(0);
    const h401 = await open(page, ok(detail()), { run_get: bad(401) });
    await expect(card(h401)).toHaveAttribute("data-card-state", "one-auth");
    const h404 = await open(page, ok(detail()), { run_get: bad(404, "E-PAGE-001") });
    await expect(card(h404)).toHaveAttribute("data-card-state", "one-notfound");
  });

  test("K1520-UI-018 別のチケットの答えが届く・前の run_get の答えが後から届く", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: "hold" });
    await host.sendInput("get_ticket", { ticket_id: ID2 });
    await host.sendResult(ok(detail({}, { id: ID2, number: "JD-198", title: "京蟻 管理画面の表示崩れ（Safari）" })));
    await expect(host.frame.getByRole("heading", { name: "京蟻 管理画面の表示崩れ（Safari）" })).toBeVisible();
    const calls = (await host.toolCalls()).filter((c) => c.name === "run_get");
    expect(calls.map((c) => c.arguments)).toEqual([{ ticket_id: ID }, { ticket_id: ID2 }]);
    await host.release("run_get", run(), { ticket_id: ID2 });
    await host.release("run_get", why("role"), { ticket_id: ID });
    await expect(askBtn(host)).toBeEnabled();
    await expect(host.frame.getByText("閲覧のみの役割では Claude に頼めません。役割は管理者が変えられます。")).toHaveCount(0);
  });

  test("K1520-UI-019 題名・担当・段の名前の HTML は字として出る", async ({ page }) => {
    const evil = "<img src=x onerror=\"window.__xss=1\">";
    const host = await open(
      page,
      ok(detail({ stage: { id: "s1", key: "doing", name: evil }, assignee: { id: "m1", display_name: evil } }, { title: evil })),
      { run_get: run() },
    );
    await expect(host.frame.getByRole("heading", { name: evil })).toBeVisible();
    await expect(host.frame.locator("img")).toHaveCount(0);
    expect(await host.frame.locator("body").evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test("K1520-UI-020 呼ぶ道具は get_ticket と run_get だけ", async ({ page }) => {
    const host = await open(page, ok(detail()), { run_get: run() });
    await askBtn(host).click();
    await openBtn(host).click();
    await expect.poll(() => host.links()).toHaveLength(1);
    const names = new Set((await host.toolCalls()).map((c) => c.name));
    expect([...names].every((n) => n === "get_ticket" || n === "run_get")).toBe(true);
  });

  test("K1520-UI-021 幅 320・375・480・700 ではみ出し 0・375 は頼むが上", async ({ page }) => {
    for (const width of [320, 375, 480, 700]) {
      const host = await openCard(page, "ticket", { now: NOW, webBase: WEB, width, answers: { run_get: run() } });
      await host.sendInput("get_ticket", { ticket_id: ID });
      await host.sendResult(ok(detail()));
      await expect(askBtn(host)).toBeEnabled();
      const over = await host.frame.locator("body").evaluate((b) => b.scrollWidth - b.clientWidth);
      expect(over, `幅 ${width}`).toBeLessThanOrEqual(0);
      if (width === 375) {
        const a = await askBtn(host).boundingBox();
        const o = await openBtn(host).boundingBox();
        expect(a && o && a.y < o.y).toBe(true);
      }
    }
  });

  test("K1520-UI-022 期限が過ぎた：字と data-late", async ({ page }) => {
    const host = await open(page, ok(detail({}, { due_on: "2026-10-31" })), { run_get: run() });
    const due = host.frame.locator("dl dd").nth(2);
    await expect(due).toHaveText("10/31（期限切れ）");
    await expect(due.locator("[data-late]")).toHaveCount(1);
  });
});
