"use client";
// 目標 /goals の見た目（K-2002）。入力は props だけ（口を呼ばない）。
//   見方は 5 つ：階層で見る（共通の木と右の面 tree.tsx）・配分と実績（flow.tsx と chart.tsx）・タイムライン（今のチケットのガント＝hypotheses/goal-gantt）・
//   目標につながっていないもの（まだ配っていない目標値と、どの目標にもつながっていないタスク）・投資と成果。
//   その場の切り替え（見方＝Tabs・木の行を選ぶ・開け閉め）は部品が持つ。
import { Layers, Sparkles, Target } from "lucide-react";
import { Badge, Button, Callout, Empty, SearchField, Tabs } from "@/components/k";
import { PageBody, PageHeader, Row, Section, TextLink } from "@/components/k";
import { type BadgeTone, type TabItem } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Bar, Card, Grid, Meter, Note, Stack, Stat, Text } from "@/features/V2/parts";
import { GoalGantt, type GoalGanttProps } from "@/features/V2/hypotheses/goal-gantt";
import { MonthBars, TrendChart, type MonthBar, type TrendData } from "./chart";
import { FlowBoard, type FlowBoardProps } from "./flow";
import { TreeSplit, type NodeDetail, type TreeNode } from "./tree";
import "./goals.css";

export type GoalsTab = "tree" | "flow" | "timeline" | "loose" | "spent";
export type GoalTone = "success" | "warning" | "danger";

export interface GoalLink {
  label: string;
  href: string;
}

export interface GoalsAi {
  /** 「高本AI」のように本人の名前＋AI */
  name: string;
  text: string;
  acts: readonly { label: string; href?: string }[];
}

/** 階層で見る：共通の木と右の面 */
export interface GoalsTree {
  title: string;
  sub: string;
  /** 層の並び（上から）と、その説明 */
  layers: readonly string[];
  layerNote?: string;
  /** 絞り込みの「絞る」（グループ）。無ければ出さない */
  groups: readonly string[];
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  selectedId: string;
  closedIds: readonly string[];
  foot?: string;
}

/** 配分と実績：図と、選んだ目標 1 本のグラフ */
export interface GoalsFlow {
  title: string;
  sub: string;
  board: FlowBoardProps;
  /** グラフの目標（選ぶ欄の並びと、いま選んでいる物） */
  picks: readonly string[];
  pick: string;
  trend: TrendData;
  bars: { title: string; unit: string; max: number; bars: readonly MonthBar[] };
  /** グラフの読み（1〜2 行） */
  reading: string;
}

/** まだ配っていない目標値の 1 行 */
export interface LooseNumber {
  key: string;
  goal: string;
  target: string;
  allocated: string;
  rest: string;
}
/** どの目標にもつながっていないタスクの 1 行 */
export interface LooseTask {
  key: string;
  title: string;
  why: string;
  owner: string;
}
export interface GoalsLoose {
  /** 0 件なら「ありません」の文を出す */
  numbers: readonly LooseNumber[];
  numbersNone: string;
  allocHref: string;
  tasks: readonly LooseTask[];
  note: string;
}

export interface SpentStat {
  label: string;
  value: string;
  note: string;
  meter?: { value: number; tone?: GoalTone };
}
export interface SpentRow {
  key: string;
  measure: string;
  budget: string;
  cost: string;
  hours: string;
  out: string;
  verdict: string;
  tone: BadgeTone;
}
export interface GoalsSpent {
  title: string;
  stats: readonly SpentStat[];
  rows: readonly SpentRow[];
  note: string;
}

/** 管理者・一人社長が見る、木のほかの見方 */
export interface GoalsMore {
  flow: GoalsFlow;
  timeline: GoalGanttProps;
  loose: GoalsLoose;
  spent: GoalsSpent;
}

export interface GoalsViewProps {
  tab: GoalsTab;
  sub: string;
  /** 主の操作（1 画面に 1 つ） */
  primary: GoalLink;
  secondary: readonly GoalLink[];
  tree: GoalsTree;
  more?: GoalsMore;
  /** 役ごとの見え方の知らせ（担当者：会社の目標は見えない など） */
  notice?: string;
  /** 未配分がある時の赤い知らせ */
  unallocatedAlert?: string;
  ai?: GoalsAi;
  /** 自分のAIが止まっている時の「直す」画面の道。無ければ帯を出さない */
  stoppedRepairHref?: string;
}

function Pressed({ label, items }: { label: string; items: readonly string[] }) {
  return (
    <span className="k-v2goals-press" role="group" aria-label={label}>
      <span className="k-v2goals-sub">{label}</span>
      {items.map((it, i) => (
        <Button key={it} size="sm" variant={i === 0 ? "secondary" : "ghost"} aria-pressed={i === 0}>
          {it}
        </Button>
      ))}
    </span>
  );
}

