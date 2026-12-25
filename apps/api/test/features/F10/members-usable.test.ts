// K-1676「担当に選べる人だけを読む（listMembers の usable=true）」の口の試験（本物の DB・本物の口）。
//   名前の頭の行 ID（K1676-API-…）は 11_tickets/K-1676.md の行の表と 1 対 1。土台は段 11 の試験と同じ（admin.harness.ts）。
//   起きていたこと：画面が 200 人で切った答えから止めた人・ゲスト・人以外を外していたので、外した分だけ選べる人が減った（使える人が 200 人の外に落ちた）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { setupAdmin, type P, type World } from "./admin.harness.js";

const h = setupAdmin();

interface Answer {
  data: { id: string; display_name: string }[];
  meta: { limit: number; cursor?: string };
  details?: { field: string }[];
}
const members = async (p: P, q: string): Promise<{ status: number; j: Answer }> => {
  const r = await h.call(p, "GET", `/members${q}`);
  return { status: r.status, j: (await h.json(r)) as unknown as Answer };
};
const idsOf = (j: Answer) => j.data.map((m) => m.id);
/** 1 つの会社の中で一番小さい id を持つ止めた人を n 人まとめて足す（一覧は id の順なので、200 人の枠を先に埋める） */
const stopMany = (w: World, n: number) =>
  h.rows(
    `insert into members (id, tenant_id, scope_id, kind_id, display_name, suspended_at, suspended_by)
     select ('00000000-' || substr(x, 1, 4) || '-4' || substr(x, 5, 3) || '-8' || substr(x, 8, 3) || '-' || substr(x, 11, 12))::uuid,
            $1, $2, 'human', '止めた ' || g, now(), $3
       from (select g, md5(gen_random_uuid()::text) as x from generate_series(1, $4::int) g) s`,
    [w.tenantId, w.eg, w.admin.id, n],
  );

describe("K-1676 担当に選べる人だけを読む", () => {
  it("K1676-API-007 止めた人が 205 人いて 200 人の枠を埋めていても、usable=true の 200 人は全員使える人で、管理者・マネージャー・メンバー・閲覧のみが全部出る", async () => {
    const w = await h.world();
    await stopMany(w, 205);
    const before = await members(w.admin, "?limit=200");
    expect(before.j.data).toHaveLength(200);
    expect(idsOf(before.j)).not.toContain(w.member.id); // 前の画面：この答えから外すと誰も残らなかった
    const r = await members(w.admin, "?limit=200&usable=true");
    expect(r.status, JSON.stringify(r.j)).toBe(200);
    expect(idsOf(r.j).sort()).toEqual([w.admin.id, w.admin2.id, w.mgr.id, w.member.id, w.viewer.id].sort());
    expect(r.j.meta).toEqual({ limit: 200 });
  });

  it("K1676-API-008 出ない人：止めた人・消した人・抜けた人・ゲスト（所属の役割 requester。招いた時の役 role_id が古くても）・人以外（kind_id が human でない）・別の会社の人", async () => {
    const w = await h.world();
    const guest = await h.make(w, "guest", "先方の人", { role: "requester" });
    const left = await h.make(w, "left", "抜けた人", { status: "left" });
    const gone = await h.make(w, "gone", "消した人");
    await h.rows("update members set deleted_at = now() where id = $1", [gone.id]);
    const kinds = await h.rows<{ key: string }>("select key from member_kinds where key <> 'human' order by key");
    expect(kinds.length).toBeGreaterThan(0);
    const ai = await h.one<{ id: string }>(
      "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, $3, '人以外') returning id",
      [w.tenantId, w.eg, kinds[0]!.key],
    );
    const got = idsOf((await members(w.admin, "?limit=200&usable=true")).j);
    for (const [who, id] of [
      ["ゲスト", guest.id],
      ["抜けた人", left.id],
      ["消した人", gone.id],
      ["止めた人", w.stopped.id],
      ["人以外", ai.id],
      ["別の会社の人", w.outsider.id],
    ] as const)
      expect(got, who).not.toContain(id);
    expect(got).toContain(w.member.id);
  });

  it("K1676-API-009 見える範囲は広がらない：usable=true の答えは、同じ人が usable なしで読んだ答えの中だけから出る（行の形も同じ）。usable なし・空の値の答えは前のまま（止めた人も入る）", async () => {
    const w = await h.world();
    for (const p of [w.admin, w.member, w.viewer]) {
      const plain = await members(p, "?limit=200");
      const usable = await members(p, "?limit=200&usable=true");
      expect([plain.status, usable.status]).toEqual([200, 200]);
      for (const row of usable.j.data) expect(plain.j.data).toContainEqual(row);
      expect((await members(p, "?limit=200&usable=")).j).toEqual(plain.j);
    }
    expect(idsOf((await members(w.admin, "?limit=200")).j)).toContain(w.stopped.id);
  });

  it("K1676-API-010 続きの鍵：usable=true&limit=2 で頁を送ると、使える人が重複も飛びも無く全部出る。usable が true 以外（false・1・TRUE・yes）は 422（欄 usable）", async () => {
    const w = await h.world();
    await stopMany(w, 3);
    const whole = idsOf((await members(w.admin, "?limit=200&usable=true")).j);
    expect(whole).toHaveLength(5);
    let seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 10; i++) {
      const page = await members(w.admin, `?limit=2&usable=true${cursor ? `&cursor=${cursor}` : ""}`);
      expect(page.status).toBe(200);
      seen = [...seen, ...idsOf(page.j)];
      cursor = page.j.meta.cursor;
      if (!cursor) break;
    }
    expect(cursor).toBeUndefined();
    expect(seen).toEqual(whole);
    for (const bad of ["false", "1", "TRUE", "yes"]) {
      const r = await members(w.member, `?usable=${bad}`);
      expect(r.status, bad).toBe(422);
      expect(r.j.details?.map((d) => d.field)).toEqual(["usable"]);
    }
  });

  it("K1676-API-011 DB の関数の守り：app.member_usable は security definer・search_path に pg_temp・public から外し kaname_app だけ。メンバーでない人の文脈・別の会社の人の id では false", async () => {
    const w = await h.world();
    const fn = await h.one<{ definer: boolean; cfg: string[] | null; pub: boolean; app: boolean }>(
      `select p.prosecdef as definer, p.proconfig as cfg, has_function_privilege('public', p.oid, 'execute') as pub,
              has_function_privilege('kaname_app', p.oid, 'execute') as app
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'member_usable'`,
    );
    expect(fn).toMatchObject({ definer: true, pub: false, app: true });
    expect(fn.cfg?.join(",") ?? "").toMatch(/search_path=.*pg_temp/);
    // 口と同じ役（kaname_app）と同じ文脈で呼ぶ
    const ask = (p: P, id: string, role: TenantContext["role"] = "member") =>
      withTenant(
        h.f.pool,
        { tenantId: p.tenantId, userId: p.id, role },
        async (cl) => (await cl.query<{ ok: boolean }>("select app.member_usable($1::uuid) as ok", [id])).rows[0]!.ok,
      );
    expect(await ask(w.member, w.mgr.id)).toBe(true);
    for (const role of ["client", "device", "anonymous", "ops"] as const)
      expect(await ask(w.member, w.mgr.id, role), role).toBe(false);
    expect(await ask(w.member, w.outsider.id)).toBe(false);
    expect(await ask(w.outsider, w.mgr.id)).toBe(false);
    expect(await ask(w.outsider, w.outsider.id)).toBe(true); // 別の会社の人も、自分の会社の中では選べる
  });
});
