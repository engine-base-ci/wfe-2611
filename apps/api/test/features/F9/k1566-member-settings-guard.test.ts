// v1.0.6.1 K-1566「画面の役の表（apps/web/lib/auth/role.tsx の ROLE_OF）に member・manager が無く、知らない role_id を管理者に倒す」の口の側の試験
//   （本物の Postgres・本物の口の入口と葉の hooks）。名前の頭の行 ID（K1566-API-…）は 11_tickets/K-1566.md の行の表と 1 対 1。
// 確かめる事：招待を受けた本物のメンバー・マネージャー（app.accept_invitation が作る members.role_id・tenant_memberships.role・
//   scope_memberships.role と、役割の束の引き金 0080 が作る権限の行）が、チケットの設定（種別・状態・項目・優先度・節目）を書く 20 の口を呼ぶと
//   どれも 403 で、設定は 1 行も変わらない。画面の役の表がメンバーを管理者に倒していても、口が止めていることを確かめる（staging の赤 K716-STG-04 の
//   「未確認」の所・answer=22e367b999d6）。
//   前からの試験（ticket-kinds-write.test.ts ほか）の「権限が無い人」は fixture の person（束を通らない・役の無い人）で、招待で入った人ではない。
// 招待で入った人は契約の口（K-332）と同じ DB の関数 app.accept_invitation で作る（画面とメールは使わない）。ログインの印は偽（Bearer fake:member:<会社>:<人>）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Person } from "../fixture.js";
import { startSettings, type Settings, type World } from "./settings.harness.js";

// チケットの設定の口の葉の hooks（種別・状態・項目の読み書きと直し・優先度・節目）
const HOOKS = [
  "ticket-kinds-write",
  "ticket-stages-write",
  "ticket-fields-read",
  "ticket-fields-write",
  "ticket-fields-edit",
  "ticket-priorities",
  "ticket-milestones",
];
let s: Settings;
beforeAll(async () => {
  s = await startSettings(HOOKS);
});
afterAll(async () => {
  await s.close();
});

const sha = (t: string): string => createHash("sha256").update(t).digest("hex");

/** 招待（役 role）を置き、本物の受ける関数で会社に入れる。返すのは偽のログインの印つきの人 */
async function invited(w: World, role: string, name: string): Promise<Person> {
  const token = randomUUID();
  const authId = randomUUID();
  const email = `k1566-${role}-${randomUUID().slice(0, 8)}@example.test`;
  await s.f.admin.query(
    'insert into kaname_auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt", "twoFactorEnabled") values ($1, $2, $3, true, now(), now(), false)',
    [authId, name, email],
  );
  await s.f.admin.query(
    "insert into invitations (tenant_id, email, scope_id, role_id, token_hash, expires_at, created_by) values ($1, $2, $3, $4, $5, now() + interval '7 days', $6)",
    [w.tenantId, email, w.rootScope, role, sha(token), w.admin.id],
  );
  const id = (
    await s.f.admin.query<{ m: string }>("select app.accept_invitation($1, $2, $3) as m", [sha(token), authId, name])
  ).rows[0]!.m;
  const p: Person = { id, tenantId: w.tenantId, auth: {} };
  p.auth = s.f.as(p, "member");
  return p;
}

/** その人の会社の中の役（members.role_id・会社の役割・主の所属の役割） */
const rolesOf = async (p: Person): Promise<{ role_id: string | null; tm: string | null; sm: string | null }> =>
  (
    await s.f.admin.query<{ role_id: string | null; tm: string | null; sm: string | null }>(
      `select m.role_id,
              (select tm.role from tenant_memberships tm where tm.member_id = m.id and tm.tenant_id = m.tenant_id) as tm,
              (select sm.role from scope_memberships sm where sm.member_id = m.id and sm.is_primary and sm.deleted_at is null) as sm
         from members m where m.id = $1`,
      [p.id],
    )
  ).rows[0]!;

const data = async (r: Response): Promise<unknown> => (await s.json(r)).data;
const listOf = async (w: World, path: string): Promise<Record<string, unknown>[]> => {
  const r = await s.call(w.admin, "GET", path);
  if (r.status !== 200) throw new Error(`管理者の GET ${path} が ${r.status}`);
  return ((await data(r)) ?? []) as Record<string, unknown>[];
};
const READS = [
  "/ticket_kinds",
  "/ticket_stages?sort=position",
  "/ticket-field-master",
  "/ticket_priorities",
  "/ticket_milestones",
];
/** 設定の 5 つの一覧（管理者の目で読む）を 1 つの字にする。書く口が何も変えていないことを前後で比べる */
const snap = async (w: World): Promise<string> =>
  JSON.stringify(await Promise.all(READS.map((path) => listOf(w, path))));

