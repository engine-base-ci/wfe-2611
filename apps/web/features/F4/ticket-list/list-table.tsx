// チケットの表（K-251・キャンバス Main の表・一覧の共通の部品）。列は list-columns.tsx の 9 つのうち表示設定で選んだもの。
//   番号と題名は /tickets/<id> へのリンク（next/link：画面の中で移り、外枠の口を読み直さない・K-235）。担当者は人の丸（共通の部品 Avatar）と普通の字の名前（色つきの札は種別と状態だけ・K-1675）、AI に任せていれば名前の横に「AI」の札（「〈名前〉のAI」とは書かない・D-128.26）。
//   グループ・予定・実績は一覧の口に値が無いので空（D-144.3）。期限切れの行は期限の横に炎の印（読み上げ「期限切れ」）。題名は字のまま出す（K251-UI-016）。
//   自分に関わるものは期限で区切る（期限切れ・今日まで・今週・来週以降・件数は出さない）。読んだ行全部を区切り直し、中は口の並びのまま。
//   下に「もっと見る」（次がある時だけ・押している間は押せない）。次の分が読めなかったら、読んだ行を残して「もう一度」（木の続きの 429 は待つ秒の間は押せない）
//   K-252：一覧・グループの一覧は行の頭に選ぶ印（まだ使えない・disabled。列の頭は td で見出しに数えない・selectable）。
//     番号と題名のリンクは、広い幅（1024 以上）では移らずに右に詳細を開く（onOpen が開いたら移らない・修飾キーつきは移る）
//   K-1594：一覧・グループの一覧は親子の木（tree を渡したとき）。行は口が返した木の並び（親 → 子 → 孫・50 行ずつ・K-1675）で、閉じた親の子孫の行は描かない（tr を出さない）。
//     行に id（つまみの aria-controls が指す）・data-depth（字下げの段 0〜2）・data-level（木の上の段 1〜）・data-ctx（絞り込みの外の親）。
//     題名の列に字下げ・つまみ・子の数・札（list-tree-cell.tsx）。絞り込みの外の親は選ぶ印を出さず（セルは空）、期限切れの印も出さない（字を薄く）
import { Bot, Flame } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Fragment, memo, type MouseEvent, type ReactNode } from "react";
import { Avatar, Button, Checkbox } from "@/components/k";
import { errorText } from "@/components/k/error-of";
import { kindTone, stageTone } from "@/components/k/tone";
import { waitText } from "@/features/F1/sign-up/wait-text";
import * as F7 from "@/features/F7/list-slots";
import { COLUMN_LABEL, type ColumnKey } from "./list-columns";
import { indentOf, type TreeRow } from "./list-tree";
import { TreeTitle, treeRowId, type TreeCellProps } from "./list-tree-cell";
import "./list-tree.css";
import type { TreeView } from "./use-list-tree";
import { RetryButton } from "./list-wait";
import { LIST_RESTART, type ListItem, type ReadError } from "./use-ticket-list";
import "@/features/F7/overview/tones.css";

const DAY = 86_400_000;
const JST = 9 * 3_600_000;

/** 日付（YYYY-MM-DD か ISO）を日本時間の MM/DD に */
export function mmdd(v: string | null | undefined): string {
  if (!v) return "";
  const t = Date.parse(v.length === 10 ? `${v}T00:00:00+09:00` : v);
  if (Number.isNaN(t)) return "";
  return new Date(t + JST).toISOString().slice(5, 10).replace("-", "/");
}

export type SectionKey = "overdue" | "today" | "week" | "later";
const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "overdue", label: "期限切れ" },
  { key: "today", label: "今日まで" },
  { key: "week", label: "今週" },
  { key: "later", label: "来週以降" },
];

/** 日本時間の今日と今週の日曜（週は月曜から）を YYYY-MM-DD で */
function jstDays(now: number): { today: string; sunday: string } {
  const d = new Date(now + JST);
  const toSunday = (7 - d.getUTCDay()) % 7;
  return {
    today: d.toISOString().slice(0, 10),
    sunday: new Date(d.getTime() + toSunday * DAY).toISOString().slice(0, 10),
  };
}

/** 行の区切り：期限切れ → 期限が今日以前 → 今週の日曜まで → ほか（期限なしを含む） */
export function sectionOf(row: ListItem, now: number): SectionKey {
  if (row.overdue) return "overdue";
  if (!row.due_on) return "later";
  const { today, sunday } = jstDays(now);
  if (row.due_on <= today) return "today";
  if (row.due_on <= sunday) return "week";
  return "later";
}

function Assignee({ row }: { row: ListItem }) {
  const name = row.assignee?.display_name ?? "";
  return (
    <span className="k-list-who">
      {name ? <Avatar id={row.assignee?.id ?? name} name={name} /> : null}
      {name}
      {row.delegated_to_clone ? (
        <span className="k-list-ai" role="img" aria-label="AI に任せている" title="AI に任せている">
          <Bot aria-hidden="true" />
          AI
        </span>
      ) : null}
    </span>
  );
}

