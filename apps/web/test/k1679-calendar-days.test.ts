// K-1679「カレンダーの月を、日ごとの先の 2 件と正しい『ほか N 件』だけで先に出す」の単体の試験（ブラウザなし）。
//   行 ID（K1679-UN-…）は 11_tickets/K-1679.md の表の行と 1 対 1。口（lib/api/call）だけを差し替え、読みと組み立て（calendar-read.ts・month.ts）は本物
import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  asked: [] as Record<string, unknown>[],
  answer: { ok: true, status: 200, data: [], meta: {} } as Record<string, unknown>,
}));
vi.mock("@/components/k", async () => await import("@/components/k/error-of"));
vi.mock("@/lib/api/call", () => ({
  call: async (_op: string, a: { query: Record<string, unknown> }) => {
    st.asked.push(a.query);
    return st.answer;
  },
}));

import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import {
  codeOf,
  mergeDays,
  pagedState,
  readDay,
  readDays,
  readMore,
  readNone,
  withoutRow,
  type PagedQuery,
  type TicketPage,
} from "@/features/F7/calendar/calendar-read";
import { buildMonthCells, type CalItem } from "@/features/F7/calendar/month";

const row = (id: string, due: string | null): ListItem => ({
  id,
  number: `EG-${id}`,
  title: `チケット ${id}`,
  kind: null,
  stage: null,
  assignee: null,
  delegated_to_clone: false,
  due_on: due,
  overdue: false,
  updated_at: "2026-11-01T00:00:00Z",
});
const Q = { scopeId: "s1", year: 2026, month: 11, band: { done: "false", kind_ids: "k1" }, q: " 請求 " };
const page = (ids: string[], next: string | null = null): TicketPage => ({ rows: ids.map((i) => row(i, null)), next });
const paged = (o: Partial<PagedQuery> = {}): PagedQuery => ({
  data: { pages: [page(["1"])] },
  error: null,
  isError: false,
  isFetching: false,
  isFetchingNextPage: false,
  isFetchNextPageError: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  ...o,
});

beforeEach(() => {
  st.asked = [];
  st.answer = { ok: true, status: 200, data: [], meta: { next_cursor: null } };
});

describe("口の読み", () => {
  it("K1679-UN-001 月は 1 回で days_from を付け（limit・cursor なし）、日と期限なしは 50 件ずつ。どれにもグループ・帯の欄・前後の空白を除いた言葉が同じ形で付く。期限なしの done は false", async () => {
    st.answer = {
      ok: true,
      status: 200,
      data: [row("1", "2026-11-02")],
      meta: { next_cursor: null, days: [{ due_on: "2026-11-02", count: 7 }] },
    };
    const m = await readDays(Q, "2026-11-01", "2026-12-05");
    expect(m.counts).toEqual({ "2026-11-02": 7 });
    expect(m.rows).toHaveLength(1);
    await readDay(Q, "2026-11-02", null);
    await readNone({ ...Q, band: { done: "true" } }, "c2");
    const same = { view: "all", scope_id: "s1", q: "請求" };
    expect(st.asked).toEqual([
      {
        ...same,
        ...Q.band,
        due_from: "2026-11-01",
        due_to: "2026-12-05",
        sort: "due_on",
        days_from: "2026-11-01",
      },
      { ...same, ...Q.band, due_from: "2026-11-02", due_to: "2026-11-02", sort: "due_on", limit: 50 },
      { ...same, due: "none", done: "false", limit: 50, cursor: "c2" },
    ]);
  });

  it("K1679-UN-002 答えに日ごとの件数が無い・形が違うときは、読めなかった扱い（E-PAGE-007）にして、行の数で埋めない", async () => {
    for (const meta of [{ next_cursor: null }, { days: [{ due_on: "2026-11-02" }] }, { days: [null] }]) {
      st.answer = { ok: true, status: 200, data: [row("1", "2026-11-02")], meta };
      const e = await readDays(Q, "2026-11-01", "2026-12-05").catch((x: unknown) => x);
      expect(e, JSON.stringify(meta)).toBeInstanceOf(Error);
      expect(codeOf(e)).toBe("E-PAGE-007");
    }
  });
});

