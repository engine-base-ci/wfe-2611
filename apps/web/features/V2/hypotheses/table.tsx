"use client";
// 仮説と施策 /hypotheses：検証の表（K-2002）。入力は props だけ（口を呼ばない）。絞り込み・検索・行を選ぶ動きはここに持つ。
//   帯と表は下絵の共通の部品（features/V2/list-table の ListBand・useListFilter・ListTable）。右は木と同じ面（TreePane）。
//   部品の決まり（状態の札の並び StatusChips）：いつ＝木の上と表の上の絞り込み／形＝「全部 6」「候補 2」…の札・選んだ札は色／押した後＝その状態の仮説だけが残る（もう 1 度「全部」で戻る）。
import { Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, Row } from "@/components/k";
import { TreePane, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
import {
  ListBand,
  ListTable,
  listNone,
  optionsOf,
  useListFilter,
  type ListColumn,
  type ListGroup,
  type ListSearch,
} from "@/features/V2/list-table";
import { Card, Stack, Stat, Text, ToneBadge } from "@/features/V2/parts";
import "@/features/F4/ticket-list/ticket-list.css";
import { Effect, NodeExtra, STATUS, parentsOf, type HypCount, type HypStatus, type Hypothesis } from "./detail";

export type StatusPick = HypStatus | "all";

export interface HypFilter {
  status?: HypStatus;
  query?: string;
}

export interface AiSuggest {
  /** 「高本AI」のように本人の名前＋AI */
  name: string;
  text: string;
  acts: readonly string[];
}

const ANY = "all";

/** 言葉が 仮説・どこから・施策・見る数字 のどれかに入っているか（空なら全部） */
export function matchesQuery(h: Hypothesis, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return [h.title, h.source, h.measure, h.metric].some((s) => s.toLowerCase().includes(q));
}

const HYP_SEARCH: ListSearch<Hypothesis> = {
  label: "仮説・施策・見る数字で探す",
  text: (h) => [h.title, h.source, h.measure, h.metric].join(" "),
};

export function StatusChips({
  counts,
  value,
  onPick,
}: {
  counts: readonly HypCount[];
  value: StatusPick;
  onPick: (v: StatusPick) => void;
}) {
  const total = counts.reduce((sum, c) => sum + c.count, 0);
  const chips: readonly { key: StatusPick; text: string }[] = [
    { key: ANY, text: `全部 ${total}` },
    ...counts.map((c) => ({ key: c.status, text: `${STATUS[c.status].label} ${c.count}` })),
  ];
  return (
    <span className="k-list-search-group" role="group" aria-label="状態で絞る">
      <span className="k-list-search-label">状態</span>
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          className="k-list-search-chip"
          aria-pressed={c.key === value}
          data-current={c.key === value || undefined}
          onClick={() => onPick(c.key)}
        >
          {c.text}
        </button>
      ))}
    </span>
  );
}

export function AiCard({ ai }: { ai: AiSuggest }) {
  return (
    <Card tone="ai" title={ai.name} acts={<Sparkles aria-hidden="true" size={16} />}>
      <Text>{ai.text}</Text>
      {ai.acts.length > 0 ? (
        <Row>
          {ai.acts.map((a, i) => (
            <Button key={a} variant={i === 0 ? "outlined" : "ghost"}>
              {a}
            </Button>
          ))}
        </Row>
      ) : null}
    </Card>
  );
}

export interface HypTableProps {
  counts: readonly HypCount[];
  rows: readonly Hypothesis[];
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  selectedId: string;
  suggest: AiSuggest;
  /** 最初から掛かっている絞り込み */
  filter?: HypFilter;
}

export function TablePanel(p: HypTableProps) {
  const [picked, setPicked] = useState(p.selectedId);
  const ownerOf = useMemo(() => new Map(p.nodes.map((n) => [n.id, n.owner] as const)), [p.nodes]);
  const groups = useMemo((): ListGroup<Hypothesis>[] => {
    const people = new Map<string, string>();
    for (const h of p.rows) {
      const o = ownerOf.get(h.id);
      if (o) people.set(o.id, o.name);
    }
    return [
      {
        key: "status",
        label: "状態",
        options: p.counts.map((c) => ({ value: c.status, label: STATUS[c.status].label })),
        of: (h) => h.status,
      },
      {
        key: "owner",
        label: "担当",
        options: [...people].map(([value, label]) => ({ value, label })),
        of: (h) => ownerOf.get(h.id)?.id ?? "",
      },
      {
        key: "goal",
        label: "つながる目標",
        options: optionsOf([...new Set(p.rows.map((h) => h.goal))]),
        of: (h) => h.goal,
      },
    ];
  }, [p.rows, p.counts, ownerOf]);
  const first = p.filter?.status;
  const picks: Record<string, string> = first === undefined ? {} : { status: first };
  const { shown, band } = useListFilter(p.rows, {
    search: HYP_SEARCH,
    groups,
    init: { query: p.filter?.query ?? "", picks },
  });
  const node = p.nodes.find((n) => n.id === picked) ?? p.nodes.find((n) => n.id === shown[0]?.id);
  const columns: ListColumn<Hypothesis>[] = [
    {
      key: "title",
      header: "仮説 · どこから",
      title: true,
      wrap: true,
      cell: (h) => (
        <span className="k-v2hyp-cell">
          <button
            type="button"
            className="k-v2hyp-pick"
            aria-pressed={h.id === node?.id}
            onClick={() => setPicked(h.id)}
          >
            {h.title}
          </button>
          <span className="k-v2hyp-sub">{h.source}</span>
        </span>
      ),
    },
    { key: "status", header: "状態", cell: (h) => <ToneBadge of={STATUS[h.status]} /> },
    {
      key: "metric",
      header: "見る数字",
      cell: (h) => (
        <span className="k-v2hyp-cell">
          <span className="k-v2hyp-sub">{h.metric}</span>
          <span>{`${h.now} → ${h.target}`}</span>
        </span>
      ),
    },
    { key: "effect", header: "効き目 · 確度", cell: (h) => <Effect h={h} /> },
    {
      key: "cost",
      label: "投資（予算／実コスト）",
      header: (
        <span className="k-v2hyp-cell">
          <span>投資（コスト）</span>
          <span className="k-v2hyp-sub">予算／実コスト</span>
        </span>
      ),
      num: true,
      cell: (h) => `${h.budget} ／ ${h.cost}`,
    },
    {
      key: "due",
      header: "判定",
      cell: (h) => (
        <span className="k-v2hyp-cell">
          <span>{h.due}</span>
          <span className="k-v2hyp-sub">{h.judged ? "判定済" : "判定"}</span>
        </span>
      ),
    },
  ];
  return (
    <Stack>
      <div className="k-v2hyp-stats">
        {p.counts.map((c) => (
          <Card key={c.status} label={STATUS[c.status].label}>
            <Stat label={STATUS[c.status].label} value={c.count} />
          </Card>
        ))}
      </div>
      <ListBand searchLabel={HYP_SEARCH.label} band={band} />
      <div className="k-v2tree-split">
        <ListTable
          label="仮説と施策の検証の表"
          columns={columns}
          rows={shown}
          rowKey={(h) => h.id}
          openKey={node?.id}
          none={listNone(band.narrowed)}
        />
        {node ? (
          <TreePane
            node={node}
            trail={parentsOf(p.nodes, node.id)}
            detail={p.details[node.id]}
            extra={<NodeExtra node={node} nodes={p.nodes} hyps={p.rows} fullSteps />}
            onPick={setPicked}
          />
        ) : null}
      </div>
      <AiCard ai={p.suggest} />
    </Stack>
  );
}
