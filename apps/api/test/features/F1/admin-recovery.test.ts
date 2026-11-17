// K-305「端末をなくした：ワークスペースの管理者に戻してもらうよう頼む」の単体の試験（契約の口 requestAdminRecovery・本物の DB）。
// テストの名前の頭の行 ID（K305-API-…・K305-DB-…）は 11_tickets/K-305.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。間違っていると思ったら、作る人に戻す。
//
// 組み立ては本番と同じ bootApi。管理者へのメールは関門 C6 の差し込み口（mail）に貯める。時刻は眠らずに、DB に過去の行を入れて進める。
// 本人は 2 段階認証を付けた人。パスワードを通った直後の待ちの印は、契約の口 signInWithPassword（K-301）の答えの data.pending。
//
// 試験が決める口の形（K-305 が作る）:
//   POST /api/v1/auth/recovery/admin-request・誰でも・10 回／分／IP・関門 C2 と C6
//     体 { pending }（K-302 の verifySignInCode と同じ欄の名前・知らない欄は 422）。待ちの印が無い・切れた・でたらめ → 401・待ちの印が切れた（K-302 が足すエラー）
//     201 { data: { result, admins } }
//       result "sent"     … 頼んだ。admins は知らせを届けた管理者の数
//       result "already"  … 1 時間の内にもう頼んである（届いている）。何も足さない
//       result "failed"   … 管理者へのメールが送れなかった（受け箱の知らせと頼みの記録は残る）。押し直せる
//       result "no_admin" … 本人のほかに管理者がいない。記録だけ残し、何も送らない（画面は運営が戻す・answer=75dc21e85b2e）
//   管理者：本人が入っている全部のワークスペースの、本人でない管理者（tenant_memberships.role = admin・active）と会社を作った人
//     （members.role_id = owner）。抜けた（deleted_at）・止められた（suspended_at）人には送らない（D-128.141）
//   記録：本人が入っているワークスペースごとに security_events（kind_id admin_recovery_requested・member_id は本人）。
//     メールが送れなかったら同じワークスペースに admin_recovery_send_failed
//   受け箱：管理者ごとに notifications（event_kind_id security.admin_recovery_requested・payload は requester_member_id と url だけ）
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "@kaname/db/migrate";
import { migrateAuth } from "@kaname/auth/migrate";
import { createAuth } from "@kaname/auth";
import { signUp } from "@kaname/auth/signup";
import { enableTotp, signIn, verifyTotp } from "@kaname/auth/two_factor";
import { createPool } from "@kaname/db/pool";
import type { Config } from "@kaname/config";
import type { MailLike } from "@kaname/notify";
import { CATALOG } from "@kaname/errors";
import { bootApi, type BootOptions } from "../../../src/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..", "..");
const DB_PKG = join(ROOT, "packages", "db");
const FEATURE_DIR = join(ROOT, "apps", "api", "src", "features", "F1", "admin-recovery");
const ADMIN = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
const OPS_EMAIL = "ops-k305@example.com";
const RUN = `k305-${Date.now().toString(36)}`;
const PW = "correct-horse-battery-1";
const WEB_UA = "Mozilla/5.0 (K-305 test) Chrome/140";
const SIGN_IN = "/api/v1/auth/sign-in";
const ASK = "/api/v1/auth/recovery/admin-request";
const PENDING_KEY = "pending"; // signInWithPassword の答えの待ちの印の欄（K-301 の SignInResult.pending）
const TF_EXPIRED_MESSAGE = "時間が過ぎました。最初からログインし直してください"; // 待ちの印が切れた（K-302 が足す・番号は文で引く）
const PENDING_EXPIRED = () => {
  const hits = Object.values(CATALOG).filter((e) => e.message === TF_EXPIRED_MESSAGE && /^E-AUTH-\d{3}$/.test(e.id));
  expect(
    hits.map((e) => e.id),
    `errors.json に「${TF_EXPIRED_MESSAGE}」の E-AUTH が 1 件`,
  ).toHaveLength(1);
  return hits[0]!.id;
};
const KIND = "admin_recovery_requested";
const KIND_FAILED = "admin_recovery_send_failed";
const EVENT = "security.admin_recovery_requested";

