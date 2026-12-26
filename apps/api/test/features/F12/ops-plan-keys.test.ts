// K-1936「足したプラン（K-1935）を、運営のほかの口が受ける」の単体の試験
//   （本物の DB・本物の入口・偽のログイン（取り直しの秒）・土台 ops-plans.harness.ts＝K-987）。
// テストの名前の頭の行 ID（K1936-…）は 11_tickets/K-1936.md の表のマスに 1 対 1 で結ぶ。
// 的：外枠の数（getOpsShell の by_plan）・会社の一覧の絞り込み（listOpsWorkspaces の plan）・お知らせの届け先（createOpsNotice の audience_plans）・
//     Claude から使う可否（ops_mcp_plan_caps の closed を元にするプランから写す）。
// この試験が作ったプラン・案・版・お知らせは afterAll で消し、可否の行は元に戻す（共用の DB・G-10）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { resetTenantsKeepingOps } from "@kaname/db/seeds";
import type { Person } from "../fixture.js";
import { OPS_TENANT, PLANS_PATH, PROPOSALS, STEP, startOpsPlans, type OpsPlans } from "./ops-plans.harness.js";

type Row = Record<string, unknown>;
let t: OpsPlans;
let proposer: Person;
let decider: Person;
let writer: Person;
/** 可否の行の元の値（無ければ null） */
let capsBefore: { closed: Row; version: number } | null = null;
const TAG = randomUUID().slice(0, 8);

beforeAll(async () => {
  t = await startOpsPlans("k1936", [
    "ops-plans-read",
    "ops-plans-add",
    "ops-plans-decide",
    "ops-workspaces",
    "ops-notices-write",
    "ops-notices-read",
  ]);
  // 外枠の数（by_plan）を「足す前と後の差」で読むので、前の試験が同じ DB に残した会社を片付けてから始める（K-1632）
  const c = await t.f.admin.connect();
  try {
    await resetTenantsKeepingOps(
      c,
      ["permissions", "support_access_grants", "members", "scopes", "layers"],
      async () => {},
    );
  } finally {
    c.release();
  }
  proposer = await t.ops("足す佐野", ["plan_propose"]);
  decider = await t.ops("決める高本", ["plan_decide"]);
  writer = await t.ops("書く湊", ["notice"]);
  capsBefore =
    (await t.row<{ closed: Row; version: number }>(
      "select closed, version from ops_mcp_plan_caps where tenant_id = $1",
      [OPS_TENANT],
    )) ?? null;
});
afterAll(async () => {
  if (!t) return;
  if (capsBefore)
    await t.f.admin.query("update ops_mcp_plan_caps set closed = $2::jsonb, version = $3 where tenant_id = $1", [
      OPS_TENANT,
      JSON.stringify(capsBefore.closed),
      capsBefore.version,
    ]);
  else await t.f.admin.query("delete from ops_mcp_plan_caps where tenant_id = $1", [OPS_TENANT]);
  await t.f.admin.query("delete from notices where tenant_id = $1 and title like $2", [OPS_TENANT, `%${TAG}%`]);
  const mine = await t.f.admin.query<{ id: string }>(
    "select id from plans where tenant_id = $1 and limits ? 'base_key' and name like $2",
    [OPS_TENANT, `%${TAG}`],
  );
  const ids = mine.rows.map((r) => r.id);
  if (ids.length) {
    await t.f.admin.query("delete from ops_plan_proposals where plan_id = any($1::uuid[])", [ids]);
    await t.f.admin.query("delete from plan_versions where plan_id = any($1::uuid[])", [ids]);
    await t.f.admin.query("delete from plans where id = any($1::uuid[])", [ids]);
  }
  await t.close();
});

let seq = 0;
/** 新しいプランの案を出す（決めない）。答えは案の 1 行 */
const propose = async (base: string): Promise<Row> => {
  const r = await t.act(proposer, "POST", PLANS_PATH, {
    name: `スタート${++seq}${TAG}`,
    price_monthly: 8000,
    member_limit: 5,
    trial_days: 0,
    base_plan_key: base,
    reason: `${t.run} 少人数向けのプランを足す`,
  });
  expect(r.status, await r.clone().text()).toBe(201);
  return (await t.json(r)).data as Row;
};
/** 出して、別の人が決める。答えは足したプランの鍵 */
const added = async (base = "team"): Promise<string> => {
  const row = await propose(base);
  const r = await t.act(
    decider,
    "POST",
    `${PROPOSALS}/${String(row["id"])}/decide`,
    { notice_body: "新しいプランを出します" },
    { stepUpAgoSec: STEP },
  );
  expect(r.status, await r.clone().text()).toBe(200);
  return String(row["plan_key"]);
};
const get = async (path: string) => {
  const r = await t.act(decider, "GET", path);
  return { status: r.status, body: (await t.json(r)) as Row };
};
const notice = (plans: string[]) =>
  t.act(writer, "POST", "/ops/notices", {
    kind: "release",
    title: `${t.run} 届け先 ${TAG}`,
    body: "新しいプランの会社へのお知らせ",
    audience_mode: "plans",
    audience_plans: plans,
    placements: ["list"],
  });
