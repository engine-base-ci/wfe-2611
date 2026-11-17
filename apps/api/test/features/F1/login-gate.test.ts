// K-303「止められた人と会社を、セッションを作る前の 1 か所で断る」の単体の試験（口・本物の DB）。
// テストの名前の頭の行 ID（K303-DB-…・K303-API-…）は 11_tickets/K-303.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。間違っていると思ったら、作る人に戻す。
//
// 組み立ては本番と同じ bootApi（apps/api/src/server.ts）。外に出るものは関門の差し込み口だけを差し替える（K-51 と同じ Seams）。
// 本人は、ログインの部品で直に作る（signUp）。止める操作（運営の「止める」・管理者の suspendMember）はまだ無いので、止めは DB に直に書く。
//
// 試験が決める形:
//   app.login_gate(p_auth_user_id text) returns text … 'ok' | 'member_suspended' | 'workspace_suspended' | 'member_left' だけを返す
//     （どのワークスペースか・名前・メモは返さない）。止めたときは、その人のワークスペースの security_events に kind_id 'login_blocked'
//     と detail { reason } を 1 行残す（'ok' のときは残さない）
//   止めは packages/auth の databaseHooks.session.create.before の 1 か所で見る。パスワード・2 段階の後・パスキー（K-304）・
//     部品を直に呼ぶ道のどれも、ここを通らずにセッションを作れない
//   契約の口 signInWithPassword（POST /api/v1/auth/sign-in・K-301 が作る）は、止めで断られたら 403 と errors.json の id と文を返す
//     人が止められている・会社が止められている（足す 2 件・番号は取り込む順の次の空き。試験は番号でなく文で目録から引く）／
//     E-AUTH-007 会社の人が無い・抜けた
//     止めで断ったときは、パスワードの失敗の数に入れない（app.login_attempts を変えない）
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "@kaname/db/migrate";
import { migrateAuth } from "@kaname/auth/migrate";
import { createAuth } from "@kaname/auth";
import { emailHash, signUp } from "@kaname/auth/signup";
import { enableTotp, signIn, verifyTotp } from "@kaname/auth/two_factor";
import { createPool } from "@kaname/db/pool";
import type { Config } from "@kaname/config";
import type { MailLike } from "@kaname/notify";
import { CATALOG } from "@kaname/errors";
import { bootApi, type BootOptions } from "../../../src/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..", "..");
const DB_PKG = join(ROOT, "packages", "db");
const ADMIN = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
const OPS_EMAIL = "ops-k303@example.com";
const RUN = `k303-${Date.now().toString(36)}`; // この回が作るものの印（G-10）
const PW = "correct-horse-battery-1";
const WEB_UA = "Mozilla/5.0 (K-303 test) Chrome/140";
const SIGN_IN = "/api/v1/auth/sign-in";
const NO_MEMBER = "E-AUTH-007";
const MSG_MEMBER = "このアカウントは、いま止められています。ワークスペースの管理者に聞いてください"; // D-128.141
const MSG_WORKSPACE =
  "このワークスペースは、いま止められています。データは残っています。管理者か運営に連絡してください"; // D-128.141
/** 目録（packages/errors の CATALOG ← errors.json）に、その文の E-AUTH がちょうど 1 件あり、その番号を返す */
const codeOf = (message: string): string => {
  const hits = Object.values(CATALOG).filter((e) => e.message === message && /^E-AUTH-\d{3}$/.test(e.id));
  expect(
    hits.map((e) => e.id),
    `errors.json に「${message}」の E-AUTH が 1 件`,
  ).toHaveLength(1);
  return hits[0]!.id;
};
const MEMBER_SUSPENDED = () => codeOf(MSG_MEMBER);
const WORKSPACE_SUSPENDED = () => codeOf(MSG_WORKSPACE);