type Seams = BootOptions & { mail: MailLike; outboundFetch: typeof fetch };
interface SentMail {
  to: string;
  subject: string;
  text: string;
}
const mails: SentMail[] = [];
const failMailTo = new Set<string>();
const fakeMail: MailLike = {
  send: async (m) => {
    if (failMailTo.has(m.to)) return { error: { message: "daily quota exceeded" } };
    mails.push({ to: m.to, subject: m.subject, text: m.text });
    return { error: null };
  },
};
const fakeFetch: typeof fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`K-305 は外に出ない: ${url}`);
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
const nextIp = () => `198.18.5.${(ipSeq = (ipSeq % 250) + 1)}`;
const email = (tag: string) => `${RUN}-${tag}@example.com`;
const req = (method: string, path: string, body?: unknown, ip = nextIp()) =>
  app.app.request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": ip, "user-agent": WEB_UA },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const json = async (r: Response) => (await r.json()) as Record<string, unknown> & { data?: Record<string, unknown> };

interface Person {
  email: string;
  name: string;
  userId: string;
  memberId: string;
  tenantId: string;
}
/** 会社を作って登録した人。所属の行（member）も置く */
const founder = async (tag: string): Promise<Person> => {
  const e = email(tag);
  const name = `頼む人 ${tag}`;
  const r = await signUp(authFixture.auth, { email: e, password: PW, name, companyName: `${RUN}-社-${tag}` });
  const m = (
    await admin.query<{ id: string; tenant_id: string }>("select id, tenant_id from members where auth_user_id = $1", [
      r.userId,
    ])
  ).rows[0]!;
  await admin.query("update sessions set revoked_at = now() where member_id = $1 and revoked_at is null", [m.id]);
  // 会社を作った人は owner。この試験では「管理者」の数を管理者の行だけで数えたいので、owner を外して member にする
  await admin.query("update members set role_id = null where id = $1", [m.id]);
  await admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'active')",
    [m.tenant_id, m.id, r.userId],
  );
  return { email: e, name, userId: r.userId, memberId: m.id, tenantId: m.tenant_id };
};
/** そのワークスペースに人を足す（ログインの部品の利用者と member と所属の行） */
const addPerson = async (tenantId: string, tag: string, role: "admin" | "member") => {
  const e = email(tag);
  const r = await signUp(authFixture.auth, { email: e, password: PW, name: `管理者 ${tag}` });
  const scope = (await admin.query<{ id: string }>("select id from scopes where tenant_id = $1 limit 1", [tenantId]))
    .rows[0]!.id;
  const id = (
    await admin.query<{ id: string }>(
      "insert into members (tenant_id, scope_id, kind_id, display_name, auth_user_id) values ($1, $2, 'human', $3, $4) returning id",
      [tenantId, scope, `管理者 ${tag}`, r.userId],
    )
  ).rows[0]!.id;
  await admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, $4, 'active')",
    [tenantId, id, r.userId, role],
  );
  return { email: e, memberId: id, userId: r.userId };
};
/** 同じ人を別のワークスペースにも入れる（D-125.150。fixture.ts の alsoIn と同じ形） */
const alsoIn = async (p: Person, tag: string) => {
  const co = await founder(`${tag}-owner`);
  const scope = (await admin.query<{ id: string }>("select id from scopes where tenant_id = $1 limit 1", [co.tenantId]))
    .rows[0]!.id;
  const id = (
    await admin.query<{ id: string }>(
      "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', $3) returning id",
      [co.tenantId, scope, p.name],
    )
  ).rows[0]!.id;
  await admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'active')",
    [co.tenantId, id, p.userId],
  );
  return { tenantId: co.tenantId, memberId: id, owner: co };
};
/** 2 段階認証を付ける */
const withTotp = async (p: Person) => {
  const si = await signIn(authFixture.auth, p.email, PW, WEB_UA);
  const h = new Headers({ authorization: `Bearer ${si.token}`, "user-agent": WEB_UA });
  const { totpURI } = await enableTotp(authFixture.auth, h, PW);
  await verifyTotp(authFixture.auth, h, totp(new URL(totpURI).searchParams.get("secret")!));
  await admin.query("update sessions set revoked_at = now() where member_id = $1 and revoked_at is null", [p.memberId]);
};
/** パスワードを通って待ちの印を得る（契約の口 signInWithPassword・K-301） */
const pending = async (p: Person) => {
  const r = await req("POST", SIGN_IN, { email: p.email, password: PW });
  expect(r.status, await r.clone().text()).toBeLessThan(300);
  const t = (await json(r)).data?.[PENDING_KEY];
  expect(typeof t, `答えに data.${PENDING_KEY}`).toBe("string");
  return String(t);
};
const ask = (token: unknown, ip?: string) => req("POST", ASK, token === undefined ? {} : { pending: token }, ip);
const resultOf = async (r: Response) => {
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json(r)).data as { result: string; admins: number };
};
const eventsOf = async (tenantId: string, kind = KIND) =>
  (
    await admin.query<{ member_id: string | null; detail: Record<string, unknown> }>(
      "select member_id, detail from security_events where tenant_id = $1 and kind_id = $2",
      [tenantId, kind],
    )
  ).rows;
