// K-1463「段と旗（AI に任せる印・仕様を書かない訳）の変更を、どの道でも更新の行と証跡に残す（引き金）。AI と裏の処理の入口が誰がを入れる」の単体の試験（口・本物の DB・本物の PC の印）。
//   行 ID（K1463-DB-…）は 11_tickets/K-1463.md の行の表に 1 対 1。土台は ./approve-complete.harness.ts（口の道）と ../F4/change-log.harness.ts（文脈を入れた取引・行の読み）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（migration packages/db/migrations/20261202110100_ticket_change_stage.sql）:
//   引き金 tickets_change_stage：after update of stage_id, delegated_to_clone, no_spec_reason on tickets・deferrable initially deferred・for each row
//     （値が変わった時だけ）→ app.ticket_change_log(id, 並び, null, 'ticket.change', true)
//     並びの順は stage → delegated_to_clone → no_spec_reason。stage は { from: 前の段の名前, to: 後の段の名前, raw_from: 前の key, raw_to: 後の key }・旗は { from, to } の値のまま
//   誰がは取引の終わりの kaname.actor（無ければ本人・無ければ system）。入口 9 つが入れて戻さない：
//     app.bridge_finish_job → ai:<仕事の人>・app.device_revoke → member:<外す PC の持ち主>（別の会社の文脈から切っても、K-1462 の人の寄せでチケットの会社の人）・app.bridge_take_job／app.bridge_sweep_orphans／app.ticket_execute_sweep／app.ticket_execute_sweep_mine／
//     app.ticket_execute_expire／app.dry_run_expire／app.handover_overdue_sweep → system（読む口の app.ticket_execute_sweep_read は invoker のまま包まない）
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import {
  setupApproveComplete,
  f,
  T,
  boss,
  approved,
  complete,
  completeBody,
  executed,
  queue,
  stageKeyOf,
  ticket,
  messagesOf,
  take,
  lastSeen,
} from "./approve-complete.harness.js";
import {
  changeRows,
  entryOf,
  failInsert,
  fieldRows,
  inCtx,
  stageId,
  stageName,
  ticketAudits,
} from "../F4/change-log.harness.js";

setupApproveComplete();

const over24h = (approvalId: string) =>
  f.admin.query("update approvals set decided_at = now() - interval '24 hours 1 minute' where id = $1", [approvalId]);
const name = (key: string) => stageName(f, T.tenantId, key);
const asBoss = <R>(fn: (c: PoolClient) => Promise<R>) => inCtx(f, { tenantId: T.tenantId, userId: boss.id }, fn);
const setStage = (c: PoolClient, id: string, key: string) =>
  c.query(
    "update tickets set stage_id = (select s.id from ticket_stages s where s.tenant_id = tickets.tenant_id and s.key = $2) where id = $1",
    [id, key],
  );

