// K-1523 カード「記録」の動き（K-1519 の useCard("log") の上）：答えを受ける・範囲の切り替え・get_me・get_ticket・全画面・続き・開く・読み直す。
//   呼ぶ道具は list_audit_events・get_me・get_ticket の 3 つだけ（ui/message を使わない）。新しい答えが届いたら初めの形に替え、前に呼んだ答えは使わない。
import { useEffect, useRef, useState } from "react";
import { useCard } from "../../build/host";
import { kanameUrl, webBaseOf } from "../../build/links";
import { outcomeOf, type ToolResultLike } from "../../build/outcome";
import {
  INLINE_ROWS,
  LOG_TEXT,
  LOGIN_PATH,
  PAGE_LIMIT,
  headOf,
  moreLabel,
  openPath,
  pickRows,
  queryFor,
  rangesFor,
  readLog,
  readTicketHead,
  ticketPath,
  toLogInput,
  type LogInput,
  type LogRow,
  type Range,
  type RangeBar,
  type Scope,
  type TicketHead,
} from "./log-view";

type Head = { title: string; sub: string };
export type ReadyState = "lg-ticket" | "lg-nothing" | "lg-nohit" | "lg-full" | "lg-member" | "lg-recent";
export type More =
  { kind: "hide" } | { kind: "off"; label: string; why: string | null } | { kind: "on"; label: string };

export interface LogActions {
  open: () => void;
  login: () => void;
  retry: () => void;
  pick: (range: Range) => void;
  full: () => void;
  loadMore: () => void;
  openTicket: (id: string) => void;
}

export type LogModel = { base: string | null; error: string | null; act: LogActions } & (
  | { kind: "loading"; head: Head }
  | { kind: "failed" }
  | { kind: "cancelled"; head: Head }
  | { kind: "auth" }
  | { kind: "plan" }
  | { kind: "closed"; text: string }
  | { kind: "bad"; text: string }
  | { kind: "error" }
  | {
      kind: "ready";
      state: ReadyState;
      head: Head;
      bar: RangeBar | null;
      rows: readonly LogRow[];
      oneTicket: boolean;
      nextCursor: string | null;
      full: boolean;
      busy: boolean;
      more: More;
    }
);

/** 1 つの答えに付く、カードの中で替わる物（答えが替われば初めから） */
interface Local {
  range: Range | null;
  scope: Scope;
  rows: LogRow[];
  nextCursor: string | null;
  ticketsOnly: boolean;
  switched: boolean;
  busy: boolean;
  requesting: boolean;
  error: string | null;
  authLost: boolean;
  ticket: TicketHead | null;
}
type Tagged = { of: ToolResultLike | null } & Local;

function initialLocal(input: LogInput, result: ToolResultLike | null, now: Date): Local {
  const read = readLog(result);
  const ok = read.kind === "ok";
  const scope: Scope = ok ? read.scope : "all";
  return {
    range: ok ? (rangesFor(scope, input)?.on ?? null) : null,
    scope,
    rows: ok ? pickRows(read.entries, false, now) : [],
    nextCursor: ok ? read.nextCursor : null,
    ticketsOnly: false,
    switched: false,
    busy: false,
    requesting: false,
    error: null,
    authLost: false,
    ticket: null,
  };
}

function memberIdOf(r: ToolResultLike): string | null {
  if (outcomeOf(r) !== "ok") return null;
  const data = r.structuredContent?.data;
  const member = typeof data === "object" && data !== null ? (data as Record<string, unknown>).member : null;
  const id = typeof member === "object" && member !== null ? (member as Record<string, unknown>).id : null;
  return typeof id === "string" && id !== "" ? id : null;
}

function readyStateOf(input: LogInput, l: Local, bar: RangeBar | null, full: boolean): ReadyState {
  if (input.ticket_id) return "lg-ticket";
  if (l.rows.length === 0) return l.switched || bar === null ? "lg-nohit" : "lg-nothing";
  if (full) return "lg-full";
  if (l.scope === "self" && l.range === "tickets") return "lg-member";
  return "lg-recent";
}

function moreOf(
  rows: number,
  cursor: string | null,
  view: { mobile: boolean; canFullscreen: boolean },
  requesting: boolean,
): More {
  const label = moreLabel(rows, cursor !== null);
  if (label === null || view.mobile) return { kind: "hide" };
  if (!view.canFullscreen) return { kind: "off", label, why: LOG_TEXT.fullOff };
  return requesting ? { kind: "off", label, why: null } : { kind: "on", label };
}

