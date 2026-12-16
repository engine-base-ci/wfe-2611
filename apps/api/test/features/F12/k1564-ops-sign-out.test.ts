// K-1564「運営の人のセッションでログアウトの口（signOut・POST /api/v1/auth/sign-out）が 403 になり、付けるだけのセッションが閉じない」の直しの試験
//   （本物の DB・本物のログインの部品・本番と同じ bootApi・土台 ops.harness.ts）。
// テストの名前の頭の行 ID（K1564-API-…）は 11_tickets/K-1564.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（D-192.2・answer=7da2c38af2a3）:
//   ・運営の人のセッション（パスキーで入った 'ops'・パスキーを付けるだけの 'setup' のどちらも）で signOut が 201 { data: { signed_out: true } }。
//     閉じ方は顧客のログアウト（K-306）と同じ：認証側のセッションを消し、sessions の行を revoked_at と理由 logout で閉じる。その画面のセッションだけ
//   ・閉じた印で運営の外枠の口（getOpsShell・GET /api/v1/ops/shell）は 401（閉じる前の付けるだけのセッションでは 403 MFA_REQUIRED）
//   ・運営が通れる会社の人の口は OPS_SELF_OPS（stepUp と signOut）だけ。ほかの会社の人の書く口は今までどおり 403 FORBIDDEN・何も書かない
//   ・ログアウトは運営の記録（ops_audit_events）にも会社の記録（audit_events）にも書かない（顧客のログアウトと同じ・D-156.3 の記録は別の会社を触る書く関数だけ）
import { afterAll, describe, expect, it } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { Hono } from "hono";
import { ENDPOINTS, type EndpointDef } from "@kaname/contracts";
import type { Repository } from "@kaname/db/repository";
import type { ContractDeps } from "../../../src/contract/deps.js";
import { op } from "../../../src/contract/op.js";
import { OPS_SELF_OPS } from "../../../src/contract/ops-self.js";
import type { Vars } from "../../../src/middleware/tenant.js";
import { msg, SIGN_OUT, UA_WIN } from "../F1/login.harness.js";
import { setupOps, OPS_TENANT, type OpsPerson } from "./ops.harness.js";

const o = setupOps("k1564");
const { h } = o;
const OPS_SHELL = "/api/v1/ops/shell";
const SETUP = "/api/v1/auth/ops-setup";
const TERMS_CONSENT = "/api/v1/auth/terms/consent";
const TWO_FACTOR_ENABLE = "/api/v1/me/two-factor/enable";

// 付けるだけのリンク（ops_setup_links）は ops_members を指すので、土台の後片付け（ops_members を消す）より先に消す（vitest 3 の afterAll は後に足した物が先）
const madeMembers: string[] = [];
afterAll(async () => {
  if (!madeMembers.length) return;
  await h.admin.query(
    "delete from ops_setup_links where ops_member_id in (select id from ops_members where member_id = any($1::uuid[]))",
    [madeMembers],
  );
  await h.admin.query("delete from ops_members where member_id = any($1::uuid[])", [madeMembers]);
});

/** 運営の人を作る（できること 9 つ・パスキー 1 つ） */
const person = async (tag: string) => {
  const p = await o.makeOps(tag);
  madeMembers.push(p.memberId);
  const a = await o.addPasskey(p.userId);
  return { p, a };
};
/** パスキーで入った運営のセッションの印（入り方 passkey） */
const passkeySession = async (p: OpsPerson, a: Awaited<ReturnType<typeof o.addPasskey>>, ua?: string) => {
  const r = await o.passkeySignIn(p.userId, a, ua);
  expect(r.status, await r.clone().text()).toBe(200);
  return o.tokenOf(r)!;
};
/** パスキーを付けるだけのセッションの印（入り方 ops_setup）。リンクの行を直に置き、本物の口 startOpsSetup で開く */
const setupSession = async (p: OpsPerson) => {
  const link = randomBytes(32).toString("base64url"); // 43 字
  await h.admin.query(
    "insert into ops_setup_links (ops_member_id, token_hash, expires_at) select id, $2, now() + interval '1 day' from ops_members where member_id = $1",
    [p.memberId, createHash("sha256").update(link).digest("hex")],
  );
  // 後の口と同じ名乗り（UA_MAC）で開く（名乗りが替わると見張りが device_changed で閉じる・K-20）。この回の開きは 7 回（002・003・007・008・012・013・016）で、1 分に 10 回の上限の内（7 < 10）
  const r = await o.api("POST", SETUP, null, { token: link });
  expect(r.status, await r.clone().text()).toBe(201);
  return String(((await h.json(r)).data ?? {})["token"]);
};
/** 印の認証側のセッションの id。パスキーで入った印は「token.署名」の形なので、前の半分で引く（F1/passkeys.test.ts と同じ） */
const authIdOf = async (token: string) =>
  (await h.admin.query<{ id: string }>("select id from kaname_auth.session where token = $1", [token.split(".")[0]]))
    .rows[0]!.id;
