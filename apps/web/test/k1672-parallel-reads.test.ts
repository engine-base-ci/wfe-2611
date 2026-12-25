// K-1672「前の答えを使っていないのに待っている読みを同時に出す」の単体の試験（ブラウザなし）。
//   行 ID（K1672-UN-…）は 11_tickets/K-1672.md の行の表と 1 対 1。
//   絞り込みの外の親を ids で同時に読む作り（一覧の list-read-all.ts・ガントの readParents）は K-1675・K-1678 で無くなった（親は同じ答えに入る）。
//     同時に 4 本まで（UN-001）は見る物が無いので外し、失敗で止める・signal で止める（UN-002・003）は、ガントの動かした後の読み直し readAgain（gantt-read.ts）で見る。
//   役の読み（lib/auth/role.tsx）は K-1566 の試験と同じ物だけを差し替える。
//   実装に合わせて期待を変えない（D-128.125）
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  session: undefined as unknown,
  me: { isPending: true, data: undefined } as { isPending: boolean; data: { role_id: string | null } | undefined },
  queried: [] as { enabled?: boolean }[],
  /** 区画（カレンダー・ガント）が読みに渡した物と、スマホの幅か */
  views: [] as { scopeId: string | null; enabled?: boolean }[],
  phone: false as boolean | null,
}));

vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: ({ children }: { children?: unknown }) => h("a", null, children as never) };
});
vi.mock("@/components/ui", async () => {
  const { createElement: h } = await import("react");
  return { Button: ({ children }: { children?: unknown }) => h("button", null, children as never) };
});
vi.mock("@/features/F4/create-ticket/shell-host", async () => {
  const { createElement: h, Fragment } = await import("react");
  return { NoShell: ({ children }: { children?: unknown }) => h(Fragment, null, children as never) };
});
vi.mock("@tanstack/react-query", () => ({
  useQuery: (o: { enabled?: boolean }) => {
    st.queried.push(o);
    return st.me;
  },
}));
vi.mock("@/lib/auth/ext", () => ({ me: async () => ({}) }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ session: st.session }) }));
vi.mock("@/lib/pending-route", () => ({ pendingRoute: (p: string) => p }));
// 区画の部品（calendar-view.tsx・gantt-view.tsx）は本物。読み・書き・帯・表・小窓だけを差し替える（答えは先に届いた形）
vi.mock("@/components/k", () => ({ LIVE_QUERY_WAIT_MS: 0, PAGE_ERROR: {}, errorText: () => ({ title: "" }) }));
vi.mock("@/lib/use-phone", () => ({ usePhone: () => st.phone }));
vi.mock("@/features/F4/ticket-list/filter-band", async () => {
  const { createElement: h } = await import("react");
  return { FilterBand: () => h("b", null, "帯"), useUrlExtra: () => [{}, () => undefined] };
});
vi.mock("@/features/F7/overview/view-empty", () => ({ ViewEmpty: () => null }));
vi.mock("@/features/F7/calendar/use-calendar-data", () => ({
  useCalendarData: (a: { scopeId: string | null }) => {
    st.views.push(a);
    const none = () => undefined;
    return {
      month: { state: "ok", rows: [] },
      none: { state: "ok", rows: [{ id: "n1", number: "EG-1", title: "期限なし", due_on: null }], more: false },
      reloadMonth: none,
      reloadNone: none,
    };
  },
}));
vi.mock("@/features/F7/calendar/use-move-due", () => ({
  useMoveDue: () => ({ draft: null, cancel: () => undefined }),
}));
vi.mock("@/features/F7/calendar/calendar-grid", async () => {
  const { createElement: h } = await import("react");
  return { CalendarGrid: () => h("i", null, "月の表") };
});
vi.mock("@/features/F7/calendar/day-dialog", () => ({ DayDialog: () => null }));
vi.mock("@/features/F7/calendar/no-date-tray", () => ({ NoDateTray: () => null }));
vi.mock("@/features/F7/search/use-search", () => ({ useDebounced: (v: string) => v }));
vi.mock("@/features/F9/settings/use-milestones", () => ({ useTicketMilestones: () => ({ data: [] }) }));
vi.mock("@/features/F7/gantt/use-gantt-data", () => ({
  useGanttData: (a: { scopeId: string | null; enabled: boolean }) => {
    st.views.push(a);
    return {
      state: "ok",
      code: "",
      rows: [
        {
          id: "t1",
          number: "EG-1",
          title: "棒",
          start_on: "2026-11-02",
          due_on: "2026-11-05",
          tree: { depth: 0, parent_id: null, child_count: 0, context: false },
          span: { start: "2026-11-02", end: "2026-11-05" },
        },
      ],
      totals: { total: 1, contextTotal: 0 },
      period: { from: "2026-11-02", to: "2026-11-05" },
      more: { has: false, loading: false, waiting: false, error: null },
      loadMore: () => undefined,
      none: { state: "ok", rows: [], more: false },
      again: () => undefined,
      retry: () => undefined,
      dropNone: () => undefined,
    };
  },
  useParentRow: () => null,
}));
vi.mock("@/features/F4/ticket-list/list-more", () => ({ ListMore: () => null }));
vi.mock("@/features/F7/gantt/use-move-bars", () => ({ useMoveBars: () => ({ dialog: null }), NO_FOLLOW: "" }));
vi.mock("@/features/F7/gantt/gantt-chart", async () => {
  const { createElement: h } = await import("react");
  return { GanttChart: () => h("i", null, "ガントの表") };
});
vi.mock("@/features/F7/gantt/hold-hint", () => ({ HoldHint: () => null }));
vi.mock("@/features/F7/gantt/move-impact-dialog", () => ({ MoveImpactDialog: () => null }));
vi.mock("@/features/F7/gantt/nodate-panel", () => ({ NoDatePanel: () => null }));
vi.mock("@/features/F7/gantt/set-due-dialog", () => ({ SetDueDialog: () => null }));

