"use client";
// 目標を改訂する /goals/:id/edit（K-2003）。見た目だけ（入力は props・口を呼ばない）。
//   区画：改訂（欄と逆算の案）・無くす／終える・下への影響・版の履歴（タブ）
//   表はチケットの一覧と同じ表（ListTable）。紐づいているものは種類で絞り込み・内容で検索。逆算の案・下への影響・版の履歴は数行を通して読む表なので検索なし
import { Ban, Check } from "lucide-react";
import { Badge, Band, Button, Callout, PageBody } from "@/components/k";
import { PageHeader, TextField, TextLink, Row, Tabs } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Card, Grid, Note, Stack, Text } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type EditTab = "revise" | "end" | "impact" | "history";

/** 逆算の案の 1 段（層ごと） */
export interface CascadeRow {
  id: string;
  layer: string;
  /** 変わる中身（例「受注 10 件 → 12 件」） */
  changes: readonly string[];
  /** 誰が決める・合意するか */
  who: string;
}
export interface ImpactAllocRow {
  id: string;
  layer: string;
  who: string;
  now: string;
  next: string;
}
export interface ImpactTaskRow {
  id: string;
  title: string;
  owner: string;
  mark: string;
}
export type LinkedMove = "retarget" | "self" | "stop" | "keep";
/** 無くす目標に紐づいているもの */
export interface LinkedRow {
  id: string;
  kind: string;
  title: string;
  owner: string;
  /** 選べる行き先。空なら dest の字だけ出す */
  moves: readonly LinkedMove[];
  dest?: string;
}
export interface HistoryRow {
  id: string;
  version: string;
  at: string;
  what: string;
  by: string;
  tasks: string;
}
export interface ReviseDraft {
  amount: string;
  unit: string;
  reason: string;
}
export interface EndTarget {
  title: string;
  note: string;
  /** 行き先が決まっていない件数 */
  orphans: number;
}
export interface GoalEditViewProps {
  /** 直す目標の名前（例「会社 › 受注」） */
  goal: string;
  sub: string;
  /** 自分のAI の名前（例「高本AI」） */
  aiName: string;
  goalsHref: string;
  allocationHref: string;
  repairHref: string;
  draft: ReviseDraft;
  /** 主ボタンの字 */
  primary: string;
  reviseNote: string;
  cascade: readonly CascadeRow[];
  cascadeNote: string;
  impactAllocs: readonly ImpactAllocRow[];
  impactTasks: readonly ImpactTaskRow[];
  impactNote: string;
  end: EndTarget;
  linked: readonly LinkedRow[];
  history: readonly HistoryRow[];
  /** 層が無い会社（逆算は自分と AI社員の行だけ・無くす／下への影響の区画は改訂の中に畳む） */
  solo?: boolean;
  tab?: EditTab;
  aiStopped?: boolean;
}

const MOVE_LABEL: Record<LinkedMove, string> = {
  retarget: "付け替える",
  self: "自主にする",
  stop: "やめる",
  keep: "残す（効かなかった）",
};

const CASCADE_COLUMNS: ListColumn<CascadeRow>[] = [
  { key: "layer", header: "層", cell: (r) => <Badge>{r.layer}</Badge> },
  { key: "changes", header: "変わる中身", cell: (r) => r.changes.join(" ／ "), wrap: true },
  { key: "who", header: "誰が決めるか", cell: (r) => r.who, wrap: true },
];
const ALLOC_COLUMNS: ListColumn<ImpactAllocRow>[] = [
  { key: "layer", header: "層", cell: (r) => <Badge>{r.layer}</Badge> },
  { key: "who", header: "誰の", cell: (r) => r.who },
  { key: "now", header: "今", cell: (r) => r.now, num: true },
  { key: "next", header: "改訂後", cell: (r) => r.next, num: true },
];
const TASK_COLUMNS: ListColumn<ImpactTaskRow>[] = [
  { key: "title", header: "やること", cell: (r) => r.title },
  { key: "owner", header: "担当", cell: (r) => r.owner },
  { key: "mark", header: "印", cell: (r) => <Badge tone="warning">{r.mark}</Badge> },
];
const LINKED_COLUMNS: ListColumn<LinkedRow>[] = [
  { key: "kind", header: "種類", cell: (r) => <Badge>{r.kind}</Badge> },
  { key: "title", header: "内容", cell: (r) => r.title },
  { key: "owner", header: "担当", cell: (r) => r.owner },
  {
    key: "dest",
    header: "行き先",
    cell: (r) =>
      r.moves.length === 0 ? (
        (r.dest ?? "—")
      ) : (
        <Row>
          {r.moves.map((m, i) => (
            <Button
              key={m}
              size="sm"
              variant={i === 0 ? "outlined" : "ghost"}
              aria-label={`${r.title} を${MOVE_LABEL[m]}`}
            >
              {MOVE_LABEL[m]}
            </Button>
          ))}
        </Row>
      ),
  },
];
const HISTORY_COLUMNS: ListColumn<HistoryRow>[] = [
  { key: "version", header: "版", cell: (r) => r.version },
  { key: "at", header: "いつ", cell: (r) => r.at },
  { key: "what", header: "何を", cell: (r) => r.what },
  { key: "by", header: "誰が", cell: (r) => r.by },
  { key: "tasks", header: "タスクへの反映", cell: (r) => r.tasks, wrap: true },
];

