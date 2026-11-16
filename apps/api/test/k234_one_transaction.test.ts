// K-234「速さ：1 要求を 1 トランザクションに」の単体の試験（口・本物の DB・偽の画面のログイン）。
//   行 ID（K234-API-…）は 11_tickets/K-234.md の表と 1 対 1。
//   数は、試験の土台のアプリの接続（f.pool）が流した問い合わせ・begin の数・使った接続の数・同時に借りていた接続の最大を数える。
//   ログインの解決は偽（DB を引かない）なので、ここの数は解決の分（K-233）を含まない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { ticketHooks } from "../src/hooks/tickets.js";
import { delegateHooks } from "../src/hooks/delegate.js";
import { approveHooks } from "../src/hooks/approve-complete.js";
import type { Hook } from "../src/contract/deps.js";
import { makeFixture, type Fixture, type Person } from "./features/fixture.js";

let f: Fixture;
let T: { tenantId: string; rootScope: string };
let O: { tenantId: string; rootScope: string };
let writer: Person;
let mate: Person;
let outsider: Person;
let ticketId: string;
let otherTicketId: string;

// ---------------------------------------------------------------- 数える（接続を取る所と返す所を包む）
interface Hit {
  sql: string;
  client: object;
}
const hits: Hit[] = [];
let out = 0;
let peak = 0;
function tap(pool: pg.Pool): void {
  const orig = pool.connect.bind(pool) as unknown as (cb?: unknown) => unknown;
  const wrap = (cl: pg.PoolClient): pg.PoolClient => {
    out += 1;
    peak = Math.max(peak, out);
    const c = cl as pg.PoolClient & { __k234?: boolean; __rel?: pg.PoolClient["release"] };
    if (!c.__k234) {
      const q = c.query.bind(c) as (...a: unknown[]) => unknown;
      (c as unknown as { query: (...a: unknown[]) => unknown }).query = (...a: unknown[]) => {
        const t = a[0];
        hits.push({ sql: typeof t === "string" ? t : String((t as { text?: string } | null)?.text ?? ""), client: c });
        return q(...a);
      };
      c.__k234 = true;
    }
    const rel = c.release;
    c.release = ((err?: Error | boolean) => {
      out -= 1;
      c.release = rel;
      return rel.call(c, err);
    }) as pg.PoolClient["release"];
    return cl;
  };
  (
    pool as unknown as { connect: (cb?: (e: Error | undefined, c?: pg.PoolClient, d?: unknown) => void) => unknown }
  ).connect = (cb) =>
    cb
      ? orig((e: Error | undefined, c?: pg.PoolClient) =>
          cb(e, c ? wrap(c) : c, (r?: unknown) => c?.release(r as Error | undefined)),
        )
      : (orig() as Promise<pg.PoolClient>).then(wrap);
}
interface Measure {
  res: Response;
  sql: string[];
  begins: number;
  clients: number;
  peak: number;
}
async function measure(path: string, who: Person): Promise<Measure> {
  hits.length = 0;
  peak = out;
  const res = await f.req("GET", path, { headers: who.auth });
  const sql = hits.map((h) => h.sql);
  return {
    res,
    sql,
    begins: sql.filter((s) => /^\s*begin\b/i.test(s)).length,
    clients: new Set(hits.map((h) => h.client)).size,
    peak,
  };
}
const checkedOut = () => f.pool.totalCount - f.pool.idleCount;
const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

async function newTicket(who: Person, scope: string, assignee: Person): Promise<string> {
  const kinds = (
    (await (await f.req("GET", "/ticket_kinds", { headers: who.auth })).json()) as {
      data: { id: string; name: string }[];
    }
  ).data;
  const r = await f.req("POST", "/tickets", {
    headers: { ...who.auth, "idempotency-key": crypto.randomUUID() },
    body: {
      scope_id: scope,
      kind_id: kinds.find((k) => k.name === "タスク")!.id,
      title: "1 つの取引で読む",
      assignee_member_id: assignee.id,
      due_on: jst(3),
      sections: { purpose: "数える", done: "数えた", todo: "- 数える" },
    },
  });
  expect(r.status, await r.clone().text()).toBe(201);
  return ((await r.json()) as { data: { id: string } }).data.id;
}

