// K-1522「Claude の中のカード：実行の進み」の試験（実 Chrome・切る段で書いた・実装より先に積む・作る段で変えない D-128.125）。
//   この本は行 020〜048（頼めない・失敗・ログイン・守り・揺れ・幅と明暗・記録の面の分かれ道・頭の字）。001〜019 は k1522-run-card.spec.ts
//   Claude の枠は K-1519 の作り物の Claude（./mcp-card-host の openCard・PM の決め P17 の改め・P19）。状態は根の data-card-state（下絵の id）で見る。
//   器に無い主の動き（open-link・全画面を断る・送りと道具の答えを止める）は k1522-run-kit の open の o.override で頁の側が器より先に受ける。
//   時計は Playwright の page.clock で進める（時間で待たない・D-191.16）。
import { test } from "@playwright/test";
import { CLAUDE_DARK, cardOverflowX } from "./mcp-card-host";
import {
  OPEN_URL,
  WEB,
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
  releaseMessage,
  releaseTool,
  stateIs,
  tools,
  val,
} from "./k1522-run-kit";
import {
  E401,
  E429,
  E503,
  EVENTS,
  ME,
  NUMBER,
  OTHER,
  PLAN,
  PROMPT,
  RUN_ID,
  STOP_TEXT,
  TICKET_ID,
  TITLE,
  XSS,
  at,
  done,
  ended,
  ok,
  othersRun,
  refused,
  running,
  stopOk,
  stopped,
  view,
} from "./k1522-run-fixture";

test.use({ timezoneId: "UTC" });

/** 写しの板を読む安全な元（localhost は安全な元・網に出ず route で作る） */
const CLIP_READER = "http://localhost/__k1522-clip";

// ---- 頼めない ----

test("K1522-UI-020 実施事項 0 件（can.why empty）：run-empty・札「頼めません」・値「実施事項」「確認項目」が「まだありません」・訳の字・「Claude に頼む」は disabled（aria-describedby が訳）で文 0・「Kaname で実施事項を書く」は ui/open-link", async ({
  page,
}) => {
  const h = await open(
    page,
    ok(
      view({
        todo: { total: 0, open: 0, items: [] },
        checks: { total: 0, items: [] },
        can: { start: false, why: "empty", stop: false },
      }),
    ),
  );
  const c = h.card;
  await stateIs(h, "run-empty");
  await expect(c).toContainText("頼めません");
  await expect(val(c, "実施事項")).toHaveText("まだありません");
  await expect(val(c, "確認項目")).toHaveText("まだありません");
  const why = c.getByText("実施事項が無いので、Claude に頼めません。Kaname で実施事項を書くと頼めます");
  await expect(why).toBeVisible();
  await expectOff(btn(h, "Claude に頼む"));
  const whyId = await why.evaluate((el) => el.closest("[id]")?.id ?? "");
  expect(whyId).not.toBe("");
  await expect(btn(h, "Claude に頼む")).toHaveAttribute("aria-describedby", whyId);
  await btn(h, "Kaname で実施事項を書く").click();
  await expect.poll(() => links(h)).toEqual([OPEN_URL]);
  expect(await messages(h)).toEqual([]);
});

test("K1522-UI-021 閲覧のみ（can.why role）：run-off-role・訳「このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。担当者の高本さんに頼んでください」・頼むは disabled・値は 3 つ。担当者が居なければ訳の後半は「書ける人に頼んでください」", async ({
  page,
}) => {
  const h = await open(page, ok(view({ can: { start: false, why: "role", stop: false } })));
  const c = h.card;
  await stateIs(h, "run-off-role");
  await expect(c).toContainText("頼めません");
  await expect(c).toContainText(
    "このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。担当者の高本さんに頼んでください",
  );
  await expectOff(btn(h, "Claude に頼む"));
  await expect(c.locator("dt")).toHaveCount(3);
  await expect(buttons(h)).toHaveText(["Claude に頼む", "Kaname で開く"]);
  await h.sendToolResult(
    ok(
      view({
        ticket: { id: TICKET_ID, number: NUMBER, title: TITLE, stage: "doing", assignee: null },
        can: { start: false, why: "role", stop: false },
      }),
    ),
  );
  await expect(c).toContainText("このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。書ける人に頼んでください");
});

