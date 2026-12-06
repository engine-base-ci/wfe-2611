// K-1519 Claude の中のカード「一覧」（MCP Apps・道具 list_tickets の答え）の画面の試験（実 Chrome・実装より先に積む）。
//   決める人の答え（answer=442f307814dc・D-191.10）：会話の中は小さなカード（操作 2 つ・値 4〜5・Claude の色と字・Kaname の印なし）。深い操作は「Kaname で開く」。
//   カードは束ねた生成物（apps/mcp-ui/build/cards.generated.ts の CARD_HTML.list）だけを、作り物の Claude（tests/k/mcp-card-host.ts）の sandbox の iframe で開く。
//   正の絵は置き場 /dev/mock/v105-claude-cards の list-*（見た目の細部は人が確かめる行 UI-024）。
//   期限の年は今日の年から作る（同じ年は「MM/DD」）。時間で待たない（カードの data-card-state・aria-busy と、作り物の Claude の控えを待つ・D-191.16）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Locator } from "@playwright/test";
import {
  CLAUDE_DARK,
  WEB,
  cardOverflowX,
  errResult,
  okResult,
  openCard,
  type CardHostHandle,
  type HostOptions,
} from "./mcp-card-host";

const Y = new Date().getFullYear();

const STAGES = {
  todo: { name: "未着手", key: "todo" },
  doing: { name: "作業中", key: "doing" },
  checking: { name: "確認中", key: "checking" },
  awaiting: { name: "承認待ち", key: "awaiting_approval" },
} as const;
const SCOPES: Record<string, { id: string; name: string; code: string }> = {
  EG: { id: "s-eg", name: "営業", code: "EG" },
  JD: { id: "s-jd", name: "受託開発", code: "JD" },
  KR: { id: "s-kr", name: "経理", code: "KR" },
};

function item(
  number: string,
  title: string,
  stage: keyof typeof STAGES,
  who: string | null,
  mmdd: string | null,
  overdue = false,
): Record<string, unknown> {
  const s = STAGES[stage];
  return {
    id: `t-${number}`,
    number,
    title,
    kind: { id: "k-task", name: "タスク" },
    stage: { id: `st-${stage}`, name: s.name, key: s.key },
    assignee: who === null ? null : { id: "m-takamoto", display_name: who },
    due_on: mmdd === null ? null : `${Y}-${mmdd}`,
    overdue,
    updated_at: `${Y}-01-01T00:00:00.000Z`,
    parent_ticket_id: null,
    depth: 0,
    scope: SCOPES[number.slice(0, 2)] ?? null,
  };
}

/** 下絵の 7 件（期限切れ 2・KR-044 は担当なし・JD-205 は期限なし） */
const SEVEN = [
  item("EG-128", "セイコー様へ 11月分の請求書を送る", "awaiting", "高本", "11-01", true),
  item("JD-198", "京蟻 管理画面の表示崩れ（Safari）", "doing", "高本", "10-31", true),
  item("EG-119", "問い合わせ（山田様）に一次返信する", "doing", "高本", "11-04"),
  item("JD-201", "京蟻 予約の確認メールの文面を直す", "checking", "高本", "11-06"),
  item("KR-044", "10月分の経費を締める", "todo", null, "11-10"),
  item("EG-131", "展示会の出展の申し込み", "todo", "高本", "11-15"),
  item("JD-205", "京蟻 2 月の改修の見積もり", "todo", "高本", null),
];
/** グループ全部に絞った答え（2 件・期限切れなし） */
const TWO = [
  item("EG-140", "見積もりの送付（佐藤様）", "doing", "佐藤", "12-01"),
  item("JD-210", "京蟻 予約の締め切りを直す", "todo", "佐藤", "12-03"),
];

const body = (data: unknown, meta: Record<string, unknown> = { next_cursor: null }) => ({ data, meta });
const SEVEN_OK = okResult(body(SEVEN));
const MINE = { done: "false" };
const ERR_TEXT = "チケットを読み込めませんでした";

const open = (page: Parameters<typeof openCard>[0], o: HostOptions = {}) =>
  openCard(page, "list", { toolInput: MINE, toolResult: SEVEN_OK, ...o });
const state = (h: CardHostHandle, s: string) => expect(h.card).toHaveAttribute("data-card-state", s);
const btn = (h: CardHostHandle, name: string): Locator => h.card.getByRole("button", { name, exact: true });
const rowBtn = (h: CardHostHandle, no: string): Locator =>
  h.card.locator("button.ccc-row-btn").filter({ has: h.frame.locator(".ccc-cap", { hasText: new RegExp(`^${no}$`) }) });
const acts = (h: CardHostHandle) => h.card.locator("footer.ccc-acts");
const off = (l: Locator) => expect(l).toHaveJSProperty("disabled", true);
const on = (l: Locator) => expect(l).toHaveJSProperty("disabled", false);
const msg = (text: string) => ({ role: "user", content: [{ type: "text", text }] });

