// K-1522「Claude の中のカード：実行の進み」の試験（実 Chrome・切る段で書いた・実装より先に積む・作る段で変えない D-128.125）。
//   カードは Claude の会話の中の MCP Apps の画面（ui://kaname/card/run・K-1516 の CARD_URIS）。Claude が道具 run_get（K-1532）を呼ぶと出て、
//   道具の答え（getTicketClaudeRun の体 { data: ClaudeRunView }）1 つで描く。カードが自分で呼ぶ道具は run_get（読み直し）と run_stop（止める・visibility app）だけ。
//   会話への文は ui/message、Kaname を開くのは ui/open-link、記録の広い形は ui/request-display-mode（決める人の答え answer=f2c71ff2f154・b92bf6ebcbad・442f307814dc・D-191.9・D-191.10）。
//   Claude の枠は K-1519 の試験の枠（apps/mcp-ui/build/test-host.ts の openCard）が偽の主（host）として立てる：道具の答えを渡し、カードが呼んだ道具・送った文・開いた先・広さの頼みを記録する。
//   時計は Playwright の page.clock で進める（時間で待たない・D-191.16）。待つのは画面の印（expect の locator）と偽の主の記録（expect.poll）だけ。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openCard, type FakeHost } from "../../build/test-host";
import {
  E401,
  E403_PLAN,
  E403_STOP,
  E409_ENDED,
  E429,
  E503,
  EVENTS,
  ME,
  NUMBER,
  OTHER,
  PROMPT,
  RUN_ID,
  RUN_ID_NEW,
  STOP_TEXT,
  TICKET_ID,
  TITLE,
  WEB,
  XSS,
  at,
  ended,
  ok,
  refused,
  run,
  running,
  stopOk,
  view,
  type Ev,
} from "./run.fixture";

test.use({ timezoneId: "UTC" });

const OPEN_URL = `${WEB}/tickets/${TICKET_ID}`;
const card = (page: Page) => page.getByRole("region", { name: "実行の進み" });
const btn = (scope: Locator, name: string) => scope.getByRole("button", { name, exact: true });
const val = (scope: Locator, name: string) =>
  scope.locator("dt", { hasText: new RegExp(`^${name}$`) }).locator("xpath=following-sibling::dd[1]");
const steps = (scope: Locator) => scope.getByRole("list", { name: "進み" }).getByRole("listitem");

const clocked = new WeakSet<Page>();
async function open(
  page: Page,
  first: unknown,
  o: { width?: number; theme?: "light" | "dark"; modes?: readonly string[]; now?: string } = {},
): Promise<FakeHost> {
  if (clocked.has(page)) await page.clock.setSystemTime(new Date(at(o.now ?? "10:45")));
  else await page.clock.install({ time: new Date(at(o.now ?? "10:45")) });
  clocked.add(page);
  const host = await openCard(page, "run", {
    input: { ticket_id: TICKET_ID },
    theme: o.theme ?? "light",
    modes: o.modes ?? ["inline", "fullscreen"],
    web: WEB,
    width: o.width ?? 1440,
  });
  if (first !== undefined) await host.push(first);
  return host;
}

async function stepStates(scope: Locator): Promise<string[]> {
  return steps(scope).evaluateAll((xs) => xs.map((x) => `${x.textContent}:${x.getAttribute("data-state")}`));
}

const STEP_RUN = ["受け取る:done", "作る:now", "確かめる:next", "あなたの承認:next", "実行:next"];
const STEP_DONE = ["受け取る:done", "作る:done", "確かめる:done", "あなたの承認:now", "実行:next"];

// ---- 読み込み・始める前 ----

test("K1522-UI-001 Claude が run_get を呼んで答えが来る前：読み込み中の棒（role=status・aria-busy）だけで、ボタン 0・カードは道具を呼ばない", async ({
  page,
}) => {
  const host = await open(page, undefined);
  const c = card(page);
  await expect(c.getByRole("status")).toHaveAttribute("aria-busy", "true");
  await expect(c.getByRole("button")).toHaveCount(0);
  expect(await host.calls()).toEqual([]);
});

test("K1522-UI-002 始める前（run null・can.start 真）：札「まだ頼んでいません」・値 4 つ（実施事項・確認項目・Claude が使う道具・押すと会話に送る文）・進みの段なし・ボタン「Claude に頼む」「Kaname で開く」", async ({
  page,
}) => {
  await open(page, ok(view()));
  const c = card(page);
  await expect(c.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(c).toContainText(`${NUMBER} ・ 担当 高本`);
  await expect(c).toContainText("まだ頼んでいません");
  await expect(val(c, "実施事項")).toHaveText("3 件（問い合わせのメールと添付を読む ほか）");
  await expect(val(c, "確認項目")).toHaveText("2 件（敬語と宛名が正しい・値引きの条件が決まりと合う）");
  await expect(val(c, "Claude が使う道具")).toHaveText("Kaname を読む・書く・記録する");
  await expect(val(c, "押すと会話に送る文")).toHaveText(PROMPT);
  await expect(c.locator("dt")).toHaveCount(4);
  await expect(steps(c)).toHaveCount(0);
  await expect(c.getByRole("button")).toHaveText(["Claude に頼む", "Kaname で開く"]);
});

test("K1522-UI-003 「Claude に頼む」：ui/message で決めた文を 1 回送る・Kaname に書く道具は呼ばない・送った後は札「始まるのを待っています」・頼んだ時「10:45（この会話に送りました）」・知らせ・ボタンは「Kaname で開く」だけ", async ({
  page,
}) => {
  const host = await open(page, ok(view()));
  const c = card(page);
  await btn(c, "Claude に頼む").click();
  await expect(c).toContainText("始まるのを待っています");
  expect(await host.messages()).toEqual([PROMPT]);
  expect((await host.calls()).map((x) => x.name)).toEqual([]);
  await expect(val(c, "頼んだ時")).toHaveText("10:45（この会話に送りました）");
  await expect(val(c, "いま")).toHaveText("Claude が仕事を始めるのを待っています");
  await expect(c).toContainText("1 分たっても始まらないときは、会話に送った文を確かめてください");
  await expect(c.getByRole("button")).toHaveText(["Kaname で開く"]);
});

test("K1522-UI-004 送った後は 10 秒ごとに run_get（ticket_id）を読み直し、走る実行が出たら「進んでいます」に替わる。出るまでは待つ形のまま", async ({
  page,
}) => {
  const host = await open(page, ok(view()));
  const c = card(page);
  await host.reply("run_get", ok(view()));
  await btn(c, "Claude に頼む").click();
  await expect(c).toContainText("始まるのを待っています");
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await host.calls()).length).toBe(1);
  expect((await host.calls())[0]).toEqual({ name: "run_get", args: { ticket_id: TICKET_ID } });
  await expect(c).toContainText("始まるのを待っています");
  await host.reply("run_get", ok(running()));
  await page.clock.runFor(10_000);
  await expect(c).toContainText("進んでいます");
  expect((await host.calls()).length).toBe(2);
});

