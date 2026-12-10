// K-1520「Claude の中のカード：1 本を確かめる」の画面の試験（実 Chrome）。
//   K-1519 の作り物の Claude（./mcp-card-host の openCard）で束ねたカード ticket を開き、道具の入力と答えを渡し、
//   カードからの tools/call・ui/message・ui/open-link を控えで数える（時間で待たない・D-191.16）。
//   正の絵：下絵 /dev/mock/v105-claude-cards/one-*（幅 700・375）。UI-001 は下絵とカードの形（見出し・値の名・ボタンと押せるか・理由・送った印・棒）を比べる。
//   行 ID は 11_tickets/K-1520.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  CLAUDE_DARK,
  CLAUDE_LIGHT,
  WEB,
  cardOverflowX,
  errResult,
  okResult,
  openCard,
  type CardHostHandle,
  type HostOptions,
  type ToolResult,
} from "./mcp-card-host";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
// 物語の今日は 2026-11-02 10:30（日本の時刻）
const NOW = new Date("2026-11-02T01:30:00Z");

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
  {
    number: "JD-112",
    title: "京蟻 10 月の定例の議事録を送る",
    due_on: "2026-10-31",
    updated_at: "2026-10-30T08:20:00Z",
    completed_at: "2026-10-30T08:20:00Z",
  },
);
const got = (d: Record<string, unknown>): ToolResult => okResult({ data: d });
const PLAN = errResult(403, "MCP_PLAN_CLOSED", "いまのプランでは使えません（実行）");
function run(over: Record<string, unknown> = {}): ToolResult {
  return okResult({
    data: {
      ticket: { id: ID, number: "EG-119", title: "t", stage: "doing", assignee: null },
      todo: { total: 2, open: 2, items: [] },
      checks: { total: 3, items: [] },
      run: null,
      busy: null,
      can: { start: true, why: null, stop: false },
      ...over,
    },
  });
}
const why = (w: string) => run({ can: { start: false, why: w, stop: false } });
const NO_WEB = "Kaname の場所を受け取れませんでした。会話でもう一度チケットを頼んでください。";
const BUSY = run({
  run: { id: "r1", status: "running", started_at: "2026-11-02T01:42:00Z" },
  busy: { run_id: "r1", agent: "claude", by: { id: "m1", name: "高本" } },
  can: { start: false, why: "busy", stop: true },
});

/** 1 本のカードを開く（入力 ticket_id・答え result・道具の答え calls） */
async function open(
  page: Page,
  result: ToolResult | null,
  calls: Record<string, ToolResult[]> = {},
  o: HostOptions = {},
) {
  await page.clock.setFixedTime(NOW);
  return openCard(page, "ticket", { toolInput: { ticket_id: ID }, toolResult: result, toolCalls: calls, ...o });
}
const state = (h: CardHostHandle) => h.frame.locator("[data-card-state]");
const askBtn = (h: CardHostHandle) => h.frame.getByRole("button", { name: "Claude に頼む" });
const openBtn = (h: CardHostHandle) => h.frame.getByRole("button", { name: "Kaname で開く" });
const tools = async (h: CardHostHandle) =>
  (await h.calls("tools/call")).map((c) => c.params as { name: string; arguments: Record<string, unknown> });
/** 押せない形（ネイティブの disabled・K-1519 の Acts の形）。カードは作り物の Claude の中で Next の門（data-k-gate）が無いので hydrated は待てない＝K-1519 の試験と同じ読み方 */
const off = (l: Locator, m?: string) => expect(l, m).toHaveJSProperty("disabled", true);
const links = async (h: CardHostHandle) =>
  (await h.calls("ui/open-link")).map((c) => (c.params as { url: string }).url);

