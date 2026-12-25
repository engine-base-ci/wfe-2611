"use client";
// 仮説と施策 /hypotheses の見た目（K-2002）。入力は props だけ（口を呼ばない）。元の下絵 06_mockup/v1/v1-hypotheses.html の 検証の表・タイムライン・採ったあと。
//   その場の切り替えは部品が持つ（検証の表／タイムライン＝Tabs・タイムラインの行を選ぶ＝timeline の TimelinePanel）。
import { FlaskConical, Plus, Sparkles } from "lucide-react";
import { Button, Callout, Empty, NoAccess, Table, Tabs, type BadgeTone, type Column } from "@/components/k";
import { PageBody, PageHeader, Row, Section, TextLink } from "@/components/k";
import { ToneBadge } from "@/features/V2/parts";
import { Card, KV, Note, Split, Stack, Stat, Text } from "@/features/V2/parts";
import { TimelinePanel, type TimelineData } from "./timeline";
import "./hypotheses.css";

export type HypStatus = "candidate" | "running" | "worked" | "failed" | "unknown";
export type HypTab = "table" | "timeline";

export interface HypStep {
  title: string;
  note: string;
}

export interface Hypothesis {
  key: string;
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
  due: string;
  judged: boolean;
  who: string;
  goal: string;
  steps: readonly HypStep[];
}

export interface HypCount {
  status: HypStatus;
  count: number;
}

export interface AiSuggest {
  /** 「高本AI」のように本人の名前＋AI */
  name: string;
  text: string;
  acts: readonly string[];
}

export type HypTimeline = TimelineData;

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
}

export interface HypothesesViewProps {
  tab: HypTab;
  aiName: string;
  counts: readonly HypCount[];
  rows: readonly Hypothesis[];
  selectedKey: string;
  suggest: AiSuggest;
  timeline: HypTimeline;
  goalEditHref: string;
  /** 自分のAIが止まっている時の「直す」画面の道。無ければ帯を出さない */
  stoppedRepairHref?: string;
  /** 採ったあとの形。あれば表の代わりに出す */
  adopted?: HypAdopted;
}

const STATUS: Record<HypStatus, { label: string; tone: BadgeTone }> = {
  candidate: { label: "候補", tone: "neutral" },
  running: { label: "試している", tone: "progress" },
  worked: { label: "効いた", tone: "success" },
  failed: { label: "効かなかった", tone: "danger" },
  unknown: { label: "分からない", tone: "warning" },
};

const SUB = "1 行 1 検証。効き目は判定日に決まります。効かなかったものも消しません（同じことをまた試さないため）。";

/** 効き目の棒：真ん中が 0・右が効いた・左が効かなかった */
function Effect({ h }: { h: Hypothesis }) {
  if (h.effect === null) return <span className="k-v2hyp-sub">まだ判定していない</span>;
  const tone = h.effect < 0 ? "danger" : h.status === "unknown" ? "warning" : "success";
  return (
    <span className="k-v2hyp-eff" data-tone={tone}>
      <span className="k-v2hyp-rail">
        <progress value={h.effect < 0 ? -h.effect : 0} max={100} aria-label={`${h.title} の効き目（効かなかった側）`} />
        <progress value={h.effect > 0 ? h.effect : 0} max={100} aria-label={`${h.title} の効き目（効いた側）`} />
      </span>
      <span className="k-v2hyp-sub">{`${h.effect > 0 ? "+" : ""}${h.effect}% · 確度 ${h.confidence}`}</span>
    </span>
  );
}