// ---- 進んでいる・聞いている ----

test("K1522-UI-005 進んでいる（running・自分が頼んだ）：札「進んでいます」・進みの 5 段は「作る」が今・値 4 つ・ボタン「止める」「記録を開く」", async ({
  page,
}) => {
  await open(page, ok(running()));
  const c = card(page);
  await expect(c).toContainText("進んでいます");
  expect(await stepStates(c)).toEqual(STEP_RUN);
  await expect(val(c, "いま")).toHaveText("下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "経過")).toHaveText("10:42 から 3 分");
  await expect(val(c, "最後の記録")).toHaveText("10:45記録：下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "Kaname の記録")).toHaveText("5 件（あなたの名前・Claude から）");
  await expect(c.getByRole("button")).toHaveText(["止める", "記録を開く"]);
});

test("K1522-UI-006 進んでいる間の読み直し：10 秒後の run_get の答え（記録 6 件・最後が「読んだ」）で値が替わる・経過は時計で進む（10:42 から 4 分）", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  const more: Ev[] = [...EVENTS, { at: at("10:46"), kind: "read", text: "値引きの決まり（ナレッジ）" }];
  await host.reply("run_get", ok(running({ events: more, events_total: 6, last_report_at: at("10:46") })));
  await page.clock.runFor(60_000);
  await expect(val(c, "Kaname の記録")).toHaveText("6 件（あなたの名前・Claude から）");
  await expect(val(c, "最後の記録")).toHaveText("10:46読んだ：値引きの決まり（ナレッジ）");
  await expect(val(c, "いま")).toHaveText("下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "経過")).toHaveText("10:42 から 4 分");
});

test("K1522-UI-007 Claude が会話で聞いている（asking）：札「あなたの答えを待っています」・値「Claude の問い」に asking の字・カードに入力の欄なし", async ({
  page,
}) => {
  await open(page, ok(running({ status: "asking", asking: "値引きの条件は 5% で書いてよいですか" })));
  const c = card(page);
  await expect(c).toContainText("あなたの答えを待っています");
  await expect(val(c, "Claude の問い")).toHaveText("値引きの条件は 5% で書いてよいですか（答えは会話に書く）");
  await expect(c.getByRole("textbox")).toHaveCount(0);
  expect(await stepStates(c)).toEqual(STEP_RUN);
  await expect(c.getByRole("button")).toHaveText(["止める", "記録を開く"]);
});

// ---- 止める ----

test("K1522-UI-008 「止める」：同じカードで確かめ（小窓なし）・知らせ（role=alert）・ボタン「やめる」「止める」に替わる・道具は呼ばない。「やめる」で元に戻り道具 0・文 0", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  await btn(c, "止める").click();
  await expect(c.getByRole("alert")).toHaveText(
    "止めると Kaname に止めた印が付き、Claude はこのチケットに書けなくなります。この会話にも「止めて」を送ります。途中までの記録と書いた物は残ります",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(c.getByRole("button")).toHaveText(["やめる", "止める"]);
  await btn(c, "やめる").click();
  await expect(c.getByRole("button")).toHaveText(["止める", "記録を開く"]);
  expect(await host.calls()).toEqual([]);
  expect(await host.messages()).toEqual([]);
});

test("K1522-UI-009 止めるを確かめる：run_stop（run_id）を 1 回 → 印が付いた後に ui/message「止めて」の文を 1 回 → run_get を読み直し「止めました」（止めた・記録 6 件・断りの知らせ）・ボタン「もう一度頼む」「記録を開く」", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  await host.reply("run_stop", stopOk());
  await host.reply(
    "run_get",
    ok(
      ended({
        status: "stopped",
        finished_at: at("10:47"),
        stopped_reason: "高本が止めました",
        events_total: 6,
        events: [...EVENTS, { at: at("10:47"), kind: "stop", text: "高本が止めました" }],
      }),
    ),
  );
  await btn(c, "止める").click();
  await btn(c, "止める").click();
  await expect(c).toContainText("止めました");
  const calls = await host.calls();
  expect(calls).toEqual([
    { name: "run_stop", args: { run_id: RUN_ID } },
    { name: "run_get", args: { ticket_id: TICKET_ID } },
  ]);
  expect(await host.messages()).toEqual([STOP_TEXT]);
  expect(await host.order()).toEqual(["call:run_stop", "message", "call:run_get"]);
  await expect(val(c, "止めた")).toHaveText("10:47 ・ 高本が止めました");
  await expect(val(c, "Kaname の記録")).toHaveText("6 件（止めたも記録）");
  await expect(c).toContainText("この後 Claude がこのチケットに書こうとしても Kaname が断ります");
  await expect(c.getByRole("button")).toHaveText(["もう一度頼む", "記録を開く"]);
});

test("K1522-UI-010 run_stop が失敗（503）：会話に「止めて」を送らない・知らせ「Kaname に止めた印を付けられませんでした…」・ボタン「もう一度止める」「Kaname で開く」。もう一度止めるで run_stop をもう 1 回", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  await host.reply("run_stop", E503);
  await btn(c, "止める").click();
  await btn(c, "止める").click();
  await expect(c.getByRole("alert")).toHaveText(
    "Kaname に止めた印を付けられませんでした。会話には「止めて」を送っていません。もう一度止めるか、Kaname で止めてください",
  );
  expect(await host.messages()).toEqual([]);
  await expect(c.getByRole("button")).toHaveText(["もう一度止める", "Kaname で開く"]);
  await host.reply("run_stop", stopOk());
  await host.reply(
    "run_get",
    ok(ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: "高本が止めました" })),
  );
  await btn(c, "もう一度止める").click();
  await expect(c).toContainText("止めました");
  expect((await host.calls()).filter((x) => x.name === "run_stop")).toHaveLength(2);
  expect(await host.messages()).toEqual([STOP_TEXT]);
});

