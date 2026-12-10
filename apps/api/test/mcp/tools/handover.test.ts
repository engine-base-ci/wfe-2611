// K-1531「MCP の道具（M6・9 個）：渡す（渡し・決まり・ゲストに見せる）」の試験。行 ID（K1531-API-…）は 11_tickets/K-1531.md の表の行と 1 対 1。
//   本物の Postgres・本物の口の入口（createApp と契約の op）・本物の口の振る舞い（段 9 とゲストに見せるの hooks）・段 9 の土台 handover.harness.ts。
//   MCP の口は K-1516 の registerMcp を同じアプリに結ぶ。鍵の確かめ（K-1514）とプランの可否（K-1517）は K-1516 の港の形の偽（mcp-core.test.ts と同じ差し方）。
// 試験が前提にする形（K-1516 の md「前提と制約」「実施事項」）:
//   tools/list の 1 つ ＝ { name, title, description, inputSchema, annotations: { title, readOnlyHint, destructiveHint, openWorldHint }, _meta?: { ui: { resourceUri, visibility } } }
//   tools/call の答え ＝ toResult：2xx は isError false・structuredContent ＝口の体／2xx でない は isError true・structuredContent ちょうど { status, code }（message も retry_after_sec も載らない）・本文は口の message（400・409・422）・429 は「混み合っています。…」
//   入力の形の誤り（inputSchema の確かめ）は isError true・本文「入力を直してください：…」・口は呼ばない
//   確かめの 3 つ（card "confirm"）は direct が真でない呼びでは書かず structuredContent.draft { tool, input, preview | handovers | current } を返す。カードの押すは同じ道具を direct: true で呼ぶ
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   まだ無いファイル（道具・土台）は試験の本体（it の中）で読む（切る段の smoke で準備ごと落とさない・answer=8f745003d023）
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { msg, setupHandover, WEB, type P, type World } from "../../features/F8/handover.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "..", "src", "mcp");
const NO_SUCH = "00000000-0000-4000-8000-0000000000cc";
const PRM = "https://api.kaname.test/.well-known/oauth-protected-resource/mcp";

const h = setupHandover("K1531");

type Json = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type CallResult = {
  isError?: boolean;
  structuredContent?: Json;
  content?: { type: string; text: string }[];
  _meta?: Json;
};
type ToolInfo = {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Json;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
  _meta?: { ui?: { resourceUri?: string } };
};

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

/** プランで閉じたまとまり（K-1517 の偽） */
const closed = new Set<string>();
let wired: Promise<void> | null = null;
/** 足す口の振る舞いを読み込み、MCP の口を 1 回だけ結ぶ（どの試験も最初の要求の前に呼ぶ） */
const ready = async (): Promise<void> => {
  await h.use(["handovers-read", "handovers-sender", "handover-claim", "ticket-guest-shares"]);
  await (wired ??= (async () => {
    const route = (await import(join(SRC, "route.ts"))) as Any;
    const gate = (await import(join(SRC, "gate.ts"))) as Any;
    const mine = (await import(join(SRC, "tools", "handover.ts"))) as Any;
    h.wrapResolve((base) => route.withMcpCall(base));
    route.registerMcp(h.app(), {
      tools: gate.buildRegistry([mine.tools]),
      implemented: () => true,
      // K-1517 の mcpPlanGate を包む港 McpPlanCheck と同じ形：人とまとまりを受けて真偽
      planAllows: async (_p: Any, group: string) => !closed.has(group),
      audit: gate.recordAudit(h.f.pool),
      // K-1514 の createOAuthTokenCheck と同じ形（港 McpTokenVerifier）：頭を受けて人か null。鍵は「k1531.<会社>.<人>」
      verifyToken: async (head: Headers) => {
        const m = /^Bearer k1531\.([0-9a-f-]{36})\.([0-9a-f-]{36})$/.exec(head.get("authorization") ?? "");
        if (!m) return null;
        return {
          resolved: {
            ctx: { tenantId: m[1]!, userId: m[2]!, role: "member", stepUpAt: null },
            sessionId: "",
            authUserId: "",
            termsPending: false,
            mfaPending: false,
          },
          clientId: "https://claude.ai/oauth/claude-code-client-metadata",
          clientName: "Claude",
        };
      },
      loadCard: async () => null,
      webBaseUrl: WEB,
      // K-1516 の McpRouteOptions は apiBaseUrl と sendOut を必須にする（toolContext が要求ごとに読む・mcp.harness.ts と同じ）
      apiBaseUrl: "https://api.kaname.test",
      sendOut: async () => ({ status: 200, body: null }),
      resourceMetadataUrl: PRM,
      allowedOrigins: ["https://claude.ai", WEB],
      version: "test",
    });
  })());
};

