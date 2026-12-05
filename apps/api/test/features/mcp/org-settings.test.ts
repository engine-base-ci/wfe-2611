// K-1538「MCP の道具（M13）：会社の組み立て」の試験・その 1（グループ・層・ゲストのグループ・人の並び・会社の設定・まとまりの守り）。
//   行 ID（K1538-API-001〜037）は 11_tickets/K-1538.md の表と 1 対 1。招く 4 つは org-invite.test.ts（K1538-API-040〜060）。
//   本物の Postgres・本物の口の入口（createApp と契約の op）・本物の口の振る舞い（hooks）。Claude の呼び出しは MCP の口（K-1516 の /mcp）を通す。
//   土台は K-1516 の apps/api/test/features/mcp/mcp.harness.ts（setupMcp）。K-1516 の文に書いた名前だけを使う：
//     setupMcp({ hooks })        → AdminHarness（K-800 の admin.harness.ts：world・make・call・json・num・rows・one・audits・breakOn・mails・failMailTo・limits）に下を足した物
//     h.tool(p, name, args, o?)  → Claude（モデル）から tools/call。答え ToolReply { isError, data, text, meta }
//                                   data：通れば口の答えの体そのまま／口が断れば { status, ...口の断りの体 }
//     h.press(p, draft, o?)      → 確かめのカードのボタンから同じ道具を呼ぶ（下書きの答えの合言葉を添える・visibility app）
//     h.tools(p)                 → tools/list の道具（name・title・description・inputSchema・annotations・_meta）
//     h.closeGroup(tenantId, g)  → その会社のプランでトグルのまとまり g（D-191.7 の名前）を閉じる／h.openGroup で開け直す
//     h.claudeAudits(tenantId, action) → 証跡のうち「本人（Claude から）」の印が付いた行の数
//     CARD_URIS.confirm（apps/api/src/mcp/cards/uris.ts）
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import type { World } from "../F10/admin.harness.js";
import { setupMcp, type ToolReply } from "./mcp.harness.js";

const h = setupMcp({
  hooks: [
    "f10-admin",
    "f10-layers",
    "tickets",
    "guest-groups",
    "guest-group-edit",
    "workspace-invitations",
    "workspace-invitation-link",
    "workspace-settings",
  ],
});

const READS = [
  "list_scopes",
  "list_layers",
  "list_guest_groups",
  "get_member",
  "list_workspace_members",
  "get_workspace_settings",
];
const WRITES = [
  "create_scope",
  "update_scope",
  "create_layer",
  "update_layer",
  "create_guest_group",
  "update_guest_group",
  "delete_guest_group",
  "invite_members",
  "create_invitation_link",
  "resend_invitation",
  "revoke_invitation",
  "update_workspace_settings",
];
const DESTRUCTIVE = ["delete_guest_group", "invite_members", "resend_invitation", "revoke_invitation"];
const PLAN_OFF = "いまのプランでは使えません";

type J = Record<string, unknown>;
const d = (r: ToolReply): J => r.data as J;
const inner = (r: ToolReply): J => (d(r)["data"] as J) ?? d(r);
const scopes = (w: World) =>
  h.num("select count(*) as n from scopes where tenant_id = $1 and deleted_at is null", [w.tenantId]);
const layers = (w: World) => h.num("select count(*) as n from layers where tenant_id = $1", [w.tenantId]);
const guestGroups = (w: World) =>
  h.num("select count(*) as n from guest_groups where tenant_id = $1 and deleted_at is null", [w.tenantId]);