test("K1522-UI-011 run_stop が 403 E-RUN-010（押した後に管理者でなくなった・頼んだのは佐藤）：文は送らない・run_get を読み直し、止めるは灰で訳「止められるのは頼んだ佐藤さんとワークスペースの管理者だけです」", async ({
  page,
}) => {
  const host = await open(page, ok(running({ by: OTHER })));
  const c = card(page);
  await host.reply("run_stop", E403_STOP);
  await host.reply(
    "run_get",
    ok(
      view({
        run: run({ by: OTHER }),
        busy: { run_id: RUN_ID, agent: "claude", by: OTHER },
        can: { start: false, why: "busy", stop: false },
      }),
    ),
  );
  await btn(c, "止める").click();
  await btn(c, "止める").click();
  await expect(c).toContainText("止められるのは頼んだ佐藤さんとワークスペースの管理者だけです");
  await expect(btn(c, "止める")).toHaveAttribute("aria-disabled", "true");
  expect(await host.messages()).toEqual([]);
  expect((await host.calls()).map((x) => x.name)).toEqual(["run_stop", "run_get"]);
});

test("K1522-UI-012 止めようとした時にもう終わっていた（run_stop が 409）：文は送らない・run_get を読み直して今の状態（承認待ち）を出す", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  await host.reply("run_stop", E409_ENDED);
  await host.reply(
    "run_get",
    ok(
      ended({
        status: "done",
        step: 3,
        finished_at: at("10:49"),
        result: { checks_ok: 2, checks_total: 2 },
        events_total: 8,
      }),
    ),
  );
  await btn(c, "止める").click();
  await btn(c, "止める").click();
  await expect(c).toContainText("承認待ち");
  expect(await host.messages()).toEqual([]);
  expect((await host.calls()).map((x) => x.name)).toEqual(["run_stop", "run_get"]);
});

test("K1522-UI-013 ほかの人が頼んだ実行を見る（can.stop 偽）：札「進んでいます」・値「頼んだ人」佐藤（Claude から）・訳は頼んだ佐藤さんの名前・止めるは灰（aria-describedby が訳）・押しても道具 0・「記録を開く」は押せる", async ({
  page,
}) => {
  const host = await open(
    page,
    ok(
      view({
        run: run({ by: OTHER }),
        busy: { run_id: RUN_ID, agent: "claude", by: OTHER },
        can: { start: false, why: "busy", stop: false },
      }),
    ),
  );
  const c = card(page);
  await expect(val(c, "頼んだ人")).toHaveText("佐藤（Claude から）");
  const why = c.getByText("止められるのは頼んだ佐藤さんとワークスペースの管理者だけです");
  await expect(why).toBeVisible();
  const stop = btn(c, "止める");
  await expect(stop).toHaveAttribute("aria-disabled", "true");
  await expect(stop).toHaveAttribute("aria-describedby", (await why.getAttribute("id")) ?? "none");
  await stop.click({ force: true });
  expect(await host.calls()).toEqual([]);
  await expect(btn(c, "記録を開く")).not.toHaveAttribute("aria-disabled", "true");
  await expect(c.locator("dt")).toHaveCount(4);
});

test("K1522-UI-014 印は付いたが ui/message を Claude の側が断った：「止めました」を出し、知らせ「会話に「止めて」を送れませんでした。Kaname には止めた印が付いているので、Claude はこのチケットに書けません」", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  await host.reply("run_stop", stopOk());
  await host.reply(
    "run_get",
    ok(ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: "高本が止めました" })),
  );
  await host.refuseMessage(true);
  await btn(c, "止める").click();
  await btn(c, "止める").click();
  await expect(c).toContainText("止めました");
  await expect(c).toContainText(
    "会話に「止めて」を送れませんでした。Kaname には止めた印が付いているので、Claude はこのチケットに書けません",
  );
  expect((await host.calls()).filter((x) => x.name === "run_stop")).toHaveLength(1);
});

// ---- 止まった・承認待ち・頼み直し ----