function TreeTools({ t }: { t: GoalsTree }) {
  return (
    <Bar
      left={
        <>
          <Pressed label="層" items={["全部", ...t.layers]} />
          {t.groups.length > 0 ? <Pressed label="絞る" items={["全員", ...t.groups]} /> : null}
        </>
      }
      right={<SearchField label="目標を探す" />}
    />
  );
}

function TreePanel({ t }: { t: GoalsTree }) {
  return (
    <Stack>
      <Stack gap="sm">
        <h2 className="k-v2goals-h">{t.title}</h2>
        <Note>{t.sub}</Note>
        {t.layerNote ? <Note>{t.layerNote}</Note> : null}
      </Stack>
      <TreeSplit
        label="目標の木"
        nodes={t.nodes}
        details={t.details}
        selectedId={t.selectedId}
        closedIds={t.closedIds}
        tools={<TreeTools t={t} />}
        rowMenu={["直す", "配る", "見せる相手を変える"]}
        addLabel="下に足す"
      />
      {t.foot ? <Note>{t.foot}</Note> : null}
    </Stack>
  );
}

function FlowPanel({ f }: { f: GoalsFlow }) {
  return (
    <Stack gap="lg">
      <Stack>
        <Stack gap="sm">
          <h2 className="k-v2goals-h">{f.title}</h2>
          <Note>{f.sub}</Note>
        </Stack>
        <FlowBoard {...f.board} />
      </Stack>
      <Stack>
        <Bar left={<h2 className="k-v2goals-h">実績のグラフ</h2>} right={<Pressed label="目標" items={f.picks} />} />
        <Grid cols={2}>
          <Card title={`${f.pick}：期の頭からの累計`}>
            <TrendChart d={f.trend} />
          </Card>
          <Card title={`${f.pick}：月ごと`}>
            <MonthBars {...f.bars} />
          </Card>
        </Grid>
        <Note>{f.reading}</Note>
      </Stack>
    </Stack>
  );
}

const LOOSE_NUMBER_COLUMNS: ListColumn<LooseNumber>[] = [
  { key: "goal", header: "目標", cell: (r) => r.goal },
  { key: "target", header: "目標値", num: true, cell: (r) => r.target },
  { key: "allocated", header: "配った合計", num: true, cell: (r) => r.allocated },
  { key: "rest", header: "まだ配っていない", num: true, cell: (r) => <Badge tone="danger">{r.rest}</Badge> },
];
const LOOSE_TASK_COLUMNS: ListColumn<LooseTask>[] = [
  { key: "title", header: "タスク", cell: (r) => r.title },
  { key: "why", header: "なぜつながっていないか", wrap: true, cell: (r) => r.why },
  { key: "owner", header: "担当", cell: (r) => r.owner },
  {
    key: "act",
    header: "操作",
    cell: (r) => (
      <Button size="sm" variant="ghost" aria-label={`${r.title} を目標につなぐ`}>
        目標につなぐ
      </Button>
    ),
  },
];

/** 目標につながっていないもの：数字（まだ配っていない目標値）と、仕事（どの目標にもつながっていないタスク）を分けて出す */
function LoosePanel({ l }: { l: GoalsLoose }) {
  return (
    <Stack gap="lg">
      <Card
        title={`数字：まだ配っていない目標値（${l.numbers.length} 件）`}
        acts={
          <a className="k-btn" data-variant="outlined" data-size="sm" href={l.allocHref}>
            {l.numbers.length > 0 ? "配る" : "配分を見る"}
          </a>
        }
      >
        <Note>上の目標値のうち、まだ下の誰にも配っていない分です（目標値 − 配った合計）。</Note>
        {l.numbers.length > 0 ? (
          <ListTable
            label="まだ配っていない目標値"
            columns={LOOSE_NUMBER_COLUMNS}
            rows={[...l.numbers]}
            rowKey={(r) => r.key}
          />
        ) : (
          <Text>{l.numbersNone}</Text>
        )}
      </Card>
      <Card
        title={`仕事：どの目標にもつながっていないタスク（${l.tasks.length} 件）`}
        acts={
          <a className="k-btn" data-variant="outlined" data-size="sm" href="/tasks">
            タスクで整理
          </a>
        }
      >
        <Note>やる事は在るのに、どの目標のためかが決まっていないタスクです。</Note>
        <ListTable
          label="どの目標にもつながっていないタスク"
          columns={LOOSE_TASK_COLUMNS}
          rows={[...l.tasks]}
          rowKey={(r) => r.key}
        />
        <Callout tone="danger">{l.note}</Callout>
      </Card>
    </Stack>
  );
}

const SPENT_COLUMNS: ListColumn<SpentRow>[] = [
  { key: "measure", header: "施策", cell: (r) => r.measure },
  { key: "budget", header: "予算", num: true, cell: (r) => r.budget },
  { key: "cost", header: "実コスト", num: true, cell: (r) => r.cost },
  { key: "hours", header: "時間", num: true, cell: (r) => r.hours },
  { key: "out", header: "成果", num: true, cell: (r) => r.out },
  { key: "verdict", header: "費用対効果", cell: (r) => <Badge tone={r.tone}>{r.verdict}</Badge> },
];