import { CalendarSlot } from "@/features/F7/calendar/calendar-slot";
import { readAgain, type GanttItem, type ListFn } from "@/features/F7/gantt/gantt-read";
import { GanttSlot } from "@/features/F7/gantt/gantt-slot";
import { useMyRoleId, useMyRoles } from "@/lib/auth/role";

const idOf = (i: number) => `0193c5a0-0000-7000-8000-${String(1000000000000 + i).slice(1)}`;
const DAY = "2026-12-25";
const row = (id: string): GanttItem => ({
  id,
  due_on: DAY,
  tree: { depth: 0, parent_id: null, child_count: 0, context: false },
  span: { start: DAY, end: DAY },
});
/** n 回目（1 から）の 100 行。まだ続きがある */
const pageOf = (n: number) => ({
  rows: Array.from({ length: 100 }, (_, i) => row(idOf(n * 100 + i))),
  next: `c${n}`,
  totals: { total: 900, contextTotal: 0 },
  period: { from: DAY, to: DAY },
});
/** 始めた分の後ろの処理が終わるまで回す */
const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

describe("ガントの読み直し（readAgain）", () => {
  const BASE = { view: "all" };
  it("K1672-UN-002 途中の頁が失敗（429）：残りの頁を始めない・やり直さない。最初に失敗した口の失敗（待つ秒つき）をそのまま投げる", async () => {
    let started = 0;
    const limited = Object.assign(new Error("送りすぎ"), { status: 429, retryAfterSec: 7 });
    const list: ListFn = async () => {
      started += 1;
      if (started === 2) throw limited;
      return pageOf(started);
    };
    await expect(readAgain(list, BASE, 900, new AbortController().signal)).rejects.toBe(limited);
    await settle();
    expect(started).toBe(2);
  });

  it("K1672-UN-003 読みの途中で止める（signal）：どの口にも同じ signal を渡し、止めた口が落ちたら残りの頁を始めずに落ちる", async () => {
    const stop = new AbortController();
    const signals: AbortSignal[] = [];
    const list: ListFn = async (_q, signal) => {
      signals.push(signal);
      if (signals.length === 1) return pageOf(1);
      stop.abort();
      throw new DOMException("止めた", "AbortError");
    };
    await expect(readAgain(list, BASE, 900, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    await settle();
    expect(signals).toHaveLength(2);
    expect(signals.every((s) => s === stop.signal)).toBe(true);
  });
});

describe("自分の役の読み（/me）", () => {
  beforeEach(() => {
    st.queried.length = 0;
    st.session = undefined;
    st.me = { isPending: true, data: undefined };
  });
  afterEach(() => vi.unstubAllGlobals());

  const token = (t: string | null) => vi.stubGlobal("window", { localStorage: { getItem: () => t } });
  function run<T>(hook: () => T): T {
    const box: { v?: T } = {};
    const Probe = () => {
      box.v = hook();
      return null;
    };
    renderToString(createElement(Probe));
    return box.v as T;
  }
  const enabled = () => st.queried.at(-1)?.enabled;

  it("K1672-UN-010 セッションを読む間：印が在れば useMyRoles は /me を始める・印が無ければ始めない。どちらも役はまだ分からない（/me が先に答えても）", () => {
    token("tok");
    expect(run(useMyRoles).roles).toBeUndefined();
    expect(enabled()).toBe(true);
    st.me = { isPending: false, data: { role_id: "owner" } };
    expect(run(useMyRoles).roles).toBeUndefined();
    token(null);
    expect(run(useMyRoles).roles).toBeUndefined();
    expect(enabled()).toBe(false);
  });

  it("K1672-UN-011 入っていない（null）と分かったら、印が在っても /me を始めず、手元に前の人の答えがあっても役は無し", () => {
    token("tok");
    st.session = null;
    st.me = { isPending: false, data: { role_id: "owner" } };
    expect(run(useMyRoles).roles).toEqual([]);
    expect(enabled()).toBe(false);
  });

  it("K1672-UN-012 入口（/）の useMyRoleId は、印が在ってもセッションの答えの後に始める（切れた印の行き先を替えない）", () => {
    token("tok");
    expect(run(useMyRoleId).roleId).toBeUndefined();
    expect(enabled()).toBe(false);
    st.session = { user: { id: "u1" } };
    run(useMyRoleId);
    expect(enabled()).toBe(true);
  });
});

describe("カレンダー・ガントの待つ間の受け口（waiting）", () => {
  const SCOPE = "22222222-0000-4000-8000-000000000001";
  const waiting = createElement("p", null, "待つ間");
  beforeEach(() => {
    st.views.length = 0;
    st.phone = false;
  });

  it("K1672-UN-020 カレンダー：待つ間は渡した物だけを描き、読みはグループの id で始める（答えが先に届いていても帯も表も出さない）。渡さなければ帯と月の表", () => {
    expect(renderToString(createElement(CalendarSlot, { scopeId: SCOPE, waiting }))).toBe("<p>待つ間</p>");
    expect(st.views.at(-1)).toMatchObject({ scopeId: SCOPE });
    const html = renderToString(createElement(CalendarSlot, { scopeId: SCOPE }));
    expect(html).toContain("帯");
    expect(html).toContain("月の表");
    expect(html).not.toContain("待つ間");
  });

  it("K1672-UN-021 ガント：待つ間は渡した物だけを描き、読みはグループの id で始める。渡さなければ帯とガントの表", () => {
    expect(renderToString(createElement(GanttSlot, { scopeId: SCOPE, waiting }))).toBe("<p>待つ間</p>");
    expect(st.views.at(-1)).toMatchObject({ scopeId: SCOPE, enabled: true });
    const html = renderToString(createElement(GanttSlot, { scopeId: SCOPE }));
    expect(html).toContain("帯");
    expect(html).toContain("ガントの表");
    expect(html).not.toContain("待つ間");
  });

  it("K1672-UN-022 ガント：幅がまだ分からない間・スマホの幅でも、待つ間は渡した物を描く（空白にしない）。棒と期限なしは読まない", () => {
    for (const phone of [null, true]) {
      st.phone = phone;
      expect(renderToString(createElement(GanttSlot, { scopeId: SCOPE, waiting }))).toBe("<p>待つ間</p>");
      expect(st.views.at(-1)).toMatchObject({ scopeId: SCOPE, enabled: false });
    }
  });
});