test("K1519-UI-001 会話の中・幅 700・明るい・7 件：題と副題・行 5 本（番号・題名・札・担当・期限）・件数・操作 2 つ・Kaname の印と画像なし・ui/initialize 1 回", async ({
  page,
}) => {
  const h = await open(page);
  await state(h, "ready");
  await expect(h.card).toHaveAttribute("data-mode", "inline");
  await expect(h.card).not.toHaveAttribute("aria-busy", /.*/);
  await expect(h.card.locator("h2.ccc-title")).toHaveText("自分が担当のチケット");
  await expect(h.card.locator("p.ccc-sub")).toHaveText("終わっていない物 ・ 営業・受託開発・経理");
  const rows = h.card.locator("li.ccc-row");
  await expect(rows).toHaveCount(5);
  await expect(h.card.locator(".ccc-cap")).toHaveText(["EG-128", "JD-198", "EG-119", "JD-201", "KR-044"]);
  const want: [string, string, string, string, string][] = [
    ["EG-128", "セイコー様へ 11月分の請求書を送る", "承認待ち", "高本", "11/01 期限切れ"],
    ["JD-198", "京蟻 管理画面の表示崩れ（Safari）", "作業中", "高本", "10/31 期限切れ"],
    ["EG-119", "問い合わせ（山田様）に一次返信する", "作業中", "高本", "11/04 まで"],
    ["JD-201", "京蟻 予約の確認メールの文面を直す", "確認中", "高本", "11/06 まで"],
    ["KR-044", "10月分の経費を締める", "未着手", "担当なし", "11/10 まで"],
  ];
  for (const [i, [no, title, stage, who, due]] of want.entries()) {
    const r = rows.nth(i);
    await expect(r.locator(".ccc-row-title b")).toHaveText(title);
    await expect(r.locator(".ccc-row-meta")).toContainText(stage);
    await expect(r.locator(".ccc-row-who")).toHaveText(who);
    await expect(r.locator(".ccc-row-due")).toHaveText(due);
    await expect(r.locator("button.ccc-row-btn")).toHaveAccessibleName(`${no} ${title} を会話で確かめる`);
  }
  await expect(h.card.locator(".ccc-row-due[data-late]")).toHaveCount(2);
  await expect(acts(h).locator(".ccc-acts-note")).toHaveText("5 件を表示・ほかにもあります ・ 期限切れ 2 件");
  await expect(acts(h).locator("button")).toHaveText(["全画面で見る", "Kaname で開く"]);
  await expect(h.card.locator("img")).toHaveCount(0);
  await expect(h.frame.locator(".k-brand-symbol, [class*='k-brand']")).toHaveCount(0);
  expect(await h.calls("ui/initialize")).toHaveLength(1);
});

test("K1519-UI-002 入力だけ来て答えがまだ：loading で棒 5 行（aria-busy）・題は入力から → 答えで ready・aria-busy が外れる", async ({
  page,
}) => {
  const h = await open(page, { toolResult: null });
  await state(h, "loading");
  await expect(h.card).toHaveAttribute("aria-busy", "true");
  const skel = h.card.locator('[role="status"][aria-busy="true"]');
  await expect(skel).toHaveAccessibleName("読み込んでいます");
  await expect(skel.locator(".ccc-skel-row")).toHaveCount(5);
  await expect(h.card.locator("h2.ccc-title")).toHaveText("自分が担当のチケット");
  await h.sendToolResult(SEVEN_OK);
  await state(h, "ready");
  await expect(h.card).not.toHaveAttribute("aria-busy", /.*/);
  await expect(h.card.locator("li.ccc-row")).toHaveCount(5);
  await expect(h.card.locator('[aria-busy="true"]')).toHaveCount(0);
});

test("K1519-UI-003 行 EG-119 を押す：ui/message がちょうど 1 回「EG-119 を確かめて」・picked・その行に data-picked・送った字・tools/call と ui/open-link は 0", async ({
  page,
}) => {
  const h = await open(page);
  await state(h, "ready");
  await rowBtn(h, "EG-119").click();
  const sent = await h.waitCalls("ui/message", 1);
  expect(sent[0]!.params).toEqual(msg("EG-119 を確かめて"));
  await state(h, "picked");
  await expect(h.card.locator("li.ccc-row[data-picked]")).toHaveCount(1);
  await expect(h.card.locator("li.ccc-row[data-picked] .ccc-cap")).toHaveText("EG-119");
  await expect(h.card.locator('p.ccc-sent[role="status"]')).toHaveText("「EG-119 を確かめて」を会話に送りました");
  expect(await h.calls("tools/call")).toEqual([]);
  expect(await h.calls("ui/open-link")).toEqual([]);
});

test("K1519-UI-004 同じ行を 2 回続けて押す → 別の行 JD-201：ui/message は 1 回・EG-119 は押せない → JD-201 で 2 回目", async ({
  page,
}) => {
  const h = await open(page);
  await state(h, "ready");
  await rowBtn(h, "EG-119").evaluate((b) => {
    (b as HTMLButtonElement).click();
    (b as HTMLButtonElement).click();
  });
  await h.waitCalls("ui/message", 1);
  await state(h, "picked");
  await off(rowBtn(h, "EG-119"));
  expect(await h.calls("ui/message")).toHaveLength(1);
  await on(rowBtn(h, "JD-201"));
  await rowBtn(h, "JD-201").click();
  const sent = await h.waitCalls("ui/message", 2);
  expect(sent[1]!.params).toEqual(msg("JD-201 を確かめて"));
  await expect(h.card.locator('p.ccc-sent[role="status"]')).toHaveText("「JD-201 を確かめて」を会話に送りました");
});

