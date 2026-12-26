"use client";
// 台帳まわりの一覧の表（K-2004・K-2005）：チケットの一覧と同じ出し方（features/F4/ticket-list の k-list-* のクラス）。
//   チケットの一覧の表そのもの（ListTable・FilterBand）は、行が口の答えの形・行き先が /tickets/<id> に決まっているので使えない。同じクラスで同じ見た目に合わせる
//   （手本は features/V2/tasks/list.tsx）。台帳・台帳の 1 件・台帳の形・取り込み・持ち出す が同じ物を使う（写しを作らない）。
//   表の上に検索条件の帯：言葉で探す欄・札で絞る（札には件数）・いま出ている件数・「条件を消す」。
//   部品の決まり（絞り込みの札）：いつ＝表の上／形＝「すべて 6」「止まっている 2」…の札・選んだ札は色／押した後＝その条件の行だけが残る（「すべて」か「条件を消す」で戻る）。
import { useState, type ReactNode } from "react";
import { SearchField } from "@/components/k";
import "@/features/F4/ticket-list/ticket-list.css";
import "./records.css";

/** 絞り込みを掛けない札（「すべて」）の値 */
export const LIST_ALL = "all";

/** 表の列。num＝数（右に寄せ、桁をそろえる）／dim＝淡い小さい字／wrap＝長い文を折り返す */
export interface ListCol<R> {
  key: string;
  label: string;
  cell: (row: R) => ReactNode;
  num?: boolean;
  dim?: boolean;
  wrap?: boolean;
}
/** 絞り込みの札 1 つ（「すべて」は部品が足す） */
export interface ListOption<R> {
  value: string;
  label: string;
  match: (row: R) => boolean;
}
/** 絞り込みの札の並び 1 組（例：段階・状態・必須） */
export interface ListGroup<R> {
  key: string;
  label: string;
  options: readonly ListOption<R>[];
}
/** 最初から掛かっている条件 */
export interface ListFilterInit {
  query?: string;
  /** 札の組の key → 選んだ札の value */
  picks?: Readonly<Record<string, string>>;
}
/** 帯に出す札の組（件数つきの字と、いま選んでいる値） */
export interface ListBandGroup {
  key: string;
  label: string;
  value: string;
  chips: readonly { value: string; text: string }[];
}
export interface ListBandData {
  query: string;
  onQuery: (q: string) => void;
  groups: readonly ListBandGroup[];
  onPick: (group: string, value: string) => void;
  shown: number;
  total: number;
  onReset: () => void;
}

/** 言葉と札で行を絞る（その場の動きだけ。口は呼ばない）。shown＝残った行・picks＝いまの札・band＝帯に渡す物 */
export function useListFilter<R>(
  rows: readonly R[],
  text: (row: R) => readonly string[],
  groups: readonly ListGroup<R>[],
  init?: ListFilterInit,
): { shown: R[]; picks: Readonly<Record<string, string>>; band: ListBandData } {
  const [query, setQuery] = useState<string>(init?.query ?? "");
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>(init?.picks ?? {});
  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (q === "" || text(r).some((s) => s.toLowerCase().includes(q))) &&
      groups.every((g) => {
        const picked = g.options.find((o) => o.value === (picks[g.key] ?? LIST_ALL));
        return picked ? picked.match(r) : true;
      }),
  );
  const band: ListBandData = {
    query,
    onQuery: setQuery,
    groups: groups.map((g) => ({
      key: g.key,
      label: g.label,
      value: g.options.some((o) => o.value === picks[g.key]) ? (picks[g.key] ?? LIST_ALL) : LIST_ALL,
      chips: [
        { value: LIST_ALL, text: `すべて ${rows.length}` },
        ...g.options.map((o) => ({ value: o.value, text: `${o.label} ${rows.filter(o.match).length}` })),
      ],
    })),
    onPick: (group, value) => setPicks((prev) => ({ ...prev, [group]: value })),
    shown: shown.length,
    total: rows.length,
    onReset: () => {
      setQuery("");
      setPicks({});
    },
  };
  return { shown, picks, band };
}

/** 検索条件の帯（チケットの一覧の帯と同じクラス）：探す欄・件数・条件を消す → 札の組 */
export function ListBand({ searchLabel, band }: { searchLabel: string; band: ListBandData }) {
  const narrowed = band.shown !== band.total;
  return (
    <div className="k-list-search" role="group" aria-label="検索条件">
      <div className="k-list-search-row">
        <SearchField
          className="k-v2rec-q"
          label={searchLabel}
          value={band.query}
          onChange={(e) => band.onQuery(e.target.value)}
        />
        <span className="k-list-search-acts">
          <span className="k-list-dim" role="status">
            {narrowed ? `${band.shown} 件（全部で ${band.total} 件）` : `${band.shown} 件`}
          </span>
          {narrowed ? (
            <button type="button" className="k-list-tool" onClick={band.onReset}>
              条件を消す
            </button>
          ) : null}
        </span>
      </div>
      {band.groups.length > 0 ? (
        <div className="k-list-search-chips">
          {band.groups.map((g) => (
            <span key={g.key} className="k-list-search-group" role="group" aria-label={`${g.label}で絞る`}>
              <span className="k-list-search-label">{g.label}</span>
              {g.chips.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className="k-list-search-chip"
                  aria-pressed={c.value === g.value}
                  data-current={c.value === g.value || undefined}
                  onClick={() => band.onPick(g.key, c.value)}
                >
                  {c.text}
                </button>
              ))}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** 表（チケットの一覧と同じ見た目）。箱の中で横に流れる（頁は横にはみ出さない）。openKey＝いま開いている行 */
export function ListTable<R>({
  label,
  cols,
  rows,
  rowKey,
  openKey,
  none = "条件に合うものがありません。「条件を消す」で全部が並びます。",
}: {
  label: string;
  cols: readonly ListCol<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  openKey?: string;
  /** 0 行の時の字 */
  none?: string;
}) {
  return (
    <div className="k-list-panel">
      <div className="k-list-scroll k-v2rec-scroll">
        {rows.length > 0 ? (
          <table className="k-list-table k-v2rec-table" aria-label={label}>
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.key} scope="col" data-num={c.num || undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const id = rowKey(r);
                return (
                  <tr key={id} data-ticket={id} data-open={id === openKey ? "" : undefined}>
                    {cols.map((c) => (
                      <td
                        key={c.key}
                        className={c.dim ? "k-list-dim" : undefined}
                        data-num={c.num || undefined}
                        data-wrap={c.wrap || undefined}
                      >
                        {c.cell(r)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="k-list-none">{none}</p>
        )}
      </div>
    </div>
  );
}

/** 帯と表を 1 組で出す（絞り込みと検索つきの表）。台帳の形・取り込み・持ち出す の表が使う */
export function FilteredList<R>({
  label,
  searchLabel,
  cols,
  rows,
  rowKey,
  text,
  groups = [],
  init,
}: {
  label: string;
  searchLabel: string;
  cols: readonly ListCol<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  /** 言葉で探す時に見る字 */
  text: (row: R) => readonly string[];
  groups?: readonly ListGroup<R>[];
  init?: ListFilterInit;
}) {
  const { shown, band } = useListFilter(rows, text, groups, init);
  return (
    <div className="k-v2rec-list">
      <ListBand searchLabel={searchLabel} band={band} />
      <ListTable label={label} cols={cols} rows={shown} rowKey={rowKey} />
    </div>
  );
}
