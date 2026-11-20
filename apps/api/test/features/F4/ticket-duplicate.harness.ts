// K-438 の試験（ticket-duplicate.test.ts・ticket-duplicate-children.test.ts）が共有する土台。会社・人・グループの準備と、元・子・数える物の道具。
// export let は読む側から見ると今の値（setupDup の後に入る）。試験のファイルは 1 つずつ別の流れで動く（会社は試験のファイルごとに新しく作る）
import { expect } from "vitest";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

export let f: Fixture;
export let T: { tenantId: string; rootScope: string };
export let O: { tenantId: string; rootScope: string };
export let group: string; // T の中の 2 つ目のグループ
export let writer: Person;
export let mate: Person;
export let third: Person; // 子の担当者に使う別の人
export let viewer: Person;
export let outsider: Person;
export let task: { id: string };
export let issue: { id: string };

export type Row = Record<string, unknown>;
/** 選べない・見えない選び先の断り（控え帳 2026-11-21 01:15・20:50）：404 も 409 も欄（field）・details・detail を付けない（在るかを漏らさない） */
export const noFields = (j: Row, label = ""): void => {
  for (const k of ["field", "details", "detail"]) expect(k in j, `${label} ${k}`).toBe(false);
};
export const json = async (r: Response) => (await r.json()) as Row & { data?: Row };
export const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
export const body = (extra: Row = {}) => ({
  scope_id: T.rootScope,
  kind_id: task.id,
  title: "複製した請求書",
  assignee_member_id: writer.id,
  due_on: jst(5),
  // 種別タスクの必須の区画（目的・完了の条件・実施事項）。copy に body を含まない呼び出しは入力のこの区画で足りる（006 だけ空を明示する）
  sections: { purpose: "入力の目的", done: "入力の完了", todo: "- 入力の実施" },
  ...extra,
});
export const sourceBody = (extra: Row = {}) => ({
  scope_id: T.rootScope,
  kind_id: task.id,
  title: "元の請求書",
  assignee_member_id: mate.id,
  due_on: jst(10),
  priority: "high",
  priority_reason: "月末までに必要",
  sections: {
    purpose: "月末の請求を出す",
    done: "先方が受け取った",
    todo: "- 作る\n- 送る",
    constraints: "支払期日は翌月末",
    artifacts: "請求書 PDF",
    decisions: "割引はしない",
    tests: "確認の結果の表",
  },
  ...extra,
});
export const create = (who: Person, b: unknown, headers: Record<string, string> = {}) =>
  f.req("POST", "/tickets", { body: b, headers: { ...who.auth, ...headers } });
export const createOk = async (who: Person, b: unknown) => {
  const r = await create(who, b);
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json(r)).data as Row;
};
export const q = async <R extends Row = Row>(sql: string, p: unknown[] = []) => (await f.admin.query<R>(sql, p)).rows;
export const count = async (sql: string, p: unknown[] = []) => Number((await q<{ n: string }>(sql, p))[0]!["n"]);
export const ticketsIn = (tenant: string) => count("select count(*) as n from tickets where tenant_id = $1", [tenant]);
export const sectionsOf = async (id: unknown) =>
  Object.fromEntries(
    (
      await q<{ section_key: string; body: Row; version: number }>(
        "select section_key, body, version from ticket_sections where ticket_id = $1 order by position",
        [id],
      )
    ).map((r) => [r.section_key, r]),
  );
export const specsOf = (id: unknown) =>
  q<{
    check_kind: string;
    title: string;
    judge_type: string | null;
    params: Row;
    version: number;
    off_reason: string | null;
  }>(
    "select check_kind, title, judge_type, params, version, off_reason from test_specs where ticket_id = $1 and deleted_at is null order by title",
    [id],
  );
export const linksFrom = (id: unknown) =>
  q<{ to_ticket_id: string; kind: string }>(
    "select to_ticket_id, kind from ticket_links where from_ticket_id = $1 and deleted_at is null",
    [id],
  );
export const childrenOf = (id: unknown) =>
  q<{
    id: string;
    number: string;
    title: string;
    kind_id: string;
    assignee_member_id: string;
    due_on: string;
    start_on: string | null;
    priority: string;
    stage_key: string;
  }>(
    "select t.id, t.number, t.title, t.kind_id, t.assignee_member_id, t.due_on::text as due_on, t.start_on::text as start_on, t.priority, s.key as stage_key from tickets t join ticket_stages s on s.id = t.stage_id where t.parent_ticket_id = $1 and t.deleted_at is null order by t.title",
    [id],
  );
