// K-1529「MCP の道具（M4・6 個）：記録」の試験（本物の DB・本物の行の守り・MCP の口 /mcp を JSON-RPC で叩く）。
//   行 ID（K1529-API-…）は 11_tickets/K-1529.md の表と 1 対 1。道具の本体は apps/api/src/mcp/tools/records.ts（export const tools）。
//   道具は今の口を中で呼ぶだけ（K-1516 の形）なので、答えの中身は同じ人が画面の口（/api/v1/…）で読んだ答えと同じかで見る。
//   土台（K-1516 が作る・md の「依存の理由」に形を書いた）：apps/api/test/mcp/mcp.harness.ts の setupMcp
//     setupMcp(f: () => Fixture, hookFiles) → { list(p), call(p, name, args), closeGroup(tenantId, group) }
//       list  ＝ tools/list の道具（name・title・annotations・_meta）
//       call  ＝ tools/call の答え { isError, text（content の字をつないだ物）, structured（structuredContent） }
//       closeGroup ＝ その会社のプランでトグルのまとまり（D-191.7 の 12 の名前）を閉じる。返す関数で開け直す（finally で必ず呼ぶ）
//   チケット・本文の版・項目の変更の行は K-432 の土台 ticket-body.harness.ts で DB に直に入れる。画面の口との比べもこの土台の call で叩く。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { beforeAll, describe, expect, it } from "vitest";
import { KanameError } from "@kaname/errors";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { setupBody, docOf, type Json, type Person, type World } from "../features/F4/ticket-body.harness.js";
import { jstDay } from "../jst-clock.js";
import { setupMcp } from "./mcp.harness.js";
import { tools as RECORD_TOOLS } from "../../src/mcp/tools/records.js";
import { CARD_URIS } from "../../src/mcp/cards/uris.js";

const h = setupBody(["ticket-versions", "ticket-item-restore", "ticket-update", "audit", "delegate", "stopped"]);
const f = () => h.f;
const mcp = setupMcp(f, ["ticket-versions", "ticket-item-restore", "ticket-update", "audit", "delegate", "stopped"]);

const NAMES = [
  "list_ticket_versions",
  "restore_ticket_version",
  "list_ticket_item_changes",
  "restore_ticket_items",
  "list_ticket_runs",
  "list_audit_events",
] as const;
const READS = ["list_ticket_versions", "list_ticket_item_changes", "list_ticket_runs", "list_audit_events"] as const;
const RESTORES = ["restore_ticket_version", "restore_ticket_items"] as const;
const PLAN_OFF = "いまのプランでは使えません";
const msg = (code: string) => new KanameError(code).entry.message;

let w: World;
let JD: string, CS: string;
let admin: Person, mgr: Person, worker: Person, other: Person, viewer: Person, req0: Person;
let tJD: string, tCS: string, tGone: string;
const E: Record<string, string> = {};

const one = async (sql: string, p: unknown[] = []) => (await f().admin.query<{ v: string }>(sql, p)).rows[0]!.v;
const count = (sql: string, p: unknown[] = []) => h.count(sql, p);
/** 会社の役（tenant_memberships）とグループの役（scope_memberships）を入れる */
async function joinAs(p: Person, role: string, scope: string, groupRole = "member"): Promise<void> {
  await f().admin.query(
    "insert into tenant_memberships (tenant_id, member_id, role, status) values ($1, $2, $3, 'active')",
    [p.tenantId, p.id, role],
  );
  await f().admin.query(
    `insert into scope_memberships (tenant_id, scope_id, member_id, role, is_primary) values ($1, $2, $3, $4, true)
     on conflict (member_id, scope_id) do update set role = excluded.role, deleted_at = null`,
    [p.tenantId, scope, p.id, groupRole],
  );
}
const scopeOf = (name: string, prefix: string) =>
  one("insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, $3, $4) returning id as v", [
    w.tenantId,
    w.rootScope,
    name,
    prefix,
  ]);