test("K1522-UI-015 止まった（failed・10 分記録が届かない）：札「止まりました」・知らせ（role=alert）は stopped_reason の字・値「最後の記録」「Kaname の記録」・ボタン「もう一度頼む」「記録を開く」。stopped_reason が空の止めた（PC の人が引き取った）は「10:47 ・ 止めました」", async ({
  page,
}) => {
  const reason = "10 分 Kaname に記録が届かなかったので、止まったとみなしました";
  const host = await open(page, ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: reason })), {
    now: "10:56",
  });
  const c = card(page);
  await expect(c).toContainText("止まりました");
  await expect(c.getByRole("alert")).toHaveText(reason);
  await expect(val(c, "最後の記録")).toHaveText("10:45記録：下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "Kaname の記録")).toHaveText("5 件");
  await expect(c.getByRole("button")).toHaveText(["もう一度頼む", "記録を開く"]);
  await host.push(ok(ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: null })));
  await expect(val(c, "止めた")).toHaveText("10:47 ・ 止めました");
});

test("K1522-UI-016 承認待ち（done・step 3）：札「承認待ち」・進みは「あなたの承認」が今・値 4 つ（確認項目 2 件とも合う・成果物・かかった時間・記録）。「Kaname で承認する」は ui/open-link だけ（承認の道具は呼ばない）。確認項目が一部なら「2 件中 1 件が合う」", async ({
  page,
}) => {
  const host = await open(
    page,
    ok(
      ended({
        status: "done",
        step: 3,
        finished_at: at("10:49"),
        result: { checks_ok: 2, checks_total: 2 },
        events_total: 8,
      }),
    ),
    { now: "10:50" },
  );
  const c = card(page);
  await expect(c).toContainText("承認待ち");
  expect(await stepStates(c)).toEqual(STEP_DONE);
  await expect(val(c, "確認項目")).toHaveText("2 件とも合う");
  await expect(val(c, "成果物")).toHaveText("Kaname の成果物に入れました");
  await expect(val(c, "かかった時間")).toHaveText("10:42〜10:49（7 分）");
  await expect(val(c, "Kaname の記録")).toHaveText("8 件（あなたの名前・Claude から）");
  await btn(c, "Kaname で承認する").click();
  await expect.poll(() => host.links()).toEqual([OPEN_URL]);
  expect(await host.calls()).toEqual([]);
  await host.push(
    ok(ended({ status: "done", step: 3, finished_at: at("10:49"), result: { checks_ok: 1, checks_total: 2 } })),
  );
  await expect(val(c, "確認項目")).toHaveText("2 件中 1 件が合う");
});

test("K1522-UI-017 止めた後の「もう一度頼む」：同じ文を ui/message で 1 回・前の実行（止めた）が残る間は待つ形のまま・新しい実行の id が出たら「進んでいます」", async ({
  page,
}) => {
  const old = ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: "高本が止めました" });
  const host = await open(page, ok(old), { now: "10:48" });
  const c = card(page);
  await host.reply("run_get", ok(old));
  await btn(c, "もう一度頼む").click();
  expect(await host.messages()).toEqual([PROMPT]);
  await expect(c).toContainText("始まるのを待っています");
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await host.calls()).length).toBe(1);
  await expect(c).toContainText("始まるのを待っています");
  await host.reply(
    "run_get",
    ok(running({ id: RUN_ID_NEW, started_at: at("10:48"), events_total: 1, events: [EVENTS[0]!] })),
  );
  await page.clock.runFor(10_000);
  await expect(c).toContainText("進んでいます");
});

// ---- 記録の広い形 ----

test("K1522-UI-018 「記録を開く」（主が全画面を出せる・幅 1440）：ui/request-display-mode fullscreen を 1 回。主が fullscreen にしたら記録の面（記録を古い順に時刻・種類・字・下に「止める」「Kaname で開く」）。主が inline に戻すとカードに戻る", async ({
  page,
}) => {
  const host = await open(page, ok(running({ events_total: 57 })));
  const c = card(page);
  await btn(c, "記録を開く").click();
  await expect.poll(() => host.modeRequests()).toEqual(["fullscreen"]);
  await host.setMode("fullscreen");
  const panel = page.getByRole("region", { name: "実行の記録" });
  await expect(panel.getByRole("list", { name: "Kaname に残った記録" }).getByRole("listitem")).toHaveText([
    "10:42記録仕事を始めました",
    "10:42読んだチケットの本文",
    "10:43読んだ問い合わせのメール（添付 1 件）",
    "10:45書いた返信の下書き 1 版",
    "10:45記録下書き 1 版を書きました。値引きの条件を確かめています",
  ]);
  await expect(panel).toContainText("古い記録 52 件は Kaname で見られます");
  await expect(panel.getByRole("button")).toHaveText(["止める", "Kaname で開く"]);
  await host.setMode("inline");
  await expect(card(page).getByRole("button")).toHaveText(["止める", "記録を開く"]);
  expect(await host.links()).toEqual([]);
});

test("K1522-UI-019 主が全画面を出せない（modes に fullscreen なし）か幅 375：ボタンの字は「Kaname で記録を開く」で ui/open-link（Kaname のチケット）を 1 回・広さの頼みは 0", async ({
  page,
}) => {
  const host = await open(page, ok(running()), { modes: ["inline"] });
  await btn(card(page), "Kaname で記録を開く").click();
  await expect.poll(() => host.links()).toEqual([OPEN_URL]);
  expect(await host.modeRequests()).toEqual([]);
  await page.setViewportSize({ width: 375, height: 812 });
  const host2 = await openCard(page, "run", {
    input: { ticket_id: TICKET_ID },
    theme: "light",
    modes: ["inline", "fullscreen"],
    web: WEB,
    width: 375,
  });
  await host2.push(ok(running()));
  await btn(card(page), "Kaname で記録を開く").click();
  await expect.poll(() => host2.links()).toEqual([OPEN_URL]);
  expect(await host2.modeRequests()).toEqual([]);
});

