// v1.0.7 K-1592 のレビューの直し「ガントの読みの回数」の単体の試験（純粋な手順だけ・ブラウザ不要・口は作り物を渡して呼んだ数を数える）。
//   features/F7/gantt/gantt-read.ts（最初の頁 readFor・続き readMore・動かした後の読み直し readAgain・書いた日付を写す withDue と withPlaced）。
//   K-1678 で読み方が替わった：全部を先に読む・2,000 件で止める・親を ids で読む・1 行だけを読み直す形は無くなったので、
//     UN-011（頼む親）・013（期限の順の合わせ）・015（上限）・016（ids の親）・020（1 行の読みの親）は外した（訳は 11_tickets/K-1678.md）。
//   行 ID（K1592-UN-…）は 11_tickets/K-1592.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import {
  readAgain,
  readFor,
  readMore,
  withDue,
  withPlaced,
  type GanttItem,
  type GanttRead,
  type ListFn,
} from "../features/F7/gantt/gantt-read";

type Query = Readonly<Record<string, string | number>>;
const r = (id: string, due = "2026-12-28"): GanttItem => ({
  id,
  number: id.toUpperCase(),
  title: `題 ${id}`,
  due_on: due,
  start_on: null,
  parent_ticket_id: null,
  tree: { depth: 0, parent_id: null, child_count: 0, context: false },
  span: { start: due, end: due },
});
const ids = (rows: readonly GanttItem[]) => rows.map((x) => x.id);
const BASE = { view: "all", scope_id: "s-1" };
const read = (rows: GanttItem[], next: string | null = null): GanttRead => ({
  rows,
  next,
  totals: { total: rows.length, contextTotal: 0 },
  period: { from: "2026-10-01", to: "2027-03-31" },
});

/** 作り物の口：呼ばれた問い合わせと signal を覚え、reply の答えを返す */
function fake(reply: (q: Query, n: number) => GanttRead) {
  const calls: Query[] = [];
  const signals: AbortSignal[] = [];
  const list: ListFn = async (q, signal) => {
    calls.push(q);
    signals.push(signal);
    await Promise.resolve();
    return reply(q, calls.length);
  };
  return { list, calls, signals };
}
/** 全部で total 件を limit の行数ずつ返す答え（続きの鍵は「何行目から」） */
const paged =
  (total: number) =>
  (q: Query): GanttRead => {
    const from = Number(q["cursor"] ?? 0);
    const to = Math.min(from + Number(q["limit"]), total);
    const rows = Array.from({ length: to - from }, (_, k) => r(`t${from + k}`));
    return read(rows, to < total ? String(to) : null);
  };
const on = () => new AbortController().signal;

describe("手元の行に書いた日付を写す（withDue・withPlaced）", () => {
  it("K1592-UN-012 手元の 1 行の日付を写す：その行の期限と棒だけが替わり、並びは動かさない（並べ直すのは口の答え）。手元に無かった行は足す・手元に無い id の期限は写さない・元の並びは変えない", () => {
    const now = read([r("a", "2026-11-01"), r("b", "2026-11-05"), r("c", "2026-11-09")]);
    const before = ids(now.rows);
    const moved = withDue(now, "a", { due: "2026-11-20" });
    expect(ids(moved.rows)).toEqual(["a", "b", "c"]);
    expect(moved.rows[0]).toMatchObject({ due_on: "2026-11-20", span: { start: "2026-11-20", end: "2026-11-20" } });
    expect(ids(withPlaced(now, { id: "z", due_on: null }, { due: "2026-11-06" }).rows)).toEqual(["a", "b", "c", "z"]);
    expect(withDue(now, "zz", { due: "2026-11-06" })).toBe(now);
    expect(ids(now.rows)).toEqual(before);
    expect(now.rows[0]!.due_on).toBe("2026-11-01");
  });
});

