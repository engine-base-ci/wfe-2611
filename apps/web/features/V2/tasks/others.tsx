"use client";
// タスク /tasks の、一覧のほかの見え方（K-2001）：詰まっている・引き継げる仕事・行き先のないタスク・担当者の見え方・昨日の会話をまとめた・
//   まだ 1 件も無い・はじめの設定の前・見られない。見た目だけ（口を呼ばない）。仮の値は sample.ts・sample-day.ts
import { ListTodo, Sunrise } from "lucide-react";
import { Badge, Button, Checkbox, Empty, NoAccess } from "@/components/k";
import { PageBody, PageHeader, Section, Table, TextLink } from "@/components/k";
import { type Column } from "@/components/k";
import { Card, Item, List, Note, Stack } from "@/features/V2/parts";
import { TITLE_ID, TasksNav, type TasksNavData } from "./nav";
import { Acts, AiBox, TaskRows } from "./rows";
import { type ActData, type AiSayData } from "./rows";
import { type TagData, type TaskRowData } from "./rows";
import "./tasks.css";

// ---- 詰まっている ----

export interface BlockedRowData {
  id: string;
  title: string;
  owner: string;
  reason: TagData;
  detail: string;
  since: string;
  acts: readonly ActData[];
}
export interface TasksBlockedViewProps {
  aiName: string;
  nav: TasksNavData;
  rows: readonly BlockedRowData[];
  ai: AiSayData;
}

/** 詰まっている：理由と、理由ごとの一手 */
export function TasksBlockedView(p: TasksBlockedViewProps) {
  const columns: Column<BlockedRowData>[] = [
    {
      key: "title",
      header: "やること",
      cell: (r) => (
        <Stack gap="sm">
          <span>{r.title}</span>
          <span className="k-v2task-meta">{r.owner}</span>
        </Stack>
      ),
    },
    {
      key: "reason",
      header: "理由",
      cell: (r) => (
        <Stack gap="sm">
          <Badge tone={r.reason.tone}>{r.reason.label}</Badge>
          <span className="k-v2task-meta">{r.detail}</span>
        </Stack>
      ),
    },
    { key: "since", header: "いつから", cell: (r) => r.since },
    { key: "acts", header: "一手", cell: (r) => <Acts acts={r.acts} size="sm" /> },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" sub="詰まっている物には必ず理由が付き、理由ごとに次の一手が出ます" />
      <Stack>
        <TasksNav nav={p.nav} />
        <Section title="詰まっている">
          <Table caption="詰まっているタスク" columns={columns} rows={[...p.rows]} rowKey={(r) => r.id} />
        </Section>
        <AiBox name={p.aiName} acts={p.ai.acts}>
          {p.ai.text}
        </AiBox>
      </Stack>
    </PageBody>
  );
}

// ---- 引き継げる仕事・行き先のないタスク（同じ形の並び） ----

export interface TasksQueueViewProps {
  aiName: string;
  nav: TasksNavData;
  title: string;
  sub: string;
  rows: readonly TaskRowData[];
  note: string;
  ai: AiSayData;
}

/** 行の並びと、自分のAIの案（引き継げる仕事・行き先のないタスク） */
export function TasksQueueView(p: TasksQueueViewProps) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" sub={p.sub} />
      <Stack>
        <TasksNav nav={p.nav} />
        <Section title={p.title}>
          <TaskRows label={p.title} rows={p.rows} />
          <Note>{p.note}</Note>
        </Section>
        <AiBox name={p.aiName} acts={p.ai.acts}>
          {p.ai.text}
        </AiBox>
      </Stack>
    </PageBody>
  );
}

// ---- 担当者（配られた分だけ）・まだ 1 件も無い・見られない ----

export interface MemberTaskData {
  id: string;
  title: string;
  nextMove: string;
  due: string;
  estimate: string;
  done?: boolean;
}
export interface TasksMemberViewProps {
  aiName: string;
  who: string;
  rows: readonly MemberTaskData[];
  note: string;
  ai: AiSayData;
}

/** 担当者の見え方：配られた分だけ（会社の数字は出ない） */
export function TasksMemberView(p: TasksMemberViewProps) {
  const columns: Column<MemberTaskData>[] = [
    {
      key: "title",
      header: "タスク",
      cell: (r) => (
        <Checkbox defaultChecked={r.done ?? false} aria-label={`${r.title} を終わりにする`}>
          {r.title}
        </Checkbox>
      ),
    },
    { key: "next", header: "次の一手", cell: (r) => r.nextMove },
    { key: "due", header: "期限", cell: (r) => r.due },
    { key: "estimate", header: "見込み", cell: (r) => r.estimate, num: true },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" sub={p.who} actions={<Badge>配られた分だけ</Badge>} />
      <Stack>
        <Section title="あなたのタスク">
          <Table caption="あなたのタスク" columns={columns} rows={[...p.rows]} rowKey={(r) => r.id} />
          <Note>{p.note}</Note>
        </Section>
        <AiBox name={p.aiName} acts={p.ai.acts}>
          {p.ai.text}
        </AiBox>
      </Stack>
    </PageBody>
  );
}

/** まだ 1 件も無い（本番のデータが入る前） */
export function TasksEmptyView({ body }: { body: string }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" />
      <Empty
        title="まだタスクがありません"
        icon={<ListTodo aria-hidden="true" size={24} />}
        action={<Button>足す</Button>}
      >
        {body}
      </Empty>
    </PageBody>
  );
}

/** 見られない役（閲覧のみ）で開いた時 */
export function TasksNoAccessView() {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" />
      <NoAccess acts={["/my-progress"]} />
    </PageBody>
  );
}

/** はじめの設定が終わる前（AI もデータもまだ無い） */
export function TasksSetupView({ body }: { body: string }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" />
      <Empty
        title="まだはじめの設定が終わっていません"
        icon={<Sunrise aria-hidden="true" size={24} />}
        action={<TextLink href="/setup/bridge">はじめの設定へ</TextLink>}
      >
        {body}
      </Empty>
    </PageBody>
  );
}

// ---- 昨日の会話をまとめた ----

export interface TalkDigestRowData {
  id: string;
  title: string;
  note: string;
  acts: readonly ActData[];
}
export interface DigestGroupData {
  key: string;
  title: string;
  items: readonly TalkDigestRowData[];
}
export interface TasksDigestViewProps {
  /** まとめた範囲（いつからいつ・会話の数・まとめた時刻） */
  range: string;
  groups: readonly DigestGroupData[];
}

/** 昨日の会話から覚えたこと：覚えた・まとめた・上に上げる候補・捨てた・上で変わったこと。その場で直す・戻す・拾い直す */
export function TasksDigestView(p: TasksDigestViewProps) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="タスク"
        sub="昨日の会話から覚えたことを確かめます"
        actions={<TextLink href="/tasks">タスクの一覧へ戻る</TextLink>}
      />
      <Section title="昨日の会話から覚えたこと">
        <Note>{p.range}</Note>
        <Stack>
          {p.groups.map((g) => (
            <Card
              key={g.key}
              title={
                <>
                  {g.title} <Badge>{g.items.length}</Badge>
                </>
              }
            >
              <List label={g.title}>
                {g.items.map((i) => (
                  <Item key={i.id} title={i.title} note={i.note} side={<Acts acts={i.acts} size="sm" />} />
                ))}
              </List>
            </Card>
          ))}
        </Stack>
      </Section>
    </PageBody>
  );
}
