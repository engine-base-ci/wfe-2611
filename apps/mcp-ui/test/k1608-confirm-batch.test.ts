// K-1608「何件かをまとめて作る・直すの確かめのカード」の単体の試験：道具の答え（下書き・押した答え）→ カードの形（題・行・押す字・押した後）と、
//   できなかった行だけの送り直し（apps/mcp-ui/cards/confirm/confirm-batch.ts・confirm-shape.ts）。ブラウザ・口は使わない。材料は ./k1521-confirm.fixture.ts。
//   行 ID（K1608-UI-…）は 11_tickets/K-1608.md の表と 1 対 1。下絵は A 案（行は外せない・押せない行が在れば全部押せない）。
//   テストはチケットと一緒に先に書き、実装中は変えない。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { BATCH_TOOLS, MAX_ROWS, mergeResult, splitRows, type ConfirmRow } from "../cards/confirm/confirm-batch";
import { CONFIRM_TOOLS, pressCall, type ToolReply } from "../cards/confirm/confirm-shape";
import {
  EIGYO,
  EMPTY,
  KEIRI,
  KIND,
  LABELS,
  OPEN,
  SATO,
  SUB_CREATE,
  T121,
  T128,
  TANAKA,
  TOKEN,
  bad,
  createDraft,
  ok,
  view,
} from "./k1521-confirm.fixture";

const SUB_UPDATE = "直すと記録に「あなた（Claude から）」と変わった所が残ります";
const OPEN_LIST = { ...OPEN, path: "/tickets" };
const INVALID_WHY = "まだ作れません。題名と期限を会話で Claude に伝えるか、Kaname で開いて直してください";

const createItem = (row: number, title: string, over: Record<string, unknown> = {}) => ({
  row,
  scope_id: KEIRI,
  kind_id: KIND,
  title,
  assignee_member_id: SATO,
  due_on: "2026-12-11",
  ...over,
});
const TITLES = ["見積書を先方に送る", "契約書の下書きを作る", "キックオフの日程を決める"] as const;
const ITEMS3 = [
  createItem(1, TITLES[0]),
  createItem(2, TITLES[1], { assignee_member_id: TANAKA, due_on: "2026-12-15" }),
  createItem(3, TITLES[2], { scope_id: EIGYO, due_on: "2026-12-16" }),
];
const createsDraft = (
  items: readonly Record<string, unknown>[] = ITEMS3,
  over: Record<string, unknown> = {},
): ToolReply =>
  ok({
    draft: {
      tool: "create_tickets",
      input: { items },
      rows: items.map((i) => ({ row: i["row"], title: i["title"], can_apply: true })),
      labels: { ...LABELS, [EIGYO]: "営業" },
      can_apply: true,
      draft_token: TOKEN,
      ...over,
    },
  });
/** 作るの行（担当者・期限・グループ）。田中は名前の表に無いので「—」 */
const row = (n: number, title: string, metas: string[], state: ConfirmRow["state"] = null): ConfirmRow => ({
  row: n,
  title,
  metas,
  changes: [],
  more: null,
  state,
});
const ROWS3 = [
  row(1, TITLES[0], ["佐藤", "期限 12/11（金）", "経理"]),
  row(2, TITLES[1], ["—", "期限 12/15（火）", "経理"]),
  row(3, TITLES[2], ["佐藤", "期限 12/16（水）", "営業"]),
];