beforeAll(async () => {
  f = await makeFixture([ticketHooks, delegateHooks, approveHooks]);
  f.limits["createTicket"] = 10_000;
  T = await f.company("K234 の会社", "EG");
  O = await f.company("K234 の別の会社", "OT");
  writer = await f.person(T.tenantId, T.rootScope, { name: "書く人", ticketAbility: "edit" });
  mate = await f.person(T.tenantId, T.rootScope, { name: "担当の人", ticketAbility: "edit" });
  outsider = await f.person(O.tenantId, O.rootScope, { name: "別の会社の人", ticketAbility: "edit" });
  ticketId = await newTicket(writer, T.rootScope, mate);
  otherTicketId = await newTicket(outsider, O.rootScope, outsider);
  tap(f.pool);
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("K-234 読む口は 1 要求 1 トランザクション（数）", () => {
  it("K234-API-001 GET /scopes：200・begin 1・接続 1・文 6 以下", async () => {
    const m = await measure("/scopes", writer);
    expect(m.res.status, await m.res.clone().text()).toBe(200);
    expect(m.begins, m.sql.join("\n")).toBe(1);
    expect(m.clients).toBe(1);
    expect(m.sql.length, m.sql.join("\n")).toBeLessThanOrEqual(6);
  });

  it("K234-API-002 GET /ticket_kinds：200・begin 1・接続 1・文 6 以下", async () => {
    const m = await measure("/ticket_kinds", writer);
    expect(m.res.status).toBe(200);
    expect(m.begins, m.sql.join("\n")).toBe(1);
    expect(m.clients).toBe(1);
    expect(m.sql.length, m.sql.join("\n")).toBeLessThanOrEqual(6);
  });

  it("K234-API-003 GET /members?limit=200：200・begin 1・接続 1・文 5 以下", async () => {
    const m = await measure("/members?limit=200", writer);
    expect(m.res.status).toBe(200);
    expect(m.begins, m.sql.join("\n")).toBe(1);
    expect(m.clients).toBe(1);
    expect(m.sql.length, m.sql.join("\n")).toBeLessThanOrEqual(5);
  });

  it("K234-API-004 GET /tickets/:id：200・題名と区画と can.delegate が今のまま・begin 1・接続 1・文 16 以下", async () => {
    const m = await measure(`/tickets/${ticketId}`, writer);
    expect(m.res.status, await m.res.clone().text()).toBe(200);
    const d = ((await m.res.json()) as { data: Record<string, unknown> }).data;
    expect(d["ticket"]).toMatchObject({ id: ticketId, title: "1 つの取引で読む" });
    expect((d["sections"] as { key: string }[]).map((s) => s.key)).toEqual(["purpose", "done", "todo"]);
    expect(d["stage"]).toMatchObject({ key: "todo" });
    expect((d["can"] as Record<string, unknown>)["delegate"]).toBe(true);
    expect(m.begins, m.sql.join("\n")).toBe(1);
    expect(m.clients).toBe(1);
    expect(m.sql.length, m.sql.join("\n")).toBeLessThanOrEqual(16);
  });

  it("K234-API-005 GET /approvals/queue：200・begin 1・接続 1・文 9 以下", async () => {
    const m = await measure("/approvals/queue", mate);
    expect(m.res.status, await m.res.clone().text()).toBe(200);
    expect(m.begins, m.sql.join("\n")).toBe(1);
    expect(m.clients).toBe(1);
    expect(m.sql.length, m.sql.join("\n")).toBeLessThanOrEqual(9);
  });

  it("K234-API-006 GET /tickets/:id/runs：200・begin 1・接続 1・文 6 以下", async () => {
    const m = await measure(`/tickets/${ticketId}/runs`, writer);
    expect(m.res.status, await m.res.clone().text()).toBe(200);
    expect(m.begins, m.sql.join("\n")).toBe(1);
    expect(m.clients).toBe(1);
    expect(m.sql.length, m.sql.join("\n")).toBeLessThanOrEqual(6);
  });

  it("K234-API-007 詳細 1 本の間に同時に借りる接続は 1 つ（G-16）", async () => {
    const m = await measure(`/tickets/${ticketId}`, writer);
    expect(m.res.status).toBe(200);
    expect(m.peak).toBe(1);
  });
});

describe("K-234 振る舞いは今のまま", () => {
  it("K234-API-008 書く口（POST /tickets）は 201・作ったチケットを別の GET で読める", async () => {
    const id = await newTicket(writer, T.rootScope, mate);
    const r = await f.req("GET", `/tickets/${id}`, { headers: writer.auth });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { data: { ticket: { id: string } } }).data.ticket.id).toBe(id);
  });

  it("K234-API-009 別の会社のチケットの id：404・本体を読む文が流れない・接続は戻る", async () => {
    const m = await measure(`/tickets/${otherTicketId}`, writer);
    expect(m.res.status).toBe(404);
    expect(m.sql.filter((s) => /ticket_sections|ticket_band/.test(s)).length, m.sql.join("\n")).toBe(0);
    expect(checkedOut()).toBe(0);
  });

  it("K234-API-010 会社から抜けた人：GET /scopes も GET /tickets/:id も 403・接続は戻る", async () => {
    const gone = await f.person(T.tenantId, T.rootScope, { name: "抜けた人", ticketAbility: "edit" });
    await f.admin.query("update members set deleted_at = now() where id = $1", [gone.id]);
    expect((await f.req("GET", "/scopes", { headers: gone.auth })).status).toBe(403);
    expect((await f.req("GET", `/tickets/${ticketId}`, { headers: gone.auth })).status).toBe(403);
    expect(checkedOut()).toBe(0);
  });

  it("K234-API-011 同意し直しの印が立った人の GET /scopes：403・E-AUTH-010・接続は戻る", async () => {
    const r = await f.req("GET", "/scopes", { headers: f.pending(writer) });
    expect(r.status).toBe(403);
    expect(((await r.json()) as { code: string }).code).toBe("E-AUTH-010");
    expect(checkedOut()).toBe(0);
  });

  it("K234-API-012 読む口の中の問い合わせが例外：答えの番号は今と同じ 500・接続は戻り、次の GET /scopes は 200", async () => {
    const keep: Hook | undefined = f.hooks["listTicketKinds"];
    f.hooks["listTicketKinds"] = {
      before: async (a) => withTenant(f.pool, a.ctx, async (c) => (await c.query("select 1 / 0 as v")).rows[0]),
    };
    try {
      const r = await f.req("GET", "/ticket_kinds", { headers: writer.auth });
      expect(r.status).toBe(500);
    } finally {
      if (keep) f.hooks["listTicketKinds"] = keep;
      else delete f.hooks["listTicketKinds"];
    }
    expect(checkedOut()).toBe(0);
    const m = await measure("/scopes", writer);
    expect(m.res.status).toBe(200);
    expect(m.begins).toBe(1);
  });

  it("K234-API-013 同じ人が GET /tickets/:id を 5 本同時：5 本とも 200・同じ題名・終わった後に借りたままの接続は 0", async () => {
    const rs = await Promise.all(
      Array.from({ length: 5 }, () => f.req("GET", `/tickets/${ticketId}`, { headers: writer.auth })),
    );
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const titles = await Promise.all(
      rs.map(async (r) => ((await r.json()) as { data: { ticket: { title: string } } }).data.ticket.title),
    );
    expect(new Set(titles)).toEqual(new Set(["1 つの取引で読む"]));
    expect(checkedOut()).toBe(0);
  });
});
