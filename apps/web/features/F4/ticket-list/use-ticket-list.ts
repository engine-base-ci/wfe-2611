"use client";
// チケットの一覧の画面が読む口（K-251）。一覧の口（K-92）・はじめにやることの口（K-250）・承認待ちの口（K-161）。
//   一覧：1 回 50 件。見え方を切り替えたら、遅れて届いた前の答えでは描かない（問い合わせごとの印で見分ける）（K251-UI-004）。
//     「もっと見る」は押している間は押せない（2 回押しても口は 1 回・G-16）。失敗したら読んだ行を残して「もう一度」
//   401 は共通の決まり（lib/api/query の入り直し）に任せる。ほかの失敗は正本のエラーの 1 件（errorCodeOf・D-142.2）
//   はじめにやること：閉じる・飛ばすの口は押している間は押せず、失敗したら箱とその項目をそのまま残す（K251-UI-028）
//   K-252：一覧（全部）とグループの一覧は、言葉（q・打った字のまま）とグループ（scope_id）を口に渡す。言葉を替えたときは
//     読んだ行を残したまま読み直し（言葉の欄を消さない）、遅れて届いた前の言葉の答えでは描かない。言葉かグループで 0 件なら はじめて にしない
//   K-1594・K-1675：一覧・グループの一覧を親子の木で出すとき（filter.tree）は、口に tree=true を付けて木の並びの行を 50 行ずつ読む（list-tree-read.ts）。
//     最初の 50 行をすぐ描き、続きは「もっと見る」を押したときだけ読む（裏で先に読まない）。件数（meta.tree）は続きの答えの新しい値で直す。
//     読み直すたびに前の読みを止める（AbortController・画面を離れたときも）。止めた読みは失敗にしない。
//     429 は待つ秒（retry_after_sec）を持ち、画面はその間「もう一度」を押せなくする（木の続きも）。
//     窓から消した・元に戻した後（refresh）は、前の行を残したまま手元にあった行数の分を 1 頁目から読み直し、揃ったら 1 回で差し替える。
//       失敗したら前の行を残して知らせる（reloadError・一覧全体を失敗の形に替えない）
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { call, type CallErr, type CallResult } from "@/lib/api/call";
import type { OpName } from "@kaname/contracts";
import { APPROVALS_KEY, ONCE, readApprovals, type ApprovalsAnswer } from "../create-ticket/ticket-shell";
import { mergeRows, totalsOf, type TreeTotals } from "./list-tree";
import { TREE_FIRST_SIZE, askTree, readTreeAgain, readTreeMore, type TreeRead } from "./list-tree-read";

export type ListView = "mine" | "all" | "overview" | "calendar" | "gantt";

/** 一覧の口の問い合わせにそのまま足す欄の組（URL の問い合わせから読む・K-600。名前は K-472・K-473 の欄の表の名前だけ） */
export type ListExtra = Readonly<Record<string, string>>;

/** 自分に関わるものの数（一覧の答えの meta.counts・K-474 の形） */
export interface Counts {
  overdue: number;
  today: number;
  assigned: number;
  ai: number;
  approve: number;
}

const COUNT_KEYS = ["overdue", "today", "assigned", "ai", "approve"] as const;
/** 答えの meta.counts が 5 つの整数の組ならその組、それ以外（無い・形が違う）は null */
function countsOf(meta: Record<string, unknown>): Counts | null {
  const c = meta["counts"];
  if (typeof c !== "object" || c === null) return null;
  const rec = c as Record<string, unknown>;
  if (!COUNT_KEYS.every((k) => Number.isInteger(rec[k]))) return null;
  return {
    overdue: rec["overdue"] as number,
    today: rec["today"] as number,
    assigned: rec["assigned"] as number,
    ai: rec["ai"] as number,
    approve: rec["approve"] as number,
  };
}

