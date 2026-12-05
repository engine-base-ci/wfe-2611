// K-1531「MCP の道具（M6・9 個）：渡す（渡し・決まり・ゲストに見せる）」の試験。行 ID（K1531-API-…）は 11_tickets/K-1531.md の表の行と 1 対 1。
//   本物の Postgres・本物の口の入口（createApp と契約の op）・本物の口の振る舞い（hooks）。MCP の口 /mcp は同じ app を JSON-RPC 2.0 で呼ぶ（土台は K-1516）。
//   ログインは段 9 の土台と同じ偽（Bearer fake:<役>:<会社>:<人>）。メールの送出（関門 C6）だけは試験の偽。
// 試験が前提にする形（11_tickets/K-1531.md「依存の理由」の K-1516 の決め）:
//   tools/list → result.tools[]（name・title・description・inputSchema・annotations.readOnlyHint／destructiveHint・確かめのカードを持つ物は _meta.ui.resourceUri）
//   tools/call（Claude から）→ result（isError・structuredContent）。成功の structuredContent は中で呼んだ口の答えの体（{ data, meta }）、
//     断りは isError: true と structuredContent { status, code, message }（中で呼んだ口の状態と番号のまま）
//   確かめのカードを持つ道具（card "confirm"）は、Claude からの呼びでは書かず structuredContent.draft { draft_id, tool, input, … } を返す。
//     direct: true のときだけ直に書く。カードの「押す」は K-1516 の app だけの道具 CONFIRM_TOOL（apps/api/src/mcp/types.ts）を { draft_id } で呼ぶ
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   まだ無いファイル（道具・土台）は試験の本体（it の中）で読む（切る段の smoke で準備ごと落とさない・answer=8f745003d023）
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { msg, setupHandover, type P, type World } from "../../features/F8/handover.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "..", "src");
const NO_SUCH = "00000000-0000-4000-8000-0000000000cc";

const h = setupHandover("K1531");

type Json = Record<string, unknown>;
type CallResult = { isError?: boolean; structuredContent?: Json; content?: unknown[]; _meta?: Json };
type ToolInfo = {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Json;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
  _meta?: { ui?: { resourceUri?: string } };
};
type ToolDef = { name: string; op: string; group: string; card: string | null; reads?: readonly string[] };

const NAMES = [
  "list_ticket_handovers",
  "create_ticket_handover",
  "answer_ticket_handover",
  "claim_ticket_handover",
  "remind_ticket_handover",
  "withdraw_ticket_handover",
  "list_handover_rules",
  "list_ticket_guest_shares",
  "update_ticket_guest_shares",
] as const;
const CONFIRM = ["create_ticket_handover", "answer_ticket_handover", "update_ticket_guest_shares"];

/** 足す口の振る舞い（段 9 の残りの口とゲストに見せる口）を読み込む */
const ready = () => h.use(["handovers-read", "handovers-sender", "handover-claim", "ticket-guest-shares"]);