// ---- 頼めない ----

test("K1522-UI-020 実施事項 0 件（can.why empty）：札「頼めません」・値「実施事項」「確認項目」が「まだありません」・訳の字・「Claude に頼む」は灰（押しても文 0）・「Kaname で実施事項を書く」は ui/open-link", async ({
  page,
}) => {
  const host = await open(
    page,
    ok(
      view({
        todo: { total: 0, open: 0, items: [] },
        checks: { total: 0, items: [] },
        can: { start: false, why: "empty", stop: false },
      }),
    ),
  );
  const c = card(page);
  await expect(c).toContainText("頼めません");
  await expect(val(c, "実施事項")).toHaveText("まだありません");
  await expect(val(c, "確認項目")).toHaveText("まだありません");
  await expect(c).toContainText("実施事項が無いので、Claude に頼めません。Kaname で実施事項を書くと頼めます");
  await expect(btn(c, "Claude に頼む")).toHaveAttribute("aria-disabled", "true");
  await btn(c, "Claude に頼む").click({ force: true });
  expect(await host.messages()).toEqual([]);
  await btn(c, "Kaname で実施事項を書く").click();
  await expect.poll(() => host.links()).toEqual([OPEN_URL]);
});

test("K1522-UI-021 閲覧のみ（can.why role）：訳「このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。担当者の高本さんに頼んでください」・頼むは灰・値は 3 つ。担当者が居なければ訳の後半は「書ける人に頼んでください」", async ({
  page,
}) => {
  const host = await open(page, ok(view({ can: { start: false, why: "role", stop: false } })));
  const c = card(page);
  await expect(c).toContainText("頼めません");
  await expect(c).toContainText(
    "このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。担当者の高本さんに頼んでください",
  );
  await expect(btn(c, "Claude に頼む")).toHaveAttribute("aria-disabled", "true");
  await expect(c.locator("dt")).toHaveCount(3);
  await expect(c.getByRole("button")).toHaveText(["Claude に頼む", "Kaname で開く"]);
  await host.push(
    ok(
      view({
        ticket: { id: TICKET_ID, number: NUMBER, title: TITLE, stage: "doing", assignee: null },
        can: { start: false, why: "role", stop: false },
      }),
    ),
  );
  await expect(c).toContainText("このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。書ける人に頼んでください");
});

test("K1522-UI-022 ほかの実行が走っている（can.why busy・run は自分の物でない）：PC の AI は「高本のAI（PC）がこのチケットで作っています。終わるか止めてから頼めます」・ほかの人の Claude は「佐藤さんが Claude で作っています。終わるか止めてから頼めます」", async ({
  page,
}) => {
  const host = await open(
    page,
    ok(view({ busy: { run_id: RUN_ID, agent: "pc", by: ME }, can: { start: false, why: "busy", stop: false } })),
  );
  const c = card(page);
  await expect(c).toContainText("高本のAI（PC）がこのチケットで作っています。終わるか止めてから頼めます");
  await expect(btn(c, "Claude に頼む")).toHaveAttribute("aria-disabled", "true");
  await host.push(
    ok(view({ busy: { run_id: RUN_ID, agent: "claude", by: OTHER }, can: { start: false, why: "busy", stop: false } })),
  );
  await expect(c).toContainText("佐藤さんが Claude で作っています。終わるか止めてから頼めます");
});

test("K1522-UI-023 段で頼めない（can.why stage・承認待ちや完了の段）：訳「いまの段では Claude に頼めません。作る前・作っている・止めているチケットで頼めます」・頼むは灰", async ({
  page,
}) => {
  await open(
    page,
    ok(
      view({
        ticket: { id: TICKET_ID, number: NUMBER, title: TITLE, stage: "done", assignee: ME },
        can: { start: false, why: "stage", stop: false },
      }),
    ),
  );
  const c = card(page);
  await expect(c).toContainText("いまの段では Claude に頼めません。作る前・作っている・止めているチケットで頼めます");
  await expect(btn(c, "Claude に頼む")).toHaveAttribute("aria-disabled", "true");
});

test("K1522-UI-024 プランで実行のまとまりが閉じている（run_get が 403・「いまのプランでは使えません」）：札「頼めません」・題「Claude に頼めません」・値なし・訳「いまのプランでは Claude に頼めません。ワークスペースの管理者がプランを変えると使えます」・「Kaname で開く」は入力の ticket_id の頁。進んでいる間の読み直しで閉じても同じ形になり、読み直しは止まる", async ({
  page,
}) => {
  const host = await open(page, E403_PLAN);
  const c = card(page);
  await expect(c.getByRole("heading", { name: "Claude に頼めません" })).toBeVisible();
  await expect(c).toContainText(
    "いまのプランでは Claude に頼めません。ワークスペースの管理者がプランを変えると使えます",
  );
  await expect(c.locator("dt")).toHaveCount(0);
  await expect(btn(c, "Claude に頼む")).toHaveAttribute("aria-disabled", "true");
  await btn(c, "Kaname で開く").click();
  await expect.poll(() => host.links()).toEqual([OPEN_URL]);
  await host.push(ok(running()));
  await host.reply("run_get", E403_PLAN);
  await page.clock.runFor(10_000);
  await expect(c.getByRole("heading", { name: "Claude に頼めません" })).toBeVisible();
  await page.clock.runFor(60_000);
  expect((await host.calls()).length).toBe(1);
});

// ---- 失敗・ログイン ----

