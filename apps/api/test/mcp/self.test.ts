// K-1536「MCP の道具（M11・13 個）：自分（知らせ・お知らせ・障害・見方・自分の設定）」の試験（本物の Postgres・本物の口の入口・本物の /mcp）。
// テストの名前の頭の行 ID（K1536-API-…）は 11_tickets/K-1536.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 土台は段 11 の me.harness.ts（K-833・本物の DB・本物の createApp と契約の入口・偽の画面のログイン Bearer fake:member:<会社>:<人>）。
//   この葉の道具が中で呼ぶ口の振る舞い（hooks のファイル 8 枚）を extraHooks で読む。
// 試験が前提にする形（K-1516 の土台・11_tickets/K-1536.md「前提と制約」）:
//   /mcp は createApp に結ばれ、人の解決は createApp の resolve を通る（本番は OAuth の鍵・試験は土台の偽のログイン）。
//   住所は apps/api/src/mcp/route.ts の MCP_PATH（文字の定数）。JSON-RPC 2.0・状態を持たない（initialize なしで tools/list・tools/call が通る）。
//   道具は中で同じ口（同じ hooks・上限・入口 op.ts）を呼ぶ。口が 2xx なら structuredContent＝口の体そのまま・content[0].text＝その JSON。
//   口が 2xx 以外なら isError: true・structuredContent＝{ status: <口の状態コード>, ...口の体（code・message・field） }。
//   道具の入力の形が合わない（知らない欄・足りない・型が違う）は、口を呼ばずに断る（JSON-RPC の error か isError: true）。
//   この葉のファイル apps/api/src/mcp/tools/self.ts は `export const tools`（K-1516 の McpTool の並び）を持ち、各道具の group は "self"。
import { afterAll, describe, expect, it } from "vitest";
import { setupMe, type MeWorld, type P } from "../features/F10/me.harness.js";

const h = setupMe("me-profile.ts", {
  extraHooks: [
    "me-notify.ts",
    "notifications-list.ts",
    "notifications-read.ts",
    "notices-read.ts",
    "service-status-member.ts",
    "saved-views.ts",
    "saved-views-edit.ts",
  ],
});

/** 運営の会社（0003 の app.ops_tenant_id()・お知らせの持ち主） */
const OPS_TENANT = "00000000-0000-4000-8000-000000000001";
const TOOLS = [
  "list_notifications",
  "mark_notifications_read",
  "list_notices",
  "mark_notice_read",
  "get_service_status",
  "list_saved_views",
  "create_saved_view",
  "update_saved_view",
  "delete_saved_view",
  "get_me",
  "update_my_profile",
  "get_notification_settings",
  "update_notification_settings",
] as const;
const READ_ONLY = new Set([
  "list_notifications",
  "list_notices",
  "get_service_status",
  "list_saved_views",
  "get_me",
  "get_notification_settings",
]);
const DESTRUCTIVE = new Set(["delete_saved_view"]);

type Obj = Record<string, unknown>;
interface ToolOut {
  /** /mcp の HTTP の状態コード */
  http: number;
  /** JSON-RPC の error（入力の形の断りなど）。無ければ null */
  rpcError: Obj | null;
  isError: boolean;
  sc: Obj | null;
  text: string | null;
}

let rpcSeq = 0;
const made: string[] = [];
afterAll(async () => {
  // この回のお知らせの行を消す（共用の試験の DB・G-10）
  if (made.length && h.f) {
    await h.f.admin.query("delete from notice_deliveries where notice_id = any($1::uuid[])", [made]);
    await h.f.admin.query("delete from notices where id = any($1::uuid[])", [made]);
  }
});

/** /mcp の住所（K-1516 の定数）を、土台の call（/api/v1 からの道）の道に直す */
async function mcpRel(): Promise<string> {
  const { MCP_PATH } = (await import("../../src/mcp/route.js")) as { MCP_PATH: string };
  return MCP_PATH.startsWith("/api/v1/") ? MCP_PATH.slice("/api/v1".length) : `/../..${MCP_PATH}`;
}

