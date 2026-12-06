// K-1522「Claude の中のカード：実行の進み」の試験（実 Chrome・切る段で書いた・実装より先に積む・作る段で変えない D-128.125）。
//   この本は行 001〜019（読み込み・始める前・進み・止める・止まった・承認待ち・記録）。020〜043 は run-more.spec.ts
//   カードは Claude の会話の中の MCP Apps の画面（ui://kaname/card/run・K-1516 の CARD_URIS）。Claude が道具 run_get（K-1532）を呼ぶと出て、
//   道具の答え（getTicketClaudeRun の体 { data: ClaudeRunView }）1 つで描く。カードが自分で呼ぶ道具は run_get（読み直し）と run_stop（止める・visibility app）だけ。
//   会話への文は ui/message、Kaname を開くのは ui/open-link、記録の広い形は ui/request-display-mode（決める人の答え answer=f2c71ff2f154・b92bf6ebcbad・442f307814dc・D-191.9・D-191.10）。
//   Claude の枠は K-1519 の試験の枠（apps/mcp-ui/build/test-host.ts の openCard）が偽の主（host）として立てる：道具の答えを渡し、カードが呼んだ道具・送った文・開いた先・広さの頼みを記録する。
//   時計は Playwright の page.clock で進める（時間で待たない・D-191.16）。待つのは画面の印（expect の locator）と偽の主の記録（expect.poll）だけ。
import { expect, test } from "@playwright/test";
import { openCard } from "../../build/test-host";
import { OPEN_URL, STEP_DONE, STEP_RUN, btn, card, open, stepStates, steps, val } from "./run.kit";
import {
  E403_STOP,
  E409_ENDED,
  E503,
  EVENTS,
  NUMBER,
  OTHER,
  PROMPT,
  RUN_ID,
  RUN_ID_NEW,
  STOP_TEXT,
  TICKET_ID,
  TITLE,
  WEB,
  at,
  ended,
  ok,
  run,
  running,
  stopOk,
  view,
  type Ev,
} from "./run.fixture";

test.use({ timezoneId: "UTC" });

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
