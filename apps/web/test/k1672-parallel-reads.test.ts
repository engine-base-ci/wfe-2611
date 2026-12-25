// K-1672「前の答えを使っていないのに待っている読みを同時に出す」の単体の試験（ブラウザなし）。
//   行 ID（K1672-UN-…）は 11_tickets/K-1672.md の行の表と 1 対 1。
//   一覧の親の読み（features/F4/ticket-list/list-read-all.ts）は口（lib/api/call）だけを、役の読み（lib/auth/role.tsx）は K-1566 の試験と同じ物だけを差し替える。
//   実装に合わせて期待を変えない（D-128.125）
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Query = Record<string, string | number>;
const st = vi.hoisted(() => ({
  session: undefined as unknown,
  me: { isPending: true, data: undefined } as { isPending: boolean; data: { role_id: string | null } | undefined },
  queried: [] as { enabled?: boolean }[],
  answer: (async () => null) as (query: Record<string, string | number>) => Promise<unknown>,
  /** 区画（カレンダー・ガント）が読みに渡した物と、スマホの幅か */
  views: [] as { scopeId: string | null; enabled?: boolean }[],
  phone: false as boolean | null,
}));

vi.mock("@/lib/api/call", () => ({ call: (_op: string, a: { query: Query }) => st.answer(a.query) }));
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
      rows: [{ id: "t1", number: "EG-1", title: "棒", start_on: "2026-11-02", due_on: "2026-11-05" }],
      parents: [],
      capped: false,
      none: { state: "ok", rows: [], more: false },
      patch: async () => "patched",
      retry: () => undefined,
      dropNone: () => undefined,
    };
  },
}));
vi.mock("@/features/F7/gantt/use-move-bars", () => ({ useMoveBars: () => ({ dialog: null }), NO_FOLLOW: "" }));
vi.mock("@/features/F7/gantt/gantt-chart", async () => {
  const { createElement: h } = await import("react");
  return { GanttChart: () => h("i", null, "ガントの表") };
});
vi.mock("@/features/F7/gantt/hold-hint", () => ({ HoldHint: () => null }));
vi.mock("@/features/F7/gantt/move-impact-dialog", () => ({ MoveImpactDialog: () => null }));
vi.mock("@/features/F7/gantt/nodate-panel", () => ({ NoDatePanel: () => null }));
vi.mock("@/features/F7/gantt/set-due-dialog", () => ({ SetDueDialog: () => null }));

import { readAllTickets } from "@/features/F4/ticket-list/list-read-all";
import { CalendarSlot } from "@/features/F7/calendar/calendar-slot";
import { GanttSlot } from "@/features/F7/gantt/gantt-slot";
import { useMyRoleId, useMyRoles } from "@/lib/auth/role";

const idOf = (i: number) => `0193c5a0-0000-7000-8000-${String(1000000000000 + i).slice(1)}`;
const row = (id: string, parent: string | null = null) => ({ id, parent_ticket_id: parent });
const PARENT = 5000;
/** 親が 1 件ずつ違う n 件の行（親は答えに無い） */
const children = (n: number) => Array.from({ length: n }, (_, i) => row(idOf(i), idOf(PARENT + i)));
const ok = (data: unknown[]) => ({ ok: true, status: 200, data, meta: { next_cursor: null } });
const LIMITED = {
  ok: false,
  status: 429,
  kind: "rate_limited",
  code: "RATE_LIMITED",
  message: null,
  fields: {},
  retryAfterSec: 7,
  body: {},
};
/** 始めた分の後ろの処理が終わるまで回す */
const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

describe("一覧の親の読み（readAllTickets）", () => {
  it("K1672-UN-001 親 600 件（6 組）：同時に始めるのは 4 本まで・1 本終わるごとに次を始める・全部で 6 本。答えが逆の順に返っても、親は頼んだ順に並ぶ", async () => {
    const waiting: { ids: string[]; done: () => void }[] = [];
    let started = 0;
    st.answer = (q) => {
      if (q["ids"] === undefined) return Promise.resolve(ok(children(600)));
      const ids = String(q["ids"]).split(",");
      started += 1;
      return new Promise((r) => waiting.push({ ids, done: () => r(ok(ids.map((id) => row(id)))) }));
    };
    const read = readAllTickets({ view: "all" });
    await settle();
    expect(started).toBe(4);
    expect(waiting.map((w) => w.ids.length)).toEqual([100, 100, 100, 100]);
    waiting.pop()!.done();
    await settle();
    expect(started).toBe(5);
    while (waiting.length > 0) {
      waiting.pop()!.done();
      await settle();
    }
    expect(started).toBe(6);
    const got = await read;
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.parents.map((p) => p.id)).toEqual(Array.from({ length: 600 }, (_, i) => idOf(PARENT + i)));
  });

  it("K1672-UN-002 途中の組が 429：残りの組を始めない・やり直さない。答えは失敗（429 と待つ秒）で、読んだ分は捨てる（partial）", async () => {
    let started = 0;
    st.answer = async (q) => {
      if (q["ids"] === undefined) return ok(children(900));
      started += 1;
      return started === 2
        ? LIMITED
        : ok(
            String(q["ids"])
              .split(",")
              .map((id) => row(id)),
          );
    };
    const got = await readAllTickets({ view: "all" });
    expect(got).toMatchObject({ ok: false, aborted: false, partial: true, result: { status: 429, retryAfterSec: 7 } });
    expect(started).toBeLessThan(9);
  });

  it("K1672-UN-003 読みの途中で止める（signal）：残りの組を始めず、止めた読み（aborted・失敗の答えなし）になる", async () => {
    const stop = new AbortController();
    let started = 0;
    st.answer = async (q) => {
      if (q["ids"] === undefined) return ok(children(900));
      started += 1;
      stop.abort();
      throw new DOMException("止めた", "AbortError");
    };
    const got = await readAllTickets({ view: "all" }, stop.signal);
    expect(got).toMatchObject({ ok: false, aborted: true, result: null });
    expect(started).toBe(1);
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
