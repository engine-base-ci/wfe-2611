// K-1516「Kaname の MCP の口の土台（/mcp）」の試験の続き：人の状態（A6・K1516-API-041〜043）と書かない POST（P12・K1516-API-044）。
// mcp-core.test.ts が 700 行を超えるので分けた（土台は同じ mcp.harness.ts・本物の Postgres）。行 ID は 11_tickets/K-1516.md の表と 1 対 1。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeFixture, type Fixture, type Person } from "../features/fixture.js";
import { mcpWorld, PRM, resultOf, textOf, WEB, type Any, type Json, type WorldOptions } from "./mcp.harness.js";

let f: Fixture;
let company: { tenantId: string; rootScope: string };
let boss: Person;
let staff: Person;
beforeAll(async () => {
  f = await makeFixture([]);
  company = await f.company("MCP の会社（人の状態）");
  boss = await f.person(company.tenantId, company.rootScope, { name: "高本" });
  staff = await f.person(company.tenantId, company.rootScope, { name: "佐藤" });
}, 60_000);
afterAll(async () => {
  await f?.close();
});
const world = (o: WorldOptions = {}) => mcpWorld(f, company.tenantId, [boss, staff], o);

describe("K-1516 人の状態（A6）と書かない POST（P12）", () => {
  it("K1516-API-041 止められた人・運営が止めた会社・支払いで止まった会社：口もプランも記録も呼ばず isError（E-AUTH-011・E-OPS-007・E-AUTH-012 の文）・initialize・tools/list・get_me は通る", async () => {
    const cases: [string, string, string][] = [
      [
        "member_suspended",
        "E-AUTH-011",
        "このアカウントは、いま止められています。ワークスペースの管理者に聞いてください",
      ],
      ["workspace_stopped", "E-OPS-007", "このワークスペースは止められています"],
      [
        "workspace_suspended",
        "E-AUTH-012",
        "このワークスペースは、いま止められています。データは残っています。管理者か運営に連絡してください",
      ],
    ];
    for (const [state, code, text] of cases) {
      const w = await world({ keys: { [boss.id]: { state: state as Any } } });
      const before = (await w.audits()).length;
      // getMe を含んでもほかの口を持つ道具は断る（operationIds が「全部」STATE_OPEN_OPS の中のときだけ通す）
      for (const [name, args] of [
        ["update_my_call_name", { call_name: "x" }],
        ["list_my_notifications", {}],
        ["me_then_update_for_test", {}],
      ] as [string, Json][]) {
        const r = resultOf(await w.call(name, args));
        expect(r["isError"], `${state} ${name}`).toBe(true);
        expect(textOf({ result: r }), `${state} ${name}`).toBe(text);
        expect(r["structuredContent"], `${state} ${name}`).toEqual({ status: 403, code });
        expect(r["_meta"], `${state} ${name}`).toMatchObject({ "kaname/web": WEB }); // 断りの答えにも Kaname の画面の元（P32）
      }
      expect(w.seen, state).toEqual([]);
      expect(w.plan.calls, state).toEqual([]);
      expect((await w.audits()).length, state).toBe(before);
      expect(
        resultOf(
          await w.rpc("initialize", {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "c", version: "1" },
          }),
        )["protocolVersion"],
      ).toBe("2025-11-25");
      expect((resultOf(await w.rpc("tools/list"))["tools"] as Json[]).length).toBeGreaterThan(0);
      expect(resultOf(await w.call("whoami_for_test"))["isError"], state).toBe(false);
      expect(
        w.seen.map((x) => x.op),
        state,
      ).toEqual(["getMe"]);
      // ほかの人（ふつう）は同じ道具を使える
      expect(resultOf(await w.call("list_my_notifications", {}, staff))["isError"], state).toBe(false);
    }
  });

  it("K1516-API-042 2 段階が未設定の人：本物の入口の 403 MFA_REQUIRED → isError「パスキーか 2 段階の確認を付けてから」・記録なし／get_me は通る", async () => {
    const w = await world({ keys: { [boss.id]: { mfa: true } } });
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
    expect(r["isError"]).toBe(true);
    expect(textOf({ result: r })).toBe(`Kaname でパスキーか 2 段階の確認を付けてから、もう一度お試しください：${WEB}/`);
    expect(r["structuredContent"]).toEqual({ status: 403, code: "MFA_REQUIRED" });
    expect(w.seen).toEqual([]);
    expect((await w.audits()).length).toBe(before);
    expect(resultOf(await w.call("whoami_for_test"))["isError"]).toBe(false);
  });

  it("K1516-API-043 本物の鍵の確かめ（principalOf）：同意し直した 2 段階なしの人は MFA_REQUIRED・止められた人は E-AUTH-011（口を呼ばない）・運営が止めた会社は書く道具が E-OPS-007 で get_me は通る・requester になった人は 401", async () => {
    const au = `au-k1516-043-${Date.now()}`;
    const p = await f.person(company.tenantId, company.rootScope, { name: "鍵の人", authUserId: au } as Any);
    const w = await mcpWorld(f, company.tenantId, [p], { oauth: true });
    try {
      await w.oauthKey(p);
      // 今の版の規約に同意する → 同意し直しは下りる。2 段階は無いので付けるまで進めない
      await f.admin.query(
        "insert into terms_consents (tenant_id, member_id, auth_user_id, terms_version_id) select $1, $2, $3, t.id from app.current_terms() t where t.kind in ('terms', 'privacy')",
        [p.tenantId, p.id, au],
      );
      const m1 = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
      expect(m1["structuredContent"]).toEqual({ status: 403, code: "MFA_REQUIRED" });
      // 止められた人：route.ts が先に断る（口を呼ばない）
      await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [p.id]);
      const s1 = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
      expect(s1["structuredContent"]).toEqual({ status: 403, code: "E-AUTH-011" });
      expect(textOf({ result: s1 })).toBe(
        "このアカウントは、いま止められています。ワークスペースの管理者に聞いてください",
      );
      expect(w.seen).toEqual([]);
      await f.admin.query("update members set suspended_at = null, suspended_by = null where id = $1", [p.id]);
      // 運営が会社を止めた（tenants.stopped_at）：route.ts が書く道具を断る（口を呼ばない）。principalOf は Resolved.tenantStopped を false で渡すので
      // get_me は op.ts の 2.65 で止まらない（tenantStopped を立てる・渡さない実装では get_me が E-OPS-007 になって赤）
      await f.admin.query("update tenants set stopped_at = now() where id = $1", [p.tenantId]);
      try {
        const o1 = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
        expect(o1["isError"]).toBe(true);
        expect(o1["structuredContent"]).toEqual({ status: 403, code: "E-OPS-007" });
        expect(textOf({ result: o1 })).toBe("このワークスペースは止められています");
        expect(w.seen).toEqual([]);
        const me = resultOf(await w.call("whoami_for_test"));
        expect(me["isError"]).toBe(false);
        expect(w.seen.map((x) => x.op)).toEqual(["getMe"]);
      } finally {
        await f.admin.query("update tenants set stopped_at = null where id = $1", [p.tenantId]);
      }
      // requester になった：K-1514 がつなぎを閉じ、確かめが null → 401
      await f.admin.query("update tenant_memberships set role = 'requester' where member_id = $1", [p.id]);
      const gone = await w.post({ jsonrpc: "2.0", id: 9, method: "tools/list" });
      expect(gone.status).toBe(401);
      expect(gone.headers.get("www-authenticate")).toBe(`Bearer error="invalid_token", resource_metadata="${PRM}"`);
    } finally {
      await w.close();
    }
  });

  it("K1516-API-044 読むだけの道具が書かない POST を 2xx で呼ぶ：答えは成功・記録は増えない（記録は readOnly false の道具だけ・P12）", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("find_similar_for_test"));
    expect(r["isError"]).toBe(false);
    expect(w.seen.map((x) => x.op)).toEqual(["findSimilarKnowledge"]);
    expect((await w.audits()).length).toBe(before);
  });
});
