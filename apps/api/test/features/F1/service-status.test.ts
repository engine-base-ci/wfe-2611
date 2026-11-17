// K-307「いまの様子（誰でも読める稼働状況の口）」の単体の試験（契約の口 getServiceStatus・本物の DB）。
// テストの名前の頭の行 ID（K307-API-…・K307-DB-…）は 11_tickets/K-307.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。間違っていると思ったら、作る人に戻す。
//
// 組み立ては本番と同じ bootApi。障害とお知らせは運営の画面（F12）がまだ無いので、運営のテナントの表に直に入れる。
// 共用の試験の DB なので、ほかの試験の行が混ざってもよいように、この回の題（RUN）が付いた行だけを見る。終わったら消した印を付ける（G-10）。
//
// 試験が決める口の形（K-307 が作る）:
//   GET /api/v1/auth/service-status・誰でも（ログインしていなくてよい）・10 回／分／IP
//   200 { data: { incidents: [{ state, title, started_at }], maintenance: { title, from, to, ongoing } | null } }（型 PublicServiceStatus）
//     incidents   … 直っていない障害（state が resolved でない・resolved_at が空・消していない）のうち、
//                   公開したお知らせ（notices.state = published・全部向け・消していない）に結んだものだけ。title はそのお知らせの題
//     maintenance … 公開した全部向けのお知らせのうち、終わっていないメンテナンス（maintenance_to > now()）。
//                   いま中のもの（maintenance_from <= now()）を先に、無ければいちばん早く始まるもの。ongoing は DB の now() で決める
//   どのワークスペースのことも出さない（ワークスペース向け・プラン向けのお知らせは出さない。本文・メモ・id は返さない）
//   DB の関数 app.public_service_status() returns jsonb（security definer）。障害とお知らせの表の行の守り（運営だけ）は変えない
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "@kaname/db/migrate";
import type { Config } from "@kaname/config";
import type { MailLike } from "@kaname/notify";
import { bootApi, type BootOptions } from "../../../src/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..", "..");
const DB_PKG = join(ROOT, "packages", "db");
const ADMIN = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
const OPS_EMAIL = "ops-k307@example.com";
const RUN = `k307-${Date.now().toString(36)}`;
const STATUS = "/api/v1/auth/service-status";

type Seams = BootOptions & { mail: MailLike; outboundFetch: typeof fetch };
const fakeMail: MailLike = { send: async () => ({ error: null }) };
const fakeFetch: typeof fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`K-307 は外に出ない: ${url}`);
};
const config = {
  env: "test",
  databaseUrl: APP_URL,
  authDatabaseUrl: AUTH_URL,
  authSecret: "test-secret-0123456789-abcdefghijklmnop",
  baseUrl: "http://127.0.0.1:3001",
  webBaseUrl: "http://127.0.0.1:3123",
  webOrigins: [],
  storage: {
    endpoint: "http://127.0.0.1:9000",
    region: "ap-northeast-1",
    bucket: "kaname-dev",
    accessKeyId: "minioadmin",
    secretAccessKey: "minioadmin",
    forcePathStyle: true,
  },
  secretsMasterKey: Buffer.alloc(32, 7).toString("base64"),
  resendApiKey: null,
  mailFrom: "Kaname <noreply@example.com>",
  opsEmail: OPS_EMAIL,
  mailReplyTo: OPS_EMAIL,
  operator: { service: "Kaname", company: "試験", representative: "試験", email: OPS_EMAIL, phone: "", address: null },
  mailSuppressPrefix: "",
  bridgeReleaseBase: "",
  bridgeReleaseDir: "",
  infisical: null,
  listenDatabaseUrl: null,
  port: 0,
} as Config;

let app: Awaited<ReturnType<typeof bootApi>>;
let admin: pg.Pool;
let appRole: pg.Pool;
let ipSeq = 0;
const nextIp = () => `198.18.7.${(ipSeq = (ipSeq % 250) + 1)}`;
const get = (query = "", o: { ip?: string; headers?: Record<string, string> } = {}) =>
  app.app.request(`http://localhost${STATUS}${query}`, {
    headers: { "x-forwarded-for": o.ip ?? nextIp(), ...(o.headers ?? {}) },
  });
interface Incident {
  state: string;
  title: string;
  started_at: string;
}
interface Maintenance {
  title: string;
  from: string;
  to: string;
  ongoing: boolean;
}
interface Status {
  incidents: Incident[];
  maintenance: Maintenance | null;
}
const status = async (): Promise<{ raw: string; d: Status }> => {
  const r = await get();
  const raw = await r.text();
  expect(r.status, raw).toBe(200);
  return { raw, d: (JSON.parse(raw) as { data: Status }).data };
};
const mine = (d: Status) => d.incidents.filter((i) => i.title.startsWith(RUN));
const title = (tag: string) => `${RUN} ${tag}`;

