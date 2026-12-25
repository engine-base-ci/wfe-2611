"use client";
// 目標 /goals の見た目（K-2002）。入力は props だけ（口を呼ばない）。元の下絵 06_mockup/v1/v1-goals.html の 階層で見る・タイムライン・未配分がある と、役ごとの見え方。
//   その場の切り替えは部品が持つ（見方＝Tabs・タイムラインの行を選ぶ＝共通の部品 features/V2/hypotheses/timeline の TimelinePanel）。
import { Eye, Layers, Lock, Sparkles, Target } from "lucide-react";
import { Badge, Button, Callout, Empty, Table, Tabs, type BadgeTone, type Column, type TabItem } from "@/components/k";
import { PageBody, PageHeader, Row, Section, TextLink } from "@/components/k";
import { Bar, Card, Grid, KV, Meter, Note, Split, Stack, Stat, Text } from "@/features/V2/parts";
import { TimelinePanel, type TimelineData } from "@/features/V2/hypotheses/timeline";
import "./goals.css";

export type GoalsTab = "tree" | "timeline" | "given" | "stacked" | "unallocated" | "spent";
export type GoalTone = "success" | "warning" | "danger";

export interface GoalRow {
  key: string;
  /** 木の深さ（0＝いちばん上） */
  depth: 0 | 1 | 2 | 3;
  layer: string;
  owner: string;
  /** その持ち主の 1 行目（層・名前を出す行） */
  head: boolean;
  me?: boolean;
  goal: string;
  target: string;
  actual: string;
  pct: number;
  tone: GoalTone;
  /** 未配分（親 − 子）。あれば赤で出す */
  unallocated?: string;
  visibleTo?: string;
  /** 積み上げ方（そのまま足す以外の時） */
  rollup?: string;
}

export interface GoalDetail {
  key: string;
  layer: string;
  owner: string;
  goal: string;
  actual: string;
  target: string;
  pct: number;
  tone: GoalTone;
  rest: string;
  rollup: string;
  visibleTo: string;
  unallocated?: string;
  links: string;
  /** 直せるか。直せない目標は「見るだけ」の札を出す */
  editable: boolean;
  editHref: string;
  allocHref: string;
}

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

export interface GoalsTree {
  title: string;
  sub: string;
  /** 層の並び（上から）と、その説明 */
  layers: readonly string[];
  layerNote?: string;
  /** 絞り込みの「絞る」（グループ）。無ければ出さない */
  groups: readonly string[];
  rows: readonly GoalRow[];
  detail: GoalDetail;
  foot?: string;
}

export interface SimpleRow {
  key: string;
  cells: readonly string[];
}

