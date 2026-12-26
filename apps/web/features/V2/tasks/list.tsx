"use client";
// タスクの一覧（K-2001）：チケットの一覧と同じ出し方（表・親子の木・状態は色のタグ・期限切れは赤と炎・選んだ行の面）。
//   チケットの一覧の表（features/F4/ticket-list/list-table.tsx の ListTable）は、行が口の答えの形・行き先が /tickets/<id> に決まっていて、
//   群の見出し（右端の行き先）・行の中の操作・狭い幅の行き先を渡せないので使えない。同じクラス（k-list-table・k-list-tree-*）で同じ見た目に合わせる。
//   群ごとに出す列を変えられる（自分の分は担当を出さない・AI社員の分は担当を出す）。日付の切り替え（今日・明日・日を選ぶ）もここ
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

/** 題名の列：字下げ → 親のつまみ → 題名 → 子の進み → 札（チケットの一覧の木と同じ並び） */
function TitleCell({ r }: { r: TaskRowData }) {
  const title = <span className="k-list-tree-title">{r.title}</span>;
  return (
    <span className="k-list-tree-line">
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
      {r.href ? (
        <a className="k-list-link" href={r.href}>
          {title}
        </a>
      ) : (
        <span className="k-list-link">{title}</span>
      )}
      {r.progress ? (
        <span className="k-list-tree-kids">
          子 {r.progress}
          <span className="sr-only"> 件が終わり</span>
        </span>
      ) : null}
      {r.tag ? <Badge tone={r.tag.tone}>{r.tag.label}</Badge> : null}
    </span>
  );
}

function Cell({ col, r }: { col: TaskColKey; r: TaskRowData }) {
  switch (col) {
    case "number":
      return <td className="k-list-dim">{r.number}</td>;
    case "title":
      return (
        <td className="k-list-title-cell">
          <TitleCell r={r} />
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
    default:
      return <td>{r.acts ? <Acts acts={r.acts} size="sm" /> : null}</td>;
  }
}

/** タスクの表（チケットの一覧と同じ見た目）。行の頭は印（終わりの印・AI社員の顔・承認待ちの種類） */
export function TaskTable({
  label,
  rows,
  cols = MY_COLS,
}: {
  label: string;
  rows: readonly TaskRowData[];
  cols?: readonly TaskColData[];
}) {
  return (
    <div className="k-list-panel">
      <div className="k-list-scroll">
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
                  <RowLead r={r} />
                </td>
                {cols.map((c) => (
                  <Cell key={c.key} col={c.key} r={r} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** まとまりごとの表（承認待ち・今日のタスク・AI社員が進めている・完了 など）。見出しの行の右端に、その群の行き先 */
export function TaskGroups({ groups }: { groups: readonly TaskGroupData[] }) {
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
            <Note>いまは 0 件です。</Note>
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