function SpentPanel({ s }: { s: GoalsSpent }) {
  return (
    <Stack>
      <Bar left={<h2 className="k-v2goals-h">{s.title}</h2>} right={<Button variant="ghost">経費を紐づける</Button>} />
      <Grid cols={3}>
        {s.stats.map((x) => (
          <Card key={x.label} label={x.label}>
            <Stat label={x.label} value={x.value} note={x.note} />
            {x.meter ? (
              <Meter
                label={`${x.label}の進み`}
                value={x.meter.value}
                text={`${x.meter.value}%`}
                {...(x.meter.tone ? { tone: x.meter.tone } : {})}
              />
            ) : null}
          </Card>
        ))}
      </Grid>
      <ListTable label="施策ごとの投資と成果" columns={SPENT_COLUMNS} rows={[...s.rows]} rowKey={(r) => r.key} />
      <Callout tone="info">{s.note}</Callout>
    </Stack>
  );
}

function AiCard({ ai }: { ai: GoalsAi }) {
  return (
    <Card tone="ai" title={ai.name} acts={<Sparkles aria-hidden="true" size={16} />}>
      <Text>{ai.text}</Text>
      <Row>
        {ai.acts.map((a, i) =>
          a.href ? (
            <a
              key={a.label}
              className="k-btn"
              data-variant={i === 0 ? "outlined" : "ghost"}
              data-size="md"
              href={a.href}
            >
              {a.label}
            </a>
          ) : (
            <Button key={a.label} variant={i === 0 ? "outlined" : "ghost"}>
              {a.label}
            </Button>
          ),
        )}
      </Row>
    </Card>
  );
}

function HeaderActs({ primary, secondary }: { primary: GoalLink; secondary: readonly GoalLink[] }) {
  return (
    <>
      <a className="k-btn" data-variant="primary" data-size="md" href={primary.href}>
        <Layers aria-hidden="true" size={16} />
        {primary.label}
      </a>
      {secondary.map((s) => (
        <a key={s.label} className="k-btn" data-variant="ghost" data-size="md" href={s.href}>
          {s.label}
        </a>
      ))}
    </>
  );
}

function tabsOf(tree: GoalsTree, m: GoalsMore): TabItem[] {
  const loose = m.loose.numbers.length + m.loose.tasks.length;
  return [
    { value: "tree", label: "階層で見る", panel: <TreePanel t={tree} /> },
    { value: "flow", label: "配分と実績", panel: <FlowPanel f={m.flow} /> },
    { value: "timeline", label: "タイムライン", panel: <GoalGantt {...m.timeline} /> },
    {
      value: "loose",
      label: loose > 0 ? `目標につながっていないもの（${loose}）` : "目標につながっていないもの",
      panel: <LoosePanel l={m.loose} />,
    },
    { value: "spent", label: "投資と成果", panel: <SpentPanel s={m.spent} /> },
  ];
}

export function GoalsView(p: GoalsViewProps) {
  return (
    <PageBody labelledBy="goals-title">
      <PageHeader
        id="goals-title"
        title="目標"
        sub={p.sub}
        actions={<HeaderActs primary={p.primary} secondary={p.secondary} />}
      />
      {p.stoppedRepairHref ? (
        <Callout tone="warn" title="自分のAIは止まっています">
          目標と数はそのまま見られます。自分のAIが着地を読む・配り方を提案する部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stoppedRepairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      {p.notice ? <Callout tone="info">{p.notice}</Callout> : null}
      <Section label="目標の中身">
        <Stack>
          {p.unallocatedAlert ? <Callout tone="danger">{p.unallocatedAlert}</Callout> : null}
          {p.more ? (
            <Tabs label="見方" defaultValue={p.tab} items={tabsOf(p.tree, p.more)} />
          ) : (
            <TreePanel t={p.tree} />
          )}
          {p.ai ? <AiCard ai={p.ai} /> : null}
        </Stack>
      </Section>
    </PageBody>
  );
}

export interface GoalsEmptyViewProps {
  aiName: string;
  sub: string;
}

/** 目標がまだ 1 つも無い */
export function GoalsEmptyView({ aiName, sub }: GoalsEmptyViewProps) {
  return (
    <PageBody labelledBy="goals-title">
      <PageHeader id="goals-title" title="目標" sub={sub} />
      <Empty
        title="まだ目標がありません"
        icon={<Target size={24} />}
        action={
          <a className="k-btn" data-variant="primary" data-size="md" href="/ai/talk">
            {`${aiName}と目標を作る`}
          </a>
        }
      >
        会社から自分まで、目標値と実績を同じ画面で見て、届くかを判断します。最初の目標が入るとここに木が出ます。
      </Empty>
    </PageBody>
  );
}