const noticesTo = async (memberId: string) =>
  (
    await admin.query<{ payload: Record<string, unknown> }>(
      "select payload from notifications where member_id = $1 and event_kind_id = $2 and deleted_at is null",
      [memberId, EVENT],
    )
  ).rows;
const mailsTo = (e: string) => mails.filter((m) => m.to === e);
/** 2 段階を付けた人と、同じワークスペースの管理者 1 人 */
const setup = async (tag: string) => {
  const p = await founder(tag);
  const adm = await addPerson(p.tenantId, `${tag}-admin`, "admin");
  await withTotp(p);
  return { p, adm };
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

describe("K-305 管理者に頼む：届く", () => {
  it("K305-API-001 待ちの印あり × 頼む：201・result sent・admins 1。管理者の受け箱に 1 つ・メール 1 通・頼みの記録 1 行。本人には送らない", async () => {
    const { p, adm } = await setup("ok");
    mails.length = 0;
    const d = await resultOf(await ask(await pending(p)));
    expect(d).toEqual({ result: "sent", admins: 1 });
    expect(await noticesTo(adm.memberId)).toHaveLength(1);
    expect(mailsTo(adm.email)).toHaveLength(1);
    expect(mailsTo(p.email)).toHaveLength(0);
    expect((await eventsOf(p.tenantId)).map((e) => e.member_id)).toEqual([p.memberId]);
  });

  it("K305-API-002 2 つのワークスペースに入っている人：両方の管理者に届き（D-128.141）、頼みの記録はワークスペースごとに 1 行", async () => {
    const { p, adm } = await setup("multi");
    const b = await alsoIn(p, "multi-b");
    const admB = await addPerson(b.tenantId, "multi-b-admin", "admin");
    mails.length = 0;
    const d = await resultOf(await ask(await pending(p)));
    expect(d).toEqual({ result: "sent", admins: 2 });
    expect(await noticesTo(adm.memberId)).toHaveLength(1);
    expect(await noticesTo(admB.memberId)).toHaveLength(1);
    expect(await eventsOf(p.tenantId)).toHaveLength(1);
    expect((await eventsOf(b.tenantId)).map((e) => e.member_id)).toEqual([b.memberId]);
  });

  it("K305-API-003 本人も管理者・ほかに管理者がいる：ほかの管理者にだけ届く（自分には送らない）", async () => {
    const { p, adm } = await setup("self-admin");
    await admin.query("update tenant_memberships set role = 'admin' where member_id = $1", [p.memberId]);
    mails.length = 0;
    expect(await resultOf(await ask(await pending(p)))).toEqual({ result: "sent", admins: 1 });
    expect(mailsTo(p.email)).toHaveLength(0);
    expect(await noticesTo(p.memberId)).toHaveLength(0);
    expect(mailsTo(adm.email)).toHaveLength(1);
  });

  it("K305-API-004 本人のほかに管理者がいない（1 人のワークスペース）：result no_admin・admins 0。何も送らず、頼みの記録だけ残る（運営が本人を確かめて戻す・D-128.141）", async () => {
    const p = await founder("solo");
    await withTotp(p);
    mails.length = 0;
    expect(await resultOf(await ask(await pending(p)))).toEqual({ result: "no_admin", admins: 0 });
    expect(mails).toHaveLength(0);
    expect(await eventsOf(p.tenantId)).toHaveLength(1);
  });

  it("K305-API-005 会社を作った人（members.role_id = owner）は管理者として届く。抜けた・止められた管理者には届かない", async () => {
    const p = await founder("owner");
    const owner = await addPerson(p.tenantId, "owner-o", "member");
    await admin.query("update members set role_id = 'owner' where id = $1", [owner.memberId]);
    const gone = await addPerson(p.tenantId, "owner-gone", "admin");
    await admin.query("update members set deleted_at = now() where id = $1", [gone.memberId]);
    const stopped = await addPerson(p.tenantId, "owner-stopped", "admin");
    await admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.memberId]);
    await withTotp(p);
    mails.length = 0;
    expect(await resultOf(await ask(await pending(p)))).toEqual({ result: "sent", admins: 1 });
    expect(mailsTo(owner.email)).toHaveLength(1);
    expect(mailsTo(gone.email)).toHaveLength(0);
    expect(mailsTo(stopped.email)).toHaveLength(0);
    expect(await noticesTo(gone.memberId)).toHaveLength(0);
  });
});

