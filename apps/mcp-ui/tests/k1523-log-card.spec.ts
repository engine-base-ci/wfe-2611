// K-1523「Claude の中のカード：記録」の画面の試験（実 Chrome）。
//   K-1519 の偽の器（openCard）で apps/mcp-ui/dist/log.html を開き、道具の入力と答えを渡し、
//   カードからの tools/call・ui/open-link・ui/request-display-mode を偽の器が受けて数える。下絵との突き合わせは K-1519 の matchCard。
//   行 ID は 11_tickets/K-1523.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { matchCard, openCard, type CardHost, type ToolReply } from "./_lib/card-host";

const WEB = "https://kaname.example";
// 物語の今日は 2026-12-06（日）10:50（日本の時刻）
const NOW = "2026-12-06T01:50:00Z";
const TODAY_FROM = "2026-12-05T15:00:00Z";
const T128 = "11111111-1111-4111-8111-111111111111";
const T129 = "22222222-2222-4222-8222-222222222222";

function e(id: string, at: string, who: string | null, via: boolean, text: string, target: Record<string, unknown> | null, over: Record<string, unknown> = {}) {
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
  e("6", "2026-12-06T00:12:00Z", "鈴木", false, "佐藤 の役割を メンバー から マネージャー に変えた", { type: "members", id: "m9", label: "佐藤" }),
  e("7", "2026-12-05T23:55:00Z", "高本", false, "Claude を Kaname につないだ", null),
];
const ok = (data: unknown): ToolReply => ({ isError: false, structuredContent: { data }, content: [{ type: "text", text: "{}" }] });
const bad = (status: number, code: string | null, text = "x"): ToolReply => ({
  isError: true,
  structuredContent: { status, code },
  content: [{ type: "text", text }],
});
const list = (entries: unknown[], scope = "all", next_cursor: string | null = null) => ok({ entries, next_cursor, scope });
const ME = ok({ member: { id: "m-me", name: "佐藤" }, workspaces: [], workspace_name: "テスト" });

type Opts = { width?: number; displayModes?: readonly string[]; answers?: Record<string, ToolReply | "hold"> };
/** カードを開き、list_audit_events の入力と答えを渡す。answers に無い道具は待たせない（偽の器は 503 を返す） */
async function open(page: Page, input: Record<string, unknown>, result: ToolReply | null, o: Opts = {}) {
  const host = await openCard(page, "log", { now: NOW, webBase: WEB, width: o.width, displayModes: o.displayModes, answers: o.answers ?? {} });
  await host.sendInput("list_audit_events", input);
  if (result) await host.sendResult(result);
  return host;
}
const card = (h: CardHost) => h.frame.locator("[data-card-state]");
const seg = (h: CardHost, name: string) => h.frame.getByRole("group", { name: "記録の範囲" }).getByRole("button", { name });
const btn = (h: CardHost, name: string | RegExp) => h.frame.getByRole("button", { name });
const rows = (h: CardHost) => h.frame.locator("ol.ccl-log > li");
const calls = async (h: CardHost) => (await h.toolCalls()).map((c) => c.name);

