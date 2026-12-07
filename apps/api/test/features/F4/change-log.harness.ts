// K-1462 更新の行（ticket_messages の kind change）と証跡（audit_events の ticket.change）の試験の土台。
//   K-1462〜K-1467 の試験が読む（土台は K-1462 の tests: が持つ）。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。
//   実装の前に流して赤を確かめない（D-128.143）。
//
// 文脈の作り方：持ち主の接続（f.admin）で取引を開き、要求の文脈（app.tenant_id・app.user_id・app.role）を set_config で入れ、
//   誰が（kaname.actor）を app.ticket_change_as で入れてから中身を流し、commit する（引き金は取引の終わりに走るので、commit まで流す）。
//   文脈の無い書き込み（f.admin の素の insert・update）は記録しない決まり（K-1462「文脈の無い書き込みは残さない」）なので、
//   前からの試験の準備（素の insert）には行が増えない。
import type pg from "pg";
import type { Fixture, Person } from "../fixture.js";

/** 自動の処理（裏の片付け・PC がつながり直したときの後始末）の名前（やり取りの本文・決める人に聞く 1 つ目の案） */
export const AUTO_NAME = "自動の処理";

export type ActorKind = "member" | "ai" | "system";
export interface Ctx {
  tenantId?: string | null;
  userId?: string | null;
  role?: string;
  /** 誰が（app.ticket_change_as に渡す）。無ければ入れない */
  actor?: { kind: ActorKind; member?: string | null } | null;
}