/** JSON-RPC を 1 つ送り、答え（JSON か SSE の最後の data）を返す */
async function rpc(p: P, method: string, params: Obj): Promise<{ http: number; body: Obj }> {
  const r = await h.call(p, "POST", await mcpRel(), {
    body: { jsonrpc: "2.0", id: ++rpcSeq, method, params },
    headers: { accept: "application/json, text/event-stream" },
  });
  const raw = await r.text();
  const ct = r.headers.get("content-type") ?? "";
  let body: Obj = {};
  if (ct.includes("text/event-stream")) {
    const last = raw
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .pop();
    body = last ? (JSON.parse(last.slice(5).trim()) as Obj) : {};
  } else if (raw.trim()) {
    body = JSON.parse(raw) as Obj;
  }
  return { http: r.status, body };
}

async function tool(p: P, name: string, args: Obj = {}): Promise<ToolOut> {
  await h.ready();
  const { http, body } = await rpc(p, "tools/call", { name, arguments: args });
  const res = (body["result"] ?? null) as Obj | null;
  const content = (res?.["content"] ?? []) as { type: string; text?: string }[];
  return {
    http,
    rpcError: (body["error"] ?? null) as Obj | null,
    isError: res?.["isError"] === true,
    sc: (res?.["structuredContent"] ?? null) as Obj | null,
    text: content.find((c) => c.type === "text")?.text ?? null,
  };
}

/** 道具が成功した：HTTP 200・isError でない・text は structuredContent の JSON */
function ok(o: ToolOut): Obj {
  expect(o.http, JSON.stringify(o)).toBe(200);
  expect(o.rpcError, JSON.stringify(o)).toBeNull();
  expect(o.isError, JSON.stringify(o)).toBe(false);
  expect(o.sc).not.toBeNull();
  expect(JSON.parse(o.text ?? "null")).toEqual(o.sc);
  return o.sc!;
}
/** 口の断りがそのまま道具の断りになった：isError・status と code が口のまま */
function apiRefused(o: ToolOut, status: number, code?: string): void {
  expect(o.rpcError, JSON.stringify(o)).toBeNull();
  expect(o.isError, JSON.stringify(o)).toBe(true);
  expect(o.sc?.["status"], JSON.stringify(o)).toBe(status);
  if (code) expect(o.sc?.["code"], JSON.stringify(o)).toBe(code);
  expect(o.sc?.["data"]).toBeUndefined();
}
/** 入力の形の断り（口を呼ばない）：JSON-RPC の error か isError。data は返さない */
function shapeRefused(o: ToolOut): void {
  expect(o.rpcError !== null || o.isError, JSON.stringify(o)).toBe(true);
  expect(o.sc?.["data"]).toBeUndefined();
}

/** 口を直に呼んで体を返す（道具の答えと比べる正） */
async function direct(p: P, method: string, path: string, body?: unknown): Promise<{ status: number; body: Obj }> {
  const r = await h.call(p, method, path, body === undefined ? {} : { body });
  return { status: r.status, body: (await r.json()) as Obj };
}

/** 知らせ（鈴）の行を管理の接続で直に置く。PC がつながった種類（チケットを持たない）。id を返す */
async function bell(to: P, o: { readAgoMin?: number } = {}): Promise<string> {
  const r = await h.one<{ id: string }>(
    `insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, read_at, created_at)
     values ($1, $2, 'inapp', 'bridge.connected', $3, $4, $5, now() - interval '1 minute') returning id`,
    [
      to.tenantId,
      to.id,
      JSON.stringify({ device_id: "dev-1", device_label: "仕事用の PC" }),
      `k1536-${Date.now().toString(36)}-${++rpcSeq}`,
      o.readAgoMin === undefined ? null : new Date(Date.now() - o.readAgoMin * 60_000),
    ],
  );
  return r.id;
}
const readAtOf = async (id: string) =>
  (await h.one<{ read_at: Date | null }>("select read_at from notifications where id = $1", [id])).read_at;

/** 運営のお知らせを 1 つ置く（届け先はその会社だけ・出した後） */
async function opsNotice(tenantId: string, kind: "incident" | "maintenance" | "release" = "release"): Promise<string> {
  const r = await h.one<{ id: string }>(
    `insert into notices (tenant_id, kind_id, title, body, state, publish_at, placements, target_tenant_ids, affects)
     values ($1, $2, $3, '本文', 'published', now() - interval '1 minute', array['list'], $4, '{}'::jsonb) returning id`,
    [OPS_TENANT, kind, `K1536 ${kind}`, [tenantId]],
  );
  made.push(r.id);
  return r.id;
}