test.describe("K-1523 記録のカード", () => {
  test("K1523-UI-001 下絵 lg-* の 9 状態 × 2 幅 × 明るい・暗い の突き合わせ", async ({ page }) => {
    const ids = ["lg-recent", "lg-ticket", "lg-member", "lg-loading", "lg-nothing", "lg-error", "lg-off-plan", "lg-auth", "lg-full"];
    for (const id of ids) {
      const widths = id === "lg-full" ? (["wide", 375] as const) : ([700, 375] as const);
      for (const width of widths) {
        for (const theme of ["light", "dark"] as const) {
          const r = await matchCard(page, { card: "log", mock: `/dev/mock/v105-claude-cards/${id}`, state: id, width, theme });
          expect(r.bad, `${id} ${width} ${theme}`).toEqual([]);
        }
      }
    }
  });

  test("K1523-UI-002 管理者の今日：頭・範囲・4 行・操作 2 つ・道具を呼ばない", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { displayModes: ["inline", "fullscreen"] });
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-recent");
    await expect(h.frame.getByRole("heading", { name: "今日の記録" })).toBeVisible();
    await expect(h.frame.getByText("会社全体・新しい順。Claude からの操作は名前のあとに札")).toBeVisible();
    await expect(seg(h, "会社全体")).toHaveAttribute("aria-pressed", "true");
    await expect(seg(h, "自分の操作")).toHaveAttribute("aria-pressed", "false");
    await expect(rows(h)).toHaveCount(4);
    await expect(rows(h).locator(".ccl-when")).toHaveText(["10:44", "10:42", "10:30", "09:58"]);
    await expect(rows(h).nth(0).locator(".ccl-what")).toHaveText("高本 Claude から が 期限・担当者を変えた");
    await expect(rows(h).nth(2).locator(".ccl-what")).toHaveText("佐藤 が 状態を「作業中」にした");
    await expect(rows(h).locator(".ccl-target")).toHaveText(["EG-128", "EG-129", "EG-128", "EG-121"]);
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く", "全部を見る（ほか 3 件）"]);
    expect(await h.toolCalls()).toEqual([]);
  });

  test("K1523-UI-003 入力だけ届いて答えがまだ：棒・押せない 2 つ・道具を呼ばない", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, null);
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-loading");
    await expect(h.frame.getByRole("status", { name: "読み込んでいます" })).toHaveAttribute("aria-busy", "true");
    await expect(btn(h, "Kaname で開く")).toBeDisabled();
    await expect(btn(h, "全部を見る")).toBeDisabled();
    expect(await h.toolCalls()).toEqual([]);
  });

  test("K1523-UI-004 メンバー（scope self）：見られるチケットが押した形・会社全体は灰と理由", async ({ page }) => {
    const mine = [ALL[0], ALL[2]];
    const h = await open(page, { from: TODAY_FROM }, list(mine, "self"));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-member");
    await expect(h.frame.getByText("自分の操作と、見られるチケットの記録・新しい順")).toBeVisible();
    await expect(seg(h, "見られるチケット")).toHaveAttribute("aria-pressed", "true");
    const all = seg(h, "会社全体");
    await expect(all).toBeDisabled();
    const whyId = await all.getAttribute("aria-describedby");
    await expect(h.frame.locator(`#${whyId}`)).toHaveText("会社全体の記録は管理者とマネージャーが見られます");
    await all.click({ force: true });
    expect(await h.toolCalls()).toEqual([]);
  });

  test("K1523-UI-005 自分の操作を押す：get_me 1 回 → member_id で 1 回・待つ間は押せない・3 回押しても 1 回", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { answers: { get_me: "hold", list_audit_events: "hold" } });
    await seg(h, "自分の操作").click();
    await seg(h, "自分の操作").click({ force: true });
    await seg(h, "自分の操作").click({ force: true });
    await expect(seg(h, "会社全体")).toBeDisabled();
    await h.release("get_me", ME);
    await expect.poll(() => calls(h)).toEqual(["get_me", "list_audit_events"]);
    await h.release("list_audit_events", list([ALL[2]], "all"));
    await expect(seg(h, "自分の操作")).toHaveAttribute("aria-pressed", "true");
    await expect(rows(h)).toHaveCount(1);
    await expect(h.frame.getByText("自分の操作・新しい順。Claude からの操作は名前のあとに札")).toBeVisible();
    const c = await h.toolCalls();
    expect(c[0]).toEqual({ name: "get_me", arguments: {} });
    expect(c[1]).toEqual({ name: "list_audit_events", arguments: { from: TODAY_FROM, member_id: "m-me", limit: 50 } });
    await seg(h, "会社全体").click();
    await h.release("list_audit_events", list(ALL));
    await seg(h, "自分の操作").click();
    await h.release("list_audit_events", list([ALL[2]], "all"));
    await expect(rows(h)).toHaveCount(1);
    expect((await calls(h)).filter((n) => n === "get_me")).toHaveLength(1);
  });

  test("K1523-UI-006 管理者が見られるチケットを押す：絞りなしで 1 回・対象がチケットの行だけ", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { answers: { list_audit_events: list(ALL) } });
    await seg(h, "見られるチケット").click();
    await expect(seg(h, "見られるチケット")).toHaveAttribute("aria-pressed", "true");
    expect(await h.toolCalls()).toEqual([{ name: "list_audit_events", arguments: { from: TODAY_FROM, limit: 50 } }]);
    await expect(rows(h).locator(".ccl-target")).toHaveText(["EG-128", "EG-129", "EG-128", "EG-121"]);
    await expect(h.frame.getByText("チケットの記録・新しい順。Claude からの操作は名前のあとに札")).toBeVisible();
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く", "全部を見る（ほか 1 件）"]);
  });

  test("K1523-UI-007 会社全体に戻す：Claude の期間のまま limit 50 で 1 回", async ({ page }) => {
    const input = { from: TODAY_FROM, to: "2026-12-06T14:59:59Z" };
    const h = await open(page, input, list(ALL), { answers: { list_audit_events: list(ALL) } });
    await seg(h, "見られるチケット").click();
    await expect(seg(h, "見られるチケット")).toHaveAttribute("aria-pressed", "true");
    await seg(h, "会社全体").click();
    await expect(seg(h, "会社全体")).toHaveAttribute("aria-pressed", "true");
    expect((await h.toolCalls()).map((c) => c.arguments)).toEqual([
      { ...input, limit: 50 },
      { ...input, limit: 50 },
    ]);
  });

  test("K1523-UI-008 切り替えの失敗：行と押した形はそのまま＋理由・get_me の失敗・401 はログイン切れ", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { answers: { list_audit_events: bad(503, null), get_me: bad(503, null) } });
    await seg(h, "見られるチケット").click();
    await expect(h.frame.getByText("記録を読めませんでした。もう一度押してください。")).toBeVisible();
    await expect(seg(h, "会社全体")).toHaveAttribute("aria-pressed", "true");
    await expect(rows(h)).toHaveCount(4);
    await seg(h, "自分の操作").click();
    await expect(h.frame.getByText("自分の操作を読めませんでした。もう一度押してください。")).toBeVisible();
    expect((await calls(h)).filter((n) => n === "list_audit_events")).toHaveLength(1);
    const h2 = await open(page, { from: TODAY_FROM }, list(ALL), { answers: { list_audit_events: bad(401, "UNAUTHENTICATED") } });
    await seg(h2, "見られるチケット").click();
    await expect(card(h2)).toHaveAttribute("data-card-state", "lg-auth");
  });

  test("K1523-UI-009 Claude が人・札・ことばで絞った：範囲の切り替えを出さない", async ({ page }) => {
    for (const input of [{ member_id: "m-sato" }, { kind: "ai" }, { q: "請求書" }]) {
      const h = await open(page, input, list(ALL.slice(0, 2)));
      await expect(rows(h)).toHaveCount(2);
      await expect(h.frame.getByRole("group", { name: "記録の範囲" })).toHaveCount(0);
      await expect(h.frame.getByText("新しい順。Claude からの操作は名前のあとに札")).toBeVisible();
      await expect(h.frame.getByRole("heading", { name: "記録" })).toBeVisible();
    }
  });

  test("K1523-UI-010 1 本のチケット：get_ticket 1 回・頭は番号と題名・範囲なし・対象の行なし・開くはその頁", async ({ page }) => {
    const one = [ALL[0], ALL[2], e("8", "2026-12-05T06:20:00Z", "高本", false, "チケットを作った", tk(T128, "EG-128"))];
    const h = await open(page, { ticket_id: T128 }, list(one), {
      answers: { get_ticket: ok({ ticket: { id: T128, number: "EG-128", title: "セイコー商事の 11 月分の請求書を送る" } }) },
    });
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-ticket");
    await expect(h.frame.getByRole("heading", { name: "EG-128 の記録" })).toBeVisible();
    await expect(h.frame.getByText("セイコー商事の 11 月分の請求書を送る・新しい順")).toBeVisible();
    await expect(h.frame.getByRole("group", { name: "記録の範囲" })).toHaveCount(0);
    await expect(rows(h).locator(".ccl-target")).toHaveCount(0);
    await expect(rows(h).locator(".ccl-when")).toHaveText(["10:44", "10:30", "12/05 15:20"]);
    expect(await h.toolCalls()).toEqual([{ name: "get_ticket", arguments: { ticket_id: T128 } }]);
    await btn(h, "Kaname で開く").click();
    await expect.poll(() => h.links()).toEqual([`${WEB}/tickets/${T128}`]);
  });

  test("K1523-UI-011 1 本：get_ticket が読めない（404・503）→ 番号は行から・行はそのまま", async ({ page }) => {
    for (const r of [bad(404, "NOT_FOUND"), bad(503, null)]) {
      const h = await open(page, { ticket_id: T128 }, list([ALL[0]]), { answers: { get_ticket: r } });
      await expect(h.frame.getByRole("heading", { name: "EG-128 の記録" })).toBeVisible();
      await expect(h.frame.getByText("新しい順", { exact: true })).toBeVisible();
      await expect(rows(h)).toHaveCount(1);
      await expect(card(h)).toHaveAttribute("data-card-state", "lg-ticket");
    }
    const h = await open(page, { ticket_id: T128 }, list([]), { answers: { get_ticket: bad(503, null) } });
    await expect(h.frame.getByRole("heading", { name: "チケットの記録" })).toBeVisible();
  });

  test("K1523-UI-012 空（今日の記録が無い）：空の字・範囲は出る・操作は開くだけ", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list([]));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-nothing");
    await expect(h.frame.getByRole("heading", { name: "今日の記録はまだありません" })).toBeVisible();
    await expect(h.frame.getByText("チケットを作る・直す・渡すと、ここに新しい順に並びます")).toBeVisible();
    await expect(h.frame.getByRole("group", { name: "記録の範囲" })).toBeVisible();
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く"]);
    const h2 = await open(page, {}, list([]));
    await expect(h2.frame.getByRole("heading", { name: "記録はまだありません" })).toBeVisible();
  });

  test("K1523-UI-013 絞った後の 0 件：条件に合う記録はありません", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { answers: { get_me: ME, list_audit_events: list([]) } });
    await seg(h, "自分の操作").click();
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-nohit");
    await expect(h.frame.getByRole("heading", { name: "条件に合う記録はありません" })).toBeVisible();
    await expect(h.frame.getByText("範囲を変えるか、Kaname で探してください")).toBeVisible();
    await expect(seg(h, "自分の操作")).toHaveAttribute("aria-pressed", "true");
    const h2 = await open(page, { kind: "ai" }, list([]));
    await expect(card(h2)).toHaveAttribute("data-card-state", "lg-nohit");
  });

  test("K1523-UI-014 読めない（503）→ もう一度読む：同じ入力で 1 回・待つ間は棒・成功で普通の形", async ({ page }) => {
    const input = { from: TODAY_FROM, limit: 20 };
    const h = await open(page, input, bad(503, null, "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）"), {
      answers: { list_audit_events: "hold" },
    });
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-error");
    await expect(h.frame.getByRole("heading", { name: "記録を読めませんでした" })).toBeVisible();
    await expect(h.frame.getByText("Kaname とつながりませんでした。少し待ってから、もう一度読んでください")).toBeVisible();
    await expect(h.frame.locator("footer button")).toHaveText(["もう一度読む"]);
    await btn(h, "もう一度読む").click();
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-loading");
    expect(await h.toolCalls()).toEqual([{ name: "list_audit_events", arguments: input }]);
    await h.release("list_audit_events", list(ALL));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-recent");
    await expect(rows(h)).toHaveCount(4);
  });

  test("K1523-UI-015 読めない：429・中身の無い答え・器の誤りも同じ形", async ({ page }) => {
    for (const r of [bad(429, "RATE_LIMITED"), { isError: true, content: [{ type: "text", text: "x" }] } as ToolReply, ok({ entries: "x" })]) {
      const h = await open(page, { from: TODAY_FROM }, r);
      await expect(card(h)).toHaveAttribute("data-card-state", "lg-error");
      await expect(btn(h, "もう一度読む")).toBeEnabled();
    }
  });

  test("K1523-UI-016 プランで閉じた：記録を開けません・開くは /audit・道具を呼ばない", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, bad(403, "MCP_PLAN_CLOSED", "いまのプランでは使えません（記録）"));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-off-plan");
    await expect(h.frame.getByRole("heading", { name: "記録を開けません" })).toBeVisible();
    await expect(h.frame.getByText("今のプランでは、Claude から記録を見られません。プランは管理者が Kaname で変えられます")).toBeVisible();
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く"]);
    await btn(h, "Kaname で開く").click();
    await expect.poll(() => h.links()).toEqual([`${WEB}/audit`]);
    expect(await h.toolCalls()).toEqual([]);
  });

  test("K1523-UI-017 403（ほか）・404：記録を開けません＋口の文・開くだけ", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, bad(403, "FORBIDDEN", "この操作をする権限がありません"));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-closed");
    await expect(h.frame.getByRole("heading", { name: "記録を開けません" })).toBeVisible();
    await expect(h.frame.getByText("この操作をする権限がありません")).toBeVisible();
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く"]);
    const h2 = await open(page, { ticket_id: T128 }, bad(404, "NOT_FOUND", "見つかりません（消されたか、見る権限がありません）"));
    await expect(h2.frame.getByText("見つかりません（消されたか、見る権限がありません）")).toBeVisible();
    await btn(h2, "Kaname で開く").click();
    await expect.poll(() => h2.links()).toEqual([`${WEB}/tickets/${T128}`]);
    expect(await h2.toolCalls()).toEqual([]);
  });

  test("K1523-UI-018 入力の誤り（422）：記録を読めませんでした＋口の文・もう一度読むは出さない", async ({ page }) => {
    const text = "入力を受け付けられませんでした（limit：1〜100）";
    const h = await open(page, { limit: 500 }, bad(422, "E-AUD-001", text));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-bad");
    await expect(h.frame.getByRole("heading", { name: "記録を読めませんでした" })).toBeVisible();
    await expect(h.frame.getByText(text)).toBeVisible();
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く"]);
  });

  test("K1523-UI-019 ログインが切れた（401）：ログインするだけ・/login を開く", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, bad(401, "UNAUTHENTICATED"));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-auth");
    await expect(h.frame.getByRole("heading", { name: "Kaname へのログインが切れました" })).toBeVisible();
    await expect(h.frame.getByText("もう一度ログインすると、記録をこのまま見られます")).toBeVisible();
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname にログインする"]);
    await btn(h, "Kaname にログインする").click();
    await expect.poll(() => h.links()).toEqual([`${WEB}/login`]);
    expect(await h.toolCalls()).toEqual([]);
  });

  test("K1523-UI-020 全部を見る：全画面を 1 回頼む → 広い形（全部の行・日の見出し・対象を押すとその頁）", async ({ page }) => {
    const del = e("9", "2026-12-05T06:00:00Z", "高本", false, "チケット EG-90 を消した", tk("99999999-9999-4999-8999-999999999999", "EG-90"), { kind: "deleted", deleted: true });
    const h = await open(page, { from: "2026-12-04T15:00:00Z" }, list([...ALL, del]), { displayModes: ["inline", "fullscreen"] });
    await btn(h, /全部を見る/).click();
    await btn(h, /全部を見る/).click({ force: true }).catch(() => undefined);
    await expect.poll(() => h.displayRequests()).toEqual(["fullscreen"]);
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-full");
    await expect(h.frame.getByRole("heading", { name: "記録" })).toBeVisible();
    await expect(rows(h)).toHaveCount(8);
    await expect(h.frame.locator(".ccl-day")).toHaveText(["今日 12/06（日）", "12/05（土）"]);
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く"]);
    await rows(h).nth(0).getByRole("button", { name: "EG-128" }).click();
    await expect.poll(() => h.links()).toEqual([`${WEB}/tickets/${T128}`]);
    await expect(rows(h).nth(7).getByRole("button")).toHaveCount(0);
    await expect(rows(h).nth(7).locator(".ccl-target")).toHaveText("EG-90");
    expect(await h.toolCalls()).toEqual([]);
  });

  test("K1523-UI-021 全部を見るを出さない・頼めない：幅 375・器が全画面を持たない・器が断る", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { width: 375, displayModes: ["inline", "fullscreen"] });
    await expect(btn(h, /全部を見る/)).toBeHidden();
    await expect(btn(h, "Kaname で開く")).toBeVisible();
    const h2 = await open(page, { from: TODAY_FROM }, list(ALL), { displayModes: ["inline"] });
    await expect(btn(h2, /全部を見る/)).toHaveCount(0);
    const h3 = await open(page, { from: TODAY_FROM }, list(ALL), { displayModes: ["inline", "fullscreen"] });
    await h3.failNext("ui/request-display-mode");
    await btn(h3, /全部を見る/).click();
    await expect(h3.frame.getByText("広い形で開けませんでした。Kaname で開いてください。")).toBeVisible();
    await expect(card(h3)).toHaveAttribute("data-card-state", "lg-recent");
    await expect(btn(h3, /全部を見る/)).toBeEnabled();
  });

  test("K1523-UI-022 全部を見るの字：続きがあれば「以上」・4 行以下で続きなしは出さない", async ({ page }) => {
    const modes = ["inline", "fullscreen"];
    const h = await open(page, { from: TODAY_FROM }, list(ALL, "all", "c1"), { displayModes: modes });
    await expect(btn(h, /全部を見る/)).toHaveText("全部を見る（ほか 3 件以上）");
    const h2 = await open(page, { from: TODAY_FROM }, list(ALL.slice(0, 4)), { displayModes: modes });
    await expect(h2.frame.locator("footer button")).toHaveText(["Kaname で開く"]);
    const h3 = await open(page, { from: TODAY_FROM }, list(ALL.slice(0, 4), "all", "c1"), { displayModes: modes });
    await expect(btn(h3, /全部を見る/)).toHaveText("全部を見る");
  });

  test("K1523-UI-023 広い形の続きを読む：続きの印で 1 回・足して並べる・続きが無くなれば消える・失敗は理由", async ({ page }) => {
    const input = { from: TODAY_FROM };
    const h = await open(page, input, list(ALL.slice(0, 5), "all", "c1"), {
      displayModes: ["inline", "fullscreen"],
      answers: { list_audit_events: "hold" },
    });
    await btn(h, /全部を見る/).click();
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-full");
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く", "続きを読む"]);
    await btn(h, "続きを読む").click();
    await btn(h, "続きを読む").click({ force: true });
    expect(await h.toolCalls()).toEqual([{ name: "list_audit_events", arguments: { from: TODAY_FROM, limit: 50, cursor: "c1" } }]);
    await h.release("list_audit_events", list(ALL.slice(5), "all", "c2"));
    await expect(rows(h)).toHaveCount(7);
    await btn(h, "続きを読む").click();
    await h.release("list_audit_events", bad(503, null));
    await expect(h.frame.getByText("記録を読めませんでした。もう一度押してください。")).toBeVisible();
    await expect(rows(h)).toHaveCount(7);
    await btn(h, "続きを読む").click();
    await h.release("list_audit_events", list([], "all", null));
    await expect(h.frame.locator("footer button")).toHaveText(["Kaname で開く"]);
  });

  test("K1523-UI-024 Kaname で開く：会社の記録は /audit・メンバーも /audit・開けないは理由", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL));
    await btn(h, "Kaname で開く").click();
    await expect.poll(() => h.links()).toEqual([`${WEB}/audit`]);
    const h2 = await open(page, { from: TODAY_FROM }, list([ALL[0]], "self"));
    await btn(h2, "Kaname で開く").click();
    await expect.poll(() => h2.links()).toEqual([`${WEB}/audit`]);
    await h2.failNext("ui/open-link");
    await btn(h2, "Kaname で開く").click();
    await expect(h2.frame.getByText("Kaname を開けませんでした。もう一度押してください。")).toBeVisible();
    await expect(btn(h2, "Kaname で開く")).toBeEnabled();
  });

  test("K1523-UI-025 Claude がまた呼んだ：新しい答えに替わる・前の切り替えの答えは後から届いても使わない", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), { answers: { list_audit_events: "hold" } });
    await seg(h, "見られるチケット").click();
    await h.sendInput("list_audit_events", { ticket_id: T128 });
    await h.sendResult(list([ALL[0]]));
    await h.release("list_audit_events", list(ALL));
    await expect(card(h)).toHaveAttribute("data-card-state", "lg-ticket");
    await expect(rows(h)).toHaveCount(1);
    await expect(h.frame.getByRole("group", { name: "記録の範囲" })).toHaveCount(0);
  });

  test("K1523-UI-026 名前・文・番号の HTML は字として出る", async ({ page }) => {
    const evil = "<img src=x onerror=\"window.__xss=1\">";
    const h = await open(page, { from: TODAY_FROM }, list([e("1", "2026-12-06T01:44:00Z", evil, true, evil, tk(T128, evil))]));
    await expect(rows(h).nth(0).locator(".ccl-target")).toHaveText(evil);
    await expect(h.frame.locator("img")).toHaveCount(0);
    expect(await h.frame.locator("body").evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test("K1523-UI-027 呼ぶ道具は list_audit_events・get_me・get_ticket だけ（書く道具を呼ばない）", async ({ page }) => {
    const h = await open(page, { from: TODAY_FROM }, list(ALL), {
      displayModes: ["inline", "fullscreen"],
      answers: { get_me: ME, list_audit_events: list(ALL, "all", "c1") },
    });
    await seg(h, "自分の操作").click();
    await seg(h, "見られるチケット").click();
    await seg(h, "会社全体").click();
    await btn(h, /全部を見る/).click();
    await btn(h, "続きを読む").click();
    await btn(h, "Kaname で開く").click();
    await expect.poll(() => h.links()).toHaveLength(1);
    const names = new Set(await calls(h));
    expect([...names].every((n) => ["list_audit_events", "get_me", "get_ticket"].includes(n))).toBe(true);
    expect(await h.messages()).toEqual([]);
  });

  test("K1523-UI-028 幅 320・375・480・700：はみ出し 0・480 以下は範囲が全幅で高さ 44 以上", async ({ page }) => {
    for (const width of [320, 375, 480, 700]) {
      const h = await open(page, { from: TODAY_FROM }, list(ALL), { width, displayModes: ["inline", "fullscreen"] });
      await expect(rows(h)).toHaveCount(4);
      const over = await h.frame.locator("body").evaluate((b) => b.scrollWidth - b.clientWidth);
      expect(over, `幅 ${width}`).toBeLessThanOrEqual(0);
      const box = await seg(h, "会社全体").boundingBox();
      const group = await h.frame.getByRole("group", { name: "記録の範囲" }).boundingBox();
      const body = await h.frame.locator("[data-card-state]").boundingBox();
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
    const h = await open(page, {}, list([ALL[0], e("x", "2026-12-05T14:59:00Z", "鈴木", false, "仕事を始めた", null), e("y", "2026-12-05T06:20:00Z", "高本", false, "チケットを作った", null)]));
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
});