describe("棒の読みの回数（gantt-read）", () => {
  it("K1592-UN-014 開いたとき：250 件あっても一覧の口は 1 回だけ（帯の欄＋gantt=true・fields=start_on・limit=50・続きの鍵なし。sort・ids は付けず、完了と完了以外に分けない）。帯が完了の欄を持つとき（done=true）はその欄のまま 1 回", async () => {
    const band = { ...BASE, assignee_ids: "m-1" };
    const f = fake(paged(250));
    const out = await readFor(f.list, band, 0, on());
    expect(f.calls).toEqual([{ ...band, gantt: "true", fields: "start_on", limit: 50 }]);
    expect([out.rows.length, out.next]).toEqual([50, "50"]);

    const g = fake(paged(250));
    await readFor(g.list, { ...BASE, done: "true" }, 0, on());
    expect(g.calls).toEqual([{ ...BASE, done: "true", gantt: "true", fields: "start_on", limit: 50 }]);
  });

  it("K1592-UN-017 棒を動かした・日を入れた後の読み（readAgain）：手元が 100 行までなら一覧の口は 1 回だけで、帯の欄つきで 1 頁目から読む（view・scope_id・帯の欄・言葉＋gantt=true・fields=start_on・limit=100）。帯に合わなくなった行は答えに無いので残らない", async () => {
    const band = { ...BASE, done: "true", q: "請求" };
    const f = fake(() => read([r("x"), r("b", "2026-11-09")]));
    const out = await readAgain(f.list, band, 3, on());
    expect(f.calls).toEqual([{ ...band, gantt: "true", fields: "start_on", limit: 100 }]);
    expect(ids(out.rows)).toEqual(["x", "b"]);
  });

  it("K1592-UN-018 要らなくなった読みは止まる：どの口の呼び出しにも同じ signal を渡す（最初・続き・読み直し）。読んでいる途中で止めたら、その後は口を呼ばずに落ちる（残りの頁を読まない）", async () => {
    const ac = new AbortController();
    const f = fake(paged(300));
    const now = await readFor(f.list, BASE, 0, ac.signal);
    await readMore({
      list: f.list,
      base: BASE,
      now,
      signal: ac.signal,
      visible: (rows) => rows.length,
      onPage: () => undefined,
    });
    await readAgain(f.list, BASE, 150, ac.signal);
    // 最初 1 回＋続き 1 回＋読み直し 2 回
    expect(f.calls).toHaveLength(4);
    expect(f.signals.every((s) => s === ac.signal)).toBe(true);

    const stop = new AbortController();
    const g = fake((q, n) => {
      if (n === 2) stop.abort();
      return paged(1000)(q);
    });
    await expect(readAgain(g.list, BASE, 1000, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(g.calls).toHaveLength(2);
  });

  it("K1592-UN-019 動かした後の読み直し（readAgain）の枝：手元の行数に届くまで 100 行ずつ順に読み（230 行なら 3 回）、揃ってから 1 つの答えで返す（元の答えは変えない）。続きが無くなればそこで終わる", async () => {
    const f = fake(paged(1000));
    const out = await readAgain(f.list, BASE, 230, on());
    expect(f.calls.map((q) => [q["limit"], q["cursor"]])).toEqual([
      [100, undefined],
      [100, "100"],
      [100, "200"],
    ]);
    expect([out.rows.length, out.next]).toEqual([300, "300"]);
    expect(new Set(ids(out.rows)).size).toBe(300);
    const short = fake(paged(120));
    const all = await readAgain(short.list, BASE, 230, on());
    expect(short.calls).toHaveLength(2);
    expect([all.rows.length, all.next]).toEqual([120, null]);
  });

  it("K1592-UN-021 読み直しが落ちた：落ちたらそのまま投げる（429 を含む）・途中まで読めた行は返さない・続きの頁は読まない。止められた読み（続けて動かした古い読み）は、答えが届いても返さない", async () => {
    class Limited extends Error {
      readonly status = 429;
    }
    const down = fake(() => {
      throw new Limited("429");
    });
    await expect(readAgain(down.list, BASE, 10, on())).rejects.toBeInstanceOf(Limited);
    expect(down.calls).toHaveLength(1);
    const half = fake((q, n) => {
      if (n === 2) throw new Error("落ちた");
      return paged(950)(q);
    });
    await expect(readAgain(half.list, BASE, 950, on())).rejects.toThrow("落ちた");
    expect(half.calls).toHaveLength(2);
    const ac = new AbortController();
    const late = fake(() => {
      ac.abort();
      return read([r("a", "2026-12-01")]);
    });
    await expect(readAgain(late.list, BASE, 1, ac.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
