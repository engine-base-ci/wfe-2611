// K-1522「Claude の中のカード：実行の進み」の試験（実 Chrome・切る段で書いた・実装より先に積む・作る段で変えない D-128.125）。
//   この本は行 001〜019（読み込み・始める前・進み・止める・止まった・承認待ち・記録）。020〜048 は k1522-run-card-more.spec.ts
//   カードは Claude の会話の中の MCP Apps の画面（ui://kaname/card/run・K-1516 の CARD_URIS）。Claude が道具 run_get（K-1532）を呼ぶと出て、
//   道具の答え（getTicketClaudeRun の体 { data: ClaudeRunView }）1 つで描く。カードが自分で呼ぶ道具は run_get（読み直し）と run_stop（止める）だけ。
//   会話への文は ui/message、Kaname を開くのは ui/open-link、記録の広い形は ui/request-display-mode（answer=f2c71ff2f154・b92bf6ebcbad・442f307814dc・D-191.9・D-191.10）。
//   Claude の枠は K-1519 の作り物の Claude（./mcp-card-host の openCard・PM の決め P17 の改め・P19）。状態は根の data-card-state（下絵の id）で見る。
//   時計は Playwright の page.clock で進める（時間で待たない・D-191.16）。待つのは画面の印と作り物の Claude の控えだけ。
import { test } from "@playwright/test";
import {
  OPEN_URL,
  STEP_DONE,
  STEP_RUN,
  btn,
  buttons,
  expect,
  expectOff,
  links,
  messages,
  modeRequests,
  open,
  order,
  panel,
  stateIs,
  stepStates,
  steps,
  tools,
  val,
} from "./k1522-run-kit";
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
  at,
  done,
  ended,
  ok,
  othersRun,
  running,
  stopOk,
  stopped,
  view,
  type Ev,
} from "./k1522-run-fixture";

test.use({ timezoneId: "UTC" });

// ---- 読み込み・始める前 ----

test("K1522-UI-001 Claude が run_get を呼んで答えが来る前：run-loading・読み込み中の棒（role=status・aria-busy）だけで、ボタン 0・カードは道具を呼ばない", async ({
  page,
}) => {
  const h = await open(page, null);
  await stateIs(h, "run-loading");
  await expect(h.card.getByRole("status", { name: "読み込んでいます" })).toHaveAttribute("aria-busy", "true");
  await expect(buttons(h)).toHaveCount(0);
  expect(await tools(h)).toEqual([]);
});

test("K1522-UI-002 始める前（run null・can.start 真）：頭は題と副題「EG-119 ・ 担当 高本」・札「まだ頼んでいません」・値 4 つ・進みの段なし・ボタン「Claude に頼む」「Kaname で開く」", async ({
  page,
}) => {
  const h = await open(page, ok(view()));
  const c = h.card;
  await stateIs(h, "run-before");
  await expect(c.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(c).toContainText(`${NUMBER} ・ 担当 高本`);
  await expect(c).toContainText("まだ頼んでいません");
  await expect(val(c, "実施事項")).toHaveText("3 件（問い合わせのメールと添付を読む ほか）");
  await expect(val(c, "確認項目")).toHaveText("2 件（敬語と宛名が正しい・値引きの条件が決まりと合う）");
  await expect(val(c, "Claude が使う道具")).toHaveText("Kaname を読む・書く・記録する");
  await expect(val(c, "押すと会話に送る文")).toHaveText(PROMPT);
  await expect(c.locator("dt")).toHaveCount(4);
  await expect(steps(c)).toHaveCount(0);
  await expect(buttons(h)).toHaveText(["Claude に頼む", "Kaname で開く"]);
});

test("K1522-UI-003 「Claude に頼む」：ui/message で決めた文を 1 回送る・Kaname の道具は呼ばない・run-sent（札「始まるのを待っています」・頼んだ時「10:45（この会話に送りました）」・知らせ）・ボタンは「Kaname で開く」だけ", async ({
  page,
}) => {
  const h = await open(page, ok(view()));
  const c = h.card;
  await btn(h, "Claude に頼む").click();
  await stateIs(h, "run-sent");
  await expect(c).toContainText("始まるのを待っています");
  expect(await messages(h)).toEqual([PROMPT]);
  expect(await tools(h)).toEqual([]);
  await expect(val(c, "頼んだ時")).toHaveText("10:45（この会話に送りました）");
  await expect(val(c, "いま")).toHaveText("Claude が仕事を始めるのを待っています");
  await expect(c).toContainText("1 分たっても始まらないときは、会話に送った文を確かめてください");
  await expect(buttons(h)).toHaveText(["Kaname で開く"]);
});

test("K1522-UI-004 送った後は 10 秒ごとに run_get（ticket_id）を host.callTool で読み直し、走る実行が出たら run-running。出るまでは run-sent のまま", async ({
  page,
}) => {
  const h = await open(page, ok(view()), { calls: { run_get: [ok(view()), ok(running())] } });
  await btn(h, "Claude に頼む").click();
  await stateIs(h, "run-sent");
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await tools(h)).length).toBe(1);
  expect((await tools(h))[0]).toEqual({ name: "run_get", args: { ticket_id: TICKET_ID } });
  await stateIs(h, "run-sent");
  await page.clock.runFor(10_000);
  await stateIs(h, "run-running");
  expect(await tools(h)).toHaveLength(2);
});

