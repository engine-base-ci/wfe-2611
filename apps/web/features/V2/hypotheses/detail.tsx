// 仮説と施策 /hypotheses：右の面に足す中身と、仮説 1 件の型（K-2002）。入力は props だけ（口を呼ばない・状態を持たない）。
//   部品の決まり（右の面の「仮説の中身」）：
//   - いつ出すか：共通の右の面（goals/tree の TreePane）で、仮説の行を選んだ時（つながりで見る・検証の表・タイムラインのどれでも同じ物）。
//   - どの形で出すか：上から「見る数字（今 → 目標）」を大きい字／「効き目」の棒（真ん中が 0・右が効いた・左が効かなかった）と確度／
//     「投資（コスト）」＝予算／実コストの棒／判定の日・どこから出た仮説か・施策・担当／手順。
//     課題と目標の行では、その下にある仮説の並び（状態の札つき）を出す。施策・タスク・検証の行には足さない（共通の面の値と手順で足りる）。
//   - 押した後：ここには押す物を置かない（採る・採らない・施策を直す などの操作は共通の面の下の操作の段に 1 回だけ出す）。
import { ArrowRight } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/k";
import type { TreeNode } from "@/features/V2/goals/tree";
import { Item, KV, List, Meter, ToneBadge } from "@/features/V2/parts";

export type HypStatus = "candidate" | "running" | "worked" | "failed" | "unknown";

export interface HypStep {
  title: string;
  note: string;
}

export interface Hypothesis {
  /** 木の行の id と同じ */
  id: string;
  title: string;
  /** どこから出た仮説か */
  source: string;
  status: HypStatus;
  /** 施策（何を試すか） */
  measure: string;
  metric: string;
  now: string;
  target: string;
  /** 効き目（-100〜100）。まだ判定していなければ null */
  effect: number | null;
  confidence: string;
  budget: string;
  cost: string;
  /** 棒に使う数（円） */
  budgetYen: number;
  costYen: number;
  due: string;
  judged: boolean;
  who: string;
  goal: string;
  steps: readonly HypStep[];
  /** 手順を持つ施策の行の題名（木では、手順をその行に 1 回だけ出す） */
  stepsIn?: string;
}

export interface HypCount {
  status: HypStatus;
  count: number;
}

export const STATUS: Record<HypStatus, { label: string; tone: BadgeTone }> = {
  candidate: { label: "候補", tone: "neutral" },
  running: { label: "試している", tone: "progress" },
  worked: { label: "効いた", tone: "success" },
  failed: { label: "効かなかった", tone: "danger" },
  unknown: { label: "分からない", tone: "warning" },
};

/** 効き目の棒：真ん中が 0・右が効いた・左が効かなかった。scale があれば棒の下に向きの字を出す（右の面） */
export function Effect({ h, scale = false }: { h: Hypothesis; scale?: boolean }) {
  if (h.effect === null) return <span className="k-v2hyp-sub">まだ判定していない</span>;
  const tone = h.effect < 0 ? "danger" : h.status === "unknown" ? "warning" : "success";
  return (
    <span className="k-v2hyp-eff" data-tone={tone}>
      <span className="k-v2hyp-rail">
        <progress value={h.effect < 0 ? -h.effect : 0} max={100} aria-label={`${h.title} の効き目（効かなかった側）`} />
        <progress value={h.effect > 0 ? h.effect : 0} max={100} aria-label={`${h.title} の効き目（効いた側）`} />
      </span>
      {scale ? (
        <span className="k-v2hyp-scale" aria-hidden="true">
          <span>効かなかった</span>
          <span>0</span>
          <span>効いた</span>
        </span>
      ) : null}
      <span className="k-v2hyp-sub">{`${h.effect > 0 ? "+" : ""}${h.effect}% · 確度 ${h.confidence}`}</span>
    </span>
  );
}

function SecTitle({ title, note }: { title: string; note?: string }) {
  return (
    <h3 className="k-v2tree-sec-title">
      {title}
      {note ? <span className="k-v2tree-sec-count">{note}</span> : null}
    </h3>
  );
}

