// K-1671「隠れている間は見に行かない」の単体の試験（ブラウザ・口は使わない）。行 ID（K1671-UN-001〜013）は 11_tickets/K-1671.md の表と 1 対 1。
//   UN-001〜008：話すの流れ openTalkStream（features/F5/room/talk-stream.ts）。口を開く道具は手で合図を流せる作り物に替える。
//   UN-009〜013：依頼の案待ちの輪 startDraftPoll（features/F11/requests/draft-poll.ts）。時計は vitest の作り物。
//   画面の見え隠れは、作り物の document（visibilityState と visibilitychange）で替える。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Opened {
  signal: AbortSignal;
  push: (...events: string[]) => void;
  end: () => void;
}
const opened: Opened[] = [];
/** 次に開く流れの答えの状態（200 以外は本文なし） */
let status = 200;
vi.mock("@/lib/conversation-stream", () => ({
  openConversationStream: async (_path: string, _headers: Record<string, string>, signal: AbortSignal) => {
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start: (c) => {
        ctl = c;
      },
    });
    signal.addEventListener("abort", () => {
      try {
        ctl.error(new DOMException("aborted", "AbortError"));
      } catch {
        // もう閉じている
      }
    });
    const enc = new TextEncoder();
    opened.push({
      signal,
      push: (...events) => {
        for (const e of events) {
          const [name, reason] = e.split(":");
          ctl.enqueue(enc.encode(`event: ${name}\ndata: ${JSON.stringify(reason ? { reason } : {})}\n\n`));
        }
      },
      end: () => ctl.close(),
    });
    return status === 200 ? new Response(body, { status }) : new Response("{}", { status });
  },
}));
vi.mock("@/lib/api/client", () => ({ getToken: () => "tok" }));
vi.mock("@/lib/api/call", () => ({ pathOf: (p: string) => p }));

const { openTalkStream } = await import("@/features/F5/room/talk-stream");
const { startDraftPoll } = await import("@/features/F11/requests/draft-poll");

