"use client";
// ワークスペースを消す /settings/close の見た目だけの部品（K-2005）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   元の下絵 06_mockup/v1/v1-account-close.html：依存の確認 → 休止 → 退会 → 退会した。今の決め（14 日は取り消せる・手続き中もいつもどおり使える）に合わせた
//   消す手続き中の帯は、本体の設定（features/F10/ws/settings.tsx）と同じ部品 Band・同じ字
//   「何が起きるか」はチケットの一覧と同じ表（ListTable）：どうなるか（消える・止まる・移る・残る）で絞り込み・名前で検索。「このあと起きること」は数行なので検索なし
import { Ban, Check, FileText, Pause, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Band, BandLine, Button, Callout, Checkbox, NoAccess } from "@/components/k";
import { PageBody, PageHeader, Row, Section, TextField } from "@/components/k";
import type { BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { DeleteWsDialog } from "@/features/F10/ws/delete-dialog";
import { Card, Note, Split, Stack, Text } from "@/features/V2/parts";
import "./account-close.css";

export type Fate = "delete" | "keep" | "move" | "stop";

/** 「何が起きるか」の表の 1 行 */
export interface FateRow {
  name: string;
  fate: Fate;
  detail: string;
}
export interface FateGroup {
  key: string;
  title: string;
  rows: readonly FateRow[];
}

/** 消す前に済ませることの 1 つ */
export interface Prereq {
  key: string;
  title: string;
  detail: string;
  done: boolean;
}

/** 消す手続きのあとの 1 段 */
export interface TimelineRow {
  when: string;
  what: string;
}

export type CloseMode = "check" | "pause" | "close" | "closing";

export interface AccountCloseViewProps {
  mode: CloseMode;
  /** ワークスペースの名前（名前を打って確かめる） */
  workspace: string;
  /** 取り消せる日数 */
  graceDays: number;
  aiName: string;
  /** 消すと何が起きるか */
  groups: readonly FateGroup[];
  /** 休止すると何が起きるか */
  pauseGroups: readonly FateGroup[];
  prereqs: readonly Prereq[];
  aiNote: string;
  /** 「先に持ち出す」を出すか（持ち出しを作らない決めのままなら出さない） */
  exportFirst: boolean;
  /** 手続きを始めるとすぐ起きること */
  atOnce: readonly string[];
  /** 取り消せる日数を過ぎると消えるもの */
  afterGrace: readonly string[];
  /** 残るもの */
  kept: readonly string[];
  timeline: readonly TimelineRow[];
  /** 名前の欄に打った字 */
  typed: string;
  /** 名前を打つ確かめを、本体の設定と同じ小窓（features/F10/ws/delete-dialog.tsx）で出す */
  confirmInDialog?: boolean;
  /** 消す手続き中（mode が closing のとき） */
  closing?: { daysLeft: number; by: string; at: string; deleteOn: string };
  /** AI が止まっているときの知らせ */
  stopped?: string;
  /** 見る権限が無い役 */
  denied?: boolean;
}

const CLOSE_TITLE = "v2-account-close-title";
const TITLE = "ワークスペースを消す";
const FATE: Record<Fate, { label: string; tone: BadgeTone }> = {
  delete: { label: "消える", tone: "danger" },
  keep: { label: "残る", tone: "success" },
  move: { label: "移る・戻る", tone: "warning" },
  stop: { label: "止まる", tone: "neutral" },
};
const FATES: readonly Fate[] = ["delete", "stop", "move", "keep"];

const TIMELINE_COLUMNS: ListColumn<TimelineRow>[] = [
  { key: "when", header: "日", cell: (r) => r.when },
  { key: "what", header: "起きること", cell: (r) => r.what, wrap: true },
];

/** ボタンの形のリンク（行き先が別の画面 /export のとき。形は components/k/states.tsx のリンクと同じ） */
function ExportLink({ variant, children }: { variant: "primary" | "outlined"; children: ReactNode }) {
  return (
    <a className="k-btn" data-variant={variant} data-size="md" href="/export">
      {children}
    </a>
  );
}

/** 「何が起きるか」の表の 1 行（まとまりの名前つき） */
interface FateLine extends FateRow {
  key: string;
  group: string;
}
const FATE_COLUMNS: ListColumn<FateLine>[] = [
  { key: "group", header: "まとまり", cell: (r) => r.group },
  { key: "name", header: "何が", cell: (r) => r.name },
  { key: "fate", header: "どうなる", cell: (r) => <Badge tone={FATE[r.fate].tone}>{FATE[r.fate].label}</Badge> },
  { key: "detail", header: "詳しく", cell: (r) => r.detail, wrap: true },
];

/** 「何が起きるか」：どうなるか（数つき）で絞り込み・名前で探せる表 */
function FateTable({ label, groups }: { label: string; groups: readonly FateGroup[] }) {
  const rows: readonly FateLine[] = groups.flatMap((g) =>
    g.rows.map((r) => ({ ...r, key: `${g.key}-${r.name}`, group: g.title })),
  );
  return (
    <ListTable
      label={label}
      columns={FATE_COLUMNS}
      rows={rows}
      rowKey={(r) => r.key}
      groups={[
        {
          label: "どうなる",
          options: FATES.filter((f) => rows.some((r) => r.fate === f)).map((f) => ({ value: f, label: FATE[f].label })),
          of: (r) => r.fate,
        },
      ]}
      search={{ label: "名前で探す", text: (r) => `${r.group} ${r.name} ${r.detail}` }}
    />
  );
}

function Lines({ title, icon, items }: { title: string; icon: ReactNode; items: readonly string[] }) {
  return (
    <Stack gap="sm">
      <p className="k-v2cls-sub">{title}</p>
      <ul className="k-v2cls-lines">
        {items.map((x) => (
          <li key={x}>
            {icon}
            <span>{x}</span>
          </li>
        ))}
      </ul>
    </Stack>
  );
}

/** 依存の確認：消すと何が起きるか・消す前に済ませること */
function CheckBody(p: AccountCloseViewProps) {
  return (
    <>
      <Section title="消すと何が起きるか">
        <FateTable label="消すと何が起きるか" groups={p.groups} />
      </Section>
      <Section title="消す前に済ませること">
        <Split
          main={
            p.prereqs.length > 0 ? (
              <Card label="消す前に済ませること">
                <Note>{`${p.aiName}が確かめました`}</Note>
                {p.prereqs.map((q) => (
                  <Checkbox key={q.key} name={`prereq-${q.key}`} defaultChecked={q.done} description={q.detail}>
                    {q.title}
                  </Checkbox>
                ))}
              </Card>
            ) : (
              <Card label="消す前に済ませること">
                <Text>先に済ませることはありません。</Text>
              </Card>
            )
          }
          side={
            <Card
              title={p.aiName}
              tone="ai"
              acts={
                <>
                  <Button variant="outlined" icon={<Pause size={16} />}>
                    休止にする
                  </Button>
                  {p.exportFirst ? <ExportLink variant="outlined">もう一度書き出す</ExportLink> : null}
                </>
              }
            >
              <Text>{p.aiNote}</Text>
            </Card>
          }
        />
      </Section>
    </>
  );
}

/** 休止する（消さない） */
function PauseBody(p: AccountCloseViewProps) {
  return (
    <Section title="休止する（消さない）">
      <Stack>
        <Row>
          <Badge tone="success">料金なし</Badge>
        </Row>
        <Text>
          使わない期間があるだけなら、休止にできます。AI社員と自動の仕事だけが止まり、データと設定は全部残ります。
        </Text>
        <FateTable label="休止すると何が起きるか" groups={p.pauseGroups} />
        <Row>
          <Button icon={<Pause size={16} />}>休止する</Button>
          <Button variant="ghost">やめる</Button>
        </Row>
        <Note>再開は、ログインして「再開する」を押すだけです。運営には休止として見えます。</Note>
      </Stack>
    </Section>
  );
}

/** 消す手続き：起きること・残るもの・名前を打って確かめる */
function CloseBody(p: AccountCloseViewProps) {
  const matched = p.typed === p.workspace;
  return (
    <Section label="消す手続きをする">
      <Split
        main={
          <Card title="消す手続きをする" acts={<Badge tone="danger">{`${p.graceDays} 日を過ぎると戻せません`}</Badge>}>
            <Lines title="手続きを始めるとすぐ" icon={<Check size={16} aria-hidden="true" />} items={p.atOnce} />
            <Lines
              title={`${p.graceDays} 日を過ぎると`}
              icon={<Trash2 size={16} aria-hidden="true" />}
              items={p.afterGrace}
            />
            <Lines title="残るもの" icon={<FileText size={16} aria-hidden="true" />} items={p.kept} />
            {p.confirmInDialog ? null : (
              <TextField
                label="確かめのため、ワークスペースの名前を打ってください"
                name="workspace-name"
                placeholder={p.workspace}
                defaultValue={p.typed}
                description={matched ? "名前が合いました" : "名前が合うと押せる"}
              />
            )}
            <Row>
              <Button variant="danger" disabled={!matched && !p.confirmInDialog} icon={<Trash2 size={16} />}>
                {p.confirmInDialog ? "消す手続きをする" : "本人確認して消す手続きをする"}
              </Button>
              <Button variant="outlined">休止にする</Button>
              <Button variant="ghost">やめる</Button>
            </Row>
          </Card>
        }
        side={
          <Card title={`消す手続きのあとの ${p.graceDays} 日`}>
            <ListTable label="消す手続きのあと" columns={TIMELINE_COLUMNS} rows={p.timeline} rowKey={(r) => r.when} />
            <Callout tone="warn">
              先に「消す前に済ませること」を見て、承認待ち・自動の仕事・メンバーへの連絡を済ませてください。
            </Callout>
          </Card>
        }
      />
      {p.confirmInDialog ? <DeleteWsDialog name={p.workspace} typed={p.typed} /> : null}
    </Section>
  );
}

/** 消す手続き中：帯（本体の設定と同じ部品・同じ字）と、このあとの流れ */
function ClosingBody(p: AccountCloseViewProps) {
  const c = p.closing;
  if (!c) return null;
  return (
    <>
      <Band
        tone="danger"
        title={`このワークスペースは、消す手続き中です（あと ${c.daysLeft} 日）`}
        sub="いまのうちは取り消せます。そのあと、データと設定がすべて消えます"
        acts={<Button variant="outlined">本人確認して取り消す</Button>}
      >
        <BandLine>{`${c.by} が ${c.at} に始めました ・ ${c.deleteOn} に完全に消えます`}</BandLine>
      </Band>
      <Section title="このあと起きること">
        <Stack>
          <Text>{`手続きのあいだも、全員いつもどおり使えます。メンバー全員に知らせが届き、どの画面にも「あと ${c.daysLeft} 日で消えます」と出ます。`}</Text>
          <ListTable label="このあと起きること" columns={TIMELINE_COLUMNS} rows={p.timeline} rowKey={(r) => r.when} />
        </Stack>
      </Section>
    </>
  );
}

function headerActs(p: AccountCloseViewProps): ReactNode {
  if (p.mode !== "check") return null;
  return (
    <>
      {p.exportFirst ? <ExportLink variant="primary">先に持ち出す</ExportLink> : null}
      <Button variant="outlined" icon={<Ban size={16} />}>
        消す手続きへ進む
      </Button>
    </>
  );
}

const SUB: Record<CloseMode, string> = {
  check: "消す前に、何が消えて何が残るかを確かめます",
  pause: "消さずに、止めておくこともできます",
  close: "名前を打って確かめてから、消す手続きを始めます",
  closing: "消す手続きを始めました",
};

export function AccountCloseView(p: AccountCloseViewProps) {
  if (p.denied)
    return (
      <PageBody labelledBy={CLOSE_TITLE}>
        <PageHeader id={CLOSE_TITLE} title={TITLE} />
        <NoAccess />
      </PageBody>
    );
  const acts = headerActs(p);
  return (
    <PageBody labelledBy={CLOSE_TITLE}>
      <PageHeader
        id={CLOSE_TITLE}
        title={TITLE}
        sub={`${SUB[p.mode]}。手続きから ${p.graceDays} 日は取り消せます`}
        {...(acts ? { actions: acts } : {})}
      />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          {p.stopped}
        </Callout>
      ) : null}
      {p.mode === "check" ? <CheckBody {...p} /> : null}
      {p.mode === "pause" ? <PauseBody {...p} /> : null}
      {p.mode === "close" ? <CloseBody {...p} /> : null}
      {p.mode === "closing" ? <ClosingBody {...p} /> : null}
    </PageBody>
  );
}