const noticeCount = () =>
  t.n("select count(*)::int as n from notices where tenant_id = $1 and title like $2", [OPS_TENANT, `%${TAG}%`]);
/** 可否の行を、決まった閉じ方にする（無ければ作る） */
const setClosed = async (closed: Row): Promise<number> => {
  await t.f.admin.query(
    `insert into ops_mcp_plan_caps (tenant_id, closed) values ($1, $2::jsonb)
     on conflict (tenant_id) do update set closed = excluded.closed`,
    [OPS_TENANT, JSON.stringify(closed)],
  );
  return (await t.row<{ version: number }>("select version from ops_mcp_plan_caps where tenant_id = $1", [OPS_TENANT]))!
    .version;
};
const caps = () =>
  t.row<{ closed: Row; version: number }>("select closed, version from ops_mcp_plan_caps where tenant_id = $1", [
    OPS_TENANT,
  ]);

describe("K-1936 足したプランを、運営のほかの口が受ける", () => {
  it("K1936-API-001 外枠の数：by_plan に足したプランの鍵が 0 で出る。free・team・business は前と同じ数のまま。まだ決めていない案のプランの鍵は出ない", async () => {
    const before = ((await get("/ops/shell")).body["data"] as Row)["workspaces"] as { by_plan: Record<string, number> };
    const key = await added();
    const waiting = String((await propose("team"))["plan_key"]);
    const after = ((await get("/ops/shell")).body["data"] as Row)["workspaces"] as { by_plan: Record<string, number> };
    expect(after.by_plan[key]).toBe(0);
    expect(waiting in after.by_plan).toBe(false);
    for (const k of ["free", "team", "business"]) expect(after.by_plan[k], k).toBe(before.by_plan[k]);
  });

  it("K1936-API-002 会社の一覧の絞り込み：足したプランの鍵は 200（その鍵の会社だけ＝0 件）。鍵の形でも在るプランでない鍵・まだ決めていない案のプランの鍵は 422（欄 plan）。鍵の形でない字も 422", async () => {
    const key = await added();
    const waiting = String((await propose("team"))["plan_key"]);
    const ok = await get(`/ops/workspaces?plan=${key}`);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body["data"]).toEqual([]);
    for (const k of ["gold", "pzzzzzzzz", waiting, "Team", "1team"]) {
      const r = await get(`/ops/workspaces?plan=${k}`);
      expect(r.status, `${k} ${JSON.stringify(r.body)}`).toBe(422);
      expect(JSON.stringify(r.body["details"] ?? r.body["fields"] ?? []), k).toContain("plan");
    }
    expect((await get("/ops/workspaces?plan=team")).status).toBe(200);
  });

  it("K1936-API-003 お知らせの届け先：足したプランの鍵は 201（届け先のプランに入る）。在るプランでない鍵・まだ決めていない案のプランの鍵が 1 つでも混じれば 422（欄 audience_plans）で、お知らせは増えない", async () => {
    const key = await added();
    const waiting = String((await propose("team"))["plan_key"]);
    const before = await noticeCount();
    for (const plans of [["gold"], ["team", "pzzzzzzzz"], [waiting]]) {
      const r = await notice(plans);
      expect(r.status, `${plans.join()} ${await r.clone().text()}`).toBe(422);
      expect(JSON.stringify((await t.json(r))["details"] ?? []), plans.join()).toContain("audience_plans");
    }
    expect(await noticeCount()).toBe(before);
    const r = await notice(["team", key]);
    expect(r.status, await r.clone().text()).toBe(201);
    expect(await noticeCount()).toBe(before + 1);
    const planId = (await t.row<{ id: string }>("select id from plans where tenant_id = $1 and key = $2", [
      OPS_TENANT,
      key,
    ]))!.id;
    const targets = (await t.row<{ ids: string[] }>(
      "select target_plan_ids as ids from notices where tenant_id = $1 and title like $2 order by created_at desc limit 1",
      [OPS_TENANT, `%${TAG}%`],
    ))!.ids;
    expect(targets).toContain(planId);
    expect(targets).toHaveLength(2);
  });

  it("K1936-API-004 Claude から使う可否：元にするプランに閉じたまとまりがあれば、決めた時に足したプランへ写り、版が 1 つ進む。出しただけ（決める前）では写らない。元にするプランに閉じた物が無ければ何も変わらない", async () => {
    const v0 = await setClosed({ team: ["run", "settings_write"] });
    const row = await propose("team");
    const key = String(row["plan_key"]);
    expect(await caps()).toEqual({ closed: { team: ["run", "settings_write"] }, version: v0 });
    const r = await t.act(
      decider,
      "POST",
      `${PROPOSALS}/${String(row["id"])}/decide`,
      { notice_body: "新しいプランを出します" },
      { stepUpAgoSec: STEP },
    );
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await caps()).toEqual({
      closed: { team: ["run", "settings_write"], [key]: ["run", "settings_write"] },
      version: v0 + 1,
    });
    const free = await added("free");
    const now = await caps();
    expect(free in now!.closed).toBe(false);
    expect(now!.version).toBe(v0 + 1);
  });
});
