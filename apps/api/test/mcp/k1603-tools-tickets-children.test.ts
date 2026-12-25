// K-1603「MCP で親のチケットを開くと子が並ぶ・一覧を親で絞れる」の試験（道具の中身と、中で呼ぶ契約の口・本物の Postgres）。
// テストの名前の頭の行 ID（K1603-API-…）は 11_tickets/K-1603.md の行の表に 1 対 1 で結ぶ。土台は ./k1526.kit.ts（K-1526 と同じ）。
// 決める形：get_ticket の答えの data.children＝{ items: 子の並び, next_cursor }。子 1 件の鍵はちょうど
//   id・number・title・stage（{ id, name, key }）・assignee（{ id, display_name } か null）・due_on・overdue・parent_ticket_id。
//   子は listTickets（view all・parent＝親の id）を 1 回だけ呼んで読む（子の数に依らず口は getTicket と listTickets の 2 回・N+1 にしない）。
//   見えない子は返さない（一覧の口の行の守りのまま）。親が読めない（見えない・消した・無い）時は子を読みに行かない。
//   list_tickets の parent_ticket_id（uuid）は一覧の口の parent に渡す（その親の直の子だけ・孫は出ない）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { mkTicket, world } from "../features/F4/change-log.harness.js";
import { errOf, fx, hiddenScope, ready, run, sc, setDue, setupKit, tool, type Json } from "./k1526.kit.js";

setupKit();

const CHILD_KEYS = ["assignee", "due_on", "id", "number", "overdue", "parent_ticket_id", "stage", "title"];
const childrenOf = (r: { structuredContent?: Json }): Json =>
  (((r.structuredContent ?? {})["data"] ?? {}) as Json)["children"] as Json;
const itemsOf = (r: { structuredContent?: Json }): Json[] => (childrenOf(r)["items"] ?? []) as Json[];

