// K-1316「運営の人の本人確認の取り直し（パスキーだけ）」の単体の試験（本物の DB・本物のログインの部品・本番と同じ bootApi）。
// テストの名前の頭の行 ID（K1316-API-…）は 11_tickets/K-1316.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（v1.0.1 のバグ K-1316・staging で決める人が踏んだ）:
//   ・運営の人（role ops）は、顧客の口（auth member）の書く口を「中を見る」の許可があっても呼べない（K-1001）。
//     ただし本人確認の取り直し（stepUp・POST /api/v1/auth/step-up）だけは本人の口なので、運営の人も通す（D-156.2「今の仕組みを使う」）。
//     運営が通れる顧客の口は apps/api/src/contract/ops-self.ts の OPS_SELF_OPS（stepUp とログアウト signOut・K-1564・D-192.2）
//   ・運営の人の取り直しはパスキーだけ（D-128.70・answer=89257512ae53）：体にパスワードがあれば確かめずに 401 STEP_UP_FAILED（E-AUTH-021 の文）・
//     時刻は付けない・失敗の出来事を 1 行残す
//   ・入口の柵は 2 段：役の段（op.ts 317 行）と権限の言葉の段 3.1（stepUp の言葉 self は role member だけ）。どちらも OPS_SELF_OPS の口だけ運営を通す
//     （permissions.ts の self は運営に広げない）。ほかの顧客の口は今までどおり止まる（getMySecurity も 403。だから画面は運営で getMySecurity を読まない）
//   ・体の形の確かめ（空の体・パスキーとパスワードの両方は 422 VALIDATION_ERROR・何も書かない）は運営の分かれ道より前で、顧客と同じ答え
//   ・「中を見る」の許可つきで x-tenant-id に顧客の会社を付けても、取り直しが書くのは運営の人のセッションと運営の会社の出来事だけ
import { describe, expect, it } from "vitest";
import { CATALOG } from "@kaname/errors";
import { OPS_SELF_OPS } from "../../../src/contract/ops-self.js";
import { assertion, setupOps, OPS_TENANT, PW, type Authenticator, type OpsPerson } from "./ops.harness.js";

const o = setupOps("k1316");
const { h } = o;
const STEP_UP = "/api/v1/auth/step-up";
const OPTIONS = "/api/auth/passkey/generate-authenticate-options";

const sessionOf = async (memberId: string) =>
  (
    await h.admin.query<{ step_up_at: Date | null }>(
      "select step_up_at from sessions where member_id = $1 and revoked_at is null order by issued_at desc limit 1",
      [memberId],
    )
  ).rows[0];
const events = async (memberId: string, kind: string) =>
  Number(
    (
      await h.admin.query<{ n: string }>(
        "select count(*)::text as n from security_events where member_id = $1 and kind_id = $2",
        [memberId, kind],
      )
    ).rows[0]!.n,
  );

/** 運営の人をパスキーで入れる（署名の回数 1 を使う。取り直しは 2 から） */
const signedIn = async (tag: string, password = false): Promise<{ p: OpsPerson; a: Authenticator; token: string }> => {
  const p = await o.makeOps(tag, { password });
  const a = await o.addPasskey(p.userId);
  const r = await o.passkeySignIn(p.userId, a);
  expect(r.status, await r.clone().text()).toBe(200);
  return { p, a, token: o.tokenOf(r)! };
};
/** 入った印で取り直しのチャレンジをもらう（K-304 の始めの口） */
const challengeOf = async (token: string) => {
  const r = await o.api("GET", OPTIONS, token);
  expect(r.status, await r.clone().text()).toBe(200);
  const j = (await r.json()) as Record<string, unknown>;
  return { challenge: String(j["challenge"]), token: String(j["challenge_token"]) };
};