test("K1519-UI-005 手順 S1 の失敗（ui/message の答えが isError）：送れなかった字（alert）・送った字なし・ready のまま・同じ行をもう一度押すと 2 回目が届く", async ({
  page,
}) => {
  const h = await open(page, { messageResult: { isError: true } });
  await state(h, "ready");
  await rowBtn(h, "EG-119").click();
  await h.waitCalls("ui/message", 1);
  await expect(h.card.locator('p.ccc-why[role="alert"]')).toHaveText(
    "会話に送れませんでした。もう一度選んでください。",
  );
  await expect(h.card.locator("p.ccc-sent")).toHaveCount(0);
  await state(h, "ready");
  await expect(h.card.locator("li.ccc-row[data-picked]")).toHaveCount(0);
  await on(rowBtn(h, "EG-119"));
  await rowBtn(h, "EG-119").click();
  const sent = await h.waitCalls("ui/message", 2);
  expect(sent[1]!.params).toEqual(msg("EG-119 を確かめて"));
});

test("K1519-UI-006 「Kaname で開く」：入力 {done:false} は自分が担当の帯・{view:all, stage_id, q, overdue} は stage_id だけ（q・overdue は付けない）", async ({
  page,
}) => {
  const h = await open(page);
  await state(h, "ready");
  await btn(h, "Kaname で開く").click();
  const a = await h.waitCalls("ui/open-link", 1);
  expect(a[0]!.params).toEqual({ url: `${WEB}/tickets?view=mine&done=false` });

  const h2 = await open(page, {
    toolInput: { view: "all", stage_id: "st-doing", q: "京蟻", overdue: "true" },
    toolResult: okResult(body(SEVEN.slice(0, 3))),
  });
  await state(h2, "ready");
  await btn(h2, "Kaname で開く").click();
  const b = await h2.waitCalls("ui/open-link", 1);
  expect(b[0]!.params).toEqual({ url: `${WEB}/tickets?view=all&stage_id=st-doing` });
});

const filtersOf = (h: CardHostHandle) => {
  const g = h.card.locator('div.ccc-filters[role="group"][aria-label="絞り"]');
  return {
    mine: g.getByRole("button", { name: "自分が担当", exact: true }),
    all: g.getByRole("button", { name: "グループ全部", exact: true }),
    late: g.getByRole("button", { name: /^期限切れ/ }),
  };
};
async function fullscreen(h: CardHostHandle): Promise<void> {
  await state(h, "ready");
  await btn(h, "全画面で見る").click();
  await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
}

test("K1519-UI-007 会話の中で「全画面で見る」：ui/request-display-mode {mode:fullscreen} 1 回・題と副題・全画面の表 7 行（期限の列は日付だけ）・絞り「自分が担当」が押した印", async ({
  page,
}) => {
  const h = await open(page);
  await state(h, "ready");
  await btn(h, "全画面で見る").click();
  const req = await h.waitCalls("ui/request-display-mode", 1);
  expect(req[0]!.params).toEqual({ mode: "fullscreen" });
  await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
  await expect(h.card.locator("h2.ccc-title")).toHaveText("チケット");
  await expect(h.card.locator("p.ccc-sub")).toHaveText("自分が担当 ・ 終わっていない物 7 件");
  const table = h.card.locator("table");
  await expect(table.locator("caption")).toHaveText("自分が担当で終わっていないチケット");
  await expect(table.locator("thead th")).toHaveText(["番号", "題名", "状態", "担当", "期限"]);
  await expect(table.locator("tbody tr")).toHaveCount(7);
  await expect(table.locator("tbody tr td:nth-child(5)")).toHaveText([
    "11/01 期限切れ",
    "10/31 期限切れ",
    "11/04",
    "11/06",
    "11/10",
    "11/15",
    "期限なし",
  ]);
  const f = filtersOf(h);
  await expect(f.mine).toHaveAttribute("aria-pressed", "true");
  await expect(f.all).toHaveAttribute("aria-pressed", "false");
});

test("K1519-UI-025 全画面で「グループ全部」（答えを止めて置く）：tools/call {done:false, view:all} 1 回・読む間は表の置き場が aria-busy で絞り 3 つが押せない → 返すと 2 行・押した印が移る", async ({
  page,
}) => {
  const h = await open(page, { holdToolCalls: true, toolCalls: { list_tickets: [okResult(body(TWO))] } });
  await fullscreen(h);
  const f = filtersOf(h);
  await f.all.click();
  const call = await h.waitCalls("tools/call", 1);
  expect(call[0]!.params).toEqual({ name: "list_tickets", arguments: { done: "false", view: "all" } });
  await expect(h.card.locator('div.ccc-full-body[aria-busy="true"]')).toHaveCount(1);
  for (const b of [f.mine, f.all, f.late]) await off(b);
  await h.releaseToolCall();
  await expect(h.card.locator('div.ccc-full-body[aria-busy="true"]')).toHaveCount(0);
  await expect(h.card.locator("table tbody tr")).toHaveCount(2);
  await expect(f.all).toHaveAttribute("aria-pressed", "true");
  await expect(f.mine).toHaveAttribute("aria-pressed", "false");
});

