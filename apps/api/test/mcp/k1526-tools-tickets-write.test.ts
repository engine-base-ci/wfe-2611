// K-1526「MCP の道具（M1・13 個）：チケット本体」の単体の試験の後半（直す・本文・完了・消す・戻す・つながり・共通の断り：行 040〜101）。
// 行 ID（K1526-API-…）は 11_tickets/K-1526.md の行の表に 1 対 1。道具と答えの形は k1526-tools-tickets.test.ts の頭の注・土台は ./k1526.kit.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { failInsert, mkTicket, world } from "../features/F4/change-log.harness.js";
import {
  UUID,
  createInput,
  draftOf,
  errOf,
  fx,
  hiddenScope,
  nextDay,
  ready,
  rowOf,
  run,
  sc,
  setDue,
  setupKit,
  tokenOf,
  tool,
  viewer,
  type Json,
  type Result,
} from "./k1526.kit.js";

setupKit();

describe("K-1526 update_ticket（下書き → 押して直す）", () => {
  it("K1526-API-040 下書きは今の値を読んで前 → 後を出すだけ（getTicket だけを呼ぶ・DB は変わらない）", async () => {
    await ready();
    const w = await world(fx(), "K1526-040");
    const t = await mkTicket(fx(), w, { title: "期限を直すチケット" });
    await setDue(t.id, nextDay(3));
    const seen: string[] = [];
    const r = await run(
      tool("update_ticket"),
      w.boss,
      { ticket_id: t.id, due_on: nextDay(7), due_reason: "先方の都合" },
      seen,
    );
    expect(seen).toEqual(["getTicket"]);
    expect(sc(r)["draft"]).toBeDefined();
    expect(draftOf(r)["changes"]).toEqual([{ field: "due_on", before: nextDay(3), after: nextDay(7) }]);
    // 期限を送った時だけ、読んだ期限を expected_due_on に入れる（開始日は送っていないので expected_start_on は無い）
    expect(draftOf(r)["input"]).toEqual({
      ticket_id: t.id,
      due_on: nextDay(7),
      due_reason: "先方の都合",
      expected_due_on: nextDay(3),
    });
    expect(draftOf(r)["can_apply"]).toBe(true);
    expect(tokenOf(r)).toMatch(UUID);
    const due = (await fx().admin.query<{ d: string }>("select due_on::text as d from tickets where id = $1", [t.id]))
      .rows[0]!.d;
    expect(due).toBe(nextDay(3));
  });

  it("K1526-API-041 変わる所が無い下書きは changes が空で押せない（理由つき）", async () => {
    await ready();
    const w = await world(fx(), "K1526-041");
    const t = await mkTicket(fx(), w, { title: "変わらないチケット" });
    await setDue(t.id, nextDay(3));
    const r = await run(tool("update_ticket"), w.boss, { ticket_id: t.id, due_on: nextDay(3), due_reason: "同じ" });
    expect(draftOf(r)["changes"]).toEqual([]);
    expect(draftOf(r)["can_apply"]).toBe(false);
    expect(String(draftOf(r)["reason"] ?? "")).toBe("変わる所がありません");
  });

  it("K1526-API-042 下書きの input（読んだ期限入り）に合言葉を添えて押すと updateTicket だけを呼び、期限が変わる（書いたのは押した人）", async () => {
    await ready();
    const w = await world(fx(), "K1526-042");
    const t = await mkTicket(fx(), w, { title: "押して直すチケット" });
    await setDue(t.id, nextDay(3));
    const input = { ticket_id: t.id, due_on: nextDay(7), due_reason: "先方の都合" };
    const d = await run(tool("update_ticket"), w.boss, input);
    const seen: string[] = [];
    const r = await run(
      tool("update_ticket"),
      w.boss,
      { ...(draftOf(d)["input"] as Json), direct: true, draft_token: tokenOf(d) },
      seen,
    );
    expect(r.isError ?? false).toBe(false);
    expect(seen).toEqual(["updateTicket"]);
    expect(sc(r)["draft"]).toBeUndefined();
    const row = (
      await fx().admin.query<{ d: string; by: string }>(
        "select due_on::text as d, updated_by as by from tickets where id = $1",
        [t.id],
      )
    ).rows[0]!;
    expect(row).toEqual({ d: nextDay(7), by: w.boss.id });
  });

  it("K1526-API-043 下書きの後に別の人が期限を変えていたら 409 E-DUE-008 で何も書かない", async () => {
    await ready();
    const w = await world(fx(), "K1526-043");
    const t = await mkTicket(fx(), w, { title: "先に変わったチケット" });
    await setDue(t.id, nextDay(3));
    const input = { ticket_id: t.id, due_on: nextDay(7), due_reason: "先方の都合" };
    const d = await run(tool("update_ticket"), w.boss, input);
    await setDue(t.id, nextDay(5));
    const r = await run(tool("update_ticket"), w.boss, {
      ...(draftOf(d)["input"] as Json),
      direct: true,
      draft_token: tokenOf(d),
    });
    expect(r.isError).toBe(true);
    expect(errOf(r)).toMatchObject({ status: 409, code: "E-DUE-008" });
    const due = (await fx().admin.query<{ d: string }>("select due_on::text as d from tickets where id = $1", [t.id]))
      .rows[0]!.d;
    expect(due).toBe(nextDay(5));
  });

  it("K1526-API-044 入力の形：担当（assignee_member_id）の欄は無い（担当は渡す道具で）・知らない欄を受けない・ticket_id が要る", async () => {
    await ready();
    const t = tool("update_ticket");
    expect(t.inputSchema.properties["assignee_member_id"]).toBeUndefined();
    expect(t.inputSchema.properties["title"]?.type).toBe("string");
    expect(t.inputSchema.properties["due_on"]?.type).toBe("string");
    expect(t.inputSchema.additionalProperties).toBe(false);
    expect(t.inputSchema.required).toEqual(["ticket_id"]);
  });

  it("K1526-API-045 見るだけの人：下書きは押せない（理由つき）・押しても 403 で変わらない", async () => {
    await ready();
    const w = await world(fx(), "K1526-045");
    const v = await viewer(w);
    const t = await mkTicket(fx(), w, { title: "見るだけの人が直す" });
    await setDue(t.id, nextDay(3));
    const input = { ticket_id: t.id, due_on: nextDay(7), due_reason: "理由" };
    const d = await run(tool("update_ticket"), v, input);
    expect(draftOf(d)["can_apply"]).toBe(false);
    expect(String(draftOf(d)["reason"] ?? "")).toBe("このチケットを直す権限がありません");
    const r = await run(tool("update_ticket"), v, {
      ...((draftOf(d)["input"] as Json | undefined) ?? input),
      direct: true,
      draft_token: tokenOf(d) || "22222222-2222-4222-8222-222222222222",
    });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(403);
    const due = (await fx().admin.query<{ d: string }>("select due_on::text as d from tickets where id = $1", [t.id]))
      .rows[0]!.d;
    expect(due).toBe(nextDay(3));
  });

  it("K1526-API-046 題名だけ直す下書きは expected_* を入れず、下書きの input のまま押すと 200 で題名が変わる", async () => {
    await ready();
    const w = await world(fx(), "K1526-046");
    const t = await mkTicket(fx(), w, { title: "題名だけ直すチケット" });
    await setDue(t.id, nextDay(3));
    const d = await run(tool("update_ticket"), w.boss, { ticket_id: t.id, title: "直した題名" });
    expect(draftOf(d)["changes"]).toEqual([{ field: "title", before: "題名だけ直すチケット", after: "直した題名" }]);
    expect(draftOf(d)["input"]).toEqual({ ticket_id: t.id, title: "直した題名" });
    const r = await run(tool("update_ticket"), w.boss, {
      ...(draftOf(d)["input"] as Json),
      direct: true,
      draft_token: tokenOf(d),
    });
    expect(r.isError ?? false).toBe(false);
    const row = await rowOf(t.id);
    expect(row?.["title"]).toBe("直した題名");
    const due = (await fx().admin.query<{ d: string }>("select due_on::text as d from tickets where id = $1", [t.id]))
      .rows[0]!.d;
    expect(due).toBe(nextDay(3));
  });

  it("K1526-API-047 開始日だけ直す下書きは読んだ開始日を expected_start_on に入れ（expected_due_on は無い）、下書きの後に開始日が変わっていれば押すと 409 E-DUE-008", async () => {
    await ready();
    const w = await world(fx(), "K1526-047");
    const t = await mkTicket(fx(), w, { title: "開始日を直すチケット" });
    await setDue(t.id, nextDay(10));
    await fx().admin.query("update tickets set start_on = $2 where id = $1", [t.id, nextDay(2)]);
    const d = await run(tool("update_ticket"), w.boss, { ticket_id: t.id, start_on: nextDay(4) });
    expect(draftOf(d)["changes"]).toEqual([{ field: "start_on", before: nextDay(2), after: nextDay(4) }]);
    // 開始日を送った時だけ、読んだ開始日を expected_start_on に入れる（期限は送っていないので expected_due_on は無い）
    expect(draftOf(d)["input"]).toEqual({ ticket_id: t.id, start_on: nextDay(4), expected_start_on: nextDay(2) });
    await fx().admin.query("update tickets set start_on = $2 where id = $1", [t.id, nextDay(3)]);
    const r = await run(tool("update_ticket"), w.boss, {
      ...(draftOf(d)["input"] as Json),
      direct: true,
      draft_token: tokenOf(d),
    });
    expect(r.isError).toBe(true);
    expect(errOf(r)).toMatchObject({ status: 409, code: "E-DUE-008" });
    const start = (
      await fx().admin.query<{ s: string }>("select start_on::text as s from tickets where id = $1", [t.id])
    ).rows[0]!.s;
    expect(start).toBe(nextDay(3));
  });
});