/** 文脈を入れた 1 つの取引で fn を流して commit する（例外なら rollback して投げ直す） */
export async function inCtx<R>(f: Pick<Fixture, "admin">, ctx: Ctx, fn: (c: pg.PoolClient) => Promise<R>): Promise<R> {
  const c = await f.admin.connect();
  try {
    await c.query("begin");
    await c.query(
      "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', $3, true)",
      [ctx.tenantId ?? "", ctx.userId ?? "", ctx.role ?? "member"],
    );
    if (ctx.actor)
      await c.query("select app.ticket_change_as($1, $2::uuid)", [ctx.actor.kind, ctx.actor.member ?? null]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

/** その人の会社の文脈（人の操作）で fn を流す */
export const asPerson = <R>(f: Pick<Fixture, "admin">, p: Person, fn: (c: pg.PoolClient) => Promise<R>): Promise<R> =>
  inCtx(f, { tenantId: p.tenantId, userId: p.id }, fn);

export interface Change {
  field: string;
  from: unknown;
  to: unknown;
  raw_from?: unknown;
  raw_to?: unknown;
  note?: unknown;
}
export interface ChangeRow {
  id: string;
  kind: string;
  author_member_id: string | null;
  actor_kind: string;
  created_by: string | null;
  body: string;
  changes: Change[];
  created_at: Date;
}
/** そのチケットの更新の行（kind change）を古い順に */
export const changeRows = async (f: Pick<Fixture, "admin">, ticketId: string): Promise<ChangeRow[]> =>
  (
    await f.admin.query<ChangeRow>(
      `select id, kind, author_member_id, actor_kind, created_by, body, changes, created_at
         from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at, id`,
      [ticketId],
    )
  ).rows;
/** その欄を持つ更新の行だけ */
export const fieldRows = async (f: Pick<Fixture, "admin">, ticketId: string, field: string): Promise<ChangeRow[]> =>
  (await changeRows(f, ticketId)).filter((r) => Array.isArray(r.changes) && r.changes.some((c) => c.field === field));
/** 行の中のその欄の 1 つ */
export const entryOf = (r: ChangeRow, field: string): Change | undefined => r.changes.find((c) => c.field === field);

export interface AuditRow {
  actor_member_id: string | null;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  payload: Record<string, unknown>;
}
/** そのチケットを的にした証跡（action で絞る。無ければ全部） */
export const ticketAudits = async (
  f: Pick<Fixture, "admin">,
  ticketId: string,
  action: string | null = "ticket.change",
): Promise<AuditRow[]> =>
  (
    await f.admin.query<AuditRow>(
      `select actor_member_id, actor_role, action, target_type, target_id, payload from audit_events
        where target_type = 'tickets' and target_id = $1 and ($2::text is null or action = $2) order by occurred_at, created_at, id`,
      [ticketId, action],
    )
  ).rows;

export interface World {
  tenantId: string;
  root: string;
  kindId: string;
  /** 担当者（高本・書ける） */
  boss: Person;
  /** 同じグループの書ける人（佐藤） */
  sato: Person;
}
/** 新しい会社と人 2 人（試験ごとに作る・順に頼らない） */
export async function world(f: Fixture, label: string): Promise<World> {
  const c = await f.company(`${label} の会社 ${Math.random().toString(36).slice(2, 7)}`, "CL");
  const kindId = (
    await f.admin.query<{ id: string }>(
      "select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null",
      [c.tenantId],
    )
  ).rows[0]!.id;
  const boss = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const sato = await f.person(c.tenantId, c.rootScope, { name: "佐藤", ticketAbility: "edit" });
  return { tenantId: c.tenantId, root: c.rootScope, kindId, boss, sato };
}

/** 段の id（key から） */
export const stageId = async (f: Pick<Fixture, "admin">, tenantId: string, key: string): Promise<string> =>
  (
    await f.admin.query<{ id: string }>(
      "select id from ticket_stages where tenant_id = $1 and key = $2 and deleted_at is null",
      [tenantId, key],
    )
  ).rows[0]!.id;
/** 段の名前（key から） */
export const stageName = async (f: Pick<Fixture, "admin">, tenantId: string, key: string): Promise<string> =>
  (
    await f.admin.query<{ name: string }>(
      "select name from ticket_stages where tenant_id = $1 and key = $2 and deleted_at is null",
      [tenantId, key],
    )
  ).rows[0]!.name;

let seq = 0;
/** チケットを素の insert で置く（文脈なし＝更新の行は増えない） */
export async function mkTicket(
  f: Fixture,
  w: World,
  o: { assignee?: string | null; stage?: string; title?: string; parent?: string | null; scope?: string } = {},
): Promise<{ id: string; number: string }> {
  const number = `CL-${process.pid}-${(seq += 1)}-${Math.random().toString(36).slice(2, 6)}`;
  return (
    await f.admin.query<{ id: string; number: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, parent_ticket_id)
       select $1, $2, $3, $4, (select id from ticket_stages where tenant_id = $1 and key = $5 and deleted_at is null), $6, $7, $8
       returning id, number`,
      [
        w.tenantId,
        o.scope ?? w.root,
        number,
        w.kindId,
        o.stage ?? "doing",
        o.title ?? "更新の行を確かめるチケット",
        o.assignee === undefined ? w.boss.id : o.assignee,
        o.parent ?? null,
      ],
    )
  ).rows[0]!;
}

/** fn の間だけ、その会社の表 table への insert を DB の例外で落とす（ほかの会社・ほかの試験に効かせない） */
export async function failInsert(
  f: Pick<Fixture, "admin">,
  table: string,
  tenantId: string,
  fn: () => Promise<void>,
): Promise<void> {
  const name = `k1462_fail_${Math.random().toString(36).slice(2, 8)}`;
  await f.admin.query(
    `create function public.${name}() returns trigger language plpgsql as $$
     begin if new.tenant_id = '${tenantId}'::uuid then raise exception 'K-1462 の試験でわざと落とした'; end if; return new; end $$`,
  );
  await f.admin.query(
    `create trigger ${name} before insert on ${table} for each row execute function public.${name}()`,
  );
  try {
    await fn();
  } finally {
    await f.admin.query(`drop trigger if exists ${name} on ${table}`);
    await f.admin.query(`drop function if exists public.${name}()`);
  }
}