const authRow = async (authSessionId: string) =>
  (await h.admin.query("select 1 from kaname_auth.session where id = $1", [authSessionId])).rowCount ?? 0;
const row = async (authSessionId: string) =>
  (
    await h.admin.query<{ revoked_at: Date | null; revoke_reason_id: string | null; login_kind: string | null }>(
      "select revoked_at, revoke_reason_id, login_kind from sessions where auth_session_id = $1",
      [authSessionId],
    )
  ).rows[0];
const signOut = (token: string, body: unknown = {}, headers: Record<string, string> = {}) =>
  o.api("POST", SIGN_OUT, token, body, headers);
const countOf = async (sql: string, args: unknown[]) =>
  Number((await h.admin.query<{ n: string }>(sql, args)).rows[0]!.n);

describe("K-1564 運営の人のログアウト：セッションの種類 × 入口", () => {
  it("K1564-API-001 パスキーで入った運営のセッション × ログアウト：201・{ signed_out: true }。認証側のセッションが消え、sessions の行は revoked_at と理由 logout。解決は null・外枠の口（getOpsShell）は 401", async () => {
    const { p, a } = await person("pk");
    const t = await passkeySession(p, a);
    const id = await authIdOf(t);
    expect((await o.api("GET", OPS_SHELL, t)).status, "閉じる前は外枠が読める").toBe(200);
    const r = await signOut(t);
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await h.json(r)).data).toEqual({ signed_out: true });
    expect(await authRow(id)).toBe(0);
    const x = await row(id);
    expect(x?.revoked_at).not.toBeNull();
    expect(x?.revoke_reason_id).toBe("logout");
    expect(await o.resolve(t)).toBeNull();
    const shell = await o.api("GET", OPS_SHELL, t);
    expect(shell.status).toBe(401);
    expect((await h.json(shell))["code"]).toBe("UNAUTHENTICATED");
  });

  it("K1564-API-002 パスキーを付けるだけのセッション（/ops/setup の印・入り方 ops_setup）× パスキーを付けた後にログアウト：201。行は理由 logout で閉じ、同じ印の外枠の口は 403 MFA_REQUIRED から 401 に変わる", async () => {
    const { p } = await person("setup");
    const s = await setupSession(p);
    const id = await authIdOf(s);
    expect((await row(id))?.login_kind).toBe("ops_setup");
    const before = await o.api("GET", OPS_SHELL, s);
    expect(before.status).toBe(403);
    expect((await h.json(before))["code"]).toBe("MFA_REQUIRED");
    await o.addPasskey(p.userId); // 画面が付け終えた後に閉じる（use-ops-setup.ts の closeSession と同じ順）
    const r = await signOut(s);
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await h.json(r)).data).toEqual({ signed_out: true });
    expect(await authRow(id)).toBe(0);
    expect((await row(id))?.revoke_reason_id).toBe("logout");
    const after = await o.api("GET", OPS_SHELL, s);
    expect(after.status).toBe(401);
    expect((await h.json(after))["code"]).toBe("UNAUTHENTICATED");
  });

  it("K1564-API-003 その画面のセッションだけ閉じる：同じ運営の人の付けるだけのセッションを閉じても、パスキーで入った 2 つのブラウザのセッションは入ったまま（行の revoked_at は空）", async () => {
    const { p, a } = await person("only-this");
    const mac = await passkeySession(p, a);
    const win = await passkeySession(p, a, UA_WIN);
    const s = await setupSession(p);
    expect((await signOut(s)).status).toBe(201);
    expect(await o.resolve(mac), "Mac のブラウザは入ったまま").not.toBeNull();
    expect(await o.resolve(win, UA_WIN), "Windows のブラウザは入ったまま").not.toBeNull();
    expect((await row(await authIdOf(mac)))?.revoked_at ?? null).toBeNull();
    expect((await row(await authIdOf(win)))?.revoked_at ?? null).toBeNull();
    expect((await o.api("GET", OPS_SHELL, mac)).status).toBe(200);
  });

  it("K1564-API-004 閉じた印でもう一度ログアウト：401・UNAUTHENTICATED。閉じた行は書き換えない（revoked_at・理由がそのまま）", async () => {
    const { p, a } = await person("again");
    const t = await passkeySession(p, a);
    const id = await authIdOf(t);
    expect((await signOut(t)).status).toBe(201);
    const closed = await row(id);
    const again = await signOut(t);
    expect(again.status).toBe(401);
    expect((await h.json(again))["code"]).toBe("UNAUTHENTICATED");
    expect(await row(id)).toEqual(closed);
  });

  it("K1564-API-005 x-tenant-id に顧客の会社を付けてログアウト：201。閉じるのは運営の人のセッションだけで、運営の記録（ops_audit_events）と会社の記録（audit_events）は増えない", async () => {
    const { p, a } = await person("tenant");
    const company = await o.company("K-1564 の会社");
    const t = await passkeySession(p, a);
    const id = await authIdOf(t);
    const opsAudit = () =>
      countOf("select count(*)::text as n from ops_audit_events where ops_member_id = $1", [p.memberId]);
    const tenantAudit = () => countOf("select count(*)::text as n from audit_events where tenant_id = $1", [company]);
    const closedInCompany = () =>
      countOf("select count(*)::text as n from sessions where tenant_id = $1 and revoked_at is not null", [company]);
    const [oa, ta] = [await opsAudit(), await tenantAudit()];
    const r = await signOut(t, {}, { "x-tenant-id": company });
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await row(id))?.revoke_reason_id).toBe("logout");
    expect(await opsAudit()).toBe(oa);
    expect(await tenantAudit()).toBe(ta);
    expect(await closedInCompany()).toBe(0);
  });
});

