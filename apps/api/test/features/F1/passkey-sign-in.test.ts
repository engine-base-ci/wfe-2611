// K-304「パスキーで入る」の単体の試験（部品の口 /api/auth/passkey/*・本物の DB）。
// テストの名前の頭の行 ID（K304-API-…・K304-DOC-…）は 11_tickets/K-304.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。間違っていると思ったら、作る人に戻す。
//
// 組み立ては本番と同じ bootApi。パスキーの認証器は持たないので、この試験の中で仮の認証器を作る（@simplewebauthn が確かめる形の応答）:
//   ・鍵：node:crypto の P-256（ES256）。公開鍵は COSE（CBOR）にして、部品の表 kaname_auth.passkey に直に置く
//     （部品の verify-registration が書く形：publicKey は COSE の鍵の base64・credentialID は base64url・counter は数）。
//     付ける画面と口は K-309。この試験は「付いているパスキーで入る」だけを見る
//   ・応答：authenticatorData（rpID の sha256・フラグ UP+UV・署名の回数）・clientDataJSON（webauthn.get・challenge・origin）・
//     署名（authenticatorData ‖ sha256(clientDataJSON) を秘密鍵で ES256・DER）
//
// 試験が決める形（K-304 が作る）:
//   rpID は WEB_BASE_URL の host、origin は WEB_BASE_URL の origin（画面の origin）
//   チャレンジは Cookie で受け渡さない（画面は別の origin・Bearer だけ・D-051.2）。
//     POST /api/auth/passkey/generate-authenticate-options の答えの JSON に challenge_token（部品が Cookie に入れる値）を足し、
//     POST /api/auth/passkey/verify-authentication は頭 x-passkey-challenge でそれを受ける
//   入れたら、セッションの印は答えの頭 set-auth-token（bearer の部品）。セッションは public.sessions に写る（今の hook のまま）
//   止められた人・会社は K-303 の止め（session.create.before）が断る：403 と errors.json の id（人の止め・会社の止めは文で目録から引く・E-AUTH-007）
//   部品の口のうち、Kaname の決まり（最後の入り方・本人確認の取り直し）を通らない道（delete-passkey・update-passkey・list-user-passkeys）は 404
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
  type KeyObject,
} from "node:crypto";
import { readFileSync } from "node:fs";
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
const OPS_EMAIL = "ops-k304@example.com";
const RUN = `k304-${Date.now().toString(36)}`;
const PW = "correct-horse-battery-1";
const WEB = "http://localhost:3123"; // 画面の origin（WEB_BASE_URL）
const RP_ID = new URL(WEB).hostname;
const UA_A =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36";
const UA_B = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Edg/140 Safari/537.36";
const OPTIONS = "/api/auth/passkey/generate-authenticate-options";
const VERIFY = "/api/auth/passkey/verify-authentication";
const CHALLENGE_FIELD = "challenge_token";
const CHALLENGE_HEADER = "x-passkey-challenge";
const MSG_MEMBER = "このアカウントは、いま止められています。ワークスペースの管理者に聞いてください"; // K-303 が足す（D-128.141）
const MSG_WORKSPACE =
  "このワークスペースは、いま止められています。データは残っています。管理者か運営に連絡してください";
/** 目録に、その文の E-AUTH がちょうど 1 件あり、その番号を返す（番号は取り込む順で決まるので文で引く） */
const codeOf = (message: string): string => {
  const hits = Object.values(CATALOG).filter((e) => e.message === message && /^E-AUTH-\d{3}$/.test(e.id));
  expect(
    hits.map((e) => e.id),
    `errors.json に「${message}」の E-AUTH が 1 件`,
  ).toHaveLength(1);
  return hits[0]!.id;
};

