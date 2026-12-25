"use client";
// ガントの棒と「期限なし」の読み（K-482・K-1592・K-1678）。口は一覧の listTickets だけ（K-473 の欄）。読む手順は gantt-read.ts（口の呼び方を渡す純な手順）。
//   読みは react-query（開発の二重の描きでも 1 回・同じ問い合わせを二重にしない）。queryFn の signal を口まで渡す（帯・言葉を替えて要らなくなった読みは止める）。
//   棒と期限なしの両方に、上の検索条件の帯の欄（band・URL の欄そのまま）と言葉（q・空でなければ）を足す（K-1448・D-128.195）。
//   棒：gantt=true・view=all・scope_id・帯の欄・q・fields=start_on・limit=50 を 1 回（帯を絞っていなければ見えるチケット全部・全員分）。
//     残りは「もっと見る」を押したときだけ続きの鍵で読む（loadMore）。裏で先に読まない。帯・言葉が替わったら 1 頁目から（目盛り・「今日」・横に送るのでは読み直さない）。
//     見た帯の答えは 30 秒使い回す（BARS_STALE_MS・帯を行き来しても口の上限 1 分 120 回に当たらない）。ほかの画面で書いた後は一覧の頁が鍵の頭 f7-gantt を読み直す。
//     手元に行のある帯を読み直すときは、その行数に届くまで読んでから差し替える（戻ったときに見ていた所が無くならない）。
//   続きの失敗：手元の行は残し、moreError で知らせる（429 は待つ秒）。続きの鍵が読めない（409・E-LST-001）ときは鍵なしで手元の行数の分を読み直してから知らせる。
//   棒を動かした・日を入れた後（again）：並び・親の範囲・期間・件数が替わりうるので、1 頁目から手元の行数の分を読み直し、揃ったら 1 回で差し替える。
//     待つ間は前の行に、書いた日付だけを写して見せる。続けて動かしたら前の読みを止める。続きの読みと読み直しは同時に 1 つだけ（run）＝古い答えが新しい答えを上書きしない。
//     落ちたとき（429 を含む）は前の行のまま知らせを出す（書くのは成功しているので画面全体を失敗にしない）。ほかの帯の手元の答えには古い印を付ける（戻ったときに読み直す）。
//   期限なし：view=all・scope_id・帯の欄・q・due=none・done=false・limit=50 を 1 回（帯・言葉を替えたとき・「もう一度」だけ）。
//     日を入れて外した印（dropped）は帯を替えても残す（読み直しが追いつく前の答えに、日を入れた行を戻さない）。
//   日を入れる行の親（useParentRow）：親が手元に無ければ、その 1 行だけを ids で読む（まだ届いていない行のせいで、親の期限を出し忘れない）。
//   enabled が偽（スマホ）なら何も読まない
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PAGE_ERROR, errorCodeOf, useNotify } from "@/components/k";
import type { TreeTotals } from "@/features/F4/ticket-list/list-tree";
import { LIST_RESTART, type ReadError } from "@/features/F4/ticket-list/use-ticket-list";
import { waitText } from "@/features/F1/sign-up/wait-text";
import { call, type CallErrorKind } from "@/lib/api/call";
import { GANTT_KEY } from "@/lib/api/master-keys";
import type { Range, Row } from "./gantt-period";
import {
  pageOf,
  readAgain,
  readFor,
  readMore,
  withDue,
  withPlaced,
  type GanttItem,
  type GanttRead,
  type ListFn,
  type NewDates,
} from "./gantt-read";

const NONE_LIMIT = 50;
/** 見た帯の棒の答えを使い回す長さ（ミリ秒） */
export const BARS_STALE_MS = 30_000;
/** 送りすぎ（429）で口が秒を返さないときに待つ秒 */
const WAIT_SEC = 60;
/** 動かした後の読み直しが落ちたときの知らせ（書くのは成功している） */
export const PATCH_STALE_NOTE = "変更は保存しました。表示を新しくできなかったので、前の内容のままです";
/** その知らせのボタン（読み直す） */
export const PATCH_RELOAD = "読み直す";

export type { Range, Row } from "./gantt-period";
export type LoadState = "loading" | "ok" | "error";

const cursorOf = (meta: Record<string, unknown>): string | null =>
  typeof meta["next_cursor"] === "string" && meta["next_cursor"] ? meta["next_cursor"] : null;