describe("K-1603 get_ticket の子の並び", () => {
  it("K1603-API-001 親を開くと直の子の番号・題名・状態・担当・期限が並ぶ（孫は入れない・口は 2 回だけ）", async () => {
    await ready();
    const w = await world(fx(), "K1603-001");
    const parent = await mkTicket(fx(), w, { title: "親のチケット" });
    const a = await mkTicket(fx(), w, { title: "子 A", parent: parent.id });
    const b = await mkTicket(fx(), w, { title: "子 B", parent: parent.id, assignee: w.sato.id, stage: "done" });
    const c = await mkTicket(fx(), w, { title: "子 C", parent: parent.id, assignee: null });
    await mkTicket(fx(), w, { title: "孫", parent: a.id });
    await mkTicket(fx(), w, { title: "よその単体" });
    await setDue(a.id, "2030-01-15");
    const seen: string[] = [];
    const r = await run(tool("get_ticket"), w.boss, { ticket_id: parent.id }, seen);
    expect(r.isError ?? false).toBe(false);
    expect(seen).toEqual(["getTicket", "listTickets"]);
    expect(((sc(r)["data"] as Json)["ticket"] as Json)["id"]).toBe(parent.id);
    const items = itemsOf(r);
    expect(items.map((x) => x["id"]).sort()).toEqual([a.id, b.id, c.id].sort());
    for (const x of items) {
      expect(Object.keys(x).sort()).toEqual(CHILD_KEYS);
      expect(x["parent_ticket_id"]).toBe(parent.id);
    }
    const byId = new Map(items.map((x) => [x["id"], x]));
    expect(byId.get(a.id)).toMatchObject({
      number: a.number,
      title: "子 A",
      due_on: "2030-01-15",
      overdue: false,
      assignee: { id: w.boss.id, display_name: "高本" },
    });
    expect((byId.get(a.id)!["stage"] as Json)["key"]).toBe("doing");
    expect(byId.get(b.id)).toMatchObject({ number: b.number, assignee: { id: w.sato.id, display_name: "佐藤" } });
    expect((byId.get(b.id)!["stage"] as Json)["key"]).toBe("done");
    expect(byId.get(c.id)).toMatchObject({ assignee: null, due_on: null });
    expect(childrenOf(r)["next_cursor"]).toBeNull();
  });

  it("K1603-API-002 見えない子は並びに出さない（一覧の口の見える範囲のまま・在ることも漏らさない）", async () => {
    await ready();
    const w = await world(fx(), "K1603-002");
    const secret = await hiddenScope(w);
    const parent = await mkTicket(fx(), w, { title: "親のチケット" });
    const shown = await mkTicket(fx(), w, { title: "見える子", parent: parent.id });
    await mkTicket(fx(), w, { title: "見えない子", parent: parent.id, scope: secret, assignee: null });
    const r = await run(tool("get_ticket"), w.boss, { ticket_id: parent.id });
    expect(r.isError ?? false).toBe(false);
    expect(itemsOf(r).map((x) => x["id"])).toEqual([shown.id]);
    expect(JSON.stringify(sc(r))).not.toContain("見えない子");
  });

  it("K1603-API-003 子の無いチケットは空の並び（断りでない）と next_cursor null", async () => {
    await ready();
    const w = await world(fx(), "K1603-003");
    const t = await mkTicket(fx(), w, { title: "子の無いチケット" });
    const r = await run(tool("get_ticket"), w.boss, { ticket_id: t.id });
    expect(r.isError ?? false).toBe(false);
    expect(childrenOf(r)).toEqual({ items: [], next_cursor: null });
  });

  it("K1603-API-004 親が読めない（見えない・無い）時は子を読みに行かず、今の 404 の断りのまま", async () => {
    await ready();
    const w = await world(fx(), "K1603-004");
    const secret = await hiddenScope(w);
    const hidden = await mkTicket(fx(), w, { title: "見えない親", scope: secret, assignee: null });
    await mkTicket(fx(), w, { title: "見えない親の子", parent: hidden.id });
    for (const id of [hidden.id, "00000000-0000-4000-8000-000000000000"]) {
      const seen: string[] = [];
      const r = await run(tool("get_ticket"), w.boss, { ticket_id: id }, seen);
      expect(r.isError).toBe(true);
      expect(errOf(r)["status"]).toBe(404);
      expect(seen).toEqual(["getTicket"]);
      expect(JSON.stringify(r)).not.toContain("見えない親の子");
    }
  });

  it("K1603-API-005 子が 100 件を超えると 100 件で切り、続きの鍵を返す（list_tickets に view all・parent_ticket_id・cursor で続きが読める）", async () => {
    await ready();
    const w = await world(fx(), "K1603-005");
    const parent = await mkTicket(fx(), w, { title: "子の多い親" });
    await fx().admin.query(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, parent_ticket_id)
       select $1, $2, 'K1603-' || $5 || '-' || g, $3,
              (select id from ticket_stages where tenant_id = $1 and key = 'doing' and deleted_at is null),
              '多い子 ' || g, $4, $6
         from generate_series(1, 101) g`,
      [w.tenantId, w.root, w.kindId, w.boss.id, Math.random().toString(36).slice(2, 8), parent.id],
    );
    const seen: string[] = [];
    const r = await run(tool("get_ticket"), w.boss, { ticket_id: parent.id }, seen);
    expect(r.isError ?? false).toBe(false);
    expect(seen).toEqual(["getTicket", "listTickets"]);
    const first = itemsOf(r);
    expect(first).toHaveLength(100);
    const cursor = childrenOf(r)["next_cursor"];
    expect(typeof cursor).toBe("string");
    const rest = await run(tool("list_tickets"), w.boss, {
      view: "all",
      parent_ticket_id: parent.id,
      cursor,
    });
    expect(rest.isError ?? false).toBe(false);
    const more = (sc(rest)["data"] as Json[]).map((x) => x["id"]);
    expect(more).toHaveLength(1);
    expect(first.map((x) => x["id"])).not.toContain(more[0]);
  });
});

describe("K-1603 list_tickets を親で絞る", () => {
  it("K1603-API-010 parent_ticket_id を付けると、その親の直の子だけ（孫・ほかの親の子・単体は出ない）", async () => {
    await ready();
    const w = await world(fx(), "K1603-010");
    const parent = await mkTicket(fx(), w, { title: "親" });
    const other = await mkTicket(fx(), w, { title: "別の親" });
    const a = await mkTicket(fx(), w, { title: "子 A", parent: parent.id });
    const b = await mkTicket(fx(), w, { title: "子 B", parent: parent.id, assignee: w.sato.id });
    await mkTicket(fx(), w, { title: "孫", parent: a.id });
    await mkTicket(fx(), w, { title: "別の親の子", parent: other.id });
    const seen: string[] = [];
    const r = await run(tool("list_tickets"), w.boss, { view: "all", parent_ticket_id: parent.id }, seen);
    expect(r.isError ?? false).toBe(false);
    expect(seen).toEqual(["listTickets"]);
    const data = sc(r)["data"] as Json[];
    expect(data.map((x) => x["id"]).sort()).toEqual([a.id, b.id].sort());
    for (const x of data) expect(x["parent_ticket_id"]).toBe(parent.id);
  });

  it("K1603-API-011 入力の形：parent_ticket_id は字で、description に uuid（識別子の印）・必須でない・ほかの欄はそのまま", async () => {
    await ready();
    const t = tool("list_tickets");
    const p = t.inputSchema.properties["parent_ticket_id"];
    expect(p?.type).toBe("string");
    expect(/uuid/i.test(p?.description ?? "")).toBe(true);
    expect(t.inputSchema.required ?? []).toEqual([]);
    expect(t.inputSchema.properties["parent"]).toBeUndefined();
    for (const k of ["view", "q", "scope_id", "kind_id", "stage_id", "assignee_id", "done", "cursor", "limit", "sort"])
      expect(t.inputSchema.properties[k]).toBeDefined();
  });

  it("K1603-API-012 見えない親で絞ると 0 件（子が見えても、見えない親の存在を答えない）", async () => {
    await ready();
    const w = await world(fx(), "K1603-012");
    const secret = await hiddenScope(w);
    const hidden = await mkTicket(fx(), w, { title: "見えない親", scope: secret, assignee: null });
    await mkTicket(fx(), w, { title: "見える所の子", parent: hidden.id });
    const r = await run(tool("list_tickets"), w.boss, { view: "all", parent_ticket_id: hidden.id });
    expect(r.isError ?? false).toBe(false);
    expect(sc(r)["data"]).toEqual([]);
  });

  it("K1603-API-013 parent_ticket_id を付けない時は口に parent を送らない（今までの一覧のまま）", async () => {
    await ready();
    const w = await world(fx(), "K1603-013");
    const parent = await mkTicket(fx(), w, { title: "親" });
    const child = await mkTicket(fx(), w, { title: "子", parent: parent.id });
    const r = await run(tool("list_tickets"), w.boss, { view: "all" });
    const ids = (sc(r)["data"] as Json[]).map((x) => x["id"]);
    expect(ids).toContain(parent.id);
    expect(ids).toContain(child.id);
  });
});