/** JSON か SSE（data: の行）の答えから JSON-RPC の 1 通を取り出す */
async function rpcBody(r: Response): Promise<Json> {
  const text = await r.text();
  if ((r.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const line = text
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .pop();
    return JSON.parse(line?.slice(5) ?? "{}") as Json;
  }
  return JSON.parse(text) as Json;
}
async function call(p: P, name: string, args: Json): Promise<CallResult> {
  const r = await h.mcp(p, "tools/call", { name, arguments: args });
  expect(r.status).toBe(200);
  const b = await rpcBody(r);
  expect(b["error"]).toBeUndefined();
  return b["result"] as CallResult;
}
async function press(p: P, draftId: string): Promise<CallResult> {
  const { CONFIRM_TOOL } = (await import(join(SRC, "mcp", "types.ts"))) as { CONFIRM_TOOL: string };
  return call(p, CONFIRM_TOOL, { draft_id: draftId });
}
async function listTools(p: P): Promise<ToolInfo[]> {
  const r = await h.mcp(p, "tools/list", {});
  expect(r.status).toBe(200);
  return ((await rpcBody(r))["result"] as { tools: ToolInfo[] }).tools;
}
const sc = (r: CallResult): Json => r.structuredContent ?? {};
const data = (r: CallResult): Json => (sc(r)["data"] ?? {}) as Json;
const draftOf = (r: CallResult): Json => (sc(r)["draft"] ?? {}) as Json;
/** 断りの形：isError・中で呼んだ口の状態と番号・errors.json の文 */
function refused(r: CallResult, status: number, code?: string): void {
  expect(r.isError).toBe(true);
  expect(sc(r)["status"]).toBe(status);
  if (code) {
    expect(sc(r)["code"]).toBe(code);
    if (code.startsWith("E-")) expect(String(sc(r)["message"])).toContain(msg(code).split("{")[0]!);
  }
}
const REASON = "12/9 から休みに入るので、先方と面識のある佐藤さんにお願いしたい";
const passArgs = (ticketId: string, to: P, o: Json = {}): Json => ({
  ticket_id: ticketId,
  kind: "pass",
  to_member_id: to.id,
  reason: REASON,
  ...o,
});
/** ゲストのグループ（今いるゲスト 1 人つき）を置く */
async function guestGroup(w: World, name: string): Promise<{ id: string; guest: string }> {
  const g = await h.one<{ id: string }>(
    "insert into guest_groups (tenant_id, name, request_scope_id) values ($1, $2, $3) returning id",
    [w.co.tenantId, name, w.co.eg],
  );
  const guest = await h.f.person(w.co.tenantId, w.co.eg, { name: `${name}のゲスト` });
  await h.one(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, null, 'requester', 'active') returning member_id",
    [w.co.tenantId, guest.id],
  );
  await h.one(
    "insert into guest_group_members (tenant_id, guest_group_id, member_id) values ($1, $2, $3) returning member_id",
    [w.co.tenantId, g.id, guest.id],
  );
  return { id: g.id, guest: guest.id };
}
const sharesOf = (ticketId: string) =>
  h.num("select count(*) as n from ticket_guest_shares where ticket_id = $1 and deleted_at is null", [ticketId]);

