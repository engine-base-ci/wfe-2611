// K-1519 カード「一覧」の読み（apps/mcp-ui/cards/list/model.ts）と、共通の読み分け（lib/outcome.ts）・Kaname の道（lib/links.ts）の試験。
//   DB なし・純粋な関数だけ。作る物は試験の本体で動的 import する（切る段ではまだ無い）。
//   見本の行は下絵 v105-claude-cards の顔ぶれ（物語の今日 2026-11-02）。行 ID は 11_tickets/K-1519.md の表と 1 対 1。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";

const model = () => import("../cards/list/model");
const outcome = () => import("../lib/outcome");
const links = () => import("../lib/links");

const TODAY = new Date(2026, 10, 2, 9, 0, 0);
const WEB = "https://kaname.example";

const STAGES: Record<string, { name: string; key: string | null; color_key: string }> = {
  todo: { name: "未着手", key: "todo", color_key: "gray" },
  doing: { name: "作業中", key: "doing", color_key: "indigo" },
  checking: { name: "確認中", key: "checking", color_key: "violet" },
  awaiting: { name: "承認待ち", key: "awaiting_approval", color_key: "orange" },
};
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
  due: string | null,
  overdue = false,
): Record<string, unknown> {
  const s = STAGES[stage]!;
  return {
    id: `t-${number}`,
    number,
    title,
    kind: { id: "k-task", name: "タスク" },
    stage: { id: `st-${stage}`, name: s.name, key: s.key, color_key: s.color_key },
    assignee: who === null ? null : { id: "m-takamoto", display_name: who },
    delegated_to_clone: false,
    due_on: due,
    overdue,
    updated_at: "2026-11-01T00:00:00.000Z",
    parent_ticket_id: null,
    depth: 0,
    scope: SCOPES[number.slice(0, 2)] ?? null,
  };
}

/** 下絵の 7 件（期限切れ 2・KR-044 は担当なし・JD-205 は期限なし） */
const SEVEN = [
  item("EG-128", "セイコー様へ 11月分の請求書を送る", "awaiting", "高本", "2026-11-01", true),
  item("JD-198", "京蟻 管理画面の表示崩れ（Safari）", "doing", "高本", "2026-10-31", true),
  item("EG-119", "問い合わせ（山田様）に一次返信する", "doing", "高本", "2026-11-04"),
  item("JD-201", "京蟻 予約の確認メールの文面を直す", "checking", "高本", "2026-11-06"),
  item("KR-044", "10月分の経費を締める", "todo", null, "2026-11-10"),
  item("EG-131", "展示会の出展の申し込み", "todo", "高本", "2026-11-15"),
  item("JD-205", "京蟻 2 月の改修の見積もり", "todo", "高本", null),
];

const ok = (data: unknown, meta: Record<string, unknown> = { next_cursor: null }) => ({
  content: [{ type: "text", text: "{}" }],
  structuredContent: { data, meta },
  _meta: { "kaname/web": WEB },
});