test("K1522-UI-025 読み直しが失敗（503・主が道具を呼べない）：知らせ「読み込めませんでした。通信を確かめて、もう一度読んでください」・ボタン「もう一度読む」「Kaname で開く」・読み直しは止まる。「もう一度読む」で run_get 1 回・答えの状態を出す", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  await host.reply("run_get", E503);
  await page.clock.runFor(10_000);
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
  await expect(c.getByRole("button")).toHaveText(["もう一度読む", "Kaname で開く"]);
  await page.clock.runFor(60_000);
  expect((await host.calls()).length).toBe(1);
  await host.reply("run_get", ok(running()));
  await btn(c, "もう一度読む").click();
  await expect(c).toContainText("進んでいます");
  expect((await host.calls()).length).toBe(2);
  await host.failCall("run_get");
  await page.clock.runFor(10_000);
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
});

test("K1522-UI-026 「Claude に頼む」を Claude の側が断った（ui/message が失敗）：札「まだ頼んでいません」・値「会話に送る文」・知らせ（warn）・ボタン「文を写す」「Kaname で開く」。文を写すで写しの板に決めた文・「写しました」・Kaname の道具は 0", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const host = await open(page, ok(view()));
  const c = card(page);
  await host.refuseMessage(true);
  await btn(c, "Claude に頼む").click();
  await expect(c).toContainText("会話に送れませんでした。文を写して、会話の欄に貼って送ってください");
  await expect(c).toContainText("まだ頼んでいません");
  await expect(val(c, "会話に送る文")).toHaveText(PROMPT);
  await expect(c.getByRole("button")).toHaveText(["文を写す", "Kaname で開く"]);
  await btn(c, "文を写す").click();
  await expect(c.getByRole("status")).toHaveText("写しました");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PROMPT);
  expect(await host.calls()).toEqual([]);
});

test("K1522-UI-027 ログインが切れた（道具の答えが 401）：題「Kaname へのログインが切れました」・字「もう一度ログインすると、続きから使えます」・ボタンは「Kaname にログインする」1 つで ui/open-link（Kaname のログインの頁）", async ({
  page,
}) => {
  const host = await open(page, E401);
  const c = card(page);
  await expect(c.getByRole("heading", { name: "Kaname へのログインが切れました" })).toBeVisible();
  await expect(c).toContainText("もう一度ログインすると、続きから使えます");
  await expect(c.getByRole("button")).toHaveText(["Kaname にログインする"]);
  await btn(c, "Kaname にログインする").click();
  await expect.poll(() => host.links()).toEqual([`${WEB}/login`]);
});

test("K1522-UI-028 二度押し：答えを待つ間の「Claude に頼む」2 回は文 1 回・「止める」の確かめ 2 回は run_stop 1 回（待つ間はボタンが aria-busy）", async ({
  page,
}) => {
  const host = await open(page, ok(view()));
  const c = card(page);
  const sendDone = await host.holdMessage();
  await btn(c, "Claude に頼む").click();
  await expect(btn(c, "Claude に頼む")).toHaveAttribute("aria-busy", "true");
  await btn(c, "Claude に頼む").click({ force: true });
  sendDone();
  await expect(c).toContainText("始まるのを待っています");
  expect(await host.messages()).toEqual([PROMPT]);
  await host.push(ok(running()));
  const stopDone = await host.hold("run_stop", stopOk());
  await host.reply(
    "run_get",
    ok(ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: "高本が止めました" })),
  );
  await btn(c, "止める").click();
  await btn(c, "止める").click();
  await expect(btn(c, "止める")).toHaveAttribute("aria-busy", "true");
  await btn(c, "止める").click({ force: true });
  stopDone();
  await expect(c).toContainText("止めました");
  expect((await host.calls()).filter((x) => x.name === "run_stop")).toHaveLength(1);
});

// ---- 守り・揺れ ----

test("K1522-UI-029 AI と利用者の字に HTML（題・Claude の問い・記録・止まった訳）：字のまま出し、img・script を作らない・送る文には題をそのまま入れる", async ({
  page,
}) => {
  const host = await open(
    page,
    ok(view({ ticket: { id: TICKET_ID, number: NUMBER, title: XSS, stage: "doing", assignee: ME } })),
  );
  const c = card(page);
  await expect(c.getByRole("heading", { name: XSS })).toBeVisible();
  await btn(c, "Claude に頼む").click();
  expect(await host.messages()).toEqual([
    `${NUMBER}「${XSS}」の実施事項を、Kaname の道具で進めてください。終わったら確認項目で確かめ、成果物と記録を Kaname に残して、承認を待ってください。`,
  ]);
  await host.push(
    ok(running({ status: "asking", asking: XSS, events: [{ at: at("10:45"), kind: "note", text: XSS }] })),
  );
  await expect(val(c, "Claude の問い")).toContainText(XSS);
  await host.push(ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: XSS })));
  await expect(c.getByRole("alert")).toHaveText(XSS);
  await expect(page.locator("img, script:not([src])").filter({ hasText: "__xss" })).toHaveCount(0);
  await expect(c.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test("K1522-UI-030 とても長い字（題 200 字・問い 500 字・記録 500 字・止まった訳 500 字）と空白だけの記録：幅 375 で頁の横溢れ 0・カードの中に縦の巻き取りなし（scrollHeight = clientHeight）・空白だけの字は「（字がありません）」", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const long = "長".repeat(500);
  const host = await open(
    page,
    ok(view({ ticket: { id: TICKET_ID, number: NUMBER, title: "題".repeat(200), stage: "doing", assignee: ME } })),
    { width: 375 },
  );
  await host.push(
    ok(running({ status: "asking", asking: long, events: [{ at: at("10:45"), kind: "note", text: long }] })),
  );
  const c = card(page);
  await expect(val(c, "Claude の問い")).toContainText(long);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
  expect(await c.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await host.push(ok(running({ events: [{ at: at("10:45"), kind: "note", text: " 　\n" }] })));
  await expect(val(c, "最後の記録")).toHaveText("10:45記録：（字がありません）");
  await host.push(ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: long })));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
});

