// カンバン（K-2001 が作り、ほかの画面も同じ物を使う）。見た目だけ（口を呼ばない・状態を持たない）。値は kanban.css（--k-* だけ）。
//   列は固定で書かない：状態の一覧（名前・色の鍵・終わりの段か）を受け、その並びのとおりに列を描く（会社が名前を変えても・段を足しても同じ部品）。
//   列の頭：色の印と名前（色のタグ ColorTag）＋件数。カード：番号・AI社員の印 → 題名 → 自由な 1 行（金額 など）→ 親子の進み → 期限（遅れは赤）・見込み・札 → 担当の丸。
//   止まっているカード（alert）は赤い枠。
//   列は横に並び、箱の中で縦にも横にも流れる（頁は横にはみ出さない）。列の頭は流しても上に残る
import { Bot, CalendarClock, Check, Flame, Timer } from "lucide-react";
import { Avatar, Badge, ColorTag, type BadgeTone, type ColorKey } from "@/components/k";
import "./kanban.css";

/** 列になる状態の 1 つ（会社の状態の一覧の 1 行） */
export interface KanbanLaneData {
  id: string;
  name: string;
  /** 色の鍵（選べる色 16。colorOf(参照) の答え） */
  color: ColorKey;
  /** 終わりの段（カードを淡くし、終わりの印を付ける） */
  done?: boolean;
}
/** カードの期限。late＝期限切れ（赤）・today＝今日（青） */
export interface KanbanDueData {
  label: string;
  late?: boolean;
  today?: boolean;
}
export interface KanbanCardData {
  id: string;
  /** 載る列（KanbanLaneData の id） */
  laneId: string;
  number?: string;
  title: string;
  /** 押すと開く先（無ければ字だけ） */
  href?: string;
  due?: KanbanDueData;
  /** 担当（ai＝AI社員） */
  owner?: { id: string; name: string; ai?: boolean };
  /** 親の、子の進み（終わった数／全部） */
  progress?: { done: number; total: number };
  /** 見込みか実績の時間（例「30分」「実 11分」） */
  estimate?: string;
  /** 札（承認待ち・実行中・下書き中 など、意味の色の札） */
  tags?: readonly { label: string; tone: BadgeTone }[];
  /** 題名の下の自由な 1 行（金額 など。台帳のカンバンが使う） */
  line?: string;
  /** 止まっている（赤い枠で目立たせる） */
  alert?: boolean;
  /** いま開いているカード */
  selected?: boolean;
}

function dueTone(due: KanbanDueData): BadgeTone {
  if (due.late) return "danger";
  return due.today ? "progress" : "neutral";
}

/** カード 1 枚（列の中の 1 件）。done＝終わりの段のカード */
export function KanbanCard({ card, done = false }: { card: KanbanCardData; done?: boolean }) {
  const { due, owner, progress } = card;
  return (
    <li
      className="k-v2kb-card"
      data-done={done ? "true" : undefined}
      data-alert={card.alert ? "true" : undefined}
      aria-current={card.selected ? "true" : undefined}
    >
      <div className="k-v2kb-row">
        <span className="k-v2kb-no">
          {done ? <Check aria-label="終わり" size={14} /> : null}
          {card.number}
        </span>
        {owner?.ai ? (
          <span className="k-v2kb-ai">
            <Bot aria-hidden="true" size={14} />
            AI社員
          </span>
        ) : null}
      </div>
      <p className="k-v2kb-title">
        {card.href ? (
          <a className="k-v2kb-link" href={card.href}>
            {card.title}
          </a>
        ) : (
          card.title
        )}
      </p>
      {card.line ? <p className="k-v2kb-line">{card.line}</p> : null}
      {progress ? (
        <div className="k-v2kb-prog">
          <progress value={progress.done} max={progress.total} aria-label={`${card.title} の子の進み`} />
          <span>{`子 ${progress.done}/${progress.total}`}</span>
        </div>
      ) : null}
      <div className="k-v2kb-row">
        <span className="k-v2kb-chips">
          {due ? (
            <Badge tone={dueTone(due)}>
              {due.late ? <Flame aria-label="期限切れ" size={12} /> : <CalendarClock aria-hidden="true" size={12} />}
              {due.label}
            </Badge>
          ) : null}
          {card.estimate ? (
            <span className="k-v2kb-time">
              <Timer aria-hidden="true" size={12} />
              {card.estimate}
            </span>
          ) : null}
          {(card.tags ?? []).map((t) => (
            <Badge key={t.label} tone={t.tone}>
              {t.label}
            </Badge>
          ))}
        </span>
        {owner ? (
          <span className="k-v2kb-owner" title={owner.name}>
            <Avatar id={owner.id} name={owner.name} size="sm" />
            <span className="sr-only">{`担当 ${owner.name}`}</span>
          </span>
        ) : null}
      </div>
    </li>
  );
}

/** カンバン：状態の一覧の並びで列を描き、カードを載る列に置く。カードの無い列も出す（0 件と分かる） */
export function Kanban({
  label,
  lanes,
  cards,
  empty = "0 件",
}: {
  label: string;
  lanes: readonly KanbanLaneData[];
  cards: readonly KanbanCardData[];
  /** カードの無い列に出す字 */
  empty?: string;
}) {
  return (
    <div className="k-v2kb k-fixed-scroll" role="group" aria-label={label} tabIndex={0}>
      {lanes.map((lane) => {
        const mine = cards.filter((c) => c.laneId === lane.id);
        return (
          <section key={lane.id} className="k-v2kb-col" aria-label={`${lane.name} ${mine.length} 件`}>
            <header className="k-v2kb-head">
              <ColorTag color={lane.color}>{lane.name}</ColorTag>
              <span className="k-v2kb-count">{mine.length}</span>
            </header>
            {mine.length > 0 ? (
              <ul className="k-v2kb-cards">
                {mine.map((c) => (
                  <KanbanCard key={c.id} card={c} done={lane.done ?? false} />
                ))}
              </ul>
            ) : (
              <p className="k-v2kb-empty">{empty}</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