describe("K-305 管理者に頼む：二重・時間・失敗", () => {
  it("K305-API-006 届いた後に 1 時間の内にもう一度押す：result already。受け箱・メール・記録は増えない", async () => {
    const { p, adm } = await setup("again");
    await resultOf(await ask(await pending(p)));
    mails.length = 0;
    expect(await resultOf(await ask(await pending(p)))).toEqual({ result: "already", admins: 0 });
    expect(mails).toHaveLength(0);
    expect(await noticesTo(adm.memberId)).toHaveLength(1);
    expect(await eventsOf(p.tenantId)).toHaveLength(1);
  });

  it("K305-API-007 前の頼みが 59 分前なら already、61 分前なら sent（1 時間の境目・DB の now() で比べる）", async () => {
    const { p } = await setup("hour");
    const prior = (minutes: number) =>
      admin.query(
        "insert into security_events (tenant_id, kind_id, member_id, detail, occurred_at) values ($1, $2, $3, '{}'::jsonb, now() - make_interval(mins => $4))",
        [p.tenantId, KIND, p.memberId, minutes],
      );
    await prior(59);
    expect((await resultOf(await ask(await pending(p)))).result).toBe("already");
    const q = await setup("hour-61");
    await admin.query(
      "insert into security_events (tenant_id, kind_id, member_id, detail, occurred_at) values ($1, $2, $3, '{}'::jsonb, now() - interval '61 minutes')",
      [q.p.tenantId, KIND, q.p.memberId],
    );
    expect((await resultOf(await ask(await pending(q.p)))).result).toBe("sent");
  });

  it("K305-API-008 2 つのタブで同時に押す：片方は sent、もう片方は already。記録・受け箱・メールは 1 つずつ", async () => {
    const { p, adm } = await setup("race");
    mails.length = 0;
    const [t1, t2] = [await pending(p), await pending(p)];
    const rs = await Promise.all([ask(t1), ask(t2)]);
    const results = (await Promise.all(rs.map(resultOf))).map((d) => d.result).sort();
    expect(results).toEqual(["already", "sent"]);
    expect(await eventsOf(p.tenantId)).toHaveLength(1);
    expect(await noticesTo(adm.memberId)).toHaveLength(1);
    expect(mailsTo(adm.email)).toHaveLength(1);
  });

  it("K305-API-009 管理者へのメールが送れない：result failed（送れたと言わない）。頼みの記録と送れなかった記録が残り、受け箱の知らせは残る", async () => {
    const { p, adm } = await setup("mailfail");
    failMailTo.add(adm.email);
    try {
      expect((await resultOf(await ask(await pending(p)))).result).toBe("failed");
    } finally {
      failMailTo.delete(adm.email);
    }
    expect(await eventsOf(p.tenantId)).toHaveLength(1);
    expect(await eventsOf(p.tenantId, KIND_FAILED)).toHaveLength(1);
    expect(await noticesTo(adm.memberId)).toHaveLength(1);
  });

  it("K305-API-010 送れなかった後にもう一度押す：送り直して sent。受け箱の知らせは 1 つのまま（二重に出ない）", async () => {
    const { p, adm } = await setup("retry");
    failMailTo.add(adm.email);
    try {
      expect((await resultOf(await ask(await pending(p)))).result).toBe("failed");
    } finally {
      failMailTo.delete(adm.email);
    }
    mails.length = 0;
    expect((await resultOf(await ask(await pending(p)))).result).toBe("sent");
    expect(mailsTo(adm.email)).toHaveLength(1);
    expect(await noticesTo(adm.memberId)).toHaveLength(1);
  });
});