const COLUMNS: Column<Hypothesis>[] = [
  {
    key: "title",
    header: "仮説 · どこから",
    cell: (h) => (
      <span className="k-v2hyp-cell">
        <span className="k-v2hyp-strong">{h.title}</span>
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
    header: "実コスト",
    num: true,
    cell: (h) => (
      <span className="k-v2hyp-cell">
        <span>{h.cost}</span>
        <span className="k-v2hyp-sub">{`予算 ${h.budget}`}</span>
      </span>
    ),
  },
  { key: "due", header: "判定", cell: (h) => `${h.due} ${h.judged ? "判定済" : "判定"}` },
];

/** 選んだ仮説の 1 件の中身（横の欄）。操作は状態で変わる：候補＝採る・採らない／効いた＝タイムライン・目標に反映／ほか＝直す・やめる */
function HypDetail({ h, goalEditHref }: { h: Hypothesis; goalEditHref: string }) {
  return (
    <Card title={h.title}>
      <Note>{`${STATUS[h.status].label} · ${h.who}`}</Note>
      <Text>{h.measure}</Text>
      <Note>手順</Note>
      <ol className="k-v2hyp-steps">
        {h.steps.map((s) => (
          <li key={s.title}>
            <span className="k-v2hyp-strong">{s.title}</span>
            <span className="k-v2hyp-sub">{s.note}</span>
          </li>
        ))}
      </ol>
      <KV
        items={[
          { k: "見る数字", v: `${h.metric}：${h.now} → ${h.target}` },
          {
            k: "効き目",
            v: h.effect === null ? "まだ" : `${h.effect > 0 ? "+" : ""}${h.effect}%（確度 ${h.confidence}）`,
          },
          { k: "予算／実コスト", v: `${h.budget} ／ ${h.cost}` },
          { k: "判定", v: `${h.due}${h.judged ? " 判定済" : ""}` },
          { k: "目標", v: h.goal },
        ]}
      />
      {h.status === "candidate" ? (
        <Row>
          <Button variant="primary">採る（施策とタスクに落とす）</Button>
          <Button variant="ghost">採らない</Button>
        </Row>
      ) : h.status === "worked" ? (
        <Row>
          <Button variant="outlined">タイムラインで見る</Button>
          <a className="k-btn" data-variant="ghost" data-size="md" href={goalEditHref}>
            目標に反映する
          </a>
        </Row>
      ) : (
        <Row>
          <Button variant="outlined">施策を直す</Button>
          <Button variant="ghost">やめる</Button>
        </Row>
      )}
    </Card>
  );
}

function AiCard({ ai }: { ai: AiSuggest }) {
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

function TablePanel(p: HypothesesViewProps) {
  const selected = p.rows.find((h) => h.key === p.selectedKey) ?? p.rows[0];
  return (
    <Stack>
      <div className="k-v2hyp-stats">
        {p.counts.map((c) => (
          <Card key={c.status} label={STATUS[c.status].label}>
            <Stat label={STATUS[c.status].label} value={c.count} />
          </Card>
        ))}
      </div>
      <Split
        main={
          <Table
            caption="仮説と施策の検証の表"
            columns={COLUMNS}
            rows={[...p.rows]}
            rowKey={(h) => h.key}
            rowAttrs={(h) => ({ "data-picked": h.key === selected?.key ? "true" : undefined })}
          />
        }
        side={selected ? <HypDetail h={selected} goalEditHref={p.goalEditHref} /> : null}
      />
      <AiCard ai={p.suggest} />
    </Stack>
  );
}

function AdoptedBody({ a }: { a: HypAdopted }) {
  return (
    <Section title="採ったあと">
      <Stack>
        <Card tone="success" title={a.title}>
          <Text>施策とタスクまで落としました。</Text>
        </Card>
        <Table
          caption="採った仮説から落ちたもの"
          columns={[
            { key: "what", header: "落ちたもの", cell: (r: AdoptedItem) => r.what },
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
        <AdoptedBody a={p.adopted} />
      ) : (
        <Section label="仮説と施策の一覧">
          <Tabs
            label="見方"
            defaultValue={p.tab}
            items={[
              { value: "table", label: "検証の表", panel: <TablePanel {...p} /> },
              {
                value: "timeline",
                label: "タイムライン",
                panel: (
                  <TimelinePanel
                    label="施策のタイムライン"
                    note="始めた日・予算・検証の時期。行を押すと横に詳細が出ます。効いたかは検証の時期に判定します。"
                    data={p.timeline}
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
