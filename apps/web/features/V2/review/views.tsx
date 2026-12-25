// ふりかえり /review の見た目（K-2002）。入力は props だけ（口を呼ばない）。元の下絵 06_mockup/v1/v1-review.html の 月次・四半期・繰り越し。
import type { ReactNode } from "react";
import { ClipboardList, FlaskConical, Sparkles } from "lucide-react";
import { Badge, Callout, Empty, NoAccess, type BadgeTone } from "@/components/k";
import { PageBody, PageHeader, Row, Section, Table, Tabs, TextLink } from "@/components/k";
import { Card, Grid, Item, List, Note, Text } from "@/features/V2/parts";
import "./review.css";

export type ReviewTab = "monthly" | "quarterly" | "carry";
export type DiffTone = "danger" | "success";

export interface DiffRow {
  key: string;
  goal: string;
  /** 降ろした数 */
  target: string;
  /** 積み上がった数 */
  actual: string;
  diff: string;
  tone: DiffTone;
}

export interface Factor {
  key: string;
  verdict: string;
  tone: BadgeTone;
  title: string;
  note: string;
}

export interface MonthlyReview {
  title: string;
  writtenBy: string;
  rows: readonly DiffRow[];
  readingTitle: string;
  reading: string;
  factors: readonly Factor[];
}

export interface QuarterRow {
  key: string;
  goal: string;
  target: string;
  actual: string;
  rate: string;
}

export interface QuarterlyReview {
  title: string;
  rows: readonly QuarterRow[];
  reading: string;
}

export interface CarryRow {
  key: string;
  goal: string;
  prev: string;
  short: string;
  next: string;
  rest: string;
  outlook: string;
  tone: BadgeTone;
}

export interface CarryReview {
  rows: readonly CarryRow[];
  reading: string;
  goalEditHref: string;
}

export interface ReviewViewProps {
  tab: ReviewTab;
  /** 「高本AI」のように本人の名前＋AI */
  aiName: string;
  monthly: MonthlyReview;
  quarterly: QuarterlyReview;
  carry: CarryReview;
  /** 自分のAIが止まっている時の「直す」画面の道。無ければ帯を出さない */
  stoppedRepairHref?: string;
}

function sub(aiName: string) {
  return `なぜ届いた／届かなかったかを、${aiName}が書いた差分と要因で読みます。`;
}

function SeeHypotheses() {
  return (
    <a className="k-btn" data-variant="primary" data-size="md" href="/hypotheses">
      <FlaskConical aria-hidden="true" size={16} />
      仮説を見る
    </a>
  );
}

function AiRead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card tone="ai" title={title} acts={<Sparkles aria-hidden="true" size={16} />}>
      {children}
    </Card>
  );
}

function Monthly({ m }: { m: MonthlyReview }) {
  return (
    <Grid cols={2}>
      <Card title={m.title}>
        <Note>{m.writtenBy}</Note>
        <Table
          caption="降ろした数と積み上がった数の差"
          columns={[
            { key: "goal", header: "目標", cell: (r: DiffRow) => r.goal },
            { key: "target", header: "降ろした", num: true, cell: (r: DiffRow) => r.target },
            { key: "actual", header: "積み上がった", num: true, cell: (r: DiffRow) => r.actual },
            {
              key: "diff",
              header: "差",
              num: true,
              cell: (r: DiffRow) => (
                <span className="k-v2rev-diff" data-tone={r.tone}>
                  {r.diff}
                </span>
              ),
            },
          ]}
          rows={[...m.rows]}
          rowKey={(r) => r.key}
        />
        <AiRead title={m.readingTitle}>
          <Text>{m.reading}</Text>
        </AiRead>
      </Card>
      <Card title="要因の候補">
        <Note>効いた／効かなかった</Note>
        <List label="要因の候補">
          {m.factors.map((f) => (
            <Item key={f.key} title={f.title} note={f.note} side={<Badge tone={f.tone}>{f.verdict}</Badge>} />
          ))}
        </List>
      </Card>
    </Grid>
  );
}