/** 書く口の的（管理者が置いた項目・節目と、会社に最初から在る種別・状態・優先度） */
interface Targets {
  kinds: string[];
  kindId: string;
  stages: string[];
  stageId: string;
  fieldId: string;
  priorities: string[];
  priorityId: string;
  milestoneId: string;
}
async function targets(w: World): Promise<Targets> {
  const kinds = (await listOf(w, "/ticket_kinds")).map((k) => String(k["id"]));
  const field = await s.call(w.admin, "POST", "/ticket-fields", {
    name: "的の項目",
    field_type: "date",
    kind_ids: [await s.kindId(w, "タスク")],
  });
  if (field.status !== 201) throw new Error(`管理者が項目を足す口が ${field.status}`);
  const mile = await s.call(w.admin, "POST", "/ticket_milestones", {
    name: "的のマイルストーン",
    due_on: "2026-12-25",
  });
  if (mile.status !== 201) throw new Error(`管理者がマイルストーンを足す口が ${mile.status}`);
  const priorities = await listOf(w, "/ticket_priorities");
  return {
    kinds,
    kindId: await s.kindId(w, "タスク"),
    stages: (await listOf(w, "/ticket_stages?sort=position")).map((x) => String(x["id"])),
    stageId: await s.stageId(w, "doing"),
    fieldId: String(((await data(field)) as Record<string, unknown>)["id"]),
    priorities: priorities.map((x) => String(x["id"])),
    priorityId: String(priorities.find((x) => x["key"] === "low")!["id"]),
    milestoneId: String(((await data(mile)) as Record<string, unknown>)["id"]),
  };
}

type Area = "種別" | "状態" | "項目" | "優先度" | "マイルストーン";
/** その区分の書く口 4 つ（足す・直す・消す・並べる）を、その人の印で呼ぶ */
async function writes(who: Person, t: Targets, area: Area): Promise<Response[]> {
  const c = (method: string, path: string, body?: unknown) => s.call(who, method, path, body);
  switch (area) {
    case "種別":
      return [
        await c("POST", "/ticket_kinds", { name: "勝手な種別", color_key: "teal" }),
        await c("PATCH", `/ticket_kinds/${t.kindId}`, { name: "勝手" }),
        await c("DELETE", `/ticket_kinds/${t.kindId}`),
        await c("POST", "/ticket_kinds/order", { kind_ids: [...t.kinds].reverse() }),
      ];
    case "状態":
      return [
        await c("POST", "/ticket_stages", { name: "勝手な状態", color_key: "teal" }),
        await c("PATCH", `/ticket_stages/${t.stageId}`, { name: "勝手" }),
        await c("DELETE", `/ticket_stages/${t.stageId}`),
        await c("POST", "/ticket_stages/order", { stage_ids: t.stages }),
      ];
    case "項目":
      return [
        await c("POST", "/ticket-fields", { name: "勝手な項目", field_type: "date", kind_ids: [t.kindId] }),
        await c("PATCH", `/ticket-fields/${t.fieldId}`, { name: "勝手" }),
        await c("DELETE", `/ticket-fields/${t.fieldId}`),
        await c("POST", "/ticket-fields/order", { field_ids: [t.fieldId] }),
      ];
    case "優先度":
      return [
        await c("POST", "/ticket_priorities", { name: "勝手", color_key: "plum", dir: "up2" }),
        await c("PATCH", `/ticket_priorities/${t.priorityId}`, { name: "勝手" }),
        await c("DELETE", `/ticket_priorities/${t.priorityId}`),
        await c("POST", "/ticket_priorities/order", { priority_ids: [...t.priorities].reverse() }),
      ];
    case "マイルストーン":
      return [
        await c("POST", "/ticket_milestones", { name: "勝手なマイルストーン", due_on: "2026-12-26" }),
        await c("PATCH", `/ticket_milestones/${t.milestoneId}`, { name: "勝手" }),
        await c("DELETE", `/ticket_milestones/${t.milestoneId}`),
        await c("POST", "/ticket_milestones/order", { milestone_ids: [t.milestoneId] }),
      ];
  }
}

