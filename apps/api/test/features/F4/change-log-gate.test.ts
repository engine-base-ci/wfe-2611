// K-1467「チケットの更新の行の漏れを機械で止める（関門の検査）」の単体の試験（本物の DB の形を読む・行は書かない）。
//   行 ID（K1467-GT-…）は 11_tickets/K-1467.md の行の表に 1 対 1。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 見ること：
//   ① tickets の列は全部、次のどれか 1 つに入る。入らない列（新しく足した列）は赤＝足した葉が受け持ちを決めるまで通さない
//      引き金（K-1463〜K-1465 の tickets_change_* が見る列。pg_trigger から読む・手で書かない）／自分で行を書く口（EXPLICIT）／履歴にしない（NOT_HISTORY・訳つき）
//   ② 自分で行を書く列は、その列を update する関数のどれかが更新の行（kind change）か app.ticket_change_log を書く
//   ③ 履歴にしない列のうち「作った後に変えない」物は、作った後に update する関数が DB に 1 つも無い
//   ④ PC の口（p_session を取る関数）で、仕事・実行・チケットを書き換える物は app.ticket_change_as で誰がを入れるか、訳つきで外す
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeFixture, type Fixture } from "../fixture.js";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

/** 自分で更新の行を書く口がある列（列 → 行の欄の鍵） */
export const EXPLICIT: Readonly<Record<string, string>> = {
  priority: "priority",
  priority_reason: "priority",
  start_on: "start_on",
  due_on: "due_on",
  estimate_minutes: "estimate_minutes",
  actual_minutes: "actual_minutes",
  hold_reason: "hold_reason",
  resume_condition: "resume_condition",
};
/** 履歴にしない列と訳。after: true は「作った後に変える道が無い」（③ で確かめる） */
export const NOT_HISTORY: Readonly<Record<string, { why: string; after?: true }>> = {
  id: { why: "行の id", after: true },
  tenant_id: { why: "会社（作った後に変えない）", after: true },
  number: { why: "番号（横渡しで変えない・D-128.115）", after: true },
  created_at: { why: "作った時刻（作成の行の時刻と同じ）" },
  created_by: { why: "作った人（作成の行の誰が）" },
  updated_at: { why: "最後に触った時刻（ほかの変更の写し）" },
  updated_by: { why: "最後に触った人（ほかの変更の写し）" },
  deleted_by: { why: "消した人（削除の行の誰が）" },
  completed_at: { why: "完了の時刻（状態の行の写し）" },
  completed_by: { why: "完了にした人（状態の行の誰が）" },
  draft_import_id: { why: "取り込みの下書きの元（作るときだけ）", after: true },
  derived_from_ticket_id: { why: "使わない列（派生元はリンク・D-150.27）", after: true },
  client_id: { why: "取引先（作るときだけ）", after: true },
  client_share: { why: "先方に見せる物（作るときだけ・見せるのはゲストへの共有の行）", after: true },
  work_type_id: { why: "仕事の型（作るときだけ）", after: true },
  work_type_version: { why: "仕事の型の版（型の引退で数を合わせる裏の写し）" },
};

export interface Verdict {
  unknown: string[];
  twice: string[];
  stale: string[];
}
/** 列の受け持ちを照らす（純粋な関数・GT-006 が作りもので確かめる） */
export function classify(columns: readonly string[], tracked: readonly string[]): Verdict {
  const t = new Set(tracked);
  const homes = (c: string) => [t.has(c), c in EXPLICIT, c in NOT_HISTORY].filter(Boolean).length;
  return {
    unknown: columns.filter((c) => homes(c) === 0),
    twice: columns.filter((c) => homes(c) > 1),
    stale: [...Object.keys(EXPLICIT), ...Object.keys(NOT_HISTORY)].filter((c) => !columns.includes(c)),
  };
}

/** update の的（tickets）の書き方：public. と only を許し、tickets の後ろは別名か set（tickets_x は拾わない） */
const UPDATE_OF = (table: string) =>
  new RegExp(
    `\\bupdate\\s+(?:only\\s+)?(?:public\\.)?${table}\\b(?!_)(?:\\s+(?:as\\s+)?(?!set\\b)\\w+)?\\s+set\\s+`,
    "gi",
  );
