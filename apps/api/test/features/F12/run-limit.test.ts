// K-1104 実行の上限で止める（F12 → F5 の効き方・flows.json の E4）：無料のプランは「分身の実行は月 50 回」（K-961 のプランの説明の字）。
//   数えるのは「AI に任せる」で始まった実行（action_runs の phase make・approval_id 空・消していない・作った時刻が日本の今月）。
//   承認の後の実行（execute）・差し戻しの作り直し（approval_id つき）は数えず止めない。チーム・ビジネスは上限なし（limits に runs_month が無い）。
//   止めるのは関数 app.run_quota_check の 1 か所。任せる口（K-62 の delegateTicket）が app.ticket_delegate と同じ取引の後ろで呼び、
//   超えたら取引ごと戻す（仕事・実行の記録・段・やり取りの 1 行を残さない）。断りは 409 E-LIM-004（欄なし・正本の文）。
//   行 ID（K1104-…）は 11_tickets/K-1104.md の表と 1 対 1。土台は K-62 の delegate-kit.ts（本物の口・本物の DB）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Person } from "../fixture.js";
import { json, makeKit, type Kit } from "../F5/delegate-kit.js";

const OPS_TENANT = "00000000-0000-4000-8000-000000000001";
const LIMIT = 50;
const MONTH_START = "(date_trunc('month', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo')";

let k: Kit;
beforeAll(async () => {
  k = await makeKit();
}, 90_000);
afterAll(async () => {
  await k?.close();
});

interface Co {
  tenantId: string;
  rootScope: string;
  me: Person;
}
let seq = 0;
/** 会社を 1 つ作る（plan を省くと無料＝契約の行なし）。PC をつないだ書ける人を 1 人 */
async function company(plan?: "team" | "business", o: { pc?: boolean } = {}): Promise<Co> {
  seq += 1;
  const c = await k.f.company(`K1104 の会社 ${seq}`, `R${seq}`);
  const me = await k.f.person(c.tenantId, c.rootScope, { name: `任せる人 ${seq}`, ticketAbility: "edit" });
  if (o.pc !== false) await k.device(me);
  if (plan) await subscribe(c.tenantId, plan, -86_400 * 40);
  return { ...c, me };
}
async function subscribe(tenantId: string, key: string, startedSec: number): Promise<void> {
  await k.f.admin.query(
    `insert into subscriptions (tenant_id, plan_id, status_id, started_at)
     select $1, p.id, 'active', now() + make_interval(secs => $3) from plans p
      where p.tenant_id = $2 and p.key = $4 and p.deleted_at is null`,
    [tenantId, OPS_TENANT, startedSec, key],
  );
}
/** 実行の行を直に置く（at は SQL の時刻の式。phase・approval・deleted で数えない行も置ける） */
async function runs(
  c: Co,
  count: number,
  o: { at?: string; phase?: "make" | "execute"; approval?: boolean; deleted?: boolean } = {},
): Promise<void> {
  const approval = o.approval
    ? (
        await k.f.admin.query<{ id: string }>(
          "insert into approvals (tenant_id, scope_id, status_id) values ($1, $2, 'returned') returning id",
          [c.tenantId, c.rootScope],
        )
      ).rows[0]!.id
    : null;
  await k.f.admin.query(
    `insert into action_runs (tenant_id, scope_id, phase, status_id, approval_id, created_at, deleted_at)
     select $1, $2, $3, 'done', $4, ${o.at ?? "now() - interval '1 minute'"}, case when $5 then now() end
       from generate_series(1, $6)`,
    [c.tenantId, c.rootScope, o.phase ?? "make", approval, o.deleted ?? false, count],
  );
}
const counted = (c: Co) =>
  k.n(
    `select count(*) as n from action_runs where tenant_id = $1 and phase = 'make' and approval_id is null
        and deleted_at is null and created_at >= ${MONTH_START}`,
    [c.tenantId],
  );
const press = async (c: Co) => {
  const t = await k.ticket(c.me);
  const r = await k.delegate(c.me, t);
  return { t, r, b: await json(r) };
};