export interface GanttDataArgs {
  scopeId: string | null;
  /** 検索条件の帯の欄（URL の欄の名前と値そのまま・空の欄は入れない） */
  band: Readonly<Record<string, string>>;
  /** 言葉（空は付けない） */
  q: string;
  enabled: boolean;
}

/** 日を入れた後に写す物（row は期限なしの行。棒を動かしたときは無し） */
export interface Written extends NewDates {
  row?: Row;
}

export interface GanttData {
  state: LoadState;
  code: string;
  /** 手元の行（口の木の並び） */
  rows: readonly GanttItem[];
  /** 全部の件数（まだ届いていない行も入る） */
  totals: TreeTotals;
  /** 全部の分の期間（棒が 0 件なら null） */
  period: Range | null;
  more: {
    /** まだ続きがある */
    has: boolean;
    /** 続きを読んでいる */
    loading: boolean;
    /** ほかの読み直しの間（押せない） */
    waiting: boolean;
    error: ReadError | null;
  };
  /** 「もっと見る」。visible はその行の組のうち、今の開け閉めで見える行の数 */
  loadMore: (visible: (rows: readonly GanttItem[]) => number) => void;
  none: { state: LoadState; rows: readonly Row[]; more: boolean };
  /** 棒を動かした・日を入れた後：書いた日付を写し、手元の行数の分を読み直す。written が無ければ読み直すだけ（先に変えられていたとき） */
  again: (id: string, written?: Written) => void;
  /** 「もう一度」：棒も期限なしも読み直す */
  retry: () => void;
  /** 日を入れた行を期限なしから外す（口を呼ばない） */
  dropNone: (id: string) => void;
}

const ONCE = { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: Infinity } as const;

/** 帯の欄と言葉を問い合わせの形に（空の値は落とす） */
function filterOf(band: Readonly<Record<string, string>>, q: string): Record<string, string> {
  const out = Object.fromEntries(Object.entries(band).filter(([, v]) => v !== ""));
  return q ? { ...out, q } : out;
}

/** 鍵に入れる帯の欄の字（欄の名前の順に並べる） */
const bandSig = (band: Readonly<Record<string, string>>): string =>
  Object.keys(band)
    .filter((k) => band[k] !== "")
    .sort()
    .map((k) => `${k}=${band[k]}`)
    .join("&");

class BarsError extends Error {
  constructor(
    readonly code: string,
    readonly kind: CallErrorKind,
    /** 429 のとき待つ秒。ほかは null */
    readonly waitSec: number | null,
  ) {
    super(code);
  }
}

/** 一覧の口を 1 回（落ちたら正本の番号を持って投げる） */
async function ask(
  query: Readonly<Record<string, string | number>>,
  signal: AbortSignal,
): Promise<{ data: unknown; meta: Record<string, unknown> }> {
  const res = await call("listTickets", { query, screenId: "tickets", signal });
  if (!res.ok)
    throw new BarsError(
      errorCodeOf(res),
      res.kind,
      res.kind === "rate_limited" ? (res.retryAfterSec ?? WAIT_SEC) : null,
    );
  return { data: res.data, meta: res.meta };
}
const listGantt: ListFn = async (query, signal) => {
  const { data, meta } = await ask(query, signal);
  return pageOf(data, meta);
};
const rowsIn = (data: unknown): Row[] => (Array.isArray(data) ? (data as Row[]) : []);

/** view・scope_id・帯の欄・言葉 */
const baseOf = (scopeId: string | null, filter: Record<string, string>): Record<string, string> => ({
  view: "all",
  ...(scopeId ? { scope_id: scopeId } : {}),
  ...filter,
});

async function readNone(
  base: Readonly<Record<string, string>>,
  signal: AbortSignal,
): Promise<{ rows: Row[]; more: boolean }> {
  const { data, meta } = await ask({ ...base, due: "none", done: "false", limit: NONE_LIMIT }, signal);
  return { rows: rowsIn(data), more: cursorOf(meta) !== null };
}

/** 続きの失敗の行に出す物（ログインが切れたときは入り直しに任せて出さない） */
function readErrorOf(e: unknown): ReadError | null {
  if (!(e instanceof BarsError)) return { code: PAGE_ERROR.loadFailed, waitSec: null };
  return e.kind === "unauthenticated" ? null : { code: e.code, waitSec: e.waitSec };
}

