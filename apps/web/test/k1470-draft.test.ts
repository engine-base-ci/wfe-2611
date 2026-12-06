// K-1470「チケットを作る面の自動の下書きをやめる」のうち、画面を使わない道具（features/F4/create-ticket/draft.ts）の単体の試験。
//   下書きは「下書きのまま閉じる」を押したときだけサーバーに残し（saveDraft）、続きは下書きの一覧から開いたときだけ出す（openDraft）。
//   この PC の写しはもう書かない（前の形の写しは clearOldCreateCopies が消す）。口（call）は差し替え、置き場は node の写しの Storage（K-145 と同じ形）。
//   行 ID は 11_tickets/K-1470.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isUuid } from "@kaname/contracts";

const callMock = vi.fn();
vi.mock("@/lib/api/call", () => ({ call: (...a: unknown[]) => callMock(...a) }));

class MemoryStorage {
  private m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
  keys(): string[] {
    return [...this.m.keys()];
  }
}
let local: MemoryStorage;
let session: MemoryStorage;
const WS = "aaaaaaaa-0000-4000-8000-000000000001";
const ME = "11111111-0000-4000-8000-000000000001";
const ID = "0193c5a0-0000-7000-8000-00000000e470";
const OTHER = "0193c5a0-0000-7000-8000-00000000e471";

const ok = (data: unknown) => ({ ok: true, data, meta: {} });
const err = (status: number, kind: string, message: string | null = null) => ({
  ok: false,
  status,
  kind,
  code: kind.toUpperCase(),
  message,
  fields: {},
  retryAfterSec: null,
  body: {},
});

