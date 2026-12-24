"use client";
// ガントの棒と「期限なし」の読み（K-482・K-1592）。口は一覧の listTickets だけ（K-473 の欄）。
//   読みは react-query（開発の二重の描きでも 1 回・同じ問い合わせを二重にしない）。
//   棒と期限なしの両方に、上の検索条件の帯の欄（band・URL の欄そのまま）と言葉（q・空でなければ）を足す（K-1448・D-128.195）。
//   棒：view=all・scope_id・帯の欄・q・fields=start_on・sort=due_on・limit=100 を next_cursor が無くなるまで（K-1592：見える期間で切らない＝due_from を付けない）。
//     帯を絞っていなければ見えるチケット全部（全員分）。読むのは 2,000 件まで（GANTT_CAP）。それより多ければ止めて capped（画面が帯で絞るように一言）。
//     期限の無い行も答えに来る（棒にしない・親の行には使う）。帯・言葉が替わったら読み直す（目盛り・「今日」・横に送るのでは読み直さない）。
//   絞り込みの外の親（K-1592）：答えの行の親で答えに無い物を ids（uuid をコンマで 100 個まで）・fields=start_on で読み、その親の親もたどる（5 段まで）。
//     帯の欄と言葉は付けない（scope_id も付けない＝別のグループの親も見えれば出す）。見えない親は口が答えない（出さない）。答えのうち頼んだ id だけを使う。
//   期限なし：view=all・scope_id・帯の欄・q・due=none・done=false・limit=50 を 1 回（帯・言葉を替えたとき・「もう一度」・日を入れた後だけ）。
//     日を入れて外した印（dropped）は帯を替えても残す（読み直しが追いつく前の答えに、日を入れた行を戻さない）。
//   enabled が偽（スマホ）なら何も読まない
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { PAGE_ERROR, errorCodeOf } from "@/components/k";
import { call } from "@/lib/api/call";
import { DEPTH_MAX, GANTT_CAP, missingParents, type Row } from "./gantt-period";

const BAR_LIMIT = 100;
const NONE_LIMIT = 50;
/** ids に 1 回で並べる数（口の上限と同じ） */
const IDS_LIMIT = 100;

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
  /** 棒の口を読み直す */
  reload: () => void;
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

interface Bars {
  rows: Row[];
  parents: Row[];
  capped: boolean;
}

async function readBars(scopeId: string | null, filter: Record<string, string>): Promise<Bars> {
  const out: Row[] = [];
  let cursor: string | null = null;
  do {
    const res = await call("listTickets", {
      query: {
        view: "all",
        ...(scopeId ? { scope_id: scopeId } : {}),
        ...filter,
        fields: "start_on",
        sort: "due_on",
        limit: BAR_LIMIT,
        ...(cursor ? { cursor } : {}),
      },
      screenId: "tickets",
    });
    if (!res.ok) throw new BarsError(errorCodeOf(res));
    out.push(...rowsOf(res.data));
    cursor = cursorOf(res.meta);
  } while (cursor && out.length < GANTT_CAP);
  const rows = out.slice(0, GANTT_CAP);
  const capped = out.length > GANTT_CAP || cursor !== null;
  return { rows, parents: await readParents(rows), capped };
}

/** 答えに無い親を ids で読む（親の親も・5 段まで） */
async function readParents(rows: readonly Row[]): Promise<Row[]> {
  const have = new Set(rows.map((r) => String(r["id"])));
  const got: Row[] = [];
  let want = missingParents(rows, have);
  for (let depth = 1; want.length > 0 && depth < DEPTH_MAX; depth++) {
    const found: Row[] = [];
    for (let i = 0; i < want.length; i += IDS_LIMIT) {
      const ask = new Set(want.slice(i, i + IDS_LIMIT));
      const res = await call("listTickets", {
        query: { view: "all", ids: [...ask].join(","), fields: "start_on", limit: IDS_LIMIT },
        screenId: "tickets",
      });
      if (!res.ok) throw new BarsError(errorCodeOf(res));
      found.push(...rowsOf(res.data).filter((r) => ask.has(String(r["id"])) && !have.has(String(r["id"]))));
    }
    for (const id of want) have.add(id);
    for (const r of found) have.add(String(r["id"]));
    got.push(...found);
    want = missingParents(found, have);
  }
  return got;
}

async function readNone(
  scopeId: string | null,
  filter: Record<string, string>,
): Promise<{ rows: Row[]; more: boolean }> {
  const res = await call("listTickets", {
    query: {
      view: "all",
      ...(scopeId ? { scope_id: scopeId } : {}),
      ...filter,
      due: "none",
      done: "false",
      limit: NONE_LIMIT,
    },
    screenId: "tickets",
  });
  if (!res.ok) throw new BarsError(errorCodeOf(res));
  return { rows: rowsOf(res.data), more: cursorOf(res.meta) !== null };
}

class BarsError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export function useGanttData({ scopeId, band, q, enabled }: GanttDataArgs): GanttData {
  const sig = bandSig(band);
  const filter = filterOf(band, q);
  // 鍵ごとに答えを持つので、遅れて届いた前の帯の答えは今の帯に描かれない。読んでいる間は前の答えの行を残す
  //   （鍵に期間を入れない＝横に送っても目盛りを替えても読み直さない・K-1592）
  const bars = useQuery({
    queryKey: ["f7-gantt", "bars", scopeId, sig, q],
    queryFn: () => readBars(scopeId, filter),
    enabled,
    placeholderData: keepPreviousData,
    ...ONCE,
    // 前に見た帯へ戻ったときも読み直す
    staleTime: 0,
  });
  const none = useQuery({
    queryKey: ["f7-gantt", "none", scopeId, sig, q],
    queryFn: () => readNone(scopeId, filter),
    enabled,
    // 帯・言葉を替えて読み直す間は前の答えを残す（ガント全体を読み込み中に戻さない。日を入れて外した行は dropped が落とす）
    placeholderData: keepPreviousData,
    ...ONCE,
  });
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const { refetch: refetchBars } = bars;
  const { refetch: refetchNone } = none;
  const reload = useCallback(() => void refetchBars(), [refetchBars]);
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
    reload,
    retry,
    dropNone,
  };
}