/** 下絵の状態ごとの作り物（UI-001）。one-sent は押した後に比べる */
const STATES: Record<string, { result: ToolResult | null; calls?: Record<string, ToolResult[]>; press?: true }> = {
  "one-normal": { result: got(detail()), calls: { run_get: [run()] } },
  "one-sent": { result: got(detail()), calls: { run_get: [run()] }, press: true },
  "one-loading": { result: null },
  "one-notfound": { result: errResult(404, "NOT_FOUND", "見つかりません（消されたか、見る権限がありません）") },
  "one-error": {
    result: errResult(
      503,
      "E-PAGE-003",
      "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）",
    ),
  },
  "one-viewer": { result: got(detail()), calls: { run_get: [why("role")] } },
  "one-plan": { result: got(detail()), calls: { run_get: [PLAN] } },
  "one-busy": {
    result: got(detail({ stage: { id: "s7", key: "running", name: "実行中" } })),
    calls: { run_get: [BUSY] },
  },
  "one-done": { result: got(DONE) },
  "one-auth": {
    result: errResult(401, null, "Kaname へのつなぎが切れました。Claude の設定から Kaname をつなぎ直してください"),
  },
};

interface Shape {
  state: string | null;
  /** 頭（CardHead の h2）の数。字は比べない */
  heads: number;
  titles: string[];
  terms: string[];
  buttons: { name: string; disabled: boolean; described: boolean }[];
  statuses: number;
}
/** カードの形（字の値は比べない：見本の値と作り物の値が違うため）。ボタンは画面の上から・左からの順 */
async function shapeOf(root: Locator): Promise<Shape> {
  return root.evaluate((el) => {
    const btns = [...el.querySelectorAll("button")]
      .filter((b) => (b as HTMLElement).offsetParent !== null)
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .sort((a, c) => (Math.abs(a.r.y - c.r.y) > 4 ? a.r.y - c.r.y : a.r.x - c.r.x))
      .map(({ b }) => ({
        name: (b.textContent ?? "").trim(),
        disabled: b.disabled || b.getAttribute("aria-disabled") === "true",
        described: !!b.getAttribute("aria-describedby"),
      }));
    return {
      state: el.getAttribute("data-card-state"),
      heads: el.querySelectorAll("h2").length,
      titles: [...el.querySelectorAll("h3")].map((h) => (h.textContent ?? "").trim()),
      terms: [...el.querySelectorAll("dt")].map((d) => (d.textContent ?? "").trim()),
      buttons: btns,
      statuses: el.querySelectorAll('[role="status"]').length,
    };
  });
}
async function mockShape(page: Page, id: string, width: 700 | 375): Promise<Shape> {
  await page.goto(`/dev/mock/v105-claude-cards/${id}`);
  return shapeOf(page.locator(`.ccw[data-w="${width}"] [data-card-state]`));
}
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