test("K1522-UI-022 PC の AI が走っている（can.why busy・busy.agent pc・run null）：run-off-busy・訳「高本のAI（PC）がこのチケットで作っています。終わるか止めてから頼めます」・頼むは disabled。busy.agent claude で run null は K-1532 では来ない形なので run-error-read", async ({
  page,
}) => {
  const h = await open(
    page,
    ok(view({ busy: { run_id: RUN_ID, agent: "pc", by: ME }, can: { start: false, why: "busy", stop: false } })),
  );
  const c = h.card;
  await stateIs(h, "run-off-busy");
  await expect(c).toContainText("高本のAI（PC）がこのチケットで作っています。終わるか止めてから頼めます");
  await expectOff(btn(h, "Claude に頼む"));
  await h.sendToolResult(
    ok(view({ busy: { run_id: RUN_ID, agent: "claude", by: OTHER }, can: { start: false, why: "busy", stop: false } })),
  );
  await stateIs(h, "run-error-read");
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
});

test("K1522-UI-023 段で頼めない（can.why stage・run null・完了の段）：run-off-busy の形・訳「いまの段では Claude に頼めません。作る前・作っている・止めているチケットで頼めます」・頼むは disabled", async ({
  page,
}) => {
  const h = await open(
    page,
    ok(
      view({
        ticket: { id: TICKET_ID, number: NUMBER, title: TITLE, stage: "done", assignee: ME },
        can: { start: false, why: "stage", stop: false },
      }),
    ),
  );
  await stateIs(h, "run-off-busy");
  await expect(h.card).toContainText(
    "いまの段では Claude に頼めません。作る前・作っている・止めているチケットで頼めます",
  );
  await expectOff(btn(h, "Claude に頼む"));
});

test("K1522-UI-024 プランで「実行」のまとまりが閉じている（run_get が 403・code MCP_PLAN_CLOSED・outcomeOf が plan）：run-off-plan・題「Claude に頼めません」・値なし・訳・頼むは disabled・「Kaname で開く」は入力の ticket_id の頁。進んでいる間の読み直しで閉じても同じ形になり、読み直しは止まる", async ({
  page,
}) => {
  const h = await open(page, PLAN);
  const c = h.card;
  await stateIs(h, "run-off-plan");
  await expect(c.getByRole("heading", { name: "Claude に頼めません" })).toBeVisible();
  await expect(c).toContainText(
    "いまのプランでは Claude に頼めません。ワークスペースの管理者がプランを変えると使えます",
  );
  await expect(c.locator("dt")).toHaveCount(0);
  await expectOff(btn(h, "Claude に頼む"));
  await btn(h, "Kaname で開く").click();
  await expect.poll(() => links(h)).toEqual([OPEN_URL]);
  const r = await open(page, ok(running()), { calls: { run_get: [PLAN] } });
  await stateIs(r, "run-running");
  await page.clock.runFor(10_000);
  await stateIs(r, "run-off-plan");
  await page.clock.runFor(60_000);
  expect(await tools(r)).toHaveLength(1);
});

// ---- 失敗・ログイン ----

test("K1522-UI-025 読み直しが失敗（503・主の呼び出しが落ちる＝HOST_CALL_FAILED）：run-error-read・知らせ「読み込めませんでした。通信を確かめて、もう一度読んでください」・ボタン「もう一度読む」「Kaname で開く」・読み直しは止まる。「もう一度読む」で run_get 1 回・答えの状態を出す", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { calls: { run_get: [E503, ok(running())] } });
  const c = h.card;
  await page.clock.runFor(10_000);
  await stateIs(h, "run-error-read");
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
  await expect(buttons(h)).toHaveText(["もう一度読む", "Kaname で開く"]);
  await page.clock.runFor(60_000);
  expect(await tools(h)).toHaveLength(1);
  await btn(h, "もう一度読む").click();
  await stateIs(h, "run-running");
  expect(await tools(h)).toHaveLength(2);
  await page.clock.runFor(10_000);
  await stateIs(h, "run-error-read");
  await expect(c.getByRole("alert")).toHaveText("読み込めませんでした。通信を確かめて、もう一度読んでください");
});

