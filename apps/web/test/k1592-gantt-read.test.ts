// v1.0.7 K-1592 のレビューの直し「ガントの読みの回数」の単体の試験（純粋な手順だけ・ブラウザ不要・口は作り物を渡して呼んだ数を数える）。
//   features/F7/gantt/gantt-read.ts（棒の読み readBars・絞り込みの外の親 readParents・1 行だけの読み readOne）と
//   features/F7/gantt/gantt-period.ts（頼む親 wantedParents・手元の行の作り直し patchRows・期限の順の合わせ mergeByDue）。
//   行 ID（K1592-UN-…）は 11_tickets/K-1592.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import { GANTT_CAP, mergeByDue, patchRows, wantedParents, type Row } from "../features/F7/gantt/gantt-period";
import {
  BAR_LIMIT,
  DONE_SORT,
  IDS_LIMIT,
  PARENT_POOL,
  readBars,
  readOne,
  readParents,
  type ListFn,
  type ListPage,
} from "../features/F7/gantt/gantt-read";

type Query = Readonly<Record<string, string | number>>;
const r = (id: string, o: { due?: string | null; parent?: string | null } = {}): Row => ({
  id,
  number: id.toUpperCase(),
  title: `題 ${id}`,
  due_on: o.due === undefined ? "2026-12-28" : o.due,
  start_on: null,
  parent_ticket_id: o.parent ?? null,
});
const ids = (rows: readonly Row[]) => rows.map((x) => String(x["id"]));
/** day の n 日前（YYYY-MM-DD・UTC で数える） */
const dayBefore = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const BASE = { view: "all", scope_id: "s-1" };

