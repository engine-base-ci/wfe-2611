"use client";
// 今日 /today の見た目だけの部品（K-2001）。入力は props だけ（口を呼ばない）。仮の値は sample.ts。
//   タスクの行・1 件の中身・自分のAIの箱は、タスクの画面の部品をそのまま使う（features/V2/tasks/views.tsx）
import { Sunrise } from "lucide-react";
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, Row, Section, Table, TextLink } from "@/components/k";
import { type Column } from "@/components/k";
import { Bar, Card, Grid, Item, List, Note, Split, Stack, Stat, Text } from "@/features/V2/parts";
import { Acts, AiBox, TaskDetail, TaskGroups } from "@/features/V2/tasks/views";
import { TaskRows, type ActData } from "@/features/V2/tasks/views";
import { type TaskDetailData } from "@/features/V2/tasks/views";
import { type TaskGroupData } from "@/features/V2/tasks/views";
import { type TaskRowData } from "@/features/V2/tasks/views";

const TITLE_ID = "today-title";

/** 自分のAIからの申し送り（朝の 1 通） */
export interface HandoverNoteData {
  at: string;
  text: string;
  links: readonly { label: string; href: string }[];
}
/** 昨日の会話をまとめる前の知らせ */
export interface DigestWaitData {
  text: string;
}
export interface TodayViewProps {
  date: string;
  aiName: string;
  /** day＝今日を確定した後／morning＝朝に候補から決める／evening＝夕方に残りを整理する */
  mode: "day" | "morning" | "evening";
  handover: HandoverNoteData;
  digest?: DigestWaitData;
  /** 確定した時刻と件数（day の時） */
  plan?: string;
  /** 見込みと使える時間（morning の時） */
  capacity?: { stats: readonly { label: string; value: string }[]; note: string; ai: string };
  /** 夕方のまとめ（evening の時） */
  summary?: string;
  groups: readonly TaskGroupData[];
  detail: TaskDetailData;
  /** 夕方に出る整理の予告（day の時） */
  evening?: { at: string; text: string };
}

function Handover({ aiName, h }: { aiName: string; h: HandoverNoteData }) {
  return (
    <AiBox name={aiName} kicker={`申し送り · ${h.at}`}>
      {h.text}{" "}
      {h.links.map((l) => (
        <TextLink key={l.href} href={l.href}>
          {l.label}
        </TextLink>
      ))}
    </AiBox>
  );
}

function DigestWait({ d }: { d: DigestWaitData }) {
  return (
    <Card tone="quiet" title="昨日の会話をまとめる" acts={<Button variant="outlined">まとめる</Button>}>
      <Note>{d.text}</Note>
    </Card>
  );
}

function headActions(mode: TodayViewProps["mode"], aiName: string) {
  if (mode === "morning") return <Button>今日を確定する</Button>;
  if (mode === "evening")
    return (
      <>
        <Button variant="outlined">1 件ずつ</Button>
        <Button>{`${aiName}の案どおりに整理する`}</Button>
      </>
    );
  return <Button variant="outlined">足す</Button>;
}

/** 今日：朝に候補から決める → 日中に片づける → 夕方に残りを整理する */
export function TodayView(p: TodayViewProps) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="今日" sub={p.date} actions={headActions(p.mode, p.aiName)} />
      <Stack>
        {p.digest ? <DigestWait d={p.digest} /> : null}
        <Handover aiName={p.aiName} h={p.handover} />
        {p.plan ? (
          <Bar
            left={
              <>
                <Note>{p.plan}</Note>
                <Button variant="ghost" size="sm">
                  直す
                </Button>
              </>
            }
            right={<TextLink href="/tasks?view=calendar">時間の割り振りはタスクで</TextLink>}
          />
        ) : null}
        {p.capacity ? (
          <Card label="見込みと使える時間">
            <Grid cols={3}>
              {p.capacity.stats.map((s) => (
                <Stat key={s.label} label={s.label} value={s.value} />
              ))}
            </Grid>
            <Note>{p.capacity.note}</Note>
            <Row>
              <Text>{p.capacity.ai}</Text>
              <Button variant="ghost" size="sm">
                SOICO も今日に入れる
              </Button>
            </Row>
          </Card>
        ) : null}
        {p.summary ? <Callout title="今日のまとめ">{p.summary}</Callout> : null}
        <Split
          main={
            <>
              <TaskGroups groups={p.groups} />
              {p.evening ? (
                <Card
                  title={`夕方 ${p.evening.at}`}
                  acts={
                    <Button variant="ghost" size="sm">
                      今すぐ整理する
                    </Button>
                  }
                >
                  <Note>{p.evening.text}</Note>
                </Card>
              ) : null}
            </>
          }
          side={<TaskDetail aiName={p.aiName} d={p.detail} />}
        />
      </Stack>
    </PageBody>
  );
}