describe("K-1531 MCP の道具：渡す", () => {
  it("K1531-API-001 道具の一覧：9 つが名前・題・説明・読むだけ／戻せないの印・入力の形つきで並び、確かめの 3 つだけがカードを指す", async () => {
    await ready();
    const w = await h.world();
    const tools = await listTools(w.boss);
    const mine = tools.filter((t) => (NAMES as readonly string[]).includes(t.name));
    expect(mine.map((t) => t.name).sort()).toEqual([...NAMES].sort());
    for (const t of mine) {
      expect(String(t.title ?? "").length).toBeGreaterThan(0);
      expect(String(t.description ?? "").length).toBeGreaterThan(0);
      expect(t.inputSchema?.["type"]).toBe("object");
      const ro = ["list_ticket_handovers", "list_handover_rules", "list_ticket_guest_shares"].includes(t.name);
      expect(t.annotations?.readOnlyHint === true).toBe(ro);
      const destructive = ["answer_ticket_handover", "update_ticket_guest_shares"].includes(t.name);
      expect(t.annotations?.destructiveHint === true).toBe(destructive);
      const uri = t._meta?.ui?.resourceUri;
      if (CONFIRM.includes(t.name)) expect(String(uri)).toMatch(/^ui:\/\//);
      else expect(uri).toBeUndefined();
    }
    const uris = new Set(mine.filter((t) => CONFIRM.includes(t.name)).map((t) => t._meta?.ui?.resourceUri));
    expect(uris.size).toBe(1);
  });

  it("K1531-API-002 道具の定義：呼ぶ口・トグルのまとまり・カード・下書きで読む口が一覧（mcp-tools.md の M6）のとおり", async () => {
    const { tools } = (await import(join(SRC, "mcp", "tools", "handover.ts"))) as { tools: readonly ToolDef[] };
    const by = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(Object.keys(by).sort()).toEqual([...NAMES].sort());
    const want: Record<string, [string, string, string | null]> = {
      list_ticket_handovers: ["listTicketHandovers", "見る", null],
      create_ticket_handover: ["createTicketHandover", "渡す", "confirm"],
      answer_ticket_handover: ["answerTicketHandover", "渡す", "confirm"],
      claim_ticket_handover: ["claimTicketHandover", "渡す", null],
      remind_ticket_handover: ["remindTicketHandover", "渡す", null],
      withdraw_ticket_handover: ["withdrawTicketHandover", "渡す", null],
      list_handover_rules: ["listHandoverRules", "設定の読み", null],
      list_ticket_guest_shares: ["listTicketGuestShares", "見る", null],
      update_ticket_guest_shares: ["updateTicketGuestShares", "渡す", "confirm"],
    };
    for (const [name, [op, group, card]] of Object.entries(want)) {
      expect(by[name]?.op).toBe(op);
      expect(by[name]?.group).toBe(group);
      expect(by[name]?.card ?? null).toBe(card);
    }
    expect([...(by["create_ticket_handover"]?.reads ?? [])]).toEqual(["previewTicketHandover"]);
    expect([...(by["update_ticket_guest_shares"]?.reads ?? [])]).toEqual(["listTicketGuestShares"]);
    expect([...(by["answer_ticket_handover"]?.reads ?? [])]).toEqual(["listTicketHandovers"]);
  });

  it("K1531-API-003 渡しを読む：新しい順に今の渡しと前の渡し（状態・渡した人・相手・できること）・口の答えと同じ中身", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const old = await h.waiting(w, { ticketId: t.id, state: "declined" });
    const now = await h.waiting(w, { ticketId: t.id, to: w.suzuki });
    const r = await call(w.boss, "list_ticket_handovers", { ticket_id: t.id });
    expect(r.isError ?? false).toBe(false);
    const rows = sc(r)["data"] as Json[];
    expect(rows.map((x) => x["id"])).toEqual([now, old]);
    expect(rows[0]!["state"]).toBe("waiting");
    expect(rows[1]!["state"]).toBe("declined");
    expect((rows[0]!["to"] as Json)["id"]).toBe(w.suzuki.id);
    expect((rows[0]!["from"] as Json)["id"]).toBe(w.boss.id);
    expect(rows[0]!["can"]).toBeTypeOf("object");
    const api = await h.json(await h.req("GET", `/tickets/${t.id}/handovers`, { headers: w.boss.auth }));
    expect(rows).toEqual(api["data"]);
  });

  it("K1531-API-004 渡しを読む：閲覧のみの人も読める・無い／別の会社のチケットは 404・uuid でない id は 422", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    await h.waiting(w, { ticketId: t.id });
    const v = await call(w.viewer, "list_ticket_handovers", { ticket_id: t.id });
    expect(v.isError ?? false).toBe(false);
    expect((sc(v)["data"] as Json[]).length).toBe(1);
    refused(await call(w.outsider, "list_ticket_handovers", { ticket_id: t.id }), 404);
    refused(await call(w.boss, "list_ticket_handovers", { ticket_id: NO_SUCH }), 404);
    refused(await call(w.boss, "list_ticket_handovers", { ticket_id: "abc" }), 422);
  });

  it("K1531-API-005 渡す（Claude から）：下書きを返すだけで書かない（下書きの合言葉・入力・下見の中身）・知らせもメールも出ない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const mails = h.mails.length;
    const r = await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato));
    expect(r.isError ?? false).toBe(false);
    const d = draftOf(r);
    expect(String(d["draft_id"]).length).toBeGreaterThan(0);
    expect(d["tool"]).toBe("create_ticket_handover");
    expect(d["input"]).toEqual(passArgs(t.id, w.sato));
    const preview = d["preview"] as Json;
    expect(preview["kinds"]).toContain("pass");
    expect((preview["candidates"] as Json[]).map((c) => c["id"])).toContain(w.sato.id);
    expect(preview["waiting"]).toBeNull();
    expect((await h.handoversOf(t.id)).length).toBe(0);
    expect(await h.handoverNotes(w.co.tenantId)).toBe(0);
    expect(h.mails.length).toBe(mails);
  });

  it("K1531-API-006 渡す（カードで押す）：本人の名前で渡しが 1 つでき（返事待ち）、相手の受け箱とメールに届き、答えは口の 201 の体", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const d = draftOf(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato)));
    const r = await press(w.boss, String(d["draft_id"]));
    expect(r.isError ?? false).toBe(false);
    const made = data(r);
    expect(made["state"]).toBe("waiting");
    expect(made["kind"]).toBe("pass");
    const rows = await h.handoversOf(t.id);
    expect(rows.length).toBe(1);
    expect(rows[0]!["id"]).toBe(made["id"]);
    expect(rows[0]!["from_member_id"]).toBe(w.boss.id);
    expect(rows[0]!["to_member_id"]).toBe(w.sato.id);
    expect(rows[0]!["reason"]).toBe(REASON);
    expect((await h.notes(w.sato.id, "handover.requested")).length).toBe(1);
    expect(h.mails.some((m) => m.to === w.sato.email)).toBe(true);
    expect(await h.assigneeOf(t.id)).toBe(w.boss.id);
  });

  it("K1531-API-007 渡す（押すの二度押し）：同じ下書きを 2 回押しても渡しは 1 つ・2 回目の答えも同じ渡しの id", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const d = draftOf(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato)));
    const [a, b] = await Promise.all([press(w.boss, String(d["draft_id"])), press(w.boss, String(d["draft_id"]))]);
    expect(a.isError ?? false).toBe(false);
    expect(b.isError ?? false).toBe(false);
    expect(data(a)["id"]).toBe(data(b)["id"]);
    expect((await h.handoversOf(t.id)).length).toBe(1);
    expect((await h.notes(w.sato.id, "handover.requested")).length).toBe(1);
  });

  it("K1531-API-008 渡す（そのまま）：direct: true なら下書きを挟まず渡しができる・下書きの欄は返らない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const r = await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato, { direct: true }));
    expect(r.isError ?? false).toBe(false);
    expect(sc(r)["draft"]).toBeUndefined();
    expect(data(r)["state"]).toBe("waiting");
    expect((await h.handoversOf(t.id)).length).toBe(1);
  });

  it("K1531-API-009 渡す：閲覧のみの人は下書きも直にも 403 E-HND-002・渡しは増えない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    refused(await call(w.viewer, "create_ticket_handover", passArgs(t.id, w.sato)), 403, "E-HND-002");
    refused(await call(w.viewer, "create_ticket_handover", passArgs(t.id, w.sato, { direct: true })), 403, "E-HND-002");
    expect((await h.handoversOf(t.id)).length).toBe(0);
  });

  it("K1531-API-010 渡す：返事待ちの渡しがあると、下書きの下見に待ちが出て、直には 409 E-HND-004（相手の名前）", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    await h.waiting(w, { ticketId: t.id, to: w.suzuki });
    const d = draftOf(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato)));
    expect((d["preview"] as Json)["waiting"]).not.toBeNull();
    const r = await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato, { direct: true }));
    refused(r, 409, "E-HND-004");
    expect(String(sc(r)["message"])).toContain(w.suzuki.name);
    expect((await h.handoversOf(t.id)).length).toBe(1);
  });

  it("K1531-API-011 渡す：AI が動いているチケットは 409 E-HND-003・完了したチケットは 409 E-HND-009・自分には 409 E-HND-010", async () => {
    await ready();
    const w = await h.world();
    const busy = await h.ticket(w);
    await h.aiRunning(w, busy.id, w.boss);
    refused(
      await call(w.boss, "create_ticket_handover", passArgs(busy.id, w.sato, { direct: true })),
      409,
      "E-HND-003",
    );
    const done = await h.ticket(w, { completed: true });
    refused(
      await call(w.boss, "create_ticket_handover", passArgs(done.id, w.sato, { direct: true })),
      409,
      "E-HND-009",
    );
    const t = await h.ticket(w);
    refused(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.boss, { direct: true })), 409, "E-HND-010");
    expect(
      (await h.handoversOf(busy.id)).length +
        (await h.handoversOf(done.id)).length +
        (await h.handoversOf(t.id)).length,
    ).toBe(0);
  });

  it("K1531-API-012 渡す：入力の誤り（理由が空白だけ・知らない種類・知らない欄）は 422・下書きも作らない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    for (const bad of [
      passArgs(t.id, w.sato, { reason: "　 \n" }),
      passArgs(t.id, w.sato, { kind: "escalate_now" }),
      passArgs(t.id, w.sato, { color: "red" }),
    ]) {
      const r = await call(w.boss, "create_ticket_handover", bad);
      refused(r, 422);
      expect(sc(r)["draft"]).toBeUndefined();
    }
    expect((await h.handoversOf(t.id)).length).toBe(0);
  });

  it("K1531-API-013 渡す（時間）：下書きの後に チケットが完了したら、押しても 409 E-HND-009 で渡しはできない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const d = draftOf(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato)));
    await h.one(
      "update tickets set completed_at = now(), completed_by = assignee_member_id where id = $1 returning id",
      [t.id],
    );
    refused(await press(w.boss, String(d["draft_id"])), 409, "E-HND-009");
    expect((await h.handoversOf(t.id)).length).toBe(0);
  });

  it("K1531-API-014 渡す（失敗）：渡しの行を書く所で DB が落ちたら 503 E-PAGE-003・渡しも知らせも残らず、ログに理由と宛ての字が出ない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const d = draftOf(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato)));
    let r: CallResult = {};
    const logs = await h.captureLogs(() =>
      h.breakOn("ticket_handovers", w.co.tenantId, "insert", async () => {
        r = await press(w.boss, String(d["draft_id"]));
      }),
    );
    refused(r, 503, "E-PAGE-003");
    expect((await h.handoversOf(t.id)).length).toBe(0);
    expect(await h.handoverNotes(w.co.tenantId)).toBe(0);
    expect(logs).not.toContain(REASON);
    expect(logs).not.toContain(String(w.sato.email));
  });

  it("K1531-API-015 受ける（Claude から → 押す）：下書きでは何も変わらず、押すと受けて担当者が相手に替わる", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    const r = await call(w.sato, "answer_ticket_handover", { handover_id: id, decision: "accept" });
    const d = draftOf(r);
    expect(d["tool"]).toBe("answer_ticket_handover");
    expect(((d["handovers"] as Json[]) ?? []).map((x) => x["id"])).toContain(id);
    expect((await h.handover(id))?.["state"]).toBe("waiting");
    const done = await press(w.sato, String(d["draft_id"]));
    expect(done.isError ?? false).toBe(false);
    expect((await h.handover(id))?.["state"]).toBe("accepted");
    expect(await h.assigneeOf(t.id)).toBe(w.sato.id);
  });

  it("K1531-API-016 断る（そのまま）：理由つきで断ると断った状態と理由が残り、渡した人の受け箱に届く・担当者は替わらない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    const why = "今週は月次の締めで手が空きません";
    const r = await call(w.sato, "answer_ticket_handover", {
      handover_id: id,
      decision: "decline",
      decline_reason: why,
      direct: true,
    });
    expect(r.isError ?? false).toBe(false);
    const row = await h.handover(id);
    expect(row?.["state"]).toBe("declined");
    expect(row?.["decline_reason"]).toBe(why);
    expect((await h.notes(w.boss.id, "handover.declined")).length).toBe(1);
    expect(await h.assigneeOf(t.id)).toBe(w.boss.id);
  });

  it("K1531-API-017 答える：理由の無い断りは 422・答える人でない人は 403 E-HND-002・決まった渡しは 409 E-HND-005", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    refused(await call(w.sato, "answer_ticket_handover", { handover_id: id, decision: "decline", direct: true }), 422);
    refused(
      await call(w.suzuki, "answer_ticket_handover", { handover_id: id, decision: "accept", direct: true }),
      403,
      "E-HND-002",
    );
    expect((await h.handover(id))?.["state"]).toBe("waiting");
    const t2 = await h.ticket(w);
    const gone = await h.waiting(w, { ticketId: t2.id, state: "withdrawn" });
    refused(
      await call(w.sato, "answer_ticket_handover", { handover_id: gone, decision: "accept", direct: true }),
      409,
      "E-HND-005",
    );
    refused(
      await call(w.sato, "answer_ticket_handover", { handover_id: NO_SUCH, decision: "accept", direct: true }),
      404,
    );
  });

  it("K1531-API-018 引き取る：グループに配られた渡しを、グループを管理する人がグループの人に決めると担当者が替わる", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id, kind: "distribute", from: w.mgr, to: null, toScope: w.co.eg });
    const r = await call(w.mgr, "claim_ticket_handover", { handover_id: id, member_id: w.sato.id });
    expect(r.isError ?? false).toBe(false);
    expect(await h.assigneeOf(t.id)).toBe(w.sato.id);
    expect((await h.handover(id))?.["state"]).not.toBe("waiting");
  });

  it("K1531-API-019 引き取る：答える人でない人は 403 E-HND-002・グループの外の人は 409 E-HND-150・担当者は替わらない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id, kind: "distribute", from: w.mgr, to: null, toScope: w.co.jd });
    refused(
      await call(w.sato, "claim_ticket_handover", { handover_id: id, member_id: w.jdMember.id }),
      403,
      "E-HND-002",
    );
    refused(await call(w.jdMgr, "claim_ticket_handover", { handover_id: id, member_id: w.sato.id }), 409, "E-HND-150");
    expect(await h.assigneeOf(t.id)).toBe(w.boss.id);
    expect((await h.handover(id))?.["state"]).toBe("waiting");
  });

  it("K1531-API-020 促す：渡した人が促すと相手の受け箱とメールに届き、同じ日の 2 回目は 409 E-HND-080", async () => {
    await ready();
    const w = await h.world();
    h.limits["remindTicketHandover"] = 10_000;
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    const r = await call(w.boss, "remind_ticket_handover", { handover_id: id });
    expect(r.isError ?? false).toBe(false);
    expect((await h.handover(id))?.["reminded_at"]).not.toBeNull();
    expect((await h.notes(w.sato.id, "handover.reminded")).length).toBe(1);
    refused(await call(w.boss, "remind_ticket_handover", { handover_id: id }), 409, "E-HND-080");
    expect((await h.notes(w.sato.id, "handover.reminded")).length).toBe(1);
  });

  it("K1531-API-021 促す・取り下げる：渡した人でない人は 403 E-HND-002・何も変わらない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    refused(await call(w.suzuki, "remind_ticket_handover", { handover_id: id }), 403, "E-HND-002");
    refused(await call(w.suzuki, "withdraw_ticket_handover", { handover_id: id }), 403, "E-HND-002");
    const row = await h.handover(id);
    expect(row?.["state"]).toBe("waiting");
    expect(row?.["reminded_at"]).toBeNull();
  });

  it("K1531-API-022 取り下げる：渡した人が取り下げると取り下げた状態・相手の受け箱に届く・2 回目は 409 E-HND-005", async () => {
    await ready();
    const w = await h.world();
    h.limits["withdrawTicketHandover"] = 10_000;
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    const r = await call(w.boss, "withdraw_ticket_handover", { handover_id: id });
    expect(r.isError ?? false).toBe(false);
    expect(data(r)["state"]).toBe("withdrawn");
    expect((await h.handover(id))?.["state"]).toBe("withdrawn");
    expect((await h.notes(w.sato.id, "handover.withdrawn")).length).toBe(1);
    refused(await call(w.boss, "withdraw_ticket_handover", { handover_id: id }), 409, "E-HND-005");
  });

  it("K1531-API-023 決まりを読む：会社の渡しの決まりを口の答えと同じ中身で返す・別の会社の決まりは混ざらない", async () => {
    await ready();
    const w = await h.world();
    const r = await call(w.boss, "list_handover_rules", {});
    expect(r.isError ?? false).toBe(false);
    const api = await h.json(await h.rules(w.boss));
    expect(sc(r)["data"]).toEqual(api["data"]);
    const other = await h.json(await h.rules(w.outsider));
    const ids = new Set(((sc(r)["data"] as Json[]) ?? []).map((x) => x["id"]));
    for (const x of (other["data"] as Json[]) ?? []) expect(ids.has(x["id"])).toBe(false);
  });

  it("K1531-API-024 ゲストに見せている相手を読む：書ける人には見せている相手と選べる相手・閲覧のみの人には選べる相手が空", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const a = await guestGroup(w, "セイコー商事");
    const b = await guestGroup(w, "山田工務店");
    await h.one(
      "insert into ticket_guest_shares (tenant_id, ticket_id, guest_group_id, shared_by) values ($1, $2, $3, $4) returning id",
      [w.co.tenantId, t.id, a.id, w.boss.id],
    );
    const r = data(await call(w.boss, "list_ticket_guest_shares", { ticket_id: t.id }));
    expect((r["shared"] as Json[]).map((x) => x["guest_group_id"])).toEqual([a.id]);
    expect((r["choices"] as Json[]).map((x) => x["id"])).toContain(b.id);
    expect(r["can_change"]).toBe(true);
    const v = data(await call(w.viewer, "list_ticket_guest_shares", { ticket_id: t.id }));
    expect(v["choices"]).toEqual([]);
    expect(v["can_change"]).toBe(false);
  });

  it("K1531-API-025 ゲストに見せる（Claude から → 押す）：下書きでは今の相手を読むだけで変わらず、押すと見せる相手が足され、そのゲストの受け箱に届く", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const a = await guestGroup(w, "セイコー商事");
    const r = await call(w.boss, "update_ticket_guest_shares", { ticket_id: t.id, add: [a.id] });
    const d = draftOf(r);
    expect(d["tool"]).toBe("update_ticket_guest_shares");
    expect(((d["current"] as Json)["shared"] as Json[]).length).toBe(0);
    expect(await sharesOf(t.id)).toBe(0);
    const done = await press(w.boss, String(d["draft_id"]));
    expect(done.isError ?? false).toBe(false);
    expect((data(done)["shared"] as Json[]).map((x) => x["guest_group_id"])).toEqual([a.id]);
    expect(await sharesOf(t.id)).toBe(1);
    expect((await h.notes(a.guest, "ticket.guest_shared")).length).toBe(1);
  });

  it("K1531-API-026 ゲストに見せる：閲覧のみの人は 403・無いグループは 404 E-GST-040・20 を超えると 409 E-GST-041・外すのも同じ道で効く", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const a = await guestGroup(w, "セイコー商事");
    refused(await call(w.viewer, "update_ticket_guest_shares", { ticket_id: t.id, add: [a.id], direct: true }), 403);
    refused(
      await call(w.boss, "update_ticket_guest_shares", { ticket_id: t.id, add: [NO_SUCH], direct: true }),
      404,
      "E-GST-040",
    );
    const many: string[] = [];
    for (let i = 0; i < 20; i++) many.push((await guestGroup(w, `取引先${i}`)).id);
    expect(
      (await call(w.boss, "update_ticket_guest_shares", { ticket_id: t.id, add: many, direct: true })).isError ?? false,
    ).toBe(false);
    refused(
      await call(w.boss, "update_ticket_guest_shares", { ticket_id: t.id, add: [a.id], direct: true }),
      409,
      "E-GST-041",
    );
    expect(await sharesOf(t.id)).toBe(20);
    const off = await call(w.boss, "update_ticket_guest_shares", { ticket_id: t.id, remove: [many[0]], direct: true });
    expect(off.isError ?? false).toBe(false);
    expect(await sharesOf(t.id)).toBe(19);
  });

  it("K1531-API-027 守り（上限）：中で呼んだ口が上限なら 429 と待つ秒数が返り、渡しは増えない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    h.limits["listTicketHandovers"] = 1;
    try {
      await call(w.boss, "list_ticket_handovers", { ticket_id: t.id });
      const r = await call(w.boss, "list_ticket_handovers", { ticket_id: t.id });
      refused(r, 429);
      expect(typeof sc(r)["retry_after_sec"]).toBe("number");
    } finally {
      h.limits["listTicketHandovers"] = 10_000;
    }
  });

  it("K1531-API-028 守り（下書きの持ち主）：ほかの人が他人の下書きを押しても 404 で渡しはできない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const d = draftOf(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato)));
    refused(await press(w.suzuki, String(d["draft_id"])), 404);
    expect((await h.handoversOf(t.id)).length).toBe(0);
  });
});