test("K1522-UI-031 想定外の答え（data が無い・run.status が知らない字・structuredContent が無い・字だけの答え）：落ちずに「読み込めませんでした…」の形・もう一度読むで run_get", async ({
  page,
}) => {
  const host = await open(page, { isError: false, structuredContent: { nope: 1 }, text: "" });
  const c = card(page);
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
  await host.push(ok(running({ status: "paused" })));
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
  await host.push({ isError: false, text: "EG-119 を読みました" });
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
  await host.reply("run_get", ok(running()));
  await btn(c, "もう一度読む").click();
  await expect(c).toContainText("進んでいます");
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await host.push(ok({ ...view(), todo: null }));
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
  expect(errs).toEqual([]);
});

test("K1522-UI-032 答えの順の揺れ：遅れて届いた古い読み直しの答え（進んでいる）は、後から出した読み直しの答え（承認待ち）を上書きしない・同じ答えが 2 回届いても形は同じ", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  const slow = await host.hold("run_get", ok(running()));
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await host.calls()).length).toBe(1);
  await host.reply(
    "run_get",
    ok(ended({ status: "done", step: 3, finished_at: at("10:49"), result: { checks_ok: 2, checks_total: 2 } })),
  );
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await host.calls()).length).toBe(2);
  await expect(c).toContainText("承認待ち");
  slow();
  await expect.poll(async () => (await host.calls()).length).toBe(2);
  await expect(c).toContainText("承認待ち");
  const done = ok(
    ended({ status: "done", step: 3, finished_at: at("10:49"), result: { checks_ok: 2, checks_total: 2 } }),
  );
  await host.push(done);
  await host.push(done);
  await expect(c.locator("dt")).toHaveCount(4);
  await expect(c.getByRole("button")).toHaveText(["Kaname で承認する", "記録を開く"]);
});

test("K1522-UI-033 入口の違い：Claude が run_start・run_progress・run_result を呼んだ答え（どれも { data: ClaudeRunView }）でも同じカードが同じ形で出る", async ({
  page,
}) => {
  const host = await open(page, undefined);
  const c = card(page);
  await host.push(ok(running({ events_total: 1, events: [EVENTS[0]!] })), "run_start");
  await expect(val(c, "Kaname の記録")).toHaveText("1 件（あなたの名前・Claude から）");
  await host.push(ok(running()), "run_progress");
  await expect(val(c, "Kaname の記録")).toHaveText("5 件（あなたの名前・Claude から）");
  await host.push(
    ok(
      ended({
        status: "done",
        step: 3,
        finished_at: at("10:49"),
        result: { checks_ok: 2, checks_total: 2 },
        events_total: 8,
      }),
    ),
    "run_result",
  );
  await expect(c).toContainText("承認待ち");
});

test("K1522-UI-034 時刻と経過は日本の時刻（台の時間帯 UTC でも 10:42）：1 分未満は「10:42 から 1 分未満」・60 分以上は「10:42 から 1 時間 5 分」", async ({
  page,
}) => {
  const host = await open(page, ok(running({ started_at: at("10:42") })), { now: "10:42" });
  const c = card(page);
  await expect(val(c, "経過")).toHaveText("10:42 から 1 分未満");
  await host.reply("run_get", ok(running({ started_at: at("10:42") })));
  await page.clock.runFor(65 * 60_000);
  await expect(val(c, "経過")).toHaveText("10:42 から 1 時間 5 分");
});

test("K1522-UI-035 読み直しは送った後・進んでいる・聞いている間だけ（10 秒ごと）：承認待ち・止めた・止まった・始める前・頼めないでは 60 秒進めても run_get 0", async ({
  page,
}) => {
  for (const v of [
    ok(ended({ status: "done", step: 3, finished_at: at("10:49"), result: { checks_ok: 2, checks_total: 2 } })),
    ok(ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: "高本が止めました" })),
    ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: "止まりました" })),
    ok(view()),
    ok(view({ can: { start: false, why: "role", stop: false } })),
  ]) {
    const host = await open(page, v);
    await page.clock.runFor(60_000);
    expect(await host.calls()).toEqual([]);
    await page.goto("about:blank");
  }
  const host = await open(page, ok(running({ status: "asking", asking: "問い" })));
  await host.reply("run_get", ok(running({ status: "asking", asking: "問い" })));
  await page.clock.runFor(30_000);
  await expect.poll(async () => (await host.calls()).length).toBe(3);
});

test("K1522-UI-036 幅 375・768・1440 と明るい・暗い：どの状態も頁の横溢れ 0（scrollWidth − clientWidth）・カードの中に縦の巻き取りなし・操作 2 つまで・値 5 つまで・ボタンの高さ 24px 以上", async ({
  page,
}) => {
  const states = [
    ok(view()),
    ok(running()),
    ok(running({ status: "asking", asking: "値引きの条件は 5% で書いてよいですか" })),
    ok(
      ended({
        status: "done",
        step: 3,
        finished_at: at("10:49"),
        result: { checks_ok: 2, checks_total: 2 },
        events_total: 8,
      }),
    ),
    ok(ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: "高本が止めました" })),
    ok(view({ todo: { total: 0, open: 0, items: [] }, can: { start: false, why: "empty", stop: false } })),
    E403_PLAN,
    E401,
  ];
  for (const width of [375, 768, 1440]) {
    for (const theme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: 900 });
      const host = await open(page, undefined, { width, theme });
      for (const s of states) {
        await host.push(s);
        const c = card(page);
        await expect(c.getByRole("button").first()).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
          `${width} ${theme}`,
        ).toBe(0);
        expect(await c.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
        expect(await c.getByRole("button").count()).toBeLessThanOrEqual(2);
        expect(await c.locator("dt").count()).toBeLessThanOrEqual(5);
        for (const h of await c
          .getByRole("button")
          .evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect().height)))
          expect(h).toBeGreaterThanOrEqual(24);
      }
      await page.goto("about:blank");
    }
  }
});

