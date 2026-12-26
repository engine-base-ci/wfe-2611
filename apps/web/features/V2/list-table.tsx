"use client";
// 下絵の一覧の表と、その上の検索条件の帯（K-2000）。運営の画面のほかの全部の下絵が、この 1 つを使う（写しを作らない）。
//   見た目は今のチケットの一覧（features/F4/ticket-list）と同じ：検索条件の帯（k-list-search…）→ 表の箱（k-list-panel・k-list-table）。
//   チケットの一覧の部品そのもの（ListTable・FilterBand）は、行が口の答えの形・行き先が /tickets/<id> に決まっているので使えない。同じクラスを読んで同じ見た目にする。
//   帯：言葉で探す欄 → 件数・「条件を消す」・押す物 → 札の組（札には件数。「すべて」は部品が頭に足す）。
//   部品の決まり（絞り込みの札）：いつ＝表の上／形＝「すべて 6」「止まっている 2」…の札・選んだ札は色／押した後＝その条件の行だけが残る（「すべて」か「条件を消す」で戻る）。
//   その場の動き（探す言葉・押した札）だけを持つ。口は呼ばない。運営の画面は今の運営の一覧と同じ出し方（features/V2/ops-list.tsx）
import { useState, type ReactNode } from "react";
import { SearchField } from "@/components/k";
import "@/features/F4/ticket-list/ticket-list.css";
import "./list-table.css";

/** 絞り込みを掛けない札（「すべて」）の値 */
export const LIST_ALL = "all";

/** 行・升に付ける data-* の印 */
export type ListAttrs = Record<`data-${string}`, string | number | undefined>;

/** 表の列。title＝題名の升／num＝数（右に寄せ、桁をそろえる）／dim＝淡い小さい字／wrap＝長い文を折り返す（付けない列は 1 行で出し、箱の中で横に流れる） */
export interface ListColumn<R> {
  key: string;
  header: ReactNode;
  cell: (row: R) => ReactNode;
  num?: boolean;
  dim?: boolean;
  wrap?: boolean;
  /** 題名の升（チケットの一覧の題名の升と同じクラス k-list-title-cell） */
  title?: boolean;
  /** 狭い幅（767 以下）の行ごとの箱で、値の左に出す項目名。無ければ header が字の時だけその字（字でない見出しの列はここに書く） */
  label?: string;
  /** 升に付ける印（期限切れ data-late など） */
  cellAttrs?: (row: R) => ListAttrs;
}
/** 絞り込みの札 1 つ。match が無ければ、組の of(行) がこの value の行が入る */
export interface ListOption<R> {
  value: string;
  label: string;
  match?: (row: R) => boolean;
}
/** 絞り込みの札の並び 1 組（例：段階・状態・必須）。key が無ければ label を鍵にする */
export interface ListGroup<R> {
  key?: string;
  label: string;
  options: readonly ListOption<R>[];
  /** 行がどの札に入るか（札に match を書かない時） */
  of?: (row: R) => string;
}
/** 検索（探す欄の字と、行のどの字で探すか） */
export interface ListSearch<R> {
  label: string;
  text: (row: R) => string;
}
/** 最初から掛かっている条件 */
export interface ListFilterInit {
  query?: string;
  /** 札の組の鍵 → 選んだ札の value */
  picks?: Readonly<Record<string, string>>;
}
/** 帯に出す札の組（札の字と、いま選んでいる値） */
export interface ListBandGroup {
  key: string;
  label: string;
  value: string;
  chips: readonly { value: string; text: string }[];
}
/** 帯に渡す物（いまの条件と、変える口） */
export interface ListBandData {
  query: string;
  onQuery: (q: string) => void;
  groups: readonly ListBandGroup[];
  onPick: (group: string, value: string) => void;
  shown: number;
  total: number;
  /** 言葉か札で絞っている */
  narrowed: boolean;
  onReset: () => void;
}
export interface ListFilterOptions<R> {
  search?: ListSearch<R> | undefined;
  groups?: readonly ListGroup<R>[] | undefined;
  init?: ListFilterInit | undefined;
}

const groupKey = <R,>(g: ListGroup<R>): string => g.key ?? g.label;
const matches = <R,>(g: ListGroup<R>, o: ListOption<R>, row: R): boolean =>
  o.match ? o.match(row) : g.of?.(row) === o.value;

