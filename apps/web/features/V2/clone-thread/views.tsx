"use client";
// 自分のAIとAI社員のやりとり（/ai/thread）の見た目だけの部品（K-2006）。入力は props だけ。仮の値は sample.ts
//   三画面（features/V2/detail.tsx の Panes）：左にやりとりの一覧（表・絞り込みと検索つき）・右に選んだ 1 件（Detail）。
//   会話の並びと書く欄は、本体の会話の部品（features/F5/room/talk の Thread・ChatComposer）をそのまま使う（共通の部品）。
//   経緯はレーンの流れ図（Lanes）。人が答える時の押す物は下の端に残る
import { Bot, Repeat } from "lucide-react";
import { Badge, Button, Callout, Empty, Row, TextLink, type BadgeTone } from "@/components/k";
import { PageBody, PageHeader } from "@/components/k";
import { ChatComposer, Thread, type Entry } from "@/features/F5/room/talk";
import { RowLead, RowTitle, optionsOf } from "@/features/V2/ai-staff/rows";
import { ListTable, type ListColumn } from "@/features/V2/company-model/list-table";
import { type ListFilter, type ListSearch } from "@/features/V2/company-model/list-table";
import { Detail, DetailSection, Facts, Lanes, Panes, Paper, type StepData } from "@/features/V2/detail";
import { Card, Note, Text } from "@/features/V2/parts";

interface Mark {
  label: string;
  tone: BadgeTone;
}
export type ThreadLine =
  /** side：me＝見ている本人（右）・ai＝自分のAI と AI社員（左）。who は吹き出しの頭に出す名前（「高本AI → 経理社員」） */
  | { kind: "msg"; id: string; side: "me" | "ai"; who: string; time: string; text: string }
  | { kind: "sys"; text: string }
  | { kind: "day"; label: string };

/** 一覧の 1 行（やりとりの 1 件） */
export interface ThreadRow {
  id: string;
  staff: string;
  work: string;
  count: number;
  now: Mark;
  /** 終わった物だけ：終わった日 */
  done?: string;
}
/** 選んだ 1 件のやりとり */
export interface ThreadData {
  /** 一覧のどの行か */
  id: string;
  /** 何の件か（「経理社員・A 社 請求書の作成」） */
  title: string;
  badge?: Mark;
  /** 何をする所か（題名のすぐ下の 1 行） */
  ask: string;
  lines: readonly ThreadLine[];
  /** 自分のAI が人に聞いているときの答えの選択肢（下の端に残る） */
  choices?: readonly string[];
  /** 書く欄の名前（「高本AI に伝える」） */
  composerLabel: string;
  composerPlaceholder: string;
  facts?: readonly { k: string; v: string }[];
  /** 経緯（古い順） */
  log?: readonly StepData[];
  /** いま誰の番か */
  now?: string;
  /** 自分のAI が覚えたこと */
  learned?: { who: string; text: string };
  note?: string;
  link?: { href: string; label: string };
}
export interface CloneThreadViewProps {
  /** 画面の見出し（管理者・マネージャーは「自分のAIとAI社員のやりとり」・メンバーは「佐藤AI とのやりとり」） */
  title: string;
  sub: string;
  cloneName: string;
  rows: readonly ThreadRow[];
  /** 終わった物も入れた全部の数 */
  total: number;
  thread?: ThreadData;
  /** 1023 以下でどちらを出すか（一覧 → 行を押すと中身） */
  mview: "list" | "detail";
  /** 選んだ行を押して中身を開く先・中身から一覧へ戻る先（1023 以下） */
  openHref: string;
  backHref: string;
  stopped?: { repairHref: string };
}

const OPEN = "差し戻し中";
const DONE = "終わり";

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

const SEARCH: ListSearch<ThreadRow> = {
  label: "仕事・AI社員で探す",
  text: (r) => `${r.work} ${r.staff} ${r.now.label}`,
};
const FILTER: ListFilter<ThreadRow> = {
  label: "進み",
  options: optionsOf([OPEN, DONE]),
  of: (r) => (r.done ? DONE : OPEN),
};