test("K1522-UI-026 「Claude に頼む」を Claude の側が断った（ui/message が isError）：run-error-send・札「まだ頼んでいません」・値「会話に送る文」・知らせ（warn）・ボタン「文を写す」「Kaname で開く」。文を写すで写しの板に決めた文・「写しました」・Kaname の道具は 0", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const h = await open(page, ok(view()), { message: { isError: true } });
  const c = h.card;
  await btn(h, "Claude に頼む").click();
  await stateIs(h, "run-error-send");
  await expect(c).toContainText("会話に送れませんでした。文を写して、会話の欄に貼って送ってください");
  await expect(c).toContainText("まだ頼んでいません");
  await expect(val(c, "会話に送る文")).toHaveText(PROMPT);
  await expect(buttons(h)).toHaveText(["文を写す", "Kaname で開く"]);
  await btn(h, "文を写す").click();
  await expect(c.getByRole("status")).toHaveText("写しました");
  // 主の頁（http://mcp-card.test）と sandbox の iframe は安全な元でなく navigator.clipboard が無い。
  // 同じ文脈（写しの板は文脈で 1 つ）の安全な元（http://localhost・作り物の頁）で読む
  const reader = await context.newPage();
  await reader.route(CLIP_READER, (r) =>
    r.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html><title>写しを読む</title>" }),
  );
  await reader.goto(CLIP_READER);
  await reader.bringToFront();
  expect(await reader.evaluate(() => navigator.clipboard.readText())).toBe(PROMPT);
  await reader.close();
  expect(await tools(h)).toEqual([]);
});

test("K1522-UI-027 ログインが切れた（道具の答えが 401・outcomeOf が auth）：run-auth・題「Kaname へのログインが切れました」・字「もう一度ログインすると、続きから使えます」・ボタンは「Kaname にログインする」1 つで ui/open-link（Kaname のログインの頁）", async ({
  page,
}) => {
  const h = await open(page, E401);
  const c = h.card;
  await stateIs(h, "run-auth");
  await expect(c.getByRole("heading", { name: "Kaname へのログインが切れました" })).toBeVisible();
  await expect(c).toContainText("もう一度ログインすると、続きから使えます");
  await expect(buttons(h)).toHaveText(["Kaname にログインする"]);
  await btn(h, "Kaname にログインする").click();
  await expect.poll(() => links(h)).toEqual([`${WEB}/login`]);
});

test("K1522-UI-028 二度押し：答えを待つ間は押した操作が disabled・カードの根が aria-busy。「Claude に頼む」の二度押しは文 1 回・「止める」の確かめの二度押しは run_stop 1 回", async ({
  page,
}) => {
  const h = await open(page, ok(view()), { override: { holdMessage: true } });
  const c = h.card;
  await btn(h, "Claude に頼む").dblclick();
  await expectOff(btn(h, "Claude に頼む"));
  await expect(c).toHaveAttribute("aria-busy", "true");
  await releaseMessage(h);
  await stateIs(h, "run-sent");
  await expect.poll(() => messages(h)).toEqual([PROMPT]);
  const s = await open(page, ok(running()), {
    calls: { run_get: [ok(stopped())] },
    override: { holdTools: ["run_stop"] },
  });
  await btn(s, "止める").click();
  await btn(s, "止める").dblclick();
  await expectOff(btn(s, "止める"));
  await expect(s.card).toHaveAttribute("aria-busy", "true");
  await releaseTool(s, "run_stop", 0, stopOk());
  await stateIs(s, "run-stopped");
  expect((await tools(s)).filter((x) => x.name === "run_stop")).toHaveLength(1);
});

// ---- 守り・揺れ ----