/** 一覧の口の 1 件（K-92 の答えの形） */
export interface ListItem {
  id: string;
  number: string;
  title: string;
  /** color_key は色の鍵（K-1621・画面は colorOf で読む）。前の答え・下絵の見本は持たないことがある */
  kind: { id: string; name: string; color_key?: string | null } | null;
  stage: { id: string; name: string; key: string | null; color_key?: string | null } | null;
  assignee: { id: string; display_name: string } | null;
  delegated_to_clone: boolean;
  due_on: string | null;
  overdue: boolean;
  updated_at: string;
  /** 親のチケット（無ければ null。下絵の見本は持たないことがある） */
  parent_ticket_id?: string | null;
  /** 祖先をたどって数えた段（口の値・1 はじまり） */
  depth?: number;
  /** 木の並びで読んだ行の位置（口に tree=true を付けたときだけ在る・K-1675）。段（一番上が 0）・木の上の親・すぐ下の子の数（まだ返していない子も）・絞り込みの外の親か */
  tree?: { depth: number; parent_id: string | null; child_count: number; context: boolean };
  /** 追加項目の値（項目の id → 値）。口に cf_fields を付けたときだけ在る（K-1596） */
  custom?: Record<string, unknown>;
}

export const PAGE_SIZE = 50;
/** 続きの鍵が今の状態では読めない（409・K-472）。表の下の失敗の行は「もっと見る」で続きを読み直せる */
export const LIST_RESTART = "E-LST-001";

export type ListState =
  | { state: "loading" }
  /** waitSec：送りすぎ（429）で待つ秒。その間は「もう一度」を押せない */
  | { state: "error"; code: string; waitSec?: number }
  /** first：会社にチケットが 1 枚も無い（はじめて・キャンバス OnHome）。
   *  tree：親子の木で読んだ（行は木の並び・K-1675）。絞り込みに合う全部の数と、絞り込みの外の親の数 */
  | {
      state: "ok";
      rows: ListItem[];
      next: string | null;
      first: boolean;
      tree?: TreeTotals;
    };

/** 続きの読み・読み直しの失敗（前の行を残したまま知らせる）。waitSec は 429 で待つ秒（無ければ null） */
export interface ReadError {
  code: string;
  waitSec: number | null;
}

/** 口を呼び、届かなかった（ネットが切れた）ときも答えの形にする */
async function safeCall<K extends OpName>(run: () => Promise<CallResult<K>>): Promise<CallResult<K> | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

const codeOf = <K extends OpName>(r: CallResult<K> | null): string =>
  r === null || r.ok ? PAGE_ERROR.loadFailed : errorCodeOf(r);
/** 送りすぎ（429）なら待つ秒（口が秒を返さなければ 60）。ほかは null */
const WAIT_SEC = 60;
const waitOf = (r: CallErr | null): number | null =>
  r?.kind === "rate_limited" ? (r.retryAfterSec ?? WAIT_SEC) : null;

const listOf = (data: unknown): ListItem[] => (Array.isArray(data) ? (data as ListItem[]) : []);
const nextOf = (meta: Record<string, unknown>): string | null =>
  typeof meta["next_cursor"] === "string" && meta["next_cursor"] ? meta["next_cursor"] : null;

/** 会社にチケットが 1 枚も無いか（一覧の口を全部の見え方で 1 件だけ読む・口は足さない）。
 *  読めない（500・届かない）ときは「在る」とみなす（はじめて にしない）。401 は入り直しに任せて答えを返さない（null） */
async function companyIsEmpty(): Promise<boolean | null> {
  const r = await safeCall(() => call("listTickets", { query: { view: "all", limit: 1 }, screenId: "tickets" }));
  if (r?.ok) return listOf(r.data).length === 0;
  return r?.kind === "unauthenticated" ? null : false;
}

export interface TicketList {
  list: ListState;
  /** 次の分を読んでいる間 */
  loadingMore: boolean;
  /** 次の分が読めなかった（正本のエラーの ID。待つ秒は木の続きの 429 だけ） */
  moreError: ReadError | null;
  /** 読んだ行を残したまま読み直している（言葉を替えた直後。この間は「もっと見る」を受けない・K252-UI-020） */
  reloading: boolean;
  /** 窓から消した・元に戻した後の読み直しが失敗した（行は前のまま・K-1594）。無ければ null */
  reloadError: ReadError | null;
  reload: () => void;
  /** 窓から消した・元に戻した後の読み直し。木は手元の行数の分を読み、揃ったら差し替える。木でないときは reload と同じ */
  refresh: () => void;
  /** 続きを読む。木では visible（行の組のうち今の開け閉めで見える数）で、見える行が増えたかを見る */
  loadMore: (visible?: (rows: readonly ListItem[]) => number) => void;
  /** 一覧の答えの meta.counts（最初の答えで決める・次の分では持ち直さない）。無ければ null */
  counts: Counts | null;
}

