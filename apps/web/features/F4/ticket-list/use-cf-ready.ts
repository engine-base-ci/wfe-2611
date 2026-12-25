"use client";
// URL の cf（追加項目の絞り込み）を、追加項目のマスタと照らしてから一覧の口に送る（K-1596）。
//   古い URL・保存した見方の cf に、もう無い追加項目や選択肢が入っていると、口は何にも当てない（0 件）。
//   マスタを読む前にそのまま送ると、一瞬「条件に合うものが無い」が出てから読み直す（口を 2 回呼ぶ）ので、
//   cf が在るときだけマスタ（種別の口・帯と同じ鍵＝口を足さない）の答えを待ち、在る物だけを残した cf で 1 回だけ読む。
//   マスタを読めなかったときは待たずに、届いた cf のまま送る（帯は「追加項目：指定あり」と外すボタンを出す）
import { useMemo } from "react";
import { withParams } from "@/features/F7/saved/filter-params";
import { useListFields } from "@/features/F7/saved/use-list-names";
import { CF_KEY, keepKnownCf } from "./custom-fields";
import type { ListExtra } from "./use-ticket-list";

export interface CfReady {
  /** 一覧の口を読んでよいか（cf が在ってマスタを読んでいる間だけ偽） */
  ready: boolean;
  /** 口に送る絞りの組（マスタを読めたら、在る物だけを残した cf） */
  extra: ListExtra;
}

/** live：帯がマスタを読む見え方（一覧）。偽のときは待たずにそのまま送る */
export function useCfReady(extra: ListExtra, live: boolean): CfReady {
  const raw = extra[CF_KEY];
  const waits = live && raw !== undefined;
  const { fields, state } = useListFields(waits);
  const kept = useMemo<ListExtra>(() => {
    if (!waits || state !== "ok") return extra;
    const known = keepKnownCf(raw, fields);
    return known === raw ? extra : withParams(extra, { [CF_KEY]: known });
  }, [waits, state, extra, raw, fields]);
  return { ready: !waits || state !== "loading", extra: kept };
}