describe("K-1564 運営の人のログアウト：入力・時間・失敗・守り", () => {
  it("K1564-API-006 知らない欄（all: true・session_id）：422・VALIDATION_ERROR。セッションは閉じない（運営の分かれ道の 403 でなく、顧客と同じ入力の答え）", async () => {
    const { p, a } = await person("unknown");
    const t = await passkeySession(p, a);
    const id = await authIdOf(t);
    for (const body of [{ all: true }, { session_id: id }]) {
      const r = await signOut(t, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect((await h.json(r))["code"]).toBe("VALIDATION_ERROR");
    }
    expect(await o.resolve(t)).not.toBeNull();
    expect((await row(id))?.revoked_at ?? null).toBeNull();
  });

  it("K1564-API-007 同じ印で同時に 2 回：どちらも 201 か 401（500 にならない）・少なくとも 1 つは 201。行は理由 logout で 1 回だけ閉じる", async () => {
    const { p } = await person("double");
    const s = await setupSession(p);
    const id = await authIdOf(s);
    const st = (await Promise.all([signOut(s), signOut(s)])).map((r) => r.status);
    for (const x of st) expect([201, 401]).toContain(x);
    expect(st).toContain(201);
    expect((await row(id))?.revoke_reason_id).toBe("logout");
    expect(await authRow(id)).toBe(0);
  });

  it("K1564-API-008 閉じる所（sessions の書き換え）で失敗：500・E-PAGE-003（文は errors.json）。半分だけ閉じない（認証側のセッションも残り、その印でまだ解ける・押し直せば 201）", async () => {
    const { p } = await person("fail");
    const s = await setupSession(p);
    const id = await authIdOf(s);
    await h.admin.query(`create or replace function app.k1564_down() returns trigger language plpgsql as $$
      begin if new.auth_session_id = '${id}' and new.revoked_at is not null then raise exception 'K-1564 の試験：閉じられない'; end if; return new; end $$`);
    await h.admin.query(
      "create trigger k1564_down before update on sessions for each row execute function app.k1564_down()",
    );
    let r: Response | undefined;
    try {
      await h.captureLogs(async () => {
        r = await signOut(s);
      });
    } finally {
      await h.admin.query("drop trigger if exists k1564_down on sessions");
      await h.admin.query("drop function if exists app.k1564_down()");
    }
    expect(r!.status).toBe(500);
    const j = await h.json(r!);
    expect(j["code"]).toBe("E-PAGE-003");
    expect(j["message"]).toBe(msg("E-PAGE-003"));
    expect(await authRow(id)).toBe(1);
    expect(await o.resolve(s)).not.toBeNull();
    expect((await row(id))?.revoked_at ?? null).toBeNull();
    expect((await signOut(s)).status, "押し直せば閉じる").toBe(201);
  });

  it("K1564-API-009 守り：運営の人の印で、ほかの会社の人の本人の書く口（規約の同意 consentToTerms・2 段階を付ける startTwoFactor）は x-tenant-id の有り無しとも 403・FORBIDDEN。セッションは閉じない", async () => {
    const { p, a } = await person("guard");
    const company = await o.company("K-1564 の守りの会社");
    const t = await passkeySession(p, a);
    for (const path of [TERMS_CONSENT, TWO_FACTOR_ENABLE])
      for (const head of [{}, { "x-tenant-id": company }]) {
        const r = await o.api("POST", path, t, {}, head);
        expect(r.status, `${path} ${JSON.stringify(head)}`).toBe(403);
        expect((await h.json(r))["code"]).toBe("FORBIDDEN");
      }
    expect(await o.resolve(t)).not.toBeNull();
  });

  it("K1564-API-010 外された運営の人（ops_members.revoked_at）の印でログアウト：401・UNAUTHENTICATED（入口で解けない）。sessions の行は logout に書き換えない", async () => {
    const { p, a } = await person("removed");
    const t = await passkeySession(p, a);
    const id = await authIdOf(t);
    await h.admin.query("update ops_members set revoked_at = now() where member_id = $1 and tenant_id = $2", [
      p.memberId,
      OPS_TENANT,
    ]);
    const r = await signOut(t);
    expect(r.status).toBe(401);
    expect((await h.json(r))["code"]).toBe("UNAUTHENTICATED");
    expect((await row(id))?.revoke_reason_id ?? null).not.toBe("logout");
  });

  it("K1564-API-011 運営の人が通れる会社の人の口はちょうど stepUp と signOut の 2 つ（増やすときはこの行とチケットで決める・柵を広げない）", () => {
    expect([...OPS_SELF_OPS].sort()).toEqual(["signOut", "stepUp"]);
  });

  it("K1564-API-012 ログ：運営の人のログアウトの間（成功・閉じた印）に、セッションの印がログに出ない", async () => {
    const { p } = await person("log");
    const s = await setupSession(p);
    const logs = await h.captureLogs(async () => {
      await signOut(s);
      await signOut(s);
    });
    expect(logs).not.toContain(s);
  });

  it("K1564-API-013 時間：付けるだけのセッションでログインから 20 分後（取り直しの 15 分の外・取り直しの時刻なし）にログアウト：201（ログアウトは取り直しを求めない）・行は理由 logout", async () => {
    const { p } = await person("late");
    const s = await setupSession(p);
    const id = await authIdOf(s);
    await h.admin.query(`update kaname_auth.session set "createdAt" = now() - interval '20 minutes' where id = $1`, [
      id,
    ]);
    await h.admin.query("update sessions set step_up_at = null where auth_session_id = $1", [id]);
    const r = await signOut(s);
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await row(id))?.revoke_reason_id).toBe("logout");
  });

  it("K1564-API-016 手順 S2（認証側のセッションを消す）の失敗：500・E-PAGE-003。S1 で閉じた sessions の行は戻さない（理由 logout のまま・その印は解けず外枠の口は 401）", async () => {
    const { p } = await person("s2-fail");
    const s = await setupSession(p);
    const id = await authIdOf(s);
    await h.admin.query(`create or replace function app.k1564_keep() returns trigger language plpgsql as $$
      begin if old.id = '${id}' then raise exception 'K-1564 の試験：消せない'; end if; return old; end $$`);
    await h.admin.query(
      "create trigger k1564_keep before delete on kaname_auth.session for each row execute function app.k1564_keep()",
    );
    let r: Response | undefined;
    try {
      await h.captureLogs(async () => {
        r = await signOut(s);
      });
    } finally {
      await h.admin.query("drop trigger if exists k1564_keep on kaname_auth.session");
      await h.admin.query("drop function if exists app.k1564_keep()");
    }
    expect(r!.status).toBe(500);
    expect((await h.json(r!))["code"]).toBe("E-PAGE-003");
    expect((await row(id))?.revoke_reason_id).toBe("logout");
    expect(await o.resolve(s)).toBeNull();
    expect((await o.api("GET", OPS_SHELL, s)).status).toBe(401);
  });
});

