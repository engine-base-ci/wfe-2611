// K-1377「チケットの詳細の画面が、承認の後の実行を一度も動いている形で読まないうちに PC が終えると、チケットを読み直さない」の
//   純粋な部分の試験（ブラウザ・口は使わない）。行 ID は 11_tickets/K-1377.md の行の表（K1377-UN-001〜005）。
//   見張りの決め（features/F4/create-ticket/run-watch.ts の watchRun・K-1377 が作る）：
//     実行の様子が分かったときの今の実行（id と状態）を前に見た形と比べ、チケットの詳細を読み直すかを返す。
//     読み直すのは、今の実行が終わった（動いていない）形で、① 同じ実行を前に動いている形で見ていた、か ② 前に見た実行と違う実行が
//     終わった形で初めて見えた（動いている形を一度も見ないうちに終わった）とき。最初に分かった形（前が無い）は読み直さない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import { watchRun, type RunSeen } from "@/features/F4/create-ticket/run-watch";

/** 動いている実行の状態（use-run.ts の ACTIVE と同じ 3 つ） */
const active = (s: string): boolean => ["queued", "running", "asking"].includes(s);
const seen = (id: string | null, status: string | null): RunSeen => ({ id, status });
const reloads = (prev: RunSeen | null, now: RunSeen): boolean => watchRun(prev, now, active).reload;

describe("K-1377 実行の見張り（チケットを読み直すか）", () => {
  it("K1377-UN-001 最初に分かった形（前が無い）は、終わった・動いている・実行が無い のどれでも読み直さない", () => {
    expect(reloads(null, seen("A", "done"))).toBe(false);
    expect(reloads(null, seen("A", "running"))).toBe(false);
    expect(reloads(null, seen(null, null))).toBe(false);
  });

  it("K1377-UN-002 同じ実行が動いている形から終わった形・止まった形に替わったら読み直す（今までの決め・K62-UI-029・030）", () => {
    expect(reloads(seen("A", "running"), seen("A", "done"))).toBe(true);
    expect(reloads(seen("A", "queued"), seen("A", "failed"))).toBe(true);
    expect(reloads(seen("A", "asking"), seen("A", "stopped"))).toBe(true);
  });

  it("K1377-UN-003 前に見た実行と違う実行が、終わった形で初めて見えたら読み直す（承認の後の実行を動いている形で一度も読まないうちに PC が終えた）", () => {
    expect(reloads(seen("A", "done"), seen("B", "done"))).toBe(true);
    expect(reloads(seen(null, null), seen("B", "done"))).toBe(true);
    expect(reloads(seen("A", "running"), seen("B", "failed"))).toBe(true);
  });

  it("K1377-UN-004 動いている間・同じ形のまま・実行が見えなくなった形・終わった実行どうしの同じ id は読み直さない", () => {
    expect(reloads(seen("A", "done"), seen("B", "queued"))).toBe(false);
    expect(reloads(seen("A", "running"), seen("A", "running"))).toBe(false);
    expect(reloads(seen("A", "queued"), seen("A", "running"))).toBe(false);
    expect(reloads(seen("B", "done"), seen("B", "done"))).toBe(false);
    expect(reloads(seen("A", "done"), seen("A", "failed"))).toBe(false);
    expect(reloads(seen("A", "done"), seen(null, null))).toBe(false);
    expect(reloads(seen("A", "running"), seen(null, null))).toBe(false);
  });

  it("K1377-UN-005 返す次の見張りは今見た形（id と状態）で、渡した前の形を書き換えない", () => {
    const prev = seen("A", "running");
    const now = seen("B", "done");
    const r = watchRun(prev, now, active);
    expect(r.next).toEqual({ id: "B", status: "done" });
    expect(prev).toEqual({ id: "A", status: "running" });
    expect(watchRun(r.next, seen("B", "done"), active)).toEqual({ next: { id: "B", status: "done" }, reload: false });
  });
});
