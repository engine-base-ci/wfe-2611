"use client";
// ふりかえり /review の見た目（K-2002）。入力は props だけ（口を呼ばない）。
//   本文は共通の部品「ゴールの木と右の詳細」（features/V2/goals/tree.tsx の TreeSplit）。期間（月次・四半期・繰り越し）を替えると、木の行の札と数がその期間の結果に替わる。
//   木の頭＝その期間のまとめ（達成・未達の数と自分のAIの読み）。右の面＝選んだ行の「数の差」「自分のAIの読み」「要因の候補」。
//   「見せる相手」の小窓（仮の案）：いつ＝管理者が頭の「見せる相手」を押した時／形＝期間 × 役の表とチェック／押した後＝「保存する」で閉じ、次に開いた人から効く。
import { useState } from "react";
import { ClipboardList, Eye, FlaskConical, Sparkles } from "lucide-react";
import {
  Dialog,
  Badge,
  Button,
  Callout,
  Checkbox,
  Empty,
  NoAccess,
  PageBody,
  PageHeader,
  Section,
  Tabs,
  TextLink,
  type BadgeTone,
} from "@/components/k";
import { TreeSplit, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Card, Item, KV, List, Note, Stat, Text } from "@/features/V2/parts";
import "./review.css";

export type ReviewTab = "monthly" | "quarterly" | "carry";
export type DiffTone = "danger" | "success";
export type TallyTone = "danger" | "success" | "warning";