beforeEach(() => {
  local = new MemoryStorage();
  session = new MemoryStorage();
  vi.stubGlobal("window", { localStorage: local, sessionStorage: session, location: { href: "http://localhost/" } });
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", session);
  callMock.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("K-1470 作る面の下書きの道具", () => {
  it("K1470-UN-001 newDraftId：毎回ちがう正式な uuid（isUuid）を返し、この PC の置き場（localStorage・sessionStorage）に何も書かない。clearOldCreateCopies：kaname.ticket-draft:〈…〉と kaname.ticket-draft-id:〈…〉で始まる鍵だけを両方の置き場から消し、詳細の本文の写し kaname.ticket-draft.body.〈id〉とほかの鍵は残す", async () => {
    const { newDraftId, clearOldCreateCopies } = await import("../features/F4/create-ticket/draft");
    const a = newDraftId();
    const b = newDraftId();
    expect(isUuid(a)).toBe(true);
    expect(isUuid(b)).toBe(true);
    expect(a).not.toBe(b);
    expect([...local.keys(), ...session.keys()]).toEqual([]);

    local.setItem(`kaname.ticket-draft:${WS}:${ME}`, JSON.stringify({ id: ID, body: { title: "前の写し" } }));
    local.setItem(`kaname.ticket-draft:${WS}`, "{壊れた");
    session.setItem(`kaname.ticket-draft-id:${WS}:${ME}`, ID);
    local.setItem(`kaname.ticket-draft.body.${ID}`, JSON.stringify({ doc: {} }));
    local.setItem("kaname.theme", "dark");
    local.setItem("kaname.token", "tok");
    clearOldCreateCopies();
    expect(local.keys().sort()).toEqual([`kaname.ticket-draft.body.${ID}`, "kaname.theme", "kaname.token"].sort());
    expect(session.keys()).toEqual([]);
    // 置き場が読めない環境（非公開の窓）でも投げない（window からも大域からも、読むと投げる）
    const blocked = {
      get length(): number {
        throw new Error("blocked");
      },
      key(): string | null {
        throw new Error("blocked");
      },
      getItem(): string | null {
        throw new Error("blocked");
      },
      removeItem(): void {
        throw new Error("blocked");
      },
    };
    vi.stubGlobal("window", {
      get localStorage(): unknown {
        throw new Error("blocked");
      },
      get sessionStorage(): unknown {
        return blocked;
      },
    });
    vi.stubGlobal("localStorage", blocked);
    vi.stubGlobal("sessionStorage", blocked);
    expect(() => clearOldCreateCopies()).not.toThrow();
  });

  it("K1470-UN-002 saveDraft：保存の口（saveMyTicketDraft）を 1 回、体 { draft_id: 渡した id, body: 渡した中身 } で呼ぶ。201 で saved_at があれば saved（savedAt はその時刻）・body と saved_at が null の 201 は used（もうチケットになった下書き）。置き場には書かない", async () => {
    const { saveDraft } = await import("../features/F4/create-ticket/draft");
    const body = { title: "残す題名", priority: "mid" as const, notify_member_ids: [], fields: {}, specs: [] };
    callMock.mockResolvedValueOnce(ok({ draft_id: ID, body, saved_at: "2026-12-02T01:42:00Z" }));
    expect(await saveDraft(ID, body)).toEqual({ kind: "saved", savedAt: "2026-12-02T01:42:00Z" });
    expect(callMock).toHaveBeenCalledTimes(1);
    expect(callMock.mock.calls[0]![0]).toBe("saveMyTicketDraft");
    expect((callMock.mock.calls[0]![1] as { body: unknown }).body).toEqual({ draft_id: ID, body });

    callMock.mockResolvedValueOnce(ok({ draft_id: ID, body: null, saved_at: null }));
    expect(await saveDraft(ID, body)).toEqual({ kind: "used" });
    expect(callMock).toHaveBeenCalledTimes(2);
    // 置き場には何も書かない（写しは持たない）
    expect([...local.keys(), ...session.keys()]).toEqual([]);
  });

  it("K1470-UN-005 saveDraft の断り・落ち：401 は expired・413 は too_large（答えの文）・429 と 500 と例外は failed。どれも口は 1 回ずつ", async () => {
    const { saveDraft } = await import("../features/F4/create-ticket/draft");
    const body = { title: "残す題名", priority: "mid" as const, notify_member_ids: [], fields: {}, specs: [] };
    callMock.mockResolvedValueOnce(err(401, "unauthenticated"));
    expect(await saveDraft(ID, body)).toEqual({ kind: "expired" });
    callMock.mockResolvedValueOnce(err(413, "too_large", "送る内容が大きすぎます"));
    expect(await saveDraft(ID, body)).toEqual({ kind: "too_large", message: "送る内容が大きすぎます" });
    callMock.mockResolvedValueOnce(err(429, "rate_limited"));
    expect(await saveDraft(ID, body)).toEqual({ kind: "failed" });
    callMock.mockResolvedValueOnce(err(500, "failed"));
    expect(await saveDraft(ID, body)).toEqual({ kind: "failed" });
    callMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await saveDraft(ID, body)).toEqual({ kind: "failed" });
    expect(callMock).toHaveBeenCalledTimes(5);
  });

  it("K1470-UN-003 saveDraft：口が答えないときは、渡した待ちの上限（既定 5 秒）で打ち切って failed。打ち切りは setTimeout で数え（時計を進めて確かめる）、口に渡した signal が止まる", async () => {
    vi.useFakeTimers();
    const { saveDraft, SAVE_WAIT_MS } = await import("../features/F4/create-ticket/draft");
    expect(SAVE_WAIT_MS).toBe(5_000);
    let signal: AbortSignal | undefined;
    callMock.mockImplementationOnce(
      (_op: string, args: { signal?: AbortSignal }) =>
        new Promise((_res, rej) => {
          signal = args.signal;
          args.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
        }),
    );
    const p = saveDraft(ID, { title: "待つ" });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toEqual({ kind: "failed" });
    expect(signal?.aborted).toBe(true);
  });

  it("K1470-UN-004 openDraft：id が正式な uuid でなければ口を呼ばずに missing。一覧の口の答えにその id があれば ok（中身は readDraftBody を通す：古い鍵 sections は読み捨て・links の形の違う行は捨てる）・無ければ missing（別の下書きは出さない）・口が断る（500）・落ちる（例外）・null は failed。先に呼んだ一覧（listed）があれば口をもう一度呼ばない", async () => {
    const { openDraft } = await import("../features/F4/create-ticket/draft");
    expect(await openDraft("前のタブ")).toEqual({ kind: "missing" });
    expect(callMock).not.toHaveBeenCalled();

    const rows = [
      { draft_id: OTHER, body: { title: "別の下書き" }, saved_at: "2026-12-02T01:00:00Z" },
      {
        draft_id: ID,
        body: { title: "開く下書き", sections: { purpose: "前の目的" }, notify_member_ids: [] },
        saved_at: "2026-12-02T01:42:00Z",
      },
    ];
    callMock.mockResolvedValueOnce(ok(rows));
    const got = await openDraft(ID);
    expect(got.kind).toBe("ok");
    if (got.kind !== "ok") throw new Error("ok でない");
    expect(got.body.title).toBe("開く下書き");
    expect(got.body).not.toHaveProperty("sections");
    expect(callMock).toHaveBeenCalledTimes(1);
    expect(callMock.mock.calls[0]![0]).toBe("listMyTicketDrafts");

    callMock.mockResolvedValueOnce(ok([rows[0]]));
    expect(await openDraft(ID)).toEqual({ kind: "missing" });
    callMock.mockResolvedValueOnce(err(500, "failed"));
    expect(await openDraft(ID)).toEqual({ kind: "failed" });
    callMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await openDraft(ID)).toEqual({ kind: "failed" });

    callMock.mockClear();
    const listed = Promise.resolve(ok(rows) as never);
    expect((await openDraft(ID, listed)).kind).toBe("ok");
    expect(callMock).not.toHaveBeenCalled();
    expect(await openDraft(ID, Promise.resolve(null))).toEqual({ kind: "failed" });
  });
});
