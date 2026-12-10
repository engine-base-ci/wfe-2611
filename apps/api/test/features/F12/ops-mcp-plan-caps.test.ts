// K-1517 プランごとの MCP の道具の可否（D-191.7）：運営の口 3 本（getOpsMcpPlanCaps・GET /api/v1/ops/mcp_plan_caps／
//   previewOpsMcpPlanCaps・POST /api/v1/ops/mcp_plan_caps/impact／updateOpsMcpPlanCaps・PUT /api/v1/ops/mcp_plan_caps）と、
//   判定の 1 か所（DB の関数 app.mcp_plan_gate・TS の mcpPlanGate＝packages/billing/src/mcp-plan.ts）。
//   テストの名前の頭の行 ID（K1517-…）は 11_tickets/K-1517.md の表の行に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   可否の行（ops_mcp_plan_caps・運営の会社に 1 行）は共用の DB の物なので、beforeAll で写しを取って消し、afterAll で元に戻す（G-10）。
//   使った回数（mcp_group_uses）はこの回の会社の行だけを afterAll で消す。運営の記録（ops_audit_events）は追記専用なので消さず、前の数との差で数える。
//   土台は ops-plans.harness.ts（K-987：会社・人・運営の人・本人確認の取り直し・プランの行を afterAll で戻す）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { MCP_GROUPS, MCP_GROUP_INFO, MCP_PLAN_DENIED_MESSAGE, mcpPlanGate, type McpGroup } from "@kaname/billing";
import type { Person } from "../fixture.js";
import { OPS_TENANT, STEP, startOpsPlans, type OpsPlans } from "./ops-plans.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsPlans["ws"]>>;
const PATH = "/ops/mcp_plan_caps";
const IMPACT = "/ops/mcp_plan_caps/impact";
const CAPS_KEYS = ["can_edit", "groups", "history", "plans", "updated_at", "updated_by_name", "version"];
const PLAN_KEYS = ["active_places", "closed", "name", "places", "plan_key"]; // 並びは sort() の字の順（cutfix-b1 で直した）
const IMPACT_KEYS = ["by_plan", "changes", "people", "places", "rows", "uses"];
const GROUPS = [
  "view",
  "create",
  "update",
  "talk",
  "record",
  "handover",
  "run",
  "knowledge",
  "conversation",
  "self",
  "settings_read",
  "settings_write",
];
const LABELS = [
  "見る",
  "作る",
  "更新",
  "話す",
  "記録",
  "渡す",
  "実行",
  "知識",
  "会話",
  "自分",
  "設定の読み",
  "設定の変更",
];
const TODAY = "(now() at time zone 'Asia/Tokyo')::date";

let t: OpsPlans;
let ops: Person;
let ops2: Person;
let reader: Person;
let saved: Row[] = [];
const tenants: string[] = [];

beforeAll(async () => {
  t = await startOpsPlans("k1517", ["ops-mcp-plan-caps"]);
  ops = await t.ops("配る高本", ["distribute"]);
  ops2 = await t.ops("配る佐野", ["distribute"]);
  reader = await t.ops("受付", ["inquiry"]);
  saved = (await t.f.admin.query("select * from ops_mcp_plan_caps")).rows;
  await reset();
});
// 保存の口の上限は 1 人に 1 分 60 回（契約）。1 つのファイルで同じ運営の人が 60 回より多く呼ぶと 429 になるので、試験ごとに新しい運営の人で呼ぶ
let opsNo = 0;
beforeEach(async () => {
  ops = await t.ops(`配る高本${++opsNo}`, ["distribute"]);
});
afterAll(async () => {
  if (!t) return;
  await t.f.admin.query("delete from mcp_group_uses where target_tenant_id = any($1::uuid[])", [tenants]);
  await t.f.admin.query("delete from ops_mcp_plan_caps");
  for (const r of saved)
    await t.f.admin.query(
      "insert into ops_mcp_plan_caps (id, tenant_id, closed, version, updated_by, updated_at, created_at) values ($1, $2, $3, $4, $5, $6, $7)",
      [r["id"], r["tenant_id"], r["closed"], r["version"], r["updated_by"], r["updated_at"], r["created_at"]],
    );
  await t.close();
});