test("K1519-UI-026 全画面で題名 EG-128 を押す：ui/message「EG-128 を確かめて」1 回 → Claude が inline に戻すと会話の中の形で行 5 本", async ({
  page,
}) => {
  const h = await open(page);
  await fullscreen(h);
  await h.card.locator("table button.ccc-link-btn").first().click();
  const sent = await h.waitCalls("ui/message", 1);
  expect(sent[0]!.params).toEqual(msg("EG-128 を確かめて"));
  await h.setContext({ displayMode: "inline" });
  await expect(h.card).toHaveAttribute("data-mode", "inline");
  await expect(h.card.locator("table")).toHaveCount(0);
  await expect(h.card.locator("li.ccc-row")).toHaveCount(5);
});

test("K1519-UI-008 手順 S3 の失敗：全画面の絞りの答えが 500 → 表の代わりにエラーの字 → 「もう一度読む」で同じ引数の 2 回目 → 表に戻る", async ({
  page,
}) => {
  const h = await open(page, {
    toolCalls: { list_tickets: [errResult(500, "INTERNAL", "Kaname が答えませんでした"), okResult(body(TWO))] },
  });
  await state(h, "ready");
  await btn(h, "全画面で見る").click();
  await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
  await h.card.getByRole("button", { name: "グループ全部", exact: true }).click();
  await h.waitCalls("tools/call", 1);
  await expect(h.card.locator("table")).toHaveCount(0);
  await expect(h.card.getByText(ERR_TEXT, { exact: true })).toBeVisible();
  await btn(h, "もう一度読む").click();
  const calls = await h.waitCalls("tools/call", 2);
  expect(calls[1]!.params).toEqual(calls[0]!.params);
  await expect(h.card.locator("table tbody tr")).toHaveCount(2);
  await expect(h.card.getByText(ERR_TEXT, { exact: true })).toHaveCount(0);
});

test("K1519-UI-009 全画面にできない Claude は押せない＋理由／モバイル（platform mobile・幅 375）は「全画面で見る」が無く「Kaname で開く」は在る", async ({
  page,
}) => {
  const h = await open(page, { availableDisplayModes: ["inline"] });
  await state(h, "ready");
  await off(btn(h, "全画面で見る"));
  await expect(h.card.locator("p.ccc-why")).toContainText("この画面では全画面にできません。");
  await expect(btn(h, "全画面で見る")).toHaveAccessibleDescription(/この画面では全画面にできません。/);
  await on(btn(h, "Kaname で開く"));

  const m = await open(page, { platform: "mobile", width: 375 });
  await state(m, "ready");
  await expect(btn(m, "全画面で見る")).toHaveCount(0);
  await expect(btn(m, "Kaname で開く")).toBeVisible();
});

test("K1519-UI-010 data が空：{view:all} は empty「チケットはまだありません」／{done:false} は nohit「条件に合うチケットはありません」・操作は「Kaname で開く」1 つ", async ({
  page,
}) => {
  const e = await open(page, { toolInput: { view: "all" }, toolResult: okResult(body([])) });
  await state(e, "empty");
  await expect(e.card.locator("h3.ccc-state-title")).toHaveText("チケットはまだありません");
  await expect(e.card.locator(".ccc-state p")).toHaveText("会話で「チケットを作って」と頼むか、Kaname で作れます。");
  await expect(acts(e).locator("button")).toHaveText(["Kaname で開く"]);

  const n = await open(page, { toolInput: MINE, toolResult: okResult(body([])) });
  await state(n, "nohit");
  await expect(n.card.locator("h3.ccc-state-title")).toHaveText("条件に合うチケットはありません");
  await expect(n.card.locator(".ccc-state p")).toHaveText("条件を変えるときは、会話でそのまま頼んでください。");
  await expect(acts(n).locator("button")).toHaveText(["Kaname で開く"]);
});

const LIMITED = { done: "false", limit: 20 };

test("K1519-UI-011 初めの答えが 500：error・決めた字・操作「もう一度読む」「Kaname で開く」", async ({ page }) => {
  const h = await open(page, {
    toolInput: LIMITED,
    toolResult: errResult(500, "INTERNAL", "Kaname が答えませんでした"),
  });
  await state(h, "error");
  await expect(h.card.locator("h3.ccc-state-title")).toHaveText(ERR_TEXT);
  await expect(h.card.locator(".ccc-state p")).toHaveText(
    "通信が切れたか、Kaname が混み合っています。もう一度読んでください。",
  );
  await expect(acts(h).locator("button")).toHaveText(["もう一度読む", "Kaname で開く"]);
});