describe("K-1104 無料のプランの実行の上限（月 50 回）", () => {
  it("K1104-API-001 今月 49 回なら 50 回目は 201。51 回目は 409 E-LIM-004（欄なし）で、仕事・実行の記録・段・やり取りの 1 行が増えない", async () => {
    const c = await company();
    await runs(c, LIMIT - 1);
    expect((await press(c)).r.status).toBe(201);
    const { t, r, b } = await press(c);
    expect(r.status).toBe(409);
    expect(b.code).toBe("E-LIM-004");
    expect("field" in b || "details" in b).toBe(false);
    expect(await k.n("select count(*) as n from action_runs where ticket_id = $1", [t])).toBe(0);
    expect(
      await k.n("select count(*) as n from bridge_jobs where tenant_id = $1 and kind = 'ticket'", [c.tenantId]),
    ).toBe(1);
    expect(await k.stageOf(t)).toBe("todo");
    expect(await k.n("select count(*) as n from ticket_messages where ticket_id = $1 and kind = 'system'", [t])).toBe(
      0,
    );
    expect(await counted(c)).toBe(LIMIT);
  });

  it("K1104-API-002 日本の月で数える：先月末の 23 時 59 分 30 秒の 50 回は数えず、今月 1 日 0 時 0 分 30 秒の 1 回は数える（今月 49 回なら 201・次は 409）", async () => {
    const c = await company();
    await runs(c, LIMIT, { at: `${MONTH_START} - interval '30 seconds'` });
    await runs(c, 1, { at: `${MONTH_START} + interval '30 seconds'` });
    await runs(c, LIMIT - 2);
    expect((await press(c)).r.status).toBe(201);
    expect((await press(c)).r.status).toBe(409);
  });

  it("K1104-API-003 上のプランでは止まらない：チームもビジネスも今月 60 回の後に 201", async () => {
    for (const plan of ["team", "business"] as const) {
      const c = await company(plan);
      await runs(c, 60);
      const { r } = await press(c);
      expect(r.status, plan).toBe(201);
    }
  });

  it("K1104-API-004 上げた直後に効く：今月 50 回の無料は 409、チームの契約を今始めると次の任せるは 201", async () => {
    const c = await company();
    await runs(c, LIMIT);
    expect((await press(c)).r.status).toBe(409);
    await subscribe(c.tenantId, "team", -1);
    expect((await press(c)).r.status).toBe(201);
  });

  it("K1104-API-005 数えない実行：承認の後の実行・差し戻しの作り直し（approval_id つき）・消した実行は数えない（今月 49 回＋それらで 50 回目は 201）", async () => {
    const c = await company();
    await runs(c, LIMIT - 1);
    await runs(c, 5, { phase: "execute" });
    await runs(c, 5, { approval: true });
    await runs(c, 3, { deleted: true });
    expect((await press(c)).r.status).toBe(201);
    expect(await counted(c)).toBe(LIMIT);
  });

  it("K1104-API-006 別の会社の実行は数えない：別の無料の会社が今月 60 回でも、自分の会社（0 回）は 201", async () => {
    const other = await company();
    await runs(other, 60);
    const c = await company();
    expect((await press(c)).r.status).toBe(201);
    expect(await counted(c)).toBe(1);
  });

  it("K1104-API-007 同時に 2 本：今月 49 回の無料で別々のチケットを同時に任せると 201 と 409 が 1 つずつで、数える実行は 50", async () => {
    const c = await company();
    await runs(c, LIMIT - 1);
    const [t1, t2] = [await k.ticket(c.me), await k.ticket(c.me)];
    const rs = await Promise.all([k.delegate(c.me, t1), k.delegate(c.me, t2)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await counted(c)).toBe(LIMIT);
  });

  it("K1104-API-008 先に断る物が先：今月 50 回の無料でも、PC をつないだことの無い人は 409 E-CONN-001（上限の番号にしない）", async () => {
    const c = await company(undefined, { pc: false });
    await runs(c, LIMIT);
    const { r, b } = await press(c);
    expect(r.status).toBe(409);
    expect(b.code).toBe("E-CONN-001");
  });
});

describe("K-1104 上限を確かめる関数（app.run_quota_check）", () => {
  it("K1104-DB-001 会社の人の文脈（アプリの接続）で呼べ、無料で今月 51 回なら P0001・hint E-LIM-004、50 回なら通る", async () => {
    const check = async (c: Co) => {
      const cl = await k.f.pool.connect();
      try {
        await cl.query("begin");
        await cl.query(
          "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', 'member', true)",
          [c.tenantId, c.me.id],
        );
        return await cl.query("select app.run_quota_check()").then(
          () => null,
          (e: unknown) => e as { code?: string; hint?: string },
        );
      } finally {
        await cl.query("rollback");
        cl.release();
      }
    };
    const over = await company();
    await runs(over, LIMIT + 1);
    const err = await check(over);
    expect([err?.code, err?.hint]).toEqual(["P0001", "E-LIM-004"]);
    const just = await company();
    await runs(just, LIMIT);
    expect(await check(just)).toBeNull();
  });
});