describe("K-305 管理者に頼む：入れない入口・入力・守り", () => {
  it(`K305-API-011 待ちの印なしで直に呼ぶ：401・待ちの印が切れた（K-302 のエラー）。知らせも記録も作らない`, async () => {
    const before = Number(
      (await admin.query<{ n: string }>("select count(*) as n from security_events where kind_id = $1", [KIND]))
        .rows[0]!.n,
    );
    const r = await ask(undefined);
    expect(r.status, await r.clone().text()).toBe(401);
    expect((await json(r))["code"]).toBe(PENDING_EXPIRED());
    const after = Number(
      (await admin.query<{ n: string }>("select count(*) as n from security_events where kind_id = $1", [KIND]))
        .rows[0]!.n,
    );
    expect(after).toBe(before);
  });

  it(`K305-API-012 待ちの印が切れた（5 分を過ぎた）・でたらめの印：401・待ちの印が切れた（K-302 のエラー）。管理者に何も届かない`, async () => {
    const { p, adm } = await setup("expired");
    const t = await pending(p);
    await admin.query(
      `update kaname_auth.verification set "expiresAt" = now() - interval '1 second' where value like '%' || $1 || '%'`,
      [p.userId],
    );
    for (const tok of [t, "garbage-token-0000"]) {
      const r = await ask(tok);
      expect(r.status, await r.clone().text()).toBe(401);
      expect((await json(r))["code"]).toBe(PENDING_EXPIRED());
    }
    expect(await noticesTo(adm.memberId)).toHaveLength(0);
    expect(await eventsOf(p.tenantId)).toHaveLength(0);
  });

  it("K305-API-013 体に知らない欄・印が文字でない：422。何も書かない", async () => {
    const { p } = await setup("input");
    const t = await pending(p);
    expect((await req("POST", ASK, { pending: t, member_id: p.memberId })).status).toBe(422);
    expect((await req("POST", ASK, { pending: 12345 })).status).toBe(422);
    expect(await eventsOf(p.tenantId)).toHaveLength(0);
  });

  it("K305-API-014 1 分に 11 回（同じ IP）：11 回目は 429・待つ秒数（retry_after_sec）", async () => {
    const ip = nextIp();
    for (let i = 0; i < 10; i++) expect((await ask("garbage", ip)).status, `${i + 1} 回目`).toBe(401);
    const r = await ask("garbage", ip);
    expect(r.status).toBe(429);
    expect(Number((await json(r))["retry_after_sec"])).toBeGreaterThan(0);
  });

  it("K305-API-015 管理者へのメールと受け箱の中身：頼んだ人の名前とメンバーの画面へのリンクだけ。パスワード・コード・待ちの印・IP・頼んだ人のメールを入れない", async () => {
    const { p, adm } = await setup("body");
    mails.length = 0;
    const t = await pending(p);
    await resultOf(await ask(t, "192.0.2.205"));
    const m = mailsTo(adm.email)[0]!;
    expect(m.text).toContain(p.name);
    expect(m.text).toContain(`/members/${p.memberId}`);
    for (const s of [PW, t, "192.0.2.205", p.email]) expect(`${m.subject}\n${m.text}`).not.toContain(s);
    const n = (await noticesTo(adm.memberId))[0]!;
    expect(Object.keys(n.payload).sort()).toEqual(["requester_member_id", "url"]);
    expect(n.payload["url"]).toBe(`/members/${p.memberId}`);
  });

  it("K305-API-016 ログ：頼んだ人と管理者のメール・待ちの印・IP が出ない", async () => {
    const { p, adm } = await setup("log");
    const t = await pending(p);
    const out: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void out.push(a.map(String).join(" "))),
    );
    try {
      await resultOf(await ask(t, "192.0.2.206"));
    } finally {
      for (const s of spies) s.mockRestore();
    }
    const all = out.join("\n");
    for (const s of [p.email, adm.email, t, "192.0.2.206"]) expect(all).not.toContain(s);
  });

  it("K305-API-017 頼みを書く関数が使えない（実行の権限を一時的に外す）：500 か 503・E-PAGE-003。メールも受け箱も作らない", async () => {
    const { p, adm } = await setup("down");
    const t = await pending(p);
    const oid = (
      await admin.query<{ sig: string }>(
        "select p.oid::regprocedure::text as sig from pg_proc p where p.proname = 'request_admin_recovery' and p.pronamespace = 'app'::regnamespace",
      )
    ).rows[0]!.sig;
    mails.length = 0;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await admin.query(`revoke execute on function ${oid} from kaname_app`);
    try {
      const r = await ask(t);
      expect([500, 503], await r.clone().text()).toContain(r.status);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await admin.query(`grant execute on function ${oid} to kaname_app`);
      spy.mockRestore();
    }
    expect(mails).toHaveLength(0);
    expect(await noticesTo(adm.memberId)).toHaveLength(0);
  });
});