type Seams = BootOptions & { mail: MailLike; outboundFetch: typeof fetch };
const mails: { to: string; subject: string }[] = [];
const fakeMail: MailLike = {
  send: async (m) => {
    mails.push({ to: m.to, subject: m.subject });
    return { error: null };
  },
};
const fakeFetch: typeof fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`K-304 は外に出ない: ${url}`);
};
const config = {
  env: "test",
  databaseUrl: APP_URL,
  authDatabaseUrl: AUTH_URL,
  authSecret: "test-secret-0123456789-abcdefghijklmnop",
  baseUrl: "http://127.0.0.1:3001",
  webBaseUrl: WEB,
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
let opsTenant = "";
let ipSeq = 0;
const nextIp = () => `198.18.4.${(ipSeq = (ipSeq % 250) + 1)}`;
const email = (tag: string) => `${RUN}-${tag}@example.com`;
const b64u = (b: Buffer) => b.toString("base64url");
const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest();
const req = (path: string, body: unknown, headers: Record<string, string> = {}, method = "POST") =>
  app.app.request(`http://localhost${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": nextIp(),
      "user-agent": UA_A,
      origin: WEB,
      ...headers,
    },
    ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
  });
const json = async (r: Response) => (await r.json()) as Record<string, unknown>;

// ---- 仮の認証器（P-256・ES256） ----
interface Authenticator {
  credentialId: Buffer;
  privateKey: KeyObject;
  cose: Buffer;
}
const cborBytes = (b: Buffer) => Buffer.concat([Buffer.from([0x58, b.length]), b]);
const makeAuthenticator = (): Authenticator => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  // COSE_Key { 1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y }
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
    cborBytes(Buffer.from(jwk.x, "base64url")),
    Buffer.from([0x22]),
    cborBytes(Buffer.from(jwk.y, "base64url")),
  ]);
  return { credentialId: randomBytes(32), privateKey, cose };
};
/** 付いているパスキーを部品の表に置く（付ける口は K-309） */
const storePasskey = async (userId: string, a: Authenticator, counter = 0) =>
  admin.query(
    `insert into kaname_auth.passkey (id, name, "publicKey", "userId", "credentialID", counter, "deviceType", "backedUp", transports, "createdAt")
     values ($1, $2, $3, $4, $5, $6, 'singleDevice', false, 'internal', now())`,
    [randomUUID(), `${RUN}-鍵`, a.cose.toString("base64"), userId, b64u(a.credentialId), counter],
  );
interface Assert {
  rpId?: string;
  origin?: string;
  counter?: number;
  key?: KeyObject;
  challenge: string;
}
/** 認証器の応答（AuthenticationResponseJSON） */
const assertion = (a: Authenticator, userId: string, o: Assert) => {
  const cnt = Buffer.alloc(4);
  cnt.writeUInt32BE(o.counter ?? 1);
  const authData = Buffer.concat([sha256(o.rpId ?? RP_ID), Buffer.from([0x05]), cnt]); // UP + UV
  const clientData = Buffer.from(
    JSON.stringify({ type: "webauthn.get", challenge: o.challenge, origin: o.origin ?? WEB, crossOrigin: false }),
  );
  const signature = sign("sha256", Buffer.concat([authData, sha256(clientData)]), o.key ?? a.privateKey);
  return {
    id: b64u(a.credentialId),
    rawId: b64u(a.credentialId),
    type: "public-key",
    response: {
      authenticatorData: b64u(authData),
      clientDataJSON: b64u(clientData),
      signature: b64u(signature),
      userHandle: b64u(Buffer.from(userId)),
    },
    clientExtensionResults: {},
    authenticatorAttachment: "platform",
  };
};
/** 入る前の 1 歩：チャレンジをもらう */
const options = async (ua = UA_A) => {
  const r = await req(OPTIONS, {}, { "user-agent": ua });
  expect(r.status, await r.clone().text()).toBe(200);
  const j = await json(r);
  expect(typeof j["challenge"], "チャレンジがある").toBe("string");
  expect(typeof j[CHALLENGE_FIELD], `答えの JSON に ${CHALLENGE_FIELD}`).toBe("string");
  return { challenge: String(j["challenge"]), token: String(j[CHALLENGE_FIELD]), raw: j };
};
/** 応答を送る */
const verify = (body: unknown, token: string | null, ua = UA_A) =>
  req(VERIFY, { response: body }, { "user-agent": ua, ...(token === null ? {} : { [CHALLENGE_HEADER]: token }) });
/** 通しで入る（チャレンジ → 応答 → 送る） */
const passkeyLogin = async (p: Person, a: Authenticator, extra: Partial<Assert> = {}, ua = UA_A) => {
  const o = await options(ua);
  return verify(assertion(a, p.userId, { challenge: o.challenge, ...extra }), o.token, ua);
};
const tokenOf = (r: Response) => r.headers.get("set-auth-token");

interface Person {
  email: string;
  userId: string;
  memberId: string;
  tenantId: string;
}
const person = async (tag: string): Promise<Person> => {
  const e = email(tag);
  const r = await signUp(authFixture.auth, {
    email: e,
    password: PW,
    name: "パスキー の人",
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
const appSessions = async (p: Person) =>
  (
    await admin.query<{ terms_pending: boolean; kind_id: string }>(
      "select terms_pending, kind_id from sessions where member_id = $1 and revoked_at is null",
      [p.memberId],
    )
  ).rows;
const authSessionCount = async (p: Person) =>
  Number(
    (await admin.query<{ n: string }>('select count(*) as n from kaname_auth.session where "userId" = $1', [p.userId]))
      .rows[0]!.n,
  );
/** 入れなかった：2xx でなく、セッションの印も無く、セッションも増えない */
const expectNoEntry = async (r: Response, p: Person) => {
  const text = await r.clone().text();
  expect(r.status, text).toBeGreaterThanOrEqual(400);
  expect(tokenOf(r), "セッションの印を返さない").toBeNull();
  expect(await authSessionCount(p)).toBe(0);
  return text;
};

beforeAll(async () => {
  await migrate(ADMIN, DB_PKG);
  await migrateAuth(ADMIN);
  admin = new pg.Pool({ connectionString: ADMIN, max: 3 });
  opsTenant = (await admin.query<{ id: string }>("select app.ops_tenant_id() as id")).rows[0]!.id;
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
  await admin?.query("update terms_versions set deleted_at = now() where version like $1 and deleted_at is null", [
    `${RUN}-%`,
  ]);
  await app?.close();
  await authFixture?.pool.end();
  await fixturePool?.end();
  await admin?.end();
});

describe("K-304 パスキーで入る：ふつうの道", () => {
  it("K304-API-001 チャレンジをもらう（ログインしていない）：200。rpId は画面の host、チャレンジと challenge_token が JSON にあり、誰のパスキーかを聞かない（allowCredentials は空）", async () => {
    const o = await options();
    expect(o.raw["rpId"]).toBe(RP_ID);
    expect((o.raw["allowCredentials"] as unknown[] | undefined) ?? []).toEqual([]);
  });

  it("K304-API-002 パスキーがこの PC にある × 入る：200 とセッションの印。業務側の sessions に画面のセッションが 1 つ写る", async () => {
    const p = await person("ok");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const r = await passkeyLogin(p, a);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(tokenOf(r)).toBeTruthy();
    expect((await appSessions(p)).map((s) => s.kind_id)).toEqual(["web"]);
  });

  it("K304-API-003 入った印で契約の口を呼べる（Bearer）：GET /api/v1/me が 200", async () => {
    const p = await person("bearer");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const t = tokenOf(await passkeyLogin(p, a))!;
    const me = await app.app.request("http://localhost/api/v1/me", {
      headers: { authorization: `Bearer ${t}`, "x-forwarded-for": nextIp(), "user-agent": UA_A },
    });
    expect(me.status, await me.clone().text()).toBe(200);
  });

  it("K304-API-004 2 段階認証を付けた人 × パスキーで入る：6 けたを聞かずにセッションができる（D-128.60・パスキーそれ自体が 2 段階）", async () => {
    const p = await person("2fa");
    const si = await signIn(authFixture.auth, p.email, PW, UA_A);
    const h = new Headers({ authorization: `Bearer ${si.token}`, "user-agent": UA_A });
    const { totpURI } = await enableTotp(authFixture.auth, h, PW);
    await verifyTotp(authFixture.auth, h, totp(new URL(totpURI).searchParams.get("secret")!));
    await admin.query("update sessions set revoked_at = now() where member_id = $1", [p.memberId]);
    await admin.query('delete from kaname_auth.session where "userId" = $1', [p.userId]);
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const r = await passkeyLogin(p, a);
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r.clone()))["twoFactorRedirect"]).toBeFalsy();
    expect(tokenOf(r)).toBeTruthy();
  });

  it("K304-API-005 パスワードのロック中（login_attempts.locked_until が未来）× パスキーで入る：入れる（パスキーはパスワードのロックの外）", async () => {
    const p = await person("locked");
    await admin.query(
      "insert into app.login_attempts (email_hash, fails, first_failed_at, locked_until) values ($1, 5, now(), now() + interval '15 minutes') on conflict (email_hash) do update set locked_until = now() + interval '15 minutes'",
      [emailHash(p.email)],
    );
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    expect((await passkeyLogin(p, a)).status).toBe(200);
  });

  it("K304-API-006 別の端末（スマホで入った・新しいブラウザ）で初めて入る：画面の知らせ（security.new_device）が 1 つとメールが 1 通。同じ端末で 2 回目は知らせない", async () => {
    const p = await person("newdev");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const count = async () =>
      Number(
        (
          await admin.query<{ n: string }>(
            "select count(*) as n from notifications where member_id = $1 and event_kind_id = 'security.new_device'",
            [p.memberId],
          )
        ).rows[0]!.n,
      );
    const before = await count();
    mails.length = 0;
    expect((await passkeyLogin(p, a, { counter: 1 }, UA_B)).status).toBe(200);
    expect(await count()).toBe(before + 1);
    expect(mails.filter((m) => m.to === p.email)).toHaveLength(1);
    expect((await passkeyLogin(p, a, { counter: 2 }, UA_B)).status).toBe(200);
    expect(await count()).toBe(before + 1);
  });

  it("K304-API-007 規約の新しい版が出ている × パスキーで入る：そのセッションに同意し直しの印が立つ（パスワードと同じ hook・K-53）", async () => {
    const p = await person("terms");
    const ins = (kind: string) =>
      admin.query(
        "insert into terms_versions (tenant_id, kind, version, url, published_at) values ($1, $2, $3, $4, now())",
        [opsTenant, kind, `${RUN}-v2-${kind}`, `https://kaname.example/${kind}/${RUN}`],
      );
    await ins("terms");
    await ins("privacy");
    try {
      const a = makeAuthenticator();
      await storePasskey(p.userId, a);
      expect((await passkeyLogin(p, a)).status).toBe(200);
      expect((await appSessions(p)).map((s) => s.terms_pending)).toEqual([true]);
    } finally {
      await admin.query("update terms_versions set deleted_at = now() where version like $1", [`${RUN}-v2-%`]);
    }
  });
});