/** 左の一覧：やりとりの表（差し戻し中と終わった物を札で絞る） */
function ThreadList({ p }: { p: CloneThreadViewProps }) {
  const picked = p.thread?.id;
  const cols: readonly ListColumn<ThreadRow>[] = [
    {
      key: "work",
      header: "仕事",
      cell: (r) => <RowTitle href={r.id === picked ? p.openHref : `/ai/thread?id=${r.id}`}>{r.work}</RowTitle>,
    },
    {
      key: "staff",
      header: "AI社員",
      cell: (r) => <RowLead icon={<Bot size={16} aria-hidden="true" />}>{r.staff}</RowLead>,
    },
    { key: "now", header: "今", cell: (r) => <Badge tone={r.now.tone}>{r.now.label}</Badge> },
    { key: "count", header: "差し戻し", num: true, cell: (r) => `${r.count} 回` },
    { key: "done", header: "終わった日", cell: (r) => r.done ?? "—" },
  ];
  if (p.rows.length === 0)
    return (
      <div className="k-v2d-pane-top">
        <Empty title="差し戻し中のものはありません" icon={<Repeat size={24} />}>
          {p.cloneName}がAI社員に差し戻すと、ここに並びます。何を直させたかは 1 件ずつ開いて追えます。
        </Empty>
      </div>
    );
  return (
    <div className="k-v2d-pane-top k-v2air-wide">
      <ListTable
        label="やりとり"
        columns={cols}
        rows={p.rows}
        rowKey={(r) => r.id}
        filter={FILTER}
        search={SEARCH}
        {...(picked ? { openKey: picked } : {})}
      />
      <Note>{`${p.total} 件のうち新しい ${p.rows.length} 件を出しています。`}</Note>
    </div>
  );
}

/** 右：選んだ 1 件。何の件か → 何をする所か → この件について → やりとり → 経緯 → 覚えたこと。答えの選択肢は下の端 */
function ThreadDetail({ t }: { t: ThreadData }) {
  const acts = t.choices ? (
    <Row>
      {t.choices.map((c) => (
        <Button key={c} variant="outlined">
          {c}
        </Button>
      ))}
    </Row>
  ) : t.link ? (
    <TextLink href={t.link.href}>{t.link.label}</TextLink>
  ) : null;
  return (
    <Detail tags={t.badge ? [t.badge] : []} title={t.title} ask={t.ask} acts={acts}>
      {t.facts ? (
        <DetailSection title="この件について">
          <Facts items={t.facts} />
        </DetailSection>
      ) : null}
      <DetailSection title="やりとり">
        <Paper>
          <Thread entries={t.lines.map(toEntry)} />
        </Paper>
        <ChatComposer label={t.composerLabel} placeholder={t.composerPlaceholder} />
      </DetailSection>
      {t.log ? (
        <DetailSection title="経緯" acts={t.now ? <Badge tone="progress">{`いま：${t.now}`}</Badge> : null}>
          <Lanes label="経緯" log={t.log} />
        </DetailSection>
      ) : null}
      {t.learned ? (
        <Card tone="ai" title={`${t.learned.who}が覚えたこと`}>
          <Text>{t.learned.text}</Text>
        </Card>
      ) : null}
      {t.note ? <Note>{t.note}</Note> : null}
    </Detail>
  );
}

export function CloneThreadView(p: CloneThreadViewProps) {
  return (
    <PageBody labelledBy="clone-thread-title" fixed>
      <PageHeader id="clone-thread-title" title={p.title} sub={p.sub} />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          やりとりは読めますが、差し戻しと直しは進みません。止まった理由と直し方は{" "}
          <TextLink href={p.stopped.repairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      <Panes
        label="やりとり"
        mview={p.mview}
        back={p.backHref}
        list={<ThreadList p={p} />}
        detail={p.thread ? <ThreadDetail t={p.thread} /> : <Note>行を選ぶと、ここにやりとりの中身が出ます。</Note>}
      />
    </PageBody>
  );
}