export function useLogCard(): LogModel {
  const card = useCard("log");
  const { phase, result, view, host } = card;
  const rawInput = card.input;
  const input = toLogInput(rawInput);
  const now = new Date();
  const base = webBaseOf(result);

  const [tagged, setTagged] = useState<Tagged | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;
  const locks = useRef<{ of: ToolResultLike | null; busy: boolean; requesting: boolean; retrying: boolean }>({
    of: result,
    busy: false,
    requesting: false,
    retrying: false,
  });
  if (locks.current.of !== result) locks.current = { of: result, busy: false, requesting: false, retrying: false };
  const meRef = useRef<string | null>(null);
  const ticketAsked = useRef<ToolResultLike | null>(null);

  const cur: Local = tagged && tagged.of === result ? tagged : initialLocal(input, result, now);
  const read = readLog(result);

  /** 呼んだ時の答えが今の答えのときだけ替える */
  const patch = (of: ToolResultLike | null, p: Partial<Local>): void => {
    if (resultRef.current !== of) return;
    setTagged((prev) => {
      const from: Local = prev && prev.of === of ? prev : initialLocal(input, of, new Date());
      return { ...from, ...p, of };
    });
  };

  const ticketId = input.ticket_id;
  useEffect(() => {
    if (phase !== "ready" || !host || !ticketId || readLog(result).kind !== "ok") return;
    if (ticketAsked.current === result) return;
    ticketAsked.current = result;
    const of = result;
    void host.callTool("get_ticket", { ticket_id: ticketId }).then((r) => {
      const ticket = readTicketHead(r);
      if (ticket) patch(of, { ticket });
    });
    // 呼ぶのは答えごとに 1 回だけ（ticketAsked）
  }, [phase, host, result, ticketId]);

  const openUrl = async (path: string): Promise<void> => {
    if (!host || base === null) return;
    const of = result;
    const ok = await host.openLink(kanameUrl(base, path)).catch(() => false);
    patch(of, { error: ok ? null : LOG_TEXT.openFailed });
  };

  const listFailed = (of: ToolResultLike | null, r: ToolResultLike): void => {
    if (outcomeOf(r) === "auth") patch(of, { authLost: true, busy: false });
    else patch(of, { error: LOG_TEXT.switchFailed, busy: false });
  };

  const pick = async (range: Range): Promise<void> => {
    const bar = rangesFor(cur.scope, input);
    if (!host || read.kind !== "ok" || !bar || range === cur.range || bar.off === range || locks.current.busy) return;
    const of = result;
    locks.current.busy = true;
    patch(of, { busy: true, error: null });
    try {
      if (range === "me" && meRef.current === null) {
        const me = await host.callTool("get_me", {});
        if (resultRef.current !== of) return;
        const id = memberIdOf(me);
        if (id === null) {
          if (outcomeOf(me) === "auth") patch(of, { authLost: true, busy: false });
          else patch(of, { error: LOG_TEXT.meFailed, busy: false });
          return;
        }
        meRef.current = id;
      }
      const q = queryFor(range, input, cur.scope, meRef.current);
      const r = await host.callTool("list_audit_events", q.args);
      const got = readLog(r);
      if (got.kind !== "ok") return listFailed(of, r);
      patch(of, {
        range,
        scope: got.scope,
        rows: pickRows(got.entries, q.ticketsOnly, new Date()),
        nextCursor: got.nextCursor,
        ticketsOnly: q.ticketsOnly,
        switched: true,
        busy: false,
        error: null,
      });
    } finally {
      if (locks.current.of === of) locks.current.busy = false;
    }
  };

  const loadMore = async (): Promise<void> => {
    if (!host || cur.nextCursor === null || locks.current.busy) return;
    const of = result;
    const cursor = cur.nextCursor;
    const args =
      cur.range === null
        ? { ...(rawInput ?? {}), limit: PAGE_LIMIT, cursor }
        : { ...queryFor(cur.range, input, cur.scope, meRef.current).args, cursor };
    locks.current.busy = true;
    patch(of, { busy: true, error: null });
    try {
      const r = await host.callTool("list_audit_events", args);
      const got = readLog(r);
      if (got.kind !== "ok") return listFailed(of, r);
      patch(of, {
        rows: [...cur.rows, ...pickRows(got.entries, cur.ticketsOnly, new Date())],
        nextCursor: got.nextCursor,
        busy: false,
        error: null,
      });
    } finally {
      if (locks.current.of === of) locks.current.busy = false;
    }
  };

  const full = async (): Promise<void> => {
    if (!host || locks.current.requesting) return;
    const of = result;
    locks.current.requesting = true;
    patch(of, { requesting: true, error: null });
    const ok = await host.requestDisplayMode("fullscreen").catch(() => false);
    if (locks.current.of === of) locks.current.requesting = false;
    patch(of, { requesting: false, error: ok ? null : LOG_TEXT.fullFailed });
  };

  const retry = (): void => {
    if (locks.current.retrying) return;
    locks.current.retrying = true;
    void card.refetch("list_audit_events", rawInput ?? {});
  };

  const act: LogActions = {
    open: () => void openUrl(openPath(input)),
    login: () => void openUrl(LOGIN_PATH),
    retry,
    pick: (r) => void pick(r),
    full: () => void full(),
    loadMore: () => void loadMore(),
    openTicket: (id) => void openUrl(ticketPath(id)),
  };
  const common = { base, error: cur.error, act };
  const waitingHead = (): Head =>
    headOf({ input, range: rangesFor("all", input)?.on ?? null, scope: "all", ticket: null, rows: [], now });

  if (phase === "failed") return { ...common, kind: "failed" };
  if (phase === "cancelled") return { ...common, kind: "cancelled", head: waitingHead() };
  if (phase !== "ready" || result === null) return { ...common, kind: "loading", head: waitingHead() };
  if (read.kind === "auth" || cur.authLost) return { ...common, kind: "auth" };
  if (read.kind === "plan") return { ...common, kind: "plan" };
  if (read.kind === "closed" || read.kind === "bad") return { ...common, kind: read.kind, text: read.text };
  if (read.kind === "error") return { ...common, kind: "error" };

  const bar0 = rangesFor(cur.scope, input);
  const bar = bar0 && cur.range ? { on: cur.range, off: bar0.off } : null;
  const isFull = view.displayMode === "fullscreen";
  const oneTicket = Boolean(input.ticket_id);
  return {
    ...common,
    kind: "ready",
    state: readyStateOf(input, cur, bar, isFull),
    head: headOf({ input, range: cur.range, scope: cur.scope, ticket: cur.ticket, rows: cur.rows, now }),
    bar,
    rows: isFull ? cur.rows : cur.rows.slice(0, INLINE_ROWS),
    oneTicket,
    nextCursor: cur.nextCursor,
    full: isFull,
    busy: cur.busy,
    more: moreOf(cur.rows.length, cur.nextCursor, view, cur.requesting),
  };
}
