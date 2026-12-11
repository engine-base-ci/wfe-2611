// K-1523「Claude の中のカード：記録」の画面の試験（実 Chrome）。
//   K-1519 の作り物の Claude（./mcp-card-host の openCard）で束ねたカード log を開き、道具の入力と答えを渡し、
//   カードからの tools/call・ui/open-link・ui/request-display-mode・ui/message を控えで数える（時間で待たない・D-191.16）。
//   正の絵：下絵 /dev/mock/v105-claude-cards/lg-*（幅 700・375）。UI-001 は下絵とカードの形（見出し・ボタンと押せるか・理由・棒・行の数）を比べる。
//   行 ID は 11_tickets/K-1523.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
// 2026-12-08 PM14：700 行の決まりで切る段のうちに 2 つに分けた（k1523-log-card.spec.ts と対）。試験の中身は動かしただけ・頭の準備は両方に写した。
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  WEB,
  cardOverflowX,
  errResult,
  okResult,
  openCard,
  type CardHostHandle,
  type HostOptions,
  type ToolResult,
} from "./mcp-card-host";

// 物語の今日は 2026-12-06（日）10:50（日本の時刻）
const NOW = new Date("2026-12-06T01:50:00Z");
const TODAY_FROM = "2026-12-05T15:00:00Z";
const T128 = "11111111-1111-4111-8111-111111111111";
const T129 = "22222222-2222-4222-8222-222222222222";
const NO_WEB = "Kaname の場所を受け取れませんでした。会話でもう一度記録を頼んでください。";
const FULL_OFF = "この画面では全画面にできません。";

function e(
  id: string,
  at: string,
  who: string | null,
  via: boolean,
  text: string,
  target: Record<string, unknown> | null,
  over: Record<string, unknown> = {},
) {
  return {
    id,
    occurred_at: at,
    kind: null,
    action: "x",
    actor: who ? { id: `m-${id}`, name: who } : null,
    target,
    text,
    reason: null,
    device: null,
    step_up: false,
    deleted: false,
    via: via ? "claude" : null,
    ...over,
  };
}
const tk = (id: string, label: string) => ({ type: "tickets", id, label });
// 管理者の今日の 7 行（新しい順）。6 行目は人が対象・7 行目は対象なし
const ALL = [
  e("1", "2026-12-06T01:44:00Z", "高本", true, "期限・担当者を変えた", tk(T128, "EG-128")),
  e("2", "2026-12-06T01:42:00Z", "高本", true, "チケットを作った", tk(T129, "EG-129")),
  e("3", "2026-12-06T01:30:00Z", "佐藤", false, "状態を「作業中」にした", tk(T128, "EG-128")),
  e("4", "2026-12-06T00:58:00Z", "高本", true, "佐藤に渡した", tk("33333333-3333-4333-8333-333333333333", "EG-121")),
  e("5", "2026-12-06T00:40:00Z", "鈴木", true, "仕事を始めた", tk("44444444-4444-4444-8444-444444444444", "EG-117")),
  e("6", "2026-12-06T00:12:00Z", "鈴木", false, "佐藤 の役割を メンバー から マネージャー に変えた", {
    type: "members",
    id: "m9",
    label: "佐藤",
  }),
  e("7", "2026-12-05T23:55:00Z", "高本", false, "Claude を Kaname につないだ", null),
];
/** list_audit_events の答え（K-1529：{ data: { entries, next_cursor, scope } }・web に null で _meta 無し） */
const list = (
  entries: unknown[],
  scope = "all",
  next_cursor: string | null = null,
  web: string | null = WEB,
): ToolResult => okResult({ data: { entries, next_cursor, scope } }, web);
const bad = (status: number, code: string | null, text = "x", web: string | null = WEB): ToolResult =>
  errResult(status, code, text, web);
const ME = okResult({ data: { member: { id: "m-me", name: "佐藤" }, workspaces: [], workspace_name: "テスト" } });
const TICKET = okResult({
  data: { ticket: { id: T128, number: "EG-128", title: "セイコー商事の 11 月分の請求書を送る" } },
});

/** 記録のカードを開く（list_audit_events の入力 input・答え result） */
async function open(page: Page, input: Record<string, unknown> | null, result: ToolResult | null, o: HostOptions = {}) {
  await page.clock.setFixedTime(NOW);
  return openCard(page, "log", { toolInput: input, toolResult: result, ...o });
}
const state = (h: CardHostHandle) => h.frame.locator("[data-card-state]");
const seg = (h: CardHostHandle, name: string) =>
  h.frame.getByRole("group", { name: "記録の範囲" }).getByRole("button", { name });