test("K1519-UI-027 error で「もう一度読む」（答えを止めて置く）：初めの入力と同じ引数で 1 回・読む間 loading → 返すと行 5 本", async ({
  page,
}) => {
  const h = await open(page, {
    toolInput: LIMITED,
    toolResult: errResult(500, "INTERNAL", "Kaname が答えませんでした"),
    holdToolCalls: true,
    toolCalls: { list_tickets: [SEVEN_OK] },
  });
  await state(h, "error");
  await btn(h, "もう一度読む").click();
  const calls = await h.waitCalls("tools/call", 1);
  expect(calls[0]!.params).toEqual({ name: "list_tickets", arguments: LIMITED });
  await state(h, "loading");
  await expect(h.card).toHaveAttribute("aria-busy", "true");
  await h.releaseToolCall();
  await state(h, "ready");
  await expect(h.card.locator("li.ccc-row")).toHaveCount(5);
  expect(await h.calls("tools/call")).toHaveLength(1);
});

test("K1519-UI-012 プランで閉じた（403 MCP_PLAN_CLOSED）：plan・行 0・理由の字・「全画面で見る」は押せない・「Kaname で開く」は押せて ui/open-link 1 回", async ({
  page,
}) => {
  const h = await open(page, {
    toolResult: errResult(403, "MCP_PLAN_CLOSED", "このワークスペースのプランでは使えません"),
  });
  await state(h, "plan");
  await expect(h.card.locator("li.ccc-row")).toHaveCount(0);
  await expect(h.card.locator("p.ccc-why")).toContainText(
    "このワークスペースのプランでは、Claude からチケットの一覧を見られません。プランは管理者が変えられます。",
  );
  await off(btn(h, "全画面で見る"));
  await expect(btn(h, "全画面で見る")).toHaveAccessibleDescription(
    /このワークスペースのプランでは、Claude からチケットの一覧を見られません。/,
  );
  await btn(h, "Kaname で開く").click();
  const a = await h.waitCalls("ui/open-link", 1);
  expect(a[0]!.params).toEqual({ url: `${WEB}/tickets?view=mine&done=false` });
});

test("K1519-UI-013 401：auth「Kaname へのログインが切れました」・「Kaname にログインする」で <web>/login を開く", async ({
  page,
}) => {
  const h = await open(page, { toolResult: errResult(401, "UNAUTHORIZED", "ログインが切れました") });
  await state(h, "auth");
  await expect(h.card.locator("h3.ccc-state-title")).toHaveText("Kaname へのログインが切れました");
  await expect(h.card.locator(".ccc-state p")).toHaveText("ログインし直すと、このまま続けられます。");
  await expect(acts(h).locator("button")).toHaveText(["Kaname にログインする"]);
  await btn(h, "Kaname にログインする").click();
  const a = await h.waitCalls("ui/open-link", 1);
  expect(a[0]!.params).toEqual({ url: `${WEB}/login` });
});

test("K1519-UI-014 403 FORBIDDEN：forbidden「この一覧を見る権限がありません」", async ({ page }) => {
  const h = await open(page, { toolResult: errResult(403, "FORBIDDEN", "権限がありません") });
  await state(h, "forbidden");
  await expect(h.card.locator("h3.ccc-state-title")).toHaveText("この一覧を見る権限がありません");
  await expect(h.card.locator(".ccc-state p")).toHaveText("Kaname で、見られるチケットを確かめてください。");
  await expect(acts(h).locator("button")).toHaveText(["Kaname で開く"]);
});

test("K1519-UI-015 入力の後に取りやめ：cancelled「読み込みを取りやめました」→ 「もう一度読む」で入力と同じ引数の tools/call 1 回", async ({
  page,
}) => {
  const h = await open(page, { toolResult: null, toolCalls: { list_tickets: [SEVEN_OK] } });
  await state(h, "loading");
  await h.cancelTool("利用者が止めた");
  await state(h, "cancelled");
  await expect(h.card.locator("h3.ccc-state-title")).toHaveText("読み込みを取りやめました");
  await expect(h.card.locator(".ccc-state p")).toHaveText("もう一度読むと、一覧を表示します。");
  await btn(h, "もう一度読む").click();
  const calls = await h.waitCalls("tools/call", 1);
  expect(calls[0]!.params).toEqual({ name: "list_tickets", arguments: MINE });
  await state(h, "ready");
});

test("K1519-UI-016 答えの形が壊れている（data の無い体）：broken・「チケットを読み込めませんでした」（空白のカードにしない）", async ({
  page,
}) => {
  const h = await open(page, { toolResult: okResult({ meta: { next_cursor: null } }) });
  await state(h, "broken");
  await expect(h.card.locator("h3.ccc-state-title")).toHaveText(ERR_TEXT);
  await expect(h.card.locator("li.ccc-row")).toHaveCount(0);
  await expect(acts(h).locator("button")).toHaveText(["もう一度読む", "Kaname で開く"]);
});