describe("K-304 パスキーで入る：止め（K-303 の 1 か所）", () => {
  it("K304-API-008 人が止められた × パスキーで入る：403・人の止め（K-303 のエラー）。セッションを作らない", async () => {
    const p = await person("suspended");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    await admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [p.memberId]);
    const r = await passkeyLogin(p, a);
    await expectNoEntry(r, p);
    expect(r.status).toBe(403);
    expect((await json(r))["code"]).toBe(codeOf(MSG_MEMBER));
  });

  it("K304-API-009 会社が止められた × パスキーで入る：403・会社の止め（K-303 のエラー）。セッションを作らない", async () => {
    const p = await person("ws");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    await admin.query(
      "insert into subscriptions (tenant_id, status_id, started_at, suspended_at) values ($1, 'active', now(), now())",
      [p.tenantId],
    );
    const r = await passkeyLogin(p, a);
    await expectNoEntry(r, p);
    expect(r.status).toBe(403);
    expect((await json(r))["code"]).toBe(codeOf(MSG_WORKSPACE));
  });

  it("K304-API-010 会社から抜けた × パスキーで入る：403・E-AUTH-007。セッションを作らない", async () => {
    const p = await person("left");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    await admin.query("update members set deleted_at = now() where id = $1", [p.memberId]);
    const r = await passkeyLogin(p, a);
    await expectNoEntry(r, p);
    expect(r.status).toBe(403);
    expect((await json(r))["code"]).toBe("E-AUTH-007");
  });
});

