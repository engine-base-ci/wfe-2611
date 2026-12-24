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
  patchOne,
  readBars,
  readOne,
  readParents,
  type Bars,
  type ListFn,
  type ListPage,
  type PatchDeps,
} from "../features/F7/gantt/gantt-read";

type Query = Readonly<Record<string, string | number>>;
const r = (id: string, o: { due?: string | null; parent?: string | null; at?: string } = {}): Row => ({
  id,
  number: id.toUpperCase(),
  title: `題 ${id}`,
  due_on: o.due === undefined ? "2026-12-28" : o.due,
  start_on: null,
  parent_ticket_id: o.parent ?? null,
  ...(o.at ? { updated_at: o.at } : {}),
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

  it("K1592-UN-013 期限の順の合わせ（mergeByDue）：完了以外の組と完了の組を口の並びと同じ順の 1 つに（期限の近い順・期限の無い行は最後・同じ期限は更新の新しい順 → id）。2 つ目の組は期限の新しい順で届いてもよく、同じ期限の中は届いた順のまま（逆にならない）・更新の時刻の無い行どうしは渡した順・同じ id は 1 つ目を残す・元の並びは変えない", () => {
    const open = [
      r("o1", { due: "2026-11-01" }),
      r("o2", { due: "2026-11-10", at: "2026-11-02T00:00:00Z" }),
      r("o3", { due: null }),
    ];
    // 完了は期限の新しい順で届く（同じ期限 11/10 の中は更新の新しい順：d3 → d2）
    const done = [
      r("d3", { due: "2026-11-10", at: "2026-11-03T00:00:00Z" }),
      r("d2", { due: "2026-11-10", at: "2026-11-01T00:00:00Z" }),
      r("d1", { due: "2026-10-01" }),
      r("o1", { due: "2026-11-01" }),
    ];
    const before = [ids(open), ids(done)];
    expect(ids(mergeByDue(open, done))).toEqual(["d1", "o1", "d3", "o2", "d2", "o3"]);
    expect(ids(mergeByDue([], done))).toEqual(["d1", "o1", "d3", "d2"]);
    expect(ids(mergeByDue(open, []))).toEqual(["o1", "o2", "o3"]);
    // 更新の時刻が同じなら id の順・時刻の無い行どうしは渡した順（逆にしない）
    const same = { due: "2026-11-10", at: "2026-11-02T00:00:00Z" };
    expect(ids(mergeByDue([r("b", same)], [r("a", same)]))).toEqual(["a", "b"]);
    expect(ids(mergeByDue([r("z")], [r("y"), r("x")]))).toEqual(["z", "y", "x"]);
    expect([ids(open), ids(done)]).toEqual(before);
  });
});