/** 一覧の口に足す絞り（K-252）。q は打った字のまま（そろえるのは口・K-92） */
export interface ListFilter {
  q?: string;
  scopeId?: string | null;
  /** 問い合わせにそのまま足す欄の組（値は文字のまま。誤りは口が 422 で返す・画面で捨てない） */
  extra?: Readonly<Record<string, string>>;
  /** 親子の木で出す（K-1594）：口に tree=true を付けて木の並びで読む。一覧・グループの一覧だけ（自分に関わるものでは効かない） */
  tree?: boolean;
}

/** 口に渡す見え方（一覧の口が知るのは mine と all だけ。概要・カレンダー・ガントのときは一覧の口を読まない） */
type ApiView = "mine" | "all";
const apiViewOf = (view: ListView): ApiView => (view === "all" ? "all" : "mine");

type ListQueryBase = Record<string, string | number> & { view: ApiView };
type ListQuery = ListQueryBase & { limit: number };
/** 件数と続きの鍵を付ける前の問い合わせ（木の読みはこれに tree・limit・cursor を付ける） */
const baseQueryOf = (view: ListView, f: ListFilter): ListQueryBase => ({
  ...(f.extra ?? {}),
  view: apiViewOf(view),
  ...(f.q ? { q: f.q } : {}),
  ...(f.scopeId ? { scope_id: f.scopeId } : {}),
});
const queryOf = (view: ListView, f: ListFilter): ListQuery => ({ ...baseQueryOf(view, f), limit: PAGE_SIZE });
/** 絞りの組の印（問い合わせの印に含める。並びが違っても同じ組なら同じ印） */
const extraKey = (extra: ListExtra | undefined): string =>
  extra
    ? Object.keys(extra)
        .sort()
        .map((k) => `${k}=${extra[k]}`)
        .map(encodeURIComponent)
        .join("&")
    : "";
/** 印から組に戻す（印の組は空なら undefined） */
const extraOf = (sig: string): ListExtra | undefined => {
  if (!sig) return undefined;
  return Object.fromEntries(
    sig.split("&").map((part) => {
      const kv = decodeURIComponent(part);
      const at = kv.indexOf("=");
      return [kv.slice(0, at), kv.slice(at + 1)];
    }),
  );
};

