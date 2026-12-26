"use client";
// タスク /tasks の、一覧のほかの見え方（K-2001）：詰まっている・引き継げる仕事・行き先のないタスク・担当者の見え方・昨日の会話をまとめた・
//   まだ 1 件も無い・はじめの設定の前・見られない。見た目だけ（口を呼ばない）。仮の値は sample-more.ts・sample-day.ts。
//   詰まっている・引き継げる仕事・行き先のないタスク・担当者の見え方は、リストと同じ表（list.tsx の TaskTable）と同じ検索条件の帯（共通の ListBand・絞り方は filter.tsx）で出す
import { ListTodo, Plus, Sunrise } from "lucide-react";
import { Badge, Button, Empty, NoAccess } from "@/components/k";
import { PageBody, PageHeader, Section, TextLink } from "@/components/k";
import { Card, Item, List, Note, Stack } from "@/features/V2/parts";
import { ListBand } from "@/features/V2/list-table";
import { narrowRows, taskBand, useTaskFilter, type TaskPickData } from "./filter";
import { TaskTable } from "./list";
import { TITLE_ID, TasksNav, type TasksNavData } from "./nav";
import { Acts, AiBox } from "./rows";
import { type ActData, type AiSayData } from "./rows";
import { type TaskColData, type TaskRowData } from "./rows";
import "./tasks.css";

// ---- 詰まっている・引き継げる仕事・行き先のないタスク・担当者の見え方（どれもリストと同じ表＋絞り込みと検索の行） ----

export interface TasksQueueViewProps {
  aiName: string;
  /** 上の道しるべ（担当者の見え方では出さない） */
  nav?: TasksNavData;
  /** 見出しの下の 1 行（何をする所か） */
  sub: string;
  /** 誰の見え方か（担当者の見え方の「名前 · グループ · 見えない物」）。見出しの下の 1 行とは別の行に出す */
  who?: string;
  /** 見出しの右の札（担当者の見え方の「配られた分だけ」） */
  badge?: string;
  title: string;
  rows: readonly TaskRowData[];
  cols: readonly TaskColData[];
  /** 探す欄の字（何で探せるか） */
  search: string;
  picks?: readonly TaskPickData[];
  note?: string;
  ai: AiSayData;
}

/** 表（リストと同じ表）と、その上の絞り込みと検索の行・下に自分のAIの案 */
export function TasksQueueView(p: TasksQueueViewProps) {
  const f = useTaskFilter();
  const shown = narrowRows(p.rows, f.query, f.pick);
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="タスク"
        sub={p.sub}
        {...(p.badge ? { actions: <Badge>{p.badge}</Badge> } : {})}
      />
      <Stack>
        {p.nav ? <TasksNav nav={p.nav} /> : null}
        {p.who ? <Note>{p.who}</Note> : null}
        <div className="k-v2task-first">
          <Section title={p.title}>
            <ListBand searchLabel={p.search} band={taskBand(f, shown.length, p.rows.length, p.picks)} />
            <TaskTable
              label={p.title}
              rows={shown}
              cols={p.cols}
              empty={f.narrowed ? "条件に合うタスクはありません。" : "いまは 0 件です。"}
            />
            {p.note ? (
              <div className="k-v2task-foot">
                <Note>{p.note}</Note>
              </div>
            ) : null}
          </Section>
        </div>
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
        action={<Button icon={<Plus aria-hidden="true" size={16} />}>タスクを足す</Button>}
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
      <div className="k-v2task-first">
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
      </div>
    </PageBody>
  );
}