test("K1522-UI-029 AI と利用者の字に HTML（題・Claude の問い・最後の記録・記録の面の並び・頼んだ人の名前の訳・止まった訳）：字のまま出し、img・script を作らない・送る文には題をそのまま入れる", async ({
  page,
}) => {
  const h = await open(
    page,
    ok(view({ ticket: { id: TICKET_ID, number: NUMBER, title: XSS, stage: "doing", assignee: ME } })),
  );
  const c = h.card;
  await expect(c.getByRole("heading", { name: XSS })).toBeVisible();
  await btn(h, "Claude に頼む").click();
  expect(await messages(h)).toEqual([
    `${NUMBER}「${XSS}」の実施事項を、Kaname の道具で進めてください。終わったら確認項目で確かめ、成果物と記録を Kaname に残して、承認を待ってください。`,
  ]);
  const evs = [{ at: at("10:45"), kind: "note" as const, text: XSS }];
  await h.sendToolResult(ok(running({ status: "asking", asking: XSS, events: evs, events_total: 1 })));
  await expect(val(c, "Claude の問い")).toContainText(XSS);
  await h.sendToolResult(ok(running({ events: evs, events_total: 1 })));
  await expect(val(c, "最後の記録")).toHaveText(`10:45記録：${XSS}`);
  await btn(h, "記録を開く").click();
  await stateIs(h, "run-records");
  await expect(panel(h).getByRole("listitem")).toHaveText([`10:45記録${XSS}`]);
  await h.setContext({ displayMode: "inline" });
  await h.sendToolResult(ok(othersRun({ by: { id: OTHER.id, name: XSS } })));
  await expect(c).toContainText(`止められるのは頼んだ${XSS}さんとワークスペースの管理者だけです`);
  await h.sendToolResult(ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: XSS })));
  await expect(c.getByRole("alert")).toHaveText(XSS);
  await expect(h.frame.locator("img")).toHaveCount(0);
  expect(await h.frame.locator("body").evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test("K1522-UI-030 とても長い字（題 200 字・問い 500 字・記録 500 字・止まった訳 500 字）と空白だけの記録：幅 375 でカードの文書の横溢れ 0・カードの中に縦の巻き取りなし・空白だけの字は「（字がありません）」", async ({
  page,
}) => {
  const long = "長".repeat(500);
  const h = await open(
    page,
    ok(view({ ticket: { id: TICKET_ID, number: NUMBER, title: "題".repeat(200), stage: "doing", assignee: ME } })),
    { width: 375 },
  );
  const c = h.card;
  await h.sendToolResult(
    ok(running({ status: "asking", asking: long, events: [{ at: at("10:45"), kind: "note", text: long }] })),
  );
  await expect(val(c, "Claude の問い")).toContainText(long);
  expect(await cardOverflowX(h.frame)).toBe(0);
  expect(await c.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await h.sendToolResult(ok(running({ events: [{ at: at("10:45"), kind: "note", text: " 　\n" }] })));
  await expect(val(c, "最後の記録")).toHaveText("10:45記録：（字がありません）");
  await h.sendToolResult(ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: long })));
  await stateIs(h, "run-failed");
  expect(await cardOverflowX(h.frame)).toBe(0);
});

test("K1522-UI-031 想定外の答え（data が無い・run.status が知らない字・structuredContent が無い字だけの答え・todo が null）：落ちずに run-error-read「読み込めませんでした…」・もう一度読むで run_get", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const h = await open(
    page,
    { content: [{ type: "text", text: "{}" }], structuredContent: { nope: 1 } },
    {
      calls: { run_get: [ok(running())] },
    },
  );
  const c = h.card;
  const broken = "読み込めませんでした。通信を確かめて、もう一度読んでください";
  await stateIs(h, "run-error-read");
  await expect(c.getByRole("alert")).toHaveText(broken);
  await h.sendToolResult(ok(running({ status: "paused" })));
  await expect(c.getByRole("alert")).toHaveText(broken);
  await h.sendToolResult({ content: [{ type: "text", text: "EG-119 を読みました" }] });
  await expect(c.getByRole("alert")).toHaveText(broken);
  await btn(h, "もう一度読む").click();
  await stateIs(h, "run-running");
  await h.sendToolResult(ok({ ...view(), todo: null }));
  await stateIs(h, "run-error-read");
  expect(errs).toEqual([]);
});