/** 選んだ行の数の差（目標値・実績・差） */
export interface RowDiff {
  target: string;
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

/** 未達の繰り越しの 1 行（木の下の表と、右の面の値の並びが同じ物を使う） */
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

/** 右の面に足す、行ごとのふりかえりの中身 */
export interface RowReview {
  diff?: RowDiff;
  carry?: CarryRow;
  /** 自分のAIの読み（題と文） */
  reading?: { title: string; text: string };
  factors?: readonly Factor[];
}

export interface Tally {
  key: string;
  label: string;
  value: number;
  tone: TallyTone;
}

/** 1 つの期間（月次・四半期・繰り越し）のふりかえり */
export interface PeriodReview {
  tab: ReviewTab;
  /** タブの字（「月次」） */
  tabLabel: string;
  /** 木の頭の題（「8月のふりかえり」） */
  title: string;
  writtenBy: string;
  /** 達成・未達の数 */
  tally: readonly Tally[];
  /** 自分のAIの読みの 1〜2 行 */
  summary: string;
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  rows: Readonly<Record<string, RowReview>>;
  selectedId: string;
  /** 数の列の見出し */
  numbersLabel: string;
  /** 繰り越しの一覧（木の下の表）。無ければ出さない */
  carryTable?: { note: string; rows: readonly CarryRow[] };
}

export interface ShareCell {
  on: boolean;
  /** どこまで見せるか（「全部」「自分のグループ」「自分の分だけ」「見せない」） */
  scope: string;
  /** 変えられない（管理者はいつも見える） */
  locked: boolean;
}

export interface ShareRow {
  key: string;
  label: string;
  /** roles と同じ順 */
  cells: readonly ShareCell[];
}

/** 「見せる相手」の設定（仮の案） */
export interface ShareSettings {
  draftTitle: string;
  draftNote: string;
  roles: readonly string[];
  rows: readonly ShareRow[];
  notes: readonly string[];
}

export interface ReviewViewProps {
  tab: ReviewTab;
  /** 「高本AI」のように本人の名前＋AI */
  aiName: string;
  /** 見せる期間（その人に見せてよい物だけ） */
  periods: readonly PeriodReview[];
  /** 自分のAIが止まっている時の「直す」画面の道。無ければ帯を出さない */
  stoppedRepairHref?: string;
  /** 「見せる相手」の設定。管理者にだけ渡す（無ければボタンを出さない） */
  share?: ShareSettings;
  /** 「見せる相手」の小窓を開いた形 */
  shareOpen?: boolean;
  /** まだ決まっていない見え方の帯（「仮の案」） */
  draft?: { title: string; text: string };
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

/** 木の頭：その期間のまとめ（題・書いた人・達成と未達の数・自分のAIの読み） */
function Summary({ r, aiName }: { r: PeriodReview; aiName: string }) {
  return (
    <div className="k-v2rev-sum">
      <div className="k-v2rev-sum-head">
        <h2 className="k-v2rev-sum-title">{r.title}</h2>
        <Note>{r.writtenBy}</Note>
      </div>
      <div className="k-v2rev-tally">
        {r.tally.map((t) => (
          <Stat key={t.key} label={t.label} value={t.value} tone={t.tone} />
        ))}
      </div>
      <p className="k-v2rev-sum-read">
        <Sparkles aria-hidden="true" size={16} />
        <span>
          <strong>{aiName}</strong>
          {r.summary}
        </span>
      </p>
    </div>
  );
}

function Diffs({ d }: { d: RowDiff }) {
  return (
    <div className="k-v2tree-sec">
      <h3 className="k-v2tree-sec-title">数の差</h3>
      <dl className="k-v2rev-diffs" data-tone={d.tone}>
        <div>
          <dt>目標値</dt>
          <dd>{d.target}</dd>
        </div>
        <div>
          <dt>実績</dt>
          <dd>{d.actual}</dd>
        </div>
        <div data-diff="true">
          <dt>差</dt>
          <dd>{d.diff}</dd>
        </div>
      </dl>
    </div>
  );
}

function CarryFacts({ c }: { c: CarryRow }) {
  return (
    <div className="k-v2tree-sec">
      <h3 className="k-v2tree-sec-title">繰り越し</h3>
      <KV
        items={[
          { k: "8月", v: c.prev },
          { k: "未達", v: c.short },
          { k: "9月（上乗せ後）", v: c.next },
          { k: "10月（残り）", v: c.rest },
          { k: "守れるか", v: <Badge tone={c.tone}>{c.outlook}</Badge> },
        ]}
      />
    </div>
  );
}

/** 右の面に足す中身：数の差・繰り越し・自分のAIの読み・要因の候補 */
function RowExtra({ x }: { x: RowReview }) {
  return (
    <>
      {x.diff ? <Diffs d={x.diff} /> : null}
      {x.carry ? <CarryFacts c={x.carry} /> : null}
      {x.reading ? (
        <Card tone="ai" title={x.reading.title} acts={<Sparkles aria-hidden="true" size={16} />}>
          <Text>{x.reading.text}</Text>
        </Card>
      ) : null}
      {x.factors && x.factors.length > 0 ? (
        <div className="k-v2tree-sec">
          <h3 className="k-v2tree-sec-title">
            要因の候補
            <span className="k-v2tree-sec-count">効いた／効かなかった</span>
          </h3>
          <List label="要因の候補">
            {x.factors.map((f) => (
              <Item key={f.key} title={f.title} note={f.note} side={<Badge tone={f.tone}>{f.verdict}</Badge>} />
            ))}
          </List>
        </div>
      ) : null}
    </>
  );
}

function CarryTable({ note, rows }: { note: string; rows: readonly CarryRow[] }) {
  return (
    <Card title="未達の繰り越し">
      <Note>{note}</Note>
      <ListTable
        label="未達の繰り越し"
        columns={[
          { key: "goal", header: "目標", wrap: true, cell: (r: CarryRow) => r.goal },
          { key: "prev", header: "8月", cell: (r: CarryRow) => r.prev },
          { key: "short", header: "未達", num: true, cell: (r: CarryRow) => r.short },
          { key: "next", header: "9月（上乗せ後）", cell: (r: CarryRow) => r.next },
          { key: "rest", header: "10月（残り）", cell: (r: CarryRow) => r.rest },
          { key: "outlook", header: "守れるか", cell: (r: CarryRow) => <Badge tone={r.tone}>{r.outlook}</Badge> },
        ]}
        rows={[...rows]}
        rowKey={(r) => r.key}
      />
    </Card>
  );
}

/** 1 つの期間：木と右の面。繰り越しは木の下に一覧の表 */
function Period({ r, aiName }: { r: PeriodReview; aiName: string }) {
  return (
    <div className="k-v2rev-period">
      <TreeSplit
        label={`${r.title}の木`}
        nodes={r.nodes}
        details={r.details}
        selectedId={r.selectedId}
        numbersLabel={r.numbersLabel}
        tools={<Summary r={r} aiName={aiName} />}
        extra={(n) => {
          const x = r.rows[n.id];
          return x ? <RowExtra x={x} /> : null;
        }}
      />
      {r.carryTable ? <CarryTable note={r.carryTable.note} rows={r.carryTable.rows} /> : null}
    </div>
  );
}

/** 「見せる相手」の小窓（仮の案）：期間 × 役の表 */
function ShareDialog({ s, onClose }: { s: ShareSettings; onClose: () => void }) {
  const columns: ListColumn<ShareRow>[] = [
    { key: "what", header: "ふりかえり", cell: (r: ShareRow) => r.label },
    ...s.roles.map((role, i) => ({
      key: `role-${i}`,
      header: role,
      cell: (r: ShareRow) => {
        const c = r.cells[i];
        if (!c) return null;
        return (
          <Checkbox
            size="sm"
            defaultChecked={c.on}
            disabled={c.locked}
            aria-label={`${r.label}を${role}に見せる（${c.scope}）`}
          >
            {c.scope}
          </Checkbox>
        );
      },
    })),
  ];
  return (
    <Dialog
      title="ふりかえりを見せる相手"
      size="connect"
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            やめる
          </Button>
          <Button onClick={onClose}>保存する</Button>
        </>
      }
    >
      <div className="k-v2rev-share">
        <Callout tone="warn" title={s.draftTitle}>
          {s.draftNote}
        </Callout>
        <ListTable label="期間ごとの見せる相手" columns={columns} rows={[...s.rows]} rowKey={(r) => r.key} />
        <ul className="k-v2rev-share-notes">
          {s.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

export function ReviewView(p: ReviewViewProps) {
  const shown = p.periods.some((r) => r.tab === p.tab) ? p.tab : p.periods[0]?.tab;
  const [shareOpen, setShareOpen] = useState(p.shareOpen ?? false);
  return (
    <PageBody labelledBy="review-title">
      <PageHeader
        id="review-title"
        title="ふりかえり"
        sub={sub(p.aiName)}
        actions={
          <>
            {p.share ? (
              <Button variant="outlined" icon={<Eye size={16} />} onClick={() => setShareOpen(true)}>
                見せる相手
              </Button>
            ) : null}
            <SeeHypotheses />
          </>
        }
      />
      {p.draft ? (
        <Callout tone="warn" title={p.draft.title}>
          {p.draft.text}
        </Callout>
      ) : null}
      {p.stoppedRepairHref ? (
        <Callout tone="warn" title="自分のAIは止まっています">
          書き終わったふりかえりはそのまま読めます。自分のAIが新しい差分と要因を書く部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stoppedRepairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      <Section label="ふりかえりの中身">
        <Tabs
          label="期間"
          {...(shown ? { defaultValue: shown } : {})}
          items={p.periods.map((r) => ({
            value: r.tab,
            label: r.tabLabel,
            panel: <Period r={r} aiName={p.aiName} />,
          }))}
        />
      </Section>
      {p.share && shareOpen ? <ShareDialog s={p.share} onClose={() => setShareOpen(false)} /> : null}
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
        {`月が終わると、${aiName}が目標値と実績の差と、要因の候補を書いてここに並べます。`}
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