const btn = (h: CardHostHandle, name: string | RegExp) => h.frame.getByRole("button", { name });
const rows = (h: CardHostHandle) => h.frame.locator("ol.ccl-log > li");
const foot = (h: CardHostHandle) => h.frame.locator("footer button");
const alertOf = (h: CardHostHandle) => h.frame.getByRole("alert");
const tools = async (h: CardHostHandle) =>
  (await h.calls("tools/call")).map((c) => c.params as { name: string; arguments: Record<string, unknown> });
const toolNames = async (h: CardHostHandle) => (await tools(h)).map((c) => c.name);
const links = async (h: CardHostHandle) =>
  (await h.calls("ui/open-link")).map((c) => (c.params as { url: string }).url);
const modes = async (h: CardHostHandle) =>
  (await h.calls("ui/request-display-mode")).map((c) => (c.params as { mode: string }).mode);
/** 押せない形：ボタンの disabled の値を読む（K-1519「試験は disabled の値を読む」。カードは作り物の Claude の iframe の中で Kaname の頁の門〈hydrated〉が無いので、祖先の aria-disabled をたどる toBeDisabled を使わない） */
const expectOff = (b: Locator, message?: string) => expect(b, message).toHaveJSProperty("disabled", true);
/** aria-describedby の先の字 */
async function reasonOf(h: CardHostHandle, b: Locator): Promise<string> {
  const id = await b.getAttribute("aria-describedby");
  expect(id, "aria-describedby").toBeTruthy();
  return (await h.frame.locator(`[id="${id}"]`).innerText()).trim();
}