describe("K-1519 カード「一覧」の読み", () => {
  it("K1519-UNIT-001 失敗：outcomeOf は状態の数と code だけで読み分ける（字で読まない・401 が先）", async () => {
    const { outcomeOf, PLAN_CLOSED_CODE } = await outcome();
    expect(PLAN_CLOSED_CODE).toBe("MCP_PLAN_CLOSED");
    expect(outcomeOf(ok([]))).toBe("ok");
    expect(outcomeOf({ isError: true, structuredContent: { status: 401, code: "UNAUTHORIZED" } })).toBe("auth");
    expect(
      outcomeOf({ isError: true, structuredContent: { status: 403, code: "MCP_PLAN_CLOSED", group: "view" } }),
    ).toBe("plan");
    expect(outcomeOf({ isError: true, structuredContent: { status: 403, code: "FORBIDDEN" } })).toBe("forbidden");
    expect(outcomeOf({ isError: true, structuredContent: { status: 404, code: "NOT_FOUND" } })).toBe("notfound");
    expect(outcomeOf({ isError: true, structuredContent: { status: 500, code: "INTERNAL" } })).toBe("error");
    expect(
      outcomeOf({ isError: true, content: [{ type: "text", text: "いまのプランでは使えません（見る）" }] }),
      "structuredContent の無い断りは字が何でも error",
    ).toBe("error");
    expect(outcomeOf({ isError: true, structuredContent: { status: 401, code: "MCP_PLAN_CLOSED" } })).toBe("auth");
  });

  it("K1519-UNIT-002 守り：webBaseOf は http(s) の字だけを末尾の / を外して使い、kanameUrl は空の組を出さず並びのまま符号化する", async () => {
    const { webBaseOf, kanameUrl, WEB_META_KEY } = await links();
    expect(WEB_META_KEY).toBe("kaname/web");
    expect(webBaseOf({ _meta: { "kaname/web": "https://kaname.example/" } })).toBe("https://kaname.example");
    expect(webBaseOf({ _meta: { "kaname/web": "http://127.0.0.1:3000" } })).toBe("http://127.0.0.1:3000");
    expect(webBaseOf({ _meta: { "kaname/web": "javascript:alert(1)" } })).toBeNull();
    expect(webBaseOf({ _meta: { "kaname/web": "ftp://x" } })).toBeNull();
    expect(webBaseOf({ _meta: { "kaname/web": 5 } })).toBeNull();
    expect(webBaseOf({})).toBeNull();
    expect(webBaseOf(null)).toBeNull();
    expect(
      kanameUrl("https://k.example", "/tickets", [
        ["view", "mine"],
        ["q", undefined],
        ["x", ""],
        ["name", "請求"],
      ]),
    ).toBe("https://k.example/tickets?view=mine&name=%E8%AB%8B%E6%B1%82");
    expect(kanameUrl("https://k.example", "/login")).toBe("https://k.example/login");
    expect(kanameUrl("https://k.example", "/tickets", [["q", undefined]])).toBe("https://k.example/tickets");
  });

  it("K1519-UNIT-003 対象の状態：readList は 7 行を全部読み、会話の中は先頭 5 行・各行の字は決めた形", async () => {
    const { readList, INLINE_MAX } = await model();
    expect(INLINE_MAX).toBe(5);
    const r = readList(ok(SEVEN), {}, TODAY);
    expect(r.kind).toBe("rows");
    if (r.kind !== "rows") return;
    expect(r.all.map((x) => x.number)).toEqual(["EG-128", "JD-198", "EG-119", "JD-201", "KR-044", "EG-131", "JD-205"]);
    expect(r.rows.map((x) => x.number)).toEqual(["EG-128", "JD-198", "EG-119", "JD-201", "KR-044"]);
    expect(r.rows[0]).toEqual({
      id: "t-EG-128",
      number: "EG-128",
      title: "セイコー様へ 11月分の請求書を送る",
      stage: "承認待ち",
      color: "orange",
      who: "高本",
      due: "11/01 期限切れ",
      dueFull: "11/01 期限切れ",
      late: true,
    });
    expect(r.all[2]!.due).toBe("11/04 まで");
    expect(r.all[2]!.dueFull, "全画面の期限の列は日付だけ（「まで」を付けない・下絵 list-full）").toBe("11/04");
    expect(r.all[4]!.who).toBe("担当なし");
    expect(r.all[6]!.due).toBe("期限なし");
    expect(r.all[6]!.dueFull).toBe("期限なし");
    expect(r.all[6]!.late).toBe(false);
    expect(r.scopes).toEqual(["営業", "受託開発", "経理"]);
  });

  it("K1519-UNIT-004 時間：dueText は同じ年は MM/DD・違う年は YYYY/MM/DD・期限切れは口の overdue だけで決める", async () => {
    const { dueText } = await model();
    expect(dueText("2026-11-04", false, TODAY)).toEqual({ text: "11/04 まで", late: false });
    expect(dueText("2026-10-31", true, TODAY)).toEqual({ text: "10/31 期限切れ", late: true });
    expect(dueText("2027-01-10", false, TODAY)).toEqual({ text: "2027/01/10 まで", late: false });
    expect(dueText(null, true, TODAY)).toEqual({ text: "期限なし", late: false });
    expect(dueText("2026-11-04", false, new Date(2026, 10, 5, 9, 0, 0)), "今日と比べ直さない").toEqual({
      text: "11/04 まで",
      late: false,
    });
  });

  it("K1519-UNIT-005 入力：行の状態の色は答えの color_key だけで決まる（鍵・名前からは決めない・無い／知らない鍵は灰・前の名前は今の鍵に読む・K-1623）", async () => {
    const { readList } = await model();
    const colorOfRow = (stage: Record<string, unknown>): string | undefined => {
      const r = readList(ok([{ ...SEVEN[0]!, stage }]), {}, TODAY);
      return r.kind === "rows" ? r.rows[0]?.color : undefined;
    };
    expect(colorOfRow({ id: "s", key: "doing", name: "作業中", color_key: "pink" })).toBe("pink");
    expect(colorOfRow({ id: "s", key: null, name: "社内レビュー", color_key: "violet" })).toBe("violet");
    expect(colorOfRow({ id: "s", key: "done", name: "完了" }), "鍵・名前から色を決めない").toBe("gray");
    expect(colorOfRow({ id: "s", key: "done", name: "完了", color_key: null })).toBe("gray");
    expect(colorOfRow({ id: "s", key: "done", name: "完了", color_key: "ない色" })).toBe("gray");
    expect(colorOfRow({ id: "s", key: "done", name: "完了", color_key: "danger" })).toBe("red");
  });

  it("K1519-UNIT-006 入力：件数は見せる数と「ほかにもあります」・期限切れは counts.overdue を先に・全画面の「まだある」は next_cursor だけ", async () => {
    const { readList } = await model();
    const note = (data: unknown[], meta?: Record<string, unknown>) => {
      const r = readList(ok(data, meta), {}, TODAY);
      if (r.kind !== "rows") throw new Error(`rows でない：${r.kind}`);
      return { note: r.note, more: r.more, moreThanReturned: r.moreThanReturned };
    };
    const calm = SEVEN.slice(2, 5);
    expect(note(calm)).toEqual({ note: "3 件", more: false, moreThanReturned: false });
    expect(
      note(SEVEN),
      "7 行で next_cursor なし：会話の中は 5 行なので more・全画面は全部出すので moreThanReturned 偽",
    ).toEqual({
      note: "5 件を表示・ほかにもあります ・ 期限切れ 2 件",
      more: true,
      moreThanReturned: false,
    });
    expect(note(SEVEN.slice(2, 6), { next_cursor: "c1" })).toEqual({
      note: "4 件を表示・ほかにもあります",
      more: true,
      moreThanReturned: true,
    });
    expect(
      note(SEVEN, { next_cursor: null, counts: { overdue: 9, today: 0, assigned: 7, ai: 0, approve: 1 } }).note,
    ).toBe("5 件を表示・ほかにもあります ・ 期限切れ 9 件");
    expect(note(SEVEN.slice(0, 2)).note).toBe("2 件 ・ 期限切れ 2 件");
  });

  it("K1519-UNIT-007 入力：headOf の題と副題（条件 → グループの名前 3 つまで＋ほか・重ねない・名前どうしは「・」）／全画面の題と副題と表の名前", async () => {
    const { headOf, fullHeadOf, captionOf } = await model();
    expect(headOf({}, [])).toEqual({ title: "自分が担当のチケット", sub: "" });
    expect(headOf({ view: "mine" }, []).title).toBe("自分が担当のチケット");
    expect(headOf({ view: "all" }, []).title).toBe("チケット");
    expect(headOf({ done: "true" }, []).sub).toBe("終わった物");
    expect(
      headOf({ done: "false", overdue: "true", q: "請求" }, ["営業", "受託開発", "営業", "経理", "総務"]).sub,
    ).toBe("終わっていない物 ・ 期限切れ ・ 「請求」を含む ・ 営業・受託開発・経理・ほか");
    expect(headOf({ done: "false" }, ["営業", "受託開発", "経理"]).sub).toBe(
      "終わっていない物 ・ 営業・受託開発・経理",
    );
    expect(headOf({}, ["営業"]).sub).toBe("営業");
    expect(fullHeadOf({ done: "false" }, 7)).toEqual({ title: "チケット", sub: "自分が担当 ・ 終わっていない物 7 件" });
    expect(fullHeadOf({ view: "all", overdue: "true", q: "請求" }, 0).sub).toBe(
      "グループ全部 ・ 期限切れ ・ 「請求」を含む 0 件",
    );
    expect(fullHeadOf({}, 3).sub).toBe("自分が担当 3 件");
    expect(captionOf({ done: "false" })).toBe("自分が担当で終わっていないチケット");
    expect(captionOf({ view: "mine", done: "true" })).toBe("自分が担当で終わったチケット");
    expect(captionOf({})).toBe("自分が担当のチケット");
    expect(captionOf({ view: "all", done: "false", overdue: "true" })).toBe("終わっていないチケット");
    expect(captionOf({ view: "all" })).toBe("チケット");
  });

  it("K1519-UNIT-008 対象の状態：空の時の empty と nohit は isBare（view all で条件の欄が空）で分ける", async () => {
    const { isBare, readList } = await model();
    expect(isBare({ view: "all" })).toBe(true);
    expect(isBare({ view: "all", limit: 20, sort: "due_on", cursor: "abc" })).toBe(true);
    expect(isBare({ view: "all", done: "false" })).toBe(false);
    expect(isBare({})).toBe(false);
    expect(isBare({ view: "all", q: "" })).toBe(true);
    expect(isBare({ view: "all", kind_ids: [] })).toBe(true);
    expect(isBare({ view: "all", assignee_id: "m-1" })).toBe(false);
    expect(readList(ok([]), { view: "all" }, TODAY).kind).toBe("empty");
    expect(readList(ok([]), { view: "all", done: "false" }, TODAY).kind).toBe("nohit");
    expect(readList(ok([]), {}, TODAY).kind).toBe("nohit");
  });

  it("K1519-UNIT-009 失敗：壊れた答えは broken（黙って行を落とさない）", async () => {
    const { readList } = await model();
    expect(readList({}, {}, TODAY).kind).toBe("broken");
    expect(readList({ structuredContent: { data: {} } }, {}, TODAY).kind).toBe("broken");
    const noNumber = { ...SEVEN[0]!, number: undefined };
    expect(readList(ok([SEVEN[1], noNumber]), {}, TODAY).kind).toBe("broken");
    const stageText = { ...SEVEN[0]!, stage: "作業中" };
    expect(readList(ok([stageText]), {}, TODAY).kind).toBe("broken");
    const noTitle = { ...SEVEN[0]!, title: 3 };
    expect(readList(ok([noTitle]), {}, TODAY).kind).toBe("broken");
  });

  it("K1519-UNIT-010 入口：openUrlOf は /tickets に view と帯の欄だけを決めた並びで付ける", async () => {
    const { openUrlOf } = await model();
    expect(openUrlOf(WEB, { done: "false" })).toBe("https://kaname.example/tickets?view=mine&done=false");
    expect(
      openUrlOf(WEB, { view: "all", stage_id: "s1", q: "請求", overdue: "true", kind_ids: ["k1", "k2"], limit: 5 }),
    ).toBe("https://kaname.example/tickets?view=all&stage_id=s1&kind_ids=k1%2Ck2");
    expect(openUrlOf(WEB, { assignee_id: "m1", stage_id: "s2", view: "mine", cursor: "c" })).toBe(
      "https://kaname.example/tickets?view=mine&stage_id=s2&assignee_id=m1",
    );
  });

  it("K1519-UNIT-011 操作の揺れ：pickText は番号だけ・filterArgs は cursor を外し、期限切れは押すたびに付け外し", async () => {
    const { pickText, filterArgs } = await model();
    expect(pickText("EG-119")).toBe("EG-119 を確かめて");
    const base = { done: "false", cursor: "c" };
    expect(filterArgs(base, "mine")).toEqual({ done: "false", view: "mine" });
    expect(filterArgs(base, "all")).toEqual({ done: "false", view: "all" });
    const once = filterArgs(base, "overdue");
    expect(once).toEqual({ done: "false", overdue: "true" });
    expect(filterArgs(once, "overdue")).toEqual({ done: "false" });
    expect(base, "元の入力は替えない").toEqual({ done: "false", cursor: "c" });
  });
});