const DOC = (text: string): Json => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("K-1526 update_ticket_body", () => {
  it("K1526-API-050 下書きは書かず、合言葉と読んだ版で押すと本文が替わり版が 1 つ進む", async () => {
    await ready();
    const w = await world(fx(), "K1526-050");
    const t = await mkTicket(fx(), w, { title: "本文を書くチケット" });
    const before = sc(await run(tool("get_ticket"), w.boss, { ticket_id: t.id }))["data"] as Json;
    const version = Number((before["body"] as Json)["version"]);
    const input = { ticket_id: t.id, version, doc: DOC("Claude が書いた本文") };
    const d = await run(tool("update_ticket_body"), w.boss, input);
    expect(sc(d)["draft"]).toBeDefined();
    const mid = sc(await run(tool("get_ticket"), w.boss, { ticket_id: t.id }))["data"] as Json;
    expect((mid["body"] as Json)["version"]).toBe(version);
    const r = await run(tool("update_ticket_body"), w.boss, { ...input, direct: true, draft_token: tokenOf(d) });
    expect(sc(r)["draft"]).toBeUndefined();
    const after = sc(await run(tool("get_ticket"), w.boss, { ticket_id: t.id }))["data"] as Json;
    expect((after["body"] as Json)["version"]).toBe(version + 1);
    expect(String((after["body"] as Json)["text"])).toContain("Claude が書いた本文");
  });

  it("K1526-API-051 古い版で押すと口の 409 をそのまま返し、本文は替わらない", async () => {
    await ready();
    const w = await world(fx(), "K1526-051");
    const t = await mkTicket(fx(), w, { title: "版が古いチケット" });
    const v0 = Number(
      ((sc(await run(tool("get_ticket"), w.boss, { ticket_id: t.id }))["data"] as Json)["body"] as Json)["version"],
    );
    await run(tool("update_ticket_body"), w.boss, { ticket_id: t.id, version: v0, doc: DOC("先の本文"), direct: true });
    const r = await run(tool("update_ticket_body"), w.boss, {
      ticket_id: t.id,
      version: v0,
      doc: DOC("後の本文"),
      direct: true,
    });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(409);
    const body = ((sc(await run(tool("get_ticket"), w.boss, { ticket_id: t.id }))["data"] as Json)["body"] as Json)[
      "text"
    ];
    expect(String(body)).toContain("先の本文");
    expect(String(body)).not.toContain("後の本文");
  });
});