/** 括弧の中身を消す（関数の引数・case の中の = を代入と数えない） */
const flat = (x: string): string => {
  let out = x;
  for (let prev = ""; prev !== out;) {
    prev = out;
    out = out.replace(/\([^()]*\)/g, "()");
  }
  return out;
};
/** 関数の中身の、tickets への update の set の句で代入する列の名前（where・from・returning・; で句が終わる） */
export function assignedColumns(raw: string, table = "tickets"): string[] {
  // 読む前に、注（-- から行の終わり・/* */）を消し、字の値（'…'）を '' にする（注の後ろの列を落とさない・字の中の ; と where で句を切らない）
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/'(?:[^']|'')*'/g, "''");
  const out = new Set<string>();
  const re = UPDATE_OF(table);
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const rest = src.slice(m.index + m[0].length);
    const body = flat(rest);
    const end = body.search(/\b(where|from|returning)\b|;/i);
    const clause = end < 0 ? body : body.slice(0, end);
    for (const part of clause.split(",")) {
      const c = /^\s*(?:\w+\.)?(\w+)\s*=/.exec(part);
      if (c) out.add(c[1]!.toLowerCase());
    }
  }
  return [...out];
}
/** 更新の行を書く形：ticket_messages への insert に 'change' が在るか、app.ticket_change_log を呼ぶ */
export const writesLine = (src: string, field: string): boolean =>
  (/insert\s+into\s+(?:public\.)?ticket_messages\b[\s\S]*?'change'/i.test(src) ||
    /app\.ticket_change_log\s*\(/i.test(src)) &&
  src.includes(`'${field}'`);

const ticketColumns = async (): Promise<string[]> =>
  (
    await f.admin.query<{ c: string }>(
      "select column_name as c from information_schema.columns where table_schema = 'public' and table_name = 'tickets' order by ordinal_position",
    )
  ).rows.map((r) => r.c);
/** tickets の引き金 tickets_change_* が見る列（insert の引き金は列を持たない） */
const trackedColumns = async (): Promise<string[]> =>
  (
    await f.admin.query<{ c: string }>(
      `select distinct a.attname::text as c from pg_trigger t
         cross join unnest(t.tgattr) k join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k
        where t.tgrelid = 'public.tickets'::regclass and t.tgname like 'tickets\\_change\\_%' and t.tgdeferrable and t.tginitdeferred`,
    )
  ).rows.map((r) => r.c);
/** app の関数の今の中身（名前と中身） */
const fns = async (): Promise<{ name: string; args: string; src: string }[]> =>
  (
    await f.admin.query<{ name: string; args: string; src: string }>(
      `select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, p.prosrc as src
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app'`,
    )
  ).rows;

describe("K-1467 更新の行の関門の検査", () => {
  it("K1467-GT-001 守り × tickets の列は全部、引き金・自分で書く口・履歴にしないのどれか 1 つに入る（入らない列・2 つに入る列・もう無い列は 0）", async () => {
    const v = classify(await ticketColumns(), await trackedColumns());
    expect(v.unknown, "受け持ちの無い列（足した葉が EXPLICIT・NOT_HISTORY か引き金を決める）").toEqual([]);
    expect(v.twice, "2 つに入る列").toEqual([]);
    expect(v.stale, "もう無い列").toEqual([]);
  });

  it("K1467-GT-002 守り × 引き金が見る列（pg_trigger から読む）は、段・旗・担当・グループ・題名・種別・削除・親の 9 つを全部含む", async () => {
    const t = await trackedColumns();
    for (const c of [
      "stage_id",
      "delegated_to_clone",
      "no_spec_reason",
      "assignee_member_id",
      "scope_id",
      "title",
      "kind_id",
      "deleted_at",
      "parent_ticket_id",
    ])
      expect(t, c).toContain(c);
  });

  it("K1467-GT-003 守り × 記録の引き金が全部在り、取引の終わりに走る形（tickets 4 つ・ticket_links 1・ticket_guest_shares 1）", async () => {
    const r = await f.admin.query<{ rel: string; name: string }>(
      `select t.tgrelid::regclass::text as rel, t.tgname as name from pg_trigger t
        where t.tgname in ('tickets_change_stage', 'tickets_change_people', 'tickets_change_created', 'tickets_change_life', 'ticket_links_change', 'ticket_guest_shares_change')
          and t.tgdeferrable and t.tginitdeferred order by 2`,
    );
    expect(r.rows.map((x) => x.name)).toEqual([
      "ticket_guest_shares_change",
      "ticket_links_change",
      "tickets_change_created",
      "tickets_change_life",
      "tickets_change_people",
      "tickets_change_stage",
    ]);
  });

  it("K1467-GT-004 守り × 自分で行を書く列（EXPLICIT）を update する関数は 1 つ以上在り、その全部が更新の行（kind change）か app.ticket_change_log を書き、行の欄の鍵が中身に在る（書かない関数は 0）", async () => {
    const all = await fns();
    for (const [col, field] of Object.entries(EXPLICIT)) {
      const writers = all.filter((x) => assignedColumns(x.src).includes(col));
      expect(writers.length, `${col} を書く関数が無い`).toBeGreaterThan(0);
      const silent = writers.filter((x) => !writesLine(x.src, field));
      expect(
        silent.map((x) => x.name),
        `${col} を書くのに更新の行（欄 ${field}）を書かない関数`,
      ).toEqual([]);
    }
  });

  it("K1467-GT-005 守り × 履歴にしない列のうち「作った後に変えない」物を、作った後に update する関数（set の句の代入だけを数える）が DB に無い。tickets を update する関数は 25 以上拾える", async () => {
    const all = await fns();
    for (const [col, v] of Object.entries(NOT_HISTORY)) {
      if (!v.after) continue;
      const hit = all.filter((x) => assignedColumns(x.src).includes(col)).map((x) => x.name);
      expect(
        all.filter((x) => assignedColumns(x.src).length > 0).length,
        "tickets を update する関数を拾えていない",
      ).toBeGreaterThanOrEqual(25);
      expect(hit, `${col}（${v.why}）を書き換える関数：受け持ちを EXPLICIT か引き金に移す`).toEqual([]);
    }
  });

  it("K1467-GT-006 守り × 検査が何も見ていないのに緑にならない：作りものの列（足したばかりの k1467_x）は unknown・EXPLICIT と NOT_HISTORY の両方に入れた列は twice・無い列は stale。本物の列の数は 30 以上・引き金の列は 9 以上", async () => {
    const cols = await ticketColumns();
    expect(cols.length).toBeGreaterThanOrEqual(30);
    expect((await trackedColumns()).length).toBeGreaterThanOrEqual(9);
    const v = classify([...cols, "k1467_x"], await trackedColumns());
    expect(v.unknown).toEqual(["k1467_x"]);
    const w = classify(
      cols.filter((c) => c !== "priority"),
      await trackedColumns(),
    );
    expect(w.stale).toEqual(["priority"]);
    expect(classify(["priority", "stage_id"], ["priority", "stage_id"]).twice).toEqual(["priority"]);
  });

  it("K1467-GT-007 守り × PC の口（p_session を取る関数）で仕事・実行・チケットを書き換える物は、app.ticket_change_as で誰がを入れるか、名前を替えた中身（_inner・元の名前の包みが誰がを入れる）か、訳つきの外す一覧にある。外す一覧の名前は全部 PC の口として拾え、名前を替えた中身の口も 1 つ以上拾う", async () => {
    const ALLOW: Readonly<Record<string, string>> = {
      bridge_ask: "聞く印（bridge_jobs の asking）だけで、段・旗・担当を変えない",
      bridge_partial: "途中の字だけ",
      bridge_progress: "進みの印だけ",
      bridge_take_steers: "会話の割り込みの字だけ",
      bridge_tool_token: "道具の鍵だけ",
      bridge_client_request_draft_result: "依頼の下書きだけ（チケットを作らない）",
      bridge_credential_check_report: "ログインの確かめの仕事だけ（チケットの仕事でない）",
      device_browser_check: "ブラウザの確かめの仕事だけ（チケットの仕事でない）",
    };
    const all = await fns();
    const writes = (x: { src: string }) =>
      ["bridge_jobs", "action_runs", "tickets"].some((t) => assignedColumns(x.src, t).length > 0);
    const mouths = all.filter((x) => /\bp_session\b/.test(x.args) && writes(x));
    // 下限（数を数えて書かない）：外す一覧の名前は全部 PC の口として拾え、名前を替えた中身の口も 1 つ以上拾う。何も拾わずに緑にしない
    const names = new Set(mouths.map((x) => x.name));
    expect(
      Object.keys(ALLOW).filter((n) => !names.has(n)),
      "外す一覧の名前を PC の口として拾えていない",
    ).toEqual([]);
    expect(
      mouths.some((x) => x.name.endsWith("_inner")),
      "名前を替えた中身（_inner）の PC の口を拾えていない",
    ).toBe(true);
    // 名前を替えた中身（_inner・K-1463 の入口の包み）は全部、元の名前の包みが在り、包みが app.ticket_change_as で誰がを入れる
    const inners = all.filter((x) => x.name.endsWith("_inner"));
    expect(inners.length, "名前を替えた中身を拾えていない").toBeGreaterThan(0);
    const unwrapped = inners
      .map((x) => x.name.slice(0, -"_inner".length))
      .filter((outer) => !all.some((y) => y.name === outer && /app\.ticket_change_as\(/.test(y.src)));
    expect(unwrapped, "誰がを入れる包みの無い名前を替えた中身").toEqual([]);
    const bad = mouths
      .filter((x) => !x.name.endsWith("_inner") && !/app\.ticket_change_as\(/.test(x.src) && !(x.name in ALLOW))
      .map((x) => `${x.name}(${x.args})`);
    expect(bad).toEqual([]);
    for (const [name, why] of Object.entries(ALLOW)) {
      expect(
        all.some((x) => x.name === name),
        `${name}（${why}）がもう無い：外す一覧から消す`,
      ).toBe(true);
    }
  });
  it("K1467-GT-008 守り × 字の検査の自己試験：assignedColumns は set の句の代入だけを拾い（where の id・tenant_id・case の中の = は拾わない）、public.・only・別名・改行・空白 2 つ・注（-- と /* */）の後ろの列を拾い、字の値の中の ; と where で句を切らず、tickets_x は拾わない。writesLine は ticket_messages への insert と 'change'、か ticket_change_log の呼び出しと欄の鍵の両方を要る", () => {
    expect(
      assignedColumns("update tickets set stage_id = x, updated_by = v_me where id = t.id and tenant_id = v"),
    ).toEqual(["stage_id", "updated_by"]);
    expect(
      assignedColumns(
        "update  public.tickets t\n   set assignee_member_id = case when a = b then 1 end\n where t.id = 1",
      ),
    ).toEqual(["assignee_member_id"]);
    expect(assignedColumns("update only tickets as x set title = coalesce(y, z) returning *")).toEqual(["title"]);
    expect(assignedColumns("update tickets_x set title = 1 where id = 2")).toEqual([]);
    expect(assignedColumns("select 1 from tickets where id = 2")).toEqual([]);
    expect(
      assignedColumns(
        "update tickets set due_on = x,  -- 注の字 where id\n priority = 'high' /* where */ where id = 1",
      ),
    ).toEqual(["due_on", "priority"]);
    expect(assignedColumns("update tickets set title = 'a; where b = c', priority = 'mid' where id = 1")).toEqual([
      "title",
      "priority",
    ]);
    expect(assignedColumns("update bridge_jobs set state_id = 'done' where id = 1", "bridge_jobs")).toEqual([
      "state_id",
    ]);
    expect(writesLine("insert into ticket_messages (kind) values ('change'); x := 'due_on';", "due_on")).toBe(true);
    expect(
      writesLine(
        "perform app.ticket_change_log(t.id, jsonb_build_array(jsonb_build_object('field', 'due_on')))",
        "due_on",
      ),
    ).toBe(true);
    expect(writesLine("v := 'change'; y := 'due_on';", "due_on")).toBe(false);
    expect(writesLine("insert into ticket_messages (kind) values ('change');", "due_on")).toBe(false);
  });
});
