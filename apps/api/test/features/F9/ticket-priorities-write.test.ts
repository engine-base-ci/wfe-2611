// v1.0.4 K-1423「優先度の段を足す・直す（名前・色・印・理由を必須にする）・並べる・消す（使っている段は移す先へ移してから）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1423-API-… / K1423-DB-…）は 11_tickets/K-1423.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 試験が決める口の形（代表の答え answer=08ef99a9aba9・D-150.62。読む口と答えの形 TicketPrioritySetting は K-1422）:
//   createTicketPriority    POST   /api/v1/ticket_priorities        { name, color_key, dir, reason_required? }        201 { data: TicketPrioritySetting }
//   updateTicketPriority    PATCH  /api/v1/ticket_priorities/:id    { name?, color_key?, dir?, reason_required? }      200 { data: TicketPrioritySetting }
//   reorderTicketPriorities POST   /api/v1/ticket_priorities/order  { priority_ids: uuid[] }                           200 { data: TicketPrioritySetting[] }
//   deleteTicketPriority    DELETE /api/v1/ticket_priorities/:id?move_to=<uuid>                                       200 { data: { id, moved } }
//   足した段は最後に入り（並びは 10 刻みで振り直す）、key はサーバーが決める（high・mid・low と重ならない）。権限は ticket_priorities の edit
//   消す：既定の段（key mid）は消せない。使っているチケットが在る段は move_to が要り、チケット（消したチケットも）を移してから消す。
//     移した消していないチケットに 1 枚ずつやり取りの変更の 1 行（「優先度を 低 → 中 に変えた（「低」を消したため）」・changes に名前と key）。
//     移す先が理由の必須の段なら、理由が空のチケットに「「低」を消したため移した」を入れる。移す先が必須でなければ理由は空にする。受け箱の知らせは出さない
//     移したチケット（消したチケットも）は updated_by を操作した人に替え、更新時刻も替える。
//   足す・直す（名前を変えるとき）・並べるは会社の消していない段の行を全部 for update で取ってから確かめる（同時でも 8 を超えない・同じ名前は 409）
//   断る：形の誤り 422／無い・見えない 404 E-PAGE-001／同じ名前 409 E-PRI-001／9 段目 409 E-PRI-002／既定の段を消す 409 E-PRI-003／
//         並びが今と合わない 409 E-PRI-004／使っていて移す先が無い 409 E-PRI-005（detail.ticket_count）／移す先が使えない 409 E-PRI-006／
//         既定の段（中）を理由の必須にする 409 E-PRI-007（理由なしで作る道〔先方の依頼から作る・複製〕が既定の中を使うため）／
//         権限なし 403／ログインなし 401／上限 429／DB の失敗 503 E-PAGE-003
// DB（migration 20261202100100_ticket_priority_write.sql）: app.ticket_priority_create / update / delete / reorder（security definer・答えは jsonb。断りは { error: <言葉> }）
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { isFlat, startSettings, type Settings, type World } from "./settings.harness.js";

const KEYS = ["color_key", "dir", "id", "is_default", "key", "name", "position", "reason_required", "ticket_count"];
interface Prio {
  id: string;
  key: string;
  name: string;
  color_key: string;
  dir: string;
  reason_required: boolean;
  is_default: boolean;
  position: number;
  ticket_count: number | null;
}
let s: Settings;
let B: World;
beforeAll(async () => {
  s = await startSettings(["ticket-priorities"]);
  B = await s.world("設定 優先度を書く B");
});
afterAll(async () => {
  await s.close();
});
const fresh = (): Promise<World> => s.world("設定 優先度を書く 一時");
const create = (w: World, body: unknown, who = w.admin) => s.call(who, "POST", "/ticket_priorities", body);
const update = (w: World, id: string, body: unknown, who = w.admin) =>
  s.call(who, "PATCH", `/ticket_priorities/${id}`, body);