interface NoticeOpt {
  state?: "draft" | "scheduled" | "published";
  kind?: string;
  from?: string; // SQL の式
  to?: string;
  targetTenant?: string | null;
  targetPlans?: boolean;
}
const notice = async (tag: string, o: NoticeOpt = {}) =>
  (
    await admin.query<{ id: string }>(
      `insert into notices (kind_id, title, body, state, maintenance_from, maintenance_to, target_tenant_id, target_plan_ids, placements)
       values ($1, $2, $3, $4, ${o.from ?? "null"}, ${o.to ?? "null"}, $5, ${o.targetPlans ? "array[gen_random_uuid()]" : "null"}, '{list,banner}')
       returning id`,
      [o.kind ?? "incident", title(tag), `${RUN} 運営だけの本文`, o.state ?? "published", o.targetTenant ?? null],
    )
  ).rows[0]!.id;
const incident = async (noticeId: string | null, o: { state?: string; resolved?: boolean; deleted?: boolean } = {}) =>
  (
    await admin.query<{ id: string }>(
      `insert into status_incidents (notice_id, state, started_at, resolved_at, note, body, deleted_at)
       values ($1, $2, now() - interval '10 minutes', ${o.resolved ? "now()" : "null"}, $3, $4, ${o.deleted ? "now()" : "null"}) returning id`,
      [noticeId, o.state ?? "investigating", `${RUN} 運営のメモ`, `${RUN} 運営の本文`],
    )
  ).rows[0]!.id;

beforeAll(async () => {
  await migrate(ADMIN, DB_PKG);
  admin = new pg.Pool({ connectionString: ADMIN, max: 3 });
  appRole = new pg.Pool({ connectionString: APP_URL, max: 1 });
  const seams: Seams = { bucketExists: async () => true, mail: fakeMail, outboundFetch: fakeFetch };
  app = await bootApi(config, seams);
}, 60_000);

afterAll(async () => {
  await admin?.query("update status_incidents set deleted_at = now() where note like $1 and deleted_at is null", [
    `${RUN}%`,
  ]);
  await admin?.query("update notices set deleted_at = now() where title like $1 and deleted_at is null", [`${RUN}%`]);
  await app?.close();
  await appRole?.end();
  await admin?.end();
});

describe("K-307 いまの様子：答えの形", () => {
  it("K307-API-001 ログインしていない人が読む：200。data は incidents（配列）と maintenance（null か 1 つ）の 2 つだけ", async () => {
    const { d } = await status();
    expect(Object.keys(d).sort()).toEqual(["incidents", "maintenance"]);
    expect(Array.isArray(d.incidents)).toBe(true);
    expect(d.maintenance === null || typeof d.maintenance === "object").toBe(true);
  });

  it("K307-API-002 直っていない障害を公開のお知らせに結んだ：incidents に state・title（お知らせの題）・started_at の 3 つだけで出る", async () => {
    await incident(await notice("障害A"), { state: "identified" });
    const { d } = await status();
    const got = mine(d).filter((i) => i.title === title("障害A"));
    expect(got).toHaveLength(1);
    expect(Object.keys(got[0]!).sort()).toEqual(["started_at", "state", "title"]);
    expect(got[0]!.state).toBe("identified");
    expect(Number.isNaN(Date.parse(got[0]!.started_at))).toBe(false);
  });

  it("K307-API-003 直った障害（state resolved・resolved_at あり）は出ない", async () => {
    await incident(await notice("直った1"), { state: "resolved" });
    await incident(await notice("直った2"), { resolved: true });
    const t = mine((await status()).d).map((i) => i.title);
    expect(t).not.toContain(title("直った1"));
    expect(t).not.toContain(title("直った2"));
  });

  it("K307-API-004 公開していない（下書き・予約）お知らせに結んだ障害・お知らせに結んでいない障害は出ない（運営が文を書くまで出さない）", async () => {
    await incident(await notice("下書き", { state: "draft" }));
    await incident(await notice("予約", { state: "scheduled" }));
    await incident(null);
    const t = mine((await status()).d).map((i) => i.title);
    expect(t).not.toContain(title("下書き"));
    expect(t).not.toContain(title("予約"));
  });

  it("K307-API-005 消した障害・消したお知らせに結んだ障害は出ない", async () => {
    await incident(await notice("消した障害"), { deleted: true });
    const n = await notice("消したお知らせ");
    await incident(n);
    await admin.query("update notices set deleted_at = now() where id = $1", [n]);
    const t = mine((await status()).d).map((i) => i.title);
    expect(t).not.toContain(title("消した障害"));
    expect(t).not.toContain(title("消したお知らせ"));
  });

  it("K307-API-006 ワークスペース向け・プラン向けのお知らせに結んだ障害とメンテナンスは出ない（どのワークスペースのことも出さない）", async () => {
    const tenant = (await admin.query<{ id: string }>("select id from tenants where id <> app.ops_tenant_id() limit 1"))
      .rows[0]!.id;
    await incident(await notice("会社向け", { targetTenant: tenant }));
    await incident(await notice("プラン向け", { targetPlans: true }));
    await notice("会社向けメンテ", {
      kind: "maintenance",
      targetTenant: tenant,
      from: "now() - interval '1 minute'",
      to: "now() + interval '30 seconds'",
    });
    const { d, raw } = await status();
    expect(mine(d).map((i) => i.title)).not.toEqual(expect.arrayContaining([title("会社向け")]));
    expect(raw).not.toContain(title("プラン向け"));
    expect(raw).not.toContain(title("会社向けメンテ"));
    expect(raw).not.toContain(tenant);
  });

  it("K307-API-007 答えに運営の本文・メモ・お知らせや障害の id・テナントの id を出さない", async () => {
    const n = await notice("漏れ");
    const i = await incident(n);
    const ops = (await admin.query<{ id: string }>("select app.ops_tenant_id() as id")).rows[0]!.id;
    const { raw } = await status();
    for (const s of [`${RUN} 運営だけの本文`, `${RUN} 運営のメモ`, `${RUN} 運営の本文`, n, i, ops])
      expect(raw).not.toContain(s);
  });
});

