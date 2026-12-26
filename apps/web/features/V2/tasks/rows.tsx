"use client";
// タスクの画面の型と、小さい共通の部品（押す物の並び・自分のAIの箱・行の並び）（K-2001）。
//   一覧（チケットの一覧と同じ表）は list.tsx・選んだ 1 件の中身は detail.tsx・カンバンは features/V2/kanban.tsx・1 件の中身の枠と三画面の箱は features/V2/detail.tsx
import type { ReactNode } from "react";
import { Bot, ChevronDown, FileText, Mail, Megaphone } from "lucide-react";
import { Avatar, Badge, Button, Checkbox, Row } from "@/components/k";
import { TextLink, type BadgeTone, type ButtonVariant } from "@/components/k";
import { type StepData, type TagData } from "@/features/V2/detail";
import { type KanbanLaneData } from "@/features/V2/kanban";
import { Card, Item, List, Text } from "@/features/V2/parts";
import "./tasks.css";

export type { TagData } from "@/features/V2/detail";

/** 押せる物（字と形）。行き先が在ればリンクで出す */
export interface ActData {
  label: string;
  variant: ButtonVariant;
  href?: string;
}
/** 一覧の列（鍵と見出しの字）。群ごとに出す列を変えられる（自分の分は担当を出さない・AI社員の分は担当を出す） */
export type TaskColKey = "number" | "title" | "stage" | "owner" | "due" | "time" | "act";
export interface TaskColData {
  key: TaskColKey;
  label: string;
}
/** タスクの 1 行 */
export interface TaskRowData {
  id: string;
  /** チケットの番号（例「EG-131」） */
  number?: string;
  title: string;
  /** 親・子・分けていない 1 件 */
  level: "parent" | "child" | "single";
  /** 行の頭の印（承認待ちの種類）。無ければ AI社員＝顔・人＝終わりの印 */
  icon?: "mail" | "invoice" | "post";
  /** 親の子の進み（例「0/3」） */
  progress?: string;
  done?: boolean;
  /** 状態（会社の状態の一覧の 1 つ・色のタグで出す） */
  stage?: KanbanLaneData;
  /** 担当・作った人の名前（自分の分の群では列を出さない） */
  owner?: string;
  /** AI社員の分（頭の印が顔になり、終わりの印を出さない） */
  ai?: boolean;
  tag?: TagData;
  due?: string;
  /** 見込みの時間か、実際にかかった時間 */
  time?: string;
  /** 行の下の小さい字（次の一手・行き先がない理由 など。行の並び TaskRows だけが出す） */
  note?: string;
  /** いま右に開いている 1 件 */
  selected?: boolean;
  /** 行を押して中身を開く先 */
  href?: string;
  /** danger＝期限切れ・行き先がない */
  tone?: "danger" | "warning";
  /** 行の中の操作（送る・目標を選ぶ・引き継ぐ など） */
  acts?: readonly ActData[];
}
export interface TaskGroupData {
  key: string;
  title: string;
  count: number;
  rows: readonly TaskRowData[];
  /** 出す列（無ければ 番号・題名・状態・期限・見込み） */
  cols?: readonly TaskColData[];
  link?: { label: string; href: string };
}
/** 動きの 1 つ（いつ・誰が・何を） */
export type TaskLogData = StepData;
/** 名前と値の 1 組。状態は色のタグ・人は丸つき・期限切れは赤で出す */
export interface TaskFactData {
  k: string;
  v: string;
  stage?: KanbanLaneData;
  /** 人の名前（丸を付ける） */
  person?: string;
  late?: boolean;
}
/** 選んだ 1 件の中身 */
export interface TaskDetailData {
  number?: string;
  /** 題名の上の札（種類・期限 など） */
  tags: readonly TagData[];
  title: string;
  /** 何を決めるか・次の一手（題名のすぐ下の 1 行） */
  ask?: string;
  /** 名前と値の並びの題（例「宛先と期限」） */
  factsTitle?: string;
  facts: readonly TaskFactData[];
  /** つながる目標と、その進み */
  goal?: { title: string; value: number; max: number; text: string; note?: string };
  /** 見込みと実績の時間（value＝実績・max＝見込み。単位は分） */
  time?: { value: number; max: number; text: string };
  /** 送る中身（承認待ちの文面）と、その頭（宛先・件名） */
  body?: string;
  bodyTitle?: string;
  mail?: { to: string; subject: string };
  /** 自分のAIの確認メモ */
  aiNote?: string;
  sub?: { title: string; rows: readonly TaskRowData[]; cols: readonly TaskColData[]; acts: readonly ActData[] };
  acts: readonly ActData[];
  /** いま誰の番か */
  now?: string;
  log: readonly TaskLogData[];
}
export interface AiSayData {
  text: string;
  acts: readonly ActData[];
}