/** 0 行の時の字（絞っている間と、元から 0 件の時） */
export const listNone = (narrowed: boolean): string =>
  narrowed ? "条件に合うものがありません。「条件を消す」で全部が並びます。" : "いまは 0 件です。";

/** 絞り込みの札の選択肢（名前がそのまま値） */
export const optionsOf = (names: readonly string[]): { value: string; label: string }[] =>
  names.map((n) => ({ value: n, label: n }));

/** 言葉と札で行を絞る（その場の動きだけ）。shown＝残った行・picks＝いまの札・band＝帯に渡す物 */
export function useListFilter<R>(
  rows: readonly R[],
  { search, groups = [], init }: ListFilterOptions<R>,
): { shown: R[]; picks: Readonly<Record<string, string>>; band: ListBandData } {
  const [query, setQuery] = useState<string>(init?.query ?? "");
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>(init?.picks ?? {});
  const q = query.trim().toLowerCase();
  const pickedOf = (g: ListGroup<R>): ListOption<R> | undefined =>
    g.options.find((o) => o.value === picks[groupKey(g)]);
  const shown = rows.filter(
    (r) =>
      (!search || q === "" || search.text(r).toLowerCase().includes(q)) &&
      groups.every((g) => {
        const picked = pickedOf(g);
        return picked ? matches(g, picked, r) : true;
      }),
  );
  const band: ListBandData = {
    query,
    onQuery: setQuery,
    groups: groups.map((g) => ({
      key: groupKey(g),
      label: g.label,
      value: pickedOf(g)?.value ?? LIST_ALL,
      chips: [
        { value: LIST_ALL, text: `すべて ${rows.length}` },
        ...g.options.map((o) => ({
          value: o.value,
          text: `${o.label} ${rows.filter((r) => matches(g, o, r)).length}`,
        })),
      ],
    })),
    onPick: (group, value) => setPicks((prev) => ({ ...prev, [group]: value })),
    shown: shown.length,
    total: rows.length,
    narrowed: q !== "" || groups.some((g) => pickedOf(g) !== undefined),
    onReset: () => {
      setQuery("");
      setPicks({});
    },
  };
  return { shown, picks, band };
}

/** 検索条件の帯（チケットの一覧の帯と同じクラス）：探す欄・件数・条件を消す・押す物 → 札の組。
 *  表と離して置く時（三画面の左の動かない段・カンバンと表で同じ条件を使う時）は、これと ListTable を別々に置く */