/** 可否を既定（行なし＝全部開いている・版 0）に戻す */
const reset = () => t.f.admin.query("delete from ops_mcp_plan_caps where tenant_id = $1", [OPS_TENANT]);
const ws = async (label: string, plan: "free" | "team" | "business" = "team"): Promise<Ws> => {
  const w = await t.ws(label, { plan });
  tenants.push(w.tenantId);
  return w;
};
const ctxOf = (p: Person, role: TenantContext["role"] = "member"): TenantContext => ({
  tenantId: p.tenantId,
  userId: p.id,
  role,
  stepUpAt: null,
});
/** その人の文脈で判定の関数を呼ぶ（MCP の口 K-1516 が道具ごとに呼ぶのと同じ形） */
const gate = (p: Person, group: McpGroup) => withTenant(t.f.pool, ctxOf(p), (cl) => mcpPlanGate(cl, group));
/** 使った回数を DB に直に置く（daysAgo 日前・日本の暦の日） */
const used = (w: Ws, p: Person, group: string, daysAgo: number, uses = 1) =>
  t.f.admin.query(
    `insert into mcp_group_uses (target_tenant_id, member_id, group_key, used_on, uses) values ($1, $2, $3, ${TODAY} - $4::int, $5)`,
    [w.tenantId, p.id, group, daysAgo, uses],
  );
const get = async (who: Person | null = ops) => {
  const r = await t.act(who, "GET", PATH);
  return { r, j: await t.json(r) };
};
const caps = async (): Promise<Row> => (await get()).j.data as Row;
const planOf = (c: Row, key: string): Row => (c["plans"] as Row[]).find((p) => p["plan_key"] === key)!;
const preview = async (body: unknown, who: Person | null = ops) => {
  const r = await t.act(who, "POST", IMPACT, body);
  return { r, j: await t.json(r) };
};
const put = async (body: unknown, o: { who?: Person | null; step?: number | null } = {}) => {
  const r = await t.act(
    o.who === undefined ? ops : o.who,
    "PUT",
    PATH,
    body,
    o.step === null ? {} : { stepUpAgoSec: o.step ?? STEP },
  );
  return { r, j: await t.json(r) };
};
const save = async (closed: Row, reason = `${Date.now()} 試験の保存`) => {
  const v = Number((await caps())["version"]);
  const x = await put({ closed, version: v, reason });
  expect(x.r.status, JSON.stringify(x.j)).toBe(200);
  return x;
};
const audits = () => t.n("select count(*) as n from ops_audit_events where action = 'mcp.plan_caps'");
const bells = (p: Person) =>
  t.n("select count(*) as n from notifications where member_id = $1 and event_kind_id = 'mcp.plan_closed'", [p.id]);
const usesOf = (w: Ws, p: Person, group: string) =>
  t.n(
    `select coalesce(sum(uses), 0) as n from mcp_group_uses where target_tenant_id = $1 and member_id = $2 and group_key = $3 and used_on = ${TODAY}`,
    [w.tenantId, p.id, group],
  );
const mine = (rows: Row[]) => rows.filter((r) => tenants.includes(String(r["tenant_id"])));