describe("K-1463 段と旗の変更を更新の行に残す", () => {
  it("K1463-DB-001 正常 × 人が承認する（口 approveApproval）：承認待ち → 実行中 の更新の行が 1 つ（author 高本・member・raw_from awaiting_approval・raw_to running）。そのチケットを的にした証跡が 1 つ以上ある", async () => {
    const t = await ticket();
    await approved(t);
    const rows = await fieldRows(f, t.id, "stage");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ author_member_id: boss.id, actor_kind: "member" });
    expect(entryOf(rows[0]!, "stage")).toEqual({
      field: "stage",
      from: await name("awaiting_approval"),
      to: await name("running"),
      raw_from: "awaiting_approval",
      raw_to: "running",
    });
    expect((await ticketAudits(f, t.id, null)).length).toBeGreaterThan(0);
  });

  it("K1463-DB-002 正常 × AI が実行を終える（PC の口 finishBridgeJob・実行の終わりの引き金が作業中に戻す）：実行中 → 作業中 の行が AI（actor_kind ai・author null・created_by は仕事の人）。証跡 ticket.change が role bridge・actor は仕事の人", async () => {
    const t = await ticket();
    const a = await executed(t);
    const rows = await fieldRows(f, t.id, "stage");
    const last = rows.at(-1)!;
    expect(entryOf(last, "stage")).toMatchObject({ from: await name("running"), to: await name("doing") });
    expect(last).toMatchObject({ actor_kind: "ai", author_member_id: null, created_by: a.by.id });
    const audits = await ticketAudits(f, t.id);
    expect(
      audits.some((x) => x.actor_role === "bridge" && x.actor_member_id === a.by.id && x.payload["by"] === "ai"),
    ).toBe(true);
  });

  it("K1463-DB-003 正常 × AI が実行を終えて任せる印が下りる：AI に任せる印 true → false の行が ai。仕組みの行（「実行しました」）は今のまま残る", async () => {
    const t = await ticket();
    await executed(t);
    const flag = await fieldRows(f, t.id, "delegated_to_clone");
    expect(flag.length).toBeGreaterThan(0);
    expect(entryOf(flag.at(-1)!, "delegated_to_clone")).toMatchObject({ from: true, to: false });
    expect(flag.at(-1)!.actor_kind).toBe("ai");
    expect((await messagesOf(t.id)).some((m) => m.kind === "system" && m.body.includes("実行しました"))).toBe(true);
  });

  it("K1463-DB-004 時間の流れ × 承認から 24 時間を過ぎた実行を、担当者が承認待ちの一覧を開いた時の片付けが止める：仕事を止めた引き金が 実行中 → 作業中、続けて片付けが 作業中 → 承認待ち にする。段の行は最後の 2 つがこの順で、どちらも自動の処理（system・author と created_by は null・開いた高本にしない）。証跡 role system", async () => {
    const t = await ticket();
    const a = await approved(t);
    await over24h(a.approvalId);
    const r = await queue(boss);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await stageKeyOf(t.id)).toBe("awaiting_approval");
    const rows = (await fieldRows(f, t.id, "stage")).slice(-2);
    expect(rows.map((x) => [entryOf(x, "stage")!.raw_from, entryOf(x, "stage")!.raw_to])).toEqual([
      ["running", "doing"],
      ["doing", "awaiting_approval"],
    ]);
    for (const x of rows) expect(x).toMatchObject({ actor_kind: "system", author_member_id: null, created_by: null });
    expect((await ticketAudits(f, t.id)).some((x) => x.actor_role === "system" && x.actor_member_id === null)).toBe(
      true,
    );
  });

  it("K1463-DB-005 正常 × 人が完了にする（口 completeTicket・app.ticket_stage_to で done）：作業中 → 完了 の行が member（高本）。今の仕組みの行「高本が完了にしました」も残り、更新の行はその後ろに並ぶ", async () => {
    const t = await ticket();
    const r = await complete(boss, t.id, await completeBody(t));
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    const rows = await fieldRows(f, t.id, "stage");
    expect(entryOf(rows.at(-1)!, "stage")).toMatchObject({ raw_from: "doing", raw_to: "done" });
    expect(rows.at(-1)!.author_member_id).toBe(boss.id);
    const ms = await messagesOf(t.id);
    const sys = ms.findIndex((m) => m.kind === "system" && m.body.includes("完了にしました"));
    const chg = ms.findIndex((m) => m.kind === "change");
    expect(sys).toBeGreaterThanOrEqual(0);
    expect(chg).toBeGreaterThan(sys);
  });

  it("K1463-DB-006 操作の揺れ × 進む段の口（app.ticket_progress_set・行を自分で書く）：状態の更新の行は 1 つだけ（引き金が二重に書かない）。書き込みと一緒の段（app.ticket_message_post の stage_key）は kind change の行 0", async () => {
    const t1 = await ticket();
    const t2 = await ticket();
    await asBoss((c) =>
      c.query("select app.ticket_progress_set($1, $2::jsonb, true)", [t1.id, JSON.stringify({ stage_key: "todo" })]),
    );
    await asBoss((c) =>
      c.query("select app.ticket_message_post($1, $2::jsonb)", [
        t2.id,
        JSON.stringify({ body: "戻します", stage_key: "todo" }),
      ]),
    );
    expect(await fieldRows(f, t1.id, "stage")).toHaveLength(1);
    expect(await changeRows(f, t2.id)).toHaveLength(0);
  });

  it("K1463-DB-007 入口 × 文脈の無い書き込み（持ち主の接続の素の update：移行・試験の準備）：行も証跡も 0", async () => {
    const t = await ticket();
    await f.admin.query("update tickets set stage_id = $2, delegated_to_clone = true where id = $1", [
      t.id,
      await stageId(f, T.tenantId, "todo"),
    ]);
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
  });

  it("K1463-DB-008 入口 × 会社の文脈の中で段を変える（どの関数を通ったかに依らない）：行が 1 つ・from／to は段の名前・raw は key。同じ段への update は 0 行", async () => {
    const t = await ticket();
    await asBoss((c) => setStage(c, t.id, "todo"));
    await asBoss((c) => setStage(c, t.id, "todo"));
    const rows = await fieldRows(f, t.id, "stage");
    expect(rows).toHaveLength(1);
    expect(entryOf(rows[0]!, "stage")).toEqual({
      field: "stage",
      from: await name("doing"),
      to: await name("todo"),
      raw_from: "doing",
      raw_to: "todo",
    });
  });

  it("K1463-DB-009 操作の揺れ × 1 つの取引で段を 2 回変える（作業中 → 実行中 → 承認待ち）：行が 2 つ、変えた順", async () => {
    const t = await ticket();
    await asBoss(async (c) => {
      await setStage(c, t.id, "running");
      await setStage(c, t.id, "awaiting_approval");
    });
    const rows = await fieldRows(f, t.id, "stage");
    expect(rows.map((r) => entryOf(r, "stage")!.raw_to)).toEqual(["running", "awaiting_approval"]);
  });

  it("K1463-DB-010 入力 × 旗 2 つを 1 つの update で変える：1 行に delegated_to_clone（false → true）と no_spec_reason（null → 訳）がこの順。証跡の fields も同じ 2 つ", async () => {
    const t = await ticket();
    await asBoss((c) =>
      c.query("update tickets set no_spec_reason = '確かめる物が無い', delegated_to_clone = true where id = $1", [
        t.id,
      ]),
    );
    const rows = await changeRows(f, t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual([
      { field: "delegated_to_clone", from: false, to: true },
      { field: "no_spec_reason", from: null, to: "確かめる物が無い" },
    ]);
    expect((await ticketAudits(f, t.id))[0]!.payload["fields"]).toEqual(["delegated_to_clone", "no_spec_reason"]);
  });

  it("K1463-DB-011 失敗 × 取引の終わりに証跡が書けない：commit が失敗し、段の変更も更新の行も残らない", async () => {
    const t = await ticket();
    await failInsert(f, "audit_events", T.tenantId, async () => {
      await expect(asBoss((c) => setStage(c, t.id, "todo"))).rejects.toThrow();
    });
    expect(await stageKeyOf(t.id)).toBe("doing");
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1463-DB-012 利用者の状態 × 入口が誰がを入れたら取引の終わりまで戻さない：高本の文脈で app.ticket_execute_sweep_read を呼んだ後は app.ticket_change_actor が system", async () => {
    const r = await asBoss(async (c) => {
      await c.query("select app.ticket_execute_sweep_read('mine', null)");
      return (await c.query<{ v: Record<string, unknown> }>("select app.ticket_change_actor() as v")).rows[0]!.v;
    });
    expect(r).toEqual({ kind: "system", member: null });
  });

  it("K1463-DB-013 守り × 入口 9 つ：中身に app.ticket_change_as がある（ai は bridge_finish_job・member は device_revoke・ほかは system）。口の接続（kaname_app）が実行できるかは今と同じ。名前を替えた中身（_inner）は口の接続に渡さない", async () => {
    const want: [string, string][] = [
      ["app.bridge_finish_job(uuid,uuid,text,text,text,text)", "'ai'"],
      ["app.bridge_take_job(uuid,boolean)", "'system'"],
      ["app.bridge_sweep_orphans(uuid)", "'system'"],
      ["app.ticket_execute_sweep(uuid)", "'system'"],
      ["app.ticket_execute_sweep_mine()", "'system'"],
      ["app.ticket_execute_expire(uuid)", "'system'"],
      ["app.dry_run_expire(uuid)", "'system'"],
      ["app.handover_overdue_sweep()", "'system'"],
      ["app.device_revoke(uuid,uuid)", "'member'"],
    ];
    for (const [sig, kind] of want) {
      const r = (
        await f.admin.query<{ d: string | null; ok: boolean }>(
          "select pg_get_functiondef(to_regprocedure($1)) as d, has_function_privilege('kaname_app', $1, 'execute') as ok",
          [sig],
        )
      ).rows[0]!;
      expect(r.d, `${sig} が無い`).toBeTruthy();
      expect(r.d!, sig).toMatch(new RegExp(`app\\.ticket_change_as\\(\\s*${kind}`));
      // 口の接続の権限は本線の今と同じ（9 つとも渡している・grant は 0027〜20261127035400 の migration）
      expect(r.ok, sig).toBe(true);
    }
    // 読む口の片付けの包み app.ticket_execute_sweep_read は security invoker のまま（包まない・approvals の行の守りを外さない）
    const inv = (
      await f.admin.query<{ def: boolean }>(
        "select prosecdef as def from pg_proc where oid = to_regprocedure('app.ticket_execute_sweep_read(text,uuid)')",
      )
    ).rows[0]!;
    expect(inv.def).toBe(false);
    const names = want.map((x) => x[0].replace(/^app\.|\(.*$/g, "") + "_inner");
    const inner = await f.admin.query<{ sig: string; ok: boolean }>(
      `select p.oid::regprocedure::text as sig, has_function_privilege('kaname_app', p.oid, 'execute') as ok
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = any($1::text[])`,
      [names],
    );
    expect(inner.rows).toHaveLength(9);
    for (const row of inner.rows) expect(row.ok, row.sig).toBe(false);
  });

  it("K1463-DB-014 守り × 引き金は取引の終わりに走る形（deferrable・initially deferred）で、tickets の stage_id・delegated_to_clone・no_spec_reason の 3 つを見る", async () => {
    const r = (
      await f.admin.query<{ deferrable: boolean; deferred: boolean; cols: string[] }>(
        `select t.tgdeferrable as deferrable, t.tginitdeferred as deferred,
                array(select a.attname::text from unnest(t.tgattr) k join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k order by 1) as cols
           from pg_trigger t where t.tgrelid = 'public.tickets'::regclass and t.tgname = 'tickets_change_stage'`,
      )
    ).rows[0];
    expect(r).toBeTruthy();
    expect(r!.deferrable).toBe(true);
    expect(r!.deferred).toBe(true);
    expect(r!.cols).toEqual(["delegated_to_clone", "no_spec_reason", "stage_id"]);
  });
  it("K1463-DB-015 利用者の状態 × PC を外す口（app.device_revoke・会社の文脈なしで呼ぶ）：実行中の承認の後の実行をその PC が持っていれば、止まって作業中に戻る段の行は member で created_by は PC の持ち主。無い PC（行の無い session の id）は答えが null で例外にならず、行も 0", async () => {
    const t = await ticket();
    const a = await approved(t);
    await lastSeen(a.pc.sid, 1);
    expect((await take(a.pc))?.id).toBe(a.execJobId);
    const owner = (await f.admin.query<{ m: string }>("select member_id as m from sessions where id = $1", [a.pc.sid]))
      .rows[0]!.m;
    await f.admin.query("select app.device_revoke($1, $2)", [a.by.id, a.pc.sid]);
    const last = (await fieldRows(f, t.id, "stage")).at(-1)!;
    expect(entryOf(last, "stage")).toMatchObject({ raw_from: "running", raw_to: "doing" });
    expect(last).toMatchObject({ actor_kind: "member", author_member_id: owner, created_by: owner });
    const t2 = await ticket();
    const v = await f.admin.query<{ v: unknown }>("select app.device_revoke($1, $2) as v", [
      a.by.id,
      "00000000-0000-4000-8000-0000000000aa",
    ]);
    expect(v.rows[0]!.v).toBeNull();
    expect(await changeRows(f, t2.id)).toHaveLength(0);
  });
  it("K1463-DB-016 入口 × 端末を切る口 app.me_session_revoke（口 sessions.ts が withTenant で会社の文脈を入れて呼ぶ）：同じ会社の PC も、同じログインの別の会社の文脈から切る PC も、止まった実行の段の行（実行中 → 作業中）は member で author・created_by・証跡の actor が PC の持ち主（チケットの会社の人）", async () => {
    // 同じ会社の PC：持ち主が自分の会社の文脈で自分の PC を切る
    const t = await ticket();
    const a = await approved(t);
    await lastSeen(a.pc.sid, 1);
    expect((await take(a.pc))?.id).toBe(a.execJobId);
    const same = await inCtx(
      f,
      { tenantId: T.tenantId, userId: a.by.id },
      async (c) =>
        (await c.query<{ v: Record<string, unknown> }>("select app.me_session_revoke($1, '') as v", [a.pc.sid]))
          .rows[0]!.v,
    );
    expect(same).toMatchObject({ ok: true });
    const last = (await fieldRows(f, t.id, "stage")).at(-1)!;
    expect(entryOf(last, "stage")).toMatchObject({ raw_from: "running", raw_to: "doing" });
    expect(last).toMatchObject({ actor_kind: "member", author_member_id: a.by.id, created_by: a.by.id });
    expect((await ticketAudits(f, t.id)).at(-1)).toMatchObject({ actor_member_id: a.by.id, actor_role: "member" });

    // 別の会社の文脈：同じログインの人が別の会社（co）に居て、そこの文脈から T の会社に結んだ PC を切る
    const t2 = await ticket();
    const a2 = await approved(t2);
    await lastSeen(a2.pc.sid, 1);
    expect((await take(a2.pc))?.id).toBe(a2.execJobId);
    await f.admin.query("update members set auth_user_id = $2 where id = $1", [a2.by.id, `k1463-${randomUUID()}`]);
    const co = await f.company(`K1463-016 の別の会社 ${randomUUID().slice(0, 4)}`, "ZZ");
    const there = await f.alsoIn(a2.by, co.tenantId, co.rootScope);
    const other = await inCtx(
      f,
      { tenantId: co.tenantId, userId: there.id },
      async (c) =>
        (await c.query<{ v: Record<string, unknown> }>("select app.me_session_revoke($1, '') as v", [a2.pc.sid]))
          .rows[0]!.v,
    );
    expect(other).toMatchObject({ ok: true });
    const last2 = (await fieldRows(f, t2.id, "stage")).at(-1)!;
    expect(entryOf(last2, "stage")).toMatchObject({ raw_from: "running", raw_to: "doing" });
    expect(last2).toMatchObject({ actor_kind: "member", author_member_id: a2.by.id, created_by: a2.by.id });
    expect((await ticketAudits(f, t2.id)).at(-1)).toMatchObject({ actor_member_id: a2.by.id, actor_role: "member" });
  });
});
