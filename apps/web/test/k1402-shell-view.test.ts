// K-1402「外枠の表示の値をこの PC に残し、開き直し・再読み込み・別のタブから来てもすぐ外枠を出す（lib/shell-view.ts）」の形の試験（ブラウザなし）。
//   行 ID（K1402-SV-…）は 11_tickets/K-1402.md の表と 1 対 1。window.localStorage は試験の中で作り物に差し替える。
//   writeShellView(答え, 読み始めの印, 書く時の印)：2 つの印が同じで null でないときだけ置く（401 の後・別の人に替わった後に遅れた答えで書き戻さない）
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const WS = "aaaaaaaa-0000-4000-8000-000000000001";
const WS2 = "aaaaaaaa-0000-4000-8000-000000000002";
const KEY = "kaname.shell-view";
const T = "tok-a";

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

const answer = (ws = WS) => ({
  member: { id: "u1", name: "高本", role_id: "owner", email: "taka@example.test" },
  workspace: { id: ws, name: "ENGINE BASE" },
  approvals_waiting: 4,
  notifications_unread: 2,
  groups: [{ id: "g1", name: "営業", ticket_prefix: "EG", writable: true, open_count: 12 }],
  pc: { connected: true, count: 1 },
  setup_left: 1,
  banner: { incidents: [], maintenance: null },
  saved_views: [{ id: "v1" }],
  service_status: { level: "ok" },
});

