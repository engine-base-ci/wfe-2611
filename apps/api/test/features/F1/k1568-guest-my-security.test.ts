// K-1568「ゲスト（先方の人・ctx.role client）も自分のセキュリティの設定を読み、入り方（2 段階かパスキー）を付けられる」の試験
//   （口・本物の Postgres・本物の Better Auth のログイン。組み立ては本番と同じ bootApi・K-308 の my-security.test.ts と同じ土台）。
//   行 ID（K1568-API-…）は 11_tickets/K-1568.md の行の表と 1 対 1。
//   試験が決める形（D-192.5・answer=127561ba1f57）：
//     契約の入口 apps/api/src/contract/op.ts が export する GUEST_SELF_OPS（ゲストが呼べる社内の人の本人の口）は、ちょうど
//     getMySecurity・startTwoFactor・confirmTwoFactor・stepUp・signOut の 5 つ。役の段（member の口は client を 403）と
//     3.1 権限の言葉の段（self は role member だけ）の 2 か所だけで、この 5 つの口のときゲストを通す（運営の OPS_SELF_OPS と同じ形）。
//     ほかの社内の口（端末の一覧・パスキーの名前を変える・規約の同意・メンバーの一覧 ほか）はゲストに 403 FORBIDDEN のまま。
//     社内の人・運営の人・PC の印のふるまいは変えない。読むのは要求の印のセッションの人だけ（ほかの人の設定は読めない）
//   有効でないゲスト・止めた会社のゲスト（D-192.7・決める人 answer=e25382f58c32）：getMySecurity・startTwoFactor・confirmTwoFactor・stepUp は
//     ゲストとして有効な人（K-878 の app.guest_ok() と同じ条件）にだけ開ける。入口は関門 C2 の repo.guestOk(ctx)（app.guest_ok() を 1 回引く）で見る。
//     有効でないゲスト（所属 suspended・left、グループから外した・グループを消した）は 403 FORBIDDEN。判定が例外なら 503 E-PAGE-003（通す側に倒さない）。
//     運営が止めた会社のゲストは社内の人と同じ 403 E-OPS-007（要求の解決の答え tenantStopped を読む）。signOut はどの状態でも通す
//   ゲストは「本物の人を作り、所属の役割を requester に変え、ゲストのグループに入れる」形で作る（K-875 の guest-login.test.ts と同じ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Hono } from "hono";
import { ENDPOINTS, type EndpointDef } from "@kaname/contracts";
import { migrate } from "@kaname/db/migrate";
import { migrateAuth } from "@kaname/auth/migrate";
import { createAuth } from "@kaname/auth";
import { signInWithLock, signUp } from "@kaname/auth/signup";
import { createPool } from "@kaname/db/pool";
import type { Config } from "@kaname/config";
import type { MailLike } from "@kaname/notify";
import type { TenantContext } from "@kaname/db/context";
import type { Repository } from "@kaname/db/repository";
// 作り物の秘密の値は _fake/secrets.ts に置いて import する（.gitleaks.toml が置き場だけを外す・K-328）
import { TEST_AUTH_SECRET } from "../../_fake/secrets.js";
import { agreeCurrentTerms } from "../../../../../packages/db/test/agree-terms.js";
import type { ContractDeps } from "../../../src/contract/deps.js";
import { GUEST_SELF_OPS, op } from "../../../src/contract/op.js";
import { OPS_SELF_OPS } from "../../../src/contract/ops-self.js";
import type { Vars } from "../../../src/middleware/tenant.js";
import { bootApi, type BootOptions } from "../../../src/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const DB_PKG = join(HERE, "..", "..", "..", "..", "..", "packages", "db");
const ADMIN = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
const OPS_EMAIL = "ops-k1568@example.com";
const RUN = `k1568-${Date.now().toString(36)}`; // この回が作るものの印（G-10）
const PW = "correct-horse-battery-1";
const SECURITY = "/api/v1/me/security";
const START = "/api/v1/me/two-factor/enable";
const CONFIRM = "/api/v1/me/two-factor/confirm";
const STEP_UP = "/api/v1/auth/step-up";
const SIGN_OUT = "/api/v1/auth/sign-out";
const PORTAL = "/api/v1/portal/notices";
const WEB_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const ANSWER_KEYS = [
  "backup_codes_left",
  "has_password",
  "mfa_pending",
  "passkeys",
  "two_factor",
  "two_factor_required",
];
/** ゲストに開く口（D-192.5）。並べ替えた形 */
const GUEST_OPEN = ["confirmTwoFactor", "getMySecurity", "signOut", "startTwoFactor", "stepUp"];

