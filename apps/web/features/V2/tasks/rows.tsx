"use client";
// タスクの行・群・選んだ 1 件の中身・三画面の箱・自分のAIの箱（K-2001）。タスク /tasks と今日 /today が同じ物を使う（写しを作らない）。
//   三画面（D-072）：左に一覧（群の見出しは貼り付く）／中央に選んだ 1 件。列ごとに別々にスクロールし、頁はスクロールしない。
//   1 件の中身の読む順番：何の件か（札と題名）→ 何を決めるか（1 行）→ 中身 → この件の動き。押す物は下の端に残る
import type { ReactNode } from "react";
import { Bot, ChevronDown, ChevronLeft, FileText, Mail, Megaphone } from "lucide-react";
import { Badge, Button, Checkbox, Prose, Row } from "@/components/k";
import { TextLink, type BadgeTone, type ButtonVariant } from "@/components/k";
import { Bar, Card, Item, List, Note, Stack, Text } from "@/features/V2/parts";
import "./tasks.css";

/** 札（字と色の組） */
export interface TagData {
  label: string;
  tone: BadgeTone;
}
/** 押せる物（字と形）。行き先が在ればリンクで出す */
export interface ActData {
  label: string;
  variant: ButtonVariant;
  href?: string;
}
/** タスクの 1 行 */
export interface TaskRowData {
  id: string;
  title: string;
  /** 親・子・分けていない 1 件 */
  level: "parent" | "child" | "single";
  /** 行の頭の印（承認待ちの種類）。無ければ 親＝開く印・AI社員＝顔・人＝終わりの印 */
  icon?: "mail" | "invoice" | "post";
  /** 親の子の進み（例「0/3」） */
  progress?: string;
  done?: boolean;
  /** AI社員の分は担当の名前を出し、終わりの印を出さない */
  owner?: string;
  tag?: TagData;
  due?: string;
  /** 見込みの時間か、実際にかかった時間 */
  time?: string;
  /** 行の下の小さい字（次の一手・行き先がない理由 など） */
  note?: string;
  /** いま右に開いている 1 件 */
  selected?: boolean;
  /** 狭い幅で、行を押して中身を開く先 */
  href?: string;
  tone?: "danger" | "warning";
  /** 行の中の操作（送る・目標を選ぶ・引き継ぐ など） */
  acts?: readonly ActData[];
}
export interface TaskGroupData {
  key: string;
  title: string;
  count: number;
  rows: readonly TaskRowData[];
  link?: { label: string; href: string };
}
export interface TaskLogData {
  at: string;
  who: string;
  what: string;
  /** 済み・差し戻し・いま・待ち（無ければ済み） */
  mark?: "done" | "back" | "now" | "wait";
}
/** 選んだ 1 件の中身 */
export interface TaskDetailData {
  /** 種類と状態（例「タスク · 今日」）。tags が無い時はこれを札にして出す */
  kicker: string;
  /** 題名の上の札（種類・状態・期限） */
  tags?: readonly TagData[];
  title: string;
  /** 何を決めるか・次の一手（題名のすぐ下の 1 行） */
  ask?: string;
  /** 送る中身（承認待ちの文面） */
  body?: string;
  /** 送る中身の題（例「送る文面」） */
  bodyTitle?: string;
  /** 自分のAIのひとこと */
  aiNote?: string;
  sub?: { title: string; rows: readonly TaskRowData[]; acts: readonly ActData[] };
  /** 名前と値の並びの題（例「宛先と期限」） */
  factsTitle?: string;
  facts: readonly { k: string; v: string }[];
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

function rowLead(r: TaskRowData) {
  if (r.icon) {
    const Icon = ROW_ICONS[r.icon];
    return <Icon aria-hidden="true" size={16} />;
  }
  if (r.level === "parent") return <ChevronDown aria-hidden="true" size={16} />;
  if (r.owner) return <Bot aria-hidden="true" size={16} />;
  return <Checkbox aria-label={`${r.title} を終わりにする`} defaultChecked={r.done ?? false} />;
}

/** 期限の札の色：遅れは赤・今日は青・ほかは灰 */
function dueTone(r: TaskRowData): BadgeTone {
  if (r.tone === "danger") return "danger";
  return r.due === "今日" ? "progress" : "neutral";
}

/** タスクの行の並び（親の下に子・人と AI社員が同じ並び）。行は 印・題名（太字）・下に短い札・右に期限と見込み */
export function TaskRows({ label, rows }: { label: string; rows: readonly TaskRowData[] }) {
  return (
    <List label={label}>
      {rows.map((r) => (
        <Item
          key={r.id}
          lead={rowLead(r)}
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

/** まとまりごとの行（承認待ち・今日のタスク・AI社員が進めている・完了 など）。見出しの行の右端に、その群の行き先 */
export function TaskGroups({ groups }: { groups: readonly TaskGroupData[] }) {
  return (
    <Stack gap="lg">
      {groups.map((g) => (
        <section key={g.key} className="k-v2task-group" aria-label={g.title}>
          <div className="k-v2task-ghead">
            <h2 className="k-v2task-gtitle">
              {g.title}
              <Badge>{g.count}</Badge>
            </h2>
            {g.link ? <TextLink href={g.link.href}>{g.link.label}</TextLink> : null}
          </div>
          {g.rows.length > 0 ? <TaskRows label={g.title} rows={g.rows} /> : <Note>いまは 0 件です。</Note>}
        </section>
      ))}
    </Stack>
  );
}

/** この件の動き：レーンの流れ図（行＝誰・列＝いつ・箱＝何を。色：済み・差し戻し・いま・待ち） */
function Lanes({ label, log }: { label: string; log: readonly TaskLogData[] }) {
  const lanes = [...new Set(log.map((l) => l.who))];
  return (
    <div className="k-v2task-lanes" role="group" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">誰が</th>
            {log.map((l, i) => (
              <th key={`${i}-${l.at}`} scope="col">
                {l.at}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lanes.map((who) => (
            <tr key={who}>
              <th scope="row">{who}</th>
              {log.map((l, i) => (
                <td key={`${i}-${l.at}`}>
                  {l.who === who ? (
                    <span className="k-v2task-step" data-mark={l.mark ?? "done"}>
                      {l.what}
                    </span>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DetailSection({ title, acts, children }: { title: string; acts?: ReactNode; children: ReactNode }) {
  return (
    <section className="k-v2task-dsec" aria-label={title}>
      <Bar left={<h3 className="k-v2task-h">{title}</h3>} right={acts} />
      {children}
    </section>
  );
}

/** 選んだ 1 件：何の件か（札・題名）→ 何を決めるか → 中身（名前と値・文面・自分のAIのメモ・子タスク）→ この件の動き。押す物は下の端に残る */
export function TaskDetail({ aiName, d }: { aiName: string; d: TaskDetailData }) {
  const tags: readonly TagData[] =
    d.tags ?? d.kicker.split(" · ").map((label) => ({ label, tone: "neutral" as const }));
  return (
    <article className="k-v2task-detail" aria-label={d.title}>
      <header className="k-v2task-dhead">
        <Row>
          {tags.map((t) => (
            <Badge key={t.label} tone={t.tone}>
              {t.label}
            </Badge>
          ))}
        </Row>
        <h2 className="k-v2task-dtitle">{d.title}</h2>
        {d.ask ? <p className="k-v2task-ask">{d.ask}</p> : null}
      </header>
      <DetailSection title={d.factsTitle ?? "この件について"}>
        <dl className="k-v2task-facts">
          {d.facts.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd>{f.v}</dd>
            </div>
          ))}
        </dl>
      </DetailSection>
      {d.body ? (
        <DetailSection title={d.bodyTitle ?? "送る文面"}>
          <div className="k-v2task-paper">
            <Prose>{d.body}</Prose>
          </div>
        </DetailSection>
      ) : null}
      {d.aiNote ? <AiBox name={`${aiName}の確認メモ`}>{d.aiNote}</AiBox> : null}
      {d.sub ? (
        <DetailSection title={d.sub.title} acts={<Acts acts={d.sub.acts} size="sm" />}>
          <TaskRows label={d.sub.title} rows={d.sub.rows} />
        </DetailSection>
      ) : null}
      <DetailSection title="この件の動き" acts={d.now ? <Badge tone="progress">{`いま：${d.now}`}</Badge> : null}>
        <Lanes label="この件の動き" log={d.log} />
      </DetailSection>
      <div className="k-v2task-dacts">
        <Acts acts={d.acts} />
      </div>
    </article>
  );
}

/** 三画面の箱：左に一覧（頭は動かない）・中央に選んだ 1 件。広い幅は列ごとに別々にスクロールする（頁の根に PageBody fixed）。
 *  1023 以下は mview の側だけを出す（一覧 → 行を押すと中身 → 「一覧へ」で戻る）。mview が無ければ縦に積む */
export function Panes({
  label,
  head,
  list,
  detail,
  mview,
  back,
}: {
  label: string;
  /** 一覧の上の、動かない段 */
  head?: ReactNode;
  list: ReactNode;
  detail: ReactNode;
  mview?: "list" | "detail";
  /** 狭い幅で中身から一覧へ戻る先 */
  back?: string;
}) {
  return (
    <div className="k-v2task-panes" data-mview={mview}>
      <div className="k-v2task-pane" data-pane="list" role="group" aria-label={`${label}の一覧`}>
        {head ? <div className="k-v2task-pane-head">{head}</div> : null}
        <div className="k-v2task-pane-scroll" tabIndex={0}>
          {list}
        </div>
      </div>
      <div className="k-v2task-pane" data-pane="detail" role="group" aria-label="選んだ 1 件">
        <div className="k-v2task-pane-scroll" tabIndex={0}>
          {back ? (
            <span className="k-v2task-back">
              <ChevronLeft aria-hidden="true" size={16} />
              <TextLink href={back}>一覧へ</TextLink>
            </span>
          ) : null}
          {detail}
        </div>
      </div>
    </div>
  );
}
