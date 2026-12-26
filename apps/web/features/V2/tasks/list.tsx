"use client";
// タスクの一覧（K-2001）：チケットの一覧と同じ出し方（表・親子の木・状態は色のタグ・期限切れは赤と炎・選んだ行の面）。
//   チケットの一覧の表（features/F4/ticket-list/list-table.tsx の ListTable）は、行が口の答えの形・行き先が /tickets/<id> に決まっていて、
//   群の見出し（右端の行き先）・行の中の操作・狭い幅の行き先を渡せないので使えない。同じクラス（k-list-table・k-list-tree-*）で同じ見た目に合わせる。
//   群ごとに出す列を変えられる（自分の分は担当を出さない・AI社員の分は担当を出す）。日付の切り替え（今日・明日・日を選ぶ）もここ。
//   チケットの一覧と違う所：左の一覧は幅が狭いので、題名は切らずに折り返し、子の進み・札・補足は題名の下の行に出す（右の列が切れないように）。
//   詰まっている・引き継げる仕事・行き先のないタスク・担当者の見え方も同じ表（others.tsx）。絞り込みと検索の行は filter.tsx
import type { ReactNode } from "react";
import { ChevronRight, Flame } from "lucide-react";
import { Avatar, Badge, Button, ColorTag, DateField, TextLink } from "@/components/k";
import { addDays } from "@/features/F4/due/dates";
import { Note } from "@/features/V2/parts";
import "@/features/F4/ticket-list/ticket-list.css";
import "@/features/F4/ticket-list/list-tree.css";
import { Acts, RowLead } from "./rows";
import { type TaskColData, type TaskColKey } from "./rows";
import { type TaskGroupData, type TaskRowData } from "./rows";
import "./tasks.css";

/** 列を渡さない群の列（自分の分：担当を出さない） */
const MY_COLS: readonly TaskColData[] = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "due", label: "期限" },
  { key: "time", label: "見込み" },
];

/** 表に在る列かを答える（題名の列の下に何を出すかが変わる） */
type HasCol = (k: TaskColKey) => boolean;

/** 題名の列：字下げ → 親のつまみ → 題名（長ければ折り返す）。題名の下に 子の進み・担当（担当の列が無い表）・札・補足 */
function TitleCell({ r, has }: { r: TaskRowData; has: HasCol }) {
  const title = <span className="k-list-tree-title">{r.title}</span>;
  const owner = r.owner && !has("owner") ? r.owner : undefined;
  const tag = has("reason") ? undefined : r.tag;
  const note = has("reason") ? undefined : r.note;
  return (
    <span className="k-list-tree-line k-v2task-line">
      <span className="k-list-tree-indent" aria-hidden="true" />
      {r.level === "parent" ? (
        <button
          type="button"
          className="k-list-tree-toggle"
          aria-expanded="true"
          aria-label={`${r.title} の子を閉じる`}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      ) : (
        <span className="k-list-tree-spacer" aria-hidden="true" />
      )}
      <span className="k-v2task-main">
        {r.href ? (
          <a className="k-list-link" href={r.href}>
            {title}
          </a>
        ) : (
          <span className="k-list-link">{title}</span>
        )}
        {r.progress || owner || tag || note ? (
          <span className="k-v2task-sub">
            {r.progress ? (
              <span className="k-list-tree-kids">
                子 {r.progress}
                <span className="sr-only"> 件が終わり</span>
              </span>
            ) : null}
            {owner ? (
              <span className="k-v2task-by">
                <Avatar id={owner} name={owner} size="sm" />
                {owner}
              </span>
            ) : null}
            {tag ? <Badge tone={tag.tone}>{tag.label}</Badge> : null}
            {note ? <span className="k-v2task-meta">{note}</span> : null}
          </span>
        ) : null}
      </span>
    </span>
  );
}

function Cell({ col, r, has }: { col: TaskColKey; r: TaskRowData; has: HasCol }) {
  switch (col) {
    case "number":
      return <td className="k-list-dim">{r.number}</td>;
    case "title":
      return (
        <td className="k-list-title-cell">
          <TitleCell r={r} has={has} />
        </td>
      );
    case "stage":
      return <td>{r.stage ? <ColorTag color={r.stage.color}>{r.stage.name}</ColorTag> : null}</td>;
    case "owner":
      return (
        <td>
          {r.owner ? (
            <span className="k-list-who">
              <Avatar id={r.owner} name={r.owner} />
              {r.owner}
            </span>
          ) : null}
        </td>
      );
    case "reason":
      return (
        <td className="k-v2task-reason">
          <span className="k-v2task-sub">
            {r.tag ? <Badge tone={r.tag.tone}>{r.tag.label}</Badge> : null}
            {r.note ? <span className="k-v2task-meta">{r.note}</span> : null}
          </span>
        </td>
      );
    case "due":
      return (
        <td data-late={r.tone === "danger" ? "" : undefined}>
          {r.due}
          {r.tone === "danger" ? (
            <span className="k-list-late" role="img" aria-label="期限切れ">
              <Flame aria-hidden="true" />
            </span>
          ) : null}
        </td>
      );
    case "time":
      return <td className="k-list-dim">{r.time}</td>;
    case "since":
      return <td className="k-list-dim">{r.since}</td>;
    default:
      return <td>{r.acts ? <Acts acts={r.acts} size="sm" /> : null}</td>;
  }
}

