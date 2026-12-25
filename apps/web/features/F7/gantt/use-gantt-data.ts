"use client";
// ガントの棒と「期限なし」の読み（K-482・K-1592）。口は一覧の listTickets だけ（K-473 の欄）。読む手順は gantt-read.ts（口の呼び方を渡す純な手順）。
//   読みは react-query（開発の二重の描きでも 1 回・同じ問い合わせを二重にしない）。queryFn の signal を口まで渡す（帯・言葉を替えて要らなくなった読みは止める）。
//   棒と期限なしの両方に、上の検索条件の帯の欄（band・URL の欄そのまま）と言葉（q・空でなければ）を足す（K-1448・D-128.195）。
//   棒：view=all・scope_id・帯の欄・q・fields=start_on・limit=100 を next_cursor が無くなるまで（K-1592：見える期間で切らない＝due_from を付けない）。
//     帯を絞っていなければ見えるチケット全部（全員分）。読むのは 2,000 件まで（GANTT_CAP）。それより多ければ capped（画面が帯で絞るように一言）。
//     帯が完了の欄を持たなければ、完了以外（done=false・sort=due_on）を先に読み、残りを完了（done=true・sort=due_on_desc）で埋める（gantt-read.ts・口は 21 回まで）。
//     期限の無い行も答えに来る（棒にしない・親の行には使う）。帯・言葉が替わったら読み直す（目盛り・「今日」・横に送るのでは読み直さない）。
//     見た帯の答えは 30 秒使い回す（BARS_STALE_MS・帯を行き来しても口の上限 1 分 120 回に当たらない）。ほかの画面で書いた後は一覧の頁が鍵の頭 f7-gantt を読み直す。
//   絞り込みの外の親（K-1592）：出す行（期限のある行）の親で答えに無い物を ids（uuid をコンマで 100 個まで）・fields=start_on で読み、その親の親もたどる（5 段まで）。
//     帯の欄と言葉は付けない（scope_id も付けない＝別のグループの親も見えれば出す）。見えない親は口が答えない（出さない）。答えのうち頼んだ id だけを使う。
//   棒を動かした・日を入れた後（patch）：全部は読み直さない。その id の 1 行だけを帯の欄つきの ids で読み、手元の答え（react-query の持ち物）の行を作り直す
//     （期間と木は画面が手元の行から作り直す・帯に合わなくなった行は外す）。全部を読んでいる途中・手元に答えが無いときだけ、全部を読み直す。
//     1 行の読みが落ちたとき（429 を含む）は全部を読み直さない：手元の行のまま知らせを出す（書くのは成功しているので画面全体を失敗にしない・429 は待つ秒）。
//     同じ行を続けて動かしたら前の読みを止める（古い答えが新しい答えを上書きしない）。ほかの帯の手元の答えは古い印を付ける（戻ったときに読み直す）。
//   期限なし：view=all・scope_id・帯の欄・q・due=none・done=false・limit=50 を 1 回（帯・言葉を替えたとき・「もう一度」だけ）。
//     日を入れて外した印（dropped）は帯を替えても残す（読み直しが追いつく前の答えに、日を入れた行を戻さない）。
//   enabled が偽（スマホ）なら何も読まない
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PAGE_ERROR, errorCodeOf, useNotify } from "@/components/k";
import { waitText } from "@/features/F1/sign-up/wait-text";
import { call } from "@/lib/api/call";
import { GANTT_KEY } from "@/lib/api/master-keys";
import type { Row } from "./gantt-period";
import { patchOne, readBars, type Bars, type ListFn, type PatchOutcome } from "./gantt-read";

const NONE_LIMIT = 50;
/** 見た帯の棒の答えを使い回す長さ（ミリ秒） */
export const BARS_STALE_MS = 30_000;
/** 1 行の読み直しが落ちたときの知らせ（書くのは成功している） */
export const PATCH_STALE_NOTE = "変更は保存しました。表示を新しくできなかったので、前の内容のままです";
/** その知らせのボタン（全件を読み直す） */
export const PATCH_RELOAD = "読み直す";

export type { Range, Row } from "./gantt-period";
export type LoadState = "loading" | "ok" | "error";

const rowsOf = (data: unknown): Row[] => (Array.isArray(data) ? (data as Row[]) : []);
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

export interface GanttData {
  state: LoadState;
  code: string;
  rows: readonly Row[];
  /** 絞り込みの外の親（ids で読んだ行） */
  parents: readonly Row[];
  /** 上限（2,000 件）で止めた */
  capped: boolean;
  none: { state: LoadState; rows: readonly Row[]; more: boolean };
  /** その id の 1 行だけを読み直して、手元の行を作り直す（棒を動かした・日を入れた後）。
   *  答え：reload＝全件の読み直しに任せた・patched＝差し替えた・dropped＝帯に合わないので外した・stale＝止めた・failed＝読みが落ちた（知らせを出した） */
  patch: (id: string) => Promise<PatchOutcome | "failed">;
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
    /** 429 のとき待つ秒（分からなければ null）。429 でなければ undefined */
    readonly waitSec?: number | null,
  ) {
    super(code);
  }
}