const audits = (w: World) => h.num("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]);
/** 口に直に送った答え（status と体） */
const direct = async (p: World["admin"], method: string, path: string, body?: unknown) => {
  const r = await h.call(p, method, path, body === undefined ? {} : { body });
  return { status: r.status, body: (await h.json(r)) as J };
};
const sameAsApi = (t: ToolReply, a: { status: number; body: J }) => {
  if (a.status >= 400) {
    expect(t.isError).toBe(true);
    expect(d(t)["status"]).toBe(a.status);
    expect(d(t)["code"]).toBe(a.body["code"]);
  } else {
    expect(t.isError, t.text).toBe(false);
  }
};
const guestGroup = async (w: World, name: string) =>
  (
    await h.one<{ id: string }>(
      "insert into guest_groups (tenant_id, name, request_scope_id, created_by) values ($1, $2, $3, $4) returning id",
      [w.tenantId, name, w.eg, w.admin.id],
    )
  ).id;

describe("K-1538 MCP の道具（M13）：グループ・層・ゲスト・人の並び・会社の設定", () => {
  it("K1538-API-001 tools/list：18 の名前・title・読むだけ 6 つ・戻せない 4 つ・確かめのカードは invite_members だけ", async () => {
    await h.ready();
    const w = await h.world();
    const { CARD_URIS } = (await import("../../../src/mcp/cards/uris.js")) as { CARD_URIS: Record<string, string> };
    const all = await h.tools(w.admin);
    const mine = all.filter((t) => [...READS, ...WRITES].includes(String(t["name"])));
    expect(mine.map((t) => t["name"]).sort()).toEqual([...READS, ...WRITES].sort());
    for (const t of mine) {
      const name = String(t["name"]);
      const a = (t["annotations"] ?? {}) as J;
      expect(String(t["title"] ?? "").length, name).toBeGreaterThan(0);
      expect(String(t["description"] ?? ""), name).toMatch(/[ぁ-んァ-ン一-龥]/);
      expect(a["readOnlyHint"] === true, name).toBe(READS.includes(name));
      expect(a["destructiveHint"] === true, name).toBe(DESTRUCTIVE.includes(name));
      const uri = ((t["_meta"] as J | undefined)?.["ui"] as J | undefined)?.["resourceUri"];
      expect(uri ?? null, name).toBe(name === "invite_members" ? CARD_URIS["confirm"] : null);
    }
  });

  it("K1538-API-002 入力の形：契約の体の欄と道の id・一覧は絞りの欄と cursor・limit だけ（sort は出さない）・知らない欄は持たない", async () => {
    await h.ready();
    const w = await h.world();
    const byName = Object.fromEntries((await h.tools(w.admin)).map((t) => [String(t["name"]), t]));
    const props = (n: string) => Object.keys(((byName[n]?.["inputSchema"] as J)?.["properties"] ?? {}) as J).sort();
    const req = (n: string) => ((((byName[n]?.["inputSchema"] as J)?.["required"] ?? []) as string[]) ?? []).sort();
    expect(props("create_scope")).toEqual(
      ["color", "layer_id", "manager_member_ids", "member_ids", "name", "parent_id", "ticket_prefix"].sort(),
    );
    expect(props("update_scope")).toEqual(["color", "id", "manager_member_ids", "name", "position"].sort());
    expect(req("update_scope")).toContain("id");
    expect(props("list_scopes")).toEqual(["cursor", "layer_id", "limit"]);
    expect(props("list_guest_groups")).toEqual(["cursor", "limit", "scope_id"]);
    expect(props("invite_members")).toEqual(["emails", "guest_group_id", "message", "role_key", "scope_id"]);
    expect(props("update_workspace_settings")).toEqual(["name"]);
    expect(props("get_workspace_settings")).toEqual([]);
    for (const n of ["create_scope", "update_layer", "delete_guest_group", "resend_invitation"])
      expect((byName[n]?.["inputSchema"] as J)["additionalProperties"], n).toBe(false);
  });

  it("K1538-API-003 list_scopes：メンバーが読める・営業・受託開発・経理の 3 つ・口 GET /scopes と同じ並び", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.tool(w.member, "list_scopes", {});
    expect(t.isError, t.text).toBe(false);
    const api = await direct(w.member, "GET", "/scopes");
    expect(d(t)["data"]).toEqual(api.body["data"]);
    const names = (d(t)["data"] as J[]).map((s) => s["name"]);
    expect(names).toEqual(expect.arrayContaining(["営業", "受託開発", "経理"]));
  });

  it("K1538-API-004 list_scopes：layer_id で絞る・口と同じ答え／uuid でない layer_id は 422 で口と同じ", async () => {
    await h.ready();
    const w = await h.world();
    const lay = await h.tool(w.admin, "create_layer", { label: "事業部", order_no: 2 });
    const layerId = String(inner(lay)["id"]);
    const t = await h.tool(w.member, "list_scopes", { layer_id: layerId });
    expect(d(t)["data"]).toEqual((await direct(w.member, "GET", `/scopes?layer_id=${layerId}`)).body["data"]);
    const bad = await h.tool(w.member, "list_scopes", { layer_id: "abc" });
    expect(bad.isError).toBe(true);
    expect(d(bad)["status"]).toBe(422);
  });

  it("K1538-API-005 create_scope：管理者が足す → 答えに id・scopes に名前・番号の頭・親・色の行が 1 つ・list_scopes で読み直すと在る", async () => {
    await h.ready();
    const w = await h.world();
    const before = await scopes(w);
    const t = await h.tool(w.admin, "create_scope", {
      name: "カスタマーサポート",
      ticket_prefix: "CS",
      parent_id: w.eg,
      color: "plum",
    });
    expect(t.isError, t.text).toBe(false);
    const id = String(inner(t)["id"]);
    expect(await scopes(w)).toBe(before + 1);
    const row = await h.one<J>("select name, ticket_prefix, parent_id, color from scopes where id = $1", [id]);
    expect(row).toEqual({ name: "カスタマーサポート", ticket_prefix: "CS", parent_id: w.eg, color: "plum" });
    const again = await h.tool(w.admin, "list_scopes", {});
    expect((d(again)["data"] as J[]).map((s) => s["id"])).toContain(id);
  });

  it("K1538-API-006 create_scope 入力の誤り：番号の頭「T」・色が 6 つの外 → isError・422・code と欄は口に直に送った答えと同じ・行は増えない", async () => {
    await h.ready();
    const w = await h.world();
    const before = await scopes(w);
    for (const body of [
      { name: "試験", ticket_prefix: "T" },
      { name: "試験", ticket_prefix: "QA", color: "black" },
    ]) {
      const t = await h.tool(w.admin, "create_scope", body);
      const api = await direct(w.admin, "POST", "/scopes", body);
      expect(api.status).toBe(422);
      sameAsApi(t, api);
      expect(d(t)["details"] ?? d(t)["field"]).toEqual(api.body["details"] ?? api.body["field"]);
    }
    expect(await scopes(w)).toBe(before);
  });

  it("K1538-API-007 create_scope 同じ番号の頭 → 409 E-GRP-010・口の文と同じ・行は 1 つのまま", async () => {
    await h.ready();
    const w = await h.world();
    const before = await scopes(w);
    const t = await h.tool(w.admin, "create_scope", { name: "別の営業", ticket_prefix: "EG" });
    expect(t.isError).toBe(true);
    expect(d(t)).toMatchObject({ status: 409, code: "E-GRP-010" });
    expect(t.text).toContain(String(d(t)["message"]));
    expect(await scopes(w)).toBe(before);
  });

  it("K1538-API-008 create_scope 役割：マネージャー・メンバー・閲覧のみ → 403 FORBIDDEN・行は増えない（判定は口の入口）", async () => {
    await h.ready();
    const w = await h.world();
    const before = await scopes(w);
    for (const p of [w.mgr, w.member, w.viewer]) {
      const t = await h.tool(p, "create_scope", { name: `役割 ${p.name}`, ticket_prefix: "RL" });
      expect(t.isError, p.name).toBe(true);
      expect(d(t), p.name).toMatchObject({ status: 403, code: "FORBIDDEN" });
    }
    expect(await scopes(w)).toBe(before);
  });

  it("K1538-API-009 update_scope：名前と色を直す → 答えに新しい名前・DB の行が変わる・送らない欄（番号の頭）は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.tool(w.admin, "update_scope", { id: w.jd, name: "受託開発部", color: "teal" });
    expect(t.isError, t.text).toBe(false);
    expect(inner(t)["name"]).toBe("受託開発部");
    expect(await h.one("select name, color, ticket_prefix from scopes where id = $1", [w.jd])).toEqual({
      name: "受託開発部",
      color: "teal",
      ticket_prefix: "JD",
    });
  });

  it("K1538-API-010 update_scope：無い id・別の会社の id → 404 E-GRP-002（口と同じ）・別の会社の行は変わらない／id だけ → 422 E-GRP-004", async () => {
    await h.ready();
    const w = await h.world();
    const none = await h.tool(w.admin, "update_scope", { id: "00000000-0000-4000-8000-0000000000dd", name: "x" });
    expect(d(none)).toMatchObject({ status: 404, code: "E-GRP-002" });
    const other = await h.tool(w.admin, "update_scope", { id: w.other.rootScope, name: "乗っ取り" });
    expect(d(other)).toMatchObject({ status: 404, code: "E-GRP-002" });
    expect((await h.one<J>("select name from scopes where id = $1", [w.other.rootScope]))["name"]).not.toBe("乗っ取り");
    const empty = await h.tool(w.admin, "update_scope", { id: w.jd });
    sameAsApi(empty, await direct(w.admin, "PATCH", `/scopes/${w.jd}`, {}));
    expect(d(empty)["status"]).toBe(422);
  });

  it("K1538-API-011 list_layers：メンバーが読める・口 GET /layers と同じ", async () => {
    await h.ready();
    const w = await h.world();
    await h.tool(w.admin, "create_layer", { label: "本部", order_no: 1 });
    const t = await h.tool(w.member, "list_layers", {});
    expect(t.isError, t.text).toBe(false);
    expect(d(t)["data"]).toEqual((await direct(w.member, "GET", "/layers")).body["data"]);
    expect((d(t)["data"] as J[]).map((l) => l["label"])).toContain("本部");
  });

  it("K1538-API-012 create_layer：管理者が足す → layers に 1 行・list_layers で読み直すと在る／同じ名前は 409 E-GRP-019", async () => {
    await h.ready();
    const w = await h.world();
    const before = await layers(w);
    const t = await h.tool(w.admin, "create_layer", { label: "事業部", order_no: 2 });
    expect(t.isError, t.text).toBe(false);
    expect(await layers(w)).toBe(before + 1);
    const id = String(inner(t)["id"]);
    expect((d(await h.tool(w.admin, "list_layers", {}))["data"] as J[]).map((l) => l["id"])).toContain(id);
    const dup = await h.tool(w.admin, "create_layer", { label: "事業部", order_no: 3 });
    expect(d(dup)).toMatchObject({ status: 409, code: "E-GRP-019" });
    expect(await layers(w)).toBe(before + 1);
  });

  it("K1538-API-013 update_layer：名前を直す → DB が変わる／無い id → 404 E-GRP-007／体が空 → 422", async () => {
    await h.ready();
    const w = await h.world();
    const id = String(inner(await h.tool(w.admin, "create_layer", { label: "課", order_no: 3 }))["id"]);
    const t = await h.tool(w.admin, "update_layer", { id, label: "チーム" });
    expect(t.isError, t.text).toBe(false);
    expect((await h.one<J>("select label from layers where id = $1", [id]))["label"]).toBe("チーム");
    const none = await h.tool(w.admin, "update_layer", { id: "00000000-0000-4000-8000-0000000000dd", label: "x" });
    expect(d(none)).toMatchObject({ status: 404, code: "E-GRP-007" });
    const empty = await h.tool(w.admin, "update_layer", { id });
    expect(d(empty)["status"]).toBe(422);
  });

  it("K1538-API-014 層の書く 2 つを役割の無い人（メンバー・マネージャー）→ 403・行は増えず名前も変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const id = String(inner(await h.tool(w.admin, "create_layer", { label: "部", order_no: 2 }))["id"]);
    const before = await layers(w);
    for (const p of [w.member, w.mgr]) {
      expect(d(await h.tool(p, "create_layer", { label: "勝手", order_no: 4 })), p.name).toMatchObject({ status: 403 });
      expect(d(await h.tool(p, "update_layer", { id, label: "勝手" })), p.name).toMatchObject({ status: 403 });
    }
    expect(await layers(w)).toBe(before);
    expect((await h.one<J>("select label from layers where id = $1", [id]))["label"]).toBe("部");
  });

  it("K1538-API-015 list_guest_groups：社内の人が読める・口と同じ／届け先で絞る", async () => {
    await h.ready();
    const w = await h.world();
    await guestGroup(w, "セイコー商事");
    const t = await h.tool(w.admin, "list_guest_groups", {});
    expect(t.isError, t.text).toBe(false);
    expect(d(t)).toEqual((await direct(w.admin, "GET", "/guest-groups")).body);
    expect(JSON.stringify(d(t))).toContain("セイコー商事");
    const f = await h.tool(w.admin, "list_guest_groups", { scope_id: w.eg });
    expect(d(f)).toEqual((await direct(w.admin, "GET", `/guest-groups?scope_id=${w.eg}`)).body);
  });

  it("K1538-API-016 create_guest_group：作る → 行と届け先・答えの名前／同じ名前（全角半角・前後の空白の揺れ）→ 409 E-GST-002 欄なし・行は 1 つ", async () => {
    await h.ready();
    const w = await h.world();
    const before = await guestGroups(w);
    const t = await h.tool(w.admin, "create_guest_group", { name: "ABC 商事", request_scope_id: w.eg });
    expect(t.isError, t.text).toBe(false);
    expect(await guestGroups(w)).toBe(before + 1);
    expect(JSON.stringify(d(t))).toContain("ABC 商事");
    const dup = await h.tool(w.admin, "create_guest_group", { name: " ＡＢＣ 商事 ", request_scope_id: w.eg });
    expect(d(dup)).toMatchObject({ status: 409, code: "E-GST-002" });
    for (const k of ["field", "details"]) expect(Object.keys(d(dup))).not.toContain(k);
    expect(await guestGroups(w)).toBe(before + 1);
  });

  it("K1538-API-017 update_guest_group：名前を直す → DB が変わる／無い id → 404 E-GST-001", async () => {
    await h.ready();
    const w = await h.world();
    const id = await guestGroup(w, "旧い名前");
    const t = await h.tool(w.admin, "update_guest_group", { id, name: "新しい名前" });
    expect(t.isError, t.text).toBe(false);
    expect((await h.one<J>("select name from guest_groups where id = $1", [id]))["name"]).toBe("新しい名前");
    const none = await h.tool(w.admin, "update_guest_group", { id: "00000000-0000-4000-8000-0000000000dd", name: "x" });
    expect(d(none)).toMatchObject({ status: 404, code: "E-GST-001" });
  });

  it("K1538-API-018 delete_guest_group：消す → deleted_at が付き一覧から消える・証跡 guest_group.deleted が 1 行／2 回目 → 404 E-GST-001", async () => {
    await h.ready();
    const w = await h.world();
    const id = await guestGroup(w, "消す会社");
    const t = await h.tool(w.admin, "delete_guest_group", { id });
    expect(t.isError, t.text).toBe(false);
    expect((await h.one<J>("select deleted_at from guest_groups where id = $1", [id]))["deleted_at"]).not.toBeNull();
    expect(JSON.stringify(d(await h.tool(w.admin, "list_guest_groups", {})))).not.toContain("消す会社");
    expect(await h.audits(w.tenantId, "guest_group.deleted")).toBe(1);
    const again = await h.tool(w.admin, "delete_guest_group", { id });
    expect(d(again)).toMatchObject({ status: 404, code: "E-GST-001" });
    expect(await h.audits(w.tenantId, "guest_group.deleted")).toBe(1);
  });

  it("K1538-API-019 ゲストのグループの書く 3 つを招く権限の無い人（メンバー・閲覧のみ）→ 403・行も名前も変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const id = await guestGroup(w, "守る会社");
    const before = await guestGroups(w);
    for (const p of [w.member, w.viewer]) {
      expect(d(await h.tool(p, "create_guest_group", { name: "勝手", request_scope_id: w.eg }))["status"]).toBe(403);
      expect(d(await h.tool(p, "update_guest_group", { id, name: "勝手" }))["status"]).toBe(403);
      expect(d(await h.tool(p, "delete_guest_group", { id }))["status"]).toBe(403);
    }
    expect(await guestGroups(w)).toBe(before);
    expect(await h.one("select name, deleted_at from guest_groups where id = $1", [id])).toEqual({
      name: "守る会社",
      deleted_at: null,
    });
  });

  it("K1538-API-020 get_member：管理者が 1 人の所属と役割を読む → 口 GET /members/:id と同じ答え", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.tool(w.admin, "get_member", { id: w.mgr.id });
    expect(t.isError, t.text).toBe(false);
    expect(d(t)).toEqual((await direct(w.admin, "GET", `/members/${w.mgr.id}`)).body);
    expect(JSON.stringify(d(t))).toContain("佐藤 花子");
  });

  it("K1538-API-021 get_member：別の会社の人の id → 404 E-MEM-002（名前を漏らさない）／メンバー・マネージャーが呼ぶ → 403", async () => {
    await h.ready();
    const w = await h.world();
    const o = await h.tool(w.admin, "get_member", { id: w.outsider.id });
    expect(d(o)).toMatchObject({ status: 404, code: "E-MEM-002" });
    expect(JSON.stringify(d(o)) + o.text).not.toContain("別の会社の管理者");
    for (const p of [w.member, w.mgr])
      expect(d(await h.tool(p, "get_member", { id: w.admin.id })), p.name).toMatchObject({ status: 403 });
  });

  it("K1538-API-022 list_workspace_members：管理者 → グループごとの人と招待中の人（口と同じ）／メンバー → 403", async () => {
    await h.ready();
    const w = await h.world();
    await h.call(w.admin, "POST", "/invitations", {
      body: { emails: ["wait-k1538@engine-base.example"], role_key: "member", scope_id: w.eg },
    });
    const t = await h.tool(w.admin, "list_workspace_members", {});
    expect(t.isError, t.text).toBe(false);
    expect(d(t)).toEqual((await direct(w.admin, "GET", "/workspace/members")).body);
    expect(JSON.stringify(d(t))).toContain("wait-k1538@engine-base.example");
    expect(d(await h.tool(w.member, "list_workspace_members", {}))).toMatchObject({ status: 403 });
  });

  it("K1538-API-023 get_workspace_settings：管理者 → 会社の名前（口と同じ）／メンバー・マネージャー → 403（中身なし）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.tool(w.admin, "get_workspace_settings", {});
    expect(t.isError, t.text).toBe(false);
    expect(d(t)).toEqual((await direct(w.admin, "GET", "/workspace")).body);
    for (const p of [w.member, w.mgr]) {
      const r = await h.tool(p, "get_workspace_settings", {});
      expect(d(r), p.name).toMatchObject({ status: 403 });
      expect(Object.keys(d(r))).not.toContain("workspace");
    }
  });

  it("K1538-API-024 update_workspace_settings：管理者が名前を直す → tenants.name が変わる・get_workspace_settings で読み直すと新しい名前", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.tool(w.admin, "update_workspace_settings", { name: "株式会社かなめ" });
    expect(t.isError, t.text).toBe(false);
    expect((await h.one<J>("select name from tenants where id = $1", [w.tenantId]))["name"]).toBe("株式会社かなめ");
    expect(JSON.stringify(d(await h.tool(w.admin, "get_workspace_settings", {})))).toContain("株式会社かなめ");
  });

  it("K1538-API-025 update_workspace_settings：空・101 字 → 422（口と同じ番号）／マネージャー・メンバー → 403・名前は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const name0 = (await h.one<J>("select name from tenants where id = $1", [w.tenantId]))["name"];
    for (const name of ["", "あ".repeat(101)]) {
      const t = await h.tool(w.admin, "update_workspace_settings", { name });
      sameAsApi(t, await direct(w.admin, "PATCH", "/workspace", { name }));
      expect(d(t)["status"]).toBe(422);
    }
    for (const p of [w.mgr, w.member])
      expect(d(await h.tool(p, "update_workspace_settings", { name: "勝手" })), p.name).toMatchObject({ status: 403 });
    expect((await h.one<J>("select name from tenants where id = $1", [w.tenantId]))["name"]).toBe(name0);
  });

  it("K1538-API-026 プラン：設定の変更を閉じる → 書く 12 が全部「いまのプランでは使えません」・行・証跡・メールが増えない・読む 6 は通る", async () => {
    await h.ready();
    const w = await h.world();
    const gid = await guestGroup(w, "閉じる会社");
    await h.closeGroup(w.tenantId, "設定の変更");
    const [s0, l0, g0, a0, m0] = [
      await scopes(w),
      await layers(w),
      await guestGroups(w),
      await audits(w),
      h.mails.length,
    ];
    const args: Record<string, J> = {
      create_scope: { name: "閉", ticket_prefix: "CL" },
      update_scope: { id: w.jd, name: "閉" },
      create_layer: { label: "閉", order_no: 9 },
      update_layer: { id: w.jd, label: "閉" },
      create_guest_group: { name: "閉", request_scope_id: w.eg },
      update_guest_group: { id: gid, name: "閉" },
      delete_guest_group: { id: gid },
      invite_members: { emails: ["closed-k1538@engine-base.example"], role_key: "member", scope_id: w.eg },
      create_invitation_link: { scope_id: w.eg, role_key: "member" },
      resend_invitation: { id: "00000000-0000-4000-8000-0000000000dd" },
      revoke_invitation: { id: "00000000-0000-4000-8000-0000000000dd" },
      update_workspace_settings: { name: "閉" },
    };
    for (const n of WRITES) {
      const t = await h.tool(w.admin, n, args[n]!);
      expect(t.isError, n).toBe(true);
      expect(t.text, n).toContain(PLAN_OFF);
    }
    expect([await scopes(w), await layers(w), await guestGroups(w), await audits(w), h.mails.length]).toEqual([
      s0,
      l0,
      g0,
      a0,
      m0,
    ]);
    for (const n of [
      "list_scopes",
      "list_layers",
      "list_guest_groups",
      "list_workspace_members",
      "get_workspace_settings",
    ])
      expect((await h.tool(w.admin, n, {})).isError, n).toBe(false);
    expect((await h.tool(w.admin, "get_member", { id: w.mgr.id })).isError).toBe(false);
  });

  it("K1538-API-027 プラン：設定の読みを閉じる → 読む 6 が「いまのプランでは使えません」（中身を出さない）・書く物（create_layer）は通る", async () => {
    await h.ready();
    const w = await h.world();
    await h.closeGroup(w.tenantId, "設定の読み");
    for (const n of READS) {
      const t = await h.tool(w.admin, n, n === "get_member" ? { id: w.mgr.id } : {});
      expect(t.isError, n).toBe(true);
      expect(t.text, n).toContain(PLAN_OFF);
      expect(JSON.stringify(d(t)), n).not.toContain("佐藤 花子");
    }
    expect((await h.tool(w.admin, "create_layer", { label: "通る", order_no: 5 })).isError).toBe(false);
  });

  it("K1538-API-028 プラン：閉じた後に開け直す → 次の呼びから通る（前の断りを覚えていない）", async () => {
    await h.ready();
    const w = await h.world();
    await h.closeGroup(w.tenantId, "設定の変更");
    expect((await h.tool(w.admin, "create_layer", { label: "後で", order_no: 6 })).isError).toBe(true);
    await h.openGroup(w.tenantId, "設定の変更");
    const t = await h.tool(w.admin, "create_layer", { label: "後で", order_no: 6 });
    expect(t.isError, t.text).toBe(false);
  });

  it("K1538-API-029 別の会社のプラン：ほかの会社で閉じても、この会社の道具は通る（会社ごと）", async () => {
    await h.ready();
    const w = await h.world();
    await h.closeGroup(w.other.tenantId, "設定の変更");
    expect((await h.tool(w.admin, "create_layer", { label: "通る", order_no: 7 })).isError).toBe(false);
  });

  it("K1538-API-030 記録：書く道具の証跡は呼んだ人で「本人（Claude から）」の印（scope.create・layer.update・guest_group.created・workspace.renamed）・読むだけは証跡を増やさない", async () => {
    await h.ready();
    const w = await h.world();
    const lay = String(inner(await h.tool(w.admin, "create_layer", { label: "記録", order_no: 2 }))["id"]);
    await h.tool(w.admin, "create_scope", { name: "記録", ticket_prefix: "LG" });
    await h.tool(w.admin, "update_layer", { id: lay, label: "記録 2" });
    await h.tool(w.admin, "create_guest_group", { name: "記録の会社", request_scope_id: w.eg });
    await h.tool(w.admin, "update_workspace_settings", { name: "記録の会社名" });
    for (const a of ["scope.create", "layer.update", "guest_group.created", "workspace.renamed"]) {
      expect(await h.claudeAudits(w.tenantId, a), a).toBe(1);
      expect(
        await h.num(
          "select count(*) as n from audit_events where tenant_id = $1 and action = $2 and actor_member_id = $3",
          [w.tenantId, a, w.admin.id],
        ),
        a,
      ).toBe(1);
    }
    const a0 = await audits(w);
    for (const n of ["list_scopes", "list_layers", "list_guest_groups", "get_workspace_settings"])
      await h.tool(w.admin, n, {});
    expect(await audits(w)).toBe(a0);
  });

  it("K1538-API-031 失敗：DB が落ちる（scopes の insert）→ isError・503 E-PAGE-003 の文・scopes も証跡も増えない", async () => {
    await h.ready();
    const w = await h.world();
    const [s0, a0] = [await scopes(w), await audits(w)];
    await h.breakOn("scopes", w.tenantId, "insert", async () => {
      const t = await h.tool(w.admin, "create_scope", { name: "落ちる", ticket_prefix: "FL" });
      expect(t.isError).toBe(true);
      expect(d(t)).toMatchObject({ status: 503, code: "E-PAGE-003" });
      expect(t.text).toContain("Kaname の調子が悪くなっています");
    });
    expect([await scopes(w), await audits(w)]).toEqual([s0, a0]);
  });

  it("K1538-API-032 上限：create_scope の上限 1/分 → 2 回目は isError・429 と retry_after_sec（数）・行は 1 つだけ増える", async () => {
    await h.ready();
    const w = await h.world();
    const saved = h.limits["createScope"];
    h.limits["createScope"] = 1;
    try {
      const s0 = await scopes(w);
      expect((await h.tool(w.admin, "create_scope", { name: "上限 1", ticket_prefix: "RA" })).isError).toBe(false);
      const t = await h.tool(w.admin, "create_scope", { name: "上限 2", ticket_prefix: "RB" });
      expect(d(t)["status"]).toBe(429);
      expect(typeof d(t)["retry_after_sec"]).toBe("number");
      expect(await scopes(w)).toBe(s0 + 1);
    } finally {
      if (saved === undefined) delete h.limits["createScope"];
      else h.limits["createScope"] = saved;
    }
  });

  it("K1538-API-033 揺れ：同じ create_scope を 2 回（Claude の呼び直し）→ 1 つ目だけ作られ 2 つ目は 409 E-GRP-010・行は 1 つ", async () => {
    await h.ready();
    const w = await h.world();
    const s0 = await scopes(w);
    const body = { name: "二度押し", ticket_prefix: "DB" };
    const [a, b] = await Promise.all([h.tool(w.admin, "create_scope", body), h.tool(w.admin, "create_scope", body)]);
    expect([a.isError, b.isError].sort()).toEqual([false, true]);
    expect(d(a.isError ? a : b)).toMatchObject({ status: 409, code: "E-GRP-010" });
    expect(await scopes(w)).toBe(s0 + 1);
  });

  it("K1538-API-034 揺れ：全角英字・前後の空白の名前と番号の頭 → 口に直に送ったときと同じ値で入る（MCP の道具が別に整えない）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.tool(w.admin, "create_scope", { name: "　サポート ", ticket_prefix: "ＳＰ" });
    const w2 = await h.world();
    const api = await direct(w2.admin, "POST", "/scopes", { name: "　サポート ", ticket_prefix: "ＳＰ" });
    sameAsApi(t, api);
    if (!t.isError)
      expect(await h.one("select name, ticket_prefix from scopes where id = $1", [inner(t)["id"]])).toEqual(
        await h.one("select name, ticket_prefix from scopes where id = $1", [(api.body["data"] as J)["id"]]),
      );
  });

  it("K1538-API-035 守り：別の会社の管理者が、この会社の id（層・ゲストのグループ・人）を指す → 404 で中身を漏らさず、この会社の行は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const lay = String(inner(await h.tool(w.admin, "create_layer", { label: "守る層", order_no: 2 }))["id"]);
    const gid = await guestGroup(w, "守るゲスト");
    const o = w.outsider;
    expect(d(await h.tool(o, "update_layer", { id: lay, label: "乗っ取り" }))["status"]).toBe(404);
    expect(d(await h.tool(o, "delete_guest_group", { id: gid }))["status"]).toBe(404);
    const m = await h.tool(o, "get_member", { id: w.mgr.id });
    expect(d(m)["status"]).toBe(404);
    expect(JSON.stringify(d(m)) + m.text).not.toContain("佐藤 花子");
    expect((await h.one<J>("select label from layers where id = $1", [lay]))["label"]).toBe("守る層");
    expect((await h.one<J>("select deleted_at from guest_groups where id = $1", [gid]))["deleted_at"]).toBeNull();
  });

  it("K1538-API-036 利用者の状態：止めた人が呼ぶ → 口に直に送ったときと同じ断り（読む・書くとも）・行は増えない", async () => {
    await h.ready();
    const w = await h.world();
    const l0 = await layers(w);
    sameAsApi(await h.tool(w.stopped, "list_scopes", {}), await direct(w.stopped, "GET", "/scopes"));
    const t = await h.tool(w.stopped, "create_layer", { label: "止めた", order_no: 2 });
    const api = await direct(w.stopped, "POST", "/layers", { label: "止めた", order_no: 2 });
    expect(api.status).toBeGreaterThanOrEqual(400);
    sameAsApi(t, api);
    expect(await layers(w)).toBe(l0);
  });

  it("K1538-API-037 入力：知らない引数・uuid でない id → isError・422（欄つき）・口を呼んでも行は増えない", async () => {
    await h.ready();
    const w = await h.world();
    const l0 = await layers(w);
    const u = await h.tool(w.admin, "create_layer", { label: "余計", order_no: 2, key: "x" });
    expect(u.isError).toBe(true);
    expect(d(u)["status"]).toBe(422);
    const bad = await h.tool(w.admin, "update_layer", { id: "abc", label: "x" });
    expect(d(bad)["status"]).toBe(422);
    expect(JSON.stringify(d(bad))).toContain("id");
    expect(await layers(w)).toBe(l0);
  });
});