/** 今走っている続きの読み・読み直しと、続きの失敗（key はその帯の鍵） */
interface Work {
  key: readonly unknown[] | null;
  busy: "more" | "again" | null;
  error: ReadError | null;
}
const IDLE: Work = { key: null, busy: null, error: null };
const NO_ROWS: readonly GanttItem[] = [];
const NO_TOTALS: TreeTotals = { total: 0, contextTotal: 0 };

export function useGanttData({ scopeId, band, q, enabled }: GanttDataArgs): GanttData {
  const sig = bandSig(band);
  // view・scope_id・帯の欄・言葉（中身が同じ間は同じ物を渡す）
  const base = useMemo(
    () => baseOf(scopeId, filterOf(band, q)),
    // band は毎回作り直されるので、中身の字（sig）で比べる
    [scopeId, sig, q],
  );
  const qc = useQueryClient();
  const notify = useNotify();
  // 鍵ごとに答えを持つので、遅れて届いた前の帯の答えは今の帯に描かれない。読んでいる間は前の答えの行を残す
  //   （鍵に期間を入れない＝横に送っても目盛りを替えても読み直さない・K-1592）
  const barsKey = useMemo(() => [...GANTT_KEY, "bars", scopeId, sig, q] as const, [scopeId, sig, q]);
  /** 走っている続きの読み・読み直し（同時に 1 つだけ） */
  const run = useRef<AbortController | null>(null);
  const [work, setWork] = useState<Work>(IDLE);
  const stop = useCallback(() => {
    run.current?.abort();
    run.current = null;
    setWork(IDLE);
  }, []);
  const start = useCallback(
    (busy: "more" | "again"): AbortController => {
      run.current?.abort();
      const ac = new AbortController();
      run.current = ac;
      setWork({ key: barsKey, busy, error: null });
      return ac;
    },
    [barsKey],
  );
  const finish = useCallback(
    (ac: AbortController, error: ReadError | null) => {
      if (run.current !== ac) return;
      run.current = null;
      setWork({ key: barsKey, busy: null, error });
    },
    [barsKey],
  );
  // 帯・言葉・グループを替えた・画面を外した：前の帯の続きの読み・読み直しを止める
  useEffect(() => stop, [barsKey, stop]);

  const bars = useQuery({
    queryKey: barsKey,
    queryFn: ({ signal }) => {
      // 全部の読み直しと続きの読みを重ねない（続きは読み直した後の鍵で読む）
      stop();
      return readFor(listGantt, base, qc.getQueryData<GanttRead>(barsKey)?.rows.length ?? 0, signal);
    },
    enabled,
    placeholderData: keepPreviousData,
    ...ONCE,
    // 見た帯へ 30 秒のうちに戻ったら手元の答えを使う（それより後は読み直す）
    staleTime: BARS_STALE_MS,
  });
  const none = useQuery({
    queryKey: [...GANTT_KEY, "none", scopeId, sig, q],
    queryFn: ({ signal }) => readNone(base, signal),
    enabled,
    // 帯・言葉を替えて読み直す間は前の答えを残す（ガント全体を読み込み中に戻さない。日を入れて外した行は dropped が落とす）
    placeholderData: keepPreviousData,
    ...ONCE,
  });
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const { refetch: refetchBars } = bars;
  const { refetch: refetchNone } = none;

  const loadMore = useCallback(
    (visible: (rows: readonly GanttItem[]) => number) => {
      const now = qc.getQueryData<GanttRead>(barsKey);
      if (!now?.next || run.current || qc.isFetching({ queryKey: barsKey, exact: true }) > 0) return;
      const ac = start("more");
      const put = (next: GanttRead) => qc.setQueryData<GanttRead>(barsKey, next);
      const read = async (): Promise<ReadError | null> => {
        try {
          await readMore({ list: listGantt, base, now, signal: ac.signal, visible, onPage: put });
          return null;
        } catch (e) {
          if (ac.signal.aborted || !(e instanceof BarsError) || e.code !== LIST_RESTART) throw e;
          // 続きの鍵が読めない：鍵なしで手元の行数の分を読み直し、正本の文を出す（続きは新しい鍵で読める）
          const have = qc.getQueryData<GanttRead>(barsKey)?.rows.length ?? 0;
          put(await readFor(listGantt, base, have, ac.signal));
          return { code: LIST_RESTART, waitSec: null };
        }
      };
      read().then(
        (error) => finish(ac, error),
        // 止めた読みは知らせない（finish は、止めて次の読みに替わった後なら何もしない）
        (e: unknown) => finish(ac, ac.signal.aborted ? null : readErrorOf(e)),
      );
    },
    [qc, barsKey, base, start, finish],
  );

  const again = useCallback(
    (id: string, written?: Written) => {
      const ac = start("again");
      const mine = { queryKey: barsKey, exact: true } as const;
      const reload = () => void refetchBars();
      const read = async (): Promise<void> => {
        // ほかの帯の手元の答えには当てていない：古い印だけ付ける（今は読まない・戻ったときに読み直す）
        void qc.invalidateQueries({
          queryKey: [...GANTT_KEY, "bars"],
          predicate: (query) => query.queryKey.join("\u0000") !== barsKey.join("\u0000"),
          refetchType: "none",
        });
        // 書く前に始めた読みの答えは使わない
        await qc.cancelQueries(mine);
        ac.signal.throwIfAborted();
        const had = qc.getQueryData<GanttRead>(barsKey);
        if (!had) return reload();
        if (written)
          qc.setQueryData<GanttRead>(
            barsKey,
            written.row ? withPlaced(had, written.row, written) : withDue(had, id, written),
          );
        const next = await readAgain(listGantt, base, had.rows.length, ac.signal);
        qc.setQueryData<GanttRead>(barsKey, next);
      };
      read().then(
        () => finish(ac, null),
        (e: unknown) => {
          // 読み直せなかった手元の答えには古い印を付ける（帯を替えて止まったときも、戻ったら読み直す）
          void qc.invalidateQueries({ ...mine, refetchType: "none" });
          // 止めた読み（次の操作の読みに任せた・画面を外した）は知らせない
          if (ac.signal.aborted) return;
          finish(ac, null);
          // 書くのは成功している：手元の行のまま知らせる（429 は待つ秒・ほかは自分で読み直せるボタン）
          const wait = e instanceof BarsError ? e.waitSec : null;
          if (wait !== null) notify(PATCH_STALE_NOTE, { description: waitText(wait) });
          else notify(PATCH_STALE_NOTE, { action: { label: PATCH_RELOAD, onClick: reload } });
        },
      );
    },
    [qc, barsKey, base, start, finish, refetchBars, notify],
  );

  const retry = useCallback(() => {
    void refetchBars();
    void refetchNone();
  }, [refetchBars, refetchNone]);
  const dropNone = useCallback((id: string) => setDropped((s) => new Set([...s, id])), []);
  const state: LoadState = bars.isError ? "error" : bars.data ? "ok" : "loading";
  const code = bars.error instanceof BarsError ? bars.error.code : PAGE_ERROR.loadFailed;
  const noneRows = (none.data?.rows ?? []).filter((r) => !dropped.has(String(r["id"])));
  const now = work.key === barsKey ? work : IDLE;
  return {
    state,
    code,
    rows: bars.data?.rows ?? NO_ROWS,
    totals: bars.data?.totals ?? NO_TOTALS,
    period: bars.data?.period ?? null,
    more: {
      has: (bars.data?.next ?? null) !== null,
      loading: now.busy === "more",
      waiting: now.busy === "again" || bars.isFetching,
      error: now.error,
    },
    loadMore,
    none: {
      state: none.isError ? "error" : none.data ? "ok" : "loading",
      rows: noneRows,
      more: none.data?.more ?? false,
    },
    again,
    retry,
    dropNone,
  };
}

/** 日を入れる行の親の 1 行。手元の行に無いとき（known が undefined）だけ、その id を読む。読めない・見えないときは null（口も 409 E-DUE-005 で守る） */
export function useParentRow(id: string | null, known: Row | undefined): Row | null {
  const got = useQuery({
    queryKey: [...GANTT_KEY, "parent", id],
    queryFn: async ({ signal }) =>
      rowsIn((await ask({ view: "all", ids: id ?? "", limit: 1 }, signal)).data).find((r) => r["id"] === id) ?? null,
    enabled: id !== null && known === undefined,
    ...ONCE,
    staleTime: 0,
  });
  return known ?? got.data ?? null;
}
