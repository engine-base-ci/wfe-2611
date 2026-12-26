// K-1935「配るもの › プラン の［プランを足す］：新しいプランの案を出す → 別の人が決めると増える」の単体の試験
//   （本物の DB・本物の入口・偽のログイン（取り直しの秒）・土台 ops-plans.harness.ts＝K-987）。
// テストの名前の頭の行 ID（K1935-…）は 11_tickets/K-1935.md の表のマスに 1 対 1 で結ぶ。
// 決める・差し戻す・一覧・記録は今ある口（K-987・K-990）をそのまま使う。この試験が作ったプランの行は afterAll で消す（共用の DB・G-10）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { Person } from "../fixture.js";
import {
  HISTORY,
  OPS_TENANT,
  PLANS_PATH,
  PROPOSAL_KEYS,
  PROPOSALS,
  STEP,
  startOpsPlans,
  type OpsPlans,
} from "./ops-plans.harness.js";

let t: OpsPlans;
let proposer: Person;
let decider: Person;
let both: Person;
let noCap: Person;
beforeAll(async () => {
  t = await startOpsPlans("k1935", ["ops-plans-read", "ops-plans-add", "ops-plans-decide", "ops-plans-write"]);
  proposer = await t.ops("足す佐野", ["plan_propose"]);
  decider = await t.ops("決める高本", ["plan_decide"]);
  both = await t.ops("両方の南", ["plan_propose", "plan_decide"]);
  noCap = await t.ops("問い合わせの湊", ["inquiry"]);
});
afterAll(async () => {
  if (!t) return;
  // この試験が作ったプラン（まだ出ていない形も、出た物も）と、それを指す案・版を消す。案は土台より先に消す（プランを指しているため）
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

/** この回の印（名前の末に付ける・名前は 40 字まで） */
const TAG = randomUUID().slice(0, 8);
let seq = 0;
const nameOf = (label = "スタート") => `${label}${++seq}${TAG}`;
const bodyOf = (o: Record<string, unknown> = {}) => ({
  name: nameOf(),
  price_monthly: 8000,
  member_limit: 5,
  trial_days: 14,
  base_plan_key: "team",
  reason: `${t.run} 無料とチームの間の、少人数向けのプランを足す`,
  ...o,
});
const add = (who: Person | null, body: unknown) => t.act(who, "POST", PLANS_PATH, body);
const made = async (who: Person, o: Record<string, unknown> = {}) => {
  const body = bodyOf(o);
  const r = await add(who, body);
  expect(r.status, await r.clone().text()).toBe(201);
  return { body, row: (await t.json(r)).data as Record<string, unknown> };
};
const decide = (who: Person, id: string) =>
  t.act(who, "POST", `${PROPOSALS}/${id}/decide`, { notice_body: "新しいプランを出します" }, { stepUpAgoSec: STEP });
const ret = (who: Person, id: string) => t.act(who, "POST", `${PROPOSALS}/${id}/return`, { reason: "値段が合わない" });
const planRow = (key: string) =>
  t.row<{
    id: string;
    name: string;
    price_monthly: string;
    limits: Record<string, unknown>;
    current_version: number | null;
    hidden: boolean;
  }>(
    "select id, name, price_monthly, limits, current_version, deleted_at is not null as hidden from plans where tenant_id = $1 and key = $2",
    [OPS_TENANT, key],
  );
const list = async (who: Person, path: string) => {
  const r = await t.act(who, "GET", path);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await t.json(r)).data as Record<string, unknown>[];
};
const planCount = () => t.n("select count(*)::int as n from plans where tenant_id = $1", [OPS_TENANT]);
const isFlat = (b: Record<string, unknown>) => !("details" in b) && !("fields" in b);

describe("K-1935 新しいプランの案を出す（proposeOpsPlanAdd）", () => {
  it("K1935-API-001 出す：201。案の 1 行は 20 欄で、待っている・from_version は null・to_version は 1・changes に 値段・人数・お試し・名前・元にするプラン（鍵と名前）・before は null・直せない。プランの行はまだ出ていない形（運営の一覧に出ない）・使えるものは元のプランの写し・記録 plan.add が 1 行", async () => {
    const team = await planRow("team");
    const { body, row } = await made(proposer);
    expect(Object.keys(row).sort()).toEqual([...PROPOSAL_KEYS]);
    expect([row["state"], row["from_version"], row["to_version"], row["plan_name"], row["can_edit"]]).toEqual([
      "waiting",
      null,
      1,
      body.name,
      false,
    ]);
    expect(typeof row["submitted_at"]).toBe("string");
    expect(row["changes"]).toEqual({
      price_monthly: 8000,
      member_limit: 5,
      trial_days: 14,
      name: body.name,
      base_plan_key: "team",
      base_plan_name: team!.name,
    });
    expect(row["before"]).toEqual({ price_monthly: null, member_limit: null });
    expect((row["proposer"] as Record<string, unknown>)["member_id"]).toBe(proposer.id);
    const key = String(row["plan_key"]);
    expect(key).toMatch(/^p[0-9a-f]{8}$/);
    const p = await planRow(key);
    expect([p?.hidden, Number(p?.price_monthly), p?.current_version, p?.limits["members"]]).toEqual([
      true,
      8000,
      null,
      5,
    ]);
    expect([p?.limits["base_key"], p?.limits["pending_add"]]).toEqual(["team", true]);
    expect(p?.limits["facts"]).toEqual(team!.limits["facts"] ?? []);
    expect((await list(proposer, PLANS_PATH)).map((x) => x["plan_key"])).not.toContain(key);
    const a = await t.row<{ n: number; payload: Record<string, unknown> }>(
      "select count(*) over ()::int as n, payload from ops_audit_events where action = 'plan.add' and target_id = $1",
      [String(row["id"])],
    );
    expect([a?.n, (a?.payload["price"] as Record<string, unknown>)["to"], a?.payload["base_plan_key"]]).toEqual([
      1,
      8000,
      "team",
    ]);
  });

  it("K1935-API-002 読む：待っている案の一覧（state=waiting）と値段の記録に出る。記録の行は action が plan.add・plan_name が新しい名前", async () => {
    const { body, row } = await made(proposer);
    const waiting = await list(decider, `${PROPOSALS}?state=waiting`);
    const mine = waiting.find((x) => x["id"] === row["id"]);
    expect([mine?.["plan_name"], mine?.["can_decide"]]).toEqual([body.name, true]);
    const h = (await list(decider, HISTORY)).find((x) => x["action"] === "plan.add" && x["plan_name"] === body.name);
    expect([h?.["to_version"], (h?.["price"] as Record<string, unknown>)["to"]]).toEqual([1, 8000]);
  });

  it("K1935-API-003 別の人が決める：200 で decided。プランが出る（消した印が外れ・pending_add が外れ・今の版 1）。版 1 の行に 値段・人数・お試しの日数。運営のプランの一覧に 名前・値段・人数・お試し・使えるもの が出る。記録をその鍵で絞れ、その鍵で値段を変える案を作れる", async () => {
    const { body, row } = await made(proposer, { price_monthly: 9000, member_limit: 6, trial_days: 7 });
    const key = String(row["plan_key"]);
    const r = await decide(decider, String(row["id"]));
    expect(r.status, await r.clone().text()).toBe(200);
    expect(((await t.json(r)).data as Record<string, unknown>)["state"]).toBe("decided");
    const p = await planRow(key);
    expect([p?.hidden, p?.current_version, "pending_add" in (p?.limits ?? {}), p?.limits["base_key"]]).toEqual([
      false,
      1,
      false,
      "team",
    ]);
    const v = await t.row<Record<string, unknown>>(
      "select price_monthly, member_limit, trial_days from plan_versions where plan_id = $1 and version = 1",
      [p!.id],
    );
    expect([v?.["price_monthly"], v?.["member_limit"], v?.["trial_days"]]).toEqual([9000, 6, 7]);
    const shown = (await list(proposer, PLANS_PATH)).find((x) => x["plan_key"] === key);
    expect([shown?.["name"], shown?.["price_monthly"], shown?.["member_limit"], shown?.["trial_days"]]).toEqual([
      body.name,
      9000,
      6,
      7,
    ]);
    expect((shown?.["facts"] as { label: string; value: string }[])[0]).toEqual({ label: "人数", value: "6 人まで" });
    const only = await list(proposer, `${HISTORY}?plan_key=${key}`);
    expect(only.length).toBeGreaterThanOrEqual(2);
    expect(only.every((x) => x["plan_name"] === body.name)).toBe(true);
    const change = await t.act(proposer, "POST", PROPOSALS, {
      plan_key: key,
      price_monthly: 9500,
      member_limit: 6,
      existing_policy: "keep",
      reason: `${t.run} 値段を見直す`,
    });
    expect(change.status, await change.clone().text()).toBe(201);
    const c = (await t.json(change)).data as Record<string, unknown>;
    expect([c["from_version"], c["to_version"], Object.keys(c["changes"] as object).sort()]).toEqual([
      1,
      2,
      ["member_limit", "price_monthly"],
    ]);
  });

  it("K1935-API-004 差し戻す：200 で returned。プランは出ないまま（運営の一覧に出ない）。出した人にも直せない（can_edit は false）", async () => {
    const { row } = await made(proposer);
    const key = String(row["plan_key"]);
    const r = await ret(decider, String(row["id"]));
    expect(r.status, await r.clone().text()).toBe(200);
    expect(((await t.json(r)).data as Record<string, unknown>)["state"]).toBe("returned");
    expect((await planRow(key))?.hidden).toBe(true);
    expect((await list(proposer, PLANS_PATH)).map((x) => x["plan_key"])).not.toContain(key);
    const mine = (await list(proposer, `${PROPOSALS}?state=returned`)).find((x) => x["id"] === row["id"]);
    expect(mine?.["can_edit"]).toBe(false);
  });

  it("K1935-API-005 自分の案：ほかに値段を決める人が居るなら、出した人は決められない（409 E-OPS-022）。プランは出ないまま・案は待っているのまま", async () => {
    const { row } = await made(both);
    expect(row["can_decide"]).toBe(false);
    const r = await decide(both, String(row["id"]));
    expect([r.status, (await t.json(r))["code"]]).toEqual([409, "E-OPS-022"]);
    expect((await planRow(String(row["plan_key"])))?.hidden).toBe(true);
    expect((await t.proposalRow(String(row["id"])))?.["state"]).toBe("waiting");
  });

  it("K1935-API-006 同じ名前：今あるプランと同じ名前・待っている新しいプランの案と同じ名前は 409 E-OPS-019（欄なし）で、プランも案も増えない。差し戻された後は同じ名前でまた出せる", async () => {
    const team = await planRow("team");
    const before = await planCount();
    const live = await add(proposer, bodyOf({ name: team!.name }));
    const lb = await t.json(live);
    expect([live.status, lb["code"], isFlat(lb)]).toEqual([409, "E-OPS-019", true]);
    const { body, row } = await made(proposer);
    const again = await add(proposer, bodyOf({ name: ` ${body.name} ` }));
    expect([again.status, (await t.json(again))["code"]]).toEqual([409, "E-OPS-019"]);
    expect(await planCount()).toBe(before + 1);
    expect((await ret(decider, String(row["id"]))).status).toBe(200);
    expect((await add(proposer, bodyOf({ name: body.name }))).status).toBe(201);
  });

  it("K1935-API-007 元にするプランが無い：404（欄なし）で、プランも案も記録も増えない", async () => {
    const before = await planCount();
    const audits = await t.n("select count(*)::int as n from ops_audit_events where action = 'plan.add'");
    const r = await add(proposer, bodyOf({ base_plan_key: "gold" }));
    const b = await t.json(r);
    expect([r.status, isFlat(b)]).toEqual([404, true]);
    expect(await planCount()).toBe(before);
    expect(await t.n("select count(*)::int as n from ops_audit_events where action = 'plan.add'")).toBe(audits);
  });

  it("K1935-API-008 形の誤り：欄が欠ける・名前が空白だけ／41 字・値段が負／上限の外／小数・人数 0・お試し 366・鍵の形でない元のプラン・理由が空白だけ・知らない欄は 422 で、何も増えない", async () => {
    const before = await planCount();
    const bad: Record<string, unknown>[] = [
      ...["name", "price_monthly", "member_limit", "trial_days", "base_plan_key", "reason"].map((k) =>
        Object.fromEntries(Object.entries(bodyOf()).filter(([x]) => x !== k)),
      ),
      bodyOf({ name: "   " }),
      bodyOf({ name: "あ".repeat(41) }),
      bodyOf({ price_monthly: -1 }),
      bodyOf({ price_monthly: 10_000_001 }),
      bodyOf({ price_monthly: 8000.5 }),
      bodyOf({ member_limit: 0 }),
      bodyOf({ trial_days: 366 }),
      bodyOf({ base_plan_key: "Team" }),
      bodyOf({ reason: "  " }),
      bodyOf({ existing_policy: "keep" }),
    ];
    for (const body of bad) {
      const r = await add(proposer, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
    }
    expect(await planCount()).toBe(before);
  });

  it("K1935-API-009 入口：ログインなし 401・値段の案を持たない運営の人 403・顧客の人 403。どれもプランが増えない", async () => {
    const w = await t.ws("足せない会社");
    const before = await planCount();
    expect((await add(null, bodyOf())).status).toBe(401);
    expect((await add(noCap, bodyOf())).status).toBe(403);
    expect((await add(decider, bodyOf())).status).toBe(403);
    expect((await add(w.admin, bodyOf())).status).toBe(403);
    expect(await planCount()).toBe(before);
  });
});