type Seams = BootOptions & { mail: MailLike; outboundFetch: typeof fetch };
const fakeMail: MailLike = { send: async () => ({ error: null }) };
const fakeFetch: typeof fetch = async (input) => {
  throw new Error(`K-1568 は外に出ない: ${String(input)}`);
};
const config = {
  env: "test",
  databaseUrl: APP_URL,
  authDatabaseUrl: AUTH_URL,
  authSecret: TEST_AUTH_SECRET,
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
const nextIp = () => `198.18.68.${(ipSeq = (ipSeq % 250) + 1)}`;
const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.app.request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": nextIp(), "user-agent": WEB_UA, ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });
const json = async (r: Response) => (await r.json()) as Record<string, unknown> & { data?: unknown };
type Sec = Record<string, unknown> & { passkeys: { id: string; name: string }[] };

/** TOTP（RFC 6238・SHA1・30 秒・6 桁）。認証アプリの代わり（my-security.test.ts と同じ計算） */
function totp(secretBase32: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = secretBase32.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const ch of clean) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const off = h[h.length - 1]! & 0xf;
  const code =
    ((h[off]! & 0x7f) << 24) | ((h[off + 1]! & 0xff) << 16) | ((h[off + 2]! & 0xff) << 8) | (h[off + 3]! & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

interface Person {
  email: string;
  userId: string;
  memberId: string;
  tenantId: string;
}
/** 本人を作る（会社ごと）。今の版の規約に同意済みにし、登録のときのセッションは閉じる */
const person = async (tag: string): Promise<Person> => {
  const e = `${RUN}-${tag}@example.com`;
  const r = await signUp(authFixture.auth, { email: e, password: PW, name: "設定を見る人", companyName: `${RUN}-社` });
  const m = (
    await admin.query<{ id: string; tenant_id: string }>("select id, tenant_id from members where auth_user_id = $1", [
      r.userId,
    ])
  ).rows[0]!;
  await admin.query("update sessions set revoked_at = now() where member_id = $1 and revoked_at is null", [m.id]);
  await agreeCurrentTerms((sql, p = []) => admin.query(sql, p).then((x) => x.rows), r.userId);
  return { email: e, userId: r.userId, memberId: m.id, tenantId: m.tenant_id };
};
/** 引き金を通さずに書く（K-875 の quiet と同じ：役割を変えても権限の引き金でセッションを切らない） */
async function quiet(sqls: [string, unknown[]][]): Promise<void> {
  const c = await admin.connect();
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    for (const [sql, args] of sqls) await c.query(sql, args);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
/** その人の所属を役割ゲスト（requester）にして、ゲストのグループに入れる（K-875 の toGuest と同じ形） */
async function toGuest(p: Person): Promise<void> {
  await quiet([
    [
      "update tenant_memberships set role = 'requester' where tenant_id = $1 and member_id = $2",
      [p.tenantId, p.memberId],
    ],
    [
      "delete from permissions where tenant_id = $1 and grantee_member_id = $2 and bundle_role is not null",
      [p.tenantId, p.memberId],
    ],
  ]);
  const root = (
    await admin.query<{ id: string }>(
      "select id from scopes where tenant_id = $1 and parent_id is null and deleted_at is null limit 1",
      [p.tenantId],
    )
  ).rows[0]!.id;
  const g = (
    await admin.query<{ id: string }>(
      "insert into guest_groups (tenant_id, name, request_scope_id) values ($1, $2, $3) returning id",
      [p.tenantId, `${RUN}-ゲスト社-${randomUUID().slice(0, 8)}`, root],
    )
  ).rows[0]!.id;
  await admin.query("insert into guest_group_members (tenant_id, guest_group_id, member_id) values ($1, $2, $3)", [
    p.tenantId,
    g,
    p.memberId,
  ]);
}
const guest = async (tag: string): Promise<Person> => {
  const p = await person(tag);
  await toGuest(p);
  return p;
};
/** パスワードでログインする（ログインでセッションができた hook が mfa_pending を決める） */
const login = async (p: Person): Promise<string> => {
  const r = await signInWithLock(authFixture.auth, fixturePool, p.email, PW, WEB_UA);
  expect(r.ok, "ログインできる").toBe(true);
  return r.token!;
};
/** そのトークンの public.sessions の行と役 */
const sessionOf = async (token: string) =>
  (
    await admin.query<{
      id: string;
      mfa_pending: boolean;
      revoked_at: Date | null;
      revoke_reason_id: string | null;
      role: string;
    }>(
      `select s.id, s.mfa_pending, s.revoked_at, s.revoke_reason_id, app.session_role(s.id) as role from sessions s
         join kaname_auth.session a on a.id = s.auth_session_id where a.token = $1`,
      [token.split(".")[0]],
    )
  ).rows[0]!;
/** ログインの時刻を前に倒す（two-factor-enable.test.ts の ageLogin と同じ） */
const ageLogin = async (token: string, minutes: number) => {
  const id = (
    await admin.query<{ id: string }>("select id from kaname_auth.session where token = $1", [token.split(".")[0]])
  ).rows[0]!.id;
  await admin.query(`update kaname_auth.session set "createdAt" = now() - make_interval(mins => $2) where id = $1`, [
    id,
    minutes,
  ]);
  await admin.query("update sessions set issued_at = now() - make_interval(mins => $2) where auth_session_id = $1", [
    id,
    minutes,
  ]);
};
/** パスキーの行を部品の表に直に入れる（足す儀式は K-309）。返すのは id */
const insertPasskey = async (userId: string, name: string): Promise<string> =>
  (
    await admin.query<{ id: string }>(
      `insert into kaname_auth.passkey (id, name, "publicKey", "userId", "credentialID", counter, "deviceType", "backedUp", transports, "createdAt")
       values ($1, $2, $3, $4, $5, 0, 'multiDevice', true, 'internal', now()) returning id`,
      [randomUUID(), name, `pk-secret-${randomUUID()}`, userId, `cred-${randomUUID()}`],
    )
  ).rows[0]!.id;
const security = async (token: string, query = ""): Promise<Sec> => {
  const r = await req("GET", `${SECURITY}${query}`, undefined, bearer(token));
  expect(r.status, await r.clone().text()).toBe(200);
  return (await json(r)).data as Sec;
};
const events = async (p: Person, kind: string) =>
  Number(
    (
      await admin.query<{ n: string }>(
        "select count(*) as n from security_events where tenant_id = $1 and member_id = $2 and kind_id = $3",
        [p.tenantId, p.memberId, kind],
      )
    ).rows[0]!.n,
  );
const enabled = async (userId: string) =>
  (
    await admin.query<{ on: boolean | null }>('select "twoFactorEnabled" as on from kaname_auth."user" where id = $1', [
      userId,
    ])
  ).rows[0]!.on === true;
const codeOf = async (r: Response) => (await json(r))["code"];
/** そのゲストが入っているグループ */
const groupOf = async (p: Person) =>
  (
    await admin.query<{ id: string }>(
      "select guest_group_id as id from guest_group_members where member_id = $1 and deleted_at is null",
      [p.memberId],
    )
  ).rows[0]!.id;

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
  await admin?.query(
    `delete from kaname_auth.passkey where "userId" in (select id from kaname_auth."user" where email like $1)`,
    [`${RUN}-%`],
  );
  await app?.close();
  await authFixture?.pool.end();
  await fixturePool?.end();
  await admin?.end();
});

describe("K-1568 ゲストが自分のセキュリティの設定を読み、入り方を付ける（本物の DB）", () => {
  it("K1568-API-001 パスワードだけのゲスト（mfa_pending）が GET /api/v1/me/security：200・欄は 6 つのまま・mfa_pending true・has_password true・two_factor false・two_factor_required true・passkeys は空", async () => {
    const g = await guest("pending");
    const t = await login(g);
    const s = await sessionOf(t);
    expect([s.role, s.mfa_pending]).toEqual(["client", true]);
    const r = await req("GET", SECURITY, undefined, bearer(t));
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await json(r)).data as Sec;
    expect(Object.keys(d).sort()).toEqual(ANSWER_KEYS);
    expect(d["mfa_pending"]).toBe(true);
    expect(d["has_password"]).toBe(true);
    expect(d["two_factor"]).toBe(false);
    expect(d["two_factor_required"]).toBe(true);
    expect(d.passkeys).toEqual([]);
  });

  it("K1568-API-002 パスキーを付け終えたゲスト：200・mfa_pending false・passkeys は自分の 1 本（id と名前）・セッションの mfa_pending も false", async () => {
    const g = await guest("done");
    const pk = await insertPasskey(g.userId, "ゲストの Mac");
    const t = await login(g);
    expect((await sessionOf(t)).mfa_pending).toBe(false);
    const d = await security(t);
    expect(d["mfa_pending"]).toBe(false);
    expect(d.passkeys.map((k) => [k.id, k.name])).toEqual([[pk, "ゲストの Mac"]]);
  });

  it("K1568-API-003 ほかの人の設定は読めない：別の人のパスキー 2 本はゲストの答えに出ない。問い合わせに別の人の user_id・member_id を付けても答えは自分の分のまま。別の人（社内の人）が読むと自分の 2 本", async () => {
    const other = await person("other");
    const o1 = await insertPasskey(other.userId, "別の人 1");
    const o2 = await insertPasskey(other.userId, "別の人 2");
    const g = await guest("mine");
    const pk = await insertPasskey(g.userId, "ゲストの 1 本");
    const t = await login(g);
    const plain = await security(t);
    expect(plain.passkeys.map((k) => k.id)).toEqual([pk]);
    const asked = await security(t, `?user_id=${other.userId}&member_id=${other.memberId}`);
    expect(asked.passkeys.map((k) => k.id)).toEqual([pk]);
    expect(JSON.stringify(asked)).not.toContain(o1);
    const theirs = await security(await login(other));
    expect(theirs.passkeys.map((k) => k.id).sort()).toEqual([o1, o2].sort());
  });

  it("K1568-API-004 ゲストが 2 段階を付ける（ログインから 15 分の内）：始めるが 201（otpauth の URI）・確かめるが 201（バックアップコード 10 個）。付いた後の読みは two_factor true・mfa_pending false、先方の口は 403 MFA_REQUIRED でなくなる。security_events に two_factor_started と two_factor_enabled が 1 行ずつ", async () => {
    const g = await guest("totp");
    const t = await login(g);
    const before = await req("GET", PORTAL, undefined, bearer(t));
    expect([before.status, await codeOf(before)]).toEqual([403, "MFA_REQUIRED"]);
    const s = await req("POST", START, { password: PW }, bearer(t));
    expect(s.status, await s.clone().text()).toBe(201);
    const started = (await json(s)).data as { otpauth_uri: string; secret: string };
    expect(started.otpauth_uri).toMatch(/^otpauth:\/\/totp\//);
    const c = await req("POST", CONFIRM, { code: totp(started.secret) }, bearer(t));
    expect(c.status, await c.clone().text()).toBe(201);
    const done = (await json(c)).data as { backup_codes: string[]; token: string | null };
    expect(done.backup_codes).toHaveLength(10);
    const now = done.token ?? t;
    const d = await security(now);
    expect([d["two_factor"], d["mfa_pending"]]).toEqual([true, false]);
    expect(await enabled(g.userId)).toBe(true);
    const after = await req("GET", PORTAL, undefined, bearer(now));
    expect(after.status).not.toBe(401);
    expect(await codeOf(after)).not.toBe("MFA_REQUIRED");
    expect([await events(g, "two_factor_started"), await events(g, "two_factor_enabled")]).toEqual([1, 1]);
  });

  it("K1568-API-005 ログインから 20 分たったゲスト（取り直しなし）：始めるは 403 STEP_UP_REQUIRED（鍵を作らない）。パスワードで取り直すと 201（step_up_at と valid_until）・security_events に step_up が 1 行。その後の始めるは 201", async () => {
    const g = await guest("stale");
    const t = await login(g);
    await ageLogin(t, 20);
    const no = await req("POST", START, { password: PW }, bearer(t));
    expect([no.status, await codeOf(no)]).toEqual([403, "STEP_UP_REQUIRED"]);
    expect(await events(g, "two_factor_started")).toBe(0);
    const su = await req("POST", STEP_UP, { password: PW }, bearer(t));
    expect(su.status, await su.clone().text()).toBe(201);
    const at = (await json(su)).data as { step_up_at: string; valid_until: string };
    expect(Date.parse(at.valid_until) - Date.parse(at.step_up_at)).toBe(15 * 60 * 1000);
    expect(await events(g, "step_up")).toBe(1);
    const yes = await req("POST", START, { password: PW }, bearer(t));
    expect(yes.status, await yes.clone().text()).toBe(201);
  });

  it("K1568-API-006 付けるまで進めない間のゲストがログアウト（画面の「ログアウト」）：201 { signed_out: true }・sessions の行は revoked_at と理由 logout・同じ印の GET /api/v1/me/security は 401", async () => {
    const g = await guest("leave");
    const t = await login(g);
    // ログアウトは認証側のセッションも消す（packages/auth/src/resolver.ts）ので、sessions の id は閉じる前に取る
    const { id } = await sessionOf(t);
    const r = await req("POST", SIGN_OUT, {}, bearer(t));
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await json(r)).data).toEqual({ signed_out: true });
    const s = (
      await admin.query<{ revoked_at: Date | null; revoke_reason_id: string | null }>(
        "select revoked_at, revoke_reason_id from sessions where id = $1",
        [id],
      )
    ).rows[0]!;
    expect(s.revoked_at).not.toBeNull();
    expect(s.revoke_reason_id).toBe("logout");
    expect((await req("GET", SECURITY, undefined, bearer(t))).status).toBe(401);
  });

  it("K1568-API-007 ゲストのほかの社内の口は今までどおり：付け終えたゲストの 端末の一覧・メンバーの一覧・規約の同意・パスキーの名前を変える は 403 FORBIDDEN（名前は替わらない）。付けるまで進めない間の端末の一覧は 403 MFA_REQUIRED", async () => {
    const g = await guest("closed");
    const pending = await login(g);
    const early = await req("GET", "/api/v1/me/sessions", undefined, bearer(pending));
    expect([early.status, await codeOf(early)]).toEqual([403, "MFA_REQUIRED"]);
    const pk = await insertPasskey(g.userId, "前の名前");
    const t = await login(g);
    const tries: [string, string, unknown][] = [
      ["GET", "/api/v1/me/sessions", undefined],
      ["GET", "/api/v1/members", undefined],
      ["POST", "/api/v1/auth/terms/consent", { agree: true }],
      ["PATCH", `/api/v1/me/passkeys/${pk}`, { name: "替えた名前" }],
    ];
    for (const [m, path, body] of tries) {
      const r = await req(m, path, body, bearer(t));
      expect([r.status, await codeOf(r)], `${m} ${path}`).toEqual([403, "FORBIDDEN"]);
    }
    const name = (await admin.query<{ name: string }>("select name from kaname_auth.passkey where id = $1", [pk]))
      .rows[0]!.name;
    expect(name).toBe("前の名前");
  });

  it("K1568-API-008 規約の同意し直し中のゲスト：GET /api/v1/me/security は 403 E-AUTH-010（読む前に止まる・社内の人と同じ）。ログアウトは 201", async () => {
    const g = await guest("terms");
    const t = await login(g);
    await admin.query("update sessions set terms_pending = true where id = $1", [(await sessionOf(t)).id]);
    const r = await req("GET", SECURITY, undefined, bearer(t));
    expect([r.status, await codeOf(r)]).toEqual([403, "E-AUTH-010"]);
    const out = await req("POST", SIGN_OUT, {}, bearer(t));
    expect(out.status, await out.clone().text()).toBe(201);
  });

  it("K1568-API-009 社内の人は今までどおり：パスワードだけの社内の人（role member）の GET /api/v1/me/security は 200・欄は 6 つ・mfa_pending true。端末の一覧は 403 MFA_REQUIRED のまま", async () => {
    const staff = await person("staff");
    const t = await login(staff);
    expect((await sessionOf(t)).role).toBe("member");
    const d = await security(t);
    expect(Object.keys(d).sort()).toEqual(ANSWER_KEYS);
    expect(d["mfa_pending"]).toBe(true);
    const r = await req("GET", "/api/v1/me/sessions", undefined, bearer(t));
    expect([r.status, await codeOf(r)]).toEqual([403, "MFA_REQUIRED"]);
  });

  it("K1568-API-010 失敗：ゲストが違うパスワードで始める → 422 VALIDATION_ERROR・欄 password（two_factor_started は 0 行）。始めた後に違う 6 けたで確かめる → 422・E-AUTH-004 で付かない（mfa_pending は true のまま）", async () => {
    const g = await guest("wrong");
    const t = await login(g);
    const bad = await req("POST", START, { password: `${PW}-x` }, bearer(t));
    expect(bad.status).toBe(422);
    const j = await json(bad);
    expect(j["code"]).toBe("VALIDATION_ERROR");
    expect((j["details"] as { field: string }[]).map((x) => x.field)).toContain("password");
    expect(await events(g, "two_factor_started")).toBe(0);
    const s = await req("POST", START, { password: PW }, bearer(t));
    expect(s.status, await s.clone().text()).toBe(201);
    const secret = ((await json(s)).data as { secret: string }).secret;
    const right = totp(secret);
    const wrongCode = String((Number(right) + 1) % 1_000_000).padStart(6, "0");
    const c = await req("POST", CONFIRM, { code: wrongCode }, bearer(t));
    expect([c.status, await codeOf(c)]).toEqual([422, "E-AUTH-004"]);
    expect(await enabled(g.userId)).toBe(false);
    expect((await sessionOf(t)).mfa_pending).toBe(true);
  });

  it("K1568-API-011 操作の揺れ：同じゲストが同時に 2 回読む → どちらも 200 で同じ答え。パスキーを足した後に読み直すと 1 本に増え mfa_pending は false に替わる", async () => {
    const g = await guest("twice");
    const t = await login(g);
    const [a, b] = await Promise.all([security(t), security(t)]);
    expect(a).toEqual(b);
    expect(a.passkeys).toEqual([]);
    await insertPasskey(g.userId, "足した 1 本");
    await admin.query("select app.settle_mfa_pending($1)", [g.userId]);
    const c = await security(t);
    expect(c.passkeys).toHaveLength(1);
    expect(c["mfa_pending"]).toBe(false);
  });

  it("K1568-API-012 外したゲスト（members.deleted_at）の印：GET /api/v1/me/security は 401 UNAUTHENTICATED", async () => {
    const g = await guest("gone");
    const t = await login(g);
    await security(t);
    await admin.query("update members set deleted_at = now() where id = $1", [g.memberId]);
    const r = await req("GET", SECURITY, undefined, bearer(t));
    expect(r.status).toBe(401);
  });

  it("K1568-API-018 有効でないゲスト（グループから外した・グループを消した・所属 suspended・所属 left）の生きているセッション：GET /api/v1/me/security と POST /api/v1/me/two-factor/enable は 403 FORBIDDEN（振る舞いに届かず two_factor_started は 0 行）。ログアウトは 201", async () => {
    // 引き金を通さずに状態だけ替える（quiet）：生きているセッションが残った場合の入口の柵を見る（D-192.7）
    const states: [string, (p: Person) => Promise<[string, unknown[]][]>][] = [
      ["out", async (p) => [["update guest_group_members set deleted_at = now() where member_id = $1", [p.memberId]]]],
      ["gone-group", async (p) => [["update guest_groups set deleted_at = now() where id = $1", [await groupOf(p)]]]],
      [
        "suspended",
        async (p) => [
          [
            "update tenant_memberships set status = 'suspended' where tenant_id = $1 and member_id = $2",
            [p.tenantId, p.memberId],
          ],
        ],
      ],
      [
        "left",
        async (p) => [
          [
            "update tenant_memberships set status = 'left' where tenant_id = $1 and member_id = $2",
            [p.tenantId, p.memberId],
          ],
        ],
      ],
    ];
    for (const [tag, sqls] of states) {
      const g = await guest(`bad-${tag}`);
      const t = await login(g);
      expect((await sessionOf(t)).role, tag).toBe("client");
      await quiet(await sqls(g));
      const read = await req("GET", SECURITY, undefined, bearer(t));
      expect([read.status, await codeOf(read)], `${tag} 読む`).toEqual([403, "FORBIDDEN"]);
      const start = await req("POST", START, { password: PW }, bearer(t));
      expect([start.status, await codeOf(start)], `${tag} 始める`).toEqual([403, "FORBIDDEN"]);
      expect(await events(g, "two_factor_started"), tag).toBe(0);
      const out = await req("POST", SIGN_OUT, {}, bearer(t));
      expect(out.status, `${tag} ${await out.clone().text()}`).toBe(201);
    }
  });

  it("K1568-API-019 運営が止めた会社（tenants.stopped_at）の有効なゲスト：GET /api/v1/me/security と POST /api/v1/me/two-factor/enable は 403 E-OPS-007（社内の人と同じ・two_factor_started は 0 行）。ログアウトは 201。止めた会社の社内の人の GET /api/v1/me/security も 403 E-OPS-007", async () => {
    const g = await guest("stopped-co");
    const t = await login(g);
    await quiet([["update tenants set stopped_at = now() where id = $1", [g.tenantId]]]);
    const read = await req("GET", SECURITY, undefined, bearer(t));
    expect([read.status, await codeOf(read)]).toEqual([403, "E-OPS-007"]);
    const start = await req("POST", START, { password: PW }, bearer(t));
    expect([start.status, await codeOf(start)]).toEqual([403, "E-OPS-007"]);
    expect(await events(g, "two_factor_started")).toBe(0);
    const out = await req("POST", SIGN_OUT, {}, bearer(t));
    expect(out.status, await out.clone().text()).toBe(201);
    const staff = await person("stopped-staff");
    const st = await login(staff);
    await quiet([["update tenants set stopped_at = now() where id = $1", [staff.tenantId]]]);
    const sr = await req("GET", SECURITY, undefined, bearer(st));
    expect([sr.status, await codeOf(sr)]).toEqual([403, "E-OPS-007"]);
  });
});