describe("棒の読みの回数（gantt-read）", () => {
  it("K1592-UN-014 開いたとき（帯に完了の欄が無い）：完了以外が 3 頁（250 件）・完了が 1 頁なら一覧の口は 4 回だけ（捨てる読みが無い・親が答えに在れば ids の口は 0 回）。完了以外は帯の欄＋done=false・fields=start_on・sort=due_on・limit=100 で 2 回目からは前の答えの続きの鍵、完了は done=true・sort=due_on_desc。行は口の並びと同じ期限の順・上限の印は付かない。帯が完了の欄を持つとき（done=true）はその欄のまま sort=due_on で読む（分けない）", async () => {
    const f = fake((q) =>
      q["done"] === "true"
        ? { rows: [r("d1", { due: "2027-01-05" }), r("d0", { due: "2026-12-01" })], cursor: null }
        : paged((i) => r(`t${i}`, { parent: i > 0 ? "t0" : null }), 250)(q),
    );
    const band = { ...BASE, assignee_ids: "m-1" };
    const out = await readBars(f.list, band);
    expect(f.calls).toHaveLength(4);
    expect(f.calls.filter(isIds)).toHaveLength(0);
    expect(f.calls[0]).toEqual({ ...band, done: "false", fields: "start_on", sort: "due_on", limit: 100 });
    expect(f.calls.slice(0, 3).map((q) => q["cursor"])).toEqual([undefined, "100", "200"]);
    expect(f.calls[3]).toEqual({ ...band, done: "true", fields: "start_on", sort: DONE_SORT, limit: 100 });
    expect(out.rows).toHaveLength(252);
    expect(String(out.rows[0]!["id"])).toBe("d0");
    expect(String(out.rows[251]!["id"])).toBe("d1");
    expect(out.parents).toEqual([]);
    expect(out.capped).toBe(false);

    const g = fake(paged((i) => r(`t${i}`), 250));
    const only = await readBars(g.list, { ...BASE, done: "true" });
    expect(g.calls).toHaveLength(3);
    expect(g.calls.every((q) => q["done"] === "true" && q["sort"] === "due_on")).toBe(true);
    expect(only.rows).toHaveLength(250);
    expect(only.capped).toBe(false);
  });

  it("K1592-UN-015 上限（2,000 件）：口は合わせて 21 回まで。完了以外が 2,000 件を超えれば 20 回で止めて完了は読まない（行は完了以外だけ・上限の印）。完了以外 250 件・完了 5,000 件なら 3＋18 回で、完了は期限の新しい 1,750 件（古い完了は入らない）・行は 2,000 件・期限の近い順・上限の印。完了以外が丁度 2,000 件なら完了を 1 回だけ読んで上限の印を決める（完了が在れば付く・無ければ付かない）。帯が完了の欄を持つとき（done=false）は 20 回だけ", async () => {
    const reply =
      (openTotal: number, doneTotal = 5000) =>
      (q: Query) => {
        if (q["done"] === "false") return paged((i) => r(`o${i}`, { due: "2027-02-01" }), openTotal)(q);
        // 完了は期限の新しい順で届く（d0 が一番新しい 2026-12-31・1 件ごとに 1 日古い）
        return paged((i) => r(`d${i}`, { due: dayBefore("2026-12-31", i) }), doneTotal)(q);
      };
    const by = (calls: readonly Query[], v: string) => calls.filter((q) => q["done"] === v).length;

    const full = fake(reply(5000));
    const all = await readBars(full.list, BASE);
    expect([by(full.calls, "false"), by(full.calls, "true")]).toEqual([20, 0]);
    expect(full.calls).toHaveLength(20);
    expect(ids(all.rows).every((id) => id.startsWith("o"))).toBe(true);
    expect(all.rows).toHaveLength(GANTT_CAP);
    expect(all.capped).toBe(true);

    const f = fake(reply(250));
    const out = await readBars(f.list, BASE);
    expect([by(f.calls, "false"), by(f.calls, "true")]).toEqual([3, 18]);
    expect(f.calls).toHaveLength(21);
    expect(new Set(f.calls.filter((q) => q["done"] === "true").map((q) => q["sort"]))).toEqual(new Set([DONE_SORT]));
    expect(new Set(f.calls.filter((q) => q["done"] === "false").map((q) => q["sort"]))).toEqual(new Set(["due_on"]));
    expect(out.capped).toBe(true);
    expect(out.rows).toHaveLength(GANTT_CAP);
    expect(ids(out.rows).filter((id) => id.startsWith("o"))).toHaveLength(250);
    // 完了は新しい期限から 1,750 件（d0〜d1749）：それより古い完了（d1750 から）は入らない
    const doneIds = ids(out.rows).filter((id) => id.startsWith("d"));
    expect(new Set(doneIds)).toEqual(new Set(Array.from({ length: 1750 }, (_, i) => `d${i}`)));
    // 合わせて期限の近い順（完了の一番古い d1749 が先頭・完了の一番新しい d0 の後に完了以外の 2027-02-01）
    expect(String(out.rows[0]!["id"])).toBe("d1749");
    expect(String(out.rows[1749]!["id"])).toBe("d0");
    expect(String(out.rows[GANTT_CAP - 1]!["id"])).toBe("o249");
    const dues = out.rows.map((x) => String(x["due_on"]));
    expect(dues).toEqual([...dues].sort());

    const edge = fake(reply(GANTT_CAP));
    const atCap = await readBars(edge.list, BASE);
    expect([by(edge.calls, "false"), by(edge.calls, "true")]).toEqual([20, 1]);
    expect(atCap.rows).toHaveLength(GANTT_CAP);
    expect(ids(atCap.rows).every((id) => id.startsWith("o"))).toBe(true);
    expect(atCap.capped).toBe(true);
    const noDone = fake(reply(GANTT_CAP, 0));
    const exact = await readBars(noDone.list, BASE);
    expect(noDone.calls).toHaveLength(21);
    expect(exact.rows).toHaveLength(GANTT_CAP);
    expect(exact.capped).toBe(false);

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

  it("K1592-UN-017 棒を動かした・日を入れた後の読み（readOne）：一覧の口は 1 回だけで、その id の 1 行を帯の欄つきで読む（view・scope_id・帯の欄・言葉＋ids=その id・fields=start_on・limit=1）。答えに無ければ null（消えた・帯に合わなくなった）", async () => {
    const band = { ...BASE, done: "true", q: "請求" };
    const f = fake(() => ({ rows: [r("x"), r("a", { due: "2026-11-09" })], cursor: null }));
    const row = await readOne(f.list, "a", band);
    expect(f.calls).toEqual([{ ...band, ids: "a", fields: "start_on", limit: 1 }]);
    expect(row?.["due_on"]).toBe("2026-11-09");
    const none = fake(() => ({ rows: [r("x")], cursor: null }));
    expect(await readOne(none.list, "a", band)).toBeNull();
    expect(none.calls).toHaveLength(1);
  });

  it("K1592-UN-018 要らなくなった読みは止まる：どの口の呼び出しにも同じ signal を渡す（棒・親・1 行）。読んでいる途中で止めたら、その後は口を呼ばずに落ちる（残りの頁を読まない）", async () => {
    const ac = new AbortController();
    const f = fake((q) =>
      isIds(q) ? { rows: [r("p")], cursor: null } : paged((i) => r(`t${i}`, { parent: "p" }), 150)(q),
    );
    await readBars(f.list, BASE, ac.signal);
    await readOne(f.list, "t0", BASE, ac.signal);
    // 完了以外 2 頁＋完了 2 頁＋親 1 回＋1 行 1 回
    expect(f.calls).toHaveLength(6);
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

/** 作り物の手元の答え：patchOne に渡す出し入れと、全件の読み直し・書いた回数 */
function store(init: Bars | undefined, o: { fetching?: boolean; base?: Record<string, string> } = {}) {
  const s = { bars: init, reloads: 0, sets: 0 };
  const deps = (list: ListFn): PatchDeps => ({
    list,
    base: o.base ?? BASE,
    fetching: () => o.fetching ?? false,
    get: () => s.bars,
    set: (next) => {
      if (!s.bars) return;
      s.bars = next(s.bars);
      s.sets += 1;
    },
    reload: () => {
      s.reloads += 1;
    },
  });
  return { s, deps };
}
const bars = (rows: Row[], parents: Row[] = []): Bars => ({ rows, parents, capped: false });

describe("1 行の読み直し（patchOne）", () => {
  it("K1592-UN-019 1 行の読み直し（patchOne）の枝：全件を読んでいる途中・手元に答えが無いときは全件の読み直しに任せる（口は呼ばない・手元は書かない）。読めたら行を期限の順の位置へ差し替える（口は 1 回・元の答えは変えない）。答えに無ければ行を外す（帯が完了のとき、完了でない行に日を入れても棒は残らない）", async () => {
    const init = bars([r("a", { due: "2026-11-01" }), r("b", { due: "2026-11-05" }), r("c", { due: "2026-11-09" })]);
    const moved = fake(() => ({ rows: [r("a", { due: "2026-11-07" })], cursor: null }));

    const busy = store(init, { fetching: true });
    expect(await patchOne(busy.deps(moved.list), "a")).toBe("reload");
    const empty = store(undefined);
    expect(await patchOne(empty.deps(moved.list), "a")).toBe("reload");
    expect([busy.s.reloads, empty.s.reloads]).toEqual([1, 1]);
    expect([busy.s.sets, empty.s.sets]).toEqual([0, 0]);
    expect(moved.calls).toHaveLength(0);

    const ok = store(init);
    expect(await patchOne(ok.deps(moved.list), "a")).toBe("patched");
    expect(moved.calls).toEqual([{ ...BASE, ids: "a", fields: "start_on", limit: 1 }]);
    expect(ids(ok.s.bars!.rows)).toEqual(["b", "a", "c"]);
    expect(ok.s.bars!.rows[1]!["due_on"]).toBe("2026-11-07");
    expect(ok.s.reloads).toBe(0);
    expect(ids(init.rows)).toEqual(["a", "b", "c"]);
    expect(ok.s.bars).not.toBe(init);

    // 帯が完了（done=true）：日を入れた行が完了でなければ口は答えない → 行を外す（棒を残さない）
    const band = { ...BASE, done: "true" };
    const gone = fake(() => ({ rows: [], cursor: null }));
    const filtered = store(bars([...init.rows, r("n", { due: "2026-11-06" })]), { base: band });
    expect(await patchOne(filtered.deps(gone.list), "n")).toBe("dropped");
    expect(gone.calls).toEqual([{ ...band, ids: "n", fields: "start_on", limit: 1 }]);
    expect(ids(filtered.s.bars!.rows)).toEqual(["a", "b", "c"]);
    expect(filtered.s.reloads).toBe(0);
  });

  it("K1592-UN-020 1 行の読み直し（patchOne）の親：入った行の親が手元に無ければその親だけ ids で読んで足す（口は 2 回）・手元に在る親は読まない（口は 1 回）・同じ親を二度足さない。外した行が残った子の親なら、その親を ids で読んで絞り込みの外の親に足す", async () => {
    const init = bars([r("a", { due: "2026-11-01" })], [r("q")]);
    const f = fake((q) =>
      q["ids"] === "n"
        ? { rows: [r("n", { due: "2026-11-06", parent: "p" })], cursor: null }
        : { rows: [r("p", { due: null }), r("other")], cursor: null },
    );
    const st = store(init);
    expect(await patchOne(st.deps(f.list), "n")).toBe("patched");
    expect(f.calls).toHaveLength(2);
    expect(f.calls[1]).toEqual({ view: "all", ids: "p", fields: "start_on", limit: IDS_LIMIT });
    expect(ids(st.s.bars!.rows)).toEqual(["a", "n"]);
    expect(ids(st.s.bars!.parents)).toEqual(["q", "p"]);
    // もう一度同じ行：親 p は手元に在るので読まない（口は 1 回）・同じ親を二度足さない
    const before = f.calls.length;
    expect(await patchOne(st.deps(f.list), "n")).toBe("patched");
    expect(f.calls.length - before).toBe(1);
    expect(ids(st.s.bars!.parents)).toEqual(["q", "p"]);

    // 外した行（帯に合わなくなった親 m）が残った子 k の親：m を ids で読んで絞り込みの外の親に足す
    const g = fake((q) =>
      q["scope_id"] ? { rows: [], cursor: null } : { rows: [r("m", { due: "2027-03-01" })], cursor: null },
    );
    const kids = store(bars([r("m", { due: "2026-11-20" }), r("k", { due: "2026-11-10", parent: "m" })]));
    expect(await patchOne(kids.deps(g.list), "m")).toBe("dropped");
    expect(g.calls).toHaveLength(2);
    expect(g.calls[1]).toEqual({ view: "all", ids: "m", fields: "start_on", limit: IDS_LIMIT });
    expect(ids(kids.s.bars!.rows)).toEqual(["k"]);
    expect(ids(kids.s.bars!.parents)).toEqual(["m"]);
  });

  it("K1592-UN-021 1 行の読み直しが落ちた：1 行の読みが落ちたら投げる（429 を含む）・手元の答えは書かない・全件は読み直さない。親の読みで同時に走る 1 本が落ちたら残りの組は始めずに落ちる（手元は書かない）。止められた読み（同じ行を続けて動かした古い読み）は手元を書かない", async () => {
    const init = bars([r("a", { due: "2026-11-01" })]);
    class Limited extends Error {
      readonly status = 429;
    }
    const down = fake(() => {
      throw new Limited("429");
    });
    const st = store(init);
    await expect(patchOne(st.deps(down.list), "a")).rejects.toBeInstanceOf(Limited);
    expect(down.calls).toHaveLength(1);
    expect(st.s.bars).toBe(init);
    expect([st.s.sets, st.s.reloads]).toEqual([0, 0]);

    // 親の読み：950 個の親を 100 個ずつ 10 組。2 つ目の組（p100 を含む）が落ちたら残りの組は始めない（10 回は呼ばない）・手元は書かない
    const kids = Array.from({ length: 950 }, (_, i) => r(`k${i}`, { parent: `p${i}` }));
    const second = (q: Query) => String(q["ids"]).split(",").includes("p100");
    const half = fake((q) => {
      if (second(q)) throw new Error("落ちた");
      return {
        rows: String(q["ids"])
          .split(",")
          .map((id) => r(id)),
        cursor: null,
      };
    });
    await expect(readParents(half.list, kids, kids)).rejects.toThrow("落ちた");
    expect(half.calls.length).toBeGreaterThanOrEqual(2);
    expect(half.calls.length).toBeLessThan(10);
    const many = store(bars(kids));
    const viaPatch = fake((q) => {
      if (q["scope_id"]) return { rows: [r("k0", { parent: "p0" })], cursor: null };
      if (second(q)) throw new Error("落ちた");
      return { rows: [], cursor: null };
    });
    await expect(patchOne(many.deps(viaPatch.list), "k0")).rejects.toThrow("落ちた");
    expect(many.s.sets).toBe(0);
    expect(many.s.reloads).toBe(0);

    // 止められた読み：答えが届く前に止まっていたら手元を書かない
    const ac = new AbortController();
    const late = fake(() => {
      ac.abort();
      return { rows: [r("a", { due: "2026-12-01" })], cursor: null };
    });
    const stale = store(init);
    expect(await patchOne(stale.deps(late.list), "a", ac.signal)).toBe("stale");
    expect(stale.s.bars).toBe(init);
    expect([stale.s.sets, stale.s.reloads]).toEqual([0, 0]);
  });
});