describe("K-1517 読む", () => {
  it("K1517-API-001 既定：200・no-store・7 欄・12 のまとまりの並びと名前・3 つのプランは全部開いている・版 0・直した人は null", async () => {
    await reset();
    const { r, j } = await get();
    expect(r.status, JSON.stringify(j)).toBe(200);
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
    const c = j.data as Row;
    expect(Object.keys(c).sort()).toEqual(CAPS_KEYS);
    const groups = c["groups"] as Row[];
    expect(groups.map((g) => g["key"])).toEqual(GROUPS);
    expect(groups.map((g) => g["label"])).toEqual(LABELS);
    for (const g of groups) {
      expect(Object.keys(g).sort()).toEqual(["description", "key", "label"]);
      expect(String(g["description"]).trim().length).toBeGreaterThan(0);
    }
    const plans = c["plans"] as Row[];
    expect(plans.map((p) => p["plan_key"])).toEqual(["free", "team", "business"]);
    for (const p of plans) {
      expect(Object.keys(p).sort()).toEqual(PLAN_KEYS);
      expect(p["closed"]).toEqual([]);
    }
    expect([c["version"], c["updated_at"], c["updated_by_name"]]).toEqual([0, null, null]);
  });

  it("K1517-API-002 数：会社を足すと places が増え、この 30 日に Claude から使った会社だけ active_places が増える（30 日より前の利用は数えない）", async () => {
    await reset();
    const before = await caps();
    const a = await ws("数 A 使った");
    await ws("数 B 使っていない");
    const c = await ws("数 C 前に使った", "free");
    expect((await gate(a.admin, "view")).allowed).toBe(true);
    await used(c, c.admin, "run", 30);
    const after = await caps();
    const d = (key: string, col: string) => Number(planOf(after, key)[col]) - Number(planOf(before, key)[col]);
    expect([d("team", "places"), d("free", "places"), d("business", "places")]).toEqual([2, 1, 0]);
    expect([d("team", "active_places"), d("free", "active_places")]).toEqual([1, 0]);
  });

  it("K1517-API-003 直せるか：配るものを持つ人は can_edit true・持たない運営の人も読めて can_edit false", async () => {
    expect((await caps())["can_edit"]).toBe(true);
    const { r, j } = await get(reader);
    expect(r.status).toBe(200);
    expect((j.data as Row)["can_edit"]).toBe(false);
  });

  it("K1517-API-004 入口：ログインなし 401・会社の管理者 403（3 本とも）・配るものを持たない運営の人は 影響と保存が 403", async () => {
    const w = await ws("入口");
    const body = { closed: { team: ["run"] }, version: 0, reason: "入口" };
    expect((await get(null)).r.status).toBe(401);
    expect((await preview({ closed: {} }, null)).r.status).toBe(401);
    expect((await put(body, { who: null })).r.status).toBe(401);
    expect((await get(w.admin)).r.status).toBe(403);
    expect((await preview({ closed: {} }, w.admin)).r.status).toBe(403);
    expect((await put(body, { who: w.admin })).r.status).toBe(403);
    expect((await preview({ closed: {} }, reader)).r.status).toBe(403);
    expect((await put(body, { who: reader })).r.status).toBe(403);
  });
});

describe("K-1517 影響を見る", () => {
  it("K1517-API-005 閉じる影響：閉じるまとまりを使った会社だけが行に出る・数は行と合う・何も書かない", async () => {
    await reset();
    const a = await ws("影響 A");
    const am = await t.member(a, "影響 A の人");
    for (let i = 0; i < 3; i++) await gate(a.admin, "run");
    await gate(am, "run");
    const d = await ws("影響 D 見るだけ");
    await gate(d.admin, "view");
    const e = await ws("影響 E 無料", "free");
    await gate(e.admin, "run");
    const bellsBefore = await bells(a.admin);
    const { r, j } = await preview({ closed: { team: ["run"] } });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const x = j.data as Row;
    expect(Object.keys(x).sort()).toEqual(IMPACT_KEYS);
    expect(x["changes"]).toEqual([{ plan_key: "team", plan_name: "チーム", group: "run", from: "open", to: "closed" }]);
    const rows = x["rows"] as Row[];
    expect(mine(rows)).toEqual([
      { tenant_id: a.tenantId, name: a.name, plan_key: "team", plan_name: "チーム", groups: ["run"], uses: 4 },
    ]);
    if (rows.length < 100) {
      expect(x["places"]).toBe(rows.length);
      expect(x["uses"]).toBe(rows.reduce((s, y) => s + Number(y["uses"]), 0));
    }
    expect(Number(x["people"])).toBeGreaterThanOrEqual(2);
    const byPlan = x["by_plan"] as Row;
    expect(Object.keys(byPlan).sort()).toEqual(["business", "free", "team"]);
    expect([byPlan["free"], byPlan["business"]]).toEqual([0, 0]);
    expect(Number(byPlan["team"])).toBeGreaterThanOrEqual(1);
    expect((await caps())["version"]).toBe(0);
    expect(await bells(a.admin)).toBe(bellsBefore);
  });

  it("K1517-API-006 30 日の境：日本の暦で 29 日前の利用は数え、30 日前の利用は数えない", async () => {
    await reset();
    const f = await ws("境 29 日前");
    const g = await ws("境 30 日前");
    await used(f, f.admin, "handover", 29, 2);
    await used(g, g.admin, "handover", 30, 5);
    const { j } = await preview({ closed: { team: ["handover"] } });
    const rows = mine((j.data as Row)["rows"] as Row[]);
    expect(rows.map((x) => [x["tenant_id"], x["uses"]])).toEqual([[f.tenantId, 2]]);
  });
});