// ---- 進んでいる・聞いている ----

test("K1522-UI-005 進んでいる（running・can.stop 真）：札「進んでいます」・進みの 5 段は「作る」が今・値 4 つ・ボタン「止める」「記録を開く」", async ({
  page,
}) => {
  const h = await open(page, ok(running()));
  const c = h.card;
  await stateIs(h, "run-running");
  await expect(c).toContainText("進んでいます");
  expect(await stepStates(c)).toEqual(STEP_RUN);
  await expect(val(c, "いま")).toHaveText("下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "経過")).toHaveText("10:42 から 3 分");
  await expect(val(c, "最後の記録")).toHaveText("10:45記録：下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "Kaname の記録")).toHaveText("5 件（あなたの名前・Claude から）");
  await expect(buttons(h)).toHaveText(["止める", "記録を開く"]);
});

test("K1522-UI-006 進んでいる間の読み直し：10 秒後の run_get の答え（記録 6 件・最後が「読んだ」）で値が替わる・経過は時計で進む（10:42 から 4 分）", async ({
  page,
}) => {
  const more: Ev[] = [...EVENTS, { at: at("10:46"), kind: "read", text: "値引きの決まり（ナレッジ）" }];
  const h = await open(page, ok(running()), {
    now: "10:45:55",
    calls: { run_get: [ok(running({ events: more, events_total: 6, last_report_at: at("10:46") }))] },
  });
  const c = h.card;
  await expect(val(c, "経過")).toHaveText("10:42 から 3 分");
  await page.clock.runFor(10_000);
  await expect(val(c, "Kaname の記録")).toHaveText("6 件（あなたの名前・Claude から）");
  await expect(val(c, "最後の記録")).toHaveText("10:46読んだ：値引きの決まり（ナレッジ）");
  await expect(val(c, "いま")).toHaveText("下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "経過")).toHaveText("10:42 から 4 分");
  expect(await tools(h)).toHaveLength(1);
});

test("K1522-UI-007 Claude が会話で聞いている（asking）：run-asking・札「あなたの答えを待っています」・値「Claude の問い」に asking の字・カードに入力の欄なし", async ({
  page,
}) => {
  const h = await open(page, ok(running({ status: "asking", asking: "値引きの条件は 5% で書いてよいですか" })));
  const c = h.card;
  await stateIs(h, "run-asking");
  await expect(c).toContainText("あなたの答えを待っています");
  await expect(val(c, "Claude の問い")).toHaveText("値引きの条件は 5% で書いてよいですか（答えは会話に書く）");
  await expect(c.getByRole("textbox")).toHaveCount(0);
  expect(await stepStates(c)).toEqual(STEP_RUN);
  await expect(buttons(h)).toHaveText(["止める", "記録を開く"]);
});

// ---- 止める ----

test("K1522-UI-008 「止める」：同じカードで確かめ（run-stop-confirm・小窓なし）・札「進んでいます」・値は「Kaname の記録」1 つ・知らせ（role=alert）・ボタン「やめる」「止める」・道具は呼ばない。「やめる」で元に戻り道具 0・文 0", async ({
  page,
}) => {
  const h = await open(page, ok(running()));
  const c = h.card;
  await btn(h, "止める").click();
  await stateIs(h, "run-stop-confirm");
  await expect(c.getByRole("alert")).toHaveText(
    "止めると Kaname に止めた印が付き、Claude はこのチケットに書けなくなります。この会話にも「止めて」を送ります。途中までの記録と書いた物は残ります",
  );
  await expect(c).toContainText("進んでいます");
  await expect(c.locator("dt")).toHaveText(["Kaname の記録"]);
  await expect(val(c, "Kaname の記録")).toHaveText("5 件");
  await expect(c.getByRole("dialog")).toHaveCount(0);
  await expect(buttons(h)).toHaveText(["やめる", "止める"]);
  await btn(h, "やめる").click();
  await stateIs(h, "run-running");
  await expect(buttons(h)).toHaveText(["止める", "記録を開く"]);
  expect(await tools(h)).toEqual([]);
  expect(await messages(h)).toEqual([]);
});

test("K1522-UI-009 止めるを確かめる：run_stop（run_id）を 1 回 → 印が付いた後に ui/message「止めて」の文を 1 回 → run_get を読み直し run-stopped（止めた・書いた物・記録 6 件・断りの知らせ）・ボタン「もう一度頼む」「記録を開く」", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { calls: { run_stop: [stopOk()], run_get: [ok(stopped())] } });
  const c = h.card;
  await btn(h, "止める").click();
  await btn(h, "止める").click();
  await stateIs(h, "run-stopped");
  await expect(c).toContainText("止めました");
  expect(await tools(h)).toEqual([
    { name: "run_stop", args: { run_id: RUN_ID } },
    { name: "run_get", args: { ticket_id: TICKET_ID } },
  ]);
  expect(await messages(h)).toEqual([STOP_TEXT]);
  expect(await order(h)).toEqual(["call:run_stop", "message", "call:run_get"]);
  await expect(c.locator("dt")).toHaveText(["止めた", "書いた物", "Kaname の記録"]);
  await expect(val(c, "止めた")).toHaveText("10:47 ・ 高本が止めました");
  await expect(val(c, "書いた物")).toHaveText("返信の下書き 1 版（Kaname に残っています）");
  await expect(val(c, "Kaname の記録")).toHaveText("6 件（止めたも記録）");
  await expect(c).toContainText("この後 Claude がこのチケットに書こうとしても Kaname が断ります");
  await expect(buttons(h)).toHaveText(["もう一度頼む", "記録を開く"]);
});

test("K1522-UI-010 run_stop が失敗（503）：会話に「止めて」を送らない・run-error-stop（知らせ「Kaname に止めた印を付けられませんでした…」・ボタン「もう一度止める」「Kaname で開く」）。もう一度止めるで run_stop をもう 1 回 → 止めました", async ({
  page,
}) => {
  const h = await open(page, ok(running()), {
    calls: { run_stop: [E503, stopOk()], run_get: [ok(stopped())] },
  });
  const c = h.card;
  await btn(h, "止める").click();
  await btn(h, "止める").click();
  await stateIs(h, "run-error-stop");
  await expect(c.getByRole("alert")).toHaveText(
    "Kaname に止めた印を付けられませんでした。会話には「止めて」を送っていません。もう一度止めるか、Kaname で止めてください",
  );
  expect(await messages(h)).toEqual([]);
  await expect(buttons(h)).toHaveText(["もう一度止める", "Kaname で開く"]);
  await btn(h, "もう一度止める").click();
  await stateIs(h, "run-stopped");
  expect((await tools(h)).filter((x) => x.name === "run_stop")).toHaveLength(2);
  expect(await messages(h)).toEqual([STOP_TEXT]);
});

test("K1522-UI-011 run_stop が 403 E-RUN-010（押した後に管理者でなくなった・頼んだのは佐藤）：文は送らない・run_get を読み直し run-off-stop、止めるは押せない（disabled）で訳「止められるのは頼んだ佐藤さんとワークスペースの管理者だけです」", async ({
  page,
}) => {
  const h = await open(page, ok(running({ by: OTHER })), {
    calls: { run_stop: [E403_STOP], run_get: [ok(othersRun())] },
  });
  const c = h.card;
  await btn(h, "止める").click();
  await btn(h, "止める").click();
  await stateIs(h, "run-off-stop");
  await expect(c).toContainText("止められるのは頼んだ佐藤さんとワークスペースの管理者だけです");
  await expectOff(btn(h, "止める"));
  expect(await messages(h)).toEqual([]);
  expect((await tools(h)).map((x) => x.name)).toEqual(["run_stop", "run_get"]);
});

test("K1522-UI-012 止めようとした時にもう終わっていた（run_stop が 409）：文は送らない・run_get を読み直して今の状態（run-done 承認待ち）を出す", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { calls: { run_stop: [E409_ENDED], run_get: [ok(done())] } });
  const c = h.card;
  await btn(h, "止める").click();
  await btn(h, "止める").click();
  await stateIs(h, "run-done");
  await expect(c).toContainText("承認待ち");
  expect(await messages(h)).toEqual([]);
  expect((await tools(h)).map((x) => x.name)).toEqual(["run_stop", "run_get"]);
});

