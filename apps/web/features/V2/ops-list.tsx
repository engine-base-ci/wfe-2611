"use client";
// 運営の下絵の表（K-2000）：今の運営の画面（features/F12/ops/views-list.tsx のワークスペースの一覧）と同じ出し方。
//   絞り込みの札（k-op-chips・Chip）→ 探す欄（k-op-find・TextField）→ 幅で出し分ける表（RespTable：広い幅は表・狭い幅は 1 行 1 枚の組）。
//   運営の 6 画面（ops-audit・ops-catalog・ops-disclosure・ops-llm・ops-review・ops-services）が同じ物を使う（写しを作らない）。
//   その場の絞り込み（押した札・打った字）だけを持つ。口は呼ばない
import { useState, type ReactNode } from "react";
import { Button, Empty, TextField } from "@/components/k";
import { Chip } from "@/features/F12/ops/ops-parts";
import { RespTable, type RespColumn, type RespTableProps } from "@/features/F12/shared/resp-table";

/** 絞り込みの札 1 つ（名前と、その札に入る行の決め方）。「すべて」は部品が頭に足す */
export interface OpsFilter<R> {
  key: string;
  label: string;
  test: (row: R) => boolean;
}

export interface OpsListProps<R> {
  /** 表の名前（読み上げ・探す欄の name にも使う） */
  caption: string;
  /** 探す欄と札の name に使う半角の短い名前（1 画面に表が 2 つ以上あるため） */
  name: string;
  columns: RespColumn<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  stack?: "wide";
  /** 絞り込みの札（無ければ札の行を出さない） */
  filters?: readonly OpsFilter<R>[];
  /** 札の行の名前（読み上げ。例「状態」） */
  filtersLabel?: string;
  /** 最初に押してある札の key（無ければ「すべて」） */
  filter?: string;
  /** 探す欄の薄い字（例「サービスの名前・理由で探す」）。text と組で渡す。無ければ探す欄を出さない */
  find?: string;
  /** 探す欄で当てる字（行ごと） */
  text?: (row: R) => string;
  rowAttrs?: RespTableProps<R>["rowAttrs"];
  /** 表の下の注 */
  foot?: ReactNode;
}

const ALL = "all";

/** 絞り込みの札と探す欄つきの表。札と探す欄で 0 件になったら、戻すボタンつきの 0 件を出す */
export function OpsList<R>(p: OpsListProps<R>) {
  const [on, setOn] = useState<string>(p.filter ?? ALL);
  const [q, setQ] = useState<string>("");
  const filters = p.filters ?? [];
  const picked = filters.find((f) => f.key === on);
  const word = q.trim().toLowerCase();
  const text = p.text;
  const shown = p.rows
    .filter((r) => (picked ? picked.test(r) : true))
    .filter((r) => (word && text ? text(r).toLowerCase().includes(word) : true));
  const reset = () => {
    setOn(ALL);
    setQ("");
  };
  return (
    <div className="k-op-body">
      {filters.length > 0 ? (
        <div className="k-op-tools">
          <div className="k-op-chips" role="group" aria-label={p.filtersLabel ?? "絞り込み"}>
            <Chip on={on === ALL} count={p.rows.length} onClick={() => setOn(ALL)}>
              すべて
            </Chip>
            {filters.map((f) => (
              <Chip key={f.key} on={on === f.key} count={p.rows.filter(f.test).length} onClick={() => setOn(f.key)}>
                {f.label}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      {p.find && text ? (
        <div className="k-op-find">
          <TextField
            label="探す"
            name={`q-${p.name}`}
            placeholder={p.find}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      ) : null}
      {shown.length === 0 ? (
        <Empty
          title={`この絞り込みに合う${p.caption}はありません`}
          action={
            <Button variant="outlined" onClick={reset}>
              絞り込みと探す欄を戻す
            </Button>
          }
        />
      ) : (
        <RespTable
          caption={p.caption}
          columns={p.columns}
          rows={shown}
          rowKey={p.rowKey}
          {...(p.stack ? { stack: p.stack } : {})}
          {...(p.rowAttrs ? { rowAttrs: p.rowAttrs } : {})}
        />
      )}
      {p.foot}
    </div>
  );
}