export function useTicketList(view: ListView, enabled: boolean, filter: ListFilter = {}): TicketList {
  const q = filter.q ?? "";
  const scopeId = filter.scopeId ?? null;
  // 絞りの組は印で見る（呼ぶ側が毎回新しい組を渡しても、同じ組なら読み直さない）
  const extraSig = extraKey(filter.extra);
  const extra = useMemo(() => extraOf(extraSig), [extraSig]);
  // 木にするのは一覧・グループの一覧だけ（自分に関わるものは期限の区切り・平ら）
  const tree = filter.tree === true && view === "all";
  const [counts, setCounts] = useState<Counts | null>(null);
  const [list, setList] = useState<ListState>({ state: "loading" });
  /** 今の見え方とグループ（言葉だけを替えたときは、読んだ行を残して読み直す） */
  const shown = useRef<string | null>(null);
  const okNow = useRef(false);
  /** 今の一覧（窓からの読み直しが、呼ばれた時の手元の行数を読む） */
  const latest = useRef<ListState>(list);
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState<ReadError | null>(null);
  /** 今の読みを止める手（次の読み直し・画面を離れたときに止める） */
  const abort = useRef<AbortController | null>(null);
  // 言葉・グループ・帯の欄のどれかで絞った（0 件でも はじめて にしない・K252-UI-014）
  const filtered = q !== "" || scopeId !== null || extraSig !== "";
  /** 今の問い合わせ（見え方・言葉・グループ）。続きの答えは、始めた時と今が同じときだけ描く */
  const asked = useRef("");
  asked.current = `${view}|${q}|${scopeId ?? ""}|${extraSig}|${tree ? "tree" : "flat"}`;
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<ReadError | null>(null);
  const seq = useRef(0);
  const busy = useRef(false);
  /** 読み直しが済んだら表の下に出す失敗（続きの鍵が読めない 409 のとき・K-478） */
  const afterReload = useRef<string | null>(null);

  const reload = useCallback(() => {
    const mine = ++seq.current;
    const restartNote = afterReload.current;
    afterReload.current = null;
    // 「まとめる」（木／平ら）を替えただけなら、読んだ行を残して読み直す（表示設定の箱を開いたまま替えられる）
    const place = `${view}|${scopeId ?? ""}`;
    const keep = shown.current === place && okNow.current;
    shown.current = place;
    busy.current = false;
    setLoadingMore(false);
    setMoreError(null);
    setReloadError(null);
    if (!keep) setList({ state: "loading" });
    setReloading(keep);
    // 前の読みを止める（言葉・並べ方・まとめるを替えるたびに、古い木の読みを最後まで走らせない。平らな 1 回の口は前のとおり印で見分ける）
    abort.current?.abort();
    const stop = new AbortController();
    abort.current = stop;
    void (async () => {
      const f = { q, scopeId, ...(extra ? { extra } : {}) };
      const r = tree
        ? await askTree(baseQueryOf(view, f), TREE_FIRST_SIZE, null, stop.signal)
        : await safeCall(() => call("listTickets", { query: queryOf(view, f), screenId: "tickets" }));
      if (mine !== seq.current || stop.signal.aborted) return; // 後から切り替えた見え方の答えだけを描く・止めた読みは描かない
      setReloading(false);
      if (!r?.ok) {
        if (r?.kind === "unauthenticated") return;
        const waitSec = waitOf(r);
        setList({ state: "error", code: codeOf(r), ...(waitSec !== null ? { waitSec } : {}) });
        return;
      }
      const rows = tree ? mergeRows([], listOf(r.data)) : listOf(r.data);
      setCounts(countsOf(r.meta));
      // 0 件なら、会社にチケットが在るかを確かめる（はじめては会社に 0 件のときだけ・PM の決め 2026-11-17）
      const first = rows.length === 0 && !filtered && (view === "all" || (await companyIsEmpty()));
      if (mine !== seq.current || first === null) return;
      setList({
        state: "ok",
        rows,
        next: nextOf(r.meta),
        first,
        ...(tree ? { tree: totalsOf(r.meta) } : {}),
      });
      if (restartNote) setMoreError({ code: restartNote, waitSec: null });
    })();
  }, [view, q, scopeId, extra, filtered, tree]);

  useEffect(() => {
    okNow.current = list.state === "ok";
    latest.current = list;
  }, [list]);

  useEffect(() => {
    if (enabled) reload();
    // 画面を離れたら、届いた答えを描かない（印を進める）・走っている読みを止める。見え方・グループが替われば読み込み中から
    return () => {
      seq.current += 1;
      abort.current?.abort();
    };
  }, [enabled, reload]);

  const refresh = useCallback(() => {
    // 木でない（平ら・自分に関わるもの）・まだ読めていない・0 件のときは、最初の分から読み直す（1 回の口）
    //   手元の行数は今の物を読む（お知らせの「元に戻す」は消した時の関数を持ち続ける）
    const now = latest.current;
    if (!tree || now.state !== "ok" || !now.tree || now.rows.length === 0) return reload();
    const mine = ++seq.current;
    busy.current = false;
    setLoadingMore(false);
    setMoreError(null);
    setReloadError(null);
    setReloading(true);
    abort.current?.abort();
    const stop = new AbortController();
    abort.current = stop;
    const query = baseQueryOf(view, { q, scopeId, ...(extra ? { extra } : {}) });
    void readTreeAgain(query, now.rows.length, stop.signal).then((res) => {
      if (mine !== seq.current || res === "stopped") return; // 読み直した後・絞りを替えた後に届いた答えは使わない
      setReloading(false);
      if ("failed" in res) {
        if (res.failed?.kind !== "unauthenticated")
          setReloadError({ code: codeOf(res.failed), waitSec: waitOf(res.failed) });
        return;
      }
      setList({
        state: "ok",
        rows: res.rows,
        next: res.next,
        first: res.rows.length === 0 && !filtered,
        tree: res.totals,
      });
    });
  }, [tree, view, q, scopeId, extra, filtered, reload]);

  const loadMore = useCallback(
    (visible: (rows: readonly ListItem[]) => number = (rows) => rows.length) => {
      if (busy.current || reloading || list.state !== "ok" || !list.next) return;
      busy.current = true;
      const mine = seq.current;
      const startedFor = asked.current;
      const cursor = list.next;
      setLoadingMore(true);
      setMoreError(null);
      // 読み直した後・言葉かグループを替えた後に届いた続きは描かない（前の言葉の行を新しい一覧に混ぜない）
      const old = () => mine !== seq.current || startedFor !== asked.current;
      /** 続きの読みが済んだ。failed は失敗した口の答え（届かなかったら null・読めたら undefined） */
      const end = (failed: CallErr | null | undefined, waitSec: number | null) => {
        busy.current = false;
        setLoadingMore(false);
        if (failed === undefined || failed?.kind === "unauthenticated") return;
        if (failed?.code === LIST_RESTART) {
          // 続きの鍵が今の状態では読めない（K-472）：続きを足さず、鍵なしで最初の分から読み直し、読み直した後に正本の文を出す
          afterReload.current = codeOf(failed);
          reload();
        } else setMoreError({ code: codeOf(failed), waitSec });
      };
      const filters = { q, scopeId, ...(extra ? { extra } : {}) };
      const signal = abort.current?.signal;
      if (list.tree && signal) {
        const onPage = (now: TreeRead) => {
          if (!old()) setList({ state: "ok", rows: now.rows, next: now.next, first: false, tree: now.totals });
        };
        const query = baseQueryOf(view, filters);
        void readTreeMore({ query, rows: list.rows, next: cursor, signal, visible, onPage }).then((res) => {
          if (res === "stopped" || old()) return;
          if (res === "done") end(undefined, null);
          else end(res.failed, waitOf(res.failed));
        });
        return;
      }
      void safeCall(() =>
        call("listTickets", { query: { ...queryOf(view, filters), cursor }, screenId: "tickets" }),
      ).then((r) => {
        if (old()) return;
        if (r?.ok) {
          const more = listOf(r.data);
          setList((cur) => (cur.state === "ok" ? { ...cur, rows: [...cur.rows, ...more], next: nextOf(r.meta) } : cur));
        }
        end(r?.ok ? undefined : r, null);
      });
    },
    [list, reloading, view, q, scopeId, extra, reload],
  );

  return { list, loadingMore, moreError, reloading, reloadError, reload, refresh, loadMore, counts };
}