test.describe("K-1523 記録のカード", () => {
  test("K1523-UI-020 全部を見る：全画面を 1 回頼む → 広い形（data-mode・範囲は出たまま・全部の行・日の見出し・対象を押すとその頁）", async ({
    page,
  }) => {
    const del = e(
      "9",
      "2026-12-05T06:00:00Z",
      "高本",
      false,
      "チケット EG-90 を消した",
      tk("99999999-9999-4999-8999-999999999999", "EG-90"),
      {
        kind: "deleted",
        deleted: true,
      },
    );
    const h = await open(page, { from: "2026-12-04T15:00:00Z" }, list([...ALL, del]));
    await btn(h, /全部を見る/).dblclick();
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-full");
    expect(await modes(h)).toEqual(["fullscreen"]);
    await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
    await expect(h.frame.getByRole("heading", { name: "記録", exact: true })).toBeVisible();
    await expect(h.frame.getByRole("group", { name: "記録の範囲" })).toBeVisible();
    await expect(rows(h)).toHaveCount(8);
    await expect(h.frame.locator(".ccl-day")).toHaveText(["今日 12/06（日）", "12/05（土）"]);
    await expect(foot(h)).toHaveText(["Kaname で開く"]);
    await rows(h).nth(0).getByRole("button", { name: "EG-128" }).click();
    await h.waitCalls("ui/open-link", 1);
    expect(await links(h)).toEqual([`${WEB}/tickets/${T128}`]);
    await expect(rows(h).nth(7).getByRole("button")).toHaveCount(0);
    await expect(rows(h).nth(7).locator(".ccl-target")).toHaveText("EG-90");
    expect(await tools(h)).toEqual([]);
  });

  test("K1523-UI-021 全部を見る：幅 375 は隠れる・全画面にできない Claude は押せない形と理由・モバイルは出さない・器が断ると理由", async ({
    page,
  }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { width: 375 });
    await expect(btn(h, /全部を見る/)).toBeHidden();
    await expect(btn(h, "Kaname で開く")).toBeVisible();

    const h2 = await open(page, { from: TODAY_FROM }, list(ALL), { availableDisplayModes: ["inline"] });
    const more = btn(h2, /全部を見る/);
    await expectOff(more);
    expect(await reasonOf(h2, more)).toBe(FULL_OFF);
    await more.click({ force: true });
    expect(await modes(h2)).toEqual([]);

    const h3 = await open(page, { from: TODAY_FROM }, list(ALL), { platform: "mobile", width: 700 });
    await expect(state(h3)).toHaveAttribute("data-card-state", "lg-recent");
    await expect(btn(h3, /全部を見る/)).toHaveCount(0);
    await expect(btn(h3, "Kaname で開く")).toBeVisible();

    // つないだ後に fullscreen を足す：カードは押せる形・作り物の Claude は初めの availableDisplayModes で断る（今の mode を返す）
    const h4 = await open(page, { from: TODAY_FROM }, list(ALL), { availableDisplayModes: ["inline"] });
    await expectOff(btn(h4, /全部を見る/));
    await h4.setContext({ availableDisplayModes: ["inline", "fullscreen"] });
    await expect(btn(h4, /全部を見る/)).toBeEnabled();
    await btn(h4, /全部を見る/).click();
    await h4.waitCalls("ui/request-display-mode", 1);
    await expect(alertOf(h4)).toHaveText("広い形で開けませんでした。Kaname で開いてください。");
    await expect(state(h4)).toHaveAttribute("data-card-state", "lg-recent");
    await expect(btn(h4, /全部を見る/)).toBeEnabled();
  });

  test("K1523-UI-022 全部を見るの字：続きがあれば「以上」・4 行以下で続きなしは出さない", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL, "all", "c1"));
    await expect(btn(h, /全部を見る/)).toHaveText("全部を見る（ほか 3 件以上）");
    const h2 = await open(page, { from: TODAY_FROM }, list(ALL.slice(0, 4)));
    await expect(foot(h2)).toHaveText(["Kaname で開く"]);
    const h3 = await open(page, { from: TODAY_FROM }, list(ALL.slice(0, 4), "all", "c1"));
    await expect(btn(h3, /全部を見る/)).toHaveText("全部を見る");
  });

  test("K1523-UI-023 広い形の続きを読む：続きの印で 1 回・足して並べる・失敗は理由・続きが無くなれば消える", async ({
    page,
  }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL.slice(0, 5), "all", "c1"), {
      holdToolCalls: true,
      toolCalls: { list_audit_events: [list(ALL.slice(5), "all", "c2"), bad(503, null), list([], "all", null)] },
    });
    await btn(h, /全部を見る/).click();
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-full");
    await expect(foot(h)).toHaveText(["Kaname で開く", "続きを読む"]);
    await btn(h, "続きを読む").click();
    await btn(h, "続きを読む").click({ force: true });
    await h.waitCalls("tools/call", 1);
    expect(await tools(h)).toEqual([
      { name: "list_audit_events", arguments: { from: TODAY_FROM, limit: 50, cursor: "c1" } },
    ]);
    await h.releaseToolCall();
    await expect(rows(h)).toHaveCount(7);
    await btn(h, "続きを読む").click();
    await h.waitCalls("tools/call", 2);
    await h.releaseToolCall();
    await expect(alertOf(h)).toHaveText("記録を読めませんでした。もう一度押してください。");
    await expect(rows(h)).toHaveCount(7);
    await btn(h, "続きを読む").click();
    await h.waitCalls("tools/call", 3);
    await h.releaseToolCall();
    await expect(foot(h)).toHaveText(["Kaname で開く"]);
  });

  test("K1523-UI-024 Kaname で開く：会社の記録は /audit・メンバーも /audit・Claude が開かない時は理由", async ({
    page,
  }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL));
    await btn(h, "Kaname で開く").click();
    await h.waitCalls("ui/open-link", 1);
    expect(await links(h)).toEqual([`${WEB}/audit`]);
    const h2 = await open(page, { from: TODAY_FROM }, list([ALL[0]], "self"));
    await btn(h2, "Kaname で開く").click();
    await h2.waitCalls("ui/open-link", 1);
    expect(await links(h2)).toEqual([`${WEB}/audit`]);
    // Claude が開かない（ui/open-link の答えが isError 真）→ 理由・押せる形のまま・形は替えない
    const h3 = await open(page, { from: TODAY_FROM }, list(ALL), { linkResult: { isError: true } });
    await btn(h3, "Kaname で開く").click();
    await h3.waitCalls("ui/open-link", 1);
    expect(await links(h3)).toEqual([`${WEB}/audit`]);
    await expect(alertOf(h3)).toHaveText("Kaname を開けませんでした。もう一度押してください。");
    await expect(btn(h3, "Kaname で開く")).toHaveJSProperty("disabled", false);
    await expect(state(h3)).toHaveAttribute("data-card-state", "lg-recent");
  });

  test("K1523-UI-025 Claude がまた呼んだ：新しい答えに替わる・前の切り替えの答えは後から届いても使わない", async ({
    page,
  }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), {
      holdToolCalls: true,
      toolCalls: { list_audit_events: [list(ALL)], get_ticket: [TICKET] },
    });
    await seg(h, "見られるチケット").click();
    await h.waitCalls("tools/call", 1);
    await h.sendToolInput({ ticket_id: T128 });
    await h.sendToolResult(list([ALL[0]]));
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-ticket");
    await h.waitCalls("tools/call", 2);
    // 止めて置いた古い順に返す：先に前の切り替えの答え（list(ALL)）・次に get_ticket
    await h.releaseToolCall();
    await h.releaseToolCall();
    await expect(h.frame.getByRole("heading", { name: "EG-128 の記録", exact: true })).toBeVisible();
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-ticket");
    await expect(rows(h)).toHaveCount(1);
    await expect(h.frame.getByRole("group", { name: "記録の範囲" })).toHaveCount(0);
  });

  test("K1523-UI-026 名前・文・番号の HTML は字として出る", async ({ page }) => {
    const evil = '<img src=x onerror="window.__xss=1">';
    const h = await open(
      page,
      { from: TODAY_FROM },
      list([e("1", "2026-12-06T01:44:00Z", evil, true, evil, tk(T128, evil))]),
    );
    await expect(rows(h).nth(0).locator(".ccl-target")).toHaveText(evil);
    await expect(h.frame.locator("img")).toHaveCount(0);
    expect(
      await h.frame.locator("body").evaluate(() => (window as unknown as { __xss?: number }).__xss),
    ).toBeUndefined();
  });

  test("K1523-UI-027 呼ぶ道具は list_audit_events・get_me・get_ticket だけ・ui/message 0", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), {
      toolCalls: {
        get_me: [ME],
        list_audit_events: [list(ALL), list(ALL), list(ALL, "all", "c1"), list([], "all", null)],
      },
    });
    await seg(h, "自分の操作").click();
    await expect(seg(h, "自分の操作")).toHaveAttribute("aria-pressed", "true");
    await seg(h, "見られるチケット").click();
    await expect(seg(h, "見られるチケット")).toHaveAttribute("aria-pressed", "true");
    await seg(h, "会社全体").click();
    await expect(seg(h, "会社全体")).toHaveAttribute("aria-pressed", "true");
    await btn(h, /全部を見る/).click();
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-full");
    await btn(h, "続きを読む").click();
    await expect(foot(h)).toHaveText(["Kaname で開く"]);
    await btn(h, "Kaname で開く").click();
    await h.waitCalls("ui/open-link", 1);
    const names = new Set(await toolNames(h));
    expect([...names].every((n) => ["list_audit_events", "get_me", "get_ticket"].includes(n))).toBe(true);
    expect(await h.calls("ui/message")).toEqual([]);
  });

  test("K1523-UI-028 幅 320・375・480・700：はみ出し 0・480 以下は範囲が全幅で高さ 44 以上", async ({ page }) => {
    for (const width of [320, 375, 480, 700]) {
      const h = await open(page, { from: TODAY_FROM }, list(ALL), { width });
      await expect(rows(h)).toHaveCount(4);
      expect(await cardOverflowX(h.frame), `幅 ${width}`).toBeLessThanOrEqual(0);
      // カードの根の横の溢れも数で測る（P24・R-132）
      expect(await state(h).evaluate((e) => e.scrollWidth - e.clientWidth), `幅 ${width} の根`).toBeLessThanOrEqual(0);
      const box = await seg(h, "会社全体").boundingBox();
      const group = await h.frame.getByRole("group", { name: "記録の範囲" }).boundingBox();
      const body = await state(h).boundingBox();
      if (width <= 480) {
        expect(box && box.height >= 44, `幅 ${width} の高さ`).toBe(true);
        expect(group && body && group.width >= body.width - 64, `幅 ${width} の全幅`).toBe(true);
        await expect(btn(h, /全部を見る/)).toBeHidden();
      } else {
        await expect(btn(h, /全部を見る/)).toBeVisible();
      }
    }
  });

  test("K1523-UI-029 時刻：今日の行は HH:mm・前の日の行は MM/DD HH:mm（日本の時刻）", async ({ page }) => {
    const h = await open(
      page,
      {},
      list([
        ALL[0],
        e("x", "2026-12-05T14:59:00Z", "鈴木", false, "仕事を始めた", null),
        e("y", "2026-12-05T06:20:00Z", "高本", false, "チケットを作った", null),
      ]),
    );
    await expect(rows(h).locator(".ccl-when")).toHaveText(["10:44", "12/05 23:59", "12/05 15:20"]);
  });

  test("K1523-UI-030 Claude からの札は via claude の行だけ", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL.slice(0, 4)));
    const badge = (i: number) => rows(h).nth(i).getByText("Claude から", { exact: true });
    await expect(badge(0)).toHaveCount(1);
    await expect(badge(1)).toHaveCount(1);
    await expect(badge(2)).toHaveCount(0);
    await expect(badge(3)).toHaveCount(1);
  });

  test("K1523-UI-031 入力の後に取りやめ（tool-cancelled）：取りやめの形 → もう一度読むで入力と同じ引数で 1 回", async ({
    page,
  }) => {
    const h = await open(page, { from: TODAY_FROM }, null, { toolCalls: { list_audit_events: [list(ALL)] } });
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-loading");
    await h.cancelTool("利用者が止めた");
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-cancelled");
    await expect(h.frame.getByRole("heading", { level: 2 })).toHaveText("今日の記録");
    await expect(
      h.frame.getByText("会社全体・新しい順。Claude からの操作は名前のあとに札", { exact: true }),
    ).toBeVisible();
    await expect(h.frame.getByRole("heading", { name: "読み込みを取りやめました", exact: true })).toBeVisible();
    await expect(h.frame.getByText("もう一度読むと、記録を表示します。")).toBeVisible();
    await expect(foot(h)).toHaveText(["Kaname で開く", "もう一度読む"]);
    // 答えが無いので Kaname の場所も無い：押せない形と理由
    await expectOff(btn(h, "Kaname で開く"));
    expect(await reasonOf(h, btn(h, "Kaname で開く"))).toBe(NO_WEB);
    await btn(h, "もう一度読む").click();
    const calls = await h.waitCalls("tools/call", 1);
    expect(calls[0]!.params).toEqual({ name: "list_audit_events", arguments: { from: TODAY_FROM } });
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-recent");
    // Claude が絞った入力（rangesFor が null）の取りやめ：頭は読み込み中と同じ「記録」と UI-009 の字（SUB_ALL を出さない）
    const q = await open(page, { q: "請求書" }, null);
    await expect(state(q)).toHaveAttribute("data-card-state", "lg-loading");
    await q.cancelTool("利用者が止めた");
    await expect(state(q)).toHaveAttribute("data-card-state", "lg-cancelled");
    await expect(q.frame.getByRole("heading", { level: 2 })).toHaveText("記録");
    await expect(q.frame.getByText("新しい順。Claude からの操作は名前のあとに札", { exact: true })).toBeVisible();
    await expect(
      q.frame.getByText("会社全体・新しい順。Claude からの操作は名前のあとに札", { exact: true }),
    ).toHaveCount(0);
  });

  test("K1523-UI-032 Claude が ui/initialize に答えない → 棒（aria-busy）／誤りで答える → カードを表示できない", async ({
    page,
  }) => {
    const c = await open(page, { from: TODAY_FROM }, list(ALL), { handshake: false });
    await c.waitCalls("ui/initialize", 1);
    await expect(state(c)).toHaveAttribute("data-card-state", "lg-loading");
    await expect(c.card).toHaveAttribute("aria-busy", "true");
    const buttons = c.frame.getByRole("button");
    await expect(buttons).toHaveCount(2);
    for (const b of await buttons.all()) await expectOff(b);
    expect(await tools(c)).toEqual([]);

    const f = await open(page, { from: TODAY_FROM }, list(ALL), { handshake: "error" });
    await expect(state(f)).toHaveAttribute("data-card-state", "failed");
    await expect(f.frame.getByRole("heading", { name: "カードを表示できませんでした", exact: true })).toBeVisible();
    await expect(f.frame.getByText("Claude の会話の中で開き直してください。")).toBeVisible();
    await expect(f.frame.getByRole("button")).toHaveCount(0);
    expect(await tools(f)).toEqual([]);
  });

  test("K1523-UI-033 答えに Kaname の場所が無い：開く系は押せない形と理由・押しても open-link 0・全画面の対象もボタンにしない", async ({
    page,
  }) => {
    const cases: [ToolResult, string][] = [
      [list(ALL, "all", null, null), "Kaname で開く"],
      [bad(401, "UNAUTHENTICATED", "x", null), "Kaname にログインする"],
      [bad(403, "MCP_PLAN_CLOSED", "x", null), "Kaname で開く"],
    ];
    for (const [result, label] of cases) {
      const h = await open(page, { from: TODAY_FROM }, result);
      const b = btn(h, label);
      await expectOff(b, label);
      expect(await reasonOf(h, b), label).toBe(NO_WEB);
      await b.click({ force: true });
      expect(await h.calls("ui/open-link"), label).toEqual([]);
    }
    const h = await open(page, { from: TODAY_FROM }, list(ALL, "all", null, null));
    await btn(h, /全部を見る/).click();
    await expect(state(h)).toHaveAttribute("data-card-state", "lg-full");
    await expect(rows(h).nth(0).locator(".ccl-target")).toHaveText("EG-128");
    await expect(rows(h).getByRole("button")).toHaveCount(0);
  });
});