test("K1522-UI-037 Claude の色：カードの地と字は主が渡す Claude の CSS 変数（--color-background-primary・--color-text-primary）の値。明るい・暗いで替わる", async ({
  page,
}) => {
  const host = await open(page, ok(running()), { theme: "light" });
  const c = card(page);
  const look = () =>
    c.evaluate((el) => {
      const s = getComputedStyle(el);
      const root = getComputedStyle(document.documentElement);
      const probe = (v: string) => {
        const d = document.createElement("div");
        d.style.color = root.getPropertyValue(v).trim();
        document.body.append(d);
        const out = getComputedStyle(d).color;
        d.remove();
        return out;
      };
      return {
        bg: s.backgroundColor,
        fg: s.color,
        wantBg: probe("--color-background-primary"),
        wantFg: probe("--color-text-primary"),
      };
    });
  const light = await look();
  expect(light.bg).toBe(light.wantBg);
  expect(light.fg).toBe(light.wantFg);
  await host.setTheme("dark");
  await expect.poll(async () => (await look()).bg).not.toBe(light.bg);
  const dark = await look();
  expect(dark.bg).toBe(dark.wantBg);
  expect(dark.fg).toBe(dark.wantFg);
});

test("K1522-UI-038 カードの中に Kaname の印・ロゴを描かない（D-191.10）：img・svg の印・「Kaname」の字の印が 0（字は「Kaname で開く」などのボタンだけ）", async ({
  page,
}) => {
  await open(page, ok(running()));
  const c = card(page);
  await expect(c.locator("img")).toHaveCount(0);
  await expect(c.locator("[data-brand], .k-brand, [aria-label='Kaname']")).toHaveCount(0);
});

test("K1522-UI-039 人が確かめる：19 の状態（run-loading〜run-auth）を幅 375・1440 と明るい・暗いで、正の絵（下絵 v105-claude-cards の写し・回 47593910876）と同じ形か見比べる（機械は状態ごとの字・ボタンの並び・値の数だけを見る）", async () => {
  test.skip(true, "人が確かめる：段 v1.0.5 の人の確認の表で代表が見る（用事「AI に任せて、確かめて、終える」）");
});

test("K1522-UI-040 「Kaname で開く」を主が断った（ui/open-link が失敗）：知らせ「Kaname を開けませんでした。もう一度押してください」・カードの形はそのまま・道具は呼ばない", async ({
  page,
}) => {
  const host = await open(page, ok(view()));
  const c = card(page);
  await host.refuseLink(true);
  await btn(c, "Kaname で開く").click();
  await expect(c).toContainText("Kaname を開けませんでした。もう一度押してください");
  await expect(c.getByRole("button")).toHaveText(["Claude に頼む", "Kaname で開く"]);
  expect(await host.calls()).toEqual([]);
});

test("K1522-UI-041 カードが呼ぶ道具は run_get と run_stop だけ（run_start・run_progress・run_result は Claude だけが呼ぶ）：頼む・止める・読み直す・記録を開く・頼み直すを一回りしても呼んだ名前はこの 2 つ", async ({
  page,
}) => {
  const host = await open(page, ok(view()));
  const c = card(page);
  await host.reply("run_get", ok(running()));
  await btn(c, "Claude に頼む").click();
  await page.clock.runFor(10_000);
  await expect(c).toContainText("進んでいます");
  await btn(c, "記録を開く").click();
  await host.reply("run_stop", stopOk());
  await host.reply(
    "run_get",
    ok(ended({ status: "stopped", finished_at: at("10:47"), stopped_reason: "高本が止めました" })),
  );
  await btn(c, "止める").click();
  await btn(c, "止める").click();
  await expect(c).toContainText("止めました");
  await btn(c, "もう一度頼む").click();
  const names = new Set((await host.calls()).map((x) => x.name));
  expect([...names].sort()).toEqual(["run_get", "run_stop"]);
});

test("K1522-UI-042 読み込みが多すぎる（run_get が 429）：知らせは答えの正本の文「読み込みが多すぎます。1 分ほど待ってから、もう一度ためしてください」・読み直しは止まる・「もう一度読む」で戻る", async ({
  page,
}) => {
  const host = await open(page, ok(running()));
  const c = card(page);
  await host.reply("run_get", E429);
  await page.clock.runFor(10_000);
  await expect(c.getByRole("alert")).toHaveText("読み込みが多すぎます。1 分ほど待ってから、もう一度ためしてください");
  await page.clock.runFor(60_000);
  expect((await host.calls()).length).toBe(1);
  await host.reply("run_get", ok(running()));
  await btn(c, "もう一度読む").click();
  await expect(c).toContainText("進んでいます");
});

test("K1522-UI-043 知らない断り（403 FORBIDDEN・404 E-PAGE-001）の読み：404 は「このチケットは見られません（消されたか、見る権限がありません）」・ほかは答えの字を知らせに出す", async ({
  page,
}) => {
  const host = await open(page, refused(404, "E-PAGE-001", "ページが見つかりません"));
  const c = card(page);
  await expect(c.getByRole("alert")).toHaveText("このチケットは見られません（消されたか、見る権限がありません）");
  await expect(c.getByRole("button")).toHaveText(["もう一度読む", "Kaname で開く"]);
  await host.push(refused(403, "FORBIDDEN", "この操作の権限がありません"));
  await expect(c.getByRole("alert")).toHaveText("この操作の権限がありません");
});