let rpcSeq = 0;
async function rpc(p: P, method: string, params: unknown): Promise<Json> {
  const r = await h.app().request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer k1531.${p.tenantId}.${p.id}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcSeq, method, params }),
  });
  expect(r.status).toBe(200);
  const b = (await r.json()) as Json;
  expect(b["error"]).toBeUndefined();
  return b["result"] as Json;
}
const call = async (p: P, name: string, args: Json): Promise<CallResult> =>
  (await rpc(p, "tools/call", { name, arguments: args })) as CallResult;
const listTools = async (p: P): Promise<ToolInfo[]> =>
  ((await rpc(p, "tools/list", {})) as { tools: ToolInfo[] }).tools;
const sc = (r: CallResult): Json => r.structuredContent ?? {};
const data = (r: CallResult): Json => (sc(r)["data"] ?? {}) as Json;
const draftOf = (r: CallResult): Json => (sc(r)["draft"] ?? {}) as Json;
const text = (r: CallResult): string => (r.content ?? []).map((c) => c.text).join("\n");
/** 断りの形：isError・中で呼んだ口の状態と番号。400・409・422 は本文に errors.json の文 */
function refused(r: CallResult, status: number, code?: string): void {
  expect(r.isError).toBe(true);
  expect(sc(r)["status"]).toBe(status);
  if (code) {
    expect(sc(r)["code"]).toBe(code);
    if ([400, 409, 422].includes(status) && code.startsWith("E-")) expect(text(r)).toContain(msg(code).split("{")[0]!);
  }
}
/** カードの「押す」：下書きの道具を下書きの入力と direct: true で呼ぶ */
const press = (p: P, d: Json): Promise<CallResult> =>
  call(p, String(d["tool"]), { ...(d["input"] as Json), direct: true });
