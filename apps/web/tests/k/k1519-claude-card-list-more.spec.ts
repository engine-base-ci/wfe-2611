// K-1519 カード「一覧」の画面の試験の続き（精査 K-1519-R の F6・F7・F9・F10 で足した行 UI-029〜036・700 行の決まりで本体から分けた）。
//   作り物の Claude（tests/k/mcp-card-host.ts）の止める・回ごとの答え・断りを使う。時間で待たない（D-191.16）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test } from "@playwright/test";
import { errResult, okResult } from "./mcp-card-host";
import {
  SEVEN,
  body,
  ERR_TEXT,
  open,
  state,
  btn,
  rowBtn,
  acts,
  off,
  on,
  filtersOf,
  fullscreen,
} from "./k1519-list-kit";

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