/** 複製の元を作る：区画 7・テスト仕様 3（1 つは OFF・1 つは消した）・参照 4（1 つは添付・1 つは消した） */
export async function makeSource(extra: Row = {}) {
  const t = await createOk(writer, sourceBody(extra));
  const id = t["id"] as string;
  // 実施事項（チェックの区画）に済みの行を入れる（K-432 の形：1 つの文字・済みは「- [x] 」）。自由欄（free_*）の区画も 1 つ持つ
  await f.admin.query("update ticket_sections set body = $2::jsonb where ticket_id = $1 and section_key = 'todo'", [
    id,
    JSON.stringify({ text: "- [x] 作る\n- [X] 送る\n- 残す" }),
  ]);
  await f.admin.query(
    "insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by) values ($1, $2, 'free_ab12', 200, $3::jsonb, 1, $4, $4)",
    [T.tenantId, id, JSON.stringify({ text: "調べたこと", label: "調査メモ" }), writer.id],
  );
  const spec = (kind: string, title: string, judge: string | null, params: Row, off: string | null, del: boolean) =>
    f.admin.query(
      "insert into test_specs (tenant_id, ticket_id, check_kind, title, judge_type, params, off_reason, deleted_at, created_by) values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)",
      [T.tenantId, id, kind, title, judge, JSON.stringify(params), off, del ? new Date() : null, writer.id],
    );
  await spec("machine", "請求額が見積と一致する", "required_field", { target: "purpose" }, null, false);
  await spec("ai", "文面がていねいか", null, {}, "今回は AI を使わない", false);
  await spec("human", "消した項目", null, {}, null, true);
  const ref = (type: string, url: string | null, title: string, del: boolean) =>
    f.admin.query(
      "insert into reference_logs (tenant_id, ticket_id, ref_type, url, title, deleted_at, created_by) values ($1, $2, $3, $4, $5, $6, $7)",
      [T.tenantId, id, type, url, title, del ? new Date() : null, writer.id],
    );
  await ref("url", "https://example.com/a", "参考のページ", false);
  await ref("memory", null, "覚えていること", false);
  await ref("attachment", null, "添付の名前", false);
  await ref("url", "https://example.com/z", "消した参照", true);
  return t;
}
export const addChild = (parent: unknown, title: string, extra: Row = {}) =>
  createOk(
    writer,
    sourceBody({
      title,
      parent_ticket_id: parent,
      assignee_member_id: third.id,
      due_on: jst(10),
      sections: { purpose: `${title}の目的`, done: "終わった", todo: "- やる" },
      ...extra,
    }),
  );
export const ALL = ["body", "assignee", "test_specs", "references", "children"];
/** 数えておく表（失敗の後に前と同じかを見る） */
export const snapshot = async () => ({
  tickets: await ticketsIn(T.tenantId),
  sections: await count("select count(*) as n from ticket_sections where tenant_id = $1", [T.tenantId]),
  versions: await count("select count(*) as n from ticket_section_versions where tenant_id = $1", [T.tenantId]),
  specs: await count("select count(*) as n from test_specs where tenant_id = $1", [T.tenantId]),
  refs: await count("select count(*) as n from reference_logs where tenant_id = $1", [T.tenantId]),
  links: await count("select count(*) as n from ticket_links where tenant_id = $1", [T.tenantId]),
  notes: await count("select count(*) as n from notifications where tenant_id = $1", [T.tenantId]),
  audits: await count("select count(*) as n from audit_events where tenant_id = $1 and action = 'ticket.duplicate'", [
    T.tenantId,
  ]),
});
export const failOn = async (name: string, table: string, cond: string) => {
  await f.admin.query(`create or replace function app.${name}() returns trigger language plpgsql as $$ begin
    if ${cond} then raise exception 'k438 試験の失敗'; end if; return new; end $$`);
  await f.admin.query(`create trigger ${name} before insert on ${table} for each row execute function app.${name}()`);
  return async () => {
    await f.admin.query(`drop trigger ${name} on ${table}`);
    await f.admin.query(`drop function app.${name}()`);
  };
};

export async function setupDup(): Promise<void> {
  f = await makeFixture([ticketHooks]);
  f.limits["createTicket"] = 10_000;
  T = await f.company("K438 の会社", "EG");
  O = await f.company("K438 の別の会社", "OT");
  group = (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, '営業', 'SL') returning id",
      [T.tenantId, T.rootScope],
    )
  ).rows[0]!.id;
  writer = await f.person(T.tenantId, T.rootScope, { name: "書く人", ticketAbility: "edit" });
  mate = await f.person(T.tenantId, T.rootScope, { name: "担当の人", ticketAbility: "edit" });
  third = await f.person(T.tenantId, T.rootScope, { name: "子の担当の人", ticketAbility: "edit" });
  viewer = await f.person(T.tenantId, T.rootScope, { name: "見るだけの人", ticketAbility: "view" });
  outsider = await f.person(O.tenantId, O.rootScope, { name: "別の会社の人", ticketAbility: "edit" });
  const kinds = (await json(await f.req("GET", "/ticket_kinds", { headers: writer.auth }))).data as unknown as {
    id: string;
    name: string;
  }[];
  task = kinds.find((k) => k.name === "タスク")!;
  issue = kinds.find((k) => k.name === "課題")!;
}
export async function closeDup(): Promise<void> {
  await f?.close();
}