function Quarterly({ q, aiName }: { q: QuarterlyReview; aiName: string }) {
  return (
    <Card title={q.title}>
      <Table
        caption="四半期の目標と達成"
        columns={[
          { key: "goal", header: "目標", cell: (r: QuarterRow) => r.goal },
          { key: "target", header: "降ろした", num: true, cell: (r: QuarterRow) => r.target },
          { key: "actual", header: "積み上がった", num: true, cell: (r: QuarterRow) => r.actual },
          { key: "rate", header: "達成", num: true, cell: (r: QuarterRow) => r.rate },
        ]}
        rows={[...q.rows]}
        rowKey={(r) => r.key}
      />
      <AiRead title={aiName}>
        <Text>{q.reading}</Text>
      </AiRead>
    </Card>
  );
}

function Carry({ c, aiName }: { c: CarryReview; aiName: string }) {
  return (
    <Card title="未達の繰り越し">
      <Note>月の未達は翌月に上乗せして四半期を守ります。守れないなら見直しを提案します。</Note>
      <Table
        caption="未達の繰り越し"
        columns={[
          { key: "goal", header: "目標", cell: (r: CarryRow) => r.goal },
          { key: "prev", header: "8月", cell: (r: CarryRow) => r.prev },
          { key: "short", header: "未達", num: true, cell: (r: CarryRow) => r.short },
          { key: "next", header: "9月（上乗せ後）", cell: (r: CarryRow) => r.next },
          { key: "rest", header: "10月（残り）", cell: (r: CarryRow) => r.rest },
          { key: "outlook", header: "守れるか", cell: (r: CarryRow) => <Badge tone={r.tone}>{r.outlook}</Badge> },
        ]}
        rows={[...c.rows]}
        rowKey={(r) => r.key}
      />
      <AiRead title={aiName}>
        <Text>{c.reading}</Text>
        <Row>
          <a className="k-btn" data-variant="outlined" data-size="md" href={c.goalEditHref}>
            目標の改訂を見る
          </a>
          <a className="k-btn" data-variant="ghost" data-size="md" href="/hypotheses">
            経路を足す案
          </a>
        </Row>
      </AiRead>
    </Card>
  );
}

export function ReviewView(p: ReviewViewProps) {
  return (
    <PageBody labelledBy="review-title">
      <PageHeader id="review-title" title="ふりかえり" sub={sub(p.aiName)} actions={<SeeHypotheses />} />
      {p.stoppedRepairHref ? (
        <Callout tone="warn" title="自分のAIは止まっています">
          書き終わったふりかえりはそのまま読めます。自分のAIが新しい差分と要因を書く部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stoppedRepairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      <Section label="ふりかえりの中身">
        <Tabs
          label="期間"
          defaultValue={p.tab}
          items={[
            { value: "monthly", label: "月次", panel: <Monthly m={p.monthly} /> },
            { value: "quarterly", label: "四半期", panel: <Quarterly q={p.quarterly} aiName={p.aiName} /> },
            {
              value: "carry",
              label: "繰り越し",
              panel: <Carry c={p.carry} aiName={p.aiName} />,
            },
          ]}
        />
      </Section>
    </PageBody>
  );
}

export interface ReviewEmptyViewProps {
  aiName: string;
}

/** ふりかえりがまだ 1 つも無い（最初の月が終わる前） */
export function ReviewEmptyView({ aiName }: ReviewEmptyViewProps) {
  return (
    <PageBody labelledBy="review-title">
      <PageHeader id="review-title" title="ふりかえり" sub={sub(aiName)} />
      <Empty title="まだふりかえりがありません" icon={<ClipboardList size={24} />} action={<SeeHypotheses />}>
        {`月が終わると、${aiName}が降ろした数と積み上がった数の差と、要因の候補を書いてここに並べます。`}
      </Empty>
    </PageBody>
  );
}

/** 見る役でない人（担当者）が開いた */
export function ReviewNoAccessView() {
  return (
    <PageBody labelledBy="review-title">
      <PageHeader id="review-title" title="ふりかえり" />
      <NoAccess acts={["/today"]} />
    </PageBody>
  );
}