describe("月の答えの組み立て", () => {
  it("K1679-UN-003「ほか N 件」は口の件数から出した行の数を引く：2 件と件数 5 なら 3・1 件と件数 1 なら 0。件数を渡さなければ今までどおり行の数から・前後の月の日には出さない", () => {
    const it2: CalItem[] = [1, 2].map((n) => ({ number: `EG-${n}`, title: "t", kindColor: "teal" }));
    const base = { year: 2026, month: 11, today: new Date(2026, 10, 2) };
    const cell = (o: Parameters<typeof buildMonthCells>[0], key: string) =>
      buildMonthCells(o).find((c) => c.key === key);
    const o = { ...base, byDay: { 5: it2, 6: it2.slice(0, 1) }, countByDay: { 1: 4, 5: 5, 6: 1 } };
    expect(cell(o, "2026-11-5")).toMatchObject({ more: 3 });
    expect(cell(o, "2026-11-5")?.items).toHaveLength(2);
    expect(cell(o, "2026-11-6")).toMatchObject({ more: 0 });
    expect(cell(o, "2026-12-1")).toMatchObject({ more: 0, items: [] });
    expect(cell({ ...base, byDay: { 5: [...it2, ...it2] } }, "2026-11-5")).toMatchObject({ more: 2 });
  });

  it("K1679-UN-004 動かした後の差し替え：読み直した日の行と件数だけが替わり、ほかの日はそのまま・期限の近い順。0 件になった日は件数から消える", () => {
    const old = {
      rows: [row("1", "2026-11-02"), row("2", "2026-11-05"), row("3", "2026-11-09")],
      counts: { "2026-11-02": 1, "2026-11-05": 4, "2026-11-09": 1 },
    };
    const got = mergeDays(
      old,
      ["2026-11-02", "2026-11-09"],
      [
        { rows: [], counts: {} },
        { rows: [row("1", "2026-11-09"), row("3", "2026-11-09")], counts: { "2026-11-09": 2 } },
      ],
    );
    expect(got.rows.map((r) => r.id)).toEqual(["2", "1", "3"]);
    expect(got.counts).toEqual({ "2026-11-05": 4, "2026-11-09": 2 });
    expect(old.rows).toHaveLength(3);
  });
});

describe("50 件ずつの一覧", () => {
  it("K1679-UN-005 続きのページに同じ行が出ても 1 つだけ（先に出た方）。外した行はどのページからも消え、続きの鍵は残る", () => {
    const pages = [page(["1", "2"], "c2"), page(["2", "3"], "c3")];
    const s = pagedState(paged({ data: { pages }, hasNextPage: true }));
    expect(s).toMatchObject({ state: "ok", more: true, loadingMore: false, moreError: null });
    expect(s.state === "ok" ? s.rows.map((r) => r.id) : []).toEqual(["1", "2", "3"]);
    const cut = withoutRow({ pages, pageParams: [null, "c2"] }, "2");
    expect(cut.pages.map((p) => [p.rows.map((r) => r.id), p.next])).toEqual([
      [["1"], "c2"],
      [["3"], "c3"],
    ]);
  });

  it("K1679-UN-006 見え方：初めの読みは読み込み中・失敗は番号つきの失敗。続きの失敗は読んだ行を残して番号を持ち、やり直しの間は読んでいる印", () => {
    expect(pagedState(paged({ data: undefined, isFetching: true }))).toEqual({ state: "loading" });
    expect(pagedState(paged({ data: undefined, isError: true, error: new Error("net") }))).toEqual({
      state: "error",
      code: "E-PAGE-007",
    });
    const failed = { isError: true, error: new Error("net"), isFetchNextPageError: true, hasNextPage: true };
    expect(pagedState(paged(failed))).toMatchObject({ state: "ok", moreError: "E-PAGE-007", loadingMore: false });
    expect(pagedState(paged({ ...failed, isFetching: true }))).toMatchObject({ loadingMore: true });
  });

  it("K1679-UN-007 「もっと見る」「もう一度」：続きの失敗は続きだけ・続きの鍵が読めない断り（E-LST-001）と続きでない失敗は最初から・続きを読んでいる間は何もしない", async () => {
    st.answer = { ok: false, status: 409, kind: "conflict", code: "E-LST-001" };
    const restart = await readNone(Q, "c2").catch((x: unknown) => x);
    const press = (o: Partial<PagedQuery>) => {
      const p = paged({ hasNextPage: true, ...o });
      readMore(p);
      return [vi.mocked(p.fetchNextPage).mock.calls.length, vi.mocked(p.refetch).mock.calls.length];
    };
    expect(press({})).toEqual([1, 0]);
    expect(press({ isError: true, isFetchNextPageError: true, error: new Error("net") })).toEqual([1, 0]);
    expect(press({ isError: true, isFetchNextPageError: true, error: restart })).toEqual([0, 1]);
    expect(press({ isError: true, error: new Error("net") })).toEqual([0, 1]);
    expect(press({ isFetchingNextPage: true })).toEqual([0, 0]);
  });
});