/** 一覧の口を 1 回（落ちたら正本の番号を持って投げる） */
const listTickets: ListFn = async (query, signal) => {
  const res = await call("listTickets", { query, screenId: "tickets", ...(signal ? { signal } : {}) });
  if (!res.ok) throw new BarsError(errorCodeOf(res), res.kind === "rate_limited" ? res.retryAfterSec : undefined);
  return { rows: rowsOf(res.data), cursor: cursorOf(res.meta) };
};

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
  const page = await listTickets({ ...base, due: "none", done: "false", limit: NONE_LIMIT }, signal);
  return { rows: page.rows, more: page.cursor !== null };
}

export function useGanttData({ scopeId, band, q, enabled }: GanttDataArgs): GanttData {
  const sig = bandSig(band);
  // view・scope_id・帯の欄・言葉（中身が同じ間は同じ物を渡す）
  const base = useMemo(
    () => baseOf(scopeId, filterOf(band, q)),
    // band は毎回作り直されるので、中身の字（sig）で比べる
    [scopeId, sig, q],
  );
  // 鍵ごとに答えを持つので、遅れて届いた前の帯の答えは今の帯に描かれない。読んでいる間は前の答えの行を残す
  //   （鍵に期間を入れない＝横に送っても目盛りを替えても読み直さない・K-1592）
  const barsKey = useMemo(() => [...GANTT_KEY, "bars", scopeId, sig, q] as const, [scopeId, sig, q]);
  const bars = useQuery({
    queryKey: barsKey,
    queryFn: ({ signal }) => readBars(listTickets, base, signal),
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
  const qc = useQueryClient();
  const notify = useNotify();
  // 行ごとの 1 行の読み直し（同じ行をもう一度読むときは前の読みを止める・画面を外すときは全部止める）
  const running = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const map = running.current;
    return () => {
      for (const ac of map.values()) ac.abort();
      map.clear();
    };
  }, []);
  const patch = useCallback(
    (id: string): Promise<PatchOutcome | "failed"> => {
      running.current.get(id)?.abort();
      const ac = new AbortController();
      running.current.set(id, ac);
      const reload = () => void refetchBars();
      return patchOne(
        {
          list: listTickets,
          base,
          fetching: () => qc.isFetching({ queryKey: barsKey, exact: true }) > 0,
          get: () => qc.getQueryData<Bars>(barsKey),
          set: (next) => qc.setQueryData<Bars>(barsKey, (old) => (old ? next(old) : old)),
          reload,
        },
        id,
        ac.signal,
      )
        .then((outcome) => {
          // ほかの帯の手元の答えには当てていない：古い印だけ付ける（今は読まない・戻ったときに読み直す）
          void qc.invalidateQueries({
            queryKey: [...GANTT_KEY, "bars"],
            predicate: (query) => query.queryKey.join("\u0000") !== barsKey.join("\u0000"),
            refetchType: "none",
          });
          return outcome;
        })
        .catch((e: unknown): PatchOutcome | "failed" => {
          // 止めた読み（同じ行の新しい読みに任せた・画面を外した）は知らせない
          if (ac.signal.aborted) return "stale";
          // 書くのは成功している：全件は読み直さず、手元の行のまま知らせる（429 は待つ秒・ほかは自分で読み直せるボタン）
          const wait = e instanceof BarsError ? e.waitSec : undefined;
          if (wait !== undefined) notify(PATCH_STALE_NOTE, { description: waitText(wait) });
          else notify(PATCH_STALE_NOTE, { action: { label: PATCH_RELOAD, onClick: reload } });
          return "failed";
        })
        .finally(() => {
          if (running.current.get(id) === ac) running.current.delete(id);
        });
    },
    [qc, barsKey, base, refetchBars, notify],
  );
  const retry = useCallback(() => {
    void refetchBars();
    void refetchNone();
  }, [refetchBars, refetchNone]);
  const dropNone = useCallback((id: string) => setDropped((s) => new Set([...s, id])), []);
  const state: LoadState = bars.isError ? "error" : bars.data ? "ok" : "loading";
  const code = bars.error instanceof BarsError ? bars.error.code : PAGE_ERROR.loadFailed;
  const noneRows = (none.data?.rows ?? []).filter((r) => !dropped.has(String(r["id"])));
  return {
    state,
    code,
    rows: bars.data?.rows ?? [],
    parents: bars.data?.parents ?? [],
    capped: bars.data?.capped ?? false,
    none: {
      state: none.isError ? "error" : none.data ? "ok" : "loading",
      rows: noneRows,
      more: none.data?.more ?? false,
    },
    patch,
    retry,
    dropNone,
  };
}