describe("K-1517 保存", () => {
  it("K1517-API-007 保存：200・閉じたまとまりは 12 の並びの順・版＋1・直した人の名前・記録の先頭・読み直すと同じ", async () => {
    await reset();
    const { r, j } = await put({ closed: { team: ["run", "view"] }, version: 0, reason: "実行は使う量が大きいため" });
    expect(r.status, JSON.stringify(j)).toBe(200);
    const c = j.data as Row;
    expect(Object.keys(c).sort()).toEqual(CAPS_KEYS);
    expect((c["plans"] as Row[]).map((p) => [p["plan_key"], p["closed"]])).toEqual([
      ["free", []],
      ["team", ["view", "run"]],
      ["business", []],
    ]);
    expect(c["version"]).toBe(1);
    expect(String(c["updated_by_name"])).toContain("配る高本");
    const h = (c["history"] as Row[])[0]!;
    expect(Object.keys(h).sort()).toEqual(["actor_name", "at", "changes", "id", "reason"]);
    expect(h["reason"]).toBe("実行は使う量が大きいため");
    expect(h["changes"]).toEqual([
      { plan_key: "team", plan_name: "チーム", group: "view", from: "open", to: "closed" },
      { plan_key: "team", plan_name: "チーム", group: "run", from: "open", to: "closed" },
    ]);
    const again = await caps();
    expect([again["version"], again["plans"], again["updated_at"]]).toEqual([
      c["version"],
      c["plans"],
      c["updated_at"],
    ]);
  });

  it("K1517-API-008 鈴：閉じたまとまりをこの 30 日に使った会社の、生きている管理者だけに 1 つずつ（メンバー・止めた管理者・使っていない会社・ほかのまとまりだけの会社・閉じていないプランの会社には無し）", async () => {
    await reset();
    const a = await ws("鈴 A");
    const a2 = await t.member(a, "鈴 A の 2 人目の管理者", { role: "admin" });
    const off = await t.member(a, "鈴 A の止めた管理者", { role: "admin" });
    await t.f.admin.query("update tenant_memberships set status = 'suspended' where member_id = $1", [off.id]);
    const am = await t.member(a, "鈴 A のメンバー");
    await gate(am, "run");
    const b = await ws("鈴 B 使っていない");
    const d = await ws("鈴 D 見るだけ");
    await gate(d.admin, "view");
    const e = await ws("鈴 E 無料", "free");
    await gate(e.admin, "run");
    const { j } = await save({ team: ["run"] });
    expect([await bells(a.admin), await bells(a2), await bells(off), await bells(am)]).toEqual([1, 1, 0, 0]);
    expect([await bells(b.admin), await bells(d.admin), await bells(e.admin)]).toEqual([0, 0, 0]);
    const n = await t.row<{ channel_id: string; payload: Row; tenant_id: string }>(
      "select channel_id, payload, tenant_id from notifications where member_id = $1 and event_kind_id = 'mcp.plan_closed'",
      [a.admin.id],
    );
    expect([n?.channel_id, n?.tenant_id, n?.payload]).toEqual([
      "inapp",
      a.tenantId,
      { plan_key: "team", groups: ["run"] },
    ]);
    const meta = j.meta as Row;
    expect(Number(meta["notified_places"])).toBeGreaterThanOrEqual(1);
    expect(Number(meta["notified_people"])).toBeGreaterThanOrEqual(2);
  });

  it("K1517-API-009 記録：保存ごとに mcp.plan_caps が 1 行・理由と変えた所と鈴の数・会社の名前は入れない", async () => {
    await reset();
    const a = await ws("記録 A");
    await gate(a.admin, "knowledge");
    const before = await audits();
    const { j } = await save({ business: ["knowledge"] }, "知識はビジネスだけ");
    expect(await audits()).toBe(before + 1);
    const e = await t.row<{ payload: Row; target_type: string; target_tenant_id: string }>(
      "select payload, target_type, target_tenant_id from ops_audit_events where action = 'mcp.plan_caps' order by occurred_at desc, id desc limit 1",
    );
    expect([e?.target_type, e?.target_tenant_id]).toEqual(["ops_mcp_plan_caps", OPS_TENANT]);
    expect(e?.payload["reason"]).toBe("知識はビジネスだけ");
    expect(e?.payload["changes"]).toEqual([
      { plan_key: "business", plan_name: "ビジネス", group: "knowledge", from: "open", to: "closed" },
    ]);
    expect(e?.payload["notified_places"]).toBe((j.meta as Row)["notified_places"]);
    expect(JSON.stringify(e?.payload)).not.toContain(a.name);
  });

  it("K1517-API-010 開け直す：影響は 0・保存すると版＋1・開いた記録・鈴は増えない", async () => {
    await reset();
    const a = await ws("開け直す A");
    await gate(a.admin, "run");
    await save({ team: ["run"] });
    const bellsBefore = await bells(a.admin);
    const v = Number((await caps())["version"]);
    const { j: pj } = await preview({ closed: {} });
    const x = pj.data as Row;
    expect(x["changes"]).toEqual([{ plan_key: "team", plan_name: "チーム", group: "run", from: "closed", to: "open" }]);
    expect([x["places"], x["people"], x["uses"], x["rows"]]).toEqual([0, 0, 0, []]);
    const { j } = await save({});
    const c = j.data as Row;
    expect([c["version"], planOf(c, "team")["closed"]]).toEqual([v + 1, []]);
    expect((c["history"] as Row[])[0]!["changes"]).toEqual([
      { plan_key: "team", plan_name: "チーム", group: "run", from: "closed", to: "open" },
    ]);
    expect(await bells(a.admin)).toBe(bellsBefore);
  });
});