describe("K-1526 complete_ticket", () => {
  it("K1526-API-060 下書きは完了にしない・押すと conditions_confirmed 真で完了になる", async () => {
    await ready();
    const w = await world(fx(), "K1526-060");
    const t = await mkTicket(fx(), w, { title: "完了にするチケット" });
    const d = await run(tool("complete_ticket"), w.boss, { ticket_id: t.id });
    expect(sc(d)["draft"]).toBeDefined();
    expect(draftOf(d)["can_apply"]).toBe(true);
    expect((await rowOf(t.id))?.["completed_at"]).toBeNull();
    const r = await run(tool("complete_ticket"), w.boss, { ticket_id: t.id, direct: true, draft_token: tokenOf(d) });
    expect(sc(r)["draft"]).toBeUndefined();
    expect((await rowOf(t.id))?.["completed_at"]).not.toBeNull();
  });

  it("K1526-API-061 もう完了のチケット：下書きは押せない（理由つき）・押すと口の断りの status と code をそのまま返す", async () => {
    await ready();
    const w = await world(fx(), "K1526-061");
    const t = await mkTicket(fx(), w, { title: "もう完了のチケット" });
    await run(tool("complete_ticket"), w.boss, { ticket_id: t.id, direct: true });
    const doneAt = (await rowOf(t.id))?.["completed_at"];
    const d = await run(tool("complete_ticket"), w.boss, { ticket_id: t.id });
    expect(draftOf(d)["can_apply"]).toBe(false);
    expect(String(draftOf(d)["reason"] ?? "")).toBe("このチケットは完了にできません");
    const direct = await fx().req("POST", `/tickets/${t.id}/complete`, {
      body: { conditions_confirmed: true },
      headers: w.boss.auth,
    });
    const api = (await direct.json()) as Json;
    const r = await run(tool("complete_ticket"), w.boss, { ticket_id: t.id, direct: true });
    expect(r.isError).toBe(true);
    expect(errOf(r)).toMatchObject({ status: direct.status, code: api["code"] });
    expect((await rowOf(t.id))?.["completed_at"]).toEqual(doneAt);
  });
});