describe("K-304 パスキーで入る：通さない応答", () => {
  it("K304-API-011 パスキーが無い（どこにも置いていない鍵の応答）：4xx でセッションを作らない。答えにメール・名前・人の id を出さない", async () => {
    const p = await person("nokey");
    const text = await expectNoEntry(await passkeyLogin(p, makeAuthenticator()), p);
    for (const s of [p.email, p.userId, "パスキー の人"]) expect(text).not.toContain(s);
  });

  it("K304-API-012 別の鍵で署名した応答（盗んだ credential id だけを使う）：4xx でセッションを作らない", async () => {
    const p = await person("badsig");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    await expectNoEntry(await passkeyLogin(p, a, { key: makeAuthenticator().privateKey }), p);
  });

  it("K304-API-013 署名の回数が戻っている（保存 10・応答 5・写されたパスキーの疑い）：4xx で入れず、security_events に passkey_counter_rollback を 1 行", async () => {
    const p = await person("rollback");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a, 10);
    await expectNoEntry(await passkeyLogin(p, a, { counter: 5 }), p);
    const ev = await admin.query(
      "select 1 from security_events where tenant_id = $1 and kind_id = 'passkey_counter_rollback'",
      [p.tenantId],
    );
    expect(ev.rowCount).toBe(1);
  });

  it("K304-API-014 別のサイトの origin で作った応答：4xx でセッションを作らない", async () => {
    const p = await person("origin");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    await expectNoEntry(await passkeyLogin(p, a, { origin: "https://evil.example" }), p);
  });

  it("K304-API-015 別の rpID（別のサイトの鍵）で作った応答：4xx でセッションを作らない", async () => {
    const p = await person("rpid");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    await expectNoEntry(await passkeyLogin(p, a, { rpId: "evil.example" }), p);
  });

  it("K304-API-016 同じ応答を 2 回送る（使い回し）：1 回目だけ入れる。チャレンジは 1 回で使い終わる", async () => {
    const p = await person("replay");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const o = await options();
    const body = assertion(a, p.userId, { challenge: o.challenge });
    expect((await verify(body, o.token)).status).toBe(200);
    const second = await verify(body, o.token);
    expect(second.status).toBeGreaterThanOrEqual(400);
    expect(await authSessionCount(p)).toBe(1);
  });

  it("K304-API-017 challenge_token を付けない・別のチャレンジの token を付ける：4xx でセッションを作らない", async () => {
    const p = await person("notoken");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const o = await options();
    await expectNoEntry(await verify(assertion(a, p.userId, { challenge: o.challenge }), null), p);
    const other = await options();
    await expectNoEntry(await verify(assertion(a, p.userId, { challenge: o.challenge }), other.token), p);
  });

  it("K304-API-018 チャレンジの期限が切れた（部品の verification の expires_at を過去へ）：4xx でセッションを作らない", async () => {
    const p = await person("expired");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const o = await options();
    await admin.query(
      `update kaname_auth.verification set "expiresAt" = now() - interval '1 second' where value like '%' || $1 || '%'`,
      [o.challenge],
    );
    await expectNoEntry(await verify(assertion(a, p.userId, { challenge: o.challenge }), o.token), p);
  });
});

