// v1.0.4 K-1425「項目を戻す（restoreTicketItems）と AI に渡す項目の文（app.ticket_brief_items）を、会社の優先度のマスタで読む」の単体の試験
//   （口と DB・本物の Postgres）。テストの名前の頭の行 ID（K1425-API-… / K1425-DB-…）は 11_tickets/K-1425.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。土台は K-432 の ticket-body.harness.ts。
//
// 試験が決める形（代表の答え answer=08ef99a9aba9・D-150.62。表は K-1422・変更の行に key を足すのは K-1424）:
//   戻す：優先度の変更の行の from_key（無い前の行は 中＝mid・高＝high と読む）の段へ戻す。戻す段が消されていれば戻さず
//     訳「その優先度は消されたので戻せません」。戻す段が理由の必須なら、点より前に最後にその段へ変えた行の理由（note）で戻し、
//     無ければ訳「優先度を<段の名前>に戻す理由が残っていないので戻せません」。必須でない段へは理由なしで戻す（前の「中・高だけ」の決まりを外す）
//   AI に渡す項目の文：「- 優先度: <段の名前>」・理由の在るチケットは「- 優先度: <段の名前>（理由：…）」（前の「高でなければ中」を外す）
//   DB（migration 20261202100300_ticket_priority_restore.sql）：app.ticket_item_restore・app.ticket_brief_items を作り直す
import { describe, expect, it } from "vitest";
import { setupBody, type Person, type World } from "./ticket-body.harness.js";

const h = setupBody(["ticket-item-restore", "ticket-versions", "ticket-update"]);
const f = () => h.f;
type Change = Record<string, unknown>;
let w: World;
const GONE = "その優先度は消されたので戻せません";
const noReason = (name: string) => `優先度を${name}に戻す理由が残っていないので戻せません`;
async function line(ticketId: string, changes: Change[], by: Person | null = w.writer): Promise<void> {
  await f().admin.query(
    "insert into ticket_messages (tenant_id, ticket_id, kind, author_member_id, body, changes, created_by, updated_by) values ($1, $2, 'change', $3, '項目を変えました', $4::jsonb, $3, $3)",
    [w.tenantId, ticketId, by?.id ?? null, JSON.stringify(changes)],
  );
}
const addPrio = (key: string, name: string, o: { reason?: boolean; deleted?: boolean } = {}) =>
  f().admin.query(
    `insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position, deleted_at)
     values ($1, $2, $3, 'plum', 'up2', $4, 40, $5)`,
    [w.tenantId, key, name, o.reason ?? false, o.deleted ? new Date().toISOString() : null],
  );
/** チケットの優先度を直に入れる。入れる前に、その key が会社の生きた段に在ることを確かめる（優先度のマスタ〔K-1422〕が前提。
 *  表が無い木〔実装の前〕では、この確かめが試験の本体で落ちる＝準備の誤りにしない。低などの新しい key を tickets の古い check に当てない） */
async function setPrio(id: string, priority: string, reason: string | null = null): Promise<void> {
  const live = await f().admin.query(
    "select 1 from ticket_priorities p join tickets t on t.tenant_id = p.tenant_id where t.id = $1 and p.key = $2 and p.deleted_at is null",
    [id, priority],
  );
  expect(live.rowCount, `会社に段 ${priority} が在る`).toBe(1);
  await f().admin.query("update tickets set priority = $2, priority_reason = $3 where id = $1", [id, priority, reason]);
}
const row = async (id: string) =>
  (
    await f().admin.query<{ priority: string; priority_reason: string | null }>(
      "select priority, priority_reason from tickets where id = $1",
      [id],
    )
  ).rows[0]!;
interface Out {
  changed: boolean;
  restored: { field: string; name: string }[];
  skipped: { field: string; name: string; why: string }[];
}
const restore = async (id: string, from: number, to: number): Promise<Out> => {
  const r = await h.call(w.writer, "POST", `/tickets/${id}/item-changes/restore`, { body: { from, to } });
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as unknown as Out;
};
const fresh = async () => {
  w = await h.world("K1425");
  return h.ticket(w, { assignee: w.assignee });
};
const brief = async (id: string): Promise<string[]> =>
  (await f().admin.query<{ v: string }>("select app.ticket_brief_items($1) as v", [id])).rows[0]!.v.split("\n");