test("K1522-UI-032 答えの順の揺れ：遅れて届いた古い読み直しの答え（進んでいる）は、後から出した読み直しの答え（承認待ち）を上書きしない・同じ答えが 2 回届いても形は同じ", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { override: { holdTools: ["run_get"] } });
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await tools(h)).length).toBe(1);
  await page.clock.runFor(10_000);
  await expect.poll(async () => (await tools(h)).length).toBe(2);
  await releaseTool(h, "run_get", 1, ok(done()));
  await stateIs(h, "run-done");
  await releaseTool(h, "run_get", 0, ok(running()));
  await expect(h.card).toContainText("承認待ち");
  await stateIs(h, "run-done");
  await h.sendToolResult(ok(done()));
  await h.sendToolResult(ok(done()));
  await expect(h.card.locator("dt")).toHaveCount(4);
  await expect(buttons(h)).toHaveText(["Kaname で承認する", "記録を開く"]);
});

test("K1522-UI-033 入口の違い：Claude が run_start・run_progress・run_result を呼んだ答え（どれも { data: ClaudeRunView }）でも同じカードが同じ形で出る", async ({
  page,
}) => {
  const h = await open(page, null);
  const c = h.card;
  // カードがつながる（useCard の connect）前に送った答えは失われるので、つないだ知らせを待ってから送る
  await h.waitCalls("ui/notifications/initialized", 1);
  await h.sendToolResult(ok(running({ events_total: 1, events: [EVENTS[0]!] })));
  await expect(val(c, "Kaname の記録")).toHaveText("1 件（あなたの名前・Claude から）");
  await h.sendToolResult(ok(running()));
  await expect(val(c, "Kaname の記録")).toHaveText("5 件（あなたの名前・Claude から）");
  await h.sendToolResult(ok(done()));
  await stateIs(h, "run-done");
});

test("K1522-UI-034 時刻と経過は日本の時刻（台の時間帯 UTC でも 10:42）：1 分未満は「10:42 から 1 分未満」・60 分以上は「10:42 から 1 時間 5 分」", async ({
  page,
}) => {
  const a = await open(page, ok(running({ started_at: at("10:42") })), { now: "10:42:30" });
  await expect(val(a.card, "経過")).toHaveText("10:42 から 1 分未満");
  const b = await open(page, ok(running({ started_at: at("10:42") })), { now: "11:47" });
  await expect(val(b.card, "経過")).toHaveText("10:42 から 1 時間 5 分");
});

test("K1522-UI-035 読み直しは送った後・進んでいる・聞いている間だけ（10 秒ごと）：承認待ち・止めた・止まった・始める前・頼めないでは 60 秒進めても run_get 0／聞いている間は 30 秒で 3 回", async ({
  page,
}) => {
  for (const v of [
    ok(done()),
    ok(stopped()),
    ok(ended({ status: "failed", finished_at: at("10:55"), stopped_reason: "止まりました" })),
    ok(view()),
    ok(view({ can: { start: false, why: "role", stop: false } })),
  ]) {
    const h = await open(page, v);
    await expect(buttons(h).first()).toBeVisible();
    await page.clock.runFor(60_000);
    expect(await tools(h)).toEqual([]);
  }
  const asking = ok(running({ status: "asking", asking: "問い" }));
  const h = await open(page, asking, { calls: { run_get: [asking, asking, asking] } });
  await stateIs(h, "run-asking");
  await page.clock.runFor(30_000);
  await expect.poll(async () => (await tools(h)).length).toBe(3);
  await stateIs(h, "run-asking");
});