describe("招待で入った人の役（画面の /me が返す role_id の元）", () => {
  it("K1566-API-001 招待の役ごとに、受けた人の members.role_id は招待の値のまま・会社の役割と主の所属の役割は決まった値（member・manager・viewer・admin・決まりの外の staff）", async () => {
    const w = await s.world("K1566 役");
    const want: [string, { role_id: string; tm: string; sm: string }][] = [
      ["member", { role_id: "member", tm: "member", sm: "member" }],
      ["manager", { role_id: "manager", tm: "manager", sm: "manager" }],
      ["viewer", { role_id: "viewer", tm: "viewer", sm: "viewer" }],
      ["admin", { role_id: "admin", tm: "admin", sm: "member" }],
      ["staff", { role_id: "staff", tm: "member", sm: "member" }],
    ];
    for (const [role, expected] of want) {
      const p = await invited(w, role, `役 ${role}`);
      expect(await rolesOf(p), `招待の役 ${role}`).toEqual(expected);
    }
  });
});

describe("メンバーはチケットの設定を書けない（口が止める）", () => {
  for (const [row, area] of [
    ["K1566-API-002", "種別"],
    ["K1566-API-003", "状態"],
    ["K1566-API-004", "項目"],
    ["K1566-API-005", "優先度"],
    ["K1566-API-006", "マイルストーン"],
  ] as const)
    it(`${row} 招待で入ったメンバー（role_id member）が${area}を書く 4 つの口（足す・直す・消す・並べる）を呼ぶと 4 つとも 403・設定の 5 つの一覧は 1 字も変わらない`, async () => {
      const w = await s.world(`K1566 ${area}`);
      const t = await targets(w);
      const member = await invited(w, "member", "メンバー");
      const before = await snap(w);
      const rs = await writes(member, t, area);
      expect(rs.map((r) => r.status)).toEqual([403, 403, 403, 403]);
      expect(await snap(w)).toBe(before);
    });
});

describe("マネージャー・管理者・読む口", () => {
  it("K1566-API-007 招待で入ったマネージャー（role_id manager）が設定を書く 20 の口（5 区分 × 足す・直す・消す・並べる）を呼ぶと 20 とも 403・設定の 5 つの一覧は 1 字も変わらない", async () => {
    const w = await s.world("K1566 マネージャー");
    const t = await targets(w);
    const mgr = await invited(w, "manager", "マネージャー");
    const before = await snap(w);
    const statuses: number[] = [];
    for (const area of ["種別", "状態", "項目", "優先度", "マイルストーン"] as const)
      statuses.push(...(await writes(mgr, t, area)).map((r) => r.status));
    expect(statuses).toEqual(Array(20).fill(403));
    expect(await snap(w)).toBe(before);
  });
  it("K1566-API-008 招待で入ったメンバーとマネージャーは種別の一覧の口（GET /api/v1/ticket_kinds）を読める：200・管理者が読む一覧と同じ id の並び（画面の設定の頁の onForbidden は立たない＝画面の役の表で止める訳）", async () => {
    const w = await s.world("K1566 読む");
    const ids = (await listOf(w, "/ticket_kinds")).map((k) => k["id"]);
    for (const role of ["member", "manager"]) {
      const p = await invited(w, role, `読む ${role}`);
      const r = await s.call(p, "GET", "/ticket_kinds");
      expect(r.status, role).toBe(200);
      expect(
        ((await data(r)) as Record<string, unknown>[]).map((k) => k["id"]),
        role,
      ).toEqual(ids);
    }
  });
  it("K1566-API-009 招待で入った管理者（role_id admin）は種別を足せる：201・一覧に出る（同じ組み立てでメンバー・マネージャーの 403 が役による物だと確かめる）", async () => {
    const w = await s.world("K1566 管理者");
    const adm = await invited(w, "admin", "招いた管理者");
    const r = await s.call(adm, "POST", "/ticket_kinds", { name: "招いた管理者の種別", color_key: "teal" });
    expect(r.status).toBe(201);
    const id = ((await data(r)) as Record<string, unknown>)["id"];
    const names = (await listOf(w, "/ticket_kinds")).filter((k) => k["id"] === id).map((k) => k["name"]);
    expect(names).toEqual(["招いた管理者の種別"]);
  });
});