const UPDATE_ITEMS = [
  {
    row: 1,
    ticket_id: T128.id,
    due_on: "2026-12-18",
    priority: "high",
    stage_key: "doing",
    expected_due_on: "2026-12-11",
  },
  { row: 2, ticket_id: T121.id, title: "展示会の案内状を送る" },
];
const updatesDraft = (over: Record<string, unknown> = {}, second: Record<string, unknown> = {}): ToolReply =>
  ok({
    draft: {
      tool: "update_tickets",
      input: { items: UPDATE_ITEMS },
      rows: [
        {
          row: 1,
          ticket_id: T128.id,
          number: T128.number,
          title: T128.title,
          changes: [
            { field: "due_on", before: "2026-12-11", after: "2026-12-18" },
            { field: "priority", before: "mid", after: "high" },
            { field: "stage_key", before: "todo", after: "doing" },
          ],
          can_apply: true,
        },
        {
          row: 2,
          ticket_id: T121.id,
          number: T121.number,
          title: T121.title,
          changes: [{ field: "title", before: T121.title, after: "展示会の案内状を送る" }],
          can_apply: true,
          ...second,
        },
      ],
      labels: { mid: "中", high: "高", todo: "未着手", doing: "進行中" },
      can_apply: true,
      draft_token: TOKEN,
      ...over,
    },
  });

const made = (n: number, title: string) => ({
  row: n,
  id: `11111111-1111-4111-8111-0000000000${30 + n}`,
  number: `EG-${30 + n}`,
  title,
});
const result = (updated: unknown[], skipped: unknown[]): ToolReply => ok({ data: { updated, skipped } });
const SKIP2 = {
  row: 2,
  title: TITLES[1],
  status: 422,
  code: "VALIDATION_ERROR",
  reason: "期限は今日より後の日にしてください",
};
const PARTIAL = result([made(1, TITLES[0]), made(3, TITLES[2])], [SKIP2]);
const pressed = (reply: ToolReply) => ({ at: "pressed" as const, reply });