/** タスクの表（チケットの一覧と同じ見た目）。行の頭は印（終わりの印・AI社員の顔・承認待ちの種類）。
 *  tools＝表の箱の頭に置く絞り込みと検索の行・empty＝行が 1 つも無い時の字。表は箱の中で横に流れる（頁は横にはみ出さない） */
export function TaskTable({
  label,
  rows,
  cols = MY_COLS,
  tools,
  empty = "いまは 0 件です。",
}: {
  label: string;
  rows: readonly TaskRowData[];
  cols?: readonly TaskColData[];
  tools?: ReactNode;
  empty?: string;
}) {
  const has: HasCol = (k) => cols.some((c) => c.key === k);
  return (
    <div className="k-list-panel">
      {tools ? <div className="k-list-filter">{tools}</div> : null}
      <div className="k-list-scroll k-v2task-scroll">
        <table className="k-list-table k-v2task-table" aria-label={label} data-tree="">
          <thead>
            <tr>
              <td className="k-list-pick" />
              {cols.map((c) => (
                <th key={c.key} scope="col">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                data-ticket={r.id}
                data-open={r.selected ? "" : undefined}
                data-depth={r.level === "child" ? 1 : 0}
                data-done={r.done ? "" : undefined}
              >
                <td className="k-list-pick">
                  <RowLead r={r} ownerShown={has("owner")} />
                </td>
                {cols.map((c) => (
                  <Cell key={c.key} col={c.key} r={r} has={has} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <p className="k-list-none">{empty}</p> : null}
    </div>
  );
}

/** まとまりごとの表（承認待ち・今日のタスク・AI社員が進めている・完了 など）。見出しの行の右端に、その群の行き先。
 *  narrowed＝絞り込んでいる間（行の無い群の字が変わる） */
export function TaskGroups({ groups, narrowed = false }: { groups: readonly TaskGroupData[]; narrowed?: boolean }) {
  return (
    <div className="k-v2task-groups">
      {groups.map((g) => (
        <section key={g.key} className="k-v2task-group" aria-label={g.title}>
          <div className="k-v2task-ghead">
            <h2 className="k-v2task-gtitle">
              {g.title}
              <Badge>{g.count}</Badge>
            </h2>
            {g.link ? <TextLink href={g.link.href}>{g.link.label}</TextLink> : null}
          </div>
          {g.rows.length > 0 ? (
            <TaskTable label={g.title} rows={g.rows} {...(g.cols ? { cols: g.cols } : {})} />
          ) : (
            <Note>{narrowed ? "条件に合うタスクはありません。" : "いまは 0 件です。"}</Note>
          )}
        </section>
      ))}
    </div>
  );
}

/** いつの分を出すか（value・today は YYYY-MM-DD）。open＝日を選ぶカレンダーを開いた形（下絵） */
export interface TaskDayData {
  value: string;
  today: string;
  open?: boolean;
}

/** 日付の切り替え：今日・明日・日を選ぶ（カレンダー）。選んだ日は props で受け、変えた日は onDay で渡す */
export function DayPick({ day, onDay }: { day: TaskDayData; onDay?: (ymd: string | null) => void }) {
  const tomorrow = addDays(day.today, 1);
  return (
    <div className="k-v2task-day" role="group" aria-label="いつの分を出すか">
      <Button
        variant={day.value === day.today ? "outlined" : "ghost"}
        size="sm"
        aria-pressed={day.value === day.today}
        onClick={() => onDay?.(day.today)}
      >
        今日
      </Button>
      <Button
        variant={day.value === tomorrow ? "outlined" : "ghost"}
        size="sm"
        aria-pressed={day.value === tomorrow}
        onClick={() => onDay?.(tomorrow)}
      >
        明日
      </Button>
      <DateField
        label="日を選ぶ"
        name="tasks-day"
        value={day.value}
        today={day.today}
        {...(onDay ? { onChange: onDay } : {})}
        {...(day.open ? { defaultOpen: true } : {})}
      />
    </div>
  );
}