test("K1522-UI-013 ほかの人が頼んだ実行を見る（running・can.stop 偽）：run-off-stop・値「頼んだ人」佐藤（Claude から）・止めるは disabled で aria-describedby が訳の id・道具 0・「記録を開く」は押せる", async ({
  page,
}) => {
  const h = await open(page, ok(othersRun()));
  const c = h.card;
  await stateIs(h, "run-off-stop");
  await expect(c).toContainText("進んでいます");
  await expect(val(c, "頼んだ人")).toHaveText("佐藤（Claude から）");
  const why = c.getByText("止められるのは頼んだ佐藤さんとワークスペースの管理者だけです");
  await expect(why).toBeVisible();
  const stop = btn(h, "止める");
  await expectOff(stop);
  const whyId = await why.evaluate((el) => el.closest("[id]")?.id ?? "");
  expect(whyId).not.toBe("");
  await expect(stop).toHaveAttribute("aria-describedby", whyId);
  await expect(btn(h, "記録を開く")).toBeEnabled();
  await expect(c.locator("dt")).toHaveCount(4);
  expect(await tools(h)).toEqual([]);
});

test("K1522-UI-014 印は付いたが ui/message を Claude の側が断った：run-stopped を出し、知らせ「会話に「止めて」を送れませんでした。Kaname には止めた印が付いているので、Claude はこのチケットに書けません」・run_stop は 1 回", async ({
  page,
}) => {
  const h = await open(page, ok(running()), {
    calls: { run_stop: [stopOk()], run_get: [ok(stopped())] },
    message: { isError: true },
  });
  const c = h.card;
  await btn(h, "止める").click();
  await btn(h, "止める").click();
  await stateIs(h, "run-stopped");
  await expect(c).toContainText(
    "会話に「止めて」を送れませんでした。Kaname には止めた印が付いているので、Claude はこのチケットに書けません",
  );
  expect((await tools(h)).filter((x) => x.name === "run_stop")).toHaveLength(1);
});