test("K1522-UI-036 幅 375・768・1440 と明るい・暗い：どの状態もカードの文書の横溢れ 0・カードの中に縦の巻き取りなし・操作 2 つまで・値 5 つまで・ボタンの高さ 24px 以上", async ({
  page,
}) => {
  const states = [
    ok(view()),
    ok(running()),
    ok(running({ status: "asking", asking: "値引きの条件は 5% で書いてよいですか" })),
    ok(done()),
    ok(stopped()),
    ok(view({ todo: { total: 0, open: 0, items: [] }, can: { start: false, why: "empty", stop: false } })),
    PLAN,
    E401,
  ];
  for (const width of [375, 768, 1440]) {
    for (const theme of ["light", "dark"] as const) {
      await page.setViewportSize({ width: width + 40, height: 900 });
      const h = await open(page, null, { width, theme });
      // カードがつながる（useCard の connect）前に送った答えは失われるので、つないだ知らせを待ってから送る
      await h.waitCalls("ui/notifications/initialized", 1);
      for (const s of states) {
        await h.sendToolResult(s);
        await expect(buttons(h).first()).toBeVisible();
        expect(await cardOverflowX(h.frame), `${width} ${theme}`).toBe(0);
        expect(await h.card.evaluate((el) => el.scrollWidth - el.clientWidth), `${width} ${theme} カードの根`).toBe(0);
        expect(await h.card.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
        expect(await buttons(h).count()).toBeLessThanOrEqual(2);
        expect(await h.card.locator("dt").count()).toBeLessThanOrEqual(5);
        for (const hgt of await buttons(h).evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect().height)))
          expect(hgt).toBeGreaterThanOrEqual(24);
      }
    }
  }
});

test("K1522-UI-037 Claude の色：カードの地と字は主が渡す Claude の CSS 変数（--color-background-primary・--color-text-primary）の値。host-context-changed で暗いに替わる", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { theme: "light" });
  const look = () =>
    h.card.evaluate((el) => {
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
  await stateIs(h, "run-running");
  const light = await look();
  expect(light.bg).toBe(light.wantBg);
  expect(light.fg).toBe(light.wantFg);
  await h.setContext({ theme: "dark", styles: { variables: { ...CLAUDE_DARK } } });
  await expect.poll(async () => (await look()).bg).not.toBe(light.bg);
  const dark = await look();
  expect(dark.bg).toBe(dark.wantBg);
  expect(dark.fg).toBe(dark.wantFg);
});

test("K1522-UI-038 カードの中に Kaname の印・ロゴを描かない（D-191.10）：img 0・印の要素 0・aria-hidden でない svg 0・title か aria-label に Kaname を持つ svg 0（字は「Kaname で開く」などのボタンだけ）", async ({
  page,
}) => {
  const h = await open(page, ok(running()));
  const c = h.card;
  await stateIs(h, "run-running");
  await expect(c.locator("img")).toHaveCount(0);
  await expect(c.locator("[data-brand], .k-brand, [aria-label='Kaname']")).toHaveCount(0);
  await expect(c.locator("svg:not([aria-hidden='true'])")).toHaveCount(0);
  await expect(c.locator("svg title", { hasText: "Kaname" })).toHaveCount(0);
  await expect(c.locator("svg[aria-label*='Kaname']")).toHaveCount(0);
});

test("K1522-UI-039 人が確かめる：19 の状態（run-loading〜run-auth）を幅 375・1440 と明るい・暗いで、正の絵（下絵 v105-claude-cards の写し・回 47593910876）と同じ形か見比べる（頼めない時のカード全体の灰を含む。機械は状態ごとの字・ボタンの並び・値の数だけを見る）", async () => {
  test.skip(true, "人が確かめる：段 v1.0.5 の人の確認の表で代表が見る（用事「AI に任せて、確かめて、終える」）");
});

test("K1522-UI-040 「Kaname で開く」を主が断った（ui/open-link が誤り）：知らせ「Kaname を開けませんでした。もう一度押してください」・カードの形はそのまま・道具は呼ばない", async ({
  page,
}) => {
  const h = await open(page, ok(view()), { override: { refuseLink: true } });
  await btn(h, "Kaname で開く").click();
  await expect(h.card).toContainText("Kaname を開けませんでした。もう一度押してください");
  await stateIs(h, "run-before");
  await expect(buttons(h)).toHaveText(["Claude に頼む", "Kaname で開く"]);
  await expect.poll(() => links(h)).toEqual([OPEN_URL]);
  expect(await tools(h)).toEqual([]);
});

