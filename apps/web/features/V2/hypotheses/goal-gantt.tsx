"use client";
// 目標・仮説・施策のタイムライン（共通の包み・K-2002）。仮説と施策 /hypotheses と 目標 /goals が同じ物を使う。
//   中身は今のチケットのガント GanttChart（features/F7/gantt・svar-gantt）と、共通の右の面 TreePane（goals/tree）。口を呼ばない。
//   部品の決まり：
//   - いつ出すか：見方「タイムライン」。目標（親）→ 仮説（子）→ 施策・タスク・検証（孫）を、期間の棒と検証の日の旗でたどる。
//   - どの形で出すか：左にガント（今日・目盛り 日／週／月・親の開け閉め・状態の色の凡例）、右に選んだ行の面（1023 以下はガントの下）。
//     767 以下はガントを出さない（部品が一言を出す）ので、行は上の選ぶ欄で選ぶ（選ぶ欄はどの幅でも出す）。
//   - 押した後：棒・左の表の行を押す（棒に焦点を置いて Enter）か、選ぶ欄で選ぶと、右の面がその行の中身に替わる。
//     面のパンくずを押すと親の行が選ばれる。目盛り・開け閉めは部品の中に持つ。棒は動かせない（見るだけ）。
//   行を押せるのは番号を持つ行だけ（GanttChart の決まり）なので、包みが行の id を番号として渡す（番号は画面に出ない）。
import { useMemo, useState, type ReactNode } from "react";
import { KSelect, type KOption } from "@/components/k";
import { GanttChart, type GanttRow, type GanttScale } from "@/features/F7/gantt/views";
import { TreePane, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
import { Note, Stack } from "@/features/V2/parts";
import { parentsOf } from "./detail";

export interface GoalGanttProps {
  /** 読み上げの名前（「施策のタイムライン」など） */
  label: string;
  rows: readonly GanttRow[];
  range: { start: Date; end: Date };
  today: Date;
  /** 行の id と同じ id の木の行（右の面に出す） */
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  /** 最初に選ばれている行 */
  selectedId: string;
  note?: string;
  /** 右の面に画面ごとの中身を足す */
  extra?: (node: TreeNode) => ReactNode;
}

export function GoalGantt(p: GoalGanttProps) {
  const [scale, setScale] = useState<GanttScale>("month");
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [picked, setPicked] = useState(p.selectedId);
  const known = useMemo(() => new Set(p.nodes.map((n) => n.id)), [p.nodes]);
  const rows = useMemo(
    () => p.rows.map((r): GanttRow => (known.has(r.id) ? { ...r, number: r.id } : r)),
    [p.rows, known],
  );
  const options = useMemo(
    () =>
      p.rows
        .filter((r) => known.has(r.id))
        .map((r): KOption => ({ value: r.id, label: r.title, look: { kind: "plain", name: r.title } })),
    [p.rows, known],
  );
  const onFold = (id: string, open: boolean) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });
  const node = p.nodes.find((n) => n.id === picked) ?? p.nodes[0];
  return (
    <Stack>
      {p.note ? <Note>{p.note}</Note> : null}
      <KSelect
        size="bar"
        label="見る行"
        name="goal_gantt_row"
        options={options}
        value={node?.id ?? null}
        onChange={(v) => setPicked(v ?? p.selectedId)}
        searchable
      />
      <div className="k-v2tree-split" role="group" aria-label={p.label}>
        <GanttChart
          rows={rows}
          scale={scale}
          onScale={setScale}
          range={p.range}
          today={p.today}
          groupBy="親子"
          noDateCount={0}
          closed={closed}
          onFold={onFold}
          onOpen={(t) => setPicked(t.id)}
          fixed
        />
        {node ? (
          <TreePane
            node={node}
            trail={parentsOf(p.nodes, node.id)}
            detail={p.details[node.id]}
            extra={p.extra?.(node)}
            onPick={setPicked}
          />
        ) : null}
      </div>
    </Stack>
  );
}
