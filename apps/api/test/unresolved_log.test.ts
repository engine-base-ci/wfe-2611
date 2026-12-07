// K-1545：口が 401 を返し、要求が印（Authorization か Cookie）を持っていたとき、セッションを解けなかった理由を 1 行のログに出す。
//   出すのは理由の種・時刻・メソッド・道の頭 3 つ・member と auth_user の伏せた形だけ（印・メール・IP・UA の字は出さない）。
//   DB にはつながない（小さな Hono の器で、解決が覚えた理由を noteSessionMiss で置く）。行 K1545-AL-001〜008
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { Hono } from "hono";
import { idTag, noteSessionMiss, type SessionMiss } from "@kaname/auth/resolver";
import { logUnresolved401, unresolvedLine } from "../src/middleware/unresolved-log.js";

const TOKEN = "tok-SECRET-1545-must-not-leak";
const IP = "10.93.138.163";
const MAIL = "newcomer-1545@example.test";
const LINE =
  /^\[auth\] 401 セッションを解けなかった reason=(auth_session_missing|session_check_empty|ops_not_allowed|no_miss) at=\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z method=[A-Z]+ route=\S+ member=(#[0-9a-f]{12}|-) auth_user=(#[0-9a-f]{12}|-)$/;

/** 小さな器：解決の代わりに miss を覚え、status で答える。前に logUnresolved401 を置く（app.ts と同じ順） */
function harness(status: 200 | 401 | 403 | 503, miss?: SessionMiss) {
  const app = new Hono();
  app.use("*", logUnresolved401());
  app.all("*", (c) => {
    if (miss) noteSessionMiss(c.req.raw.headers, miss);
    return c.json({ code: "X" }, status);
  });
  return app;
}
const withToken = (extra: Record<string, string> = {}) => ({
  authorization: `Bearer ${TOKEN}`,
  "x-forwarded-for": IP,
  "user-agent": "Mozilla/5.0 (Windows NT 10.0) HeadlessChrome/130.0",
  "x-kaname-debug-mail": MAIL,
  ...extra,
});

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());
const lines = () => warn.mock.calls.map((a) => a.map(String).join(" "));

describe("K-1545 401 の理由の 1 行（logUnresolved401）", () => {
  const cases: [SessionMiss, string, string][] = [
    [{ reason: "auth_session_missing", member: null, authUser: null }, "-", "-"],
    [{ reason: "session_check_empty", member: null, authUser: idTag("user-1") }, "-", idTag("user-1")],
    [
      { reason: "ops_not_allowed", member: idTag("member-1"), authUser: idTag("user-1") },
      idTag("member-1"),
      idTag("user-1"),
    ],
  ];
  for (const [miss, member, authUser] of cases)
    it(`K1545-AL-001 理由 ${miss.reason}：401 のとき 1 行だけ出し、reason・member・auth_user がその値`, async () => {
      const res = await harness(401, miss).request("/api/v1/shell", { headers: withToken() });
      expect(res.status).toBe(401);
      expect(lines()).toHaveLength(1);
      const l = lines()[0]!;
      expect(l).toMatch(LINE);
      expect(l).toContain(`reason=${miss.reason} `);
      expect(l).toContain(" method=GET route=/api/v1/shell ");
      expect(l).toContain(` member=${member} auth_user=${authUser}`);
    });

  it("K1545-AL-002 印を持って 401 なのに解決が理由を覚えていない（解けたが会社が無い・PC の印の道など）：reason=no_miss・member と auth_user は -", async () => {
    await harness(401).request("/api/auth-ext/me", { headers: withToken() });
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toMatch(LINE);
    expect(lines()[0]).toContain("reason=no_miss ");
    expect(lines()[0]).toContain(" route=/api/auth-ext/me member=- auth_user=-");
  });

  it("K1545-AL-003 印（Authorization も Cookie も）を持たない 401：何も出さない（ログインの前・印を捨てた後の要求で行を増やさない）", async () => {
    await harness(401, { reason: "auth_session_missing", member: null, authUser: null }).request("/api/v1/shell");
    expect(lines()).toHaveLength(0);
  });

  it("K1545-AL-004 Cookie だけを持つ 401 も出す", async () => {
    await harness(401, { reason: "session_check_empty", member: null, authUser: null }).request("/api/v1/shell", {
      headers: { cookie: `better-auth.session_token=${TOKEN}` },
    });
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toContain("reason=session_check_empty ");
  });

  for (const status of [200, 403, 503] as const)
    it(`K1545-AL-005 401 でない答え（${status}）：理由を覚えていても出さない`, async () => {
      await harness(status, { reason: "session_check_empty", member: null, authUser: null }).request("/api/v1/shell", {
        headers: withToken(),
      });
      expect(lines()).toHaveLength(0);
    });

  it("K1545-AL-006 印・IP・UA・メールの字を出さない。道は頭 3 つまで（道の 4 つ目以降の印・id・問いの部分を出さない）", async () => {
    await harness(401, { reason: "auth_session_missing", member: null, authUser: null }).request(
      `/api/auth/reset-password/${TOKEN}?token=${TOKEN}&email=${MAIL}`,
      { method: "POST", headers: withToken({ cookie: `s=${TOKEN}` }) },
    );
    const l = lines()[0]!;
    expect(l).toMatch(LINE);
    expect(l).toContain(" method=POST route=/api/auth/reset-password ");
    for (const leak of [TOKEN, IP, MAIL, "HeadlessChrome", "Bearer", "?"]) expect(l).not.toContain(leak);
  });

  it("K1545-AL-007 unresolvedLine：印が無ければ null。あれば at は渡した時刻の ISO・道の頭 3 つ", () => {
    const at = new Date("2026-12-06T22:05:26.341Z");
    expect(unresolvedLine(new Headers(), "GET", "/api/v1/shell", at)).toBeNull();
    const h = new Headers({ authorization: `Bearer ${TOKEN}` });
    noteSessionMiss(h, { reason: "session_check_empty", member: null, authUser: idTag("u") });
    expect(unresolvedLine(h, "GET", "/api/v1/tickets/0b2f66dd-e0c2-4a01-8d99-4fc879089a6d", at)).toBe(
      `[auth] 401 セッションを解けなかった reason=session_check_empty at=2026-12-06T22:05:26.341Z method=GET route=/api/v1/tickets member=- auth_user=${idTag("u")}`,
    );
    expect(unresolvedLine(new Headers({ authorization: "Bearer x" }), "GET", "/", at)).toBe(
      "[auth] 401 セッションを解けなかった reason=no_miss at=2026-12-06T22:05:26.341Z method=GET route=/ member=- auth_user=-",
    );
  });

  it("K1545-AL-008 答えの体と頭は替えない（ログを出す所は答えを読むだけ）", async () => {
    const res = await harness(401, { reason: "auth_session_missing", member: null, authUser: null }).request(
      "/api/v1/shell",
      { headers: withToken() },
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: "X" });
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
  });
});