describe("K-1517 操作の揺れ", () => {
  it("K1517-API-011 同じ値：今と同じ中身は、今の版でも古い版でも 200・版も記録も増えない（空の並びは書かないのと同じ）", async () => {
    await reset();
    await save({ team: ["run"] });
    const v = Number((await caps())["version"]);
    const before = await audits();
    for (const [closed, version] of [
      [{ team: ["run"] }, v],
      [{ team: ["run"] }, v - 1],
      [{ team: ["run"], free: [] }, v],
    ] as const) {
      const { r, j } = await put({ closed, version, reason: "同じ" });
      expect(r.status, JSON.stringify(j)).toBe(200);
      expect((j.data as Row)["version"]).toBe(v);
    }
    expect(await audits()).toBe(before);
  });

  it("K1517-API-012 古い版：ほかの人が先に変えた後に古い版で違う中身を送ると 409 E-OPS-027・先に変えた人の名前と時刻・欄なし・中身は先の人のまま", async () => {
    await reset();
    const v = Number((await caps())["version"]);
    expect(
      (await put({ closed: { team: ["run", "handover"] }, version: v, reason: "先" }, { who: ops2 })).r.status,
    ).toBe(200);
    const now = await caps();
    const { r, j } = await put({ closed: { free: ["run"] }, version: v, reason: "後" });
    expect([r.status, j["code"]]).toEqual([409, "E-OPS-027"]);
    expect("field" in j || "details" in j).toBe(false);
    const detail = j["detail"] as Row;
    expect(String(detail["by_name"])).toContain("配る佐野");
    expect(detail["at"]).toBe(now["updated_at"]);
    const after = await caps();
    expect([after["version"], after["plans"]]).toEqual([now["version"], now["plans"]]);
  });

  it("K1517-API-013 同時に 2 人：同じ版から違う中身を同時に送ると 200 と 409 が 1 つずつ・版は＋1 だけ", async () => {
    await reset();
    const v = Number((await caps())["version"]);
    const [x, y] = await Promise.all([
      put({ closed: { team: ["talk"] }, version: v, reason: "同時 1" }),
      put({ closed: { free: ["talk"] }, version: v, reason: "同時 2" }, { who: ops2 }),
    ]);
    expect([x.r.status, y.r.status].sort()).toEqual([200, 409]);
    expect((await caps())["version"]).toBe(v + 1);
  });

  it("K1517-API-014 本人確認：保存は取り直していない・20 分前の取り直しで 403 STEP_UP_REQUIRED・中身は前のまま。影響は取り直さずに 200", async () => {
    await reset();
    const body = { closed: { team: ["run"] }, version: 0, reason: "本人確認" };
    for (const step of [null, 20 * 60]) {
      const { r, j } = await put(body, { step });
      expect([r.status, j["code"]]).toEqual([403, "STEP_UP_REQUIRED"]);
    }
    expect((await caps())["version"]).toBe(0);
    expect((await preview({ closed: { team: ["run"] } })).r.status).toBe(200);
  });
});

