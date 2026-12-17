// K-1409「運営の外枠の口が通った印（member_id）をこの PC に残し、開き直しでもすぐ運営のメニューを出す（lib/shell-view.ts の運営の鍵・lib/ops-shell-api.ts）」の形の試験（ブラウザなし）。
//   行 ID（K1409-OV-…）は 11_tickets/K-1409.md の表と 1 対 1。window.localStorage と fetch は試験の中で作り物に差し替える。
//   writeOpsView(答えの data, 読み始めの印, 書く時の印)：2 つの印が同じで null でなく、member_id が空でない字で、caps が字の並びのときだけ置く
//   v1.0.6.1（K-1563・D-192.3）：印に前回のできること（caps）も置く。caps を持たない古い印は捨てずに読む（caps なしで返す）。OV-001・002・003・007 の期待を替えた・足した（11_tickets/K-1563.md「前からの試験を替えた所」）
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "kaname.shell-view-ops";
const WORK_KEY = "kaname.shell-view";
const TOKEN_KEY = "kaname.token";
const T = "tok-ops";
const MEMBER = "0193c5a0-0000-7000-8000-000000009a1";

class Store {
  m = new Map<string, string>();
  broken = false;
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    if (this.broken) throw new Error("blocked");
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.broken) throw new Error("blocked");
    this.m.set(k, v);
  }
  removeItem(k: string) {
    if (this.broken) throw new Error("blocked");
    this.m.delete(k);
  }
}
let store: Store;
beforeEach(() => {
  store = new Store();
  (globalThis as unknown as { window: unknown }).window = { localStorage: store, sessionStorage: new Store() };
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const data = (o: Record<string, unknown> = {}) => ({
  operator: { member_id: MEMBER, caps: ["inquiry", "money"] },
  inbox: { unassigned: 3 },
  invoices: { overdue_count: 2 },
  workspaces: { total: 48 },
  ...o,
});
const CAPS = ["inquiry", "money"];
const stored = () => {
  const raw = store.m.get(KEY);
  return raw === undefined ? undefined : (JSON.parse(raw) as unknown);
};
/** 外枠の口の答えを作り物にする（呼ばれた数を数える） */
function stubFetch(status: number, body: unknown) {
  const f = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
}

describe("K-1409 運営の印", () => {
  it("K1409-OV-001 同じ印で書いて読む：鍵 kaname.shell-view-ops に { v: 1, member_id, caps } だけ（caps は答えの並びのまま・K-1563 D-192.3）。読むとその物", async () => {
    const { readOpsView, writeOpsView } = await import("@/lib/shell-view");
    writeOpsView(data(), T, T);
    expect(stored()).toEqual({ v: 1, member_id: MEMBER, caps: CAPS });
    expect(readOpsView()).toEqual({ v: 1, member_id: MEMBER, caps: CAPS });
  });

  it("K1409-OV-002 印が違う・null・member_id が無い／空・caps が字の並びでない（字・無い・字でない物が入る）ときは置かない（前の印を残す・K-1563 D-192.3）。数・ほかの欄は置かない", async () => {
    const { writeOpsView } = await import("@/lib/shell-view");
    writeOpsView(data(), T, "tok-other");
    writeOpsView(data(), null, null);
    writeOpsView(data(), T, null);
    writeOpsView(data({ operator: { caps: ["money"] } }), T, T);
    writeOpsView(data({ operator: { member_id: "", caps: [] } }), T, T);
    writeOpsView(data({ operator: { member_id: MEMBER, caps: "inquiry" } }), T, T);
    writeOpsView(data({ operator: { member_id: MEMBER } }), T, T);
    writeOpsView(data({ operator: { member_id: MEMBER, caps: ["inquiry", 1] } }), T, T);
    writeOpsView({}, T, T);
    expect(store.m.has(KEY)).toBe(false);
    writeOpsView(data(), T, T);
    const raw = store.m.get(KEY) ?? "";
    for (const word of ["inbox", "invoices", "workspaces", "unassigned", "overdue", "48"])
      expect(raw, word).not.toContain(word);
    // 置いた後に形の違う答え（caps が字）が来ても、前の印（できること）は書き替えない
    writeOpsView(data({ operator: { member_id: MEMBER, caps: "notice" } }), T, T);
    expect(stored()).toEqual({ v: 1, member_id: MEMBER, caps: CAPS });
  });

  it("K1409-OV-003 壊れた値・v が違う・member_id が字でない → null。壊れた値は消す。caps を持たない古い印・caps の形が違う印は捨てずに caps なしで読む（K-1563）", async () => {
    const { readOpsView } = await import("@/lib/shell-view");
    store.m.set(KEY, "{壊れた");
    expect(readOpsView()).toBeNull();
    expect(store.m.has(KEY)).toBe(false);
    store.m.set(KEY, JSON.stringify({ v: 2, member_id: MEMBER }));
    expect(readOpsView()).toBeNull();
    store.m.set(KEY, JSON.stringify({ v: 1, member_id: 12 }));
    expect(readOpsView()).toBeNull();
    // K-1563（D-192.3）：caps を持たない古い印・caps の形が違う印は捨てずに読み、caps なしで返す（入り直しを求めない）。caps が空の並びは空の並びのまま
    for (const v of [
      { v: 1, member_id: MEMBER },
      { v: 1, member_id: MEMBER, caps: "inquiry" },
      { v: 1, member_id: MEMBER, caps: ["inquiry", 1] },
      { v: 1, member_id: MEMBER, caps: null },
    ]) {
      store.m.set(KEY, JSON.stringify(v));
      expect(readOpsView(), JSON.stringify(v)).toEqual({ v: 1, member_id: MEMBER });
      expect(store.m.has(KEY), JSON.stringify(v)).toBe(true);
    }
    store.m.set(KEY, JSON.stringify({ v: 1, member_id: MEMBER, caps: [] }));
    expect(readOpsView()).toEqual({ v: 1, member_id: MEMBER, caps: [] });
  });

  it("K1409-OV-004 setToken(違う印)・setToken(null)・clearShellView で運営の鍵は消える。同じ印の入れ直しでは消えない", async () => {
    const { writeOpsView, clearShellView } = await import("@/lib/shell-view");
    const { setToken } = await import("@/lib/api/client");
    store.m.set(TOKEN_KEY, T);
    writeOpsView(data(), T, T);
    setToken(T);
    expect(store.m.has(KEY)).toBe(true);
    setToken("tok-next");
    expect(store.m.has(KEY)).toBe(false);
    writeOpsView(data(), "tok-next", "tok-next");
    setToken(null);
    expect(store.m.has(KEY)).toBe(false);
    writeOpsView(data(), T, T);
    clearShellView();
    expect(store.m.has(KEY)).toBe(false);
  });

  it("K1409-OV-005 置き場が替わらない間に 2 回読むと同じ物・書いた後は替わった物・clearOpsView の後は null。clearOpsView は利用者の鍵を消さない", async () => {
    const { readOpsView, writeOpsView, clearOpsView } = await import("@/lib/shell-view");
    writeOpsView(data(), T, T);
    const a = readOpsView();
    expect(readOpsView()).toBe(a);
    writeOpsView(data({ operator: { member_id: "0193c5a0-0000-7000-8000-000000009a2", caps: [] } }), T, T);
    const b = readOpsView();
    expect(b).not.toBe(a);
    expect(b?.member_id).toBe("0193c5a0-0000-7000-8000-000000009a2");
    store.m.set(WORK_KEY, "ws-1");
    clearOpsView();
    expect(readOpsView()).toBeNull();
    expect(store.m.get(WORK_KEY)).toBe("ws-1");
  });

  it("K1409-OV-006 手順 1（書く）が失敗：置き場が投げても、読むは null・書くは投げない", async () => {
    const { readOpsView, writeOpsView } = await import("@/lib/shell-view");
    store.broken = true;
    expect(readOpsView()).toBeNull();
    expect(() => writeOpsView(data(), T, T)).not.toThrow();
  });

  it("K1409-OV-008 手順 2（手順 1 の後片付け＝消す）が失敗：書けた後に置き場が投げるようになっても、消すは投げない", async () => {
    const { clearOpsView, writeOpsView } = await import("@/lib/shell-view");
    writeOpsView(data(), T, T);
    store.broken = true;
    expect(() => clearOpsView()).not.toThrow();
  });

  it("K1409-OV-007 fetchOpsShell：ok で書く（読み始めと同じ印のとき）・401／403 FORBIDDEN／403 MFA_REQUIRED で消す・503・網が切れた・403 E-AUTH-010 は残す。どれも答えの kind を返す", async () => {
    const { fetchOpsShell } = await import("@/lib/ops-shell-api");
    store.m.set(TOKEN_KEY, T);

    const kept = { v: 1, member_id: MEMBER, caps: CAPS };
    stubFetch(200, { data: data() });
    expect((await fetchOpsShell()).kind).toBe("ok");
    expect(stored()).toEqual(kept);

    stubFetch(503, { code: "E-PAGE-003" });
    expect((await fetchOpsShell()).kind).toBe("failed");
    expect(stored()).toEqual(kept);

    // 200 でも caps の形が違う（字）：前の印のまま（K-1563 D-192.3）
    stubFetch(200, { data: data({ operator: { member_id: MEMBER, caps: "notice" } }) });
    expect((await fetchOpsShell()).kind, "caps が字").toBe("ok");
    expect(stored(), "caps が字").toEqual(kept);

    // 網が切れた（fetch が投げる・catch の枝）：消さない
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network");
      }),
    );
    expect((await fetchOpsShell()).kind, "網が切れた").toBe("failed");
    expect(stored(), "網が切れた").toEqual(kept);

    // 403 でも FORBIDDEN・MFA_REQUIRED でない物（規約の同意し直し E-AUTH-010・K946-UI-017 の道）：消さない
    stubFetch(403, { code: "E-AUTH-010" });
    expect((await fetchOpsShell()).kind, "403 E-AUTH-010").toBe("failed");
    expect(stored(), "403 E-AUTH-010").toEqual(kept);

    for (const [status, body, kind] of [
      [401, { code: "UNAUTHENTICATED" }, "login"],
      [403, { code: "FORBIDDEN" }, "login"],
      [403, { code: "MFA_REQUIRED" }, "setup"],
    ] as const) {
      store.m.set(KEY, JSON.stringify({ v: 1, member_id: MEMBER }));
      stubFetch(status, body);
      expect((await fetchOpsShell()).kind, `${status} ${body.code}`).toBe(kind);
      expect(store.m.has(KEY), `${status} ${body.code}`).toBe(false);
    }

    // 読み始めの後に印が替わった（別の人が入った）：遅れて届いた ok で書かない
    store.m.delete(KEY);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        store.m.set(TOKEN_KEY, "tok-other");
        return new Response(JSON.stringify({ data: data() }), { status: 200 });
      }),
    );
    expect((await fetchOpsShell()).kind).toBe("ok");
    expect(store.m.has(KEY)).toBe(false);
  });
});