describe("K-1608 何件かの確かめのカード：下書き", () => {
  it("K1608-UI-001 まとめて作るの下書き：題「チケットを 3 件作る」・行（題名と担当者・期限・グループ。名前の無い id は「—」）・押す字「3 件を作る」・値の並びは無い。押す呼びは items と direct と合言葉", () => {
    const reply = createsDraft();
    expect(view({ tool: "create_tickets", reply })).toEqual({
      ...EMPTY,
      state: "draft",
      title: "チケットを 3 件作る",
      sub: SUB_CREATE,
      facts: [],
      rows: ROWS3,
      acts: [OPEN_LIST, { key: "press", label: "3 件を作る", variant: "primary", off: false }],
    });
    expect(pressCall("create_tickets", reply)).toEqual({
      name: "create_tickets",
      arguments: { items: ITEMS3, direct: true, draft_token: TOKEN },
    });
    // 器の道具の名前が無くても、下書きの tool で読める
    expect(view({ tool: null, reply }).title).toBe("チケットを 3 件作る");
    // 送っている間：行はそのまま・操作は押せない
    const sending = view({ tool: "create_tickets", reply, phase: { at: "sending" } });
    expect([sending.state, sending.busy, sending.rows]).toEqual(["sending", true, ROWS3]);
    expect(sending.acts.map((a) => [a.key, a.label, a.off])).toEqual([
      ["open", "Kaname で開く", true],
      ["press", "作っています…", true],
    ]);
  });

  it("K1608-UI-002 まとめて直すの下書き：題「チケットを 2 件直す」・行は「番号 題名」と前 → 後（欄名は日本語・日付は M/D（曜）・名前の表の名前）・1 行に 2 つまで（残りは「ほか 1 件」）・押す字「2 件を直す」", () => {
    const reply = updatesDraft();
    expect(view({ tool: "update_tickets", reply })).toEqual({
      ...EMPTY,
      state: "draft",
      title: "チケットを 2 件直す",
      sub: SUB_UPDATE,
      facts: [],
      rows: [
        {
          row: 1,
          title: `${T128.number} ${T128.title}`,
          metas: [],
          changes: [
            { label: "期限", before: "12/11（金）", after: "12/18（金）" },
            { label: "優先", before: "中", after: "高" },
          ],
          more: "ほか 1 件",
          state: null,
        },
        {
          row: 2,
          title: `${T121.number} ${T121.title}`,
          metas: [],
          changes: [{ label: "題名", before: T121.title, after: "展示会の案内状を送る" }],
          more: null,
          state: null,
        },
      ],
      acts: [OPEN_LIST, { key: "press", label: "2 件を直す", variant: "primary", off: false }],
    });
    expect(pressCall("update_tickets", reply)).toEqual({
      name: "update_tickets",
      arguments: { items: UPDATE_ITEMS, direct: true, draft_token: TOKEN },
    });
  });

  it("K1608-UI-003 6 行以上は初めの 5 行と「ほか n 件を見る」に分かれる（5 行までは分けない）。形の rows は全部の行を持つ", () => {
    expect(MAX_ROWS).toBe(5);
    const items = Array.from({ length: 7 }, (_, i) => createItem(i + 1, `行 ${i + 1}`));
    const v = view({ tool: "create_tickets", reply: createsDraft(items) });
    expect(v.title).toBe("チケットを 7 件作る");
    expect(v.rows?.map((r) => r.row)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const split = splitRows(v.rows ?? []);
    expect(split.shown.map((r) => r.row)).toEqual([1, 2, 3, 4, 5]);
    expect(split.rest.map((r) => r.row)).toEqual([6, 7]);
    expect(split.more).toBe("ほか 2 件を見る");
    const five = splitRows((v.rows ?? []).slice(0, 5));
    expect([five.shown.length, five.rest.length, five.more]).toEqual([5, 0, null]);
    // 残りが全部できた行なら、開く字に「（作りました）」を添える
    const done = (v.rows ?? []).map((r) => ({ ...r, state: { tone: "ok" as const, text: "作りました" } }));
    expect(splitRows(done).more).toBe("ほか 2 件を見る（作りました）");
  });

  it("K1608-UI-004 押せない行が在る（A 案）：その行に訳を出し、全部を押せなくする（理由は下書きの reason）。作るの行の題名が空・期限が過ぎた日も押す前に行に出して押せない", () => {
    const why = "直せない行が 1 件あります。その行を外すよう会話で Claude に伝えてください";
    const noEdit = "このチケットを直す権限がありません";
    const blocked = view({
      tool: "update_tickets",
      reply: updatesDraft({ can_apply: false, reason: why }, { can_apply: false, reason: noEdit }),
    });
    expect(blocked.state).toBe("draft");
    expect(blocked.why).toBe(why);
    expect(blocked.acts.map((a) => [a.key, a.off])).toEqual([
      ["open", false],
      ["press", true],
    ]);
    expect(blocked.rows?.map((r) => r.state)).toEqual([null, { tone: "bad", text: noEdit }]);
    const wrong = view({
      tool: "create_tickets",
      reply: createsDraft([
        createItem(1, "  "),
        createItem(2, "過ぎた期限", { due_on: "2026-12-05" }),
        createItem(3, "だいじょうぶ"),
      ]),
    });
    expect(wrong.why).toBe(INVALID_WHY);
    expect(wrong.acts.find((a) => a.key === "press")?.off).toBe(true);
    expect(wrong.rows?.map((r) => r.state)).toEqual([
      { tone: "bad", text: "題名が空です" },
      { tone: "bad", text: "期限が過ぎた日です" },
      null,
    ]);
    // 下書きを読めない断り（422）：行は入力の items から出す（名前は無いので期限だけ）・押せない
    const args = { items: [{ ...ITEMS3[0], row: undefined }] };
    const refusal = bad(422, "VALIDATION_ERROR", "入力を直してください");
    const refused = view({ tool: "create_tickets", args, reply: refusal });
    expect(refused.state).toBe("refused");
    expect(refused.rows).toEqual([row(1, TITLES[0], ["期限 12/11（金）"])]);
  });
});

describe("K-1608 何件かの確かめのカード：押した後", () => {
  it("K1608-UI-005 全部できた：札「3 件作りました」・行は「番号 題名」・記録の字・操作は開くだけ／一部だけ：札「2 件作りました・1 件はまだ」・できなかった行が上（訳つき）・「1 件をもう一度送る」・送る items はできなかった行だけ／1 本もできなかった：行ごとの訳ともう一度送る", () => {
    const reply = createsDraft();
    const all = result([made(1, TITLES[0]), made(2, TITLES[1]), made(3, TITLES[2])], []);
    expect(view({ tool: "create_tickets", reply, phase: pressed(all) })).toEqual({
      ...EMPTY,
      state: "done",
      title: "チケットを 3 件作る",
      sub: null,
      badge: { tone: "success", text: "3 件作りました" },
      facts: [],
      rows: ROWS3.map((r) => ({ ...r, title: `EG-${30 + r.row} ${r.title}` })),
      acts: [OPEN_LIST],
      sent: "記録：あなた（Claude から）が 3 件作った・12/06 10:42",
    });
    // 一部だけ
    expect(view({ tool: "create_tickets", reply, phase: pressed(PARTIAL) })).toEqual({
      ...EMPTY,
      state: "done",
      title: "チケットを 3 件作る",
      sub: null,
      badge: { tone: "warning", text: "2 件作りました・1 件はまだ" },
      facts: [],
      rows: [
        { ...ROWS3[1], state: { tone: "bad", text: "作れませんでした：期限は今日より後の日にしてください" } },
        { ...ROWS3[0], title: `EG-31 ${TITLES[0]}`, state: { tone: "ok", text: "作りました" } },
        { ...ROWS3[2], title: `EG-33 ${TITLES[2]}`, state: { tone: "ok", text: "作りました" } },
      ],
      acts: [OPEN_LIST, { key: "retry", label: "1 件をもう一度送る", variant: "primary", off: false }],
      note: "できた 2 件はもう一度作りません",
    });
    expect(pressCall("create_tickets", reply, PARTIAL)).toEqual({
      name: "create_tickets",
      arguments: { items: [ITEMS3[1]], direct: true, draft_token: TOKEN },
    });
    // 送り直した答えを前の答えに合わせる：できた行は前と今・できなかった行は今の分だけ
    const merged = mergeResult(PARTIAL, result([made(2, TITLES[1])], []));
    const after = view({ tool: "create_tickets", reply, phase: pressed(merged) });
    expect([after.state, after.badge, after.note]).toEqual(["done", { tone: "success", text: "3 件作りました" }, null]);
    expect(after.rows?.map((r) => [r.row, r.state])).toEqual([
      [1, null],
      [2, null],
      [3, null],
    ]);
    expect(after.acts).toEqual([OPEN_LIST]);
    // 控えから描き直した時（押した答えの控え）も同じ形
    const stored = view({
      tool: "create_tickets",
      reply,
      memory: { last: null, done: { reply: PARTIAL, at: "2026-12-06T01:42:00Z" } },
    });
    expect(stored.badge).toEqual({ tone: "warning", text: "2 件作りました・1 件はまだ" });
    expect(stored.acts.map((a) => a.key)).toEqual(["open", "retry"]);
    // 1 本もできなかった（isError 真・行ごとの訳つき）
    const noneOf = (skipped: unknown[]): ToolReply => ({
      isError: true,
      structuredContent: { status: 422, code: "VALIDATION_ERROR", data: { updated: [], skipped } },
      content: [{ type: "text", text: "1 件もできませんでした" }],
    });
    const none = noneOf([SKIP2, { ...SKIP2, row: 3 }]);
    const failed = view({ tool: "create_tickets", reply, phase: pressed(none) });
    expect([failed.state, failed.title, failed.badge, failed.sent]).toEqual([
      "send-error",
      "チケットを 3 件作る",
      null,
      null,
    ]);
    expect(failed.callout?.title).toBe("作れませんでした");
    expect(failed.rows?.map((r) => [r.row, r.state?.tone ?? null])).toEqual([
      [2, "bad"],
      [3, "bad"],
      [1, null],
    ]);
    expect(failed.acts).toEqual([
      OPEN_LIST,
      { key: "retry", label: "2 件をもう一度送る", variant: "primary", off: false },
    ]);
    // 送り直しが 1 本もできなくても、前にできた行は残る（一部だけできた形のまま）
    const still = mergeResult(PARTIAL, noneOf([SKIP2]));
    expect(still.isError).toBe(false);
    expect(view({ tool: "create_tickets", reply, phase: pressed(still) }).badge).toEqual({
      tone: "warning",
      text: "2 件作りました・1 件はまだ",
    });
    // 行の答えで無い断り（ログインが切れた）は合わせない
    const lost = bad(401, "UNAUTHORIZED", "つなぎが切れました");
    expect(mergeResult(PARTIAL, lost)).toBe(lost);
    expect(view({ tool: "create_tickets", reply, phase: pressed(lost) }).state).toBe("auth");
  });

  it("K1608-UI-007 まとめて直すの押した後：札「2 件直しました」・記録の字「2 件直した」・行は下書きの「番号 題名」と前 → 後のまま／一部だけは「直せませんでした：訳」と「もう一度直しません」", () => {
    const reply = updatesDraft();
    const done1 = { row: 1, id: T128.id, number: T128.number, title: T128.title };
    const done2 = { row: 2, id: T121.id, number: T121.number, title: "展示会の案内状を送る" };
    const both = result([done1, done2], []);
    const v = view({ tool: "update_tickets", reply, phase: pressed(both) });
    expect([v.state, v.title, v.badge, v.sent]).toEqual([
      "done",
      "チケットを 2 件直す",
      { tone: "success", text: "2 件直しました" },
      "記録：あなた（Claude から）が 2 件直した・12/06 10:42",
    ]);
    expect(v.rows?.map((r) => [r.title, r.changes.length, r.state])).toEqual([
      [`${T128.number} ${T128.title}`, 2, null],
      [`${T121.number} ${T121.title}`, 1, null],
    ]);
    const conflict = { row: 1, title: null, status: 409, code: "E-DUE-008", reason: "期限が先に変えられています" };
    const some = view({ tool: "update_tickets", reply, phase: pressed(result([done2], [conflict])) });
    expect(some.badge).toEqual({ tone: "warning", text: "1 件直しました・1 件はまだ" });
    expect(some.note).toBe("できた 1 件はもう一度直しません");
    expect(some.rows?.map((r) => [r.row, r.state])).toEqual([
      [1, { tone: "bad", text: "直せませんでした：期限が先に変えられています" }],
      [2, { tone: "ok", text: "直しました" }],
    ]);
    expect(some.acts[1]).toEqual({ key: "retry", label: "1 件をもう一度送る", variant: "primary", off: false });
  });
});

describe("K-1608 今ある確かめのカードは変わらない", () => {
  it("K1608-UI-006 何件かの道具は別の並び（2 つ）で、確かめの 14 個の並びには入れない。1 本の道具の形に rows は無い。読み込み中は題と棒だけ（行は出さない）", () => {
    expect(BATCH_TOOLS).toEqual(["create_tickets", "update_tickets"]);
    expect(CONFIRM_TOOLS).toHaveLength(14);
    for (const t of BATCH_TOOLS) expect(CONFIRM_TOOLS).not.toContain(t);
    const single = view({ tool: "create_ticket", reply: createDraft() });
    expect(single.state).toBe("draft");
    expect("rows" in single).toBe(false);
    const loading = view({ tool: "create_tickets", args: { items: ITEMS3.slice(0, 2) }, reply: null });
    expect([loading.state, loading.title, loading.skel, loading.rows]).toEqual([
      "loading",
      "チケットを 2 件作る",
      true,
      undefined,
    ]);
    expect(loading.acts.map((a) => [a.key, a.label, a.off])).toEqual([
      ["open", "Kaname で開く", true],
      ["press", "2 件を作る", true],
    ]);
  });
});
