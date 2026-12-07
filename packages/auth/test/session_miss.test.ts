// K-1545：画面のログインの解決（createSessionResolver）が null を返したとき、どの理由で解けなかったかを要求の頭（Headers）ごとに覚える。
//   理由の種は 3 つ（部品のセッションが無い・session_check の行が無い・運営の印が許さない値）。覚えるのは理由と id の伏せた形（#＋sha256 の頭 12 桁）だけ。
//   DB にはつながない（部品と DB の口を偽の物にする）。行 K1545-AU-001〜007
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import type pg from "pg";
import type { Auth } from "../src/index.js";
import { carrySessionMiss, createSessionResolver, idTag, sessionMissOf } from "../src/resolver.js";

const USER = "user-1545-aaaa";
const SESSION = "auth-session-1545-bbbb";
const MEMBER = "11111111-2222-4333-8444-555555555555";
const TOKEN = "tok-SECRET-1545-must-not-leak";

const fakeAuth = (session: unknown): Auth => ({ api: { getSession: async () => session } }) as unknown as Auth;
const fakePool = (rows: unknown[]): pg.Pool => ({ query: async () => ({ rows }) }) as unknown as pg.Pool;
const live = { session: { id: SESSION, createdAt: new Date() }, user: { id: USER } };
const headers = () =>
  new Headers({
    authorization: `Bearer ${TOKEN}`,
    "user-agent": "Mozilla/5.0 Chrome/130.0",
    "x-forwarded-for": "10.93.1.2",
  });
const row = (o: Record<string, unknown>) => ({
  session_id: "s-1",
  member_id: MEMBER,
  tenant_id: "t-1",
  at: null,
  terms: false,
  mfa: false,
  ops: null,
  stopped: false,
  role: "member",
  ...o,
});

describe("K-1545 解けなかった理由を覚える（createSessionResolver）", () => {
  it("K1545-AU-001 idTag：# と sha256 の 16 進の頭 12 桁。同じ id は同じ印・違う id は違う印・元の字を含まない", () => {
    const want = `#${createHash("sha256").update(MEMBER).digest("hex").slice(0, 12)}`;
    expect(idTag(MEMBER)).toBe(want);
    expect(idTag(MEMBER)).toMatch(/^#[0-9a-f]{12}$/);
    expect(idTag(USER)).not.toBe(idTag(MEMBER));
    expect(idTag(MEMBER)).not.toContain(MEMBER.slice(0, 8));
  });

  it("K1545-AU-002 部品のセッションが無い（getSession が null）：null を返し、理由 auth_session_missing・member と auth_user は null", async () => {
    const h = headers();
    let queried = 0;
    const pool = { query: async () => ((queried += 1), { rows: [] }) } as unknown as pg.Pool;
    expect(await createSessionResolver(fakeAuth(null), pool)(h)).toBeNull();
    expect(sessionMissOf(h)).toEqual({ reason: "auth_session_missing", member: null, authUser: null });
    expect(queried).toBe(0); // 部品で解けなければ session_check を引かない（今までどおり）
  });

  it("K1545-AU-003 session_check の行が無い：null を返し、理由 session_check_empty・auth_user は部品の人の id の伏せた形・member は null", async () => {
    const h = headers();
    expect(await createSessionResolver(fakeAuth(live), fakePool([]))(h)).toBeNull();
    expect(sessionMissOf(h)).toEqual({ reason: "session_check_empty", member: null, authUser: idTag(USER) });
  });

  it("K1545-AU-004 運営の印が ops・setup・null のどれでもない：null を返し、理由 ops_not_allowed・member は行の member_id の伏せた形", async () => {
    const h = headers();
    expect(await createSessionResolver(fakeAuth(live), fakePool([row({ ops: "gone" })]))(h)).toBeNull();
    expect(sessionMissOf(h)).toEqual({ reason: "ops_not_allowed", member: idTag(MEMBER), authUser: idTag(USER) });
  });

  it("K1545-AU-005 解けた（会社の人・運営・パスキーを付けるだけ）：答えは今までと同じで、理由を覚えない", async () => {
    for (const ops of [null, "ops", "setup"]) {
      const h = headers();
      const r = await createSessionResolver(fakeAuth(live), fakePool([row({ ops })]))(h);
      expect(r?.ctx.userId).toBe(MEMBER);
      expect(r?.ctx.role).toBe(ops === null ? "member" : "ops");
      expect(sessionMissOf(h)).toBeUndefined();
    }
  });

  it("K1545-AU-006 覚えた理由はその要求の頭だけのもの：別の Headers には無い。覚えた物に印・IP・UA の字が入らない", async () => {
    const h = headers();
    const other = headers();
    await createSessionResolver(fakeAuth(live), fakePool([]))(h);
    expect(sessionMissOf(other)).toBeUndefined();
    const text = JSON.stringify(sessionMissOf(h));
    for (const leak of [TOKEN, "10.93.1.2", "Chrome", USER, SESSION]) expect(text).not.toContain(leak);
  });

  it("K1545-AU-007 carrySessionMiss：写しの頭（PC の印の頭を外した new Headers）で覚えた理由を元の頭に移す。無ければ何もしない", async () => {
    const h = headers();
    const web = new Headers(h);
    await createSessionResolver(fakeAuth(null), fakePool([]))(web);
    expect(sessionMissOf(h)).toBeUndefined();
    carrySessionMiss(web, h);
    expect(sessionMissOf(h)?.reason).toBe("auth_session_missing");
    const quiet = headers();
    carrySessionMiss(new Headers(), quiet);
    expect(sessionMissOf(quiet)).toBeUndefined();
  });
});