export interface SimpleTable {
  caption: string;
  note: string;
  headers: readonly string[];
  /** 右寄せにする列（数） */
  numCols: readonly number[];
  rows: readonly SimpleRow[];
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

export type GoalsTimeline = TimelineData;

/** 管理者・一人社長が見る、木のほかの見方 */
export interface GoalsMore {
  timeline: GoalsTimeline;
  given: SimpleTable;
  stacked: SimpleTable;
  /** 未配分が無い時の文と、行き先のないタスク */
  unallocatedNone: { title: string; text: string; allocHref: string };
  orphans: SimpleTable;
  orphansNote: string;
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

const TREE_COLUMNS: Column<GoalRow>[] = [
  {
    key: "who",
    header: "誰の",
    cell: (r) => (
      <span className="k-v2goals-who" data-depth={r.depth}>
        {r.head ? (
          <>
            <Badge>{r.layer}</Badge>
            <span className="k-v2goals-strong">{r.owner}</span>
            {r.me ? <Badge tone="progress">あなた</Badge> : null}
          </>
        ) : null}
      </span>
    ),
  },
  {
    key: "goal",
    header: "目標",
    cell: (r) => (
      <span className="k-v2goals-cell">
        <span>{r.goal}</span>
        {r.unallocated ? <Badge tone="danger">{`未配分 ${r.unallocated}`}</Badge> : null}
        {r.head && r.rollup ? <span className="k-v2goals-sub">{r.rollup}</span> : null}
      </span>
    ),
  },
  { key: "target", header: "降ろした", num: true, cell: (r) => r.target },
  { key: "actual", header: "積み上がった", num: true, cell: (r) => r.actual },
  {
    key: "bar",
    header: "進み",
    cell: (r) => (
      <span className="k-v2goals-bar" data-tone={r.tone}>
        <progress value={r.pct > 100 ? 100 : r.pct} max={100} aria-label={`${r.owner} ${r.goal} の進み`} />
        <span>{`${r.pct}%`}</span>
      </span>
    ),
  },
  {
    key: "vis",
    header: "見せる相手",
    cell: (r) =>
      r.head && r.visibleTo ? (
        <span className="k-v2goals-vis">
          <Eye aria-hidden="true" size={14} />
          {r.visibleTo}
        </span>
      ) : null,
  },
];

/** 選んだ目標の 1 件の中身（横の欄）。直せる目標＝直す・配る・自分のAIに聞く／直せない目標＝「見るだけ」の札 */
function GoalDetailCard({ d }: { d: GoalDetail }) {
  return (
    <Card title={d.goal}>
      <Note>{`${d.layer} · ${d.owner}`}</Note>
      <Meter label={`${d.actual} ／ ${d.target}`} value={d.pct > 100 ? 100 : d.pct} text={`${d.pct}%`} tone={d.tone} />
      <KV
        items={[
          { k: "残り", v: d.rest },
          { k: "積み上げ方", v: d.rollup },
          { k: "見せる相手", v: d.visibleTo },
          { k: "未配分", v: d.unallocated ? <Badge tone="danger">{d.unallocated}</Badge> : "なし" },
          { k: "紐づくもの", v: d.links },
        ]}
      />
      <Row>
        {d.editable ? (
          <>
            <a className="k-btn" data-variant="outlined" data-size="md" href={d.editHref}>
              直す
            </a>
            <a className="k-btn" data-variant="outlined" data-size="md" href={d.allocHref}>
              配る
            </a>
          </>
        ) : (
          <Badge>
            <Lock aria-hidden="true" size={12} />
            見るだけ（配った人が直す）
          </Badge>
        )}
        <a className="k-btn" data-variant="ghost" data-size="md" href="/ai/talk">
          自分のAIに聞く
        </a>
      </Row>
    </Card>
  );
}

function Filters({ layers, groups }: { layers: readonly string[]; groups: readonly string[] }) {
  return (
    <Bar
      left={
        <>
          <span className="k-v2goals-sub">層</span>
          <Button size="sm" variant="secondary" aria-pressed="true">
            全部
          </Button>
          {layers.map((l) => (
            <Button key={l} size="sm" variant="ghost" aria-pressed="false">
              {l}
            </Button>
          ))}
        </>
      }
      right={
        groups.length > 0 ? (
          <>
            <span className="k-v2goals-sub">絞る</span>
            <Button size="sm" variant="secondary" aria-pressed="true">
              全員
            </Button>
            {groups.map((g) => (
              <Button key={g} size="sm" variant="ghost" aria-pressed="false">
                {g}
              </Button>
            ))}
          </>
        ) : null
      }
    />
  );
}

function TreePanel({ t }: { t: GoalsTree }) {
  return (
    <Stack>
      <Stack gap="sm">
        <h2 className="k-v2goals-h">{t.title}</h2>
        <Note>{t.sub}</Note>
      </Stack>
      {t.layerNote ? <Note>{t.layerNote}</Note> : null}
      <Filters layers={t.layers} groups={t.groups} />
      <Split
        main={
          <Table
            caption="目標の木（降ろした数と積み上がった数）"
            columns={TREE_COLUMNS}
            rows={[...t.rows]}
            rowKey={(r) => r.key}
            rowAttrs={(r) => ({ "data-picked": r.key === t.detail.key ? "true" : undefined })}
          />
        }
        side={<GoalDetailCard d={t.detail} />}
      />
      {t.foot ? <Note>{t.foot}</Note> : null}
    </Stack>
  );
}

function Simple({ t }: { t: SimpleTable }) {
  const columns: Column<SimpleRow>[] = t.headers.map((h, i) => ({
    key: h,
    header: h,
    num: t.numCols.includes(i),
    cell: (r: SimpleRow) => r.cells[i] ?? "",
  }));
  return (
    <Stack gap="sm">
      <Note>{t.note}</Note>
      <Table caption={t.caption} columns={columns} rows={[...t.rows]} rowKey={(r) => r.key} />
    </Stack>
  );
}

function UnallocatedPanel({ m }: { m: GoalsMore }) {
  return (
    <Stack>
      <Card title={m.unallocatedNone.title}>
        <Text>{m.unallocatedNone.text}</Text>
        <Row>
          <a className="k-btn" data-variant="outlined" data-size="md" href={m.unallocatedNone.allocHref}>
            配分を見る
          </a>
        </Row>
      </Card>
      <Card
        title="行き先のないタスク"
        acts={
          <a className="k-btn" data-variant="outlined" data-size="sm" href="/tasks">
            タスクで整理
          </a>
        }
      >
        <Simple t={m.orphans} />
        <Callout tone="danger">{m.orphansNote}</Callout>
      </Card>
    </Stack>
  );
}

const SPENT_COLUMNS: Column<SpentRow>[] = [
  { key: "measure", header: "施策", cell: (r) => r.measure },
  { key: "budget", header: "予算", num: true, cell: (r) => r.budget },
  { key: "cost", header: "実コスト", num: true, cell: (r) => r.cost },
  { key: "hours", header: "時間", num: true, cell: (r) => r.hours },
  { key: "out", header: "出たもの", num: true, cell: (r) => r.out },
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
      <Table
        caption="施策ごとの かけたもの と 出たもの"
        columns={SPENT_COLUMNS}
        rows={[...s.rows]}
        rowKey={(r) => r.key}
      />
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
  return [
    { value: "tree", label: "階層で見る", panel: <TreePanel t={tree} /> },
    {
      value: "timeline",
      label: "タイムライン",
      panel: (
        <TimelinePanel
          label="目標と施策の期間"
          note="棒＝期間、ひし形＝検証の時期。行を押すと横に詳細が出ます。"
          data={m.timeline}
        />
      ),
    },
    { value: "given", label: "降ろした数", panel: <Simple t={m.given} /> },
    { value: "stacked", label: "積み上がった数", panel: <Simple t={m.stacked} /> },
    { value: "unallocated", label: "未配分", panel: <UnallocatedPanel m={m} /> },
    { value: "spent", label: "かけたもの", panel: <SpentPanel s={m.spent} /> },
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
          {p.more ? (
            <Tabs label="見方" defaultValue={p.tab} items={tabsOf(p.tree, p.more)} />
          ) : (
            <TreePanel t={p.tree} />
          )}
          {p.unallocatedAlert ? <Callout tone="danger">{p.unallocatedAlert}</Callout> : null}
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
        会社から自分まで、降ろした数と積み上がった数を同じ画面で見て、届くかを判断します。最初の目標が入るとここに木が出ます。
      </Empty>
    </PageBody>
  );
}