/** はじめにやることの 1 件（K-250 の答えの形） */
export interface SetupTask {
  key: string;
  label: string;
  desc: string;
  done: boolean;
  href: string | null;
  available: boolean;
  optional: boolean;
  skipped: boolean;
}

export interface SetupTasks {
  /** 箱を出すか（読めた・閉じていない・使える項目が残っている） */
  show: boolean;
  tasks: SetupTask[];
  /** 済みか飛ばした数 ／ 使える項目の数（パスキーは数に入れない・D-145.15） */
  done: number;
  total: number;
  /** 押している口（閉じる＝"close"・飛ばす＝項目の key） */
  pending: string | null;
  close: () => void;
  skip: (key: string) => void;
}

const settled = (t: SetupTask): boolean => t.done || t.skipped;

export function useSetupTasks(enabled: boolean): SetupTasks {
  const [tasks, setTasks] = useState<SetupTask[] | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void safeCall(() => call("listSetupTasks", { screenId: "tickets" })).then((r) => {
      if (!live) return;
      // 読めないときは箱を出さない（K251-UI-029）
      if (!r?.ok) return setTasks(null);
      setTasks(Array.isArray(r.data) ? (r.data as SetupTask[]) : []);
      setDismissed(r.meta["dismissed"] === true);
    });
    return () => {
      live = false;
    };
  }, [enabled]);

  const send = useCallback((which: string, body: { key?: string }) => {
    if (busy.current) return; // 押している間は押せない（2 回押しても口は 1 回）
    busy.current = true;
    setPending(which);
    void safeCall(() => call("dismissSetupTasks", { body, screenId: "tickets" })).then((r) => {
      busy.current = false;
      setPending(null);
      if (!r?.ok) return; // 失敗したら箱とその項目をそのまま残し、また押せる
      const data = r.data as { dismissed?: boolean; skipped?: string[] };
      if (data.dismissed === true) setDismissed(true);
      const skipped = new Set(data.skipped ?? []);
      setTasks((cur) => cur?.map((t) => (skipped.has(t.key) ? { ...t, skipped: true } : t)) ?? cur);
    });
  }, []);

  const usable = (tasks ?? []).filter((t) => t.available);
  const done = usable.filter(settled).length;
  return {
    show: tasks !== null && !dismissed && usable.length > 0 && done < usable.length,
    tasks: tasks ?? [],
    done,
    total: usable.length,
    pending,
    close: () => send("close", {}),
    skip: (key: string) => send(key, { key }),
  };
}