describe("K-304 閉じた道・正本・関門", () => {
  it("K304-API-019 部品の口のうち Kaname の決まりを通らない道（delete-passkey・update-passkey・list-user-passkeys）：ログイン中でも 404。パスキーは消えない・変わらない", async () => {
    const p = await person("closed");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const t = tokenOf(await passkeyLogin(p, a))!;
    const auth = { authorization: `Bearer ${t}` };
    expect((await req("/api/auth/passkey/delete-passkey", { id: "x" }, auth)).status).toBe(404);
    expect((await req("/api/auth/passkey/update-passkey", { id: "x", name: "y" }, auth)).status).toBe(404);
    expect((await req("/api/auth/passkey/list-user-passkeys", undefined, auth, "GET")).status).toBe(404);
    const left = await admin.query('select name from kaname_auth.passkey where "userId" = $1', [p.userId]);
    expect(left.rows.map((x: { name: string }) => x.name)).toEqual([`${RUN}-鍵`]);
  });

  it("K304-API-020 ログ：credential id・チャレンジ・challenge_token・セッションの印・メールが出ない", async () => {
    const p = await person("log");
    const a = makeAuthenticator();
    await storePasskey(p.userId, a);
    const out: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...x: unknown[]) => void out.push(x.map(String).join(" "))),
    );
    const run = async () => {
      const o = await options();
      const t = tokenOf(await verify(assertion(a, p.userId, { challenge: o.challenge }), o.token));
      return [o.challenge, o.token, t ?? "-none-"];
    };
    const secrets = await run().finally(() => {
      for (const s of spies) s.mockRestore();
    });
    const all = out.join("\n");
    for (const s of [b64u(a.credentialId), ...secrets, p.email]) expect(all).not.toContain(s);
  });

  it("K304-API-021 部品の表：migrateAuth が kaname_auth.passkey を作る（publicKey・userId・credentialID・counter・deviceType・backedUp・transports・createdAt・aaguid・name）", async () => {
    const cols = (
      await admin.query<{ c: string }>(
        "select column_name as c from information_schema.columns where table_schema = 'kaname_auth' and table_name = 'passkey'",
      )
    ).rows.map((x) => x.c);
    expect(cols).toEqual(
      expect.arrayContaining([
        "publicKey",
        "userId",
        "credentialID",
        "counter",
        "deviceType",
        "backedUp",
        "transports",
        "createdAt",
        "aaguid",
        "name",
      ]),
    );
  });

  it("K304-API-022 部品の版：packages/auth の依存に @better-auth/passkey を better-auth と同じ版（1.7.15・幅なし）で足す", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "packages", "auth", "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies["@better-auth/passkey"]).toBe("1.7.15");
  });

  it("K304-DOC-001 キャンバスの AuthQR：Kaname が QR を描かない（ブラウザが QR を出す・answer=fe708d209427 の 2）。QR の絵（viewBox 0 0 21 21）が無く、「ブラウザ」の説明がある", () => {
    const html = readFileSync(join(ROOT, "04_design", "canvas", "AuthQR.dc.html"), "utf8");
    expect(html).not.toContain('viewBox="0 0 21 21"');
    expect(html).toContain("ブラウザ");
  });
});

/** TOTP（RFC 6238）。認証アプリの代わり（terms.test.ts と同じ作り） */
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