class Doc extends EventTarget {
  visibilityState: "visible" | "hidden" = "visible";
}
let doc: Doc;
const show = (v: "visible" | "hidden") => {
  doc.visibilityState = v;
  doc.dispatchEvent(new Event("visibilitychange"));
};
beforeEach(() => {
  doc = new Doc();
  vi.stubGlobal("document", doc);
  opened.length = 0;
  status = 200;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
};
function open(busy?: () => boolean) {
  const n = { refresh: 0, down: 0, live: 0, out: 0 };
  const close = openTalkStream("c1", {
    onRefresh: () => void (n.refresh += 1),
    onDown: () => void (n.down += 1),
    onLive: () => void (n.live += 1),
    onSignedOut: () => void (n.out += 1),
    ...(busy ? { busy } : {}),
  });
  return { n, close };
}

describe("K-1671 話すの流れは、隠れている間は止める", () => {
  it("K1671-UN-001 見えている間は前のまま：最初の ready では読まず、change で 1 回読む", async () => {
    const { n, close } = open();
    await flush();
    opened[0]!.push("ready");
    await flush();
    expect(n).toEqual({ refresh: 0, down: 0, live: 1, out: 0 });
    opened[0]!.push("change");
    await flush();
    expect(n.refresh).toBe(1);
    expect(opened).toHaveLength(1);
    close();
  });

  it("K1671-UN-002 隠れたら流れを切る（使えない扱い onDown にはしない・読まない・開き直さない）", async () => {
    const { n, close } = open();
    await flush();
    opened[0]!.push("ready");
    await flush();
    show("hidden");
    await flush();
    expect(opened[0]!.signal.aborted).toBe(true);
    expect(opened).toHaveLength(1);
    expect(n).toEqual({ refresh: 0, down: 0, live: 1, out: 0 });
    close();
  });

  it("K1671-UN-003 見えたらすぐ開き直し、ちょうど 1 回読み、その後の change でまた読む", async () => {
    const { n, close } = open();
    await flush();
    opened[0]!.push("ready");
    await flush();
    show("hidden");
    show("visible");
    await flush();
    expect(opened).toHaveLength(2);
    opened[1]!.push("ready");
    await flush();
    expect(n.refresh).toBe(1);
    opened[1]!.push("change");
    await flush();
    expect(n.refresh).toBe(2);
    expect(n.down).toBe(0);
    close();
  });

  it("K1671-UN-004 答えを受けている最中（busy）は隠れても切らず、change も読む。つなぎ直しの合図でもつなぎ直す", async () => {
    const { n, close } = open(() => true);
    await flush();
    opened[0]!.push("ready");
    await flush();
    show("hidden");
    await flush();
    expect(opened[0]!.signal.aborted).toBe(false);
    opened[0]!.push("change");
    await flush();
    expect(n.refresh).toBe(1);
    opened[0]!.push("end:reconnect");
    await flush();
    expect(opened).toHaveLength(2);
    close();
  });

  it("K1671-UN-005 隠れている間に答えが終わったら、次のつなぎ直しの合図で止める。見えたら開き直して 1 回読む", async () => {
    let busy = true;
    const { n, close } = open(() => busy);
    await flush();
    opened[0]!.push("ready");
    show("hidden");
    busy = false;
    opened[0]!.push("end:reconnect");
    await flush();
    expect(opened).toHaveLength(1);
    show("visible");
    await flush();
    expect(opened).toHaveLength(2);
    opened[1]!.push("ready");
    await flush();
    expect(n.refresh).toBe(1);
    close();
  });

  it("K1671-UN-006 隠れたまま開いたら流れを開かず、見えたら開いて 1 回読む", async () => {
    show("hidden");
    const { n, close } = open();
    await flush();
    expect(opened).toHaveLength(0);
    show("visible");
    await flush();
    expect(opened).toHaveLength(1);
    opened[0]!.push("ready");
    await flush();
    expect(n.refresh).toBe(1);
    close();
  });

  it("K1671-UN-007 見えて開き直した流れが使えない（503）：見に行く形に戻し、読むのは 1 回", async () => {
    const { n, close } = open();
    await flush();
    opened[0]!.push("ready");
    await flush();
    show("hidden");
    status = 503;
    show("visible");
    await flush();
    expect(n.down).toBe(1);
    expect(n.refresh).toBe(1);
    show("hidden");
    show("visible");
    await flush();
    expect(opened, "使えない流れは開き直さない（前のまま）").toHaveLength(2);
    expect(n.refresh, "見えたら 1 回読む").toBe(2);
    close();
  });

  it("K1671-UN-008 閉じた後・ログインが切れた後は、見えても開かない・読まない", async () => {
    const a = open();
    await flush();
    a.close();
    show("hidden");
    show("visible");
    await flush();
    expect(opened).toHaveLength(1);
    const b = open();
    await flush();
    opened[1]!.push("end:unauthenticated");
    await flush();
    expect(b.n.out).toBe(1);
    show("hidden");
    show("visible");
    await flush();
    expect(opened).toHaveLength(2);
    expect(a.n.refresh + b.n.refresh).toBe(0);
    b.close();
  });
});

describe("K-1671 依頼の案待ちは、隠れている間は止める", () => {
  const MS = 5_000;
  function poll(read: () => Promise<boolean>, max = 24) {
    const n = { got: 0, late: 0 };
    const stop = startDraftPoll({
      read,
      ms: MS,
      max,
      onGot: () => void (n.got += 1),
      onLate: () => void (n.late += 1),
    });
    return { n, stop };
  }

  it("K1671-UN-009 見えている間は前のまま：5 秒ごとに読み、上限の回数で止めて onLate", async () => {
    vi.useFakeTimers();
    let reads = 0;
    const { n } = poll(async () => ((reads += 1), false), 3);
    await vi.advanceTimersByTimeAsync(MS - 1);
    expect(reads).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads).toBe(1);
    await vi.advanceTimersByTimeAsync(MS * 5);
    expect(reads).toBe(3);
    expect(n).toEqual({ got: 0, late: 1 });
  });

  it("K1671-UN-010 隠れている間は読まず、上限の回数にも数えない", async () => {
    vi.useFakeTimers();
    let reads = 0;
    const { n, stop } = poll(async () => ((reads += 1), false), 3);
    await vi.advanceTimersByTimeAsync(MS);
    show("hidden");
    await vi.advanceTimersByTimeAsync(MS * 100);
    expect(reads).toBe(1);
    expect(n.late).toBe(0);
    show("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(reads, "見えたらすぐ 1 回").toBe(2);
    await vi.advanceTimersByTimeAsync(MS * 2);
    expect(reads, "残りの 2 回（見えた時の 1 回は数えない）").toBe(4);
    expect(n.late).toBe(1);
    stop();
  });

  it("K1671-UN-011 見えた時の 1 回で案が入っていれば、そこで止める", async () => {
    vi.useFakeTimers();
    let ready = false;
    let reads = 0;
    const { n } = poll(async () => ((reads += 1), ready));
    show("hidden");
    ready = true;
    await vi.advanceTimersByTimeAsync(MS * 3);
    show("visible");
    await vi.advanceTimersByTimeAsync(MS * 3);
    expect(reads).toBe(1);
    expect(n).toEqual({ got: 1, late: 0 });
  });

  it("K1671-UN-012 読んでいる最中に隠れて見えても、重ねて読まない", async () => {
    vi.useFakeTimers();
    let reads = 0;
    let answer!: (v: boolean) => void;
    const { stop } = poll(() => ((reads += 1), new Promise<boolean>((r) => (answer = r))));
    await vi.advanceTimersByTimeAsync(MS);
    show("hidden");
    show("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toBe(1);
    answer(false);
    await vi.advanceTimersByTimeAsync(MS);
    expect(reads).toBe(2);
    stop();
  });

  it("K1671-UN-013 止めた後は、時間がたっても・見えても読まない。読みが落ちても次を読む", async () => {
    vi.useFakeTimers();
    let reads = 0;
    const { n, stop } = poll(async () => {
      reads += 1;
      throw new Error("down");
    });
    await vi.advanceTimersByTimeAsync(MS * 2);
    expect(reads).toBe(2);
    stop();
    show("hidden");
    show("visible");
    await vi.advanceTimersByTimeAsync(MS * 3);
    expect(reads).toBe(2);
    expect(n).toEqual({ got: 0, late: 0 });
  });
});