/** 仮説の行の中身。fullSteps＝手順をここに出す（表・タイムライン。木では施策の行に在るので 1 行の案内だけ） */
function HypExtra({ h, fullSteps }: { h: Hypothesis; fullSteps: boolean }) {
  const over = h.costYen > h.budgetYen;
  return (
    <div className="k-v2hyp-x">
      <div className="k-v2tree-sec">
        <SecTitle title="見る数字" note="今 → 目標" />
        <span className="k-v2hyp-sub">{h.metric}</span>
        <p className="k-v2hyp-big">
          <span>{h.now}</span>
          <ArrowRight aria-hidden="true" size={20} />
          <strong>{h.target}</strong>
        </p>
      </div>
      <div className="k-v2tree-sec">
        <SecTitle title="効き目" note="右が効いた" />
        <Effect h={h} scale />
      </div>
      <div className="k-v2tree-sec">
        <SecTitle title="投資（コスト）" note="予算／実コスト" />
        {h.budgetYen > 0 ? (
          <Meter
            label={`実コスト ${h.cost}`}
            value={over ? h.budgetYen : h.costYen}
            max={h.budgetYen}
            text={`予算 ${h.budget}`}
            {...(over ? { tone: "danger" as const } : {})}
          />
        ) : (
          <span className="k-v2hyp-sub">{`${h.budget} ／ ${h.cost}（お金をかけない施策）`}</span>
        )}
      </div>
      <KV
        items={[
          {
            k: "判定",
            v: h.judged ? (
              <span className="k-v2hyp-inline">
                {h.due}
                <Badge tone="success">判定済</Badge>
              </span>
            ) : (
              `${h.due} に判定`
            ),
          },
          { k: "どこから", v: h.source },
          { k: "施策", v: h.measure },
          { k: "担当", v: h.who },
          { k: "つながる目標", v: h.goal },
        ]}
      />
      {h.steps.length === 0 ? null : fullSteps || !h.stepsIn ? (
        <div className="k-v2tree-sec">
          <SecTitle title="手順" note={`${h.steps.length}`} />
          <ol className="k-v2hyp-steps">
            {h.steps.map((s) => (
              <li key={s.title}>
                <span className="k-v2hyp-strong">{s.title}</span>
                <span className="k-v2hyp-sub">{s.note}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <span className="k-v2hyp-sub">{`手順（${h.steps.length}）は、この下の施策「${h.stepsIn}」の行にあります。`}</span>
      )}
    </div>
  );
}

function HypList({ title, hyps }: { title: string; hyps: readonly Hypothesis[] }) {
  return (
    <div className="k-v2tree-sec">
      <SecTitle title={title} note={`${hyps.length}`} />
      <List label={title}>
        {hyps.map((h) => (
          <Item
            key={h.id}
            title={h.title}
            note={`${h.metric}：${h.now} → ${h.target}`}
            side={<ToneBadge of={STATUS[h.status]} />}
          />
        ))}
      </List>
    </div>
  );
}

/** その行の下にある行の id（木は親の後に子が並ぶ） */
function idsUnder(nodes: readonly TreeNode[], rootId: string): ReadonlySet<string> {
  const under = new Set<string>([rootId]);
  for (const n of nodes) if (n.parentId !== null && under.has(n.parentId)) under.add(n.id);
  return under;
}

/** 選んだ行から上へ、いちばん上の親までの並び（上から順）。共通の面のパンくずに渡す */
export function parentsOf(nodes: readonly TreeNode[], id: string): TreeNode[] {
  const find = (key: string | null): TreeNode | undefined => nodes.find((n) => n.id === key);
  const up: TreeNode[] = [];
  for (let p = find(find(id)?.parentId ?? null); p; p = find(p.parentId)) up.unshift(p);
  return up;
}

export interface NodeExtraProps {
  node: TreeNode;
  nodes: readonly TreeNode[];
  hyps: readonly Hypothesis[];
  /** 仮説の手順をここに出す（表・タイムライン） */
  fullSteps?: boolean;
}

/** 右の面に足す中身：仮説の行＝仮説の中身／課題・目標の行＝その下の仮説の並び／ほかは足さない */
export function NodeExtra({ node, nodes, hyps, fullSteps = false }: NodeExtraProps) {
  const own = hyps.find((h) => h.id === node.id);
  if (own) return <HypExtra h={own} fullSteps={fullSteps} />;
  if (node.kind !== "goal" && node.kind !== "need") return null;
  const under = idsUnder(nodes, node.id);
  const list = hyps.filter((h) => under.has(h.id));
  if (list.length === 0) return null;
  return <HypList title={node.kind === "need" ? "この課題の仮説" : "この目標につながる仮説"} hyps={list} />;
}