describe("K-305 関数・関門・契約", () => {
  it("K305-DB-001 頼みを書く関数 app.request_admin_recovery：kaname_app は呼べ、誰でも（PUBLIC）は呼べない", async () => {
    const f = (
      await admin.query<{ acl: string | null; ok: boolean }>(
        `select p.proacl::text as acl, has_function_privilege('kaname_app', p.oid, 'execute') as ok
           from pg_proc p where p.proname = 'request_admin_recovery' and p.pronamespace = 'app'::regnamespace`,
      )
    ).rows;
    expect(f).toHaveLength(1);
    expect(f[0]!.ok).toBe(true);
    expect(f[0]!.acl ?? "").not.toMatch(/(^|[{,])=X/);
  });

  it("K305-API-018 関門：振る舞いは apps/api/src/features/F1/admin-recovery/ にあり、生の pg を使わない（関門 C2）。メールは送出の口（関門 C6）からだけ", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && !/\.test\.ts$/.test(f)) files.push(p);
      }
    };
    expect(() => walk(FEATURE_DIR)).not.toThrow();
    const src = files.map((f) => readFileSync(f, "utf8")).join("\n");
    expect(src).not.toMatch(/from\s+["']pg["']/);
    expect(src).not.toMatch(/from\s+["']resend["']/);
    expect(src).toContain("app.request_admin_recovery");
  });

  it("K305-API-019 契約：requestAdminRecovery の関門に C6、401 に待ちの印が切れた（K-302 のエラー）、答えの型 AdminRecoveryResult（08_api/endpoints.json）", () => {
    const eps = (
      JSON.parse(readFileSync(join(ROOT, "08_api", "endpoints.json"), "utf8")) as {
        endpoints: Record<string, unknown>[];
      }
    ).endpoints;
    const ep = eps.find((e) => e["operation_id"] === "requestAdminRecovery")!;
    expect(ep["choke_points"]).toEqual(expect.arrayContaining(["C2", "C6"]));
    expect(JSON.stringify(ep["outputs_4xx"])).toContain(PENDING_EXPIRED());
    expect(String((ep["outputs_2xx"] as { body: string }).body)).toMatch(/AdminRecovery/);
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