const ticketIn = async (scope: string, title: string) => {
  const stage = await one("select id as v from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null", [
    w.tenantId,
  ]);
  return one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, due_on, created_by, updated_by)
     values ($1, $2, '', $3, $4, $5, $6, $7, $7) returning id as v`,
    [w.tenantId, scope, w.kindId, stage, title, jstDay(30), admin.id],
  );
};
async function ev(o: { actor: Person | null; action: string; type?: string; target?: string | null; payload?: object; sec: number }) {
  return one(
    `insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, payload, occurred_at)
     values ($1, $2, 'member', $3, $4, $5, $6, now() - make_interval(secs => $7)) returning id as v`,
    [w.tenantId, o.actor?.id ?? null, o.action, o.type ?? "tickets", o.target ?? null, o.payload ?? {}, 1000 - o.sec],
  );
}
/** 画面の口で同じ人が読んだ答え（体のまま） */
const web = async (p: Person, path: string) => (await h.json(await h.call(p, "GET", path))) as Json;
const entryIds = (x: unknown) => ((x as { data: { entries: { id: string }[] } }).data.entries ?? []).map((e) => e.id);
const sorted = (a: string[]) => [...a].sort();

beforeAll(async () => {
  w = await h.world("K1529");
  JD = await scopeOf("受託開発", "JD");
  CS = await scopeOf("サポート", "CS");
  admin = await f().person(w.tenantId, w.rootScope, { name: "高本 聖斗", ticketAbility: "edit", role: "admin" });
  await joinAs(admin, "admin", w.rootScope, "manager");
  mgr = await f().person(w.tenantId, CS, { name: "佐藤 花子", ticketAbility: "edit", role: "manager" });
  await joinAs(mgr, "manager", CS, "manager");
  worker = await f().person(w.tenantId, JD, { name: "鈴木 一郎", ticketAbility: "edit" });
  await joinAs(worker, "member", JD);
  other = await f().person(w.tenantId, CS, { name: "田中 美咲", ticketAbility: "edit" });
  await joinAs(other, "member", CS);
  viewer = await f().person(w.tenantId, JD, { name: "山口 健", ticketAbility: "view", role: "viewer" });
  await joinAs(viewer, "viewer", JD, "viewer");
  req0 = await f().person(w.tenantId, w.rootScope, { name: "先方の人", role: "requester" });
  await joinAs(req0, "requester", w.rootScope);
  tJD = await ticketIn(JD, "受託の請求");
  tCS = await ticketIn(CS, "サポートの返事");
  tGone = await ticketIn(JD, "消したチケット");
  // 記録の行（新しい順に s の大きい物が後）
  E["mine"] = await ev({ actor: worker, action: "tickets.update", target: tJD, sec: 10 }); // 自分の操作・見えるチケット
  E["mineCS"] = await ev({ actor: worker, action: "ticket_message.create", target: tCS, sec: 20 }); // 自分の操作・見えないチケット
  E["otherJD"] = await ev({ actor: other, action: "tickets.update", target: tJD, sec: 30 }); // 他人の操作・見えるチケット
  E["otherCS"] = await ev({ actor: other, action: "tickets.update", target: tCS, sec: 40 }); // 他人の操作・見えないチケット
  E["perm"] = await ev({ actor: admin, action: "member.role_change", type: "members", target: worker.id, payload: { scope_id: JD, from: "manager", to: "member" }, sec: 50 }); // 管理者の操作（人が対象）
  E["claude"] = await ev({ actor: worker, action: "tickets.update", target: tJD, payload: { via: "claude" }, sec: 60 }); // Claude から
  E["gone"] = await ev({ actor: admin, action: "tickets.delete", target: tGone, sec: 70 }); // 消したチケット（他人が消した）
  await f().admin.query("update tickets set deleted_at = now() where id = $1", [tGone]);
}, 60_000);

/** 版 1〜3 の本文を持つチケット（書ける人は w.writer・JD でなく根のグループ） */
const history = async () => {
  const t = await h.ticket(w);
  await h.seedBody(t.id, [docOf("月末の請求を出す"), docOf("佐藤の直し"), docOf("鈴木の直し")], {
    by: [w.writer, w.assignee, w.writer],
  });
  return t.id;
};
/** 期限が 30 日後 → 40 日後に変わった履歴を持つチケット（点 1〜2） */
const dueMoved = async () => {
  const t = await h.ticket(w);
  await f().admin.query("update tickets set due_on = $2 where id = $1", [t.id, jstDay(40)]);
  await h.seedChange(t.id, [{ field: "due_on", from: jstDay(30), to: jstDay(40), note: "延ばす" }], w.writer);
  return t.id;
};
const dueOf = async (id: string) => one("select to_char(due_on, 'YYYY-MM-DD') as v from tickets where id = $1", [id]);
const runIn = (ticket: string, status: string, ago: number) =>
  one(
    `insert into action_runs (tenant_id, scope_id, ticket_id, phase, status_id, started_at, created_at, created_by)
     values ($1, $2, $3, 'make', $4, now() - make_interval(secs => $5), now() - make_interval(secs => $5), $6) returning id as v`,
    [w.tenantId, w.rootScope, ticket, status, ago, w.writer.id],
  );

describe("K-1529 MCP の道具：記録（M4）", () => {
  it("K1529-API-001 道具の型：records.ts は 6 つちょうど・tools/list に 6 つが題・読むだけ・戻せないの印・カードつきで並ぶ", async () => {
    expect(RECORD_TOOLS.map((t) => t.name).sort()).toEqual([...NAMES].sort());
    const list = await mcp.list(w.writer);
    const by = new Map(list.map((t) => [t.name, t]));
    for (const n of NAMES) {
      const t = by.get(n);
      expect(t, n).toBeDefined();
      expect(t!.title ?? "", n).toMatch(/[ぁ-んァ-ン一-龥]/);
      expect(t!.annotations?.destructiveHint ?? false, n).toBe(false);
    }
    for (const n of READS) expect(by.get(n)!.annotations?.readOnlyHint, n).toBe(true);
    for (const n of RESTORES) expect(by.get(n)!.annotations?.readOnlyHint ?? false, n).toBe(false);
    const uri = (n: string) => (by.get(n)!._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri;
    expect(uri("list_audit_events")).toBe(CARD_URIS.log);
    expect(uri("restore_ticket_version")).toBe(CARD_URIS.confirm);
    expect(uri("restore_ticket_items")).toBe(CARD_URIS.confirm);
    for (const n of ["list_ticket_versions", "list_ticket_item_changes", "list_ticket_runs"]) expect(uri(n), n).toBeUndefined();
    // 戻す 2 つは Claude がそのまま呼べる（カードの中だけの道具にしない）
    for (const n of RESTORES) {
      const vis = (by.get(n)!._meta as { ui?: { visibility?: string[] } } | undefined)?.ui?.visibility;
      expect(vis === undefined || vis.includes("model"), n).toBe(true);
    }
  });

  it("K1529-API-002 プラン：まとまり「記録」を閉じると読む 4 つは「いまのプランでは使えません」で何も返さない・戻す 2 つは閉じない", async () => {
    const id = await history();
    const open = await mcp.closeGroup(w.tenantId, "記録");
    try {
      for (const n of READS) {
        const r = await mcp.call(n === "list_audit_events" ? admin : w.writer, n, n === "list_audit_events" ? {} : { ticket_id: id });
        expect(r.isError, n).toBe(true);
        expect(r.text, n).toContain(PLAN_OFF);
        expect(r.structured ?? null, n).toBeNull();
      }
      const ok = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
      expect(ok.isError).toBe(false);
    } finally {
      await open();
    }
  });

  it("K1529-API-003 プラン：まとまり「更新」を閉じると戻す 2 つは断り、版も項目も変わらず記録の行も増えない・読む 4 つは閉じない", async () => {
    const id = await history();
    const due = await dueMoved();
    const audits0 = await count("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]);
    const open = await mcp.closeGroup(w.tenantId, "更新");
    try {
      const a = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
      const b = await mcp.call(w.writer, "restore_ticket_items", { ticket_id: due, from: 1, to: 2 });
      for (const r of [a, b]) {
        expect(r.isError).toBe(true);
        expect(r.text).toContain(PLAN_OFF);
      }
      expect((await h.versionRows(id)).length).toBe(3);
      expect(await dueOf(due)).toBe(jstDay(40));
      expect(await count("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId])).toBe(audits0);
      expect((await mcp.call(w.writer, "list_ticket_versions", { ticket_id: id })).isError).toBe(false);
    } finally {
      await open();
    }
  });
});

describe("list_ticket_versions・restore_ticket_version（本文の版）", () => {
  it("K1529-API-004 版を読む：答えは画面の口 GET /tickets/:id/versions と同じ（新しい順 3・2・1・from と to の text・meta.can_restore）", async () => {
    const id = await history();
    const r = await mcp.call(w.writer, "list_ticket_versions", { ticket_id: id });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(w.writer, `/tickets/${id}/versions`));
    expect((r.structured as { data: { versions: { version: number }[] } }).data.versions.map((v) => v.version)).toEqual([3, 2, 1]);
    const ft = await mcp.call(w.writer, "list_ticket_versions", { ticket_id: id, from: 1, to: 3 });
    expect(ft.structured).toEqual(await web(w.writer, `/tickets/${id}/versions?from=1&to=3`));
  });

  it("K1529-API-005 表記ゆらぎ：ticket_id の大文字・前後の空白と、版の番号の全角（１・３）や字の数（\"3\"）は、そろえてから口を呼ぶ（同じ答え）", async () => {
    const id = await history();
    const want = await web(w.writer, `/tickets/${id}/versions?from=1&to=3`);
    const r = await mcp.call(w.writer, "list_ticket_versions", { ticket_id: `  ${id.toUpperCase()} `, from: "１", to: "3" });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(want);
    const v = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: ` ${id.toUpperCase()}`, version: "１", current_version: "３" });
    expect(v.isError).toBe(false);
    expect((await h.versionRows(id)).length).toBe(4);
  });

  it("K1529-API-006 入力の誤り：ticket_id が uuid でない（EG-1）・版が 0・負・小数・字は、口を呼ばずに欄の名前つきで断る", async () => {
    const id = await history();
    const bad: Record<string, unknown>[] = [
      { ticket_id: "EG-1" },
      { ticket_id: id, from: 0 },
      { ticket_id: id, to: -1 },
      { ticket_id: id, from: 1.5 },
      { ticket_id: id, to: "三" },
    ];
    for (const a of bad) {
      const r = await mcp.call(w.writer, "list_ticket_versions", a);
      expect(r.isError, JSON.stringify(a)).toBe(true);
      expect(r.text, JSON.stringify(a)).toMatch(/ticket_id|from|to/);
    }
    const r = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1 });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("current_version");
    expect((await h.versionRows(id)).length).toBe(3);
  });

  it("K1529-API-007 見つからない：無いチケット・別の会社のチケット・見えないチケット・消したチケットは、どれも同じ字（E-PAGE-001）で番号も題名も出さない", async () => {
    const id = await history();
    const texts: string[] = [];
    texts.push((await mcp.call(w.writer, "list_ticket_versions", { ticket_id: "00000000-0000-4000-8000-000000000000" })).text);
    texts.push((await mcp.call(w.outsider, "list_ticket_versions", { ticket_id: id })).text);
    texts.push((await mcp.call(other, "list_ticket_versions", { ticket_id: tJD })).text);
    texts.push((await mcp.call(worker, "list_ticket_versions", { ticket_id: tGone })).text);
    for (const t of texts) expect(t).toContain(msg("E-PAGE-001"));
    expect(new Set(texts).size).toBe(1);
    expect(texts.join("")).not.toMatch(/受託の請求|消したチケット|請求書を送る/);
  });

  it("K1529-API-008 本文を版に戻す：新しい版 4 が版 1 の中身で増え（前の版は消えない）、やり取りの 1 行と証跡は押した本人・Claude からの印つき", async () => {
    const id = await history();
    const r = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({ data: { version: 4, changed: true } });
    const vs = await h.versionRows(id);
    expect(vs.map((v) => v.version)).toEqual([1, 2, 3, 4]);
    expect((await h.bodyRow(id))!.body.text).toBe("月末の請求を出す");
    const m = await h.messages(id);
    expect(m.at(-1)!.author_member_id).toBe(w.writer.id);
    const a = await h.audits(w.tenantId, "ticket.body.restore", id);
    expect(a).toHaveLength(1);
    expect(a[0]!.payload).toMatchObject({ from_version: 3, to_version: 4, restored_from: 1, via: "claude" });
    expect(await one("select actor_member_id::text as v from audit_events where tenant_id = $1 and action = 'ticket.body.restore' and target_id = $2", [w.tenantId, id])).toBe(w.writer.id);
  });

  it("K1529-API-009 戻せない本文：今見ている版が古い（E-SEC-004）・戻す先が今と同じ（E-SEC-020）・完了した（E-SEC-005）は、正本の文で断り、版も証跡も増えない", async () => {
    const a = await history();
    const old = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: a, version: 1, current_version: 2 });
    expect(old.isError).toBe(true);
    expect(old.text).toContain(msg("E-SEC-004"));
    const same = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: a, version: 3, current_version: 3 });
    expect(same.isError).toBe(true);
    expect(same.text).toContain(msg("E-SEC-020"));
    const b = await history();
    await h.finish(b);
    const done = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: b, version: 1, current_version: 3 });
    expect(done.isError).toBe(true);
    expect(done.text).toContain(msg("E-SEC-005"));
    for (const id of [a, b]) {
      expect((await h.versionRows(id)).length).toBe(3);
      expect(await h.audits(w.tenantId, "ticket.body.restore", id)).toHaveLength(0);
    }
  });

  it("K1529-API-010 役割：見るだけの人は版を読めるが、戻すは断られて版も証跡も増えない（判定は今の口の入口のまま）", async () => {
    const id = await history();
    expect((await mcp.call(w.viewer, "list_ticket_versions", { ticket_id: id })).isError).toBe(false);
    const r = await mcp.call(w.viewer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
    expect(r.isError).toBe(true);
    expect((await h.versionRows(id)).length).toBe(3);
    expect(await h.audits(w.tenantId, "ticket.body.restore", id)).toHaveLength(0);
  });

  it("K1529-API-011 操作の揺れ：同じ戻すを 2 回続けて呼ぶと、2 回目は E-SEC-004 で断り、版は 1 つだけ増える", async () => {
    const id = await history();
    const args = { ticket_id: id, version: 1, current_version: 3 };
    const [x, y] = [await mcp.call(w.writer, "restore_ticket_version", args), await mcp.call(w.writer, "restore_ticket_version", args)];
    expect(x.isError).toBe(false);
    expect(y.isError).toBe(true);
    expect(y.text).toContain(msg("E-SEC-004"));
    expect((await h.versionRows(id)).length).toBe(4);
  });

  it("K1529-API-012 失敗：版の行を書く所で DB が落ちる → E-PAGE-003 の文で断り、本文・版・やり取り・証跡は前のまま。戻れば同じ呼び出しが通る", async () => {
    const id = await history();
    const body0 = JSON.stringify(await h.bodyRow(id));
    const undo = await h.breakInsert("ticket_section_versions", `new.ticket_id = '${id}'`);
    try {
      const r = await mcp.call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
      expect(r.isError).toBe(true);
      expect(r.text).toContain(msg("E-PAGE-003"));
    } finally {
      await undo();
    }
    expect(JSON.stringify(await h.bodyRow(id))).toBe(body0);
    expect((await h.versionRows(id)).length).toBe(3);
    expect(await h.messages(id)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "ticket.body.restore", id)).toHaveLength(0);
    expect((await mcp.call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 })).isError).toBe(false);
  });
});

describe("list_ticket_item_changes・restore_ticket_items（項目の変わり）", () => {
  it("K1529-API-013 項目の変わりを読む：答えは画面の口 GET /tickets/:id/item-changes と同じ（点・正味の変わり・戻せる印）。from・to もそのまま渡す", async () => {
    const id = await dueMoved();
    const r = await mcp.call(w.writer, "list_ticket_item_changes", { ticket_id: id });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(w.writer, `/tickets/${id}/item-changes`));
    const d = (r.structured as { data: { diff: { field: string; restorable: boolean }[] } }).data;
    expect(d.diff).toEqual([expect.objectContaining({ field: "due_on", restorable: true })]);
    expect((await mcp.call(w.writer, "list_ticket_item_changes", { ticket_id: id, from: 1, to: 2 })).structured).toEqual(
      await web(w.writer, `/tickets/${id}/item-changes?from=1&to=2`),
    );
  });

  it("K1529-API-014 項目を点の形に戻す：期限が 30 日後に戻り、答えの restored に due_on・DB を読み直しても 30 日後・変わりの読み（画面の口と同じ）・証跡 ticket.item_restore は Claude からの印つき", async () => {
    const id = await dueMoved();
    const r = await mcp.call(w.writer, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({ data: { changed: true, restored: [expect.objectContaining({ field: "due_on" })] } });
    expect(await dueOf(id)).toBe(jstDay(30));
    const again = await mcp.call(w.writer, "list_ticket_item_changes", { ticket_id: id });
    expect(again.structured).toEqual(await web(w.writer, `/tickets/${id}/item-changes`));
    const a = await h.audits(w.tenantId, "ticket.item_restore", id);
    expect(a).toHaveLength(1);
    expect(a[0]!.payload).toMatchObject({ via: "claude" });
  });

  it("K1529-API-015 戻せない項目：先に変えられた（点 3 が在るのに to 2＝E-ITM-002）・戻す物が無い（from が to 以上＝E-ITM-003）は正本の文で断り、期限は 50 日後のまま", async () => {
    const id = await dueMoved();
    await f().admin.query("update tickets set due_on = $2 where id = $1", [id, jstDay(50)]);
    await h.seedChange(id, [{ field: "due_on", from: jstDay(40), to: jstDay(50) }], w.assignee);
    const stale = await mcp.call(w.writer, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    expect(stale.isError).toBe(true);
    expect(stale.text).toContain(msg("E-ITM-002"));
    const none = await mcp.call(w.writer, "restore_ticket_items", { ticket_id: id, from: 3, to: 3 });
    expect(none.isError).toBe(true);
    expect(none.text).toContain(msg("E-ITM-003"));
    expect(await dueOf(id)).toBe(jstDay(50));
  });

  it("K1529-API-016 役割と見え方：見るだけの人は変わりを読めるが戻すは断る・見えない人は読むも戻すも E-PAGE-001 の字。期限は変わらない", async () => {
    const id = await dueMoved();
    expect((await mcp.call(w.viewer, "list_ticket_item_changes", { ticket_id: id })).isError).toBe(false);
    const v = await mcp.call(w.viewer, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    expect(v.isError).toBe(true);
    const o1 = await mcp.call(w.outsider, "list_ticket_item_changes", { ticket_id: id });
    const o2 = await mcp.call(w.outsider, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    for (const r of [o1, o2]) {
      expect(r.isError).toBe(true);
      expect(r.text).not.toContain("請求書を送る");
    }
    expect(o1.text).toContain(msg("E-PAGE-001"));
    expect(await dueOf(id)).toBe(jstDay(40));
  });
});

describe("list_ticket_runs（実行の記録）", () => {
  it("K1529-API-017 実行の記録を読む：答えは画面の口 GET /tickets/:id/runs と同じ（新しい順〔作った時の降順〕・止まった理由の種類 reason_kind つき）", async () => {
    const t = await h.ticket(w);
    const oldRun = await runIn(t.id, "stopped", 600);
    const newRun = await runIn(t.id, "running", 60);
    const r = await mcp.call(w.writer, "list_ticket_runs", { ticket_id: t.id });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(w.writer, `/tickets/${t.id}/runs`));
    const runs = (r.structured as { data: { id: string }[] }).data;
    expect(runs.map((x) => x.id)).toEqual([newRun, oldRun]);
    expect(runs[1]).toHaveProperty("reason_kind");
  });

  it("K1529-API-018 数と並べ方：limit・sort はそのまま口に渡し（答えは画面の口と同じ・meta.total は 2）。実行の無いチケットは空の並びで断らない", async () => {
    const t = await h.ticket(w);
    await runIn(t.id, "stopped", 600);
    await runIn(t.id, "stopped", 300);
    const p1 = await mcp.call(w.writer, "list_ticket_runs", { ticket_id: t.id, limit: 1 });
    expect(p1.isError).toBe(false);
    expect(p1.structured).toEqual(await web(w.writer, `/tickets/${t.id}/runs?limit=1`));
    expect((p1.structured as { meta: { total: number } }).meta.total).toBe(2);
    const empty = await h.ticket(w);
    const e = await mcp.call(w.writer, "list_ticket_runs", { ticket_id: empty.id });
    expect(e.isError).toBe(false);
    expect((e.structured as { data: unknown[] }).data).toEqual([]);
  });

  it("K1529-API-019 見えないチケットの実行：別の会社の人は E-PAGE-001 の字で、実行の id も数も出さない", async () => {
    const t = await h.ticket(w);
    const id = await runIn(t.id, "running", 30);
    const r = await mcp.call(w.outsider, "list_ticket_runs", { ticket_id: t.id });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(msg("E-PAGE-001"));
    expect(r.text).not.toContain(id);
  });
});

describe("list_audit_events（操作の記録・D-191.12 でメンバーに広げる）", () => {
  it("K1529-API-020 管理者：会社の全部（scope all）。答えは画面の口 GET /audit_events と同じ", async () => {
    const r = await mcp.call(admin, "list_audit_events", {});
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(admin, "/audit_events"));
    const s = r.structured as { data: { scope: string } };
    expect(s.data.scope).toBe("all");
    expect(entryIds(r.structured)).toEqual(expect.arrayContaining(Object.values(E)));
  });

  it("K1529-API-021 マネージャー：自分のグループ（サポート）のチケットの行とグループの人の行だけ（scope groups・前のまま）", async () => {
    const r = await mcp.call(mgr, "list_audit_events", {});
    expect((r.structured as { data: { scope: string } }).data.scope).toBe("groups");
    expect(sorted(entryIds(r.structured))).toEqual(sorted([E["mineCS"]!, E["otherJD"]!, E["otherCS"]!]));
  });

  it("K1529-API-022 メンバー：自分の操作と見られるチケットの行だけ（scope self）。他人が見えないチケットにした操作・人が対象の行・他人が消したチケットの行は出ない。画面の口も同じ", async () => {
    const want = sorted([E["mine"]!, E["mineCS"]!, E["otherJD"]!, E["claude"]!]);
    const r = await mcp.call(worker, "list_audit_events", {});
    expect(r.isError).toBe(false);
    expect((r.structured as { data: { scope: string } }).data.scope).toBe("self");
    expect(sorted(entryIds(r.structured))).toEqual(want);
    const g = await h.call(worker, "GET", "/audit_events");
    expect(g.status).toBe(200);
    expect(sorted(entryIds(await h.json(g)))).toEqual(want);
  });

  it("K1529-API-023 閲覧のみ：メンバーと同じ範囲（自分の操作と見られるチケット）・scope self。依頼する側（先方の人）は画面の口で 403・記録の行を 1 つも返さない", async () => {
    const r = await mcp.call(viewer, "list_audit_events", {});
    expect(r.isError).toBe(false);
    expect((r.structured as { data: { scope: string } }).data.scope).toBe("self");
    expect(sorted(entryIds(r.structured))).toEqual(sorted([E["mine"]!, E["otherJD"]!, E["claude"]!]));
    const g = await h.call(req0, "GET", "/audit_events");
    expect(g.status).toBe(403);
    expect((await h.json(g)).data).toBeUndefined();
  });

  it("K1529-API-024 メンバーの絞り：見えないチケットを ticket_id で指す・他人を member_id で指すと、範囲の外の行は 0 件で断らない（在るかを漏らさない）。見えるチケットを指せば他人の行も出る", async () => {
    const a = await mcp.call(worker, "list_audit_events", { ticket_id: tCS });
    expect(a.isError).toBe(false);
    expect(entryIds(a.structured)).toEqual([E["mineCS"]]);
    const b = await mcp.call(worker, "list_audit_events", { member_id: other.id });
    expect(entryIds(b.structured)).toEqual([E["otherJD"]]);
    const c = await mcp.call(worker, "list_audit_events", { ticket_id: tGone });
    expect(entryIds(c.structured)).toEqual([]);
    const d = await mcp.call(worker, "list_audit_events", { kind: "perm" });
    expect(entryIds(d.structured)).toEqual([]);
  });

  it("K1529-API-025 Claude からの印：payload.via が claude の行は 1 行の via が \"claude\"・ほかは null。画面の口の答えも同じ鍵", async () => {
    const r = await mcp.call(admin, "list_audit_events", {});
    const es = (r.structured as { data: { entries: { id: string; via: string | null }[] } }).data.entries;
    expect(es.find((e) => e.id === E["claude"])!.via).toBe("claude");
    expect(es.find((e) => e.id === E["mine"])!.via).toBeNull();
    const g = (await web(admin, "/audit_events")) as { data: { entries: { id: string; via: string | null }[] } };
    expect(g.data.entries.find((e) => e.id === E["claude"])!.via).toBe("claude");
  });

  it("K1529-API-026 続きとことば：メンバーが limit 1 で読み進めても範囲の外の行は出ない・ことば（q）で他人の見えない行を指しても 0 件", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i++) {
      const r = await mcp.call(worker, "list_audit_events", cursor ? { limit: 1, cursor } : { limit: 1 });
      const d = (r.structured as { data: { entries: { id: string }[]; next_cursor: string | null } }).data;
      seen.push(...d.entries.map((e) => e.id));
      cursor = d.next_cursor;
      if (!cursor) break;
    }
    expect(sorted(seen)).toEqual(sorted([E["mine"]!, E["mineCS"]!, E["otherJD"]!, E["claude"]!]));
    const q = await mcp.call(worker, "list_audit_events", { q: "田中" });
    expect(entryIds(q.structured)).toEqual([E["otherJD"]]);
  });

  it("K1529-API-027 入力の誤り：知らない札・日時でない from・100 を超える limit は E-AUD-001 の文で断る。member_id の大文字と空白はそろえて通す", async () => {
    for (const a of [{ kind: "zzz" }, { from: "きのう" }, { limit: 101 }]) {
      const r = await mcp.call(admin, "list_audit_events", a);
      expect(r.isError, JSON.stringify(a)).toBe(true);
      expect(r.text, JSON.stringify(a)).toContain(msg("E-AUD-001"));
    }
    const r = await mcp.call(admin, "list_audit_events", { member_id: ` ${other.id.toUpperCase()} ` });
    expect(r.isError).toBe(false);
    expect(sorted(entryIds(r.structured))).toEqual(sorted([E["otherJD"]!, E["otherCS"]!]));
  });

  it("K1529-API-028 期間：from と to の間だけ（メンバーの範囲の中で）", async () => {
    const at = await one("select to_char(occurred_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') as v from audit_events where id = $1", [E["otherJD"]!]);
    const r = await mcp.call(worker, "list_audit_events", { from: at, to: new Date(Date.parse(at) + 1000).toISOString() });
    expect(entryIds(r.structured)).toEqual([E["otherJD"]]);
  });

  it("K1529-API-029 DB の 2 層目：app.audit_scope_kind() はメンバー・閲覧のみで self・依頼する側で null。app.audit_list を直に呼んでもメンバーは範囲の中だけ・依頼する側は 42501", async () => {
    const ctx = (p: Person, role: string): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: role as TenantContext["role"], stepUpAt: null });
    const kind = (p: Person, role: string) =>
      withTenant(f().pool, ctx(p, role), async (cl) => (await cl.query<{ v: string | null }>("select app.audit_scope_kind() as v")).rows[0]!.v);
    expect(await kind(worker, "member")).toBe("self");
    expect(await kind(viewer, "viewer")).toBe("self");
    expect(await kind(req0, "requester")).toBeNull();
    const ids = await withTenant(f().pool, ctx(worker, "member"), async (cl) =>
      (await cl.query<{ id: string }>("select l.id from app.audit_list(null, null, null, null, null, null, null, 50) l")).rows.map((x) => x.id),
    );
    expect(sorted(ids)).toEqual(sorted([E["mine"]!, E["mineCS"]!, E["otherJD"]!, E["claude"]!]));
    await expect(
      withTenant(f().pool, ctx(req0, "requester"), (cl) => cl.query("select * from app.audit_list(null, null, null, null, null, null, null, 50)")),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("K1529-API-030 上限：記録を読む口の 1 分あたりの上限を超えると、道具も同じ上限で断り（429 の文）、記録を読まない", async () => {
    h.limit("listAuditEvents", 1);
    try {
      expect((await mcp.call(admin, "list_audit_events", {})).isError).toBe(false);
      const r = await mcp.call(admin, "list_audit_events", {});
      expect(r.isError).toBe(true);
      expect(r.structured ?? null).toBeNull();
    } finally {
      h.limit("listAuditEvents", 100_000);
    }
  });
});
