"use client";
// 自分の目標 /my-progress の見た目だけの部品（K-2001）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   本文は共通の部品（features/V2/goals/tree の TreeSplit）：左に 1 本の木（ほかの人の分は薄く・自分の分に「あなた」の札）、右の細い面に選んだ行の中身。
//   この画面が足す物：木の上の自分の数の要約・木の上の道具（全員／自分の分だけ・期・検索）・右の面の「自分の AI社員への配分」。
import { Target } from "lucide-react";
import { Badge, Button, Callout, Empty, PageBody, PageHeader, SearchField, Section } from "@/components/k";
import { TextLink } from "@/components/k";
import { TreeSplit, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Bar, Card, Grid, Note, Stack, Stat } from "@/features/V2/parts";

const TITLE_ID = "my-progress-title";

/** 木の上に出す、自分の数の要約の 1 つ */
export interface SummaryStatData {
  id: string;
  label: string;
  value: string;
  note?: string;
  tone?: "danger" | "success" | "warning";
}
/** 自分の AI社員に配った 1 行 */
export interface AiStaffShareData {
  id: string;
  name: string;
  goal: string;
  target: string;
  actual: string;
}
/** 右の面に足す「自分の AI社員への配分」（行の id ごと）。rows が空なら empty の説明を出す */
export interface AiShareData {
  rows: readonly AiStaffShareData[];
  /** 配り直す先（本物の道） */
  href: string;
  /** 自分の AI社員がいない時の説明 */
  empty: string;
}
export interface MyProgressViewProps {
  /** 見ている人の立場の説明 */
  lead: string;
  /** 期の字（「今期 2026 年 7〜9月 · 9/10 時点」） */
  period: string;
  /** 木に載せている範囲：全員の分／自分の分だけ */
  scope: "all" | "mine";
  summary: readonly SummaryStatData[];
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  /** 最初に選ばれている行 */
  selectedId: string;
  /** 最初に閉じている親 */
  closedIds: readonly string[];
  /** 行の「…」の中身 */
  rowMenu: readonly string[];
  aiShares: Readonly<Record<string, AiShareData>>;
  /** AI が止まっている時の知らせ */
  stopped?: { text: string; link: { label: string; href: string } };
}

const AI_COLS: ListColumn<AiStaffShareData>[] = [
  { key: "name", header: "AI社員", cell: (r) => r.name },
  { key: "goal", header: "目標", wrap: true, cell: (r) => r.goal },
  { key: "target", header: "目標値", cell: (r) => r.target, num: true },
  { key: "actual", header: "実績", cell: (r) => r.actual, num: true },
];

/** 右の面に足す：自分の AI社員への配分（表と「配り直す」。いなければ説明） */
function AiShare({ share }: { share: AiShareData }) {
  if (share.rows.length === 0)
    return (
      <Card tone="quiet" title="自分の AI社員はまだいません">
        <Note>{share.empty}</Note>
      </Card>
    );
  return (
    <Card title="自分の AI社員への配分" acts={<TextLink href={share.href}>配り直す</TextLink>}>
      <ListTable label="自分の AI社員に配った分" columns={AI_COLS} rows={[...share.rows]} rowKey={(r) => r.id} />
    </Card>
  );
}

/** 木の上の道具：全員／自分の分だけ・期・検索 */
function Tools({ scope, period }: { scope: MyProgressViewProps["scope"]; period: string }) {
  return (
    <Bar
      left={
        <>
          <Button size="sm" variant={scope === "all" ? "secondary" : "ghost"} aria-pressed={scope === "all"}>
            全員
          </Button>
          <Button size="sm" variant={scope === "mine" ? "secondary" : "ghost"} aria-pressed={scope === "mine"}>
            自分の分だけ
          </Button>
          <Note>{period}</Note>
        </>
      }
      right={<SearchField label="目標・タスクを探す" />}
    />
  );
}

/** 自分の目標：1 本の木の中の自分の分（配られた分・月のゴール・自主目標・AI社員への配分・タスク）と、選んだ行の中身 */
export function MyProgressView(p: MyProgressViewProps) {
  const cols = p.summary.length >= 4 ? 4 : p.summary.length === 3 ? 3 : 2;
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="自分の目標"
        sub="配られた分の進み・自主目標・自分の AI社員への配分を、本人がここで管理します"
        actions={<Button>自主目標を足す</Button>}
      />
      <Stack gap="lg">
        {p.stopped ? (
          <Callout tone="warn" title="AI は止まっています">
            {p.stopped.text} <TextLink href={p.stopped.link.href}>{p.stopped.link.label}</TextLink>
          </Callout>
        ) : null}
        <Stack gap="sm">
          <Card label="自分の数の要約">
            <Grid cols={cols}>
              {p.summary.map((s) => (
                <Stat
                  key={s.id}
                  label={s.label}
                  value={s.value}
                  {...(s.note ? { note: s.note } : {})}
                  {...(s.tone ? { tone: s.tone } : {})}
                />
              ))}
            </Grid>
          </Card>
          <Note>{p.lead}</Note>
        </Stack>
        <TreeSplit
          label="自分の目標の木"
          nodes={p.nodes}
          details={p.details}
          selectedId={p.selectedId}
          closedIds={p.closedIds}
          dimOthers
          tools={<Tools scope={p.scope} period={p.period} />}
          rowMenu={p.rowMenu}
          addLabel="下に足す"
          extra={(node) => {
            const share = p.aiShares[node.id];
            return share ? <AiShare share={share} /> : null;
          }}
        />
      </Stack>
    </PageBody>
  );
}

export interface SharedDealData {
  id: string;
  deal: string;
  stage: string;
  next: string;
}

/** 閲覧のみの人：共有された案件の進みだけ（目標・タスク・金額は出ない） */
export function MyProgressViewerView({ deals, note }: { deals: readonly SharedDealData[]; note: string }) {
  const cols: ListColumn<SharedDealData>[] = [
    { key: "deal", header: "案件", wrap: true, cell: (r) => r.deal },
    { key: "stage", header: "段階", cell: (r) => r.stage },
    { key: "next", header: "次の予定", cell: (r) => r.next },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="自分の目標" actions={<Badge>閲覧のみ</Badge>} />
      <Section title={`共有された案件の進み（${deals.length}件）`}>
        <ListTable label="共有された案件の進み" columns={cols} rows={[...deals]} rowKey={(r) => r.id} />
        <Note>{note}</Note>
      </Section>
    </PageBody>
  );
}

/** まだ配分が無い（本番のデータが入る前） */
export function MyProgressEmptyView({ body }: { body: string }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="自分の目標" />
      <Empty
        title="まだ配分がありません"
        icon={<Target aria-hidden="true" size={24} />}
        action={<Button>自主目標を足す</Button>}
      >
        {body}
      </Empty>
    </PageBody>
  );
}