test.describe("K-1520 1 本のカード", () => {
  test("K1520-UI-001 下絵 one-* の 10 状態 × 幅 700・375 × 明るい・暗い：形が下絵と同じ・字の色は Claude の変数", async ({
    page,
  }) => {
    for (const [id, s] of Object.entries(STATES)) {
      for (const width of [700, 375] as const) {
        const want = await mockShape(page, id, width);
        for (const theme of ["light", "dark"] as const) {
          const h = await open(page, s.result, s.calls ?? {}, { width, theme });
          if (s.result && s.result.isError !== true && id !== "one-done") await h.waitCalls("tools/call", 1);
          if (s.press) {
            await askBtn(h).click();
            await h.waitCalls("ui/message", 1);
          }
          await expect(state(h)).toHaveAttribute("data-card-state", id);
          // run_get の答えが画面に入るまで（待つ間も one-normal）形を取り直す＝下絵の形に落ち着くのを待つ（時間で待たない）
          await expect
            .poll(async () => ({ ...(await shapeOf(state(h))), state: id }), { message: `${id} 幅 ${width} ${theme}` })
            .toEqual({ ...want, state: id });
          const vars = theme === "dark" ? CLAUDE_DARK : CLAUDE_LIGHT;
          // 見出しのある状態は見出しの字の色・見出しの無い状態（one-loading）はカードの根の字の色
          const heads = state(h).locator("h2, h3");
          const colored = (await heads.count()) > 0 ? heads.first() : state(h);
          await expect(colored).toHaveCSS("color", rgb(vars["--color-text-primary"]!));
        }
      }
    }
  });

  test("K1520-UI-002 普通：題名・番号・値 5 つ・run_get 1 回・頼むは押せる", async ({ page }) => {
    const h = await open(page, got(detail()), { run_get: [run()] });
    await expect(state(h)).toHaveAttribute("data-card-state", "one-normal");
    await expect(h.frame.getByRole("heading", { name: "問い合わせ（山田様）に一次返信する" })).toBeVisible();
    await expect(h.frame.getByText("EG-119", { exact: true })).toBeVisible();
    await expect(h.frame.locator("dl dt")).toHaveText(["状態", "担当", "期限", "確認項目", "最後の更新"]);
    await expect(h.frame.locator("dl dd")).toHaveText([
      "作業中",
      "高本",
      "11/04（あと 2 日）",
      "3 つのうち 1 つ済み",
      "11/02 10:12",
    ]);
    await expect(askBtn(h)).toBeEnabled();
    expect(await tools(h)).toEqual([{ name: "run_get", arguments: { ticket_id: ID } }]);
  });

  test("K1520-UI-003 入力だけ届いて答えがまだ：棒・ボタン無し・道具の呼び出し無し", async ({ page }) => {
    const h = await open(page, null);
    await expect(state(h)).toHaveAttribute("data-card-state", "one-loading");
    // 棒は下絵 one-loading と同じ CardSkel 2 つ（どちらも role=status・aria-busy）・カードの根も aria-busy
    const bars = h.frame.getByRole("status", { name: "読み込んでいます" });
    await expect(bars).toHaveCount(2);
    for (const b of await bars.all()) await expect(b).toHaveAttribute("aria-busy", "true");
    await expect(h.card).toHaveAttribute("aria-busy", "true");
    await expect(h.frame.getByRole("button")).toHaveCount(0);
    expect(await tools(h)).toEqual([]);
  });

  test("K1520-UI-004 run_get を待つ間は頼むが押せない形（理由の字なし）・届くと押せる", async ({ page }) => {
    const h = await open(page, got(detail()), { run_get: [run()] }, { holdToolCalls: true });
    await h.waitCalls("tools/call", 1);
    await off(askBtn(h));
    expect(await askBtn(h).getAttribute("aria-describedby")).toBeNull();
    await h.releaseToolCall();
    await expect(askBtn(h)).toBeEnabled();
  });

  test("K1520-UI-005 頼むを押す（3 回）：会話に 1 回・送った字・押せない形・run_start を呼ばない", async ({ page }) => {
    const h = await open(page, got(detail()), { run_get: [run()] });
    await expect(askBtn(h)).toBeEnabled();
    await askBtn(h).click();
    await askBtn(h).click({ force: true });
    await askBtn(h).click({ force: true });
    await expect(
      h.frame.getByRole("status").filter({ hasText: "「EG-119 を進めて」を会話に送りました" }),
    ).toBeVisible();
    await expect(state(h)).toHaveAttribute("data-card-state", "one-sent");
    const msgs = await h.waitCalls("ui/message", 1);
    expect(msgs.map((m) => m.params)).toEqual([
      { role: "user", content: [{ type: "text", text: "EG-119「問い合わせ（山田様）に一次返信する」を進めて" }] },
    ]);
    await off(askBtn(h));
    expect((await tools(h)).map((c) => c.name)).toEqual(["run_get"]);
  });

  test("K1520-UI-006 会話に送れない → 理由の字・押せる形に戻る → もう一度押すと 2 回目を送る", async ({ page }) => {
    const h = await open(page, got(detail()), { run_get: [run()] }, { messageResult: { isError: true } });
    await expect(askBtn(h)).toBeEnabled();
    await askBtn(h).click();
    await h.waitCalls("ui/message", 1);
    // 送れない字は押せない理由（why）でなく Acts の error（p.ccc-why[role=alert]・K-1519 の決め）
    await expect(h.frame.getByRole("alert")).toHaveText("会話に送れませんでした。もう一度押してください。");
    await expect(h.frame.getByText("「EG-119 を進めて」を会話に送りました")).toHaveCount(0);
    await expect(askBtn(h)).toBeEnabled();
    await askBtn(h).click();
    await h.waitCalls("ui/message", 2);
  });

  test("K1520-UI-007 Kaname で開く：そのチケットの道を 1 回（元は答えの _meta の Kaname の画面）・元が無ければ押せない", async ({
    page,
  }) => {
    const h = await open(page, got(detail()), { run_get: [run()] });
    await openBtn(h).click();
    await h.waitCalls("ui/open-link", 1);
    expect(await links(h)).toEqual([`${WEB}/tickets/${ID}`]);
    const bare = await open(page, okResult({ data: detail() }, null), { run_get: [run()] });
    await off(openBtn(bare));
    const reason = await openBtn(bare).getAttribute("aria-describedby");
    expect(reason).toBeTruthy();
    await expect(bare.frame.locator(`[id="${reason}"]`)).toHaveText(NO_WEB);
    await openBtn(bare).click({ force: true });
    expect(await bare.calls("ui/open-link")).toEqual([]);
  });

  test("K1520-UI-008 get_ticket が 404：開けない形・一覧を開く・run_get なし", async ({ page }) => {
    const h = await open(page, STATES["one-notfound"]!.result);
    await expect(state(h)).toHaveAttribute("data-card-state", "one-notfound");
    await expect(h.frame.getByRole("heading", { name: "このチケットは開けません" })).toBeVisible();
    await expect(h.frame.getByText("番号を確かめてください。消されたか、見る権限がありません。")).toBeVisible();
    await expect(h.frame.getByRole("button")).toHaveText(["Kaname で一覧を開く"]);
    await h.frame.getByRole("button", { name: "Kaname で一覧を開く" }).click();
    await h.waitCalls("ui/open-link", 1);
    expect(await links(h)).toEqual([`${WEB}/tickets`]);
    expect(await tools(h)).toEqual([]);
  });

  test("K1520-UI-009 get_ticket が 503：読めない形 → もう一度読む（続けて押しても 1 回）→ 成功／また 503", async ({
    page,
  }) => {
    const h = await open(
      page,
      STATES["one-error"]!.result,
      { get_ticket: [got(detail())], run_get: [run()] },
      { holdToolCalls: true },
    );
    await expect(state(h)).toHaveAttribute("data-card-state", "one-error");
    await expect(h.frame.getByRole("heading", { name: "チケットを読み込めませんでした" })).toBeVisible();
    const retry = h.frame.getByRole("button", { name: "もう一度読む" });
    await retry.click();
    await expect(h.frame.getByRole("status", { name: "読み込んでいます" })).toHaveCount(2);
    await expect(retry).toHaveCount(0);
    expect(await tools(h)).toEqual([{ name: "get_ticket", arguments: { ticket_id: ID } }]);
    await h.releaseToolCall();
    await expect(state(h)).toHaveAttribute("data-card-state", "one-normal");
    await h.waitCalls("tools/call", 2);
    expect((await tools(h))[1]).toEqual({ name: "run_get", arguments: { ticket_id: ID } });

    const again = await open(page, STATES["one-error"]!.result, { get_ticket: [STATES["one-error"]!.result!] });
    await again.frame.getByRole("button", { name: "もう一度読む" }).click();
    await again.waitCalls("tools/call", 1);
    await expect(again.frame.getByRole("button", { name: "もう一度読む" })).toBeVisible();
    await expect(state(again)).toHaveAttribute("data-card-state", "one-error");
  });

  test("K1520-UI-010 get_ticket が 401：ログイン切れの形・ログインを開く・run_get なし", async ({ page }) => {
    const h = await open(page, STATES["one-auth"]!.result);
    await expect(state(h)).toHaveAttribute("data-card-state", "one-auth");
    await expect(h.frame.getByRole("heading", { name: "Kaname へのログインが切れました" })).toBeVisible();
    await expect(h.frame.getByRole("button")).toHaveText(["Kaname にログインする"]);
    await h.frame.getByRole("button", { name: "Kaname にログインする" }).click();
    await h.waitCalls("ui/open-link", 1);
    expect(await links(h)).toEqual([`${WEB}/login`]);
    expect(await tools(h)).toEqual([]);
  });

  test("K1520-UI-011 閲覧のみ（can.why role）：押せない形と理由（aria-describedby）・押しても送らない", async ({
    page,
  }) => {
    const h = await open(page, got(detail()), { run_get: [why("role")] });
    await expect(state(h)).toHaveAttribute("data-card-state", "one-viewer");
    const text = "閲覧のみの役割では Claude に頼めません。役割は管理者が変えられます。";
    await off(askBtn(h));
    const describedBy = await askBtn(h).getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(h.frame.locator(`[id="${describedBy}"]`)).toHaveText(text);
    await askBtn(h).click({ force: true });
    expect(await h.calls("ui/message")).toEqual([]);
  });

  test("K1520-UI-012 実行がプランで閉じた（run_get の断り）：押せない形と理由", async ({ page }) => {
    const h = await open(page, got(detail()), { run_get: [PLAN] });
    await expect(state(h)).toHaveAttribute("data-card-state", "one-plan");
    await expect(
      h.frame.getByText(
        "このワークスペースのプランでは、Claude にチケットを頼めません。プランは管理者が変えられます。",
      ),
    ).toBeVisible();
    await off(askBtn(h));
    await askBtn(h).click({ force: true });
    expect(await h.calls("ui/message")).toEqual([]);
  });

  test("K1520-UI-013 見るがプランで閉じた（get_ticket の断り）：見られない形・Kaname で開く・run_get なし", async ({
    page,
  }) => {
    const h = await open(page, errResult(403, "MCP_PLAN_CLOSED", "いまのプランでは使えません（見る）"));
    await expect(state(h)).toHaveAttribute("data-card-state", "one-view-plan");
    await expect(h.frame.getByRole("heading", { name: "このプランでは使えません" })).toBeVisible();
    await expect(
      h.frame.getByText(
        "このワークスペースのプランでは、Claude からチケットを見られません。プランは管理者が変えられます。",
      ),
    ).toBeVisible();
    await expect(h.frame.getByRole("button")).toHaveText(["Kaname で開く"]);
    await openBtn(h).click();
    await h.waitCalls("ui/open-link", 1);
    expect(await links(h)).toEqual([`${WEB}/tickets/${ID}`]);
    expect(await tools(h)).toEqual([]);
  });

  test("K1520-UI-014 もう進めている：Claude（始めた時刻）／PC の AI", async ({ page }) => {
    const h = await open(page, STATES["one-busy"]!.result, { run_get: [BUSY] });
    await expect(state(h)).toHaveAttribute("data-card-state", "one-busy");
    await expect(
      h.frame.getByText("Claude が 10:42 から進めています。1 本のチケットで頼めるのは 1 つずつです。"),
    ).toBeVisible();
    await off(askBtn(h));
    const pc = run({
      busy: { run_id: "r3", agent: "pc", by: { id: "m1", name: "高本" } },
      can: { start: false, why: "busy", stop: false },
    });
    const h2 = await open(page, got(detail()), { run_get: [pc] });
    await expect(
      h2.frame.getByText("PC の AI が進めています。1 本のチケットで頼めるのは 1 つずつです。"),
    ).toBeVisible();
    await off(askBtn(h2));
  });

  test("K1520-UI-015 完了：札・期限は日付だけ・全部済み・押せない形・run_get なし", async ({ page }) => {
    const h = await open(page, got(DONE));
    await expect(state(h)).toHaveAttribute("data-card-state", "one-done");
    await expect(h.frame.locator("dl dd")).toHaveText(["完了", "鈴木", "10/31", "2 つ全部済み", "10/30 17:20"]);
    await expect(h.frame.getByText("完了したチケットです。頼むことはありません。")).toBeVisible();
    await off(askBtn(h));
    expect(await tools(h)).toEqual([]);
  });

  test("K1520-UI-016 段で頼めない（確認中）／実施事項が無い", async ({ page }) => {
    const h = await open(page, got(detail({ stage: { id: "s4", key: "checking", name: "確認中" } })), {
      run_get: [why("stage")],
    });
    await expect(state(h)).toHaveAttribute("data-card-state", "one-stage");
    await expect(h.frame.getByText("「確認中」のチケットは Claude に頼めません。")).toBeVisible();
    await off(askBtn(h));
    const h2 = await open(page, got(detail()), { run_get: [why("empty")] });
    await expect(state(h2)).toHaveAttribute("data-card-state", "one-empty");
    await expect(
      h2.frame.getByText("実施事項がまだありません。Kaname で実施事項を書いてから頼んでください。"),
    ).toBeVisible();
    await off(askBtn(h2));
  });

  test("K1520-UI-017 run_get の失敗：503 は押せる（理由なし）・401 はログイン切れ・404 は開けない", async ({
    page,
  }) => {
    const h503 = await open(page, got(detail()), { run_get: [errResult(503, "E-PAGE-003", "x")] });
    await h503.waitCalls("tools/call", 1);
    await expect(askBtn(h503)).toBeEnabled();
    expect(await askBtn(h503).getAttribute("aria-describedby")).toBeNull();
    const h401 = await open(page, got(detail()), { run_get: [errResult(401, null, "x")] });
    await expect(state(h401)).toHaveAttribute("data-card-state", "one-auth");
    const h404 = await open(page, got(detail()), { run_get: [errResult(404, "E-PAGE-001", "x")] });
    await expect(state(h404)).toHaveAttribute("data-card-state", "one-notfound");
  });

  test("K1520-UI-018 別のチケットの答えが届く・前の run_get の答えが後から届いても使わない", async ({ page }) => {
    const h = await open(page, got(detail()), { run_get: [why("role"), run()] }, { holdToolCalls: true });
    await h.waitCalls("tools/call", 1);
    await h.sendToolInput({ ticket_id: ID2 });
    await h.sendToolResult(got(detail({}, { id: ID2, number: "JD-198", title: "京蟻 管理画面の表示崩れ（Safari）" })));
    await expect(h.frame.getByRole("heading", { name: "京蟻 管理画面の表示崩れ（Safari）" })).toBeVisible();
    await h.waitCalls("tools/call", 2);
    expect((await tools(h)).map((c) => c.arguments)).toEqual([{ ticket_id: ID }, { ticket_id: ID2 }]);
    await h.releaseToolCall(); // 前（ID）の答え＝role
    await expect(h.frame.getByText("閲覧のみの役割では Claude に頼めません。役割は管理者が変えられます。")).toHaveCount(
      0,
    );
    await off(askBtn(h));
    await h.releaseToolCall(); // 今（ID2）の答え＝頼める
    await expect(askBtn(h)).toBeEnabled();
  });

  test("K1520-UI-019 題名・担当・段の名前の HTML は字として出る", async ({ page }) => {
    const evil = '<img src=x onerror="window.__xss=1">';
    const h = await open(
      page,
      got(
        detail(
          { stage: { id: "s1", key: "doing", name: evil }, assignee: { id: "m1", display_name: evil } },
          { title: evil },
        ),
      ),
      { run_get: [run()] },
    );
    await expect(h.frame.getByRole("heading", { name: evil })).toBeVisible();
    await expect(h.frame.locator("img")).toHaveCount(0);
    expect(
      await h.frame.locator("html").evaluate(() => (window as unknown as { __xss?: number }).__xss),
    ).toBeUndefined();
  });

  test("K1520-UI-020 呼ぶ道具は get_ticket と run_get だけ（押した後も）", async ({ page }) => {
    const h = await open(page, got(detail()), { run_get: [run()] });
    await askBtn(h).click();
    await h.waitCalls("ui/message", 1);
    await openBtn(h).click();
    await h.waitCalls("ui/open-link", 1);
    const names = new Set((await tools(h)).map((c) => c.name));
    expect([...names]).toEqual(["run_get"]);
  });

  test("K1520-UI-021 幅 320・375・480・700 ではみ出し 0・375 は頼むが上", async ({ page }) => {
    for (const width of [320, 375, 480, 700]) {
      const h = await open(page, got(detail()), { run_get: [run()] }, { width });
      await expect(askBtn(h)).toBeEnabled();
      expect(await cardOverflowX(h.frame), `幅 ${width}`).toBeLessThanOrEqual(0);
      expect(await h.card.evaluate((e) => e.scrollWidth - e.clientWidth), `幅 ${width} カードの根`).toBeLessThanOrEqual(
        0,
      );
      if (width === 375) {
        const a = await askBtn(h).boundingBox();
        const o = await openBtn(h).boundingBox();
        expect(a !== null && o !== null && a.y < o.y).toBe(true);
      }
    }
  });

  test("K1520-UI-023 入力の後に取りやめ（tool-cancelled）：取りやめの形 → もう一度読むで get_ticket を入力の id で 1 回・読めたら run_get を 1 回で「Claude に頼む」が押せる", async ({
    page,
  }) => {
    const h = await open(page, null, { get_ticket: [got(detail())], run_get: [run()] });
    await expect(state(h)).toHaveAttribute("data-card-state", "one-loading");
    await h.cancelTool("利用者が止めた");
    await expect(state(h)).toHaveAttribute("data-card-state", "one-cancelled");
    await expect(h.frame.getByRole("heading", { level: 2 })).toHaveText("チケット");
    await expect(h.frame.getByRole("heading", { name: "読み込みを取りやめました" })).toBeVisible();
    await expect(h.frame.getByText("もう一度読むと、チケットを表示します。")).toBeVisible();
    await expect(h.frame.getByRole("button")).toHaveText(["Kaname で開く", "もう一度読む"]);
    await h.frame.getByRole("button", { name: "もう一度読む" }).click();
    // 読み直しの後も、ふつうに開いた時と同じく実行の状態を 1 回読む（answer=d666a4685488）
    const calls = await h.waitCalls("tools/call", 2);
    expect(calls.map((c) => c.params)).toEqual([
      { name: "get_ticket", arguments: { ticket_id: ID } },
      { name: "run_get", arguments: { ticket_id: ID } },
    ]);
    await expect(state(h)).toHaveAttribute("data-card-state", "one-normal");
    await expect(askBtn(h)).toBeEnabled();
  });

  test("K1520-UI-024 Claude が ui/initialize に答えない → 棒（aria-busy）／誤りで答える → カードを表示できない", async ({
    page,
  }) => {
    const c = await open(page, got(detail()), { run_get: [run()] }, { handshake: false });
    await c.waitCalls("ui/initialize", 1);
    await expect(state(c)).toHaveAttribute("data-card-state", "one-loading");
    await expect(c.card).toHaveAttribute("aria-busy", "true");
    await expect(c.frame.getByRole("button")).toHaveCount(0);
    expect(await tools(c)).toEqual([]);

    const f = await open(page, got(detail()), { run_get: [run()] }, { handshake: "error" });
    await expect(state(f)).toHaveAttribute("data-card-state", "failed");
    await expect(f.frame.getByRole("heading", { name: "カードを表示できませんでした" })).toBeVisible();
    await expect(f.frame.getByText("Claude の会話の中で開き直してください。")).toBeVisible();
    await expect(f.frame.getByRole("button")).toHaveCount(0);
    expect(await tools(f)).toEqual([]);
  });

  test("K1520-UI-025 答えに Kaname の場所が無い：開けない・ログイン切れ・読めないの開く系は押せない形と理由・押しても open-link 0", async ({
    page,
  }) => {
    const cases: [ToolResult, string][] = [
      [errResult(404, "NOT_FOUND", "x", null), "Kaname で一覧を開く"],
      [errResult(401, null, "x", null), "Kaname にログインする"],
      [errResult(503, "E-PAGE-003", "x", null), "Kaname で開く"],
    ];
    for (const [result, label] of cases) {
      const h = await open(page, result);
      const b = h.frame.getByRole("button", { name: label });
      await off(b, label);
      const reason = await b.getAttribute("aria-describedby");
      expect(reason, label).toBeTruthy();
      await expect(h.frame.locator(`[id="${reason}"]`)).toHaveText(NO_WEB);
      await b.click({ force: true });
      expect(await h.calls("ui/open-link"), label).toEqual([]);
    }
  });

  test("K1520-UI-022 期限が過ぎた：字と data-late", async ({ page }) => {
    const h = await open(page, got(detail({}, { due_on: "2026-10-31" })), { run_get: [run()] });
    const due = h.frame.locator("dl dd").nth(2);
    await expect(due).toHaveText("10/31（期限切れ）");
    await expect(due.locator("[data-late]")).toHaveCount(1);
  });
});