const del = (w: World, id: string, moveTo?: string, who = w.admin) =>
  s.call(who, "DELETE", `/ticket_priorities/${id}${moveTo === undefined ? "" : `?move_to=${moveTo}`}`);
const order = (w: World, ids: string[], who = w.admin) =>
  s.call(who, "POST", "/ticket_priorities/order", { priority_ids: ids });
const list = async (w: World): Promise<Prio[]> =>
  ((await s.json(await s.call(w.admin, "GET", "/ticket_priorities"))).data ?? []) as Prio[];
const idOf = async (w: World, key: string): Promise<string> => (await list(w)).find((x) => x.key === key)!.id;
const made = async (r: Response): Promise<Prio> => ((await s.json(r)).data ?? {}) as Prio;
const code = async (r: Response): Promise<unknown> => (await s.json(r))["code"];
const ok = { name: "最優先", color_key: "plum", dir: "up2" };
const ctxOf = (w: World, p = w.admin): TenantContext => ({
  tenantId: w.tenantId,
  userId: p.id,
  role: "member",
  stepUpAt: null,
});
const ticket = (w: World, o: { priority?: string; reason?: string | null; deleted?: boolean } = {}) =>
  s.one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, updated_by, priority, priority_reason, deleted_at)
     values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null limit 1),
             (select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null), '請求書を送る', $3, $3, $3,
             coalesce($4, 'mid'), $5, $6) returning id`,
    [
      w.tenantId,
      w.rootScope,
      w.member.id,
      o.priority ?? null,
      o.reason ?? null,
      o.deleted ? new Date().toISOString() : null,
    ],
  );
const prioOf = async (id: string) =>
  (
    await s.f.admin.query<{ priority: string; priority_reason: string | null }>(
      "select priority, priority_reason from tickets where id = $1",
      [id],
    )
  ).rows[0]!;

describe("優先度を足す", () => {
  it("K1423-API-001 足す：201・鍵ちょうど 9・最後に入り並びは 10 刻み・key はサーバーが決め high・mid・low と重ならない・理由を送らなければ必須でない・既定でない・使っている数 0・読み直すと出る", async () => {
    const w = await fresh();
    const r = await create(w, ok);
    expect(r.status).toBe(201);
    const d = await made(r);
    expect(Object.keys(d).sort()).toEqual(KEYS);
    expect(d).toMatchObject({
      name: "最優先",
      color_key: "plum",
      dir: "up2",
      reason_required: false,
      is_default: false,
    });
    expect(d.ticket_count).toBe(0);
    expect(["high", "mid", "low", ""]).not.toContain(d.key);
    const rows = await list(w);
    expect(rows.map((x) => x.key)).toEqual(["high", "mid", "low", d.key]);
    expect(rows.map((x) => x.position)).toEqual([10, 20, 30, 40]);
    const r2 = await made(await create(w, { ...ok, name: "要確認", reason_required: true }));
    expect(r2.reason_required).toBe(true);
    expect(r2.key).not.toBe(d.key);
  });
  it("K1423-API-002 名前の形：前後の空白（全角・タブ）は落とす・空白だけ・21 字・NUL・文字でないは 422（欄 name）・20 字は通る", async () => {
    const w = await fresh();
    expect((await made(await create(w, { ...ok, name: "　\t急ぎ　" }))).name).toBe("急ぎ");
    for (const name of ["　 \t", "あ".repeat(21), "あ\u0000い", "", 3]) {
      const r = await create(w, { ...ok, name });
      expect(r.status, JSON.stringify(name)).toBe(422);
      expect(JSON.stringify((await s.json(r)).details)).toContain("name");
    }
    expect((await create(w, { ...ok, name: "字".repeat(20) })).status).toBe(201);
  });
  it("K1423-API-003 色・印・必須の形：色は選べる色 16 の外・印は up2・up・flat・down の外・必須が真偽でない・知らない欄（key・is_default）は 422（欄つき）。前の名前 danger・neutral は今の版だけ受けて red・gray で保存する（K-1620）", async () => {
    const w = await fresh();
    const cases: [Record<string, unknown>, string][] = [
      [{ ...ok, color_key: "crimson" }, "color_key"],
      [{ name: "色なし", dir: "up" }, "color_key"],
      [{ ...ok, dir: "left" }, "dir"],
      [{ name: "印なし", color_key: "teal" }, "dir"],
      [{ ...ok, reason_required: "yes" }, "reason_required"],
      [{ ...ok, key: "mine" }, "key"],
      [{ ...ok, is_default: true }, "is_default"],
    ];
    for (const [body, field] of cases) {
      const r = await create(w, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(JSON.stringify((await s.json(r)).details), field).toContain(field);
    }
    for (const [color_key, saved] of [
      ["danger", "red"],
      ["neutral", "gray"],
      ["teal-light", "teal-light"],
      ["pink", "pink"],
    ] as const) {
      const r = await create(w, { ...ok, name: `色 ${color_key}`, color_key });
      expect(r.status, color_key).toBe(201);
      expect(((await s.json(r)).data as { color_key: string }).color_key, color_key).toBe(saved);
    }
  });
  it("K1423-API-004 同じ名前は 409 E-PRI-001（既定の 高・中・低 も・欄なし）・消した名前は使い回せる・別の会社の同じ名前は混ざらない（自分の会社で先に作った名前を別の会社でも作れる）", async () => {
    const w = await fresh();
    for (const name of ["高", "中", "低"]) {
      const r = await create(w, { ...ok, name });
      expect(r.status, name).toBe(409);
      const b = await s.json(r);
      expect(b["code"]).toBe("E-PRI-001");
      expect(isFlat(b)).toBe(true);
    }
    expect((await del(w, await idOf(w, "low"))).status).toBe(200);
    expect((await create(w, { ...ok, name: "低" })).status).toBe(201);
    const other = await fresh();
    expect((await create(w, { ...ok, name: "最優先" })).status).toBe(201);
    expect((await create(other, { ...ok, name: "最優先" })).status).toBe(201);
    expect((await create(other, { ...ok, name: "最優先" })).status).toBe(409);
  });
  it("K1423-API-005 段は 8 まで：9 段目は 409 E-PRI-002・足されない・消した段は数えない", async () => {
    const w = await fresh();
    for (let i = 0; i < 5; i += 1) expect((await create(w, { ...ok, name: `段${i}` })).status).toBe(201);
    const r = await create(w, { ...ok, name: "九つ目" });
    expect(r.status).toBe(409);
    expect(await code(r)).toBe("E-PRI-002");
    expect((await list(w)).length).toBe(8);
    expect((await del(w, await idOf(w, "low"))).status).toBe(200);
    expect((await create(w, { ...ok, name: "九つ目" })).status).toBe(201);
  });
});

describe("優先度を直す", () => {
  it("K1423-API-006 直す：名前・色・印・理由の必須が変わり読み直しで同じ・送らない欄は変わらない・key と並びと既定は変わらない・既定の段（中）を理由の必須にすると 409 E-PRI-007・空の体と知らない欄は 422", async () => {
    const w = await fresh();
    const mid = await idOf(w, "mid");
    const r = await update(w, mid, { name: "普通", color_key: "teal", dir: "up" });
    expect(r.status).toBe(200);
    expect(await made(r)).toMatchObject({
      key: "mid",
      name: "普通",
      color_key: "teal",
      dir: "up",
      reason_required: false,
      is_default: true,
      position: 20,
    });
    const must = await update(w, mid, { reason_required: true });
    expect(must.status).toBe(409);
    expect(await code(must)).toBe("E-PRI-007");
    expect((await made(await update(w, await idOf(w, "low"), { reason_required: true }))).reason_required).toBe(true);
    expect(await made(await update(w, mid, { dir: "flat" }))).toMatchObject({
      name: "普通",
      color_key: "teal",
      dir: "flat",
    });
    const high = await idOf(w, "high");
    expect((await made(await update(w, high, { reason_required: false }))).reason_required).toBe(false);
    for (const body of [{}, { key: "x" }, { position: 1 }]) {
      expect((await update(w, mid, body)).status, JSON.stringify(body)).toBe(422);
    }
    expect((await list(w)).find((x) => x.id === mid)).toMatchObject({ name: "普通", key: "mid" });
  });
  it("K1423-API-007 直す：ほかの段と同じ名前は 409 E-PRI-001・自分と同じ名前の送り直しは通る", async () => {
    const w = await fresh();
    const low = await idOf(w, "low");
    const r = await update(w, low, { name: "高" });
    expect(r.status).toBe(409);
    expect(await code(r)).toBe("E-PRI-001");
    expect((await update(w, low, { name: "低", color_key: "sage" })).status).toBe(200);
  });
  it("K1423-API-008 無い・消した・別の会社の段は直す・消すとも 404 E-PAGE-001（欄・details なし）・uuid でない道は 422", async () => {
    const w = await fresh();
    const low = await idOf(w, "low");
    expect((await del(w, low)).status).toBe(200);
    const other = await idOf(B, "low");
    for (const id of [low, other, "00000000-0000-4000-8000-000000000000"]) {
      for (const r of [await update(w, id, { name: "どれ" }), await del(w, id)]) {
        expect(r.status, id).toBe(404);
        const b = await s.json(r);
        expect(b["code"]).toBe("E-PAGE-001");
        expect(isFlat(b)).toBe(true);
      }
    }
    expect((await update(w, "not-a-uuid", { name: "x" })).status).toBe(422);
    expect((await del(w, "not-a-uuid")).status).toBe(422);
  });
});

describe("優先度を並べる", () => {
  it("K1423-API-009 並べる：渡した順になり読み直しも同じ・並びは 10 刻み・既定の段はどこに置いてもよい", async () => {
    const w = await fresh();
    const [high, mid, low] = [await idOf(w, "high"), await idOf(w, "mid"), await idOf(w, "low")];
    const r = await order(w, [low, high, mid]);
    expect(r.status).toBe(200);
    const rows = await list(w);
    expect(rows.map((x) => x.id)).toEqual([low, high, mid]);
    expect(rows.map((x) => x.position)).toEqual([10, 20, 30]);
  });
  it("K1423-API-010 並びが今と合わない（足りない・余る・重なる・消した段・別の会社の段）は 409 E-PRI-004・何も変わらない／空・uuid でない要素は 422", async () => {
    const w = await fresh();
    const [high, mid, low] = [await idOf(w, "high"), await idOf(w, "mid"), await idOf(w, "low")];
    const before = (await list(w)).map((x) => x.id);
    const gone = await made(await create(w, { ...ok, name: "消す段" }));
    expect((await del(w, gone.id)).status).toBe(200);
    for (const ids of [
      [high, mid],
      [high, mid, low, low],
      [high, mid, low, gone.id],
      [high, mid, await idOf(B, "low")],
    ]) {
      const r = await order(w, ids);
      expect(r.status, ids.join()).toBe(409);
      expect(await code(r)).toBe("E-PRI-004");
    }
    expect((await list(w)).map((x) => x.id)).toEqual(before);
    for (const body of [{ priority_ids: [] }, { priority_ids: ["x"] }, {}]) {
      expect((await s.call(w.admin, "POST", "/ticket_priorities/order", body)).status).toBe(422);
    }
  });
});

describe("優先度を消す", () => {
  it("K1423-API-011 使っていない段は消せる：200 { id, moved: 0 }・読みから消え・並びが振り直る（先頭の高を消すと中 10・低 20）・既定の段（中）は 409 E-PRI-003 で消えない", async () => {
    const w = await fresh();
    const high = await idOf(w, "high");
    const r = await del(w, high);
    expect(r.status).toBe(200);
    expect((await s.json(r)).data).toEqual({ id: high, moved: 0 });
    expect((await list(w)).map((x) => [x.key, x.position])).toEqual([
      ["mid", 10],
      ["low", 20],
    ]);
    const r2 = await del(w, await idOf(w, "mid"), await idOf(w, "low"));
    expect(r2.status).toBe(409);
    expect(await code(r2)).toBe("E-PRI-003");
    expect((await list(w)).some((x) => x.key === "mid")).toBe(true);
  });
  it("K1423-API-012 使っている段に移す先が無い：409 E-PRI-005・detail.ticket_count は消していないチケットの数・消したチケットだけでも移す先が要る・何も変わらない", async () => {
    const w = await fresh();
    const low = await idOf(w, "low");
    await ticket(w, { priority: "low" });
    await ticket(w, { priority: "low" });
    await ticket(w, { priority: "low", deleted: true });
    const r = await del(w, low);
    expect(r.status).toBe(409);
    const b = await s.json(r);
    expect(b["code"]).toBe("E-PRI-005");
    expect(b["detail"]).toEqual({ ticket_count: 2 });
    expect((await list(w)).some((x) => x.id === low)).toBe(true);
    const w2 = await fresh();
    await ticket(w2, { priority: "low", deleted: true });
    const r2 = await del(w2, await idOf(w2, "low"));
    expect(r2.status).toBe(409);
    expect((await s.json(r2))["detail"]).toEqual({ ticket_count: 0 });
  });
  it("K1423-API-013 移す先へ移して消す：200 { id, moved: 消していないチケットの数 }・消したチケットも移る・理由が必須でない先なら理由は空（理由の在ったチケットも空になる）・消した段は読みから消える", async () => {
    const w = await fresh();
    const [low, mid] = [await idOf(w, "low"), await idOf(w, "mid")];
    const a = await ticket(w, { priority: "low" });
    const withReason = await ticket(w, { priority: "low", reason: "前の理由" });
    const b = await ticket(w, { priority: "low", deleted: true });
    const keep = await ticket(w, { priority: "high", reason: "先方の締め" });
    const r = await del(w, low, mid);
    expect(r.status).toBe(200);
    expect((await s.json(r)).data).toEqual({ id: low, moved: 2 });
    expect(await prioOf(a)).toEqual({ priority: "mid", priority_reason: null });
    expect(await prioOf(withReason)).toEqual({ priority: "mid", priority_reason: null });
    expect((await prioOf(b)).priority).toBe("mid");
    expect(await prioOf(keep)).toEqual({ priority: "high", priority_reason: "先方の締め" });
    expect((await list(w)).map((x) => x.key)).toEqual(["high", "mid"]);
  });
  it("K1423-API-014 理由が必須の段へ移す：理由が空のチケットに「「低」を消したため移した」が入る・もともと理由の在るチケットは理由のまま", async () => {
    const w = await fresh();
    const [low, high] = [await idOf(w, "low"), await idOf(w, "high")];
    const a = await ticket(w, { priority: "low" });
    await s.f.admin.query("update ticket_priorities set reason_required = true where id = $1", [low]);
    const c = await ticket(w, { priority: "low", reason: "前からの理由" });
    expect((await del(w, low, high)).status).toBe(200);
    expect(await prioOf(a)).toEqual({ priority: "high", priority_reason: "「低」を消したため移した" });
    expect(await prioOf(c)).toEqual({ priority: "high", priority_reason: "前からの理由" });
  });
  it("K1423-API-015 移したチケットのやり取り：消していないチケットに 1 枚 1 行（kind change・author は操作した人・「優先度を 低 → 中 に変えた（「低」を消したため）」・changes に from 低・to 中・from_key low・to_key mid）・消したチケットには書かない・移したチケット（消したチケットも）の updated_by は操作した人で updated_at は消す前より後・受け箱の知らせは増えない", async () => {
    const w = await fresh();
    const [low, mid] = [await idOf(w, "low"), await idOf(w, "mid")];
    const a = await ticket(w, { priority: "low" });
    const gone = await ticket(w, { priority: "low", deleted: true });
    const stamp = async () =>
      (
        await s.f.admin.query<{ id: string; updated_by: string | null; at: string }>(
          "select id, updated_by, updated_at::text at from tickets where id = any($1::uuid[]) order by id",
          [[a, gone]],
        )
      ).rows;
    const before = await stamp();
    const n0 = await s.n("select count(*) n from notifications where tenant_id = $1", [w.tenantId]);
    expect((await del(w, low, mid)).status).toBe(200);
    expect((await stamp()).map((t) => t.updated_by)).toEqual([w.admin.id, w.admin.id]);
    expect(
      await s.n(
        "select count(*) n from tickets t join unnest($1::uuid[], $2::timestamptz[]) b(id, at) on b.id = t.id where t.updated_at > b.at",
        [before.map((t) => t.id), before.map((t) => t.at)],
      ),
    ).toBe(2);
    const lines = (
      await s.f.admin.query<{
        ticket_id: string;
        kind: string;
        body: string;
        changes: unknown;
        author_member_id: string;
      }>(
        "select ticket_id, kind, body, changes, author_member_id from ticket_messages where tenant_id = $1 and kind = 'change'",
        [w.tenantId],
      )
    ).rows;
    expect(lines.map((l) => l.ticket_id)).toEqual([a]);
    expect(lines[0]!.body).toContain("優先度を 低 → 中 に変えた（「低」を消したため）");
    expect(lines[0]!.changes).toEqual([{ field: "priority", from: "低", to: "中", from_key: "low", to_key: "mid" }]);
    expect(lines[0]!.author_member_id).toBe(w.admin.id);
    expect(lines.some((l) => l.ticket_id === gone)).toBe(false);
    expect(await s.n("select count(*) n from notifications where tenant_id = $1", [w.tenantId])).toBe(n0);
  });
  it("K1423-API-016 移す先が使えない（自分・消した段・別の会社の段・無い段）は 409 E-PRI-006・何も変わらない・使っていない段に使えない move_to を付けても 409 E-PRI-006（送った値は確かめる）・uuid でない move_to は 422", async () => {
    const w = await fresh();
    const low = await idOf(w, "low");
    const t = await ticket(w, { priority: "low" });
    const gone = await made(await create(w, { ...ok, name: "消した先" }));
    expect((await del(w, gone.id)).status).toBe(200);
    for (const to of [low, gone.id, await idOf(B, "mid"), "00000000-0000-4000-8000-000000000000"]) {
      const r = await del(w, low, to);
      expect(r.status, to).toBe(409);
      expect(await code(r)).toBe("E-PRI-006");
    }
    expect((await del(w, low, "x")).status).toBe(422);
    expect((await prioOf(t)).priority).toBe("low");
    expect((await list(w)).some((x) => x.id === low)).toBe(true);
    const high = await idOf(w, "high");
    const unused = await del(w, high, gone.id);
    expect(unused.status).toBe(409);
    expect(await code(unused)).toBe("E-PRI-006");
    expect((await list(w)).some((x) => x.id === high)).toBe(true);
  });
});

describe("守りと失敗", () => {
  it("K1423-API-017 権限が無い人（チケットは書ける）は 4 つとも 403・何も変わらない／ログインなしは 401", async () => {
    const w = await fresh();
    const low = await idOf(w, "low");
    const before = JSON.stringify(await list(w));
    const rs = [
      await create(w, ok, w.member),
      await update(w, low, { name: "勝手" }, w.member),
      await order(w, [low], w.member),
      await del(w, low, undefined, w.member),
    ];
    expect(rs.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    expect(JSON.stringify(await list(w))).toBe(before);
    expect((await s.call(null, "POST", "/ticket_priorities", ok)).status).toBe(401);
  });
  it("K1423-API-018 1 分あたりの上限（30/分/人）を超えた書きは 429・retry_after_sec が数", async () => {
    const w = await fresh();
    let last: Response | null = null;
    for (let i = 0; i < 40; i += 1) {
      last = await update(w, await idOf(w, "low"), { color_key: i % 2 ? "teal" : "sage" });
      if (last.status === 429) break;
    }
    expect(last!.status).toBe(429);
    expect(typeof (await s.json(last!))["retry_after_sec"]).toBe("number");
  });
  it("K1423-API-019 証跡：書くたびに 1 行（ticket_priority.create・.update・.reorder・.delete・会社・操作した人・C2）・消すの payload に移した数と移す先・失敗した書きには残らない", async () => {
    const w = await fresh();
    const d = await made(await create(w, ok));
    await update(w, d.id, { name: "最優先 2" });
    await order(w, (await list(w)).map((x) => x.id).reverse());
    await ticket(w, { priority: d.key });
    const mid = await idOf(w, "mid");
    await del(w, d.id, mid);
    await create(w, { ...ok, name: "高" });
    const rows = (
      await s.f.admin.query<{
        action: string;
        actor_member_id: string;
        choke_point_id: string;
        payload: Record<string, unknown>;
      }>(
        "select action, actor_member_id, choke_point_id, payload from audit_events where tenant_id = $1 and action like 'ticket_priority.%' order by occurred_at, id",
        [w.tenantId],
      )
    ).rows;
    expect(rows.map((r) => r.action)).toEqual([
      "ticket_priority.create",
      "ticket_priority.update",
      "ticket_priority.reorder",
      "ticket_priority.delete",
    ]);
    expect(rows.every((r) => r.actor_member_id === w.admin.id && r.choke_point_id === "C2")).toBe(true);
    expect(rows[3]!.payload).toMatchObject({ moved: 1, move_to: mid });
  });
  it("K1423-API-020 失敗（手順 1）：段の行を書く所で DB が落ちる → 足す・並べるとも 503 E-PAGE-003・段も証跡も増えない・並びは前のまま", async () => {
    const w = await fresh();
    const a0 = await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]);
    const before = (await list(w)).map((x) => [x.id, x.position]);
    const fix = await s.breakWrites("ticket_priorities");
    try {
      const r = await create(w, ok);
      expect(r.status).toBe(503);
      expect(await code(r)).toBe("E-PAGE-003");
      const ro = await order(w, before.map((x) => x[0] as string).reverse());
      expect(ro.status, "並べる").toBe(503);
      expect(await code(ro)).toBe("E-PAGE-003");
    } finally {
      await fix();
    }
    expect((await list(w)).map((x) => [x.id, x.position])).toEqual(before);
    expect(await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId])).toBe(a0);
  });
  it("K1423-API-021 失敗（手順 2・3）：チケットを移す所・変更の行を書く所で DB が落ちる → 503 E-PAGE-003・チケットは元の段・段も消えない・変更の行も証跡も増えない", async () => {
    for (const table of ["tickets", "ticket_messages"]) {
      const w = await fresh();
      const [low, mid] = [await idOf(w, "low"), await idOf(w, "mid")];
      const t = await ticket(w, { priority: "low" });
      const a0 = await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]);
      const fix = await s.breakWrites(table);
      try {
        const r = await del(w, low, mid);
        expect(r.status, table).toBe(503);
        expect(await code(r)).toBe("E-PAGE-003");
      } finally {
        await fix();
      }
      expect((await prioOf(t)).priority, table).toBe("low");
      expect((await list(w)).some((x) => x.id === low)).toBe(true);
      expect(await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]), table).toBe(a0);
      expect(
        await s.n("select count(*) n from ticket_messages where tenant_id = $1 and kind = 'change'", [w.tenantId]),
      ).toBe(0);
    }
  });
  it("K1423-API-022 失敗（手順 4）：証跡を書く所で DB が落ちる → 503 E-PAGE-003・段の行は前のまま（名前・色が戻る）", async () => {
    const w = await fresh();
    const low = await idOf(w, "low");
    const fix = await s.breakWrites("audit_events");
    try {
      const r = await update(w, low, { name: "証跡で落ちる", color_key: "plum" });
      expect(r.status).toBe(503);
    } finally {
      await fix();
    }
    expect(
      await s.n("select count(*) n from ticket_priorities where id = $1 and name = '低' and color_key = 'gray'", [low]),
    ).toBe(1);
  });
  it("K1423-API-023 同時に足す：段が 7 の会社で違う名前を 2 つ同時に足すと 201 と 409 E-PRI-002 が 1 つずつで段は 8・同じ名前を 2 つ同時に足すと 201 と 409 E-PRI-001 が 1 つずつ（503 は無い）・その名前の段は 1 つ", async () => {
    const w = await fresh();
    for (let i = 0; i < 4; i += 1) expect((await create(w, { ...ok, name: `段${i}` })).status).toBe(201);
    const pair = await Promise.all([create(w, { ...ok, name: "同時 1" }), create(w, { ...ok, name: "同時 2" })]);
    expect(pair.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await code(pair.find((r) => r.status === 409)!)).toBe("E-PRI-002");
    expect((await list(w)).length).toBe(8);
    const v = await fresh();
    const same = await Promise.all([create(v, { ...ok, name: "同じ名前" }), create(v, { ...ok, name: "同じ名前" })]);
    expect(same.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await code(same.find((r) => r.status === 409)!)).toBe("E-PRI-001");
    expect((await list(v)).filter((x) => x.name === "同じ名前").length).toBe(1);
  });
  it("K1423-DB-001 関数は edit の権限が無い人には { error: forbidden } で何も書かない・持つ人は書ける", async () => {
    const w = await fresh();
    const call = (p: typeof w.member) =>
      withTenant(
        s.f.pool,
        ctxOf(w, p),
        async (c) =>
          (await c.query("select app.ticket_priority_create($1, $2, $3, $4) r", ["関数で足す", "teal", "up", false]))
            .rows[0]!.r as { error?: string },
      );
    expect(await call(w.member)).toMatchObject({ error: "forbidden" });
    expect((await list(w)).length).toBe(3);
    expect((await call(w.admin)).error).toBeUndefined();
    expect((await list(w)).length).toBe(4);
  });

  it("K1423-DB-002 消す × 同じ段でチケットを書く（同時）：消す取引が終わる前に同じ段の key でチケットを書く取引はロックを待ち、消した後は 23503 で断られる・消した段の key の消していないチケットは 0", async () => {
    const w = await fresh();
    const low = await idOf(w, "low");
    const mid = await idOf(w, "mid");
    await ticket(w, { priority: "low" });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let deleted!: () => void;
    const didDelete = new Promise<void>((r) => (deleted = r));
    const a = withTenant(s.f.pool, ctxOf(w), async (c) => {
      const r = (await c.query("select app.ticket_priority_delete($1, $2) r", [low, mid])).rows[0]!.r as {
        data?: { moved: number };
      };
      deleted();
      await gate;
      return r;
    });
    await didDelete;
    const b = ticket(w, { priority: "low" }).then(
      () => "inserted",
      (e: { code?: string }) => e.code,
    );
    try {
      await vi.waitFor(
        async () => {
          const n = await s.n(
            "select count(*) as n from pg_stat_activity where wait_event_type = 'Lock' and query ilike $1",
            ["%insert into tickets%"],
          );
          expect(n, "チケットを書く取引が段の行のロックを待つ").toBeGreaterThan(0);
        },
        { timeout: 10_000, interval: 25 },
      );
    } finally {
      release();
    }
    expect((await a).data?.moved).toBe(1);
    expect(await b).toBe("23503");
    expect(
      await s.n("select count(*) as n from tickets where tenant_id = $1 and priority = 'low' and deleted_at is null", [
        w.tenantId,
      ]),
    ).toBe(0);
  });
});