// ---- 止まった・承認待ち・頼み直し ----

test("K1522-UI-015 止まった（failed・10 分記録が届かない）：run-failed・札「止まりました」・知らせ（role=alert）は stopped_reason の字・値「最後の記録」「Kaname の記録」・ボタン「もう一度頼む」「記録を開く」。stopped_reason が空の止めた（PC の人が引き取った）は「10:47 ・ 止めました」。記録に wrote が無い止めたは値「止めた」「Kaname の記録」の 2 つ（書いた物なし）・wrote が 2 つなら書いた物は後の字", async ({
  page,
}) => {
  const reason = "10 分 Kaname に記録が届かなかったので、止まったとみなしました";
  const h = await open(page, ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: reason })), {
    now: "10:56",
  });
  const c = h.card;
  await stateIs(h, "run-failed");
  await expect(c).toContainText("止まりました");
  await expect(c.getByRole("alert")).toHaveText(reason);
  await expect(c.locator("dt")).toHaveText(["最後の記録", "Kaname の記録"]);
  await expect(val(c, "最後の記録")).toHaveText("10:45記録：下書き 1 版を書きました。値引きの条件を確かめています");
  await expect(val(c, "Kaname の記録")).toHaveText("5 件");
  await expect(buttons(h)).toHaveText(["もう一度頼む", "記録を開く"]);
  await h.sendToolResult(ok(stopped({ stopped_reason: null, events: EVENTS, events_total: 5 })));
  await stateIs(h, "run-stopped");
  await expect(val(c, "止めた")).toHaveText("10:47 ・ 止めました");
  // 書いた物の分かれ道：記録に wrote が無ければ値を出さない・2 つあれば最後の wrote の字
  const stopEv = { at: at("10:47"), kind: "stop" as const, text: "高本が止めました" };
  await h.sendToolResult(
    ok(stopped({ events: [...EVENTS.filter((e) => e.kind !== "wrote"), stopEv], events_total: 5 })),
  );
  await stateIs(h, "run-stopped");
  await expect(c.locator("dt")).toHaveText(["止めた", "Kaname の記録"]);
  const twoWrote = [...EVENTS, { at: at("10:46"), kind: "wrote" as const, text: "返信の下書き 2 版" }, stopEv];
  await h.sendToolResult(ok(stopped({ events: twoWrote, events_total: 7 })));
  await expect(c.locator("dt")).toHaveText(["止めた", "書いた物", "Kaname の記録"]);
  await expect(val(c, "書いた物")).toHaveText("返信の下書き 2 版（Kaname に残っています）");
});

