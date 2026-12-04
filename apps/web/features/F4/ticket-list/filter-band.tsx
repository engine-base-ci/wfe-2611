"use client";
// 検索条件の帯の容れ物（FilterBand・K-1446 が作る）のうち、節目の欄（K-1495・D-128.212）。
//   この葉の版は節目の所だけを useMilestoneBand に持つ。K-1446 の FilterBand は、これを呼んで FilterBar の choices（milestones・milestonesFailed）と
//   value.milestone・onChange の節目に渡す（段の枝で合わせるときは両方を残す・K-1495.md「入れる順」）。
//   節目のマスタは useTicketMilestones（K-1493・鍵 MILESTONES_KEY＝作る面・詳細と同じ鍵で口を増やさない）。
//   選んだ id は URL の milestone_id（1 つ）。マスタを読めたとき、マスタに無い id は URL から外す（読めないときは外さず口へそのまま送る）
import { useEffect } from "react";
import { useTicketMilestones } from "@/features/F9/settings/use-milestones";
import { MILESTONE_KEY, keepMilestone } from "./band-params";

type Extra = Readonly<Record<string, string>>;

export interface MilestoneChoice {
  id: string;
  name: string;
  /** 期日の「MM/DD」 */
  due: string;
}

export interface MilestoneBand {
  /** FilterChoices の節目の所 */
  choices: { milestones: MilestoneChoice[]; milestonesFailed: boolean };
  /** FilterValue.milestone */
  value: string | null;
  /** 選んだ節目（null＝すべて）を URL に置く */
  onChange: (id: string | null) => void;
}

const mmdd = (ymd: string): string => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;

/** 組から節目の欄を外した新しい組 */
const without = (extra: Extra): Record<string, string> =>
  Object.fromEntries(Object.entries(extra).filter(([k]) => k !== MILESTONE_KEY));

export function useMilestoneBand(extra: Extra, onExtra: (next: Record<string, string>) => void): MilestoneBand {
  const q = useTicketMilestones("tickets");
  const rows = q.data;
  const state = q.isSuccess ? "ok" : q.isError ? "error" : "loading";
  const value = extra[MILESTONE_KEY] ?? null;
  const kept = keepMilestone(value, rows ?? [], state);
  // マスタを読み終えて、選んだ id がマスタに無ければ URL から外す（優先度の無い key を外す所と同じ時点）
  useEffect(() => {
    if (value !== null && kept === null) onExtra(without(extra));
  }, [value, kept, extra, onExtra]);
  return {
    choices: {
      // 答えの並び（position・id の順）のまま
      milestones: (rows ?? []).map((m) => ({ id: m.id, name: m.name, due: mmdd(m.due_on) })),
      // 読めた答えが無い（読む前と失敗の両方）
      milestonesFailed: !q.isSuccess,
    },
    value,
    onChange: (id) => onExtra(id === null ? without(extra) : { ...extra, [MILESTONE_KEY]: id }),
  };
}