describe("K-307 いまの様子：メンテナンスの時間", () => {
  it("K307-API-008 いまメンテナンス中（from が過去・to が未来）：maintenance に title・from・to と ongoing true", async () => {
    await notice("メンテ中", {
      kind: "maintenance",
      from: "now() - interval '5 minutes'",
      to: "now() + interval '1 minute'",
    });
    const m = (await status()).d.maintenance;
    expect(m?.title).toBe(title("メンテ中"));
    expect(m?.ongoing).toBe(true);
    expect(Object.keys(m!).sort()).toEqual(["from", "ongoing", "title", "to"]);
    await admin.query("update notices set deleted_at = now() where title = $1", [title("メンテ中")]);
  });

  it("K307-API-009 これからのメンテナンス（from が未来）：maintenance に出て ongoing false（ログインの前でもメンテの予定は読める・D-128.110）", async () => {
    await notice("メンテ予定", {
      kind: "maintenance",
      from: "now() + interval '1 minute'",
      to: "now() + interval '2 hours'",
    });
    const m = (await status()).d.maintenance;
    expect(m?.title).toBe(title("メンテ予定"));
    expect(m?.ongoing).toBe(false);
    await admin.query("update notices set deleted_at = now() where title = $1", [title("メンテ予定")]);
  });

  it("K307-API-010 終わったメンテナンス（to がちょうど今・過去）は出ない。始まる時刻ちょうど（from = now()）は ongoing true（DB の now() で比べる）", async () => {
    await notice("メンテ済", {
      kind: "maintenance",
      from: "now() - interval '2 hours'",
      to: "now() - interval '1 second'",
    });
    expect((await status()).d.maintenance?.title).not.toBe(title("メンテ済"));
    const id = await notice("メンテ境目", {
      kind: "maintenance",
      from: "now() + interval '1 hour'",
      to: "now() + interval '2 hours'",
    });
    await admin.query("update notices set maintenance_from = now() where id = $1", [id]);
    const m = (await status()).d.maintenance;
    expect(m?.title).toBe(title("メンテ境目"));
    expect(m?.ongoing).toBe(true);
    await admin.query("update notices set deleted_at = now() where id = $1", [id]);
  });

  it("K307-API-011 公開していないメンテナンス（下書き・予約）は出ない", async () => {
    await notice("メンテ下書き", {
      kind: "maintenance",
      state: "draft",
      from: "now() - interval '1 minute'",
      to: "now() + interval '20 seconds'",
    });
    await notice("メンテ予約", {
      kind: "maintenance",
      state: "scheduled",
      from: "now() - interval '1 minute'",
      to: "now() + interval '20 seconds'",
    });
    const { raw } = await status();
    expect(raw).not.toContain(title("メンテ下書き"));
    expect(raw).not.toContain(title("メンテ予約"));
  });
});