describe("K-1526 delete_ticket（戻せない・いつも押して消す）", () => {
  it("K1526-API-070 下書きは消す前の影響（子の数・戻せる期限）を読むだけで何も消さない", async () => {
    await ready();
    const w = await world(fx(), "K1526-070");
    const parent = await mkTicket(fx(), w, { title: "子のある親" });
    await mkTicket(fx(), w, { title: "子 1", parent: parent.id });
    await mkTicket(fx(), w, { title: "子 2", parent: parent.id });
    const seen: string[] = [];
    const d = await run(tool("delete_ticket"), w.boss, { ticket_id: parent.id, children: "cascade" }, seen);
    expect(seen).toEqual(["previewTicketDelete"]);
    expect(sc(d)["draft"]).toBeDefined();
    const impact = draftOf(d)["impact"] as Json;
    expect(impact["children"]).toBe(2);
    expect(typeof impact["restorable_until"]).toBe("string");
    expect((await rowOf(parent.id))?.["deleted_at"]).toBeNull();
  });

  it("K1526-API-071 合言葉で押すと親と子が消え（cascade）、戻せる期限を返す", async () => {
    await ready();
    const w = await world(fx(), "K1526-071");
    const parent = await mkTicket(fx(), w, { title: "消す親" });
    const child = await mkTicket(fx(), w, { title: "消える子", parent: parent.id });
    const d = await run(tool("delete_ticket"), w.boss, { ticket_id: parent.id, children: "cascade" });
    const seen: string[] = [];
    const r = await run(
      tool("delete_ticket"),
      w.boss,
      { ticket_id: parent.id, children: "cascade", direct: true, draft_token: tokenOf(d) },
      seen,
    );
    expect(seen).toEqual(["deleteTicket"]);
    expect(sc(r)["draft"]).toBeUndefined();
    expect(typeof (sc(r)["data"] as Json)["restorable_until"]).toBe("string");
    expect((await rowOf(parent.id))?.["deleted_at"]).not.toBeNull();
    expect((await rowOf(child.id))?.["deleted_at"]).not.toBeNull();
  });

  it("K1526-API-072 入力の形：direct（押す・「そのまま消して」の時だけ）と draft_token・children は move・cascade・detach だけ", async () => {
    await ready();
    const t = tool("delete_ticket");
    expect(t.inputSchema.properties["direct"]?.type).toBe("boolean");
    expect(t.inputSchema.properties["children"]?.enum).toEqual(["move", "cascade", "detach"]);
    expect(t.inputSchema.properties["draft_token"]?.type).toBe("string");
    expect(t.inputSchema.additionalProperties).toBe(false);
    expect(t.inputSchema.required).toEqual(["ticket_id"]);
  });

  it("K1526-API-073 作っていない見るだけの人は下書きの所で口の 403 をそのまま返し、何も消えない", async () => {
    await ready();
    const w = await world(fx(), "K1526-073");
    const v = await viewer(w);
    const t = await mkTicket(fx(), w, { title: "見るだけの人が消す" });
    const d = await run(tool("delete_ticket"), v, { ticket_id: t.id });
    expect(d.isError).toBe(true);
    expect(errOf(d)["status"]).toBe(403);
    expect((await rowOf(t.id))?.["deleted_at"]).toBeNull();
  });
});

