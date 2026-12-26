"use client";
// 設定まわりの下絵の表（K-2000）。チケットの一覧と同じクラスの表（features/F4/ticket-list の k-list-panel・k-list-filter・k-list-table）で出す。
//   チケットの一覧の表（ListTable）は行が口の答えの形に決まっているので使えない。手本は features/V2/tasks/list.tsx（同じクラスで同じ見た目）。
//   表の上に絞り込みと検索の行を置ける（その場で行を絞る・口は呼ばない）。行が少なく決まった並びの表は、絞り込みと検索を渡さない。
//   会社モデル・連携・アプリと通知・AI の経路・開示資料・ワークスペースを消す・目標の配分・目標の改訂 が同じ物を使う（写しを作らない）
import { useState, type ReactNode } from "react";
import { Button, SearchField, type Column } from "@/components/k";
import "@/features/F4/ticket-list/ticket-list.css";
import "./list-table.css";

/** 列。wrap：長い字を折り返す列（付けない列は 1 行で出し、箱の中で横に流れる） */
export interface ListColumn<R> extends Column<R> {
  wrap?: boolean;
}
/** 絞り込み（1 つの切り口）。「全部」は自動で先頭に付く */
export interface ListFilter<R> {
  label: string;
  options: readonly { value: string; label: string }[];
  of: (row: R) => string;
}
/** 検索（読み上げの名前と、行のどの字で探すか） */
export interface ListSearch<R> {
  label: string;
  text: (row: R) => string;
}
export interface ListTableProps<R> {
  /** 表の名前（読み上げ） */
  label: string;
  columns: readonly ListColumn<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  filter?: ListFilter<R>;
  search?: ListSearch<R>;
  /** いま右に開いている行の鍵（選んだ行の面） */
  openKey?: string;
  /** 道具の行の右に足す押す物 */
  acts?: ReactNode;
}

const ALL = "";

function Tools<R>({
  rows,
  shown,
  filter,
  search,
  picked,
  onPick,
  query,
  onQuery,
  acts,
}: {
  rows: readonly R[];
  shown: number;
  filter: ListFilter<R> | undefined;
  search: ListSearch<R> | undefined;
  picked: string;
  onPick: (value: string) => void;
  query: string;
  onQuery: (value: string) => void;
  acts: ReactNode;
}) {
  const options = filter ? [{ value: ALL, label: "全部" }, ...filter.options] : [];
  const count = (value: string): number =>
    filter && value !== ALL ? rows.filter((r) => filter.of(r) === value).length : rows.length;
  return (
    <div className="k-list-filter" role="group" aria-label="絞り込みと検索">
      {filter ? (
        <span className="k-v2lt-press" role="group" aria-label={filter.label}>
          <span className="k-list-dim">{filter.label}</span>
          {options.map((o) => (
            <Button
              key={o.value}
              size="sm"
              variant={picked === o.value ? "secondary" : "ghost"}
              aria-pressed={picked === o.value}
              onClick={() => onPick(o.value)}
            >
              {`${o.label} ${count(o.value)}`}
            </Button>
          ))}
        </span>
      ) : null}
      <span className="k-list-tools">
        {shown < rows.length ? (
          <span className="k-list-dim" role="status">{`${shown} 件（全部で ${rows.length} 件）`}</span>
        ) : null}
        {search ? <SearchField label={search.label} value={query} onChange={(e) => onQuery(e.target.value)} /> : null}
        {acts}
      </span>
    </div>
  );
}

/** 表（チケットの一覧と同じ見た目）。上に絞り込みと検索の行・表は箱の中で横に流れる */
export function ListTable<R>({ label, columns, rows, rowKey, filter, search, openKey, acts }: ListTableProps<R>) {
  const [picked, setPicked] = useState<string>(ALL);
  const [query, setQuery] = useState<string>("");
  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (!filter || picked === ALL || filter.of(r) === picked) &&
      (!search || q === "" || search.text(r).toLowerCase().includes(q)),
  );
  return (
    <div className="k-list-panel">
      {filter || search || acts ? (
        <Tools
          rows={rows}
          shown={shown.length}
          filter={filter}
          search={search}
          picked={picked}
          onPick={setPicked}
          query={query}
          onQuery={setQuery}
          acts={acts}
        />
      ) : null}
      <div className="k-list-scroll k-v2lt-scroll">
        <table className="k-list-table k-v2lt" aria-label={label}>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" data-num={c.num || undefined}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const key = rowKey(r);
              return (
                <tr key={key} data-open={openKey === key ? "" : undefined}>
                  {columns.map((c) => (
                    <td key={c.key} className={c.wrap ? "k-v2lt-wrap" : undefined} data-num={c.num || undefined}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              );
            })}
            {shown.length === 0 ? (
              <tr>
                <td className="k-list-dim" colSpan={columns.length}>
                  合う行がありません。絞り込みか、探す字を変えてください。
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
