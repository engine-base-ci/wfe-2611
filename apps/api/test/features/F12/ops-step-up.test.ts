// K-1316「運営の人の本人確認の取り直し（パスキーだけ）」の単体の試験（本物の DB・本物のログインの部品・本番と同じ bootApi）。
// テストの名前の頭の行 ID（K1316-API-…）は 11_tickets/K-1316.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（v1.0.1 のバグ K-1316・staging で決める人が踏んだ）:
//   ・運営の人（role ops）は、顧客の口（auth member）の書く口を「中を見る」の許可があっても呼べない（K-1001）。
//     ただし本人確認の取り直し（stepUp・POST /api/v1/auth/step-up）だけは本人の口なので、運営の人も通す（D-156.2「今の仕組みを使う」）。
//     運営が通れる顧客の口は apps/api/src/contract/ops-self.ts の OPS_SELF_OPS（stepUp だけ）
//   ・運営の人の取り直しはパスキーだけ（D-128.70・answer=89257512ae53）：体にパスワードがあれば確かめずに 401 STEP_UP_FAILED（E-AUTH-021 の文）・
//     時刻は付けない・失敗の出来事を 1 行残す
//   ・ほかの顧客の口は今までどおり止まる（getMySecurity も 403。だから画面は運営で getMySecurity を読まない）
import { describe, expect, it } from "vitest";
import { CATALOG } from "@kaname/errors";
import { OPS_SELF_OPS } from "../../../src/contract/ops-self.js";
import { assertion, setupOps, PW, type Authenticator, type OpsPerson } from "./ops.harness.js";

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

  it("K1316-API-005 ほかの顧客の口は運営の人に今までどおり止まる：getMySecurity（GET）は 403 FORBIDDEN・規約の同意（POST）は 403 FORBIDDEN（入口の柵は stepUp だけを通す・G-02）", async () => {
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

  it("K1316-API-007 運営の人が通れる顧客の口はちょうど stepUp の 1 つ（増やすときはこの行とチケットで決める・柵を広げない）", () => {
    expect([...OPS_SELF_OPS]).toEqual(["stepUp"]);
  });

  it("K1316-API-008 手順 1（出来事と時刻を 1 つの関数で書く app.record_step_up）が落ちる：運営の人 × パスキーの正しい応答でも 201 にせず 500・時刻は付かない・出来事も残らない（1 つの文なので半分だけ書かれない）", async () => {
    const { p, a, token } = await signedIn("broken");
    const fn = `test_break_${h.run
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 12)
      .toLowerCase()}_k1316`;
    await h.admin.query(
      `create function ${fn}() returns trigger language plpgsql as $$ begin if new.member_id::text = '${p.memberId}' then raise exception '試験で壊した' using errcode = 'XX000'; end if; return new; end $$`,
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
});