describe("K-1526 restore_ticket", () => {
  it("K1526-API-080 消したチケットを戻す（deleted_at が空に・カードは無い）", async () => {
    await ready();
    const w = await world(fx(), "K1526-080");
    const t = await mkTicket(fx(), w, { title: "戻すチケット" });
    await run(tool("delete_ticket"), w.boss, {
      ticket_id: t.id,
      direct: true,
      draft_token: tokenOf(await run(tool("delete_ticket"), w.boss, { ticket_id: t.id })),
    });
    const r = await run(tool("restore_ticket"), w.boss, { ticket_id: t.id });
    expect(r.isError ?? false).toBe(false);
    expect((await rowOf(t.id))?.["deleted_at"]).toBeNull();
  });

  it("K1526-API-081 消していないチケットを戻すと口の断りの status と code をそのまま返す", async () => {
    await ready();
    const w = await world(fx(), "K1526-081");
    const t = await mkTicket(fx(), w, { title: "消していない" });
    const direct = await fx().req("POST", `/tickets/${t.id}/restore`, { body: {}, headers: w.boss.auth });
    const api = (await direct.json()) as Json;
    expect(direct.status).toBeGreaterThanOrEqual(400);
    const r = await run(tool("restore_ticket"), w.boss, { ticket_id: t.id });
    expect(r.isError).toBe(true);
    expect(errOf(r)).toMatchObject({ status: direct.status, code: api["code"] });
  });
});