/** 同じ会社の同僚（席つき） */
const colleague = (w: MeWorld, key: string) =>
  h.make({ tenantId: w.tenantId, eg: w.eg }, key, `同僚 ${key}`, { groupRole: "member" });
/** 保存した見方を管理の接続で直に置く（作った人だけに見える） */
async function seedView(p: P, name: string): Promise<string> {
  const r = await h.one<{ id: string }>(
    `insert into saved_views (tenant_id, member_id, name, share, filters, columns, density)
     values ($1, $2, $3, 'self', '{}'::jsonb, '[]'::jsonb, 'normal') returning id`,
    [p.tenantId, p.id, name],
  );
  return r.id;
}
const viewRow = (id: string) => h.one<Obj>("select * from saved_views where id = $1", [id]);
/** 同じログインを別の会社にも入れる */
async function second(w: MeWorld) {
  const co = await h.f.company(`K1536 別の会社 ${++rpcSeq}`, "ZZ");
  const there = await h.f.alsoIn(w.member, co.tenantId, co.rootScope);
  return { co, there };
}
const settingsOf = async (p: P, ws?: string) =>
  (await direct(p, "GET", `/me/notification-settings${ws ? `?workspace_id=${ws}` : ""}`)).body["data"] as Obj;

describe("K-1536 MCP の道具：自分（知らせ・お知らせ・障害・見方・自分の設定）", () => {
  it("K1536-API-001 道具の一覧：13 個がそろい、題名・説明・入力の形・読むだけ／戻せないの印・まとまり（自分）・カード無しが決めたとおり", async () => {
    await h.ready();
    const w = await h.world();
    const { http, body } = await rpc(w.member, "tools/list", {});
    expect(http).toBe(200);
    const listed = ((body["result"] as Obj)["tools"] as Obj[]).filter((t) =>
      (TOOLS as readonly string[]).includes(String(t["name"])),
    );
    expect(listed.map((t) => t["name"]).sort()).toEqual([...TOOLS].sort());
    for (const t of listed) {
      const name = String(t["name"]);
      expect(typeof t["title"] === "string" && (t["title"] as string).trim().length > 0, name).toBe(true);
      expect(typeof t["description"] === "string" && (t["description"] as string).trim().length > 0, name).toBe(true);
      const schema = t["inputSchema"] as Obj;
      expect(schema["type"], name).toBe("object");
      expect(schema["additionalProperties"], name).toBe(false);
      const ann = (t["annotations"] ?? {}) as Obj;
      expect(ann["readOnlyHint"], name).toBe(READ_ONLY.has(name));
      expect(ann["destructiveHint"], name).toBe(DESTRUCTIVE.has(name));
      const ui = ((t["_meta"] ?? {}) as Obj)["ui"] as Obj | undefined;
      expect(ui?.["resourceUri"], name).toBeUndefined();
    }
    const { tools } = (await import("../../src/mcp/tools/self.js")) as { tools: { name: string; group: string }[] };
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOLS].sort());
    expect(new Set(tools.map((t) => t.group))).toEqual(new Set(["self"]));
  });

  it("K1536-API-002 list_notifications：口（GET /notifications）と同じ体を返す・未読だけ（unread true）と件数（limit）が口の問いに渡る・同じ会社の別の人の知らせは出ない", async () => {
    await h.ready();
    const w = await h.world();
    const mine = await bell(w.member);
    await bell(w.member, { readAgoMin: 5 });
    const theirs = await bell(w.admin2);
    const sc = ok(await tool(w.member, "list_notifications", { unread: true, limit: 5 }));
    const api = await direct(w.member, "GET", "/notifications?unread=true&limit=5");
    expect(api.status).toBe(200);
    expect(sc).toEqual(api.body);
    const ids = (sc["data"] as Obj[]).map((x) => x["id"]);
    expect(ids).toEqual([mine]);
    expect(ids).not.toContain(theirs);
    const all = ok(await tool(w.member, "list_notifications", { unread: false }));
    expect(all).toEqual((await direct(w.member, "GET", "/notifications?unread=false")).body);
    expect((all["data"] as Obj[]).length).toBe(2);
  });

  it("K1536-API-003 list_notifications の誤り：limit 51 は口の 422 がそのまま isError（status 422）・知らない欄（member_id）は口を呼ばずに断る", async () => {
    await h.ready();
    const w = await h.world();
    await bell(w.member);
    apiRefused(await tool(w.member, "list_notifications", { limit: 51 }), 422);
    shapeRefused(await tool(w.member, "list_notifications", { member_id: w.admin2.id }));
  });

  it("K1536-API-004 mark_notifications_read（1 件）：読んだ印が付き口の 1 件の形で返る・2 回目は最初の時刻のまま・read false で未読に戻る", async () => {
    await h.ready();
    const w = await h.world();
    const id = await bell(w.member);
    const sc = ok(await tool(w.member, "mark_notifications_read", { notification_id: id }));
    const d = sc["data"] as Obj;
    expect(d["id"]).toBe(id);
    expect(d["read"]).toBe(true);
    const first = await readAtOf(id);
    expect(first).not.toBeNull();
    ok(await tool(w.member, "mark_notifications_read", { notification_id: id, read: true }));
    expect((await readAtOf(id))?.getTime()).toBe(first!.getTime());
    const back = ok(await tool(w.member, "mark_notifications_read", { notification_id: id, read: false }));
    expect((back["data"] as Obj)["read"]).toBe(false);
    expect(await readAtOf(id)).toBeNull();
  });

  it("K1536-API-005 mark_notifications_read（全部）：all true で自分の未読が全部読んだになり { read: 件数 }・2 回目は 0・同じ会社の別の人の行は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const a = await bell(w.member);
    const b = await bell(w.member);
    const theirs = await bell(w.admin2);
    const sc = ok(await tool(w.member, "mark_notifications_read", { all: true }));
    expect(sc["data"]).toEqual({ read: 2 });
    expect(await readAtOf(a)).not.toBeNull();
    expect(await readAtOf(b)).not.toBeNull();
    expect(await readAtOf(theirs)).toBeNull();
    expect(ok(await tool(w.member, "mark_notifications_read", { all: true }))["data"]).toEqual({ read: 0 });
  });

  it("K1536-API-006 mark_notifications_read の守り：別の人の知らせ・無い id は口の 404 E-NTF-010 がそのまま isError・行は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const theirs = await bell(w.admin2);
    apiRefused(await tool(w.member, "mark_notifications_read", { notification_id: theirs }), 404, "E-NTF-010");
    apiRefused(
      await tool(w.member, "mark_notifications_read", { notification_id: "00000000-0000-4000-8000-000000000000" }),
      404,
      "E-NTF-010",
    );
    expect(await readAtOf(theirs)).toBeNull();
  });

  it("K1536-API-007 mark_notifications_read の入力の揺れ：notification_id と all の両方・どちらも無い・all false・知らない欄（member_id）は口を呼ばずに断り、読んだ印は 1 つも付かない", async () => {
    await h.ready();
    const w = await h.world();
    const id = await bell(w.member);
    shapeRefused(await tool(w.member, "mark_notifications_read", { notification_id: id, all: true }));
    shapeRefused(await tool(w.member, "mark_notifications_read", {}));
    shapeRefused(await tool(w.member, "mark_notifications_read", { all: false }));
    shapeRefused(await tool(w.member, "mark_notifications_read", { notification_id: id, member_id: w.member.id }));
    expect(await readAtOf(id)).toBeNull();
  });

  it("K1536-API-008 list_notices：口（GET /notices）と同じ体を返す・種類（kind）と未読だけ（unread true）が口の問いに渡る・自分の会社向けのお知らせが未読で出る", async () => {
    await h.ready();
    const w = await h.world();
    const inc = await opsNotice(w.tenantId, "incident");
    await opsNotice(w.tenantId, "release");
    const sc = ok(await tool(w.member, "list_notices", { kind: "incident" }));
    expect(sc).toEqual((await direct(w.member, "GET", "/notices?kind=incident")).body);
    const row = (sc["data"] as Obj[]).find((x) => x["id"] === inc);
    expect(row?.["unread"]).toBe(true);
    expect((sc["data"] as Obj[]).every((x) => x["kind"] === "incident")).toBe(true);
    const unread = ok(await tool(w.member, "list_notices", { unread: true }));
    expect(unread).toEqual((await direct(w.member, "GET", "/notices?unread=true")).body);
  });

  it("K1536-API-009 mark_notice_read：{ id, read_at } が返り本人の行が 1 つ・2 回目は最初の時刻のまま・一覧で未読でなくなる・別の会社向けは 404 E-PAGE-001 で行を作らない", async () => {
    await h.ready();
    const w = await h.world();
    const id = await opsNotice(w.tenantId);
    const sc = ok(await tool(w.member, "mark_notice_read", { notice_id: id }));
    const d = sc["data"] as Obj;
    expect(Object.keys(d).sort()).toEqual(["id", "read_at"]);
    expect(d["id"]).toBe(id);
    const again = ok(await tool(w.member, "mark_notice_read", { notice_id: id }));
    expect((again["data"] as Obj)["read_at"]).toBe(d["read_at"]);
    expect(
      await h.num(
        "select count(*) as n from notice_deliveries where notice_id = $1 and member_id = $2 and deleted_at is null",
        [id, w.member.id],
      ),
    ).toBe(1);
    const list = ok(await tool(w.member, "list_notices", {}));
    expect((list["data"] as Obj[]).find((x) => x["id"] === id)?.["unread"]).toBe(false);
    const elsewhere = await opsNotice(w.other.tenantId);
    apiRefused(await tool(w.member, "mark_notice_read", { notice_id: elsewhere }), 404, "E-PAGE-001");
    expect(await h.num("select count(*) as n from notice_deliveries where notice_id = $1", [elsewhere])).toBe(0);
  });

  it("K1536-API-010 mark_notice_read の失敗：読んだ印を書く所で DB が落ちると口の 503 E-PAGE-003 がそのまま isError・行は残らない・戻ればもう一度で書ける", async () => {
    await h.ready();
    const w = await h.world();
    const id = await opsNotice(w.tenantId);
    await h.breakOn("notice_deliveries", w.tenantId, "insert", async () => {
      apiRefused(await tool(w.member, "mark_notice_read", { notice_id: id }), 503, "E-PAGE-003");
    });
    expect(await h.num("select count(*) as n from notice_deliveries where notice_id = $1", [id])).toBe(0);
    ok(await tool(w.member, "mark_notice_read", { notice_id: id }));
  });

  it("K1536-API-011 get_service_status：口（GET /service-status）と同じ体を返す（障害・保守の今）・入力を受けない（知らない欄は断る）", async () => {
    await h.ready();
    const w = await h.world();
    const sc = ok(await tool(w.member, "get_service_status", {}));
    const api = await direct(w.member, "GET", "/service-status");
    expect(api.status).toBe(200);
    expect(sc).toEqual(api.body);
    shapeRefused(await tool(w.member, "get_service_status", { tenant_id: w.other.tenantId }));
  });

  it("K1536-API-012 list_saved_views：口（GET /saved_views）と同じ体を返す・share self が口の問いに渡る・同僚の自分だけの見方は出ない", async () => {
    await h.ready();
    const w = await h.world();
    const c = await colleague(w, "sv12");
    const mine = await seedView(w.member, "K1536 わたしの見方");
    const theirs = await seedView(c, "K1536 同僚の見方");
    const sc = ok(await tool(w.member, "list_saved_views", { share: "self" }));
    expect(sc).toEqual((await direct(w.member, "GET", "/saved_views?share=self")).body);
    const ids = (sc["data"] as Obj[]).map((x) => x["id"]);
    expect(ids).toContain(mine);
    expect(ids).not.toContain(theirs);
  });

  it("K1536-API-013 create_saved_view：行が 1 つでき（作った人は本人・自分だけ）口の 201 の体を返す・一覧に出る。空白だけの名前は口の 422 E-VWS-001 がそのまま isError で行は増えない", async () => {
    await h.ready();
    const w = await h.world();
    const before = await h.num("select count(*) as n from saved_views where member_id = $1", [w.member.id]);
    const sc = ok(
      await tool(w.member, "create_saved_view", {
        name: "K1536 期限の近い物",
        share: "self",
        filters: { due: "week" },
      }),
    );
    const d = sc["data"] as Obj;
    expect(d["name"]).toBe("K1536 期限の近い物");
    const row = await viewRow(String(d["id"]));
    expect(row["member_id"]).toBe(w.member.id);
    expect(row["share"]).toBe("self");
    expect(row["deleted_at"]).toBeNull();
    const list = ok(await tool(w.member, "list_saved_views", {}));
    expect((list["data"] as Obj[]).map((x) => x["id"])).toContain(d["id"]);
    apiRefused(await tool(w.member, "create_saved_view", { name: "　 ", share: "self" }), 422, "E-VWS-001");
    expect(await h.num("select count(*) as n from saved_views where member_id = $1", [w.member.id])).toBe(before + 1);
  });

  it("K1536-API-014 update_saved_view：自分の見方の名前が変わり口の 200 の体を返す・同僚の自分だけの見方は口の 404 がそのまま isError で変わらない・saved_view_id が無いは断る", async () => {
    await h.ready();
    const w = await h.world();
    const c = await colleague(w, "sv14");
    const mine = await seedView(w.member, "K1536 前の名前");
    const theirs = await seedView(c, "K1536 同僚の名前");
    const sc = ok(await tool(w.member, "update_saved_view", { saved_view_id: mine, name: "K1536 後の名前" }));
    expect((sc["data"] as Obj)["name"]).toBe("K1536 後の名前");
    expect((await viewRow(mine))["name"]).toBe("K1536 後の名前");
    apiRefused(await tool(w.member, "update_saved_view", { saved_view_id: theirs, name: "K1536 乗っ取り" }), 404);
    expect((await viewRow(theirs))["name"]).toBe("K1536 同僚の名前");
    shapeRefused(await tool(w.member, "update_saved_view", { name: "K1536 的なし" }));
  });

  it("K1536-API-015 delete_saved_view：自分の見方に消した印が付き { id } を返す・一覧に出ない・2 回目は 404・同僚の見方は 404 で残る", async () => {
    await h.ready();
    const w = await h.world();
    const c = await colleague(w, "sv15");
    const mine = await seedView(w.member, "K1536 消す見方");
    const theirs = await seedView(c, "K1536 同僚の残る見方");
    const sc = ok(await tool(w.member, "delete_saved_view", { saved_view_id: mine }));
    expect(sc["data"]).toEqual({ id: mine });
    expect((await viewRow(mine))["deleted_at"]).not.toBeNull();
    const list = ok(await tool(w.member, "list_saved_views", {}));
    expect((list["data"] as Obj[]).map((x) => x["id"])).not.toContain(mine);
    apiRefused(await tool(w.member, "delete_saved_view", { saved_view_id: mine }), 404);
    apiRefused(await tool(w.member, "delete_saved_view", { saved_view_id: theirs }), 404);
    expect((await viewRow(theirs))["deleted_at"]).toBeNull();
  });

  it("K1536-API-016 get_me：口（GET /me）と同じ体を返す（名前・役割・今のワークスペース）・知らない欄は断る", async () => {
    await h.ready();
    const w = await h.world();
    const sc = ok(await tool(w.member, "get_me", {}));
    const api = await direct(w.member, "GET", "/me");
    expect(api.status).toBe(200);
    expect(sc).toEqual(api.body);
    shapeRefused(await tool(w.member, "get_me", { member_id: w.admin.id }));
  });

  it("K1536-API-017 update_my_profile：呼び名と時間帯が変わり口の 200 の体を返す・別の読み（GET /me）にも出る。空白だけの名前は口の 422 E-ME-001・知らない欄（email）は断り、どちらも変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const sc = ok(await tool(w.member, "update_my_profile", { call_name: "すずき", timezone: "UTC" }));
    expect(sc).toEqual((await direct(w.member, "GET", "/me")).body);
    const me = JSON.stringify(sc);
    expect(me).toContain("すずき");
    expect(me).toContain("UTC");
    apiRefused(await tool(w.member, "update_my_profile", { name: "　" }), 422, "E-ME-001");
    shapeRefused(await tool(w.member, "update_my_profile", { email: "x@example.com" }));
    expect((await direct(w.member, "GET", "/me")).body).toEqual(sc);
  });

  it("K1536-API-018 get_notification_settings：口と同じ体を返す・workspace_id で入っている別の会社の設定を読む・入っていない会社は口の 404 がそのまま isError", async () => {
    await h.ready();
    const w = await h.world();
    const { co } = await second(w);
    expect(ok(await tool(w.member, "get_notification_settings", {}))).toEqual(
      (await direct(w.member, "GET", "/me/notification-settings")).body,
    );
    const there = ok(await tool(w.member, "get_notification_settings", { workspace_id: co.tenantId }));
    expect(there).toEqual(
      (await direct(w.member, "GET", `/me/notification-settings?workspace_id=${co.tenantId}`)).body,
    );
    expect((there["data"] as Obj)["workspace_id"]).toBe(co.tenantId);
    apiRefused(await tool(w.member, "get_notification_settings", { workspace_id: w.other.tenantId }), 404);
  });

  it("K1536-API-019 update_notification_settings（直す）：メールのまとめを切ると口の 200 の体を返し読み直しに出る・workspace_id を指すとその会社だけ変わる", async () => {
    await h.ready();
    const w = await h.world();
    const { co } = await second(w);
    const sc = ok(await tool(w.member, "update_notification_settings", { email_digest: false }));
    expect((sc["data"] as Obj)["email_digest"]).toBe(false);
    expect((await settingsOf(w.member))["email_digest"]).toBe(false);
    expect((await settingsOf(w.member, co.tenantId))["email_digest"]).toBe(true);
    ok(
      await tool(w.member, "update_notification_settings", {
        workspace_id: co.tenantId,
        quiet_hours: { preset: "off" },
      }),
    );
    expect((await settingsOf(w.member, co.tenantId))["quiet_hours"]).toEqual({ preset: "off" });
    expect((await settingsOf(w.member))["quiet_hours"]).not.toEqual({ preset: "off" });
  });

  it("K1536-API-020 update_notification_settings（写す）：copy で今の会社の設定が写し先に置き換わり口の 201 の体（copied_to）を返す。copy と直す欄を一緒に送る・写し先が空は断り何も変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const { co } = await second(w);
    ok(
      await tool(w.member, "update_notification_settings", {
        email_digest: false,
        quiet_hours: { preset: "weekend_only" },
      }),
    );
    const sc = ok(
      await tool(w.member, "update_notification_settings", {
        copy: { from_workspace_id: w.tenantId, to_workspace_ids: [co.tenantId] },
      }),
    );
    expect((sc["data"] as Obj)["copied_to"]).toEqual([co.tenantId]);
    expect(await settingsOf(w.member, co.tenantId)).toMatchObject({
      email_digest: false,
      quiet_hours: { preset: "weekend_only" },
    });
    const { co: co2 } = await second(w);
    shapeRefused(
      await tool(w.member, "update_notification_settings", {
        email_digest: true,
        copy: { from_workspace_id: w.tenantId, to_workspace_ids: [co2.tenantId] },
      }),
    );
    shapeRefused(
      await tool(w.member, "update_notification_settings", {
        copy: { from_workspace_id: w.tenantId, to_workspace_ids: [] },
      }),
    );
    expect((await settingsOf(w.member, co2.tenantId))["email_digest"]).toBe(true);
    expect((await settingsOf(w.member))["email_digest"]).toBe(false);
  });

  it("K1536-API-021 update_notification_settings の断り：新しい端末の知らせを切ると口の 409 E-ME-040 がそのまま isError・同じ体のほかの変更も入らない", async () => {
    await h.ready();
    const w = await h.world();
    apiRefused(
      await tool(w.member, "update_notification_settings", {
        email_digest: false,
        events: [{ key: "new_device", bell: false }],
      }),
      409,
      "E-ME-040",
    );
    expect((await settingsOf(w.member))["email_digest"]).toBe(true);
  });

  it("K1536-API-022 止めた人：get_me・list_notifications を呼んでも中身を返さない（HTTP か道具の答えの状態が 401／403）", async () => {
    await h.ready();
    const w = await h.world();
    await bell(w.stopped);
    for (const name of ["get_me", "list_notifications"]) {
      const o = await tool(w.stopped, name, {});
      expect(o.sc?.["data"], name).toBeUndefined();
      const status = o.http === 200 ? o.sc?.["status"] : o.http;
      expect([401, 403], `${name} ${JSON.stringify(o)}`).toContain(status);
    }
  });
});