describe("K-1517 入力", () => {
  it("K1517-API-015 形の誤り：知らないプラン・知らないまとまり・同じまとまり 2 つ・並びでない・理由（無い・空・空白だけ・501 字）・版（無い・-1・字）・知らない欄は 422・何も変えない", async () => {
    await reset();
    const ok = { closed: { team: ["run"] }, version: 0, reason: "形" };
    const bad: unknown[] = [
      { ...ok, closed: { gold: ["run"] } },
      { ...ok, closed: { team: ["deploy"] } },
      { ...ok, closed: { team: ["run", "run"] } },
      { ...ok, closed: ["run"] },
      { ...ok, closed: { team: "run" } },
      { closed: ok.closed, version: 0 },
      { ...ok, reason: "" },
      { ...ok, reason: "   " },
      { ...ok, reason: "あ".repeat(501) },
      { closed: ok.closed, reason: "形" },
      { ...ok, version: -1 },
      { ...ok, version: "0" },
      { ...ok, foo: 1 },
      { version: 0, reason: "形" },
    ];
    for (const b of bad) expect((await put(b)).r.status, JSON.stringify(b)).toBe(422);
    for (const b of [{ closed: { gold: [] } }, {}, { closed: { team: ["deploy"] } }, { closed: {}, foo: 1 }])
      expect((await preview(b)).r.status, JSON.stringify(b)).toBe(422);
    expect((await caps())["version"]).toBe(0);
    expect((await put({ ...ok, reason: "あ".repeat(500) })).r.status).toBe(200);
  });

  it("K1517-API-016 表記ゆらぎ：まとまりの鍵は機械の鍵なので大文字・前後の空白・全角は 422。理由は前後の空白（半角・全角・改行）を落として残す", async () => {
    await reset();
    for (const g of ["RUN", " run", "ｒｕｎ", "run "]) {
      expect((await put({ closed: { team: [g] }, version: 0, reason: "ゆらぎ" })).r.status, g).toBe(422);
      expect((await preview({ closed: { team: [g] } })).r.status, g).toBe(422);
    }
    const { j } = await save({ team: ["run"] }, "　 実行を　分ける \n");
    expect(((j.data as Row)["history"] as Row[])[0]!["reason"]).toBe("実行を　分ける");
  });
});