/** 行のリンクを押したとき。右に詳細を開いたら true（移らない） */
export type OpenRow = (row: ListItem) => boolean;

function openClick(row: ListItem, onOpen: OpenRow | undefined) {
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (onOpen(row)) e.preventDefault();
  };
}

/** 列ごとのセル（td の属性と中身）。tree があれば題名の列に字下げ・つまみ・子の数・札を足す */
function cellOf(
  key: ColumnKey,
  row: ListItem,
  onOpen?: OpenRow,
  tree?: TreeCellProps,
): { className?: string; late?: boolean; body: ReactNode } {
  const href = `/tickets/${encodeURIComponent(row.id)}` as Route;
  switch (key) {
    case "kind":
      return {
        body: row.kind ? (
          <span className="k-list-tag" data-f7-tone={kindTone(row.kind.name)}>
            {row.kind.name}
          </span>
        ) : null,
      };
    case "number":
      return {
        body: (
          <Link className="k-list-link k-list-number" href={href} prefetch={false} onClick={openClick(row, onOpen)}>
            {row.number}
          </Link>
        ),
      };
    case "title":
      if (tree)
        return {
          className: "k-list-title-cell",
          body: (
            <TreeTitle
              {...tree}
              link={
                <Link className="k-list-link" href={href} prefetch={false} onClick={openClick(row, onOpen)}>
                  <span className="k-list-tree-title">{row.title}</span>
                </Link>
              }
            />
          ),
        };
      return {
        className: "k-list-title-cell",
        body: (
          <Link className="k-list-link" href={href} prefetch={false} onClick={openClick(row, onOpen)}>
            {row.title}
          </Link>
        ),
      };
    case "stage":
      return {
        body: row.stage ? (
          <span className="k-list-tag" data-f7-tone={stageTone(row.stage.name, row.stage.key)}>
            {row.stage.name}
          </span>
        ) : null,
      };
    case "assignee":
      return { body: <Assignee row={row} /> };
    case "due":
      return {
        late: row.overdue,
        body: (
          <>
            {mmdd(row.due_on)}
            <F7.DueMarkSlot row={row}>
              {row.overdue ? (
                <span className="k-list-late" role="img" aria-label="期限切れ">
                  <Flame aria-hidden="true" />
                </span>
              ) : null}
            </F7.DueMarkSlot>
          </>
        ),
      };
    case "updated":
      return { className: "k-list-dim", body: mmdd(row.updated_at) };
    default:
      // グループ・予定・実績：一覧の口に値が無いので空（D-144.3）
      return { className: "k-list-dim", body: null };
  }
}

/** 行の頭の選ぶ印（まとめて操作は K-67 まで使えない・disabled で印は付かない） */
function PickCell({ label }: { label: string }) {
  return (
    <td className="k-list-pick">
      <Checkbox disabled aria-label={label} title="選ぶ（準備中）" data-choice="f4-list-table" />
    </td>
  );
}

interface RowProps {
  row: ListItem;
  columns: ColumnKey[];
  selectable: boolean;
  open: boolean;
  onOpen: OpenRow | undefined;
  /** 木の行（K-1594）：行の木の 1 行・id の頭・その行が開いているか・開け閉め。どれも、ほかの行の開け閉めでは替わらない */
  tree?: TreeCellProps;
}

/** 1 行。memo：渡す物が同じ行は描き直さない（木で 1 つ開け閉めしたとき、替わる行だけ描く・K-1594） */
const Row = memo(function Row({ row, columns, selectable, open, onOpen, tree }: RowProps) {
  const ctx = tree?.node.ctx === true;
  // 絞り込みの外の親は期限切れの印を出さない（条件に合う行ではない・字を薄くするだけ）
  const shown = ctx && row.overdue ? { ...row, overdue: false } : row;
  return (
    <tr
      id={tree ? treeRowId(tree.uid, row.id) : undefined}
      data-ticket={row.id}
      data-open={open || undefined}
      data-depth={tree ? indentOf(tree.node.depth) : undefined}
      data-level={tree ? tree.node.depth + 1 : undefined}
      data-ctx={ctx || undefined}
    >
      {selectable ? ctx ? <td className="k-list-pick" /> : <PickCell label={`${row.number} を選ぶ`} /> : null}
      {columns.map((k) => {
        const c = cellOf(k, shown, onOpen, tree);
        return (
          <td key={k} className={c.className} data-late={c.late || undefined}>
            {c.body}
          </td>
        );
      })}
    </tr>
  );
}, sameRow);

