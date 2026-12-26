"use client";
// タスクの表の上の、絞り込みと検索の行（K-2001）。リスト・詰まっている・引き継げる仕事・行き先のないタスク・担当者の見え方が同じ物を使う。
//   言葉で探す（番号・題名・担当・補足・札）＋誰の分かの絞り込み＋件数。親子はまとまりで残す（子が当たれば親も出す・親が当たれば子も出す）。
//   見た目だけ（口を呼ばない）。絞り込んだ結果は、その場の状態で持つ
import { useState } from "react";
import { Button, SearchField } from "@/components/k";
import "@/features/F4/ticket-list/ticket-list.css";
import { type TaskGroupData, type TaskRowData } from "./rows";
import "./tasks.css";

/** 絞り込みの鍵：全部・人の分・AI社員の分・期限切れ・まだの分・終わった分 */
export type TaskPickKey = "all" | "human" | "ai" | "late" | "open" | "done";
export interface TaskPickData {
  key: TaskPickKey;
  label: string;
}
/** いつもの絞り込み（誰の分か） */
export const PICKS_WHO: readonly TaskPickData[] = [
  { key: "all", label: "全部" },
  { key: "human", label: "人の分" },
  { key: "ai", label: "AI社員の分" },
];

/** AI社員の分か（印が付いている・担当や作った人が AI社員） */
const isAi = (r: TaskRowData): boolean => r.ai === true || (r.owner?.startsWith("AI") ?? false);

const PICK: Record<TaskPickKey, (r: TaskRowData) => boolean> = {
  all: () => true,
  human: (r) => !isAi(r),
  ai: isAi,
  late: (r) => r.tone === "danger",
  open: (r) => !r.done,
  done: (r) => r.done === true,
};

function hit(r: TaskRowData, q: string): boolean {
  const text = [r.number, r.title, r.owner, r.note, r.tag?.label, r.stage?.name].filter(Boolean).join(" ");
  return text.toLowerCase().includes(q);
}

interface Family {
  head: TaskRowData;
  kids: readonly TaskRowData[];
}

/** 行を絞り込む。親子はまとまりで残す（親が当たれば子も全部・子だけが当たれば親とその子） */
export function narrowRows(rows: readonly TaskRowData[], query: string, pick: TaskPickKey): TaskRowData[] {
  const q = query.trim().toLowerCase();
  if (q === "" && pick === "all") return [...rows];
  const ok = (r: TaskRowData): boolean => PICK[pick](r) && (q === "" || hit(r, q));
  const families = rows.reduce<Family[]>((acc, r) => {
    const last = acc.at(-1);
    if (r.level === "child" && last) return [...acc.slice(0, -1), { head: last.head, kids: [...last.kids, r] }];
    return [...acc, { head: r, kids: [] }];
  }, []);
  return families.flatMap((f) => {
    if (ok(f.head)) return [f.head, ...f.kids];
    const kids = f.kids.filter(ok);
    return kids.length > 0 ? [f.head, ...kids] : [];
  });
}

/** 群ごとに絞り込む。絞り込んでいる間の件数は、残った行（親と、分けていない 1 件）の数 */
export function narrowGroups(groups: readonly TaskGroupData[], query: string, pick: TaskPickKey): TaskGroupData[] {
  if (query.trim() === "" && pick === "all") return [...groups];
  return groups.map((g) => {
    const rows = narrowRows(g.rows, query, pick);
    return { ...g, rows, count: rows.filter((r) => r.level !== "child").length };
  });
}

export interface TaskFilterState {
  query: string;
  pick: TaskPickKey;
  /** 言葉か絞り込みが入っている */
  narrowed: boolean;
  setQuery: (q: string) => void;
  setPick: (k: TaskPickKey) => void;
  reset: () => void;
}

/** 絞り込みと検索の状態（表を出す部品が持つ） */
export function useTaskFilter(): TaskFilterState {
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState<TaskPickKey>("all");
  return {
    query,
    pick,
    narrowed: query.trim() !== "" || pick !== "all",
    setQuery,
    setPick,
    reset: () => {
      setQuery("");
      setPick("all");
    },
  };
}

/** 絞り込みと検索の行：探す欄 → 絞り込み → 件数と「条件を消す」 */
export function TaskFilter({
  label,
  picks = PICKS_WHO,
  f,
  shown,
  total,
}: {
  /** 探す欄の字（何で探せるか） */
  label: string;
  picks?: readonly TaskPickData[];
  f: TaskFilterState;
  /** いま出ている行の数・絞り込む前の行の数 */
  shown: number;
  total: number;
}) {
  return (
    <div className="k-v2task-filter" role="group" aria-label="絞り込みと検索">
      <SearchField className="k-v2task-q" label={label} value={f.query} onChange={(e) => f.setQuery(e.target.value)} />
      <span className="k-v2task-picks" role="group" aria-label="絞り込み">
        {picks.map((p) => (
          <Button
            key={p.key}
            variant={f.pick === p.key ? "outlined" : "ghost"}
            size="sm"
            aria-pressed={f.pick === p.key}
            onClick={() => f.setPick(p.key)}
          >
            {p.label}
          </Button>
        ))}
      </span>
      <span className="k-v2task-count">
        <span className="k-list-dim" role="status">
          {f.narrowed ? `${shown} 件（全部で ${total} 件）` : `${shown} 件`}
        </span>
        {f.narrowed ? (
          <button type="button" className="k-list-tool" onClick={f.reset}>
            条件を消す
          </button>
        ) : null}
      </span>
    </div>
  );
}