test("K1522-UI-016 承認待ち（done・step 3・can { start:false, why:'stage' }＝K-1532 の本物の形）：run-done（run を can.why より先に見る）・札「承認待ち」・進みは「あなたの承認」が今・値 4 つ。「Kaname で承認する」は ui/open-link だけ（承認の道具は呼ばない）。確認項目が一部なら「2 件中 1 件が合う」", async ({
  page,
}) => {
  const h = await open(page, ok(done()), { now: "10:50" });
  const c = h.card;
  await stateIs(h, "run-done");
  await expect(c).toContainText("承認待ち");
  await expect(c).not.toContainText("頼めません");
  expect(await stepStates(c)).toEqual(STEP_DONE);
  await expect(val(c, "確認項目")).toHaveText("2 件とも合う");
  await expect(val(c, "成果物")).toHaveText("Kaname の成果物に入れました");
  await expect(val(c, "かかった時間")).toHaveText("10:42〜10:49（7 分）");
  await expect(val(c, "Kaname の記録")).toHaveText("8 件（あなたの名前・Claude から）");
  await btn(h, "Kaname で承認する").click();
  await expect.poll(() => links(h)).toEqual([OPEN_URL]);
  expect(await tools(h)).toEqual([]);
  await h.sendToolResult(ok(done({ result: { checks_ok: 1, checks_total: 2 } })));
  await expect(val(c, "確認項目")).toHaveText("2 件中 1 件が合う");
});

test("K1522-UI-017 止めた後の「もう一度頼む」：同じ文を ui/message で 1 回・前の実行（止めた）が残る間は run-sent のまま・新しい実行の id が出たら run-running", async ({
  page,
}) => {
  const old = stopped();
  const h = await open(page, ok(old), {
    now: "10:48",
    calls: {
      run_get: [
        ok(old),
        ok(running({ id: RUN_ID_NEW, started_at: at("10:48"), events_total: 1, events: [EVENTS[0]!] })),
      ],
    },
  });
  await btn(h, "もう一度頼む").click();
  await stateIs(h, "run-sent");
  expect(await messages(h)).toEqual([PROMPT]);
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await tools(h)).length).toBe(1);
  await stateIs(h, "run-sent");
  await page.clock.runFor(10_000);
  await stateIs(h, "run-running");
});

// ---- 記録の広い形 ----

test("K1522-UI-018 「記録を開く」（主が全画面を出せる）：ui/request-display-mode fullscreen を 1 回。主が fullscreen にしたら run-records（記録を古い順に時刻・種類・字・「古い記録 52 件は Kaname で見られます」・面のボタン「止める」「Kaname で開く」）。主が inline に戻すとカードに戻る", async ({
  page,
}) => {
  const h = await open(page, ok(running({ events_total: 57 })));
  await btn(h, "記録を開く").click();
  await expect.poll(() => modeRequests(h)).toEqual(["fullscreen"]);
  await stateIs(h, "run-records");
  await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
  const p = panel(h);
  await expect(p.getByRole("list", { name: "Kaname に残った記録" }).getByRole("listitem")).toHaveText([
    "10:42記録仕事を始めました",
    "10:42読んだチケットの本文",
    "10:43読んだ問い合わせのメール（添付 1 件）",
    "10:45書いた返信の下書き 1 版",
    "10:45記録下書き 1 版を書きました。値引きの条件を確かめています",
  ]);
  await expect(p).toContainText("古い記録 52 件は Kaname で見られます");
  await expect(buttons(h)).toHaveText(["止める", "Kaname で開く"]);
  await h.setContext({ displayMode: "inline" });
  await stateIs(h, "run-running");
  await expect(buttons(h)).toHaveText(["止める", "記録を開く"]);
  expect(await links(h)).toEqual([]);
});

test("K1522-UI-019 主が全画面を出せない（availableDisplayModes に fullscreen なし＝view.canFullscreen 偽）かモバイル（幅 375・view.mobile）：ボタンの字は「Kaname で記録を開く」で ui/open-link（Kaname のチケット）を 1 回・広さの頼みは 0", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { modes: ["inline"] });
  await btn(h, "Kaname で記録を開く").click();
  await expect.poll(() => links(h)).toEqual([OPEN_URL]);
  expect(await modeRequests(h)).toEqual([]);
  const m = await open(page, ok(running()), { width: 375, platform: "mobile" });
  await btn(m, "Kaname で記録を開く").click();
  await expect.poll(() => links(m)).toEqual([OPEN_URL]);
  expect(await modeRequests(m)).toEqual([]);
});
