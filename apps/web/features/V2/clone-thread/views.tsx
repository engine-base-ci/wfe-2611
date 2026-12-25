"use client";
// 自分のAIとAI社員のやりとり（/ai/thread）の見た目だけの部品（K-2006）。入力は props だけ。仮の値は sample.ts
//   会話の並びと書く欄は、本体の会話の部品（features/F5/room/talk の Thread・ChatComposer）をそのまま使う（共通の部品）
import { Bot, Repeat } from "lucide-react";
import { Badge, Button, Callout, Empty, Row, TextLink, type BadgeTone } from "@/components/k";
import { PageBody, PageHeader, Table, Tabs, type Column } from "@/components/k";
import { ChatComposer, Thread, type Entry } from "@/features/F5/room/talk";
import { Card, Item, KV, List, Note, Split, Stack, Text } from "@/features/V2/parts";

interface Mark {
  label: string;
  tone: BadgeTone;
}
export type ThreadLine =
  /** side：me＝見ている本人（右）・ai＝自分のAI と AI社員（左）。who は吹き出しの頭に出す名前（「高本AI → 経理社員」） */
  | { kind: "msg"; id: string; side: "me" | "ai"; who: string; time: string; text: string }
  | { kind: "sys"; text: string }
  | { kind: "day"; label: string };

export interface CloneThreadViewProps {
  title: string;
  sub: string;
  badge?: Mark;
  lines: readonly ThreadLine[];
  /** 自分のAI が人に聞いているときの答えの選択肢 */
  choices?: readonly string[];
  /** 書く欄の名前（「高本AI に伝える」） */
  composerLabel: string;
  composerPlaceholder: string;
  sideTitle: string;
  facts?: readonly { k: string; v: string }[];
  /** 自分のAI が覚えたこと */
  learned?: { who: string; text: string };
  timeline?: readonly { time: string; text: string }[];
  sideNote?: string;
  link?: { href: string; label: string };
  stopped?: { repairHref: string };
}

const toEntry = (l: ThreadLine): Entry =>
  l.kind === "msg"
    ? {
        kind: "msg",
        msg: {
          id: l.id,
          who: l.side,
          time: l.time,
          body: (
            <>
              <strong>{l.who}</strong>
              <br />
              {l.text}
            </>
          ),
        },
      }
    : l;

function Stopped({ href }: { href: string }) {
  return (
    <Callout tone="warn" title="AI は止まっています">
      やりとりは読めますが、差し戻しと直しは進みません。止まった理由と直し方は{" "}
      <TextLink href={href}>止まっているものを直す</TextLink> にあります。
    </Callout>
  );
}

export function CloneThreadView(p: CloneThreadViewProps) {
  return (
    <PageBody labelledBy="clone-thread-title">
      <PageHeader
        id="clone-thread-title"
        title={p.title}
        sub={
          <>
            {p.badge ? <Badge tone={p.badge.tone}>{p.badge.label}</Badge> : null} {p.sub}
          </>
        }
        actions={<TextLink href="/ai/thread">差し戻し中の一覧</TextLink>}
      />
      {p.stopped ? <Stopped href={p.stopped.repairHref} /> : null}
      <Split
        main={
          <Card label="やりとり">
            <Thread entries={p.lines.map(toEntry)} />
            {p.choices ? (
              <Row>
                {p.choices.map((c) => (
                  <Button key={c} variant="outlined">
                    {c}
                  </Button>
                ))}
              </Row>
            ) : null}
            <ChatComposer label={p.composerLabel} placeholder={p.composerPlaceholder} />
          </Card>
        }
        side={
          <>
            <Card title={p.sideTitle}>
              {p.facts ? <KV items={p.facts} /> : null}
              {p.timeline ? (
                <List label={p.sideTitle}>
                  {p.timeline.map((t) => (
                    <Item key={`${t.time}${t.text}`} lead={t.time} title={t.text} />
                  ))}
                </List>
              ) : null}
              {p.sideNote ? <Note>{p.sideNote}</Note> : null}
              {p.link ? (
                <Row>
                  <TextLink href={p.link.href}>{p.link.label}</TextLink>
                </Row>
              ) : null}
            </Card>
            {p.learned ? (
              <Card tone="ai" title={`${p.learned.who}が覚えたこと`}>
                <Text>{p.learned.text}</Text>
              </Card>
            ) : null}
          </>
        }
      />
    </PageBody>
  );
}

export interface ThreadRow {
  id: string;
  staff: string;
  work: string;
  count: number;
  now: Mark;
  /** 履歴の行だけ：終わった日 */
  done?: string;
}
export interface CloneThreadListViewProps {
  cloneName: string;
  open: readonly ThreadRow[];
  history: readonly ThreadRow[];
  historyTotal: number;
  stopped?: { repairHref: string };
}

export function CloneThreadListView(p: CloneThreadListViewProps) {
  const cols = (history: boolean): Column<ThreadRow>[] => [
    {
      key: "staff",
      header: "AI社員",
      cell: (r) => (
        <>
          <Bot size={16} aria-hidden="true" /> {r.staff}
        </>
      ),
    },
    { key: "work", header: "仕事", cell: (r) => <TextLink href={`/ai/thread?id=${r.id}`}>{r.work}</TextLink> },
    { key: "count", header: "差し戻し", num: true, cell: (r) => `${r.count} 回` },
    history
      ? { key: "done", header: "終わった日", cell: (r) => r.done ?? "" }
      : { key: "now", header: "今", cell: (r) => <Badge tone={r.now.tone}>{r.now.label}</Badge> },
  ];
  return (
    <PageBody labelledBy="clone-thread-title">
      <PageHeader
        id="clone-thread-title"
        title="自分のAIとAI社員のやりとり"
        sub={`${p.cloneName}がAI社員に返しているものと、直させたことを追います`}
      />
      {p.stopped ? <Stopped href={p.stopped.repairHref} /> : null}
      <Tabs
        label="やりとりの絞り込み"
        items={[
          {
            value: "open",
            label: `差し戻し中 ${p.open.length}`,
            panel:
              p.open.length === 0 ? (
                <Empty title="差し戻し中のものはありません" icon={<Repeat size={24} />}>
                  {p.cloneName}がAI社員に差し戻すと、ここに並びます。何を直させたかは 1 件ずつ開いて追えます。
                </Empty>
              ) : (
                <Table caption="差し戻し中" columns={cols(false)} rows={[...p.open]} rowKey={(r) => r.id} />
              ),
          },
          {
            value: "history",
            label: `やりとりの履歴 ${p.historyTotal}`,
            panel:
              p.history.length === 0 ? (
                <Empty title="やりとりの履歴はまだありません" />
              ) : (
                <Stack>
                  <Table caption="やりとりの履歴" columns={cols(true)} rows={[...p.history]} rowKey={(r) => r.id} />
                  <Note>
                    {p.historyTotal} 件のうち新しい {p.history.length} 件を出しています。
                  </Note>
                </Stack>
              ),
          },
        ]}
      />
    </PageBody>
  );
}
