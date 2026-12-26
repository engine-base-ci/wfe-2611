"use client";
// 仮説と施策 /hypotheses の見た目（K-2002）。入力は props だけ（口を呼ばない）。
//   見方は 3 つ（Tabs）：つながりで見る（共通の木と右の面 goals/tree の TreeSplit）／検証の表（table.tsx）／タイムライン（goal-gantt.tsx＝今のチケットのガント）。
//   どの見方でも、選んだ行の右の面は同じ物（TreePane ＋ detail.tsx の NodeExtra）。その場の絞り込み・検索・選ぶ動きは部品が持つ。
import { FlaskConical, Plus, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, Callout, Empty, NoAccess, SearchField, Tabs } from "@/components/k";
import { PageBody, PageHeader, Row, Section, TextLink } from "@/components/k";
import type { GanttRow } from "@/features/F7/gantt/views";
import { TreeSplit, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
import { ListTable } from "@/features/V2/list-table";
import { Card, Stack, Text } from "@/features/V2/parts";
import { NodeExtra, type HypCount, type Hypothesis } from "./detail";
import { GoalGantt } from "./goal-gantt";
import { StatusChips, TablePanel, matchesQuery, type AiSuggest, type HypFilter, type StatusPick } from "./table";
import "./hypotheses.css";

export type { HypCount, HypStatus, HypStep, Hypothesis } from "./detail";
export type { AiSuggest, HypFilter } from "./table";

export type HypTab = "tree" | "table" | "timeline";

export interface HypGantt {
  rows: readonly GanttRow[];
  range: { start: Date; end: Date };
  today: Date;
  /** 最初に選ばれている行 */
  selectedId: string;
  note: string;
}

export interface AdoptedItem {
  key: string;
  what: string;
  who: string;
  when: string;
}

export interface HypAdopted {
  title: string;
  items: readonly AdoptedItem[];
  ai: AiSuggest;
  goalEditHref: string;
  /** 採った仮説の枝（足された行は「新しい」の札） */
  nodes: readonly TreeNode[];
  selectedId: string;
}

export interface HypothesesViewProps {
  tab: HypTab;
  aiName: string;
  counts: readonly HypCount[];
  /** 仮説（id は木の行の id と同じ） */
  rows: readonly Hypothesis[];
  /** 目標 → 課題 → 仮説 → 施策 → タスク・検証 の木（仮説を持つ枝だけ） */
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  /** 最初に選ばれている行 */
  selectedId: string;
  suggest: AiSuggest;
  gantt: HypGantt;
  /** 検証の表に最初から掛かっている絞り込み */
  filter?: HypFilter;
  /** 自分のAIが止まっている時の「直す」画面の道。無ければ帯を出さない */
  stoppedRepairHref?: string;
  /** 採ったあとの形。あれば見方の代わりに出す */
  adopted?: HypAdopted;
}

const SUB = "1 行 1 検証。効き目は判定日に決まります。効かなかったものも消しません（同じことをまた試さないため）。";
const ROW_MENU = ["直す", "上の目標を付け替える", "やめる"] as const;
const SEARCH_LABEL = "仮説・施策・見る数字で探す";

/** 絞り込みに合う仮説と、その上（目標・課題）と下（施策・タスク・検証）だけを残す。木は親の後に子が並ぶ */
function branchesOf(nodes: readonly TreeNode[], hits: ReadonlySet<string>): readonly TreeNode[] {
  const parent = new Map(nodes.map((n) => [n.id, n.parentId] as const));
  const keep = new Set<string>();
  for (const id of hits) for (let at = parent.get(id); at; at = parent.get(at)) keep.add(at);
  const below = new Set<string>(hits);
  for (const n of nodes) if (n.parentId !== null && below.has(n.parentId)) below.add(n.id);
  return nodes.filter((n) => keep.has(n.id) || below.has(n.id));
}

function TreeTab(p: HypothesesViewProps) {
  const [status, setStatus] = useState<StatusPick>("all");
  const [query, setQuery] = useState("");
  const all = status === "all" && query.trim() === "";
  const hits = useMemo(
    () =>
      new Set(
        p.rows.filter((h) => (status === "all" || h.status === status) && matchesQuery(h, query)).map((h) => h.id),
      ),
    [p.rows, status, query],
  );
  const nodes = useMemo(() => (all ? p.nodes : branchesOf(p.nodes, hits)), [all, p.nodes, hits]);
  return (
    <TreeSplit
      label="仮説と施策の木"
      nodes={nodes}
      details={p.details}
      selectedId={p.selectedId}
      numbersLabel="実績 ／ 目標値 · 達成率（仮説は 今 → 目標）"
      addLabel="下に足す"
      rowMenu={ROW_MENU}
      tools={
        <div className="k-v2hyp-tools">
          <SearchField
            className="k-v2hyp-q"
            label={SEARCH_LABEL}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <StatusChips counts={p.counts} value={status} onPick={setStatus} />
          <span className="k-list-dim" role="status">
            {hits.size > 0 ? `仮説 ${hits.size} 件` : "条件に合う仮説がありません"}
          </span>
        </div>
      }
      extra={(node) => <NodeExtra node={node} nodes={p.nodes} hyps={p.rows} />}
    />
  );
}

function StoppedBand({ href }: { href: string }) {
  return (
    <Callout tone="warn" title="自分のAIは止まっています">
      人が見る・押すものはそのままです。自分のAIが候補を出す・施策をタスクに落とす部分だけ止まっています。止まった理由と直し方は{" "}
      <TextLink href={href}>止まっているものを直す</TextLink> にあります。
    </Callout>
  );
}

function HeaderActs({ aiName }: { aiName: string }) {
  return (
    <>
      <Button variant="outlined" icon={<Plus size={16} />}>
        仮説を足す
      </Button>
      <a className="k-btn" data-variant="ghost" data-size="md" href="/ai/talk">
        {`${aiName}に候補を出してもらう`}
      </a>
    </>
  );
}

function AdoptedBody({ a, p }: { a: HypAdopted; p: HypothesesViewProps }) {
  return (
    <Section title="採ったあと">
      <Stack>
        <Card tone="success" title={a.title}>
          <Text>施策とタスクまで落としました。下の木で「新しい」の札が付いた行が、いま足された行です。</Text>
        </Card>
        <TreeSplit
          label="採った仮説の木"
          nodes={a.nodes}
          details={p.details}
          selectedId={a.selectedId}
          numbersLabel="実績 ／ 目標値 · 達成率（仮説は 今 → 目標）"
          extra={(node) => <NodeExtra node={node} nodes={a.nodes} hyps={p.rows} />}
        />
        <ListTable
          label="採った仮説から落ちたもの"
          columns={[
            { key: "what", header: "落ちたもの", wrap: true, cell: (r: AdoptedItem) => r.what },
            { key: "who", header: "誰に", cell: (r: AdoptedItem) => r.who },
            { key: "when", header: "いつ", cell: (r: AdoptedItem) => r.when },
          ]}
          rows={[...a.items]}
          rowKey={(r) => r.key}
        />
        <Card tone="ai" title={a.ai.name} acts={<Sparkles aria-hidden="true" size={16} />}>
          <Text>{a.ai.text}</Text>
          <Row>
            <a className="k-btn" data-variant="outlined" data-size="md" href={a.goalEditHref}>
              目標の改訂を見る
            </a>
          </Row>
        </Card>
      </Stack>
    </Section>
  );
}

export function HypothesesView(p: HypothesesViewProps) {
  return (
    <PageBody labelledBy="hypotheses-title">
      <PageHeader id="hypotheses-title" title="仮説と施策" sub={SUB} actions={<HeaderActs aiName={p.aiName} />} />
      {p.stoppedRepairHref ? <StoppedBand href={p.stoppedRepairHref} /> : null}
      {p.adopted ? (
        <AdoptedBody a={p.adopted} p={p} />
      ) : (
        <Section label="仮説と施策の一覧">
          <Tabs
            label="見方"
            defaultValue={p.tab}
            items={[
              { value: "tree", label: "つながりで見る", panel: <TreeTab {...p} /> },
              {
                value: "table",
                label: "検証の表",
                panel: (
                  <TablePanel
                    counts={p.counts}
                    rows={p.rows}
                    nodes={p.nodes}
                    details={p.details}
                    selectedId={p.selectedId}
                    suggest={p.suggest}
                    {...(p.filter ? { filter: p.filter } : {})}
                  />
                ),
              },
              {
                value: "timeline",
                label: "タイムライン",
                panel: (
                  <GoalGantt
                    label="施策のタイムライン"
                    rows={p.gantt.rows}
                    range={p.gantt.range}
                    today={p.gantt.today}
                    nodes={p.nodes}
                    details={p.details}
                    selectedId={p.gantt.selectedId}
                    note={p.gantt.note}
                    extra={(node) => <NodeExtra node={node} nodes={p.nodes} hyps={p.rows} fullSteps />}
                  />
                ),
              },
            ]}
          />
        </Section>
      )}
    </PageBody>
  );
}

export interface HypothesesEmptyViewProps {
  aiName: string;
}

/** 仮説が 1 つも無い */
export function HypothesesEmptyView({ aiName }: HypothesesEmptyViewProps) {
  return (
    <PageBody labelledBy="hypotheses-title">
      <PageHeader id="hypotheses-title" title="仮説と施策" sub={SUB} />
      <Empty
        title="まだ仮説がありません"
        icon={<FlaskConical size={24} />}
        action={
          <Row>
            <Button variant="primary" icon={<Plus size={16} />}>
              仮説を足す
            </Button>
            <a className="k-btn" data-variant="outlined" data-size="md" href="/ai/talk">
              {`${aiName}に候補を出してもらう`}
            </a>
          </Row>
        }
      >
        出た仮説から採るものを決め、施策に予算を置いてタスクまで落とします。最初の 1 件が入るとここに並びます。
      </Empty>
    </PageBody>
  );
}

/** 見る役でない人（担当者）が開いた */
export function HypothesesNoAccessView() {
  return (
    <PageBody labelledBy="hypotheses-title">
      <PageHeader id="hypotheses-title" title="仮説と施策" />
      <NoAccess acts={["/today"]} />
    </PageBody>
  );
}