// ---- 昨日の会話をまとめた ----

export interface EveningItemData {
  id: string;
  title: string;
  note: string;
  acts: readonly ActData[];
}
export interface DigestGroupData {
  key: string;
  title: string;
  items: readonly EveningItemData[];
}
export interface TodayDigestViewProps {
  date: string;
  /** まとめた範囲（いつからいつ・会話の数・まとめた時刻） */
  range: string;
  groups: readonly DigestGroupData[];
}

/** 昨日の会話から覚えたこと：覚えた・まとめた・上に上げる候補・捨てた・上で変わったこと。その場で直す・戻す・拾い直す */
export function TodayDigestView(p: TodayDigestViewProps) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="今日"
        sub={p.date}
        actions={<TextLink href="/today">今日の一覧へ戻る</TextLink>}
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

// ---- 担当者（配られた分だけ） ----

export interface MemberTodoData {
  id: string;
  title: string;
  deal: string;
  due: string;
}
export interface MemberWaitData {
  id: string;
  kind: string;
  title: string;
  wait: string;
}
export interface TodayMemberViewProps {
  date: string;
  aiName: string;
  handover: HandoverNoteData;
  digest: DigestWaitData;
  mine: { value: string; note: string };
  todos: readonly MemberTodoData[];
  waits: readonly MemberWaitData[];
}

/** 担当者の今日：配られた分と、自分宛ての承認待ち */
export function TodayMemberView(p: TodayMemberViewProps) {
  const todoCols: Column<MemberTodoData>[] = [
    { key: "title", header: "やること", cell: (r) => <TextLink href="/tasks">{r.title}</TextLink> },
    { key: "deal", header: "案件", cell: (r) => r.deal },
    { key: "due", header: "期限", cell: (r) => r.due },
  ];
  const waitCols: Column<MemberWaitData>[] = [
    { key: "kind", header: "種類", cell: (r) => r.kind },
    { key: "title", header: "内容", cell: (r) => r.title },
    { key: "wait", header: "待ち", cell: (r) => r.wait },
    { key: "open", header: "開く", cell: () => <TextLink href="/approvals">見る</TextLink> },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="今日" sub={p.date} actions={<Badge>配られた分だけ</Badge>} />
      <Stack>
        <DigestWait d={p.digest} />
        <Split
          main={<Handover aiName={p.aiName} h={p.handover} />}
          side={
            <Card label="自分の担当">
              <Stat label="自分の担当" value={p.mine.value} note={p.mine.note} />
              <TextLink href="/my-progress">自分の目標を見る</TextLink>
            </Card>
          }
        />
        <Section title="今日やること">
          <Table caption="今日やること" columns={todoCols} rows={[...p.todos]} rowKey={(r) => r.id} />
        </Section>
        <Section title={`承認待ち（${p.waits.length}）`}>
          <Table caption="承認待ち" columns={waitCols} rows={[...p.waits]} rowKey={(r) => r.id} />
        </Section>
      </Stack>
    </PageBody>
  );
}

// ---- 閲覧のみ・はじめの設定の前・自動実行が止まっている ----

/** 閲覧のみの人の今日：共有された案件の予定だけ */
export function TodayViewerView({ date, text }: { date: string; text: string }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="今日" sub={date} actions={<Badge>閲覧のみ</Badge>} />
      <Callout>
        {text} <TextLink href="/my-progress">共有された案件の進みを見る</TextLink>
      </Callout>
    </PageBody>
  );
}

/** はじめの設定が終わる前（AI もデータもまだ無い） */
export function TodaySetupView({ body }: { body: string }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="今日" />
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

export interface TodayStoppedViewProps {
  date: string;
  aiName: string;
  reason: string;
  repairHref: string;
  left: string;
  rows: readonly TaskRowData[];
}

/** 自動実行が止まっている：止まった理由と直す一手。自分の分はそのまま進められる */
export function TodayStoppedView(p: TodayStoppedViewProps) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="今日" sub={p.date} />
      <Stack>
        <Callout tone="warn" title="自動実行を止めています">
          {p.reason} <TextLink href={p.repairHref}>覚え直させる</TextLink>{" "}
          <Button variant="ghost" size="sm">
            このまま止めておく
          </Button>
        </Callout>
        <Section
          title={
            <>
              今日やること（自分の分） <Badge>{p.left}</Badge>
            </>
          }
        >
          <Note>AI が止まっていても、あなたのタスクはそのまま進められます。</Note>
          <TaskRows label="今日やること（自分の分）" rows={p.rows} />
        </Section>
      </Stack>
    </PageBody>
  );
}
