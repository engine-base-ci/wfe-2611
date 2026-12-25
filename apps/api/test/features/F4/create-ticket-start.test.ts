// K-1605「チケットを作る時、開始日が空なら登録日（日本の暦の今日）を入れる」の試験（単体と口・本物の DB）。
// 名前の頭の行 ID（K1605-API-…）は 11_tickets/K-1605.md の表のマスに 1 対 1 で結ぶ。MCP の道具の行（005・006）は apps/api/test/mcp/k1605-create-start.test.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   「今日」は口が受けた時の todayJst()（D-128.130）。試験の中で日本の 0 時をまたいでも落ちないよう、口を呼ぶ前と後の todayJst() のどちらかに合えばよい
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import { checkCreate, todayJst } from "../../../src/features/F4/create-ticket/input.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";
import { jstDay } from "../../jst-clock.js";

let f: Fixture;
let T: { tenantId: string; rootScope: string };
let writer: Person;
let mate: Person;
let task: { id: string };

type J = Record<string, unknown> & { data?: Record<string, unknown> };
const json = async (r: Response) => (await r.json()) as J;
const jst = (days = 0) => jstDay(days);
const body = (extra: Record<string, unknown> = {}) => ({
  scope_id: T.rootScope,
  kind_id: task.id,
  title: "開始日の既定を見るチケット",
  assignee_member_id: mate.id,
  due_on: jst(5),
  ...extra,
});
const create = (who: Person, b: unknown) => f.req("POST", "/tickets", { body: b, headers: who.auth });
const fieldsOf = (j: Record<string, unknown>) =>
  ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const ticketsIn = async (tenant: string) =>
  Number(
    (await f.admin.query<{ n: string }>("select count(*) as n from tickets where tenant_id = $1", [tenant])).rows[0]!.n,
  );
const startOf = async (id: unknown) =>
  (await f.admin.query<{ s: string | null }>("select start_on::text as s from tickets where id = $1", [id])).rows[0]?.s;
/** 口を呼び、呼ぶ前と後の日本の暦の今日を一緒に返す（0 時をまたいだ時はどちらかに合えばよい） */
async function createAround(b: unknown): Promise<{ id: unknown; days: string[] }> {
  const before = todayJst();
  const r = await create(writer, b);
  const after = todayJst();
  expect(r.status, await r.clone().text()).toBe(201);
  const id = ((await json(r)).data as Record<string, unknown>)["id"];
  return { id, days: [before, after] };
}

beforeAll(async () => {
  f = await makeFixture([ticketHooks]);
  f.limits["createTicket"] = 10_000;
  T = await f.company("K1605 の会社", "SD");
  writer = await f.person(T.tenantId, T.rootScope, { name: "書く人", ticketAbility: "edit" });
  mate = await f.person(T.tenantId, T.rootScope, { name: "担当の人", ticketAbility: "edit" });
  const kinds = (await json(await f.req("GET", "/ticket_kinds", { headers: writer.auth }))).data as unknown as {
    id: string;
    name: string;
  }[];
  task = kinds.find((k) => k.name === "タスク")!;
}, 60_000);
afterAll(async () => {
  await f?.close();
});

// 単体（checkCreate だけ・DB は呼ばない）。今日は試験の外から渡す
const today = "2026-12-24";
const base = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  scope_id: randomUUID(),
  kind_id: randomUUID(),
  title: "開始日の既定",
  assignee_member_id: randomUUID(),
  due_on: "2026-12-31",
  ...extra,
});

describe("K-1605 開始日の既定（checkCreate）", () => {
  it("K1605-API-001 開始日を送らない・空の字なら value.start_on は渡した今日。送った日は過去でもそのまま", () => {
    const none = checkCreate(base(), today);
    expect(none.ok).toBe(true);
    expect(none.ok ? none.value["start_on"] : undefined, "送らない").toBe(today);
    const blank = checkCreate(base({ start_on: "" }), today);
    expect(blank.ok ? blank.value["start_on"] : undefined, "空の字").toBe(today);
    const sent = checkCreate(base({ start_on: "2026-12-28" }), today);
    expect(sent.ok ? sent.value["start_on"] : undefined, "送った日").toBe("2026-12-28");
    const past = checkCreate(base({ start_on: "2026-10-01" }), today);
    expect(past.ok ? past.value["start_on"] : undefined, "過去の日").toBe("2026-10-01");
    // 期限が今日でも、既定の開始日（今日）は期限より後にならない（E-VAL-028 にならない）
    const sameDay = checkCreate(base({ due_on: today }), today);
    expect(sameDay.ok).toBe(true);
    expect(sameDay.ok ? sameDay.value["start_on"] : undefined).toBe(today);
    // 暦に無い日・期限より後は今までどおり断る（既定で通さない）
    const bad = checkCreate(base({ start_on: "2026-02-30" }), today);
    expect(bad.ok ? [] : bad.details.map((d) => d.field)).toContain("start_on");
    const late = checkCreate(base({ start_on: "2027-01-05" }), today);
    expect(late.ok ? [] : late.details.map((d) => d.code)).toContain("E-VAL-028");
  });

  it("K1605-API-002 期限・担当の必須は変わらない：期限なし・空・担当なし・uuid でない担当は断る（欄 due_on・assignee_member_id）", () => {
    const noDue = base();
    delete noDue["due_on"];
    for (const [label, input, field] of [
      ["期限なし", noDue, "due_on"],
      ["期限が空", base({ due_on: "" }), "due_on"],
      ["担当なし", { ...base(), assignee_member_id: undefined }, "assignee_member_id"],
      ["担当が uuid でない", base({ assignee_member_id: "someone" }), "assignee_member_id"],
    ] as const) {
      const c = checkCreate(input as Record<string, unknown>, today);
      expect(c.ok, label).toBe(false);
      expect(c.ok ? [] : c.details.map((d) => d.field), label).toContain(field);
    }
  });
});

describe("K-1605 開始日の既定（口 createTicket・本物の DB）", () => {
  it("K1605-API-003 開始日なしで作ると DB の start_on が日本の暦の今日。開始日を送れば送った日", async () => {
    const none = await createAround(body());
    expect(none.days).toContain(await startOf(none.id));
    const blank = await createAround(body({ start_on: "" }));
    expect(blank.days).toContain(await startOf(blank.id));
    const sent = await createAround(body({ start_on: jst(2) }));
    expect(await startOf(sent.id)).toBe(jst(2));
  });

  it("K1605-API-004 期限なし・担当なしは今までどおり 422（欄 due_on・assignee_member_id）で何も作られない", async () => {
    const before = await ticketsIn(T.tenantId);
    const noDue = body();
    delete (noDue as Record<string, unknown>)["due_on"];
    const a = await create(writer, noDue);
    expect(a.status).toBe(422);
    expect(fieldsOf(await json(a))).toContain("due_on");
    const noAssignee = body();
    delete (noAssignee as Record<string, unknown>)["assignee_member_id"];
    const b = await create(writer, noAssignee);
    expect(b.status).toBe(422);
    expect(fieldsOf(await json(b))).toContain("assignee_member_id");
    expect(await ticketsIn(T.tenantId)).toBe(before);
  });
});
