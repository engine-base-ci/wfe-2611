"use client";
// 目標の配分 /goals/:id/allocation（K-2003）。見た目だけ（入力は props・口を呼ばない）。
//   区画：配る・未配分・見せる範囲・単位の変換・配り方（タブ）。小窓：層を足す・単位を作る
//   表はチケットの一覧と同じ表（ListTable）。配る先は状態で絞り込み・名前で検索。見せる範囲・配り方は層の数だけの設定の表なので検索なし
import { ArrowRightLeft, Layers, Plus, TriangleAlert } from "lucide-react";
import { Badge, Band, Button, Callout, Dialog, Empty } from "@/components/k";
import { PageBody, PageHeader, Row, Tabs } from "@/components/k";
import { TextField, TextLink, type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { ToneBadge } from "@/features/V2/parts";
import { Card, Grid, Item, List, Meter, Note, Stack, Stat, Text } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type AllocTab = "alloc" | "unassigned" | "visibility" | "units" | "mode";
export type AllocDialog = "layer" | "unit";

export interface AllocStatus {
  label: string;
  tone: BadgeTone;
}
/** 配る先の 1 つ（人か AI社員） */
export interface AllocRow {
  id: string;
  /** 層の名前（個人・AI社員 など） */
  layer: string;
  who: string;
  /** 配る数（入力の欄の値） */
  amount: string;
  unit: string;
  /** 積み上がり（実績）と、その字 */
  done: number;
  target: number;
  doneText: string;
  status: AllocStatus;
}
export interface AllocTotal {
  label: string;
  value: string;
  note: string;
  tone?: "danger" | "success" | "warning";
}
export interface UnassignedRow {
  id: string;
  title: string;
  note: string;
  amount: string;
}
export interface VisibilityRow {
  id: string;
  layer: string;
  showTo: string;
  down: string;
  side: string;
}
export interface ConversionRow {
  id: string;
  from: string;
  to: string;
  how: string;
}
export interface ModeRow {
  id: string;
  path: string;
  base: string;
  thisGoal: string;
  agree: boolean;
}
export interface LayerDraft {
  parent: string;
  showTo: string;
}
export interface AiNoteProps {
  name: string;
  text: string;
}
export interface GoalAllocationViewProps {
  /** 配る目標の名前（例「営業 › 受注 10 件」） */
  goal: string;
  /** 見出しの下の補足（配れる人・配り方） */
  sub: string;
  /** 主ボタンの字 */
  primary: string;
  goalsHref: string;
  membersHref: string;
  repairHref: string;
  rows: readonly AllocRow[];
  totals: readonly AllocTotal[];
  unassigned: readonly UnassignedRow[];
  visibility: readonly VisibilityRow[];
  conversions: readonly ConversionRow[];
  modes: readonly ModeRow[];
  /** 層が無い会社（配る先は自分と AI社員だけ）。見せる範囲・配り方の区画は出さない */
  solo?: boolean;
  /** 最初に開く区画 */
  tab?: AllocTab;
  /** 開いている小窓 */
  dialog?: AllocDialog;
  /** 小窓「層を足す」の欄の最初の値 */
  layerDraft: LayerDraft;
  /** 自分のAI の一言（層が無い会社の配り方の案） */
  ai?: AiNoteProps;
  /** AI が止まっている（人の部分はそのまま） */
  aiStopped?: boolean;
  /** 配る目標がまだ無い */
  empty?: boolean;
}

const ALLOC_COLUMNS: ListColumn<AllocRow>[] = [
  { key: "who", header: "誰に", cell: (r) => r.who },
  { key: "layer", header: "層", cell: (r) => r.layer, wrap: true },
  {
    key: "amount",
    header: "配る数",
    cell: (r) => (
      <TextField
        label={r.unit}
        name={`amount-${r.id}`}
        defaultValue={r.amount}
        inputMode="numeric"
        aria-label={`${r.who} に配る数（${r.unit}）`}
      />
    ),
  },
  { key: "done", header: "積み上がり", cell: (r) => <Meter label={r.doneText} value={r.done} max={r.target} /> },
  { key: "status", header: "状態", cell: (r) => <ToneBadge of={r.status} /> },
];
const VIS_COLUMNS: ListColumn<VisibilityRow>[] = [
  { key: "layer", header: "層", cell: (r) => <Badge>{r.layer}</Badge> },
  { key: "showTo", header: "この層の目標を見せる相手", cell: (r) => r.showTo, wrap: true },
  { key: "down", header: "下をどこまで見るか", cell: (r) => r.down },
  { key: "side", header: "横（同じ層のほかの人）", cell: (r) => r.side },
];
const MODE_COLUMNS: ListColumn<ModeRow>[] = [
  { key: "path", header: "層", cell: (r) => r.path },
  {
    key: "base",
    header: "いつもの配り方",
    cell: (r) => <Badge tone={r.agree ? "success" : "neutral"}>{r.base}</Badge>,
  },
  { key: "thisGoal", header: "この目標", cell: (r) => r.thisGoal, wrap: true },
  {
    key: "act",
    header: "操作",
    cell: (r) => (
      <Button variant="ghost" size="sm" aria-label={`${r.path} の配り方を変える`}>
        変える
      </Button>
    ),
  },
];

function AllocPanel(p: GoalAllocationViewProps) {
  return (
    <Stack>
      <Grid cols={3}>
        {p.totals.map((t) => (
          <Stat key={t.label} label={t.label} value={t.value} note={t.note} {...(t.tone ? { tone: t.tone } : {})} />
        ))}
      </Grid>
      <ListTable
        label="配る先"
        columns={ALLOC_COLUMNS}
        rows={p.rows}
        rowKey={(r) => r.id}
        groups={[
          {
            label: "状態",
            options: [...new Set(p.rows.map((r) => r.status.label))].map((l) => ({ value: l, label: l })),
            of: (r) => r.status.label,
          },
        ]}
        search={{ label: "配る先を探す", text: (r) => `${r.who} ${r.layer}` }}
      />
      {p.ai ? (
        <Card tone="ai" title={p.ai.name}>
          <Text>{p.ai.text}</Text>
        </Card>
      ) : null}
      <Row>
        <Button variant="outlined" icon={<Plus size={16} />}>
          層を足す
        </Button>
        <Button variant="ghost" icon={<Plus size={16} />}>
          単位を作る
        </Button>
        {p.solo ? <TextLink href={p.membersHref}>人を招いて層を足す</TextLink> : null}
      </Row>
    </Stack>
  );
}

function UnassignedPanel(p: GoalAllocationViewProps) {
  if (p.unassigned.length === 0)
    return (
      <Empty title="未配分はありません">
        <p>この層の目標は配り切られています。</p>
      </Empty>
    );
  return (
    <Stack>
      <Callout tone="danger" title="配り切れていない分があります">
        配り切るか、相手が受けるまで、赤のまま残ります。
      </Callout>
      <List label="未配分">
        {p.unassigned.map((u) => (
          <Item
            key={u.id}
            lead={<TriangleAlert size={16} aria-hidden="true" />}
            tone="danger"
            title={u.title}
            note={u.note}
            side={<Badge tone="danger">{u.amount}</Badge>}
          />
        ))}
      </List>
    </Stack>
  );
}

function AllocDialogs({ dialog, draft }: { dialog: AllocDialog | undefined; draft: LayerDraft }) {
  if (dialog === "layer")
    return (
      <Dialog
        open
        onOpenChange={() => undefined}
        title="層を足す"
        subtitle="足した層にも、同じ配分と見せる範囲の設定が付きます"
        actions={
          <>
            <Button variant="ghost">やめる</Button>
            <Button>足す</Button>
          </>
        }
      >
        <Stack>
          <TextField label="層の名前" name="layer-name" placeholder="例：チーム、拠点、プロジェクト" />
          <TextField label="どこの下に" name="layer-parent" defaultValue={draft.parent} />
          <TextField label="この層の目標を見せる相手" name="layer-show" defaultValue={draft.showTo} />
          <Note>層の数は決まっていません。会社の形に合わせて足せます。</Note>
        </Stack>
      </Dialog>
    );
  if (dialog === "unit")
    return (
      <Dialog
        open
        onOpenChange={() => undefined}
        title="単位を作る"
        subtitle="単位は会社ごとに作れます"
        actions={
          <>
            <Button variant="ghost">やめる</Button>
            <Button>作る</Button>
          </>
        }
      >
        <Stack>
          <TextField label="名前" name="unit-name" placeholder="例：面談、レビュー、リード" />
          <TextField label="記号" name="unit-mark" placeholder="例：件、回、人" />
          <TextField label="小数の桁" name="unit-digits" defaultValue="0" inputMode="numeric" />
        </Stack>
      </Dialog>
    );
  return null;
}

export function GoalAllocationView(p: GoalAllocationViewProps) {
  const head = (
    <PageHeader
      id="goal-allocation-title"
      title="目標の配分"
      sub={
        p.empty
          ? "層ごとに、誰に・どれだけ降ろすかと、どこまで見せるかを決めます"
          : `${p.goal} を、誰に・どれだけ降ろすか決めます · ${p.sub}`
      }
      actions={
        p.empty ? undefined : (
          <>
            <TextLink href={p.goalsHref}>目標に戻る</TextLink>
            <Button icon={<Layers size={16} />}>{p.primary}</Button>
          </>
        )
      }
    />
  );
  if (p.empty)
    return (
      <PageBody labelledBy="goal-allocation-title">
        {head}
        <Empty title="まだ配分がありません" action={<TextLink href={p.goalsHref}>目標を作る</TextLink>}>
          <p>目標を作ると、ここで層ごとに配れます。配り切れていない分は赤で残ります。</p>
        </Empty>
      </PageBody>
    );
  const items = [
    { value: "alloc", label: "配る", panel: <AllocPanel {...p} /> },
    { value: "unassigned", label: `未配分 ${p.unassigned.length}`, panel: <UnassignedPanel {...p} /> },
    ...(p.solo
      ? []
      : [
          {
            value: "visibility",
            label: `見せる範囲 ${p.visibility.length}`,
            panel: (
              <Stack>
                <Note>層ごとに決めます。決めていない層は、上の層と同じになります。</Note>
                <ListTable label="見せる範囲" columns={VIS_COLUMNS} rows={p.visibility} rowKey={(r) => r.id} />
                <Callout>
                  「会社の売上の目標はグループに見せない。グループに降ろした受注の目標は、そのグループが見る」をここで決めます。
                </Callout>
              </Stack>
            ),
          },
        ]),
    {
      value: "units",
      label: `単位の変換 ${p.conversions.length}`,
      panel: (
        <Stack>
          <Note>上と下で単位が違うところ</Note>
          <List label="単位の変換">
            {p.conversions.map((c) => (
              <Item
                key={c.id}
                lead={<ArrowRightLeft size={16} aria-hidden="true" />}
                title={`${c.from} → ${c.to}`}
                note={c.how}
              />
            ))}
          </List>
        </Stack>
      ),
    },
    ...(p.solo
      ? []
      : [
          {
            value: "mode",
            label: "配り方",
            panel: (
              <Stack>
                <Note>
                  合意を取るか、そのまま指示するか。層ごとにいつもの配り方を持ち、目標 1 本ごとに変えられます。
                </Note>
                <ListTable label="配り方" columns={MODE_COLUMNS} rows={p.modes} rowKey={(r) => r.id} />
                <Callout>
                  「合意を取る」は、相手が受けるまで「合意待ち」になり、その分は未配分と同じく赤で見えます。「そのまま指示」はすぐ成立します。
                </Callout>
                <Row>
                  <Button variant="outlined">配り方を保存する</Button>
                </Row>
              </Stack>
            ),
          },
        ]),
  ];
  return (
    <PageBody labelledBy="goal-allocation-title">
      {head}
      {p.aiStopped ? (
        <Band
          tone="wait"
          title="AI は止まっています"
          sub="人が見る・押すものはそのままです。AI が配る・案を出す部分だけ止まっています。"
          acts={<TextLink href={p.repairHref}>止まっているものを直す</TextLink>}
        />
      ) : null}
      <TabsScroll>
        <Tabs label="配分の区画" items={items} defaultValue={p.tab ?? "alloc"} />
      </TabsScroll>
      <AllocDialogs dialog={p.dialog} draft={p.layerDraft} />
    </PageBody>
  );
}