function RevisePanel(p: GoalEditViewProps) {
  return (
    <Stack>
      <Card title={`${p.goal} を改訂する`}>
        <Grid cols={3}>
          <TextField label="目標" name="amount" defaultValue={p.draft.amount} inputMode="numeric" />
          <TextField label="単位" name="unit" defaultValue={p.draft.unit} />
          <TextField label="なぜ変えるか（版に残る）" name="reason" defaultValue={p.draft.reason} />
        </Grid>
        <Row>
          <Button icon={<Check size={16} />}>{p.primary}</Button>
          <TextLink href={p.goalsHref}>やめる</TextLink>
        </Row>
        <Note>{p.reviseNote}</Note>
      </Card>
      <Card
        title="逆算の案"
        acts={
          <>
            <Button variant="outlined" size="sm">
              この案で配る
            </Button>
            <Button variant="ghost" size="sm" disabled={p.aiStopped}>
              案を変えてもらう
            </Button>
          </>
        }
      >
        <Note>{p.cascadeNote}</Note>
        <ListTable label="逆算の案" columns={CASCADE_COLUMNS} rows={p.cascade} rowKey={(r) => r.id} />
        <Row>
          <TextLink href={p.allocationHref}>自分で配り直す</TextLink>
        </Row>
      </Card>
    </Stack>
  );
}

function EndPanel(p: GoalEditViewProps) {
  return (
    <Stack>
      <Card title={p.end.title}>
        <Text>{p.end.note}</Text>
        <Note>消しません。終了日を付けて残します。</Note>
      </Card>
      <ListTable
        label="紐づいているもの（行き先を決めるまで赤で残る）"
        columns={LINKED_COLUMNS}
        rows={p.linked}
        rowKey={(r) => r.id}
        groups={[
          {
            label: "種類",
            options: [...new Set(p.linked.map((r) => r.kind))].map((k) => ({ value: k, label: k })),
            of: (r) => r.kind,
          },
        ]}
        search={{ label: "内容・担当で探す", text: (r) => `${r.title} ${r.owner}` }}
      />
      {p.end.orphans > 0 ? (
        <Callout tone="danger" title={`行き先のないもの ${p.end.orphans} 件`}>
          決める前でも目標は終了できますが、決めるまで赤で残ります。
        </Callout>
      ) : null}
      <Row>
        <Button variant="danger" icon={<Ban size={16} />}>
          終了する
        </Button>
        <Button variant="outlined" disabled={p.aiStopped}>
          {p.aiName}の振り分け案でまとめて決める
        </Button>
      </Row>
    </Stack>
  );
}

function ImpactPanel(p: GoalEditViewProps) {
  return (
    <Stack>
      <Note>直すと、誰の配分と、どのタスクが変わるか</Note>
      <ListTable label="配分" columns={ALLOC_COLUMNS} rows={p.impactAllocs} rowKey={(r) => r.id} />
      <ListTable label="紐づくタスク（印が付く）" columns={TASK_COLUMNS} rows={p.impactTasks} rowKey={(r) => r.id} />
      <Callout tone="warn">{p.impactNote}</Callout>
    </Stack>
  );
}

export function GoalEditView(p: GoalEditViewProps) {
  const items = [
    { value: "revise", label: `改訂 · 逆算の案 ${p.cascade.length}`, panel: <RevisePanel {...p} /> },
    ...(p.solo
      ? []
      : [
          { value: "end", label: "無くす・終える", panel: <EndPanel {...p} /> },
          { value: "impact", label: "下への影響", panel: <ImpactPanel {...p} /> },
        ]),
    {
      value: "history",
      label: `版の履歴 ${p.history.length}`,
      panel: (
        <Stack gap="sm">
          <Note>この目標が、いつ・誰の手で・どう変わり、タスクにどう反映されたかを版ごとに見ます。</Note>
          <ListTable label="版の履歴" columns={HISTORY_COLUMNS} rows={p.history} rowKey={(r) => r.id} />
        </Stack>
      ),
    },
  ];
  return (
    <PageBody labelledBy="goal-edit-title">
      <PageHeader
        id="goal-edit-title"
        title="目標を改訂する"
        sub={`${p.goal} の数字を直し、下への配り直しを決めます · ${p.sub}`}
        actions={<TextLink href={p.goalsHref}>目標に戻る</TextLink>}
      />
      {p.aiStopped ? (
        <Band
          tone="wait"
          title="AI は止まっています"
          sub="改訂と行き先を決めることは人の手でできます。逆算の案と振り分けの案を出し直す部分だけ止まっています。"
          acts={<TextLink href={p.repairHref}>止まっているものを直す</TextLink>}
        />
      ) : null}
      <TabsScroll>
        <Tabs label="改訂の区画" items={items} defaultValue={p.tab ?? "revise"} />
      </TabsScroll>
    </PageBody>
  );
}
