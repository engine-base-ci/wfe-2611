// K-1575「顧客のログインで運営の人のパスキーを中へ進めない」の単体の試験：運営のセッションかの見分け（lib/ops-shell-api の isOpsSession）。
//   口は fetch を差し替える（ブラウザ・DB は使わない）。行 ID は 11_tickets/K-1575.md の表
import { afterEach, describe, expect, it, vi } from "vitest";
import { isOpsSession } from "../lib/ops-shell-api";

type Call = { url: string; init: RequestInit | undefined };
const answer = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function stub(reply: () => Response | Promise<Response>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return reply();
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("K-1575 isOpsSession", () => {
  it("K1575-LIB-001 運営の外枠の口が 200 なら運営", async () => {
    stub(() => answer(200, { data: { operator: { caps: [] } } }));
    expect(await isOpsSession("tok-ops")).toBe(true);
  });

  it("K1575-LIB-002 403 MFA_REQUIRED（パスキーを付けるだけのセッション）も運営", async () => {
    stub(() => answer(403, { code: "MFA_REQUIRED" }));
    expect(await isOpsSession("tok-setup")).toBe(true);
  });

  it("K1575-LIB-003 401・403 FORBIDDEN・503・網の失敗は運営と見ない", async () => {
    stub(() => answer(401, { code: "UNAUTHORIZED" }));
    expect(await isOpsSession("tok")).toBe(false);
    stub(() => answer(403, { code: "FORBIDDEN" }));
    expect(await isOpsSession("tok")).toBe(false);
    stub(() => answer(503, { code: "E-PAGE-003" }));
    expect(await isOpsSession("tok")).toBe(false);
    stub(() => Promise.reject(new TypeError("Failed to fetch")));
    expect(await isOpsSession("tok")).toBe(false);
  });

  it("K1575-LIB-004 GET /api/v1/ops/shell を、渡した印の Bearer・credentials omit で 1 回だけ呼ぶ", async () => {
    const calls = stub(() => answer(200, { data: {} }));
    await isOpsSession("tok-given");
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]!.url, "http://x").pathname).toBe("/api/v1/ops/shell");
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.credentials).toBe("omit");
    expect((calls[0]!.init?.headers as Record<string, string>)["authorization"]).toBe("Bearer tok-given");
  });
});
