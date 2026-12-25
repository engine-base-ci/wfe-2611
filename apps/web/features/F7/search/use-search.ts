"use client";
// 探す口（search）の読み（K-471）。打つのをやめて LIVE_QUERY_WAIT_MS（300 ミリ秒・K-1400）たった字で口を 1 回呼ぶ（打つたびには呼ばない）。
//   Enter は「選んでいる行を開く」で部品 useLiveQuery の Enter と意味が違い、字は差し込み口が持つので、値を間をおいて渡す形のまま。
//   同じ字の答えは 60 秒使い回す。鍵は字ごとなので、遅れて届いた前の字の答えは別の鍵に入るだけで、いまの字の結果を書き換えない。
//   探した字は保存しない・ログに出さない
//   答えの meta.mode（K-1614）も一緒に読む：lexical＝言葉の一致だけで探した（本人の PC がつながらない間など）。知らない値・無い時は undefined
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LIVE_QUERY_WAIT_MS } from "@/components/k";
import { errorCodeOf } from "@/components/k/error-of";
import { call } from "@/lib/api/call";
import { SEARCH_KEY } from "@/lib/api/master-keys";
import { isHit, type ApiHit } from "./search-hit-view";
import type { SearchMode } from "./search-types";

/** 同じ字の答えを使い回す長さ */
export const SEARCH_STALE_MS = 60_000;
/** 口に送る字の上限（口の q の上限と同じ） */
export const SEARCH_MAX_CHARS = 100;
/** 種類ごとの上限（口の limit） */
const SEARCH_LIMIT = 5;

/** 値が変わってから ms たったら返す（その間に変われば数え直す） */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** 口に送る字：前後の空白を取って 100 字まで */
export const queryOf = (q: string): string => q.trim().slice(0, SEARCH_MAX_CHARS);

/** 口の答えの meta.mode を読む（決めた 2 つの値だけ。ほかは undefined） */
export function modeOf(meta: Record<string, unknown>): SearchMode | undefined {
  const mode = meta["mode"];
  return mode === "hybrid" || mode === "lexical" ? mode : undefined;
}

interface SearchAnswer {
  hits: ApiHit[];
  mode: SearchMode | undefined;
}

async function readSearch(q: string): Promise<SearchAnswer> {
  const r = await call("search", { query: { q, limit: SEARCH_LIMIT }, screenId: "tickets" });
  if (!r.ok) throw new Error(errorCodeOf(r));
  return { hits: (Array.isArray(r.data) ? (r.data as unknown[]) : []).filter(isHit), mode: modeOf(r.meta) };
}

export interface SearchRead {
  /** 口に送った字（空なら口を呼んでいない） */
  q: string;
  hits: ApiHit[] | undefined;
  /** 口がどう探したか（答えが届くまで・印が無い時は undefined） */
  mode: SearchMode | undefined;
  failed: boolean;
  retry: () => void;
}

/** q は打った字のまま（間をおくのはここ） */
export function useSearch(query: string): SearchRead {
  const q = queryOf(useDebounced(query, LIVE_QUERY_WAIT_MS));
  const r = useQuery({
    queryKey: [...SEARCH_KEY, q],
    queryFn: () => readSearch(q),
    enabled: q !== "",
    staleTime: SEARCH_STALE_MS,
    retry: false,
  });
  return {
    q,
    hits: r.data?.hits,
    mode: r.data?.mode,
    failed: r.isError,
    retry: () => {
      void r.refetch();
    },
  };
}