type Seams = BootOptions & { mail: MailLike; outboundFetch: typeof fetch };
const fakeMail: MailLike = { send: async () => ({ error: null }) };
const fakeFetch: typeof fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`K-303 は外に出ない: ${url}`);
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
let authFixture: ReturnType<typeof createAuth>;
let fixturePool: pg.Pool;
let ipSeq = 0;
const nextIp = () => `198.18.3.${(ipSeq = (ipSeq % 250) + 1)}`;
const email = (tag: string) => `${RUN}-${tag}@example.com`;
const req = (method: string, path: string, body?: unknown, o: { ip?: string; headers?: Record<string, string> } = {}) =>
  app.app.request(`http://localhost${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": o.ip ?? nextIp(),
      "user-agent": WEB_UA,
      ...(o.headers ?? {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const json = async (r: Response) => (await r.json()) as Record<string, unknown> & { data?: unknown };
const signInApi = (e: string, pw = PW, ip?: string) =>
  req("POST", SIGN_IN, { email: e, password: pw }, ip === undefined ? {} : { ip });

interface Person {
  email: string;
  userId: string;
  memberId: string;
  tenantId: string;
}
/** 会社を作って登録した人（今の版の規約に同意済み）。登録のときのセッションは閉じる */
const person = async (tag: string): Promise<Person> => {
  const e = email(tag);
  const r = await signUp(authFixture.auth, {
    email: e,
    password: PW,
    name: "止め の人",
    companyName: `${RUN}-社-${tag}`,
  });
  const m = (
    await admin.query<{ id: string; tenant_id: string }>("select id, tenant_id from members where auth_user_id = $1", [
      r.userId,
    ])
  ).rows[0]!;
  await admin.query("update sessions set revoked_at = now() where member_id = $1 and revoked_at is null", [m.id]);
  await admin.query(
    `insert into terms_consents (tenant_id, member_id, auth_user_id, terms_version_id, agreed_at)
       select $1, $2, $3, t.id, now() from app.current_terms() t where t.kind in ('terms', 'privacy')`,
    [m.tenant_id, m.id, r.userId],
  );
  return { email: e, userId: r.userId, memberId: m.id, tenantId: m.tenant_id };
};
const gate = async (userId: string) =>
  (await admin.query<{ r: string }>("select app.login_gate($1) as r", [userId])).rows[0]!.r;
const suspendMember = (p: Person) =>
  admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [p.memberId]);
const resumeMember = (p: Person) =>
  admin.query("update members set suspended_at = null, suspended_by = null where id = $1", [p.memberId]);
const suspendWorkspace = (p: Person) =>
  admin.query(
    "insert into subscriptions (tenant_id, status_id, started_at, suspended_at) values ($1, 'active', now(), now())",
    [p.tenantId],
  );
const leave = (p: Person) => admin.query("update members set deleted_at = now() where id = $1", [p.memberId]);
/** 認証側（kaname_auth.session）と業務側（sessions）のセッションの数 */
const sessionsOf = async (p: Person) => ({
  auth: Number(
    (await admin.query<{ n: string }>('select count(*) as n from kaname_auth.session where "userId" = $1', [p.userId]))
      .rows[0]!.n,
  ),
  app: Number(
    (
      await admin.query<{ n: string }>(
        "select count(*) as n from sessions where member_id = $1 and revoked_at is null",
        [p.memberId],
      )
    ).rows[0]!.n,
  ),
});
const failsOf = async (e: string) =>
  (await admin.query<{ fails: number }>("select fails from app.login_attempts where email_hash = $1", [emailHash(e)]))
    .rows[0]?.fails ?? 0;
const blockedEvents = async (p: Person) =>
  (
    await admin.query<{ detail: Record<string, unknown>; ip_region: string | null }>(
      "select detail, ip_region from security_events where tenant_id = $1 and kind_id = 'login_blocked' order by occurred_at",
      [p.tenantId],
    )
  ).rows;
/** 403 と、止めの id と文 */
const expectRefused = async (r: Response, code: string, message?: string) => {
  const text = await r.clone().text();
  expect(r.status, text).toBe(403);
  const j = await json(r);
  expect(j["code"]).toBe(code);
  if (message) expect(j["message"]).toBe(message);
  expect(j["data"], "セッションの印も待ちの印も返さない").toBeUndefined();
  return text;
};
/** 2 段階認証を付けた人にする（認証アプリの鍵を返す） */
const withTotp = async (p: Person) => {
  const si = await signIn(authFixture.auth, p.email, PW, WEB_UA);
  const h = new Headers({ authorization: `Bearer ${si.token}`, "user-agent": WEB_UA });
  const { totpURI } = await enableTotp(authFixture.auth, h, PW);
  const secret = new URL(totpURI).searchParams.get("secret")!;
  await verifyTotp(authFixture.auth, h, totp(secret));
  await admin.query("update sessions set revoked_at = now() where member_id = $1 and revoked_at is null", [p.memberId]);
  return secret;
};

beforeAll(async () => {
  await migrate(ADMIN, DB_PKG);
  await migrateAuth(ADMIN);
  admin = new pg.Pool({ connectionString: ADMIN, max: 3 });
  const seams: Seams = { bucketExists: async () => true, mail: fakeMail, outboundFetch: fakeFetch };
  app = await bootApi(config, seams);
  fixturePool = createPool({ databaseUrl: APP_URL, max: 2 });
  authFixture = createAuth({
    authDatabaseUrl: AUTH_URL,
    appPool: fixturePool,
    secret: config.authSecret,
    baseURL: config.baseUrl,
  });
}, 60_000);

afterAll(async () => {
  await app?.close();
  await authFixture?.pool.end();
  await fixturePool?.end();
  await admin?.end();
});

describe("K-303 止めの関数（app.login_gate）", () => {
  it("K303-DB-001 ふつうの人（止められていない・会社も止められていない）：'ok' を返し、記録は残さない", async () => {
    const p = await person("db-ok");
    expect(await gate(p.userId)).toBe("ok");
    expect(await blockedEvents(p)).toEqual([]);
  });

  it("K303-DB-002 人が止められた（members.suspended_at）：'member_suspended'", async () => {
    const p = await person("db-member");
    await suspendMember(p);
    expect(await gate(p.userId)).toBe("member_suspended");
  });

  it("K303-DB-003 ワークスペースの所属が止められた（tenant_memberships.status = suspended）：'member_suspended'（どちらの列で止めても漏れない）", async () => {
    const p = await person("db-membership");
    await admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'suspended')",
      [p.tenantId, p.memberId, p.userId],
    );
    expect(await gate(p.userId)).toBe("member_suspended");
  });

  it("K303-DB-004 会社が止められた（subscriptions.suspended_at）：'workspace_suspended'。人も会社も止められていれば人の方（'member_suspended'）", async () => {
    const p = await person("db-ws");
    await suspendWorkspace(p);
    expect(await gate(p.userId)).toBe("workspace_suspended");
    await suspendMember(p);
    expect(await gate(p.userId)).toBe("member_suspended");
  });

  it("K303-DB-005 会社から抜けた（members.deleted_at・tenant_memberships.status = left）：'member_left'", async () => {
    const a = await person("db-left-a");
    await leave(a);
    expect(await gate(a.userId)).toBe("member_left");
    const b = await person("db-left-b");
    await admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'left')",
      [b.tenantId, b.memberId, b.userId],
    );
    expect(await gate(b.userId)).toBe("member_left");
  });

  it("K303-DB-006 まだ会社に属していない利用者（招待の受諾の途中・会社を作らない登録）：'ok'（登録と招待の道を止めない）", async () => {
    const r = await signUp(authFixture.auth, { email: email("db-nomember"), password: PW, name: "まだ 属していない" });
    expect(await gate(r.userId)).toBe("ok");
  });

  it("K303-DB-007 止めを外した直後（suspended_at を空に戻した 0 秒後）：'ok'（D-125.126 再開すれば元に戻る）", async () => {
    const p = await person("db-resume");
    await suspendMember(p);
    expect(await gate(p.userId)).toBe("member_suspended");
    await resumeMember(p);
    expect(await gate(p.userId)).toBe("ok");
  });

  it("K303-DB-008 止めたときの記録：その人のワークスペースに login_blocked を 1 行・detail は理由だけ（メール・名前・IP の全部を入れない）", async () => {
    const p = await person("db-record");
    await suspendMember(p);
    await gate(p.userId);
    const ev = await blockedEvents(p);
    expect(ev).toHaveLength(1);
    expect(ev[0]!.detail).toEqual({ reason: "member_suspended" });
    expect(JSON.stringify(ev[0])).not.toContain(p.email);
  });

  it("K303-DB-009 関数の形と権限：返すのは text だけ。kaname_app は呼べ、誰でも（PUBLIC）は呼べない", async () => {
    const f = (
      await admin.query<{ result: string; acl: string | null; ok: boolean }>(
        `select pg_get_function_result(p.oid) as result, p.proacl::text as acl,
                has_function_privilege('kaname_app', p.oid, 'execute') as ok
           from pg_proc p where p.oid = 'app.login_gate(text)'::regprocedure`,
      )
    ).rows[0]!;
    expect(f.result).toBe("text");
    expect(f.ok).toBe(true);
    expect(f.acl ?? "", "PUBLIC に execute を与えていない").not.toMatch(/(^|[{,])=X/);
  });
});

describe("K-303 パスワードの道（契約の口 signInWithPassword）", () => {
  it(`K303-API-001 人が止められた × 正しいパスワード：403・人が止められている（足すエラー） と文。セッションは認証側にも業務側にも作らない。失敗の数に入れない`, async () => {
    const p = await person("api-member");
    await suspendMember(p);
    const before = await failsOf(p.email);
    await expectRefused(await signInApi(p.email), MEMBER_SUSPENDED(), MSG_MEMBER);
    expect(await sessionsOf(p)).toEqual({ auth: 0, app: 0 });
    expect(await failsOf(p.email)).toBe(before);
  });

  it(`K303-API-002 会社が止められた × 正しいパスワード：403・会社が止められている（足すエラー） と文。データ（人・会社）は残る`, async () => {
    const p = await person("api-ws");
    await suspendWorkspace(p);
    await expectRefused(await signInApi(p.email), WORKSPACE_SUSPENDED(), MSG_WORKSPACE);
    expect(await sessionsOf(p)).toEqual({ auth: 0, app: 0 });
    const still = await admin.query("select 1 from members where id = $1 and deleted_at is null", [p.memberId]);
    expect(still.rowCount, "人は消えない").toBe(1);
  });

  it(`K303-API-003 会社から抜けた × 正しいパスワード：403・${NO_MEMBER}。セッションを作らない`, async () => {
    const p = await person("api-left");
    await leave(p);
    await expectRefused(await signInApi(p.email), NO_MEMBER);
    expect((await sessionsOf(p)).auth).toBe(0);
  });

  it("K303-API-004 止められた × 違うパスワード：401・E-AUTH-001（止めの有無を探らせない）。失敗は 1 回数える", async () => {
    const p = await person("api-wrongpw");
    await suspendMember(p);
    const before = await failsOf(p.email);
    const r = await signInApi(p.email, "wrong-password-0000");
    expect(r.status, await r.clone().text()).toBe(401);
    expect((await json(r))["code"]).toBe("E-AUTH-001");
    expect(await failsOf(p.email)).toBe(before + 1);
  });

  it(`K303-API-005 2 段階を付けた人 × 止められた × 正しいパスワード：パスワードの段で 403・人が止められている（足すエラー）。待ちの印を返さない（6 けたの画面に進ませない）`, async () => {
    const p = await person("api-2fa");
    await withTotp(p);
    await suspendMember(p);
    await expectRefused(await signInApi(p.email), MEMBER_SUSPENDED(), MSG_MEMBER);
    expect(await sessionsOf(p)).toEqual({ auth: 0, app: 0 });
  });

  it("K303-API-006 パスワードを通って待ちの印を持った直後に止められた（G-12）× 6 けたを入れる：セッションを作らない（6 けたの道も同じ 1 か所で止まる）", async () => {
    const p = await person("api-2fa-race");
    const secret = await withTotp(p);
    const si = await signIn(authFixture.auth, p.email, PW, WEB_UA);
    expect(si.twoFactor, "待ちの印を持った").toBe(true);
    await suspendMember(p);
    await expect(
      verifyTotp(
        authFixture.auth,
        new Headers({ cookie: si.cookie, "user-agent": WEB_UA }),
        totp(secret, Date.now() + 30_000),
      ),
    ).rejects.toBeTruthy();
    expect(await sessionsOf(p)).toEqual({ auth: 0, app: 0 });
  });

  it("K303-API-007 止めを外した直後に入る：2xx でセッションが認証側と業務側に 1 つずつできる", async () => {
    const p = await person("api-resume");
    await suspendMember(p);
    await expectRefused(await signInApi(p.email), MEMBER_SUSPENDED());
    await resumeMember(p);
    const r = await signInApi(p.email);
    expect(r.status, await r.clone().text()).toBeGreaterThanOrEqual(200);
    expect(r.status).toBeLessThan(300);
    expect(await sessionsOf(p)).toEqual({ auth: 1, app: 1 });
  });

  it("K303-API-008 部品を直に呼ぶ道（Kaname の口を通らない auth.api.signInEmail）でも止まる：例外になり、セッションを作らない", async () => {
    const p = await person("api-direct");
    await suspendMember(p);
    await expect(
      authFixture.auth.api.signInEmail({
        headers: new Headers({ "user-agent": WEB_UA }),
        body: { email: p.email, password: PW },
      }),
    ).rejects.toBeTruthy();
    expect(await sessionsOf(p)).toEqual({ auth: 0, app: 0 });
  });

  it("K303-API-009 まだ会社に属していない利用者の登録（会社を作らない signUp・招待の受諾の途中）：自動のログインのセッションはできる（止めない）", async () => {
    const r = await signUp(authFixture.auth, { email: email("api-nomember"), password: PW, name: "まだ 属していない" });
    expect(r.token, "登録の自動ログインの印がある").toBeTruthy();
    const n = await admin.query<{ n: string }>('select count(*) as n from kaname_auth.session where "userId" = $1', [
      r.userId,
    ]);
    expect(Number(n.rows[0]!.n)).toBe(1);
  });

  it("K303-API-010 止めの関数が読めない（実行の権限を一時的に外す）：止める側に倒す。503・E-PAGE-003。セッションを作らず、失敗の数にも入れない", async () => {
    const p = await person("api-gate-down");
    const before = await failsOf(p.email);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await admin.query("revoke execute on function app.login_gate(text) from kaname_app");
    try {
      const r = await signInApi(p.email);
      expect(r.status, await r.clone().text()).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await admin.query("grant execute on function app.login_gate(text) to kaname_app");
      spy.mockRestore();
    }
    expect(await sessionsOf(p)).toEqual({ auth: 0, app: 0 });
    expect(await failsOf(p.email)).toBe(before);
  });

  it("K303-API-011 記録とログ：止めで断ったことが security_events に 1 行（理由）。ログにメール・パスワード・IP が出ない", async () => {
    const p = await person("api-log");
    await suspendMember(p);
    const out: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void out.push(a.map(String).join(" "))),
    );
    try {
      await expectRefused(await signInApi(p.email, PW, "192.0.2.203"), MEMBER_SUSPENDED());
    } finally {
      for (const s of spies) s.mockRestore();
    }
    const ev = await blockedEvents(p);
    expect(ev.map((e) => e.detail["reason"])).toEqual(["member_suspended"]);
    const all = out.join("\n");
    for (const secret of [p.email, p.email.split("@")[0]!, PW, "192.0.2.203"]) expect(all).not.toContain(secret);
  });

  it("K303-API-012 断った答えに、ワークスペースの名前・id・人の id・止めた人・日時を出さない", async () => {
    const p = await person("api-leak");
    await suspendWorkspace(p);
    const text = await expectRefused(await signInApi(p.email), WORKSPACE_SUSPENDED());
    for (const s of [p.tenantId, p.memberId, p.userId, `${RUN}-社-api-leak`]) expect(text).not.toContain(s);
  });

  it("K303-API-013 ロック中の止められた人 × 正しいパスワード：429・E-AUTH-002（ロックを先に見る。止めの有無は出さない）", async () => {
    const p = await person("api-locked");
    await suspendMember(p);
    await admin.query(
      "insert into app.login_attempts (email_hash, fails, first_failed_at, locked_until) values ($1, 5, now(), now() + interval '15 minutes') on conflict (email_hash) do update set fails = 5, locked_until = now() + interval '15 minutes'",
      [emailHash(p.email)],
    );
    const r = await signInApi(p.email);
    expect(r.status, await r.clone().text()).toBe(429);
    expect((await json(r))["code"]).toBe("E-AUTH-002");
  });

  it(`K303-API-014 規約の新しい版が出ている × 止められた人：403・人が止められている（足すエラー）（同意の画面に進ませない。止めが先）`, async () => {
    const p = await person("api-terms");
    await admin.query("delete from terms_consents where member_id = $1", [p.memberId]);
    await suspendMember(p);
    await expectRefused(await signInApi(p.email), MEMBER_SUSPENDED());
    expect(await sessionsOf(p)).toEqual({ auth: 0, app: 0 });
  });
});

describe("K-303 正本と関門", () => {
  it("K303-API-015 errors.json：人の止め・会社の止めの 2 件が D-128.141 の文で 1 件ずつ載り、根拠に D-128.141（会社の止めは D-125.126 も）・層に API と DB", () => {
    const raw = JSON.parse(readFileSync(join(ROOT, "07_qa", "test-specs", "errors.json"), "utf8")) as unknown;
    const list = (Array.isArray(raw) ? raw : ((raw as { errors?: unknown[] }).errors ?? [])) as {
      id: string;
      message: string;
      source?: string[];
      layers?: string[];
    }[];
    const by = (id: string) => list.find((e) => e.id === id);
    expect(by(MEMBER_SUSPENDED())?.message).toBe(MSG_MEMBER);
    expect(by(WORKSPACE_SUSPENDED())?.message).toBe(MSG_WORKSPACE);
    expect(by(MEMBER_SUSPENDED())?.source).toContain("D-128.141");
    expect(by(WORKSPACE_SUSPENDED())?.source).toEqual(expect.arrayContaining(["D-128.141", "D-125.126"]));
    for (const id of [MEMBER_SUSPENDED(), WORKSPACE_SUSPENDED()])
      expect(by(id)?.layers).toEqual(expect.arrayContaining(["API", "DB"]));
  });

  it("K303-API-016 関門：止めを見るのは packages/auth の session.create.before の 1 か所だけ（apps/api の中で app.login_gate を呼ばない）", () => {
    const src = readFileSync(join(ROOT, "packages", "auth", "src", "index.ts"), "utf8");
    const session = src.slice(src.indexOf("session: {", src.indexOf("databaseHooks")));
    expect(session).toMatch(/create:\s*\{[\s\S]*?before:/);
    expect(session).toContain("app.login_gate");
    const callers = execFileSync("git", ["grep", "-l", "app.login_gate", "--", "apps/api/src", "packages/auth/src"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .trim()
      .split("\n");
    expect(callers).toEqual(["packages/auth/src/index.ts"]);
  });
});

/** TOTP（RFC 6238・SHA1・30 秒・6 桁）。認証アプリの代わり（terms.test.ts と同じ作り） */
function totp(secretBase32: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secretBase32.toUpperCase().replace(/[^A-Z2-7]/g, ""))
    bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const off = h[h.length - 1]! & 0xf;
  const code =
    ((h[off]! & 0x7f) << 24) | ((h[off + 1]! & 0xff) << 16) | ((h[off + 2]! & 0xff) << 8) | (h[off + 3]! & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}
