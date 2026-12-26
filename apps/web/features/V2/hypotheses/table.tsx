"use client";
// 仮説と施策 /hypotheses：検証の表（K-2002）。入力は props だけ（口を呼ばない）。絞り込み・検索・行を選ぶ動きはここに持つ。
//   見た目は今のチケットの一覧に寄せる：検索条件の帯・状態の札・件数の字・道具は一覧の class（k-list-search…・k-list-dim・k-list-tool）をそのまま使う。
//   一覧の部品そのもの（FilterBand・ListTools）はチケットの型と口の読みを持つので使えない。後で共通の一覧の部品にそろえる。
//   部品の決まり（状態の札の並び StatusChips）：いつ＝木の上と表の上の絞り込み／形＝「全部 6」「候補 2」…の札・選んだ札は色／押した後＝その状態の仮説だけが残る（もう 1 度「全部」で戻る）。
import { Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, KSelect, Row, SearchField, Table, type Column, type KOption } from "@/components/k";
import { TreePane, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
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
const ANY_OPTION: KOption = { value: ANY, label: "全部", look: { kind: "plain", name: "全部" } };

/** 言葉が 仮説・どこから・施策・見る数字 のどれかに入っているか（空なら全部） */
export function matchesQuery(h: Hypothesis, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return [h.title, h.source, h.measure, h.metric].some((s) => s.toLowerCase().includes(q));
}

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
  const [status, setStatus] = useState<StatusPick>(p.filter?.status ?? ANY);
  const [query, setQuery] = useState(p.filter?.query ?? "");
  const [who, setWho] = useState<string>(ANY);
  const [goal, setGoal] = useState<string>(ANY);
  const [picked, setPicked] = useState(p.selectedId);
  const ownerOf = useMemo(() => new Map(p.nodes.map((n) => [n.id, n.owner] as const)), [p.nodes]);
  const people = useMemo(() => {
    const seen = new Map<string, KOption>();
    for (const h of p.rows) {
      const o = ownerOf.get(h.id);
      if (o && !seen.has(o.id))
        seen.set(o.id, {
          value: o.id,
          label: o.name,
          look: o.ai ? { kind: "plain", name: o.name } : { kind: "person", id: o.id, name: o.name },
        });
    }
    return [ANY_OPTION, ...seen.values()];
  }, [p.rows, ownerOf]);
  const goals = useMemo(
    () => [
      ANY_OPTION,
      ...[...new Set(p.rows.map((h) => h.goal))].map((g): KOption => ({
        value: g,
        label: g,
        look: { kind: "plain", name: g },
      })),
    ],
    [p.rows],
  );
  const shown = p.rows.filter(
    (h) =>
      (status === ANY || h.status === status) &&
      (who === ANY || ownerOf.get(h.id)?.id === who) &&
      (goal === ANY || h.goal === goal) &&
      matchesQuery(h, query),
  );
  const narrowed = shown.length !== p.rows.length;
  const reset = () => {
    setStatus(ANY);
    setQuery("");
    setWho(ANY);
    setGoal(ANY);
  };
  const node = p.nodes.find((n) => n.id === picked) ?? p.nodes.find((n) => n.id === shown[0]?.id);
  const columns: Column<Hypothesis>[] = [
    {
      key: "title",
      header: "仮説 · どこから",
      cell: (h) => (
        <span className="k-v2hyp-cell" data-col="title">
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
      header: "見る数字 · 今 → 目標",
      cell: (h) => (
        <span className="k-v2hyp-cell">
          <span className="k-v2hyp-sub">{h.metric}</span>
          <span>{`${h.now} → ${h.target}`}</span>
        </span>
      ),
    },
    { key: "effect", header: "効き目（右が効いた）· 確度", cell: (h) => <Effect h={h} /> },
    {
      key: "cost",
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
      <div className="k-list-search" role="group" aria-label="検索条件">
        <div className="k-list-search-row">
          <SearchField
            className="k-v2hyp-q"
            label="仮説・施策・見る数字で探す"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <b>検索条件</b>
          <span className="k-list-search-acts">
            <span className="k-list-dim" data-value role="status">
              {narrowed ? `${shown.length} 件（全部で ${p.rows.length} 件）` : `${shown.length} 件`}
            </span>
            {narrowed ? (
              <button type="button" className="k-list-tool" onClick={reset}>
                条件を消す
              </button>
            ) : null}
          </span>
        </div>
        <div className="k-list-search-chips">
          <StatusChips counts={p.counts} value={status} onPick={setStatus} />
          <KSelect
            size="bar"
            label="担当"
            name="hyp_owner"
            options={people}
            value={who}
            onChange={(v) => setWho(v ?? ANY)}
          />
          <KSelect
            size="bar"
            label="つながる目標"
            name="hyp_goal"
            options={goals}
            value={goal}
            onChange={(v) => setGoal(v ?? ANY)}
          />
        </div>
      </div>
      <div className="k-v2tree-split">
        {shown.length > 0 ? (
          <Table
            caption="仮説と施策の検証の表"
            columns={columns}
            rows={shown}
            rowKey={(h) => h.id}
            rowAttrs={(h) => ({ "data-picked": h.id === node?.id ? "true" : undefined })}
          />
        ) : (
          <p className="k-v2hyp-none">条件に合う仮説がありません。条件を消すと全部の仮説が並びます。</p>
        )}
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