/** 押せる物の並び（行き先が在ればリンク・無ければボタン） */
export function Acts({ acts, size = "md" }: { acts: readonly ActData[]; size?: "md" | "sm" }) {
  return (
    <Row>
      {acts.map((a) =>
        a.href ? (
          <TextLink key={a.label} href={a.href}>
            {a.label}
          </TextLink>
        ) : (
          <Button key={a.label} variant={a.variant} size={size}>
            {a.label}
          </Button>
        ),
      )}
    </Row>
  );
}

/** 自分のAIの箱：自分のAIが言うこと（申し送り・案・止まった理由）と、その場で押す答え */
export function AiBox({
  name,
  kicker,
  children,
  acts,
}: {
  name: string;
  kicker?: string;
  children: ReactNode;
  acts?: readonly ActData[];
}) {
  return (
    <Card
      tone="ai"
      title={
        <span className="k-v2task-ai">
          <Bot aria-hidden="true" size={16} />
          {kicker ? `${name} · ${kicker}` : name}
        </span>
      }
    >
      <Text>{children}</Text>
      {acts && acts.length > 0 ? <Acts acts={acts} size="sm" /> : null}
    </Card>
  );
}

const ROW_ICONS = { mail: Mail, invoice: FileText, post: Megaphone } as const;

/** 行の頭の印：承認待ちの種類・AI社員の顔・ほかの人の丸・自分の分は終わりの印 */
export function RowLead({ r }: { r: TaskRowData }) {
  if (r.icon) {
    const Icon = ROW_ICONS[r.icon];
    return <Icon aria-hidden="true" size={16} />;
  }
  if (r.ai) return <Bot aria-hidden="true" size={16} />;
  if (r.owner) return <Avatar id={r.owner} name={r.owner} size="sm" />;
  return <Checkbox aria-label={`${r.title} を終わりにする`} defaultChecked={r.done ?? false} />;
}

/** 期限の札の色：遅れは赤・今日は青・ほかは灰 */
function dueTone(r: TaskRowData): BadgeTone {
  if (r.tone === "danger") return "danger";
  return r.due === "今日" ? "progress" : "neutral";
}

/** 行の並び（引き継げる仕事・行き先のないタスク）。行は 印・題名（太字）・下に短い札と補足・右に期限と見込みと操作 */
export function TaskRows({ label, rows }: { label: string; rows: readonly TaskRowData[] }) {
  return (
    <List label={label}>
      {rows.map((r) => (
        <Item
          key={r.id}
          lead={r.level === "parent" ? <ChevronDown aria-hidden="true" size={16} /> : <RowLead r={r} />}
          current={r.selected ?? false}
          {...(r.tone ? { tone: r.tone } : {})}
          title={
            <span className="k-v2task-title" data-level={r.level} data-done={r.done ? "true" : undefined}>
              {r.href ? <TextLink href={r.href}>{r.title}</TextLink> : r.title}
              {r.progress ? <Badge>{r.progress}</Badge> : null}
            </span>
          }
          note={
            r.owner || r.tag || r.note ? (
              <span className="k-v2task-chips" data-level={r.level}>
                {r.owner ? <Badge>{r.owner}</Badge> : null}
                {r.tag ? <Badge tone={r.tag.tone}>{r.tag.label}</Badge> : null}
                {r.note ? <span>{r.note}</span> : null}
              </span>
            ) : undefined
          }
          side={
            <>
              {r.due ? <Badge tone={dueTone(r)}>{r.due}</Badge> : null}
              {r.time ? <span className="k-v2task-meta">{r.time}</span> : null}
              {r.acts ? <Acts acts={r.acts} size="sm" /> : null}
            </>
          }
        />
      ))}
    </List>
  );
}
