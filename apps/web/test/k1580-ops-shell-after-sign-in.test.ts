// K-1580「運営のログインで顧客の人のパスキーを中へ進めない」の単体の試験：入れた直後の外枠の口の読み（lib/ops-shell-api の fetchOpsShellAfterSignIn）。
//   口は fetch を差し替える（ブラウザ・DB は使わない）。window.localStorage は試験の中で作り物に差し替える。行 ID は 11_tickets/K-1580.md の表
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN_KEY = "kaname.token";
const OPS_VIEW_KEY = "kaname.shell-view-ops";

class Store {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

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

let store: Store;
beforeEach(() => {
  store = new Store();
  store.setItem(TOKEN_KEY, "tok-new");
  (globalThis as unknown as { window: unknown }).window = { localStorage: store, sessionStorage: new Store() };
});
afterEach(() => vi.unstubAllGlobals());

const load = async () => (await import("@/lib/ops-shell-api")).fetchOpsShellAfterSignIn;

describe("K-1580 fetchOpsShellAfterSignIn", () => {
  it("K1580-LIB-001 外枠の口が 403 FORBIDDEN（顧客の人のセッション）なら customer。答えは入り直し（login）", async () => {
    stub(() => answer(403, { code: "FORBIDDEN" }));
    const r = await (await load())();
    expect(r.customer).toBe(true);
    expect(r.result.kind).toBe("login");
  });

  it("K1580-LIB-002 200 は運営（customer でない）。答えは ok で、この PC の運営の印（kaname.shell-view-ops）を書く", async () => {
    stub(() => answer(200, { data: { operator: { member_id: "m-1", caps: ["inquiry"] } } }));
    const r = await (await load())();
    expect(r.customer).toBe(false);
    expect(r.result.kind).toBe("ok");
    expect(JSON.parse(store.getItem(OPS_VIEW_KEY) ?? "null")).toEqual({ v: 1, member_id: "m-1", caps: ["inquiry"] });
  });

  it("K1580-LIB-003 403 MFA_REQUIRED は setup・401 は login・503 と 403 E-AUTH-010 と網の失敗は failed。どれも customer でない（中へ進める今までの道）", async () => {
    const f = await load();
    const cases: [() => Response | Promise<Response>, string][] = [
      [() => answer(403, { code: "MFA_REQUIRED" }), "setup"],
      [() => answer(401, { code: "UNAUTHORIZED" }), "login"],
      [() => answer(503, { code: "E-PAGE-003" }), "failed"],
      [() => answer(403, { code: "E-AUTH-010" }), "failed"],
      [() => Promise.reject(new TypeError("Failed to fetch")), "failed"],
    ];
    for (const [reply, kind] of cases) {
      stub(reply);
      const r = await f();
      expect(r.customer, kind).toBe(false);
      expect(r.result.kind).toBe(kind);
    }
  });

  it("K1580-LIB-004 GET /api/v1/ops/shell を、今の印（kaname.token）の Bearer・credentials omit で 1 回だけ呼ぶ", async () => {
    const calls = stub(() => answer(403, { code: "FORBIDDEN" }));
    await (
      await load()
    )();
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]!.url, "http://x").pathname).toBe("/api/v1/ops/shell");
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.credentials).toBe("omit");
    expect((calls[0]!.init?.headers as Record<string, string>)["authorization"]).toBe("Bearer tok-new");
  });
});