describe("K-1316 運営の人の本人確認の取り直し", () => {
  it("K1316-API-001 運営の人 × パスキーで取り直す：始めの口が 200 でチャレンジ・stepUp が 201（step_up_at と valid_until）・セッションに時刻・出来事 step_up が 1 行", async () => {
    const { p, a, token } = await signedIn("pk");
    expect((await sessionOf(p.memberId))?.step_up_at ?? null).toBeNull();
    const c = await challengeOf(token);
    const r = await o.api(
      "POST",
      STEP_UP,
      token,
      { passkey: assertion(a, p.userId, c.challenge, 2) },
      {
        "x-passkey-challenge": c.token,
      },
    );
    expect(r.status, await r.clone().text()).toBe(201);
    const j = (await r.json()) as { data?: { step_up_at?: string; valid_until?: string } };
    expect(typeof j.data?.step_up_at).toBe("string");
    expect(typeof j.data?.valid_until).toBe("string");
    expect((await sessionOf(p.memberId))?.step_up_at).toBeInstanceOf(Date);
    expect(await events(p.memberId, "step_up")).toBe(1);
  });

  it("K1316-API-002 取り直した後、運営の解決が同じ印に新しい時刻（ctx.stepUpAt）を持つ（取り直しの要る運営の口が 15 分通る元・K944-API-004 と同じ道）", async () => {
    const { p, a, token } = await signedIn("then");
    expect((await o.resolve(token))!.ctx.stepUpAt ?? null).toBeNull();
    const c = await challengeOf(token);
    const up = await o.api(
      "POST",
      STEP_UP,
      token,
      { passkey: assertion(a, p.userId, c.challenge, 2) },
      {
        "x-passkey-challenge": c.token,
      },
    );
    expect(up.status, await up.clone().text()).toBe(201);
    const r = await o.resolve(token);
    expect(r!.ctx.role).toBe("ops");
    expect(r!.ctx.stepUpAt).toBeInstanceOf(Date);
  });

  it("K1316-API-003 運営の人 × パスワードの体（パスワードを持つ運営の人で、正しいパスワード）：確かめずに 401 STEP_UP_FAILED・message は E-AUTH-021 の文・時刻は付かない・出来事 step_up_failed が 1 行・step_up は 0", async () => {
    const { p, token } = await signedIn("pw", true);
    const r = await o.api("POST", STEP_UP, token, { password: PW });
    expect(r.status, await r.clone().text()).toBe(401);
    const j = (await r.json()) as { code?: string; message?: string };
    expect(j.code).toBe("STEP_UP_FAILED");
    expect(j.message).toBe(CATALOG["E-AUTH-021"]!.message);
    expect((await sessionOf(p.memberId))?.step_up_at ?? null).toBeNull();
    expect(await events(p.memberId, "step_up_failed")).toBe(1);
    expect(await events(p.memberId, "step_up")).toBe(0);
  });

  it("K1316-API-004 運営の人 × 他人のパスキーの応答：401 STEP_UP_FAILED・時刻は付かない（運営を通しても確かめは弱めない）", async () => {
    const me = await signedIn("me");
    const them = await signedIn("them");
    const c = await challengeOf(me.token);
    const r = await o.api(
      "POST",
      STEP_UP,
      me.token,
      { passkey: assertion(them.a, them.p.userId, c.challenge, 2) },
      { "x-passkey-challenge": c.token },
    );
    expect(r.status, await r.clone().text()).toBe(401);
    expect(((await r.json()) as { code?: string }).code).toBe("STEP_UP_FAILED");
    expect((await sessionOf(me.p.memberId))?.step_up_at ?? null).toBeNull();
  });

  it("K1316-API-005 ほかの顧客の口は運営の人に今までどおり止まる：getMySecurity（GET）は 403 FORBIDDEN・規約の同意（POST）は 403 FORBIDDEN（入口の柵は stepUp と signOut だけを通す・G-02・K-1564）", async () => {
    const { token } = await signedIn("other");
    const sec = await o.api("GET", "/api/v1/me/security", token);
    expect(sec.status, await sec.clone().text()).toBe(403);
    expect(((await sec.json()) as { code?: string }).code).toBe("FORBIDDEN");
    const consent = await o.api("POST", "/api/v1/auth/terms/consent", token, {});
    expect(consent.status, await consent.clone().text()).toBe(403);
    expect(((await consent.json()) as { code?: string }).code).toBe("FORBIDDEN");
  });

  it("K1316-API-006 印なしで取り直す：401 UNAUTHENTICATED（運営を通す柵は、ログインしていない人を通さない）", async () => {
    const r = await o.api("POST", STEP_UP, null, { password: PW });
    expect(r.status, await r.clone().text()).toBe(401);
    expect(((await r.json()) as { code?: string }).code).toBe("UNAUTHENTICATED");
  });

  it("K1316-API-007 運営の人が通れる顧客の口はちょうど stepUp と signOut の 2 つ（増やすときはこの行とチケットで決める・柵を広げない・signOut は K-1564・D-192.2）", () => {
    expect([...OPS_SELF_OPS]).toEqual(["stepUp", "signOut"]);
  });

  it("K1316-API-008 手順 1（出来事と時刻を 1 つの関数で書く app.record_step_up）が落ちる：運営の人 × パスキーの正しい応答でも 201 にせず 500・時刻は付かない・出来事も残らない（1 つの文なので半分だけ書かれない）", async () => {
    const { p, a, token } = await signedIn("broken");
    const fn = `test_break_${h.run
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 12)
      .toLowerCase()}_k1316`;
    await h.admin.query(
      `create function ${fn}() returns trigger language plpgsql as $$ begin if new.member_id::text = '${p.memberId}' and new.kind_id in ('step_up', 'step_up_failed') then raise exception '試験で壊した' using errcode = 'XX000'; end if; return new; end $$`,
    );
    await h.admin.query(`create trigger ${fn} before insert on security_events for each row execute function ${fn}()`);
    try {
      const c = await challengeOf(token);
      const r = await o.api(
        "POST",
        STEP_UP,
        token,
        { passkey: assertion(a, p.userId, c.challenge, 2) },
        {
          "x-passkey-challenge": c.token,
        },
      );
      expect(r.status, await r.clone().text()).toBe(500);
      expect((await sessionOf(p.memberId))?.step_up_at ?? null).toBeNull();
    } finally {
      await h.admin.query(`drop trigger if exists ${fn} on security_events`);
      await h.admin.query(`drop function if exists ${fn}()`);
    }
    expect(await events(p.memberId, "step_up")).toBe(0);
  });

  it("K1316-API-009 運営の人 × 空の体 {}：422 VALIDATION_ERROR（顧客と同じ・分かれ道より前）・時刻なし・出来事 step_up も step_up_failed も 0", async () => {
    const { p, token } = await signedIn("empty");
    const r = await o.api("POST", STEP_UP, token, {});
    expect(r.status, await r.clone().text()).toBe(422);
    expect(((await r.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
    expect((await sessionOf(p.memberId))?.step_up_at ?? null).toBeNull();
    expect([await events(p.memberId, "step_up"), await events(p.memberId, "step_up_failed")]).toEqual([0, 0]);
  });

  it("K1316-API-010 運営の人 × パスキーとパスワードの両方（パスキーは正しい応答・パスワードも正しい）：422 VALIDATION_ERROR・どちらも確かめない・時刻なし・出来事 0", async () => {
    const { p, a, token } = await signedIn("both", true);
    const c = await challengeOf(token);
    const r = await o.api(
      "POST",
      STEP_UP,
      token,
      { password: PW, passkey: assertion(a, p.userId, c.challenge, 2) },
      { "x-passkey-challenge": c.token },
    );
    expect(r.status, await r.clone().text()).toBe(422);
    expect(((await r.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
    expect((await sessionOf(p.memberId))?.step_up_at ?? null).toBeNull();
    expect([await events(p.memberId, "step_up"), await events(p.memberId, "step_up_failed")]).toEqual([0, 0]);
  });

  it("K1316-API-011 顧客の人 × パスキーとパスワードの両方：運営と同じ 422 VALIDATION_ERROR・時刻なし・出来事 0（形の確かめは役に依らない）", async () => {
    const u = await h.makeUser("cust-both");
    const signed = await h.signIn(u.email);
    expect(signed.status, await signed.clone().text()).toBe(201);
    const t = String((await h.json(signed)).data?.["token"]);
    const r = await o.api("POST", STEP_UP, t, { password: PW, passkey: { id: "x" } });
    expect(r.status, await r.clone().text()).toBe(422);
    expect(((await r.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
    expect((await sessionOf(u.memberId))?.step_up_at ?? null).toBeNull();
    expect([await events(u.memberId, "step_up"), await events(u.memberId, "step_up_failed")]).toEqual([0, 0]);
  });

  it("K1316-API-012 運営の人 × 「中を見る」の許可あり × x-tenant-id に顧客の会社 × パスキー：201。時刻が付くのは運営の人のセッションだけ・出来事 step_up は運営の人の 1 行で会社は運営の会社・顧客の会社の出来事とセッションは変わらない。同じ印・同じ頭で顧客の書く口（createTicket）は今までどおり 403 FORBIDDEN", async () => {
    const { p, a, token } = await signedIn("peek");
    const customer = await o.company("k1316 顧客");
    await h.admin.query(
      `insert into support_access_grants (tenant_id, scope, ops_member_id, reason, expires_at)
       select $1, 'read', id, '試験の確かめ', now() + interval '30 minutes' from ops_members where member_id = $2`,
      [customer, p.memberId],
    );
    const snap = async () =>
      (
        await h.admin.query<{ ev: string; st: string }>(
          `select (select count(*) from security_events where tenant_id = $1)::text as ev,
                  (select count(*) from sessions where tenant_id = $1 and step_up_at is not null)::text as st`,
          [customer],
        )
      ).rows[0]!;
    const before = await snap();
    const c = await challengeOf(token);
    const r = await o.api(
      "POST",
      STEP_UP,
      token,
      { passkey: assertion(a, p.userId, c.challenge, 2) },
      {
        "x-passkey-challenge": c.token,
        "x-tenant-id": customer,
      },
    );
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await sessionOf(p.memberId))?.step_up_at).toBeInstanceOf(Date);
    const ev = await h.admin.query<{ tenant_id: string }>(
      "select tenant_id from security_events where member_id = $1 and kind_id = 'step_up'",
      [p.memberId],
    );
    expect(ev.rows.map((x) => x.tenant_id)).toEqual([OPS_TENANT]);
    expect(await snap()).toEqual(before);
    const write = await o.api("POST", "/api/v1/tickets", token, { title: "運営が書く" }, { "x-tenant-id": customer });
    expect(write.status, await write.clone().text()).toBe(403);
    expect(((await write.json()) as { code?: string }).code).toBe("FORBIDDEN");
  });
});