describe("戻す（restoreTicketItems）", () => {
  it("K1425-API-001 足した段へ戻す：低 → 最優先 → 低 の後、点 3 に戻すと最優先（key）に戻る・理由は空", async () => {
    const t = await fresh();
    await addPrio("p-top", "最優先");
    await setPrio(t.id, "low");
    await line(t.id, [{ field: "priority", from: "中", to: "低", from_key: "mid", to_key: "low" }]);
    await line(t.id, [{ field: "priority", from: "低", to: "最優先", from_key: "low", to_key: "p-top" }]);
    await line(t.id, [{ field: "priority", from: "最優先", to: "低", from_key: "p-top", to_key: "low" }]);
    const out = await restore(t.id, 3, 4);
    expect(out.restored.map((x) => x.field)).toEqual(["priority"]);
    expect(await row(t.id)).toEqual({ priority: "p-top", priority_reason: null });
  });
  it("K1425-API-002 前の形の行（key の無い 中・高）も読める：高 → 中 の後に点 2 へ戻すと、前に高へ変えた行の理由で高に戻る", async () => {
    const t = await fresh();
    await line(t.id, [{ field: "priority", from: "中", to: "高", note: "先方が急いでいる" }]);
    await line(t.id, [{ field: "priority", from: "高", to: "中" }]);
    const out = await restore(t.id, 2, 3);
    expect(out.restored.map((x) => x.field)).toEqual(["priority"]);
    expect(await row(t.id)).toEqual({ priority: "high", priority_reason: "先方が急いでいる" });
  });
  it("K1425-API-003 戻す段が消されている：優先度だけ戻さず訳「その優先度は消されたので戻せません」・同じ行の期限は戻る", async () => {
    const t = await fresh();
    await addPrio("p-gone", "消した段", { deleted: true });
    await f().admin.query("update tickets set due_on = (now() at time zone 'Asia/Tokyo')::date + 40 where id = $1", [
      t.id,
    ]);
    const due30 = (
      await f().admin.query<{ d: string }>("select ((now() at time zone 'Asia/Tokyo')::date + 30)::text as d")
    ).rows[0]!.d;
    const due40 = (
      await f().admin.query<{ d: string }>("select ((now() at time zone 'Asia/Tokyo')::date + 40)::text as d")
    ).rows[0]!.d;
    await line(t.id, [
      { field: "priority", from: "消した段", to: "中", from_key: "p-gone", to_key: "mid" },
      { field: "due_on", from: due30, to: due40, note: "延ばす" },
    ]);
    const out = await restore(t.id, 1, 2);
    expect(out.skipped).toEqual([{ field: "priority", name: "優先度", why: GONE }]);
    expect(out.restored.map((x) => x.field)).toEqual(["due_on"]);
    expect(await row(t.id)).toEqual({ priority: "mid", priority_reason: null });
    expect(
      (await f().admin.query<{ d: string }>("select due_on::text as d from tickets where id = $1", [t.id])).rows[0]!.d,
    ).toBe(due30);
  });
  it("K1425-API-004 理由の必須な足した段へ戻す：その段へ変えた行の理由が在れば理由つきで戻り、無ければ訳「優先度を<名前>に戻す理由が残っていないので戻せません」", async () => {
    const t = await fresh();
    await addPrio("p-must", "要確認", { reason: true });
    await line(t.id, [
      { field: "priority", from: "中", to: "要確認", from_key: "mid", to_key: "p-must", note: "先方の確認" },
    ]);
    await line(t.id, [{ field: "priority", from: "要確認", to: "中", from_key: "p-must", to_key: "mid" }]);
    await restore(t.id, 2, 3);
    expect(await row(t.id)).toEqual({ priority: "p-must", priority_reason: "先方の確認" });
    const t2 = await h.ticket(w, { assignee: w.assignee });
    await line(t2.id, [{ field: "priority", from: "要確認", to: "中", from_key: "p-must", to_key: "mid" }]);
    const out = await restore(t2.id, 1, 2);
    expect(out.skipped).toEqual([{ field: "priority", name: "優先度", why: noReason("要確認") }]);
    expect((await row(t2.id)).priority).toBe("mid");
  });
  it("K1425-API-005 戻した変更の行は今の段の名前で書かれ（中を「普通」に直した後は「普通」）、changes に key が入る", async () => {
    const t = await fresh();
    await f().admin.query("update ticket_priorities set name = '普通' where tenant_id = $1 and key = 'mid'", [
      w.tenantId,
    ]);
    await setPrio(t.id, "low");
    await line(t.id, [{ field: "priority", from: "普通", to: "低", from_key: "mid", to_key: "low" }]);
    await restore(t.id, 1, 2);
    const last = (await h.messages(t.id)).filter((m) => (m.changes ?? []).some((c) => c.field === "priority")).at(-1)!;
    expect(last.changes).toContainEqual(
      expect.objectContaining({ field: "priority", from: "低", to: "普通", from_key: "low", to_key: "mid" }),
    );
  });
});

describe("AI に渡す項目の文（app.ticket_brief_items）", () => {
  it("K1425-DB-001 段の名前で書く：低は「- 優先度: 低」・足した段は名前・名前を直した中は直した名前・理由の在る高は「- 優先度: 高（理由：…）」", async () => {
    const t = await fresh();
    await setPrio(t.id, "low");
    expect(await brief(t.id)).toContain("- 優先度: 低");
    await addPrio("p-top", "最優先");
    await setPrio(t.id, "p-top");
    expect(await brief(t.id)).toContain("- 優先度: 最優先");
    await f().admin.query("update ticket_priorities set name = '普通' where tenant_id = $1 and key = 'mid'", [
      w.tenantId,
    ]);
    await setPrio(t.id, "mid");
    expect(await brief(t.id)).toContain("- 優先度: 普通");
    await setPrio(t.id, "high", "先方の締めが明日");
    expect(await brief(t.id)).toContain("- 優先度: 高（理由：先方の締めが明日）");
  });
  it("K1425-DB-002 別の会社に同じ key の段が在っても、自分の会社の段の名前を書く（会社を混ぜない）", async () => {
    const t = await fresh();
    const mine = w;
    const other = await h.world("K1425 別の会社");
    await f().admin.query("update ticket_priorities set name = '他社の中' where tenant_id = $1 and key = 'mid'", [
      other.tenantId,
    ]);
    w = mine;
    expect(await brief(t.id)).toContain("- 優先度: 中");
    expect((await brief(t.id)).join("\n")).not.toContain("他社の中");
  });
});
