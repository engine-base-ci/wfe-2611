// K-1960 自分の AI の使った量を読む口の試験（本物の DB・偽の画面のログイン。土台 F10/me.harness.ts）。
//   行 ID（K1960-API-…）は 11_tickets/K-1960.md の表と 1 対 1。
//   getMyUsage  GET /me/usage → 200 { data: { five_hour, week, month, by_workspace, notify_at_percent, on_exhausted } }
//     five_hour・week・month は { percent: 整数か null, resets_at: ISO か null, observed_at: ISO か null }
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupMe, type P } from "../F10/me.harness.js";

const h = setupMe("my-usage.ts");
const EMPTY = { percent: null, resets_at: null, observed_at: null };
const read = (p: P, headers?: Record<string, string>) => h.call(p, "GET", "/me/usage", headers ? { headers } : {});

/** Bridge が届けた窓の行を 1 つ入れる（app.bridge_job_event の limit が書く形と同じ列） */
async function snap(
  p: { tenantId: string; id: string },
  window: string | null,
  utilization: number | null,
  o: { resetsInMin?: number | null; observedMinAgo?: number | null; deleted?: boolean } = {},
) {
  const resets = o.resetsInMin === null ? null : new Date(Date.now() + (o.resetsInMin ?? 120) * 60_000);
  const observed = o.observedMinAgo === null ? null : new Date(Date.now() - (o.observedMinAgo ?? 1) * 60_000);
  await h.f.admin.query(
    `insert into agent_usage_snapshots (tenant_id, member_id, window_id, utilization, resets_at, observed_at, created_by, deleted_at)
     values ($1, $2, $3, $4, $5, $6, $2, $7)`,
    [p.tenantId, p.id, window, utilization, resets, observed, o.deleted ? new Date() : null],
  );
  return { resets: resets?.toISOString() ?? null, observed: observed?.toISOString() ?? null };
}
/** 同じログインの人を、別の会社のメンバーとしても入れる（アカウント全体の確かめ） */
async function sameLoginIn(p: P, w: { tenantId: string; eg: string }) {
  const login = (
    await h.one<{ a: string }>("select auth_user_id as a from tenant_memberships where member_id = $1", [p.id])
  ).a;
  // members.auth_user_id は 1 人 1 行（unique）。2 つ目の会社の人の行はログインを持たず、所属（tenant_memberships.auth_user_id）でつなぐ（D-125.150）
  const q = await h.f.person(w.tenantId, w.eg, { name: p.name });
  await h.f.admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'active')",
    [w.tenantId, q.id, login],
  );
  return q;
}