/** 入力の形の誤り（道具の inputSchema の確かめ・口は呼ばない） */
function badInput(r: CallResult): void {
  expect(r.isError).toBe(true);
  expect(r.structuredContent).toBeUndefined();
  expect(text(r)).toContain("入力を直してください");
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
      // 識別子の欄は checkInput に任せる印として description に「uuid」（PM の決め P13 の足し）
      const props = (t.inputSchema?.["properties"] ?? {}) as Record<string, { description?: string }>;
      for (const k of ["ticket_id", "handover_id", "to_member_id", "to_scope_id", "member_id", "add", "remove"].filter(
        (x) => x in props,
      )) {
        expect(props[k]!.description ?? "", `${t.name}.${k}`).toMatch(/uuid/i);
      }
      const ro = ["list_ticket_handovers", "list_handover_rules", "list_ticket_guest_shares"].includes(t.name);
      expect(t.annotations?.readOnlyHint === true).toBe(ro);
      const destructive = ["answer_ticket_handover", "update_ticket_guest_shares"].includes(t.name);
      expect(t.annotations?.destructiveHint === true).toBe(destructive);
      const uri = t._meta?.ui?.resourceUri;
      if (CONFIRM.includes(t.name)) expect(uri).toBe("ui://kaname/card/confirm");
      else expect(uri).toBeUndefined();
    }
  });

  it("K1531-API-002 道具の定義：呼ぶ口（先頭が主・下書きで読む口が続く）・トグルのまとまり・カードが一覧（mcp-tools.md の M6）のとおり", async () => {
    const mine = (await import(join(SRC, "tools", "handover.ts"))) as {
      tools: readonly { name: string; operationIds: readonly string[]; group: string; card: string | null }[];
    };
    const by = Object.fromEntries(mine.tools.map((t) => [t.name, t]));
    expect(Object.keys(by).sort()).toEqual([...NAMES].sort());
    const want: Record<string, [string[], string, string | null]> = {
      list_ticket_handovers: [["listTicketHandovers"], "view", null],
      create_ticket_handover: [["createTicketHandover", "previewTicketHandover"], "handover", "confirm"],
      answer_ticket_handover: [["answerTicketHandover", "listTicketHandovers"], "handover", "confirm"],
      claim_ticket_handover: [["claimTicketHandover"], "handover", null],
      remind_ticket_handover: [["remindTicketHandover"], "handover", null],
      withdraw_ticket_handover: [["withdrawTicketHandover"], "handover", null],
      list_handover_rules: [["listHandoverRules"], "settings_read", null],
      list_ticket_guest_shares: [["listTicketGuestShares"], "view", null],
      update_ticket_guest_shares: [["updateTicketGuestShares", "listTicketGuestShares"], "handover", "confirm"],
    };
    for (const [name, [ops, group, card]] of Object.entries(want)) {
      expect([...(by[name]?.operationIds ?? [])]).toEqual(ops);
      expect(by[name]?.group).toBe(group);
      expect(by[name]?.card ?? null).toBe(card);
    }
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
    // 口の行の人は { member_id, display_name }（app.ticket_handovers_read の形）
    expect((rows[0]!["to"] as Json)["member_id"]).toBe(w.suzuki.id);
    expect((rows[0]!["from"] as Json)["member_id"]).toBe(w.boss.id);
    expect(rows[0]!["can"]).toBeTypeOf("object");
    const api = await h.json(await h.req("GET", `/tickets/${t.id}/handovers`, { headers: w.boss.auth }));
    expect(rows).toEqual(api["data"]);
  });

  it("K1531-API-004 渡しを読む：閲覧のみの人も読める・無い／別の会社のチケットは 404・uuid でない id は 422・前後に空白の id は外して通る", async () => {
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
    // 識別子の前後の空白は K-1516 の checkInput が外してから形を確かめる（PM の決め P5）＝空白の無い時と同じ答え
    const padded = await call(w.boss, "list_ticket_handovers", { ticket_id: ` ${t.id}\t` });
    expect(padded.isError ?? false).toBe(false);
    expect(sc(padded)["data"]).toEqual(sc(await call(w.boss, "list_ticket_handovers", { ticket_id: t.id }))["data"]);
  });

  it("K1531-API-005 渡す（Claude から）：下書きを返すだけで書かない（道具の名前・入力・下見の中身）・知らせもメールも出ない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const mails = h.mails.length;
    const r = await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato));
    expect(r.isError ?? false).toBe(false);
    const d = draftOf(r);
    expect(d["tool"]).toBe("create_ticket_handover");
    expect(d["input"]).toEqual(passArgs(t.id, w.sato));
    expect(r._meta?.["ui"]).toBeUndefined();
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
    const r = await press(w.boss, d);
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
    const rec = await h.one<{ n: string }>(
      `select count(*) as n from audit_events where tenant_id = $1 and action = 'mcp.tool_call' and target_id = 'create_ticket_handover'
         and payload->>'via' = 'claude' and payload->'operations' @> '[{"operation_id":"createTicketHandover","status":201}]'::jsonb`,
      [w.co.tenantId],
    );
    expect(Number(rec.n)).toBe(1);
  });

  it("K1531-API-007 渡す（押すの二度押し・同時）：渡しは 1 つ・片方は 201 の体、もう片方は 409 E-HND-004・相手の知らせは 1", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const d = draftOf(await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato)));
    const both = await Promise.all([press(w.boss, d), press(w.boss, d)]);
    const ok = both.filter((r) => !(r.isError ?? false));
    const ng = both.filter((r) => r.isError === true);
    expect(ok.length).toBe(1);
    expect(ng.length).toBe(1);
    refused(ng[0]!, 409, "E-HND-004");
    expect((await h.handoversOf(t.id)).length).toBe(1);
    expect((await h.handoversOf(t.id))[0]!["id"]).toBe(data(ok[0]!)["id"]);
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

  it("K1531-API-009 渡す：閲覧のみの人は下書きは 403 E-HND-002・直には 403 FORBIDDEN（入口の行の確かめ）・渡しは増えない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    refused(await call(w.viewer, "create_ticket_handover", passArgs(t.id, w.sato)), 403, "E-HND-002");
    // 直には書く口 createTicketHandover の入口の行の確かめ（app.ticket_writable）で止まる。番号は入口の共通の物（呼んだ口のまま）
    refused(await call(w.viewer, "create_ticket_handover", passArgs(t.id, w.sato, { direct: true })), 403, "FORBIDDEN");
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
    // 本文は口の message のまま（相手の名前は体の detail にあり、toResult は運ばない・K-1516）
    expect(text(r)).toBe(msg("E-HND-004"));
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

  it("K1531-API-012 渡す：知らない種類・知らない欄は入力の形の誤り（口を呼ばず下書きも無い）・理由が空白だけは口の 422（欄 reason）", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    for (const bad of [passArgs(t.id, w.sato, { kind: "escalate_now" }), passArgs(t.id, w.sato, { color: "red" })]) {
      badInput(await call(w.boss, "create_ticket_handover", bad));
      badInput(await call(w.boss, "create_ticket_handover", { ...bad, direct: true }));
    }
    const blank = await call(
      w.boss,
      "create_ticket_handover",
      passArgs(t.id, w.sato, { reason: "　 \n", direct: true }),
    );
    refused(blank, 422);
    expect(text(blank)).toContain("reason");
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
    refused(await press(w.boss, d), 409, "E-HND-009");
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
        r = await press(w.boss, d);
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
    const r = await call(w.sato, "answer_ticket_handover", { ticket_id: t.id, handover_id: id, decision: "accept" });
    const d = draftOf(r);
    expect(d["tool"]).toBe("answer_ticket_handover");
    expect(((d["handovers"] as Json[]) ?? []).map((x) => x["id"])).toContain(id);
    expect((await h.handover(id))?.["state"]).toBe("waiting");
    const done = await press(w.sato, d);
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
      ticket_id: t.id,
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

  it("K1531-API-017 答える：理由の無い断りは 422・答える人でない人は 403 FORBIDDEN（入口の行の確かめ）・決まった渡しは 409 E-HND-005", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    refused(
      await call(w.sato, "answer_ticket_handover", {
        ticket_id: t.id,
        handover_id: id,
        decision: "decline",
        direct: true,
      }),
      422,
    );
    refused(
      await call(w.suzuki, "answer_ticket_handover", {
        ticket_id: t.id,
        handover_id: id,
        decision: "accept",
        direct: true,
      }),
      403,
      "FORBIDDEN",
    );
    expect((await h.handover(id))?.["state"]).toBe("waiting");
    const t2 = await h.ticket(w);
    const gone = await h.waiting(w, { ticketId: t2.id, state: "withdrawn" });
    refused(
      await call(w.sato, "answer_ticket_handover", {
        ticket_id: t2.id,
        handover_id: gone,
        decision: "accept",
        direct: true,
      }),
      409,
      "E-HND-005",
    );
    refused(
      await call(w.sato, "answer_ticket_handover", {
        ticket_id: t.id,
        handover_id: NO_SUCH,
        decision: "accept",
        direct: true,
      }),
      404,
    );
  });

  it("K1531-API-018 引き取る：グループに配られた渡しを、グループを管理する人がグループの人に決めると担当者が替わる", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    // 配ったのは boss（既定）。配った人は答える人でない（app.handover_answerer）ので、mgr は配った人にしない
    const id = await h.waiting(w, { ticketId: t.id, kind: "distribute", to: null, toScope: w.co.eg });
    const r = await call(w.mgr, "claim_ticket_handover", { handover_id: id, member_id: w.sato.id });
    expect(r.isError ?? false).toBe(false);
    expect(await h.assigneeOf(t.id)).toBe(w.sato.id);
    expect((await h.handover(id))?.["state"]).not.toBe("waiting");
  });

  it("K1531-API-019 引き取る：答える人でない人は 403 FORBIDDEN（入口の行の確かめ）・グループの外の人は 409 E-HND-150・担当者は替わらない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id, kind: "distribute", from: w.mgr, to: null, toScope: w.co.jd });
    refused(
      await call(w.sato, "claim_ticket_handover", { handover_id: id, member_id: w.jdMember.id }),
      403,
      "FORBIDDEN",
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

  it("K1531-API-021 促す・取り下げる：渡した人でない人は 403 FORBIDDEN（入口の行の確かめ）・何も変わらない", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const id = await h.waiting(w, { ticketId: t.id });
    refused(await call(w.suzuki, "remind_ticket_handover", { handover_id: id }), 403, "FORBIDDEN");
    refused(await call(w.suzuki, "withdraw_ticket_handover", { handover_id: id }), 403, "FORBIDDEN");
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
    const done = await press(w.boss, d);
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

  it("K1531-API-027 守り（上限）：中で呼んだ口が上限なら isError・structuredContent の status 429・本文に「混み合っています」", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    h.limits["listTicketHandovers"] = 1;
    try {
      await call(w.boss, "list_ticket_handovers", { ticket_id: t.id });
      const r = await call(w.boss, "list_ticket_handovers", { ticket_id: t.id });
      refused(r, 429);
      expect(text(r)).toContain("混み合っています");
    } finally {
      h.limits["listTicketHandovers"] = 10_000;
    }
  });

  it("K1531-API-028 守り（プラン）：「渡す」のまとまりが閉じると、渡す道具は口を呼ばず断り・「見る」の道具は読める", async () => {
    await ready();
    const w = await h.world();
    const t = await h.ticket(w);
    closed.add("handover");
    try {
      const r = await call(w.boss, "create_ticket_handover", passArgs(t.id, w.sato, { direct: true }));
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("いまのプランでは使えません（渡す）");
      expect((await h.handoversOf(t.id)).length).toBe(0);
      const v = await call(w.boss, "list_ticket_handovers", { ticket_id: t.id });
      expect(v.isError ?? false).toBe(false);
    } finally {
      closed.delete("handover");
    }
  });
});