describe("K-1517 失敗と上限", () => {
  it("K1517-API-017 鈴が書けない：503 E-PAGE-003・可否も版も前のまま・記録も増えない", async () => {
    await reset();
    const a = await ws("失敗 A");
    await gate(a.admin, "run");
    const before = await audits();
    const restore = await t.breakWrites("notifications", "NEW.event_kind_id = 'mcp.plan_closed'");
    try {
      const { r, j } = await put({ closed: { team: ["run"] }, version: 0, reason: "失敗" });
      expect([r.status, j["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restore();
    }
    const c = await caps();
    expect([c["version"], planOf(c, "team")["closed"]]).toEqual([0, []]);
    expect(await audits()).toBe(before);
    expect((await gate(a.admin, "run")).allowed).toBe(true);
  });

  it("K1517-API-018 上限：読む口を上限まで呼んだ次が 429・retry_after_sec は 1〜60 の整数", async () => {
    const p = await t.ops("上限", ["distribute"]);
    let last: Response | null = null;
    for (let i = 0; i < 70; i += 1) {
      last = await t.act(p, "GET", PATH);
      if (last.status === 429) break;
    }
    expect(last!.status).toBe(429);
    const sec = Number((await t.json(last!))["retry_after_sec"]);
    expect(Number.isInteger(sec) && sec >= 1 && sec <= 60).toBe(true);
  });

  it("K1517-API-019 記録の並び：保存の記録は新しい順に 20 件まで", async () => {
    await reset();
    for (let i = 0; i < 21; i += 1) await save(i % 2 === 0 ? { business: ["settings_write"] } : {}, `並び ${i}`);
    const h = (await caps())["history"] as Row[];
    expect(h.length).toBe(20);
    expect(h[0]!["reason"]).toBe("並び 20");
    const at = h.map((x) => String(x["at"]));
    expect([...at].sort().reverse()).toEqual(at);
  });
});

describe("K-1517 判定の 1 か所", () => {
  it("K1517-GATE-001 既定は使える：答えは使える・プラン・名前。使った回数はその日・その人・そのまとまりの 1 行に足す", async () => {
    await reset();
    const w = await ws("判定 既定");
    expect(await gate(w.admin, "view")).toEqual({ allowed: true, planKey: "team", planName: "チーム" });
    expect(await usesOf(w, w.admin, "view")).toBe(1);
    await gate(w.admin, "view");
    expect(await usesOf(w, w.admin, "view")).toBe(2);
    expect(
      await t.n("select count(*) as n from mcp_group_uses where target_tenant_id = $1 and group_key = 'view'", [
        w.tenantId,
      ]),
    ).toBe(1);
  });

  it("K1517-GATE-002 閉じたまとまり：使えない・決まった文・回数は足さない。ほかのまとまりとほかのプランは使える", async () => {
    await reset();
    const w = await ws("判定 閉じた");
    const f = await ws("判定 無料", "free");
    await save({ team: ["run"] });
    expect(MCP_PLAN_DENIED_MESSAGE).toBe("いまのプランでは使えません");
    expect(await gate(w.admin, "run")).toEqual({
      allowed: false,
      planKey: "team",
      planName: "チーム",
      message: MCP_PLAN_DENIED_MESSAGE,
    });
    expect(await usesOf(w, w.admin, "run")).toBe(0);
    expect((await gate(w.admin, "view")).allowed).toBe(true);
    expect((await gate(f.admin, "run")).allowed).toBe(true);
  });

  it("K1517-GATE-003 契約の無い会社：無料のプランとして判定する", async () => {
    await reset();
    const w = await ws("判定 契約なし");
    await t.f.admin.query("update subscriptions set deleted_at = now() where tenant_id = $1", [w.tenantId]);
    await save({ free: ["run"] });
    expect(await gate(w.admin, "run")).toEqual({
      allowed: false,
      planKey: "free",
      planName: "無料",
      message: MCP_PLAN_DENIED_MESSAGE,
    });
  });

  it("K1517-GATE-004 変えた直後：開け直した次の呼びから使える（覚えておかない）", async () => {
    await reset();
    const w = await ws("判定 直後");
    await save({ team: ["run"] });
    expect((await gate(w.admin, "run")).allowed).toBe(false);
    await save({});
    expect((await gate(w.admin, "run")).allowed).toBe(true);
  });

  it("K1517-GATE-005 知らないまとまり：mcpPlanGate は DB を呼ぶ前に投げる・DB の関数は 22023（大文字も同じ）・回数は足さない", async () => {
    const w = await ws("判定 知らない");
    // DB を呼ばずに投げる：偽の接続で、問い合わせが 1 つも来ないことを見る（本物の接続だと DB の 22023 でも rejects になり言い当てない）
    const calls: string[] = [];
    const fake = {
      query: async (sql: string) => {
        calls.push(sql);
        return { rows: [] };
      },
    };
    await expect(mcpPlanGate(fake, "deploy" as McpGroup)).rejects.toThrow("知らないまとまり");
    expect(calls).toEqual([]);
    for (const g of ["deploy", "RUN"])
      await expect(
        withTenant(t.f.pool, ctxOf(w.admin), (cl) => cl.query("select app.mcp_plan_gate($1)", [g])),
      ).rejects.toMatchObject({ code: "22023" });
    expect(await t.n("select count(*) as n from mcp_group_uses where target_tenant_id = $1", [w.tenantId])).toBe(0);
  });

  it("K1517-GATE-006 文脈：運営の文脈・ゲストの文脈・会社の無い文脈は 42501", async () => {
    const w = await ws("判定 文脈");
    const q = (ctx: TenantContext) => withTenant(t.f.pool, ctx, (cl) => cl.query("select app.mcp_plan_gate('view')"));
    await expect(
      q({ tenantId: null, userId: ops.id, role: "ops", stepUpAt: null } as TenantContext),
    ).rejects.toMatchObject({
      code: "42501",
    });
    await expect(q(ctxOf(w.admin, "client"))).rejects.toMatchObject({ code: "42501" });
    // 会社の無い文脈：withTenant は member で tenantId が null だと DB の前で投げる（assertContext）ので、接続を借りて文脈を直に入れ、関数の ⓐ（app.tenant_id() が null → 42501）を DB で見る
    const c = await t.f.pool.connect();
    try {
      await c.query("begin");
      await c.query(
        "select set_config('app.tenant_id', '', true), set_config('app.user_id', $1, true), set_config('app.role', 'member', true)",
        [w.admin.id],
      );
      await expect(c.query("select app.mcp_plan_gate('view')")).rejects.toMatchObject({ code: "42501" });
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("K1517-GATE-007 12 のまとまりは 1 つ：TS の MCP_GROUPS と DB の app.mcp_group_keys() が同じ並び・名前は D-191.7 の 12", async () => {
    const db = await t.row<{ k: string[] }>("select app.mcp_group_keys() as k");
    expect([...MCP_GROUPS]).toEqual(GROUPS);
    expect(db?.k).toEqual(GROUPS);
    expect(MCP_GROUPS.map((g) => MCP_GROUP_INFO[g].label)).toEqual(LABELS);
  });
});

describe("K-1517 DB の守り", () => {
  it("K1517-DB-001 2 層目：会社の人は 2 つの表を読めず書けない・運営の関数は 42501・PUBLIC は運営の関数を呼べない", async () => {
    await reset();
    const w = await ws("守り");
    await save({ team: ["run"] });
    await gate(w.admin, "view");
    const as = <T>(fn: (cl: PoolClient) => Promise<T>) => withTenant(t.f.pool, ctxOf(w.admin), fn);
    expect((await as((cl) => cl.query("select * from ops_mcp_plan_caps"))).rowCount).toBe(0);
    expect((await as((cl) => cl.query("select * from mcp_group_uses"))).rowCount).toBe(0);
    await expect(
      as((cl) =>
        cl.query(
          `insert into mcp_group_uses (target_tenant_id, member_id, group_key, used_on) values ($1, $2, 'view', ${TODAY})`,
          [w.tenantId, w.admin.id],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    for (const sql of [
      "select app.ops_mcp_plan_caps()",
      `select app.ops_mcp_plan_caps_impact('{}'::jsonb)`,
      `select app.ops_mcp_plan_caps_set('{}'::jsonb, 0, '守り')`,
    ])
      await expect(as((cl) => cl.query(sql))).rejects.toMatchObject({ code: "42501" });
    const priv = await t.row<{ a: boolean; b: boolean; c: boolean; d: boolean }>(
      `select has_function_privilege('public', 'app.ops_mcp_plan_caps()', 'execute') as a,
              has_function_privilege('public', 'app.ops_mcp_plan_caps_impact(jsonb)', 'execute') as b,
              has_function_privilege('public', 'app.ops_mcp_plan_caps_set(jsonb, integer, text)', 'execute') as c,
              has_function_privilege('public', 'app.mcp_plan_gate(text)', 'execute') as d`,
    );
    expect(priv).toEqual({ a: false, b: false, c: false, d: false });
  });

  it("K1517-DB-002 表の守り：可否の 2 行目は 23505・closed が並び（object でない）は 23514・回数の知らないまとまりと 0 回は 23514", async () => {
    await reset();
    await save({ team: ["run"] });
    const w = await ws("表の守り");
    await expect(
      t.f.admin.query("insert into ops_mcp_plan_caps (tenant_id, closed) values ($1, '{}'::jsonb)", [OPS_TENANT]),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      t.f.admin.query("update ops_mcp_plan_caps set closed = '[]'::jsonb where tenant_id = $1", [OPS_TENANT]),
    ).rejects.toMatchObject({ code: "23514" });
    for (const [g, n] of [
      ["deploy", 1],
      ["view", 0],
    ] as const)
      await expect(
        t.f.admin.query(
          `insert into mcp_group_uses (target_tenant_id, member_id, group_key, used_on, uses) values ($1, $2, $3, ${TODAY}, $4)`,
          [w.tenantId, w.admin.id, g, n],
        ),
      ).rejects.toMatchObject({ code: "23514" });
  });
});