// ---- 入口だけのアプリ（契約の全 API・DB を使わない。authz.test.ts の appFor と同じ形） ----
const U = "0193c5a0-0000-7000-8000-000000000168";
const T = "0193c5a0-0000-7000-8000-00000000016a";
const ctxFor = (role: TenantContext["role"]): TenantContext =>
  role === "anonymous"
    ? { tenantId: null, userId: null, role }
    : { tenantId: T, userId: U, role, stepUpAt: new Date() };
/** guestOk：関門の repo.guestOk の答え（"throw" は判定の所の例外）。stopped：要求の解決の答え tenantStopped（無ければ getter を置かない） */
type Flags = {
  termsPending?: boolean;
  mfaPending?: boolean;
  opsAllowed?: boolean;
  guestOk?: boolean | "throw";
  stopped?: boolean;
};
const probe = async (e: EndpointDef, role: TenantContext["role"], f: Flags = {}) => {
  let reached = false;
  const repo = {
    opsAllowed: async () => f.opsAllowed === true,
    guestOk: async () => {
      if (f.guestOk === "throw") throw new Error("判定の所が落ちた");
      return f.guestOk !== false;
    },
    hasColumn: () => false,
    can: async () => true,
    canAny: async () => true,
    isAdmin: async () => true,
    opsCaps: async () => [e.perm.cap ?? ""],
    rowAllowed: async () => "ok",
  } as unknown as Repository;
  const deps: ContractDeps = {
    hooks: {
      [e.operationId]: {
        before: async () => {
          reached = true;
          return { status: 418, body: {} };
        },
      },
    },
    limiter: () => ({ take: () => true }),
    idempotency: { get: () => undefined, set: () => undefined },
  };
  const a = new Hono<Vars>();
  a.use("*", async (c, next) => {
    c.set("ctx", ctxFor(role));
    c.set("repo", repo);
    c.set("termsPending", f.termsPending === true);
    c.set("mfaPending", f.mfaPending === true);
    if (f.stopped !== undefined) c.set("tenantStopped", async () => f.stopped === true);
    await next();
  });
  const m = e.method.toLowerCase() as "get" | "post" | "patch" | "delete" | "put";
  a[m](e.path, op(deps, e.operationId));
  const url = e.path.replace(/:(\w+)/g, (_, n: string) => (e.uuidParams.includes(n) ? U : `x-${n}`));
  const init: RequestInit = { method: e.method, headers: { "content-type": "application/json" } };
  if (e.method === "POST" || e.method === "PATCH" || e.method === "PUT") init.body = "{}";
  const r = await a.request(url, init);
  return { status: r.status, code: ((await r.json().catch(() => ({}))) as { code?: string }).code, reached };
};
const byId = (id: string) => ENDPOINTS.find((x) => x.operationId === id)!;