/** 承認待ちの口の 1 件（契約 ApprovalQueueItem の使う所だけ） */
export interface Waiting {
  id: string;
  ticket_id: string | null;
  ticket_number: string;
  title: string;
}

export type Approvals = { state: "loading" } | { state: "error" } | { state: "ok"; rows: Waiting[] };

const waitingOf = (a: ApprovalsAnswer): Waiting[] =>
  (a.rows as Partial<Waiting>[]).map((w) => ({
    id: String(w.id ?? ""),
    ticket_id: w.ticket_id ?? null,
    ticket_number: String(w.ticket_number ?? ""),
    title: String(w.title ?? ""),
  }));

/** 自分の承認を待っているもの（チケットが在る画面の右の列）。外枠の数と同じ問い合わせ（5 件・APPROVALS_KEY）を分け合い、
 *  一覧の答えを待たずに最初に読む（口は 1 本・K-235） */
export function useApprovals(enabled: boolean): Approvals {
  const q = useQuery({
    queryKey: APPROVALS_KEY,
    enabled,
    ...ONCE,
    queryFn: () => readApprovals("tickets"),
    select: waitingOf,
  });
  if (q.isError) return { state: "error" };
  if (q.isSuccess) return { state: "ok", rows: q.data };
  return { state: "loading" };
}

export type OpenLookup =
  | { state: "loading" }
  | { state: "found"; id: string }
  | { state: "missing" }
  /** 番号を引く一覧の口の失敗（見つからないとは別・K1411-UI-023）。retry は同じ q でもう 1 回引く */
  | { state: "error"; code: string; retry: () => void };

/** ?open=<番号> を直に開いたとき：一覧の口を q=<番号>・view=all で引き、番号がちょうど合う行の id を得る（K252-UI-011）。
 *  known は行を押して分かっている id（そのときは口を呼ばない）。口の失敗は missing にせず error（K-1411） */
export function useOpenLookup(number: string | null, known: { number: string; id: string } | null): OpenLookup | null {
  const [found, setFound] = useState<{ number: string; result: OpenLookup } | null>(null);
  const [tick, setTick] = useState(0);
  const retry = useCallback(() => setTick((n) => n + 1), []);
  const hit = number !== null && known?.number === number;
  useEffect(() => {
    if (number === null || hit) return;
    let live = true;
    setFound({ number, result: { state: "loading" } });
    void safeCall(() =>
      call("listTickets", { query: { view: "all", q: number, limit: PAGE_SIZE }, screenId: "tickets" }),
    ).then((r) => {
      if (!live) return;
      if (r === null || !r.ok) {
        setFound({ number, result: { state: "error", code: codeOf(r), retry } });
        return;
      }
      const row = listOf(r.data).find((x) => x.number === number);
      setFound({ number, result: row ? { state: "found", id: row.id } : { state: "missing" } });
    });
    return () => {
      live = false;
    };
  }, [number, hit, tick, retry]);
  if (number === null) return null;
  if (hit) return { state: "found", id: known!.id };
  return found?.number === number ? found.result : { state: "loading" };
}