test("K1522-UI-041 カードが呼ぶ道具は run_get と run_stop だけ（run_start・run_progress・run_result は Claude だけが呼ぶ）：頼む・読み直す・記録を開く・止める・頼み直すを一回りしても呼んだ名前はこの 2 つ", async ({
  page,
}) => {
  const h = await open(page, ok(view()), {
    calls: { run_get: [ok(running()), ok(stopped())], run_stop: [stopOk()] },
  });
  await btn(h, "Claude に頼む").click();
  await page.clock.runFor(10_000);
  await stateIs(h, "run-running");
  await btn(h, "記録を開く").click();
  await stateIs(h, "run-records");
  await h.setContext({ displayMode: "inline" });
  await stateIs(h, "run-running");
  await btn(h, "止める").click();
  await btn(h, "止める").click();
  await stateIs(h, "run-stopped");
  await btn(h, "もう一度頼む").click();
  await stateIs(h, "run-sent");
  expect([...new Set((await tools(h)).map((x) => x.name))].sort()).toEqual(["run_get", "run_stop"]);
});

test("K1522-UI-042 読み込みが多すぎる（run_get が 429）：知らせは答えの正本の文「読み込みが多すぎます。1 分ほど待ってから、もう一度ためしてください」・読み直しは止まる・「もう一度読む」で戻る", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { calls: { run_get: [E429, ok(running())] } });
  const c = h.card;
  await page.clock.runFor(10_000);
  await stateIs(h, "run-error-read");
  await expect(c.getByRole("alert")).toHaveText("読み込みが多すぎます。1 分ほど待ってから、もう一度ためしてください");
  await page.clock.runFor(60_000);
  expect(await tools(h)).toHaveLength(1);
  await btn(h, "もう一度読む").click();
  await stateIs(h, "run-running");
});

test("K1522-UI-043 知らない断り（403 FORBIDDEN・404 E-PAGE-001）の読み：404 は「このチケットは見られません（消されたか、見る権限がありません）」・ほかは答えの字を知らせに出す・ボタン「もう一度読む」「Kaname で開く」", async ({
  page,
}) => {
  const h = await open(page, refused(404, "E-PAGE-001", "ページが見つかりません"));
  const c = h.card;
  await stateIs(h, "run-error-read");
  await expect(c.getByRole("alert")).toHaveText("このチケットは見られません（消されたか、見る権限がありません）");
  await expect(buttons(h)).toHaveText(["もう一度読む", "Kaname で開く"]);
  await h.sendToolResult(refused(403, "FORBIDDEN", "この操作の権限がありません"));
  await expect(c.getByRole("alert")).toHaveText("この操作の権限がありません");
});

// ---- 終わった実行 × 頼めない・記録の面の分かれ道・頭の字・Kaname の元 ----

test("K1522-UI-044 止めた・止まった後に頼めない（can.start 偽）：状態は run-stopped／run-failed のまま、「もう一度頼む」は disabled で aria-describedby が訳（閲覧のみ・PC の AI が作っている・段）の字の要素の id・押しても文 0", async ({
  page,
}) => {
  const cases = [
    {
      v: stopped({}, { start: false, why: "role", stop: false }),
      state: "run-stopped",
      why: "このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。担当者の高本さんに頼んでください",
    },
    {
      v: {
        ...stopped({}, { start: false, why: "busy", stop: false }),
        busy: { run_id: "pc-run", agent: "pc" as const, by: OTHER },
      },
      state: "run-stopped",
      why: "佐藤のAI（PC）がこのチケットで作っています。終わるか止めてから頼めます",
    },
    {
      v: ended(
        { status: "failed", finished_at: at("10:55"), stopped_reason: "止まりました" },
        { start: false, why: "stage", stop: false },
      ),
      state: "run-failed",
      why: "いまの段では Claude に頼めません。作る前・作っている・止めているチケットで頼めます",
    },
  ];
  for (const k of cases) {
    const h = await open(page, ok(k.v));
    await stateIs(h, k.state);
    const why = h.card.getByText(k.why);
    await expect(why).toBeVisible();
    const again = btn(h, "もう一度頼む");
    await expectOff(again);
    const whyId = await why.evaluate((el) => el.closest("[id]")?.id ?? "");
    expect(whyId).not.toBe("");
    await expect(again).toHaveAttribute("aria-describedby", whyId);
    await expect(btn(h, "記録を開く")).toBeEnabled();
    expect(await messages(h)).toEqual([]);
  }
});