/** 入口だけのアプリ（apps/api/src/contract/authz.test.ts の appFor と同じ形）：運営の文脈で 1 つの口を呼び、振る舞いに届いたかを返す */
const OPS_USER = "0193c5a0-0000-7000-8000-000000001564";
const probe = async (e: EndpointDef, opsAllowed: boolean): Promise<{ status: number; reached: boolean }> => {
  let reached = false;
  const repo = {
    opsAllowed: async () => opsAllowed,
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
  const app = new Hono<Vars>();
  app.use("*", async (c, next) => {
    c.set("ctx", { tenantId: null, userId: OPS_USER, role: "ops", stepUpAt: new Date() });
    c.set("repo", repo);
    await next();
  });
  const m = e.method.toLowerCase() as "get" | "post" | "patch" | "delete" | "put";
  app[m](e.path, op(deps, e.operationId));
  const url = e.path.replace(/:(\w+)/g, (_, n: string) => (e.uuidParams.includes(n) ? OPS_USER : `x-${n}`));
  const init: RequestInit = { method: e.method, headers: { "content-type": "application/json" } };
  if (e.method === "POST" || e.method === "PATCH" || e.method === "PUT") init.body = "{}";
  const r = await app.request(url, init);
  return { status: r.status, reached };
};

describe("K-1564 入口の柵（入口だけのアプリ・契約の全 API）", () => {
  it("K1564-API-014 ログアウト（signOut）× 運営 ×「中を見る」の許可なし：役の段と権限の言葉の段（3.1）を通り、振る舞いに届く（入口の 403 にならない）", async () => {
    const e = ENDPOINTS.find((x) => x.operationId === "signOut")!;
    expect(e.auth).toBe("member");
    const r = await probe(e, false);
    expect(r.status).toBe(418);
    expect(r.reached).toBe(true);
  });

  // 運営が会社の人の書く口を呼ぶのは「中を見る」の許可があっても 403（D-125.128・K-1001）。signOut を足しても、OPS_SELF_OPS のほかの書く口は 1 つも開かない
  it.each(
    ENDPOINTS.filter((e) => e.auth === "member" && e.method !== "GET" && !OPS_SELF_OPS.has(e.operationId)).map(
      (e) => [`${e.method} ${e.path}`, e] as const,
    ),
  )("K1564-API-015 %s：運営は「中を見る」の許可があっても書く口で止まる", async (_name, e) => {
    const r = await probe(e, true);
    expect(r.status).toBe(403);
    expect(r.reached).toBe(false);
  });
});