describe("K-1526 つながり", () => {
  it("K1526-API-090 関連でつなぐと 201 で、list_ticket_links に 1 件（種類 related）", async () => {
    await ready();
    const w = await world(fx(), "K1526-090");
    const a = await mkTicket(fx(), w, { title: "つなぐ A" });
    const b = await mkTicket(fx(), w, { title: "つなぐ B" });
    const r = await run(tool("create_ticket_link"), w.boss, {
      ticket_id: a.id,
      other_ticket_id: b.id,
      kind: "related",
    });
    expect(r.isError ?? false).toBe(false);
    const list = sc(await run(tool("list_ticket_links"), w.boss, { ticket_id: a.id }))["data"] as Json[];
    expect(list).toHaveLength(1);
    expect(list[0]!["kind"]).toBe("related");
  });

  it("K1526-API-091 同じつながりをもう一度つなぐと 409 E-LNK-002 で増えない", async () => {
    await ready();
    const w = await world(fx(), "K1526-091");
    const a = await mkTicket(fx(), w, { title: "二重 A" });
    const b = await mkTicket(fx(), w, { title: "二重 B" });
    await run(tool("create_ticket_link"), w.boss, { ticket_id: a.id, other_ticket_id: b.id, kind: "related" });
    const r = await run(tool("create_ticket_link"), w.boss, {
      ticket_id: a.id,
      other_ticket_id: b.id,
      kind: "related",
    });
    expect(errOf(r)).toMatchObject({ status: 409, code: "E-LNK-002" });
    expect(sc(await run(tool("list_ticket_links"), w.boss, { ticket_id: a.id }))["data"]).toHaveLength(1);
  });

  it("K1526-API-092 つながりを外すと一覧が 0 件", async () => {
    await ready();
    const w = await world(fx(), "K1526-092");
    const a = await mkTicket(fx(), w, { title: "外す A" });
    const b = await mkTicket(fx(), w, { title: "外す B" });
    await run(tool("create_ticket_link"), w.boss, { ticket_id: a.id, other_ticket_id: b.id, kind: "derived_from" });
    const link = (sc(await run(tool("list_ticket_links"), w.boss, { ticket_id: a.id }))["data"] as Json[])[0]!;
    const r = await run(tool("delete_ticket_link"), w.boss, { link_id: link["id"] });
    expect(r.isError ?? false).toBe(false);
    expect(sc(await run(tool("list_ticket_links"), w.boss, { ticket_id: a.id }))["data"]).toEqual([]);
  });

  it("K1526-API-093 見えないチケットへはつなげない（404・つながりは増えない）・種類は related と derived_from だけ", async () => {
    await ready();
    const w = await world(fx(), "K1526-093");
    const secret = await hiddenScope(w);
    const a = await mkTicket(fx(), w, { title: "見える A" });
    const hidden = await mkTicket(fx(), w, { title: "見えない B", scope: secret, assignee: null });
    const r = await run(tool("create_ticket_link"), w.boss, {
      ticket_id: a.id,
      other_ticket_id: hidden.id,
      kind: "related",
    });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(404);
    const n = (
      await fx().admin.query<{ n: number }>(
        "select count(*)::int as n from ticket_links where from_ticket_id = $1 or to_ticket_id = $1",
        [a.id],
      )
    ).rows[0]!.n;
    expect(n).toBe(0);
    expect(tool("create_ticket_link").inputSchema.properties["kind"]?.enum).toEqual(["related", "derived_from"]);
  });
});

describe("K-1526 共通の断り", () => {
  it("K1526-API-100 口の上限（429）は status と code をそのまま返す", async () => {
    await ready();
    const w = await world(fx(), "K1526-100");
    fx().limits["listTickets"] = 1;
    try {
      await run(tool("list_tickets"), w.boss, {});
      const r = await run(tool("list_tickets"), w.boss, {});
      expect(r.isError).toBe(true);
      expect(errOf(r)).toMatchObject({ status: 429, code: "RATE_LIMITED" });
    } finally {
      delete fx().limits["listTickets"];
    }
  });

  it("K1526-API-101 断りの本文は利用者の文で、口の中身（SQL・スタック）を出さない", async () => {
    await ready();
    const w = await world(fx(), "K1526-101");
    const input = createInput(w, "中身を出さないチケット");
    let r: Result | undefined;
    await failInsert(fx(), "tickets", w.tenantId, async () => {
      r = await run(tool("create_ticket"), w.boss, { ...input, direct: true });
    });
    const text = JSON.stringify(r);
    expect(r?.isError).toBe(true);
    expect(text).not.toMatch(/insert into|K-1462 の試験でわざと落とした|at .*\.ts:\d+/);
    expect((r?.content ?? []).some((c) => c.type === "text" && (c.text ?? "").length > 0)).toBe(true);
  });
});