/** 作り物の口：呼ばれた問い合わせと signal を覚え、reply の答えを返す。同時に走っている数の一番多い時も覚える */
function fake(reply: (q: Query, n: number) => ListPage | Promise<ListPage>) {
  const calls: Query[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  const run = { now: 0, peak: 0 };
  const list: ListFn = async (q, signal) => {
    calls.push(q);
    signals.push(signal);
    run.now += 1;
    run.peak = Math.max(run.peak, run.now);
    try {
      // 口の答えは次の番で届く（同時に走る数を数えられるように、1 回は順番をゆずる）
      await Promise.resolve();
      return await reply(q, calls.length);
    } finally {
      run.now -= 1;
    }
  };
  return { list, calls, signals, run };
}
/** 100 件ずつ total 件を返す答え（続きの鍵は「何件目から」） */
const paged =
  (make: (i: number) => Row, total: number) =>
  (q: Query): ListPage => {
    const from = Number(q["cursor"] ?? 0);
    const to = Math.min(from + BAR_LIMIT, total);
    return {
      rows: Array.from({ length: to - from }, (_, k) => make(from + k)),
      cursor: to < total ? String(to) : null,
    };
  };
const isIds = (q: Query) => q["ids"] !== undefined;

describe("頼む親・手元の行の作り直し・期限の順の合わせ（gantt-period）", () => {
  it("K1592-UN-011 頼む親（wantedParents）：期限のある行の親で手元に無い物だけ・期限の無い行の親は頼まない・手元に在る親（期限なしでも）はその先の親をたどる・頼み済みの id は頼まない・重なりなし・5 段まで", () => {
    const rows = [
      r("a", { parent: "p1" }),
      r("b", { parent: "p1" }),
      r("c", { due: null, parent: "p2" }),
      r("d", { parent: "own" }),
      r("own", { due: null, parent: "p3" }),
    ];
    const known = new Map(rows.map((x) => [String(x["id"]), x] as const));
    expect(wantedParents(rows, known, new Set()).sort()).toEqual(["p1", "p3"]);
    expect(wantedParents(rows, known, new Set(["p1"]))).toEqual(["p3"]);
    // 5 段まで：自分を 1 段目として 4 つ上の親までたどり、その先（5 つ上）は頼まない
    const chain = [
      r("x", { parent: "u1" }),
      r("u1", { parent: "u2" }),
      r("u2", { parent: "u3" }),
      r("u3", { parent: "u4" }),
    ];
    const deep = new Map(chain.map((x) => [String(x["id"]), x] as const));
    expect(wantedParents([chain[0]!], deep, new Set())).toEqual(["u4"]);
    const deeper = new Map([...deep, ["u4", r("u4", { parent: "u5" })] as const]);
    expect(wantedParents([chain[0]!], deeper, new Set())).toEqual([]);
    // 親が自分に戻る輪は止まる
    const loop = new Map([["l1", r("l1", { parent: "l2" })] as const, ["l2", r("l2", { parent: "l1" })] as const]);
    expect(wantedParents([loop.get("l1")!], loop, new Set())).toEqual([]);
  });

  it("K1592-UN-012 手元の行の作り直し（patchRows）：読み直した 1 行を前の位置から外して期限の順の位置に入れる（同じ期限の中では先頭）・手元に無かった行は足す・null なら外す・元の並びは変えない", () => {
    const rows = [
      r("a", { due: "2026-11-01" }),
      r("b", { due: "2026-11-05" }),
      r("c", { due: "2026-11-09" }),
      r("n", { due: null }),
    ];
    const before = ids(rows);
    expect(ids(patchRows(rows, "a", r("a", { due: "2026-11-09" })))).toEqual(["b", "a", "c", "n"]);
    expect(ids(patchRows(rows, "c", r("c", { due: "2026-10-01" })))).toEqual(["c", "a", "b", "n"]);
    expect(ids(patchRows(rows, "z", r("z", { due: "2026-11-06" })))).toEqual(["a", "b", "z", "c", "n"]);
    expect(ids(patchRows(rows, "z", r("z", { due: "2027-01-01" })))).toEqual(["a", "b", "c", "z", "n"]);
    expect(ids(patchRows(rows, "b", null))).toEqual(["a", "c", "n"]);
    expect(ids(patchRows(rows, "zz", null))).toEqual(before);
    expect(patchRows(rows, "a", r("a", { due: "2026-11-09" }))[1]!["due_on"]).toBe("2026-11-09");
    expect(ids(rows)).toEqual(before);
  });

  it("K1592-UN-013 期限の順の合わせ（mergeByDue）：2 つの組を期限の順の 1 つに・同じ期限は 1 つ目の組が先・同じ id は 1 つ目を残す・期限の無い行は最後", () => {
    const open = [r("o1", { due: "2026-11-01" }), r("o2", { due: "2026-11-10" }), r("o3", { due: null })];
    const done = [r("d1", { due: "2026-10-01" }), r("d2", { due: "2026-11-10" }), r("o1", { due: "2026-11-01" })];
    expect(ids(mergeByDue(open, done))).toEqual(["d1", "o1", "o2", "d2", "o3"]);
    expect(ids(mergeByDue([], done))).toEqual(["d1", "d2", "o1"]);
    expect(ids(mergeByDue(open, []))).toEqual(["o1", "o2", "o3"]);
  });
});

describe("棒の読みの回数（gantt-read）", () => {
  it("K1592-UN-014 開いたとき：答えが 3 頁（250 件）なら一覧の口は 3 回だけ（親が答えに在れば ids の口は 0 回）。問い合わせは帯の欄＋fields=start_on・sort=due_on・limit=100、2 回目からは前の答えの続きの鍵。上限の印は付かない", async () => {
    const f = fake(paged((i) => r(`t${i}`, { parent: i > 0 ? "t0" : null }), 250));
    const out = await readBars(f.list, { ...BASE, assignee_ids: "m-1" });
    expect(f.calls).toHaveLength(3);
    expect(f.calls.filter(isIds)).toHaveLength(0);
    expect(f.calls[0]).toEqual({ ...BASE, assignee_ids: "m-1", fields: "start_on", sort: "due_on", limit: 100 });
    expect(f.calls.map((q) => q["cursor"])).toEqual([undefined, "100", "200"]);
    expect(out.rows).toHaveLength(250);
    expect(out.parents).toEqual([]);
    expect(out.capped).toBe(false);
  });

  it("K1592-UN-015 上限を超えたとき（帯に完了の欄が無い）：20 回（2,000 件）で続きがあれば、完了以外（done=false・sort=due_on）を先に読み、残りを完了（done=true・sort=due_on_desc＝期限の新しい順）で 2,000 件まで埋める。完了以外 250 件なら 20＋3＋18 回・行は 2,000 件で完了以外は全部入り、完了は期限の新しい 1,750 件（古い完了は入らない）・合わせて期限の近い順・上限の印が付く。完了以外だけで 2,000 件あれば完了は読まない。帯が完了の欄を持つとき（done=false）は 20 回だけ", async () => {
    const reply = (openTotal: number) => (q: Query) => {
      if (q["done"] === "false") return paged((i) => r(`o${i}`, { due: "2027-02-01" }), openTotal)(q);
      // 完了は期限の新しい順で届く（d0 が一番新しい 2026-12-31・1 件ごとに 1 日古い）
      if (q["done"] === "true") return paged((i) => r(`d${i}`, { due: dayBefore("2026-12-31", i) }), 5000)(q);
      return paged((i) => r(`m${i}`, { due: "2026-01-01" }), 5000)(q);
    };
    const f = fake(reply(250));
    const out = await readBars(f.list, BASE);
    const by = (v: string | undefined) => f.calls.filter((q) => q["done"] === v).length;
    expect([by(undefined), by("false"), by("true")]).toEqual([20, 3, 18]);
    expect(f.calls).toHaveLength(41);
    expect(out.capped).toBe(true);
    expect(out.rows).toHaveLength(GANTT_CAP);
    expect(ids(out.rows).filter((id) => id.startsWith("o"))).toHaveLength(250);
    expect(ids(out.rows).filter((id) => id.startsWith("d"))).toHaveLength(1750);
    expect(ids(out.rows).filter((id) => id.startsWith("m"))).toHaveLength(0);
    // 並び：完了以外は sort=due_on のまま・完了だけ期限の新しい順（DONE_SORT）
    expect(new Set(f.calls.filter((q) => q["done"] === "true").map((q) => q["sort"]))).toEqual(new Set([DONE_SORT]));
    expect(new Set(f.calls.filter((q) => q["done"] !== "true").map((q) => q["sort"]))).toEqual(new Set(["due_on"]));
    // 完了は新しい期限から 1,750 件（d0〜d1749）：それより古い完了（d1750 から）は入らない
    const doneIds = ids(out.rows).filter((id) => id.startsWith("d"));
    expect(new Set(doneIds)).toEqual(new Set(Array.from({ length: 1750 }, (_, i) => `d${i}`)));
    // 合わせて期限の近い順（完了の一番古い d1749 が先頭・完了の一番新しい d0 の後に完了以外の 2027-02-01）
    expect(String(out.rows[0]!["id"])).toBe("d1749");
    expect(String(out.rows[1749]!["id"])).toBe("d0");
    expect(String(out.rows[GANTT_CAP - 1]!["id"])).toBe("o249");
    const dues = out.rows.map((x) => String(x["due_on"]));
    expect(dues).toEqual([...dues].sort());

    const full = fake(reply(5000));
    const all = await readBars(full.list, BASE);
    expect(full.calls.filter((q) => q["done"] === "true")).toHaveLength(0);
    expect(full.calls).toHaveLength(40);
    expect(ids(all.rows).every((id) => id.startsWith("o"))).toBe(true);
    expect(all.rows).toHaveLength(GANTT_CAP);

    const band = fake(reply(5000));
    const onlyOpen = await readBars(band.list, { ...BASE, done: "false" });
    expect(band.calls).toHaveLength(20);
    expect(onlyOpen.capped).toBe(true);
    expect(onlyOpen.rows).toHaveLength(GANTT_CAP);
  });

  it("K1592-UN-016 絞り込みの外の親：頼むのは出す行（期限のある行）の親だけ（期限の無い行の親は頼まない）・帯の欄も scope_id も付けない（view=all・ids・fields=start_on・limit=100）。250 個なら 100 個ずつ 3 回を同時に（同時に走るのは PARENT_POOL 本まで）、その親の親は次の段で 1 回。答えのうち頼んだ id だけを使う", async () => {
    const kids = Array.from({ length: 250 }, (_, i) => r(`k${i}`, { parent: `p${i}` }));
    const undated = r("u", { due: null, parent: "never" });
    const f = fake((q) => {
      if (!isIds(q)) return { rows: [...kids, undated], cursor: null };
      const want = String(q["ids"]).split(",");
      // 親 p0 だけがさらに親 g を持つ。頼んでいない行（other）も混ぜて返す
      const rows = want.map((id) => r(id, { parent: id === "p0" ? "g" : null }));
      return { rows: [...rows, r("other")], cursor: null };
    });
    const out = await readBars(f.list, { ...BASE, assignee_ids: "m-1" });
    const asks = f.calls.filter(isIds);
    expect(asks).toHaveLength(4);
    expect(asks.slice(0, 3).map((q) => String(q["ids"]).split(",").length)).toEqual([IDS_LIMIT, IDS_LIMIT, 50]);
    expect(asks[3]!["ids"]).toBe("g");
    expect(Object.keys(asks[0]!).sort()).toEqual(["fields", "ids", "limit", "view"]);
    expect(asks[0]).toMatchObject({ view: "all", fields: "start_on", limit: IDS_LIMIT });
    expect(asks.some((q) => String(q["ids"]).split(",").includes("never"))).toBe(false);
    expect(f.run.peak).toBeGreaterThan(1);
    expect(f.run.peak).toBeLessThanOrEqual(PARENT_POOL);
    expect(out.parents).toHaveLength(251);
    expect(ids(out.parents)).not.toContain("other");
    // 手元に在る親は頼まない（readParents に手元の行を渡す）
    const g = fake(() => ({ rows: [], cursor: null }));
    expect(await readParents(g.list, [kids[0]!], [kids[0]!, r("p0")])).toEqual([]);
    expect(g.calls).toHaveLength(0);
  });

  it("K1592-UN-017 棒を動かした・日を入れた後の読み（readOne）：一覧の口は 1 回だけで、その id の 1 行（view=all・ids=その id・fields=start_on・limit=1・帯の欄なし）。答えに無ければ null", async () => {
    const f = fake(() => ({ rows: [r("x"), r("a", { due: "2026-11-09" })], cursor: null }));
    const row = await readOne(f.list, "a");
    expect(f.calls).toEqual([{ view: "all", ids: "a", fields: "start_on", limit: 1 }]);
    expect(row?.["due_on"]).toBe("2026-11-09");
    const none = fake(() => ({ rows: [r("x")], cursor: null }));
    expect(await readOne(none.list, "a")).toBeNull();
    expect(none.calls).toHaveLength(1);
  });

  it("K1592-UN-018 要らなくなった読みは止まる：どの口の呼び出しにも同じ signal を渡す（棒・親・1 行）。読んでいる途中で止めたら、その後は口を呼ばずに落ちる（残りの頁を読まない）", async () => {
    const ac = new AbortController();
    const f = fake((q) =>
      isIds(q) ? { rows: [r("p")], cursor: null } : paged((i) => r(`t${i}`, { parent: "p" }), 150)(q),
    );
    await readBars(f.list, BASE, ac.signal);
    await readOne(f.list, "t0", ac.signal);
    expect(f.calls).toHaveLength(4);
    expect(f.signals.every((s) => s === ac.signal)).toBe(true);

    const stop = new AbortController();
    const g = fake((q, n) => {
      if (n === 2) stop.abort();
      return paged((i) => r(`t${i}`), 1000)(q);
    });
    await expect(readBars(g.list, BASE, stop.signal)).rejects.toBeDefined();
    expect(g.calls).toHaveLength(2);
  });
});
