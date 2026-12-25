// K-1671「書いた後に外枠の数を合わせる」の単体の試験（ブラウザ・口は使わない）。行 ID（K1671-UN-014〜019）は 11_tickets/K-1671.md の表と 1 対 1。
//   外枠の口の読み（readShell）は手で答えを出す作り物に替え、本物の QueryClient で見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reads: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
let token = "tok-a";
vi.mock("@/lib/api/client", () => ({ getToken: () => token }));
vi.mock("@/features/F4/create-ticket/ticket-shell", () => ({
  SHELL_KEY: ["k138-shell", "shell"],
  readShell: () => new Promise((resolve, reject) => reads.push({ resolve, reject })),
}));
const { dropTicket, queueKey, settleDecided, settleShell } = await import("@/features/F5/approve-complete/settle");

const SHELL = ["k138-shell", "shell"] as const;
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
/** 今見ている物の見本（答えは手元に在るので読みに行かない）。enabled: false の見張りは「見ていない」と数えられるので使わない */
const watch = (qc: QueryClient, queryKey: readonly unknown[]) =>
  new QueryObserver(qc, {
    queryKey,
    staleTime: Infinity,
    queryFn: () => Promise.reject(new Error("読まない")),
  }).subscribe(() => undefined);
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
};
beforeEach(() => {
  reads.length = 0;
  token = "tok-a";
});

describe("K-1671 書いた後に外枠の数を合わせる", () => {
  it("K1671-UN-014 外枠の答えが在れば 1 回読んで入れ替える。まだ無ければ読まない", async () => {
    const qc = client();
    await settleShell(qc, "approvals");
    expect(reads).toHaveLength(0);
    qc.setQueryData(SHELL, { approvals_waiting: 3 });
    const p = settleShell(qc, "approvals");
    expect(reads).toHaveLength(1);
    reads[0]!.resolve({ approvals_waiting: 2 });
    await p;
    expect(qc.getQueryData(SHELL)).toEqual({ approvals_waiting: 2 });
  });

  it("K1671-UN-015 読めなければ前の答えのまま（失敗にしない＝左のメニューを空にしない）。次に使う時に読み直す印だけ付ける", async () => {
    const qc = client();
    qc.setQueryData(SHELL, { approvals_waiting: 3 });
    const p = settleShell(qc, "approvals");
    reads[0]!.reject(new Error("503"));
    await p;
    const s = qc.getQueryState(SHELL)!;
    expect(s.status).toBe("success");
    expect(s.data).toEqual({ approvals_waiting: 3 });
    expect(s.isInvalidated).toBe(true);
  });

  it("K1671-UN-016 続けて書いたら、後の読みの答えだけを入れる（古い答えが後から来ても上書きしない）", async () => {
    const qc = client();
    qc.setQueryData(SHELL, { approvals_waiting: 3 });
    const a = settleShell(qc, "approvals");
    const b = settleShell(qc, "approvals");
    reads[1]!.resolve({ approvals_waiting: 1 });
    await b;
    reads[0]!.resolve({ approvals_waiting: 2 });
    await a;
    expect(qc.getQueryData(SHELL)).toEqual({ approvals_waiting: 1 });
  });

  it("K1671-UN-017 読んでいる間にログインした人が替わったら入れない", async () => {
    const qc = client();
    qc.setQueryData(SHELL, { who: "b" });
    const p = settleShell(qc, "approvals");
    token = "tok-b";
    reads[0]!.resolve({ who: "a" });
    await p;
    expect(qc.getQueryData(SHELL)).toEqual({ who: "b" });
  });

  it("K1671-UN-018 決めた・もう決まっていた（409）・無くなっていた（404）は合わせ、ほかの断り（401・403・503）は読まない。詳細で決めたら、見ていない承認待ちの一覧の古い答えを捨てる", async () => {
    const qc = client();
    qc.setQueryData(SHELL, { approvals_waiting: 3 });
    for (const status of [401, 403, 503]) settleDecided(qc, "tickets", { ok: false, status });
    expect(reads).toHaveLength(0);
    qc.setQueryData([...queueKey, "all"], ["old"]);
    qc.setQueryData([...queueKey, "due"], ["shown"]);
    const off = watch(qc, [...queueKey, "due"]);
    settleDecided(qc, "approvals", { ok: true, status: 201 });
    expect(reads).toHaveLength(1);
    expect(qc.getQueryData([...queueKey, "all"]), "承認待ちを見ている間は、ほかの絞りの答えを残す").toEqual(["old"]);
    off();
    settleDecided(qc, "tickets", { ok: false, status: 409 });
    settleDecided(qc, "tickets", { ok: false, status: 404 });
    expect(reads).toHaveLength(3);
    expect(qc.getQueryData([...queueKey, "all"])).toBeUndefined();
    for (const r of reads) r.resolve({ approvals_waiting: 2 });
    await flush();
  });

  it("K1671-UN-019 チケットへ移る前に、そのチケットの見ていない答えだけを捨てる（今見ている物・ほかのチケットは残す）", () => {
    const qc = client();
    qc.setQueryData(["k63", "ticket", "t-1"], "old");
    qc.setQueryData(["k63", "ticket", "t-2"], "other");
    qc.setQueryData(["k740", "checks", "t-1"], "shown");
    const off = watch(qc, ["k740", "checks", "t-1"]);
    dropTicket(qc, "t-1");
    expect(qc.getQueryData(["k63", "ticket", "t-1"])).toBeUndefined();
    expect(qc.getQueryData(["k63", "ticket", "t-2"])).toBe("other");
    expect(qc.getQueryData(["k740", "checks", "t-1"])).toBe("shown");
    off();
  });
});