describe("K-307 いまの様子：入口・守り・失敗", () => {
  it("K307-API-012 ログイン中の頭（Bearer）やでたらめの頭を付けても、同じ答え（200・誰の分も足さない）", async () => {
    const a = (await status()).d;
    const r = await get("", { headers: { authorization: "Bearer garbage-token" } });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(((await r.json()) as { data: Status }).data).toEqual(a);
  });

  it("K307-API-013 一覧の引数（cursor・limit・sort・scope_id）：形が違えば 422、正しければ無視して同じ答え", async () => {
    const good = await get("?limit=1&cursor=0&sort=title&scope_id=0193c5a0-0000-7000-8000-000000000000");
    expect(good.status).toBe(200);
    for (const q of ["limit=0", "limit=abc", "cursor=-1", "sort=drop%20table", "scope_id=x"]) {
      expect((await get(`?${q}`)).status, q).toBe(422);
    }
  });

  it("K307-API-014 1 分に 11 回（同じ IP）：11 回目は 429・待つ秒数（retry_after_sec）", async () => {
    const ip = nextIp();
    for (let i = 0; i < 10; i++) expect((await get("", { ip })).status, `${i + 1} 回目`).toBe(200);
    const r = await get("", { ip });
    expect(r.status).toBe(429);
    expect(Number(((await r.json()) as Record<string, unknown>)["retry_after_sec"])).toBeGreaterThan(0);
  });

  it("K307-API-015 DB が落ちた（障害の表が読めない）：500・E-PAGE-003。中身（題・時刻）を返さない", async () => {
    await incident(await notice("落ちた"));
    await admin.query("alter table status_incidents rename to status_incidents_k307_down");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await get();
      expect(r.status).toBe(500);
      const text = await r.text();
      expect((JSON.parse(text) as Record<string, unknown>)["code"]).toBe("E-PAGE-003");
      expect(text).not.toContain(RUN);
      expect(text).not.toContain("status_incidents");
    } finally {
      spy.mockRestore();
      await admin.query("alter table status_incidents_k307_down rename to status_incidents");
    }
    expect((await get()).status, "戻すと読める").toBe(200);
  });

  it("K307-API-016 契約：getServiceStatus の答えは PublicServiceStatus（incidents・maintenance）。ログイン後の getServiceStatusForMember の型は変えない", () => {
    const eps = (
      JSON.parse(readFileSync(join(ROOT, "08_api", "endpoints.json"), "utf8")) as {
        endpoints: Record<string, unknown>[];
      }
    ).endpoints;
    const body = (id: string) =>
      String((eps.find((e) => e["operation_id"] === id)!["outputs_2xx"] as { body: string }).body);
    expect(body("getServiceStatus")).toContain("PublicServiceStatus");
    expect(body("getServiceStatusForMember")).not.toContain("PublicServiceStatus");
    const types = readFileSync(join(ROOT, "packages", "contracts", "src", "types.ts"), "utf8");
    const t = /export type PublicServiceStatus = \{([^}]*(?:\{[^}]*\}[^}]*)*)\}/.exec(types)?.[1] ?? "";
    expect(t).toMatch(/incidents/);
    expect(t).toMatch(/maintenance/);
    expect(t).not.toMatch(/components|banner/);
  });
});

describe("K-307 いまの様子：DB の関数", () => {
  it("K307-DB-001 app.public_service_status()：jsonb を返す。kaname_app は呼べ、誰でも（PUBLIC）は呼べない", async () => {
    const f = (
      await admin.query<{ result: string; acl: string | null; ok: boolean }>(
        `select pg_get_function_result(p.oid) as result, p.proacl::text as acl,
                has_function_privilege('kaname_app', p.oid, 'execute') as ok
           from pg_proc p where p.oid = 'app.public_service_status()'::regprocedure`,
      )
    ).rows[0]!;
    expect(f.result).toBe("jsonb");
    expect(f.ok).toBe(true);
    expect(f.acl ?? "").not.toMatch(/(^|[{,])=X/);
  });

  it("K307-DB-002 行の守りは変えない：アプリの役（運営でない）で障害の表を直に読むと、この回の行は 0 件。関数からは公開の分が読める", async () => {
    await incident(await notice("守り"));
    const c = await appRole.connect();
    try {
      await c.query("begin");
      const direct = await c.query("select 1 from status_incidents where note like $1", [`${RUN}%`]);
      expect(direct.rowCount).toBe(0);
      const fn = await c.query<{ s: Status }>("select app.public_service_status() as s");
      expect(fn.rows[0]!.s.incidents.map((i) => i.title)).toContain(title("守り"));
    } finally {
      await c.query("rollback");
      c.release();
    }
  });
});