export function ListBand({
  searchLabel,
  band,
  acts,
}: {
  /** 探す欄の字（無ければ探す欄を出さない） */
  searchLabel?: string | undefined;
  band: ListBandData;
  /** 帯の右に足す押す物 */
  acts?: ReactNode;
}) {
  return (
    <div className="k-list-search k-v2lt-band" role="group" aria-label="検索条件">
      <div className="k-list-search-row">
        {searchLabel ? (
          <SearchField
            className="k-v2lt-q"
            label={searchLabel}
            value={band.query}
            onChange={(e) => band.onQuery(e.target.value)}
          />
        ) : null}
        <span className="k-list-search-acts">
          <span className="k-list-dim" role="status">
            {band.narrowed ? `${band.shown} 件（全部で ${band.total} 件）` : `${band.shown} 件`}
          </span>
          {band.narrowed ? (
            <button type="button" className="k-list-tool" onClick={band.onReset}>
              条件を消す
            </button>
          ) : null}
          {acts}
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

export interface ListTableProps<R> {
  /** 表の名前（読み上げ） */
  label: string;
  columns: readonly ListColumn<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  /** 探す欄（渡すと表の上に帯が出る） */
  search?: ListSearch<R>;
  /** 絞り込みの札の組（渡すと表の上に帯が出る） */
  groups?: readonly ListGroup<R>[];
  init?: ListFilterInit;
  /** 帯の右に足す押す物 */
  acts?: ReactNode;
  /** いま右に開いている行の鍵（選んだ行の面） */
  openKey?: string | undefined;
  /** 0 行の時の字（無ければ listNone） */
  none?: string;
  /** 行の頭の印の升（終わりの印・顔 など）。渡すと頭に 1 列足す */
  lead?: (row: R) => ReactNode;
  /** 行に付ける印（data-depth・data-done など） */
  rowAttrs?: (row: R) => ListAttrs;
  /** 親子の木の表（題名の升に字下げとつまみを置く表） */
  tree?: boolean;
  /** 根に足すクラス（画面ごとの升の決まりを当てる時） */
  className?: string;
}

/** 狭い幅の行ごとの箱で、値の左に出す項目名（label → 字の header の順。どちらも無ければ出さない） */
const cardLabel = <R,>(c: ListColumn<R>): string | undefined =>
  c.label ?? (typeof c.header === "string" ? c.header : undefined);

/** 1 行の升の並び（題名の升・薄い字の升・数字の升の印を付ける）。
 *  狭い幅（767 以下）は行ごとの箱に変わる（list-table.css）：箱の頭＝題名の升（無ければ最初の列・data-head）、残りは「項目名（data-label）：値」 */
function ListCells<R>({ columns, row }: { columns: readonly ListColumn<R>[]; row: R }) {
  const head = columns.find((c) => c.title) ?? columns[0];
  return (
    <>
      {columns.map((c) => (
        <td
          key={c.key}
          className={c.title ? "k-list-title-cell" : c.dim ? "k-list-dim" : undefined}
          data-head={c === head ? "" : undefined}
          data-label={c === head ? undefined : cardLabel(c)}
          data-num={c.num || undefined}
          data-wrap={c.wrap || undefined}
          {...(c.cellAttrs?.(row) ?? {})}
        >
          {c.cell(row)}
        </td>
      ))}
    </>
  );
}

/** 表（チケットの一覧と同じ見た目）。search・groups・acts のどれかを渡すと、上に検索条件の帯が付く。
 *  広い幅は表（箱の中で横に流れる・頁は横にはみ出さない）。狭い幅（767 以下）は行ごとの箱（項目名と値を縦に並べる・右の列が箱の端で切れない）。
 *  親子の木の表（tree）だけは狭い幅でも表のまま（字下げとつまみの形を保つ）。行が 0 なら表の代わりに字を出す */
export function ListTable<R>(p: ListTableProps<R>) {
  const { shown, band } = useListFilter(p.rows, { search: p.search, groups: p.groups, init: p.init });
  const { columns, lead } = p;
  const banded = p.search !== undefined || (p.groups?.length ?? 0) > 0 || p.acts !== undefined;
  return (
    <div className={p.className ? `k-v2lt ${p.className}` : "k-v2lt"}>
      {banded ? <ListBand searchLabel={p.search?.label} band={band} acts={p.acts} /> : null}
      <div className="k-list-panel">
        {shown.length > 0 ? (
          <div className="k-list-scroll k-v2lt-scroll">
            <table className="k-list-table k-v2lt-table" aria-label={p.label} data-tree={p.tree ? "" : undefined}>
              <thead>
                <tr>
                  {lead ? <td className="k-list-pick" /> : null}
                  {columns.map(({ key, header, num }) => (
                    <th key={key} scope="col" data-num={num || undefined}>
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const key = p.rowKey(r);
                  return (
                    <tr
                      key={key}
                      data-ticket={key}
                      data-open={key === p.openKey ? "" : undefined}
                      {...(p.rowAttrs?.(r) ?? {})}
                    >
                      {lead ? <td className="k-list-pick">{lead(r)}</td> : null}
                      <ListCells columns={columns} row={r} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="k-list-none">{p.none ?? listNone(band.narrowed)}</p>
        )}
      </div>
    </div>
  );
}

/** 表の中の題名（行き先が在れば押して開く・無ければ字だけ）。チケットの一覧の題名と同じクラス。sub＝題名の下の小さい字（顧客の名前 など） */
export function RowTitle({
  href,
  sub,
  children,
}: {
  href?: string | undefined;
  sub?: string | undefined;
  children: ReactNode;
}) {
  const title = href ? (
    <a className="k-list-link" href={href}>
      {children}
    </a>
  ) : (
    <span className="k-list-link">{children}</span>
  );
  return sub ? (
    <span className="k-v2lt-title">
      {title}
      <span className="k-v2lt-sub">{sub}</span>
    </span>
  ) : (
    title
  );
}

/** 行の中の印と字（AI社員の顔と名前 など） */
export function RowLead({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="k-v2lt-lead">
      {icon}
      {children}
    </span>
  );
}

/** 行の中の押す物の並び */
export function RowActs({ children }: { children: ReactNode }) {
  return <span className="k-v2lt-acts">{children}</span>;
}