test("K1519-UI-017 Claude が ui/initialize に答えない → connecting で棒（aria-busy）／誤りで答える → failed「カードを表示できませんでした」", async ({
  page,
}) => {
  const c = await open(page, { handshake: false });
  await c.waitCalls("ui/initialize", 1);
  await state(c, "connecting");
  await expect(c.card).toHaveAttribute("aria-busy", "true");
  await expect(c.card.locator('[role="status"][aria-busy="true"]')).toHaveCount(1);

  const f = await open(page, { handshake: "error" });
  await state(f, "failed");
  await expect(f.card.locator("h3.ccc-state-title")).toHaveText("カードを表示できませんでした");
  await expect(f.card.locator(".ccc-state p")).toHaveText("Claude の会話の中で開き直してください。");
  await expect(f.card.locator("button")).toHaveCount(0);
});

test("K1519-UI-018 明るい → host-context-changed で暗い（変数も）：面と字の色が Claude の変数に替わる・html の data-theme dark・ui/initialize は 1 回のまま", async ({
  page,
}) => {
  const h = await open(page);
  await state(h, "ready");
  await expect(h.card).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(h.card).toHaveCSS("color", "rgb(20, 20, 19)");
  await h.setContext({ theme: "dark", styles: { variables: { ...CLAUDE_DARK } } });
  await expect(h.frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(h.card).toHaveCSS("background-color", "rgb(48, 48, 46)");
  await expect(h.card).toHaveCSS("color", "rgb(250, 249, 245)");
  expect(await h.calls("ui/initialize")).toHaveLength(1);
});

test("K1519-UI-019 幅 375（platform web）：溢れ 0・行は 2 段・「Kaname で開く」は幅いっぱいで高さ 44 以上・「全画面で見る」は見えない", async ({
  page,
}) => {
  const h = await open(page, { width: 375 });
  await state(h, "ready");
  expect(await cardOverflowX(h.frame)).toBe(0);
  expect(await h.frame.locator("html").evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  const r = h.card.locator("li.ccc-row").first();
  const t = await r.locator(".ccc-row-title").boundingBox();
  const m = await r.locator(".ccc-row-meta").boundingBox();
  expect(t && m).toBeTruthy();
  expect(m!.y).toBeGreaterThanOrEqual(t!.y + t!.height - 1);
  const open_ = await btn(h, "Kaname で開く").boundingBox();
  const row = await acts(h).locator(".ccc-acts-row").boundingBox();
  expect(open_ && row).toBeTruthy();
  expect(open_!.width).toBeGreaterThanOrEqual(row!.width - 1);
  expect(open_!.height).toBeGreaterThanOrEqual(44);
  await expect(btn(h, "全画面で見る")).toBeHidden();
});

for (const width of [700, 375] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`K1519-UI-020 幅 ${width}・${theme === "light" ? "明るい" : "暗い"}：横の溢れ 0・Claude に知らせた高さがカードの文書の高さ以上・根と #root は中で巻き取らない`, async ({
      page,
    }) => {
      const h = await open(page, { width, theme });
      await state(h, "ready");
      await expect
        .poll(async () => (await h.calls("ui/notifications/size-changed")).length, "高さを Claude に知らせた")
        .toBeGreaterThan(0);
      expect(await cardOverflowX(h.frame)).toBe(0);
      expect(await h.frame.locator("html").evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
      const docH = await h.frame.locator("html").evaluate((e) => e.scrollHeight);
      await expect.poll(() => h.frameHeight(), "iframe の高さがカードの文書の高さ以上").toBeGreaterThanOrEqual(docH);
      for (const sel of ["#root", 'section.ccc[data-ps="v1.0.5"]']) {
        const oy = await h.frame.locator(sel).evaluate((e) => getComputedStyle(e).overflowY);
        expect(["auto", "scroll"], `${sel} の overflow-y`).not.toContain(oy);
      }
    });
  }
}

test("K1519-UI-021 題名 200 字に <img onerror> を含む：字のまま（img 0）・幅 700 は 1 行で末尾が切れる・幅 375 は折り返す・どちらも溢れ 0", async ({
  page,
}) => {
  const evil = `<img src=x onerror=alert(1)>${"長い題名".repeat(48)}`.slice(0, 200);
  expect(evil).toHaveLength(200);
  const result = okResult(body([item("EG-150", evil, "doing", "高本", "12-24"), ...SEVEN.slice(0, 2)]));
  const lines = (b: Locator) =>
    b.evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
    });

  const w = await open(page, { toolResult: result });
  await state(w, "ready");
  const tw = w.card.locator("li.ccc-row").first().locator(".ccc-row-title b");
  await expect(tw).toHaveText(evil);
  await expect(w.card.locator("img")).toHaveCount(0);
  expect(await tw.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  expect(await lines(tw)).toBe(1);
  expect(await cardOverflowX(w.frame)).toBe(0);

  const n = await open(page, { toolResult: result, width: 375 });
  await state(n, "ready");
  const tn = n.card.locator("li.ccc-row").first().locator(".ccc-row-title b");
  await expect(tn).toHaveText(evil);
  await expect(n.card.locator("img")).toHaveCount(0);
  expect(await lines(tn)).toBeGreaterThan(1);
  expect(await cardOverflowX(n.frame)).toBe(0);
  expect(await n.frame.locator("html").evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});

test("K1519-UI-022 答えに _meta の kaname/web が無い：「Kaname で開く」は押せない＋理由・押しても ui/open-link 0", async ({
  page,
}) => {
  const h = await open(page, { toolResult: okResult(body(SEVEN), null) });
  await state(h, "ready");
  const b = btn(h, "Kaname で開く");
  await off(b);
  await expect(h.card.locator("p.ccc-why")).toContainText(
    "Kaname の場所を受け取れませんでした。会話でもう一度一覧を頼んでください。",
  );
  await expect(b).toHaveAccessibleDescription(/Kaname の場所を受け取れませんでした。/);
  await b.evaluate((e) => (e as HTMLButtonElement).click());
  // 押した後に往復を 1 つ通してから数える（時間で待たない）
  await rowBtn(h, "EG-119").click();
  await h.waitCalls("ui/message", 1);
  expect(await h.calls("ui/open-link")).toEqual([]);
});

test("K1519-UI-023 キーボード：Tab で先頭の行 → 焦点の輪 → Enter で「EG-128 を確かめて」", async ({ page }) => {
  const h = await open(page);
  await state(h, "ready");
  await h.card.locator("h2.ccc-title").click();
  await page.keyboard.press("Tab");
  const first = h.card.locator("button.ccc-row-btn").first();
  await expect(first).toBeFocused();
  expect(await first.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe("none");
  await page.keyboard.press("Enter");
  const sent = await h.waitCalls("ui/message", 1);
  expect(sent[0]!.params).toEqual(msg("EG-128 を確かめて"));
});

test("K1519-UI-024 人が確かめる：会話の中・全画面・空・エラー・プラン・ログイン切れを幅 700 と 375・明るいと暗いで正の絵 list-* と見比べる。ここでは字の並び（頭・行の番号・操作）だけを見る", async ({
  page,
}) => {
  const h = await open(page);
  await state(h, "ready");
  await expect(h.card.locator("header.ccc-head h2, header.ccc-head p")).toHaveText([
    "自分が担当のチケット",
    "終わっていない物 ・ 営業・受託開発・経理",
  ]);
  await expect(acts(h).locator("button")).toHaveText(["全画面で見る", "Kaname で開く"]);
  await btn(h, "全画面で見る").click();
  await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
  await expect(h.card.locator("h2.ccc-title")).toHaveText("チケット");
  await expect(h.card.locator("table tbody tr td:first-child")).toHaveText(SEVEN.map((r) => String(r["number"])));
  await expect(acts(h).locator("button")).toHaveText(["Kaname で開く"]);
});

test("K1519-UI-028 手順 S2 の失敗（ui/open-link の答えが isError）：open-link は 1 回・カードは変えない（ready・行 5 本・alert と送った字なし・押せるまま）", async ({
  page,
}) => {
  const h = await open(page, { linkResult: { isError: true } });
  await state(h, "ready");
  await btn(h, "Kaname で開く").click();
  await h.waitCalls("ui/open-link", 1);
  await state(h, "ready");
  await expect(h.card.locator("li.ccc-row")).toHaveCount(5);
  await expect(h.card.locator('p.ccc-why[role="alert"]')).toHaveCount(0);
  await expect(h.card.locator("p.ccc-sent")).toHaveCount(0);
  await on(btn(h, "Kaname で開く"));
  expect(await h.calls("ui/open-link")).toHaveLength(1);
});

test("K1519-UI-029 送る間は全部の行が押せない（ui/message の答えを止めて置く）：EG-119 を押す → 5 行とも disabled・JD-201 を押しても ui/message は 1 回 → 返すと picked", async ({
  page,
}) => {
  const h = await open(page, { holdMessages: true });
  await state(h, "ready");
  await rowBtn(h, "EG-119").click();
  await h.waitCalls("ui/message", 1);
  const all = h.card.locator("button.ccc-row-btn");
  await expect(all).toHaveCount(5);
  for (let i = 0; i < 5; i += 1) await off(all.nth(i));
  await rowBtn(h, "JD-201").evaluate((b) => (b as HTMLButtonElement).click());
  await h.releaseMessage();
  await state(h, "picked");
  await expect(h.card.locator("li.ccc-row[data-picked] .ccc-cap")).toHaveText("EG-119");
  await on(rowBtn(h, "JD-201"));
  expect(await h.calls("ui/message")).toHaveLength(1);
});

test("K1519-UI-030 器の誤りで道具が呼べない（tools/call が JSON-RPC の誤り）：「もう一度読む」→ 読む間 loading → error の字に戻り「もう一度読む」は押せる（loading のまま残らない）", async ({
  page,
}) => {
  const h = await open(page, {
    toolResult: errResult(500, "INTERNAL", "Kaname が答えませんでした"),
    holdToolCalls: true,
    toolCalls: {},
  });
  await state(h, "error");
  await btn(h, "もう一度読む").click();
  await h.waitCalls("tools/call", 1);
  await state(h, "loading");
  await h.releaseToolCall();
  await state(h, "error");
  await expect(h.card).not.toHaveAttribute("aria-busy", /.*/);
  await expect(h.card.locator("h3.ccc-state-title")).toHaveText(ERR_TEXT);
  await on(btn(h, "もう一度読む"));
});

const FULL_NOTE = "題名を押すと、そのチケットを会話で確かめます。並べ替えや細かい絞りは Kaname で。";

test("K1519-UI-031 全画面の注：7 行で next_cursor なし → 「ほかにもあります」を足さない／next_cursor あり → 頭に「ほかにもあります。全部は Kaname で。」", async ({
  page,
}) => {
  const h = await open(page);
  await fullscreen(h);
  await expect(acts(h).locator(".ccc-acts-note")).toHaveText(FULL_NOTE);

  const m = await open(page, { toolResult: okResult(body(SEVEN, { next_cursor: "c1" })) });
  await fullscreen(m);
  await expect(acts(m).locator(".ccc-acts-note")).toHaveText(`ほかにもあります。全部は Kaname で。${FULL_NOTE}`);
});

test("K1519-UI-032 全画面の絞りの答えが 0 件：表の代わりに「条件に合うチケットはありません」・絞りは押せるまま・「期限切れ」が押した印", async ({
  page,
}) => {
  const h = await open(page, { toolCalls: { list_tickets: [okResult(body([]))] } });
  await fullscreen(h);
  const f = filtersOf(h);
  await f.late.click();
  const call = await h.waitCalls("tools/call", 1);
  expect(call[0]!.params).toEqual({ name: "list_tickets", arguments: { done: "false", overdue: "true" } });
  await expect(h.card.locator("div.ccc-full-body h3.ccc-state-title")).toHaveText("条件に合うチケットはありません");
  await expect(h.card.locator("table")).toHaveCount(0);
  await expect(f.late).toHaveAttribute("aria-pressed", "true");
  for (const b of [f.mine, f.all, f.late]) await on(b);
});

test("K1519-UI-033 全画面で題名を押して ui/message が断られた（1 回目だけ）：下に送れなかった字（alert）・表はそのまま → もう一度押すと送った字", async ({
  page,
}) => {
  const h = await open(page, { messageResults: [{ isError: true }] });
  await fullscreen(h);
  const link = h.card.locator("table button.ccc-link-btn").first();
  await link.click();
  await h.waitCalls("ui/message", 1);
  await expect(acts(h).locator('p.ccc-why[role="alert"]')).toHaveText(
    "会話に送れませんでした。もう一度選んでください。",
  );
  await expect(acts(h).locator("p.ccc-sent")).toHaveCount(0);
  await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
  await expect(h.card.locator("table tbody tr")).toHaveCount(7);
  await on(link);
  await link.click();
  await h.waitCalls("ui/message", 2);
  await expect(acts(h).locator('p.ccc-sent[role="status"]')).toHaveText("「EG-128 を確かめて」を会話に送りました");
  await expect(acts(h).locator('p.ccc-why[role="alert"]')).toHaveCount(0);
});

test("K1519-UI-034 答えが 404（notfound）：error の形「チケットを読み込めませんでした」・操作「もう一度読む」「Kaname で開く」", async ({
  page,
}) => {
  const h = await open(page, { toolResult: errResult(404, "NOT_FOUND", "見つかりません") });
  await state(h, "error");
  await expect(h.card.locator("h3.ccc-state-title")).toHaveText(ERR_TEXT);
  await expect(acts(h).locator("button")).toHaveText(["もう一度読む", "Kaname で開く"]);
});

for (const how of ["keep", "error"] as const) {
  test(`K1519-UI-035 Claude が全画面への切り替えを断る（${how === "keep" ? "今の形 inline を返す" : "JSON-RPC の誤り"}）：会話の中の形のまま・字を出さない・「全画面で見る」は押せるまま`, async ({
    page,
  }) => {
    const h = await open(page, { displayModeResult: how });
    await state(h, "ready");
    await btn(h, "全画面で見る").click();
    await h.waitCalls("ui/request-display-mode", 1);
    // 断りの後に往復を 1 つ通してから見る（時間で待たない）
    await rowBtn(h, "EG-119").click();
    await h.waitCalls("ui/message", 1);
    await expect(h.card).toHaveAttribute("data-mode", "inline");
    await expect(h.card.locator("table")).toHaveCount(0);
    await expect(h.card.locator("li.ccc-row")).toHaveCount(5);
    await expect(h.card.locator('p.ccc-why[role="alert"]')).toHaveCount(0);
    await on(btn(h, "全画面で見る"));
  });
}

test("K1519-UI-036 401 で _meta の kaname/web が無い：「Kaname にログインする」は押せない＋理由・押しても ui/open-link 0", async ({
  page,
}) => {
  const h = await open(page, { toolResult: errResult(401, "UNAUTHORIZED", "ログインが切れました", null) });
  await state(h, "auth");
  const b = btn(h, "Kaname にログインする");
  await off(b);
  await expect(b).toHaveAccessibleDescription(/Kaname の場所を受け取れませんでした。/);
  await b.evaluate((e) => (e as HTMLButtonElement).click());
  expect(await h.calls("ui/open-link")).toEqual([]);
});