test("K1522-UI-045 記録の面の「止める」：面の中で同じ確かめ（知らせ role=alert・「やめる」「止める」）→「止める」で run_stop → 文 → run_get の順・面は記録のまま新しい答えで描き、止めた後の面のボタンは「Kaname で開く」だけ", async ({
  page,
}) => {
  const h = await open(page, ok(running()), { calls: { run_stop: [stopOk()], run_get: [ok(stopped())] } });
  await btn(h, "記録を開く").click();
  await stateIs(h, "run-records");
  await btn(h, "止める").click();
  await expect(h.card.getByRole("alert")).toHaveText(
    "止めると Kaname に止めた印が付き、Claude はこのチケットに書けなくなります。この会話にも「止めて」を送ります。途中までの記録と書いた物は残ります",
  );
  await expect(buttons(h)).toHaveText(["やめる", "止める"]);
  expect(await tools(h)).toEqual([]);
  await btn(h, "止める").click();
  await expect.poll(() => order(h)).toEqual(["call:run_stop", "message", "call:run_get"]);
  expect(await messages(h)).toEqual([STOP_TEXT]);
  await stateIs(h, "run-records");
  await expect(panel(h).getByRole("listitem")).toHaveCount(6);
  await expect(buttons(h)).toHaveText(["Kaname で開く"]);
});

test("K1522-UI-046 止められない時の記録の面は「Kaname で開く」だけ（ほかの人の実行・承認待ち）。主が全画面を断った時（request-display-mode が誤り・または誤りでなく { mode: inline } を返して全画面にしない）は面に替えず、ボタンの字が「Kaname で記録を開く」になり次に押すと ui/open-link（広さの頼みは 1 回だけ）", async ({
  page,
}) => {
  for (const v of [othersRun(), done()]) {
    const h = await open(page, ok(v));
    await btn(h, "記録を開く").click();
    await stateIs(h, "run-records");
    await expect(buttons(h)).toHaveText(["Kaname で開く"]);
  }
  for (const refuseMode of ["error", "keep"] as const) {
    const r = await open(page, ok(running()), { override: { refuseMode } });
    await btn(r, "記録を開く").click();
    await expect.poll(() => modeRequests(r)).toEqual(["fullscreen"]);
    await stateIs(r, "run-running");
    await btn(r, "Kaname で記録を開く").click();
    await expect.poll(() => links(r)).toEqual([OPEN_URL]);
    expect(await modeRequests(r)).toEqual(["fullscreen"]);
  }
});

test("K1522-UI-047 頭の字：題は ticket.title・副題は「{number} ・ 担当 {名前}」、担当が居なければ「{number}」だけ（「担当」の字を出さない）", async ({
  page,
}) => {
  const h = await open(
    page,
    ok(view({ ticket: { id: TICKET_ID, number: NUMBER, title: TITLE, stage: "doing", assignee: null } })),
  );
  await stateIs(h, "run-before");
  await expect(h.card.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(h.card.locator("header.ccc-head p.ccc-sub")).toHaveText(NUMBER);
  await expect(h.card.locator("header.ccc-head")).not.toContainText("担当");
});

test("K1522-UI-048 道具の答えに Kaname の元（_meta['kaname/web']）が無い：「Kaname で開く」は disabled で訳「Kaname の場所を受け取れませんでした。会話でもう一度頼んでください。」・「Claude に頼む」は押せる・open-link 0", async ({
  page,
}) => {
  const h = await open(page, ok(view(), null));
  await stateIs(h, "run-before");
  await expect(h.card).toContainText("Kaname の場所を受け取れませんでした。会話でもう一度頼んでください。");
  await expectOff(btn(h, "Kaname で開く"));
  await expect(btn(h, "Claude に頼む")).toBeEnabled();
  expect(await links(h)).toEqual([]);
});