describe("K-1960 自分の AI の使った量を読む（getMyUsage）", () => {
  it("K1960-API-001 5 時間の枠と週の枠の値が在る：200・percent は utilization × 100 の整数・戻る時刻と見た時刻を ISO で返す", async () => {
    await h.ready();
    const w = await h.world();
    const five = await snap(w.member, "five_hour", 0.32, { resetsInMin: 90 });
    const week = await snap(w.member, "week", 0.41, { resetsInMin: 60 * 24 * 3 });
    const r = await read(w.member);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await h.json(r)).data as Record<string, unknown>;
    expect(d["five_hour"]).toEqual({ percent: 32, resets_at: five.resets, observed_at: five.observed });
    expect(d["week"]).toEqual({ percent: 41, resets_at: week.resets, observed_at: week.observed });
  });

  it("K1960-API-002 形：鍵はちょうど 6 つ・値の無い人は窓が 3 つとも空・今月と内訳は元の値が無いので空・80 と wait", async () => {
    await h.ready();
    const w = await h.world();
    const r = await read(w.member);
    expect(r.status).toBe(200);
    const d = (await h.json(r)).data as Record<string, unknown>;
    expect(Object.keys(d).sort()).toEqual(
      ["by_workspace", "five_hour", "month", "notify_at_percent", "on_exhausted", "week"].sort(),
    );
    expect(d).toEqual({
      five_hour: EMPTY,
      week: EMPTY,
      month: EMPTY,
      by_workspace: [],
      notify_at_percent: 80,
      on_exhausted: "wait",
    });
    // 値が在っても今月と内訳は空のまま（作った数を返さない）
    await snap(w.member, "five_hour", 0.5);
    const d2 = (await h.json(await read(w.member))).data as Record<string, unknown>;
    expect(d2["month"]).toEqual(EMPTY);
    expect(d2["by_workspace"]).toEqual([]);
  });

  it("K1960-API-003 対象の状態：戻る時刻を過ぎた窓は percent 0・resets_at null／枠を超えた報告は 100 を超えた整数のまま／消した行・窓の名前が無い行・知らない窓は読まない", async () => {
    await h.ready();
    const w = await h.world();
    const past = await snap(w.member, "five_hour", 0.97, { resetsInMin: -5 });
    await snap(w.member, "week", 1.2, { resetsInMin: 600 });
    await snap(w.admin, "five_hour", 0.88, { deleted: true });
    await snap(w.admin, null, 0.77);
    await snap(w.admin, "opus_week", 0.66);
    const d = (await h.json(await read(w.member))).data as Record<string, Record<string, unknown>>;
    expect(d["five_hour"]).toEqual({ percent: 0, resets_at: null, observed_at: past.observed });
    expect(d["week"]?.["percent"]).toBe(120);
    const a = (await h.json(await read(w.admin))).data as Record<string, unknown>;
    expect(a["five_hour"]).toEqual(EMPTY);
    expect(a["week"]).toEqual(EMPTY);
  });

  it("K1960-API-004 アカウント全体：同じログインの人の別のワークスペースの行も読み、窓ごとに見た時刻がいちばん新しい値を返す", async () => {
    await h.ready();
    const w = await h.world();
    const there = await sameLoginIn(w.member, w.other);
    await snap(w.member, "five_hour", 0.1, { observedMinAgo: 30 });
    const newer = await snap({ tenantId: w.other.tenantId, id: there.id }, "five_hour", 0.6, { observedMinAgo: 2 });
    const older = await snap({ tenantId: w.other.tenantId, id: there.id }, "week", 0.2, { observedMinAgo: 50 });
    const d = (await h.json(await read(w.member))).data as Record<string, unknown>;
    expect(d["five_hour"]).toEqual({ percent: 60, resets_at: newer.resets, observed_at: newer.observed });
    expect(d["week"]).toEqual({ percent: 20, resets_at: older.resets, observed_at: older.observed });
  });

  it("K1960-API-005 守り：ほかの人・別の会社の人の値は出ない。閲覧のみの人も自分の分は読める（役を見ない）", async () => {
    await h.ready();
    const w = await h.world();
    await snap(w.admin, "five_hour", 0.9);
    await snap(w.outsider, "week", 0.8);
    const viewer = await h.make({ tenantId: w.tenantId, eg: w.eg }, "viewer", "閲覧のみの人", { role: "viewer" });
    await snap(viewer, "five_hour", 0.25);
    const m = (await h.json(await read(w.member))).data as Record<string, unknown>;
    expect(m["five_hour"]).toEqual(EMPTY);
    expect(m["week"]).toEqual(EMPTY);
    const v = await read(viewer);
    expect(v.status).toBe(200);
    expect(((await h.json(v)).data as Record<string, Record<string, unknown>>)["five_hour"]?.["percent"]).toBe(25);
  });

  it("K1960-API-006 入口：ログインなしは 401", async () => {
    await h.ready();
    const w = await h.world();
    const r = await read(w.member, { authorization: "" });
    expect(r.status).toBe(401);
  });

  it("K1960-API-007 失敗：DB が落ちたら 503・E-PAGE-003（数を返さない）", async () => {
    await h.ready();
    const w = await h.world();
    await snap(w.member, "five_hour", 0.5);
    await h.breakPool(["getMyUsage"], async () => {
      const r = await read(w.member);
      expect(r.status).toBe(503);
      const j = await h.json(r);
      expect(j.code).toBe("E-PAGE-003");
      expect(j.data).toBeUndefined();
    });
  });
});