describe("K-1568 入口の柵（入口だけのアプリ・契約の全 API）", () => {
  it("K1568-API-013 ゲストに開く社内の人の口の集合：[...GUEST_SELF_OPS].sort() がちょうど confirmTwoFactor・getMySecurity・signOut・startTwoFactor・stepUp。どれも契約で auth member・権限の言葉 self・付けるまで進めないの間も開く口（mfaOpen true）", () => {
    expect([...GUEST_SELF_OPS].sort()).toEqual(GUEST_OPEN);
    for (const id of GUEST_OPEN) {
      const e = byId(id);
      expect([e.auth, e.perm.word, e.mfaOpen], id).toEqual(["member", "self", true]);
    }
  });

  it.each(GUEST_OPEN.map((id) => [id] as const))(
    "K1568-API-014 %s × ゲスト（role client）：役の段と権限の言葉の段（3.1）を通り、振る舞いに届く（418）",
    async (id) => {
      const r = await probe(byId(id), "client");
      expect([r.status, r.reached]).toEqual([418, true]);
    },
  );

  it.each(
    ENDPOINTS.filter((e) => e.auth === "member" && !GUEST_SELF_OPS.has(e.operationId)).map(
      (e) => [`${e.method} ${e.path}`, e] as const,
    ),
  )("K1568-API-015 %s × ゲスト：403 FORBIDDEN で振る舞いに届かない（開くのは 5 つだけ）", async (_n, e) => {
    const r = await probe(e, "client");
    expect([r.status, r.code, r.reached]).toEqual([403, "FORBIDDEN", false]);
  });

  it.each(GUEST_OPEN.map((id) => [id] as const))(
    "K1568-API-016 %s のほかの役は今までどおり：社内の人は届く・PC の印は 403・ログインなしは 401・運営の人（許可なし）は OPS_SELF_OPS の口だけ届きほかは 403",
    async (id) => {
      const e = byId(id);
      expect((await probe(e, "member")).reached).toBe(true);
      const dev = await probe(e, "device");
      expect([dev.status, dev.reached]).toEqual([403, false]);
      const anon = await probe(e, "anonymous");
      expect([anon.status, anon.reached]).toEqual([401, false]);
      const ops = await probe(e, "ops", { opsAllowed: false });
      if (OPS_SELF_OPS.has(id)) expect([ops.status, ops.reached]).toEqual([418, true]);
      else expect([ops.status, ops.reached]).toEqual([403, false]);
    },
  );

  it("K1568-API-017 ゲストの印の組み合わせ：付けるまで進めない間（mfaPending）は 5 つとも届く。同意し直し中（termsPending）は getMySecurity・startTwoFactor・confirmTwoFactor・stepUp が 403 E-AUTH-010 で届かず、signOut だけ届く", async () => {
    for (const id of GUEST_OPEN) {
      const r = await probe(byId(id), "client", { mfaPending: true });
      expect([r.status, r.reached], `${id} mfaPending`).toEqual([418, true]);
      const t = await probe(byId(id), "client", { termsPending: true });
      if (id === "signOut") expect([t.status, t.reached], `${id} termsPending`).toEqual([418, true]);
      else expect([t.status, t.code, t.reached], `${id} termsPending`).toEqual([403, "E-AUTH-010", false]);
    }
    // 同意し直しの画面の口（getMe・consentToTerms）はゲストに開けない（次の版）：同意し直し中・付けるまで進めない間とも 403 FORBIDDEN で届かない
    for (const id of ["consentToTerms", "getMe"]) {
      for (const f of [{ termsPending: true }, { mfaPending: true }] as Flags[]) {
        const r = await probe(byId(id), "client", f);
        expect([r.status, r.code, r.reached], `${id} ${JSON.stringify(f)}`).toEqual([403, "FORBIDDEN", false]);
      }
    }
  });

  it.each(GUEST_OPEN.map((id) => [id] as const))(
    "K1568-API-020 %s × 有効でないゲスト・止めた会社のゲスト・判定の例外（D-192.7）：signOut はどれでも届く。ほかの 4 つは 有効でない 403 FORBIDDEN・止めた会社 403 E-OPS-007・判定の例外 503 E-PAGE-003 で届かない。社内の人は repo.guestOk の答えで替わらない",
    async (id) => {
      const e = byId(id);
      const cases: [Flags, number, string][] = [
        [{ guestOk: false }, 403, "FORBIDDEN"],
        [{ guestOk: true, stopped: true }, 403, "E-OPS-007"],
        [{ guestOk: "throw" }, 503, "E-PAGE-003"],
      ];
      for (const [f, status, code] of cases) {
        const r = await probe(e, "client", f);
        if (id === "signOut") expect([r.status, r.reached], JSON.stringify(f)).toEqual([418, true]);
        else expect([r.status, r.code, r.reached], JSON.stringify(f)).toEqual([status, code, false]);
      }
      const ok = await probe(e, "client", { guestOk: true, stopped: false });
      expect([ok.status, ok.reached]).toEqual([418, true]);
      const staff = await probe(e, "member", { guestOk: false });
      expect([staff.status, staff.reached]).toEqual([418, true]);
    },
  );
});