/** 木の 1 行の中身が同じか（続きの行が届くたびに組を作り直すので、替わっていない行は描き直さない） */
function sameNode(a: TreeRow | undefined, b: TreeRow | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return (
    a.row === b.row &&
    a.depth === b.depth &&
    a.parentId === b.parentId &&
    a.kids === b.kids &&
    a.firstKid === b.firstKid &&
    a.ctx === b.ctx
  );
}

/** Row の渡す物が同じか（tree は毎回作る組なので中身で比べる） */
function sameRow(a: RowProps, b: RowProps): boolean {
  return (
    a.row === b.row &&
    a.columns === b.columns &&
    a.selectable === b.selectable &&
    a.open === b.open &&
    a.onOpen === b.onOpen &&
    sameNode(a.tree?.node, b.tree?.node) &&
    a.tree?.uid === b.tree?.uid &&
    a.tree?.open === b.tree?.open &&
    a.tree?.setOpen === b.tree?.setOpen
  );
}

export interface ListTableProps {
  rows: ListItem[];
  columns: ColumnKey[];
  /** 期限で区切る（自分に関わるもの） */
  sections: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: ReadError | null;
  onMore: () => void;
  /** 行の頭に選ぶ印（一覧・グループの一覧だけ） */
  selectable?: boolean;
  /** 番号・題名を押したとき（右に詳細を開いたら true） */
  onOpen?: OpenRow;
  /** 右に開いている行の id */
  openId?: string | null;
  /** 前の並びを残して読み直している間（表の箱だけを薄く・K-1398 の共通の印 data-stale・K-1400） */
  stale?: boolean;
  /** 親子の木（K-1594）。渡したら rows の代わりに木の並びで描く（期限の区切りはしない） */
  tree?: TreeView;
}

type BodyProps = Pick<ListTableProps, "rows" | "columns" | "sections" | "onOpen" | "openId" | "tree"> & {
  selectable: boolean;
};

function Body({ rows, columns, sections, selectable, onOpen, openId, tree }: BodyProps) {
  if (tree)
    return tree.rows.map((node) => (
      <Row
        key={node.id}
        row={node.row}
        columns={columns}
        selectable={selectable}
        open={node.id === openId}
        onOpen={onOpen}
        tree={{ node, uid: tree.uid, open: tree.isOpen(node.id), setOpen: tree.setOpen }}
      />
    ));
  const row = (r: ListItem) => (
    <Row key={r.id} row={r} columns={columns} selectable={selectable} open={r.id === openId} onOpen={onOpen} />
  );
  if (!sections) return rows.map(row);
  const now = Date.now();
  return SECTIONS.map((s) => {
    const mine = rows.filter((r) => sectionOf(r, now) === s.key);
    if (!mine.length) return null;
    return (
      <Fragment key={s.key}>
        <tr className="k-list-section" data-section={s.key}>
          <td colSpan={columns.length + (selectable ? 1 : 0)}>{s.label}</td>
        </tr>
        {mine.map(row)}
      </Fragment>
    );
  });
}

export function ListTable({
  rows,
  columns,
  sections,
  hasMore,
  loadingMore,
  moreError,
  onMore,
  selectable = false,
  onOpen,
  openId = null,
  stale = false,
  tree,
}: ListTableProps) {
  return (
    <>
      <div className="k-list-scroll" data-stale={stale ? "" : undefined} aria-busy={stale ? "true" : undefined}>
        <table className="k-list-table" aria-label="チケットの一覧" data-tree={tree ? "" : undefined}>
          <thead>
            <tr>
              {selectable ? <PickCell label="すべて選ぶ" /> : null}
              {columns.map((k) => (
                <th key={k} scope="col">
                  {COLUMN_LABEL[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Body
              rows={rows}
              columns={columns}
              sections={sections}
              selectable={selectable}
              onOpen={onOpen}
              openId={openId}
              {...(tree ? { tree } : {})}
            />
          </tbody>
        </table>
      </div>
      {moreError?.code === LIST_RESTART ? (
        // 続きの鍵が読めず最初の分から読み直した（K-478）：正本の文を全部出し、続きは「もっと見る」で読む
        <div className="k-list-more" role="alert">
          <span>
            {errorText(moreError.code).title}
            {errorText(moreError.code).body}
          </span>
          {hasMore ? (
            <Button variant="outlined" loading={loadingMore} onClick={onMore}>
              もっと見る
            </Button>
          ) : null}
        </div>
      ) : moreError ? (
        <div className="k-list-more" role="alert">
          <span>{moreError.waitSec !== null ? waitText(moreError.waitSec) : errorText(moreError.code).title}</span>
          <RetryButton waitSec={moreError.waitSec} stamp={moreError} onRetry={onMore} />
        </div>
      ) : hasMore ? (
        <div className="k-list-more">
          <Button variant="outlined" loading={loadingMore} onClick={onMore}>
            もっと見る
          </Button>
        </div>
      ) : null}
    </>
  );
}