describe("K-1402 外枠の表示の値", () => {
  it("K1402-SV-001 書いて読む：鍵はワークスペースの id（kaname.shell-view に今の id・kaname.shell-view.<id> に値）。読むと会社名・自分の名前・役・グループが返る。workspace.id の無い答えは置かない", async () => {
    const { readShellView, writeShellView } = await import("@/lib/shell-view");
    writeShellView(answer(), T, T);
    expect(store.getItem(KEY)).toBe(WS);
    expect(store.getItem(`${KEY}.${WS}`)).not.toBeNull();
    const v = readShellView();
    expect(v?.workspace).toEqual({ id: WS, name: "ENGINE BASE" });
    expect(v?.member).toEqual({ id: "u1", name: "高本", role_id: "owner" });
    expect(v?.groups).toEqual([{ id: "g1", name: "営業", ticket_prefix: "EG" }]);
    // workspace.id の無い答え（ShellAnswer の id は任意）は置かない（鍵を作れない）
    store.m.clear();
    const noId = answer();
    writeShellView({ ...noId, workspace: { name: "ENGINE BASE" } }, T, T);
    expect([...store.m.keys()].filter((k) => k.startsWith(KEY))).toEqual([]);
  });

  it("K1402-SV-002 置くのは表示の値だけ：数（承認待ち・鈴・グループの件数）・PC・帯・保存した条件・稼働状況・メール・書けるかは置かない", async () => {
    const { writeShellView } = await import("@/lib/shell-view");
    writeShellView(answer(), T, T);
    const raw = store.getItem(`${KEY}.${WS}`)!;
    for (const k of [
      "approvals_waiting",
      "notifications_unread",
      "open_count",
      "pc",
      "banner",
      "saved_views",
      "service_status",
      "email",
      "writable",
      "setup_left",
    ])
      expect(raw, k).not.toContain(k);
    expect(raw).not.toContain("example.test");
  });

  it("K1402-SV-003 別のワークスペースの答えで書く：前の id の値を消し、今の id を差し替える（2 社分を残さない）", async () => {
    const { readShellView, writeShellView } = await import("@/lib/shell-view");
    writeShellView(answer(WS), T, T);
    writeShellView(answer(WS2), T, T);
    expect(store.getItem(KEY)).toBe(WS2);
    expect(store.getItem(`${KEY}.${WS}`)).toBeNull();
    expect(readShellView()?.workspace.id).toBe(WS2);
  });

  it("K1402-SV-004 ログアウト・ログイン切れ（setToken(null)）と別の人のログイン（違う印）で全部消す。同じ印を入れ直しても消さない", async () => {
    const { writeShellView } = await import("@/lib/shell-view");
    const { setToken } = await import("@/lib/api/client");
    setToken("tok-a");
    writeShellView(answer(), T, T);
    setToken("tok-a");
    expect(store.getItem(KEY)).toBe(WS);
    setToken("tok-b");
    expect(store.getItem(KEY)).toBeNull();
    expect(store.getItem(`${KEY}.${WS}`)).toBeNull();
    writeShellView(answer(), T, T);
    setToken(null);
    expect([...store.m.keys()].filter((k) => k.startsWith(KEY))).toEqual([]);
  });

  it("K1402-SV-005 壊れた値・形の違う値・今の id の値が無い・指す id と値の中の id が違う：null を返し、壊れた値は消す", async () => {
    const { readShellView } = await import("@/lib/shell-view");
    store.setItem(KEY, WS);
    store.setItem(`${KEY}.${WS}`, "{壊れた");
    expect(readShellView()).toBeNull();
    expect(store.getItem(`${KEY}.${WS}`)).toBeNull();
    store.setItem(KEY, WS);
    store.setItem(`${KEY}.${WS}`, JSON.stringify({ v: 99, workspace: { id: WS, name: "x" } }));
    expect(readShellView()).toBeNull();
    store.setItem(KEY, WS2);
    expect(readShellView()).toBeNull();
    // 指す id と値の中の workspace.id が違う → null（別の会社の値を返さない）
    store.setItem(KEY, WS);
    store.setItem(
      `${KEY}.${WS}`,
      JSON.stringify({
        v: 1,
        workspace: { id: WS2, name: "別の会社" },
        member: { id: "u1", name: "高本", role_id: "owner" },
        groups: [],
      }),
    );
    expect(readShellView()).toBeNull();
  });

  it("K1402-SV-006 置き場が使えない（非公開の窓・使えない設定）：読むは null・書く・消すは投げずに何もしない", async () => {
    const { clearShellView, readShellView, writeShellView } = await import("@/lib/shell-view");
    store.broken = true;
    expect(readShellView()).toBeNull();
    expect(() => writeShellView(answer(), T, T)).not.toThrow();
    expect(() => clearShellView()).not.toThrow();
  });

  it("K1402-SV-007 ワークスペースを切り替えたら移る前に消す：me-menu.tsx の switchWorkspace の成功の道で clearShellView() が location.assign より前にある", () => {
    const src = readFileSync(join(WEB, "features/F10/account/me-menu.tsx"), "utf8");
    const ok = /if \(r\.ok\) \{([\s\S]*?)\n\s*\}/.exec(src)?.[1] ?? "";
    const clear = ok.indexOf("clearShellView()");
    expect(clear, "成功の道で消す").toBeGreaterThanOrEqual(0);
    expect(clear).toBeLessThan(ok.indexOf("window.location.assign"));
  });

  it("K1402-SV-008 読み始めた時と書く時で印が替わった・消えた（401 の後・別の人のログインの後に遅れて届いた答え）：置かない。同じ印のときだけ置く", async () => {
    const { writeShellView } = await import("@/lib/shell-view");
    const own = () => [...store.m.keys()].filter((k) => k.startsWith(KEY));
    writeShellView(answer(), T, null);
    expect(own()).toEqual([]);
    writeShellView(answer(), T, "tok-b");
    expect(own()).toEqual([]);
    writeShellView(answer(), null, null);
    expect(own()).toEqual([]);
    writeShellView(answer(), T, T);
    expect(own()).toEqual(expect.arrayContaining([KEY, `${KEY}.${WS}`]));
  });

  it("K1402-SV-009 置き場の字が替わらない間は、読むたびに同じ物を返す（useSyncExternalStore の getSnapshot にそのまま渡せる）。書く・消すの後は替わった物を返す", async () => {
    const { clearShellView, readShellView, writeShellView } = await import("@/lib/shell-view");
    writeShellView(answer(), T, T);
    const a = readShellView();
    expect(a).not.toBeNull();
    expect(readShellView()).toBe(a);
    writeShellView(answer(WS2), T, T);
    const b = readShellView();
    expect(b).not.toBe(a);
    expect(b?.workspace.id).toBe(WS2);
    clearShellView();
    expect(readShellView()).toBeNull();
  });

  it('K1402-SV-010 抜けた後の切り替え（use-leave.ts の switchWorkspace）も成功の道で消す：clearShellView() が return { kind: "ok" } より前にある', () => {
    const src = readFileSync(join(WEB, "features/F10/account/use-leave.ts"), "utf8");
    const fn = /export async function switchWorkspace[\s\S]*?\n\}/.exec(src)?.[0] ?? "";
    const ok = /if \(r\.ok\) \{?([\s\S]*?)return \{ kind: "ok" \}/.exec(fn)?.[1];
    expect(ok, "成功の道").toBeDefined();
    expect(ok, "成功の道で消す").toContain("clearShellView()");
  });
});
