"use client";
// 目標の配分 /goals/:id/allocation（K-2003）。見た目だけ（入力は props・口を呼ばない）。
//   区画：配る・未配分・見せる範囲・単位の変換・配り方（タブ）。小窓：層を足す・単位を作る
//   押した後の動きはこの場だけ（その場の値を持つ）：「変える」「足す」「作る」は小窓（edit.tsx）が開き、保存でその行が替わる。右上の主ボタンは確かめの小窓 → 配った後の帯。
//   表はチケットの一覧と同じ表（ListTable）。配る先は状態で絞り込み・名前で検索。見せる範囲・配り方は層の数だけの設定の表なので検索なし
import { ArrowRightLeft, Layers, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Badge, Band, Button, Callout, Confirm, Empty } from "@/components/k";
import { PageBody, PageHeader, Row, Tabs } from "@/components/k";
import { TextField, TextLink, type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { ToneBadge } from "@/features/V2/parts";
import { Card, Grid, Item, List, Meter, Note, Stack, Stat, Text } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";
import { ConversionDialog, LayerDialog, ModeDialog, UnitDialog, VisibilityDialog } from "./edit";
import "./goal-allocation.css";

export type AllocTab = "alloc" | "unassigned" | "visibility" | "units" | "mode";
export type AllocDialog = "layer" | "unit";
/** いま開いている小窓（id＝変える行。単位の変換で id が無ければ「足す」） */
type Open =
  | { kind: "layer" | "unit" | "send" }
  | { kind: "visibility" | "mode"; id: string }
  | { kind: "conversion"; id?: string };
type OpenFn = (open: Open) => void;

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
const visColumns = (open: OpenFn): ListColumn<VisibilityRow>[] => [
  { key: "layer", header: "層", cell: (r) => <Badge>{r.layer}</Badge> },
  { key: "showTo", header: "この層の目標を見せる相手", cell: (r) => r.showTo, wrap: true },
  { key: "down", header: "下をどこまで見るか", cell: (r) => r.down },
  { key: "side", header: "横（同じ層のほかの人）", cell: (r) => r.side },
  {
    key: "act",
    header: "操作",
    cell: (r) => (
      <Button
        variant="ghost"
        size="sm"
        aria-label={`${r.layer} の見せる範囲を変える`}
        onClick={() => open({ kind: "visibility", id: r.id })}
      >
        変える
      </Button>
    ),
  },
];
const modeColumns = (open: OpenFn): ListColumn<ModeRow>[] => [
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
      <Button
        variant="ghost"
        size="sm"
        aria-label={`${r.path} の配り方を変える`}
        onClick={() => open({ kind: "mode", id: r.id })}
      >
        変える
      </Button>
    ),
  },
];

function AllocPanel({ open, ...p }: GoalAllocationViewProps & { open: OpenFn }) {
  return (
    <Stack>
      <Grid cols={3}>
        {p.totals.map((t) => (
          <Stat key={t.label} label={t.label} value={t.value} note={t.note} {...(t.tone ? { tone: t.tone } : {})} />
        ))}
      </Grid>
      <ListTable
        className="k-v2alloc"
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
        <Button variant="outlined" icon={<Plus size={16} />} onClick={() => open({ kind: "layer" })}>
          層を足す
        </Button>
        <Button variant="ghost" icon={<Plus size={16} />} onClick={() => open({ kind: "unit" })}>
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

const firstOpen = (dialog: AllocDialog | undefined): Open | null => (dialog ? { kind: dialog } : null);

export function GoalAllocationView(p: GoalAllocationViewProps) {
  const [open, setOpen] = useState<Open | null>(firstOpen(p.dialog));
  const [visibility, setVisibility] = useState(p.visibility);
  const [conversions, setConversions] = useState(p.conversions);
  const [modes, setModes] = useState(p.modes);
  const [sent, setSent] = useState(false);
  const close = () => setOpen(null);
  const visRow = open?.kind === "visibility" ? visibility.find((r) => r.id === open.id) : undefined;
  const modeRow = open?.kind === "mode" ? modes.find((r) => r.id === open.id) : undefined;
  const convRow = open?.kind === "conversion" ? conversions.find((r) => r.id === open.id) : undefined;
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
            <Button icon={<Layers size={16} />} onClick={() => setOpen({ kind: "send" })}>
              {p.primary}
            </Button>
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
    { value: "alloc", label: "配る", panel: <AllocPanel {...p} open={setOpen} /> },
    { value: "unassigned", label: `未配分 ${p.unassigned.length}`, panel: <UnassignedPanel {...p} /> },
    ...(p.solo
      ? []
      : [
          {
            value: "visibility",
            label: `見せる範囲 ${visibility.length}`,
            panel: (
              <Stack>
                <Note>
                  層ごとに決めます。決めていない層は、上の層と同じになります。行の「変える」で、その層の見せる相手を変えられます。
                </Note>
                <ListTable label="見せる範囲" columns={visColumns(setOpen)} rows={visibility} rowKey={(r) => r.id} />
                <Callout>
                  「会社の売上の目標はグループに見せない。グループに降ろした受注の目標は、そのグループが見る」をここで決めます。
                </Callout>
                <Row>
                  <Button variant="outlined" icon={<Plus size={16} />} onClick={() => setOpen({ kind: "layer" })}>
                    層を足す
                  </Button>
                </Row>
              </Stack>
            ),
          },
        ]),
    {
      value: "units",
      label: `単位の変換 ${conversions.length}`,
      panel: (
        <Stack>
          <Note>
            上と下で単位が違うところを、どうつなぐかを決めます。「変換して足す」は式で直して実績を積み上げ、「足さない」は仮説でつなぐだけです。
          </Note>
          <List label="単位の変換">
            {conversions.map((c) => (
              <Item
                key={c.id}
                lead={<ArrowRightLeft size={16} aria-hidden="true" />}
                title={`${c.from} → ${c.to}`}
                note={c.how}
                side={
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${c.from} → ${c.to} の変換を変える`}
                    onClick={() => setOpen({ kind: "conversion", id: c.id })}
                  >
                    変える
                  </Button>
                }
              />
            ))}
          </List>
          <Row>
            <Button variant="outlined" icon={<Plus size={16} />} onClick={() => setOpen({ kind: "conversion" })}>
              変換を足す
            </Button>
            <Button variant="ghost" icon={<Plus size={16} />} onClick={() => setOpen({ kind: "unit" })}>
              単位を作る
            </Button>
          </Row>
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
                <ListTable label="配り方" columns={modeColumns(setOpen)} rows={modes} rowKey={(r) => r.id} />
                <Callout>
                  「合意を取る」は、相手が受けるまで「合意待ち」になり、その分は未配分と同じく赤で見えます。「そのまま指示」はすぐ成立します。
                </Callout>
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
      {sent ? (
        <Callout tone="info" title={p.solo ? "この配分で確定しました" : "配りました"}>
          {p.solo
            ? "あなたと自分の AI社員の目標値に入りました。"
            : "相手の「自分の目標」に目標値が出ました。合意を取る相手は、受けるまで「合意待ち」で残ります。"}
        </Callout>
      ) : null}
      <TabsScroll>
        <Tabs label="配分の区画" items={items} defaultValue={p.tab ?? "alloc"} />
      </TabsScroll>
      {open?.kind === "layer" ? <LayerDialog draft={p.layerDraft} onClose={close} /> : null}
      {open?.kind === "unit" ? <UnitDialog onClose={close} /> : null}
      {visRow ? (
        <VisibilityDialog
          row={visRow}
          onClose={close}
          onSave={(row) => {
            setVisibility(visibility.map((r) => (r.id === row.id ? row : r)));
            close();
          }}
        />
      ) : null}
      {modeRow ? (
        <ModeDialog
          row={modeRow}
          onClose={close}
          onSave={(row) => {
            setModes(modes.map((r) => (r.id === row.id ? row : r)));
            close();
          }}
        />
      ) : null}
      {open?.kind === "conversion" ? (
        <ConversionDialog
          row={convRow}
          onClose={close}
          onSave={(row) => {
            setConversions(
              convRow
                ? conversions.map((r) => (r.id === convRow.id ? { ...row, id: r.id } : r))
                : [...conversions, { ...row, id: `new-${conversions.length + 1}` }],
            );
            close();
          }}
        />
      ) : null}
      <Confirm
        open={open?.kind === "send"}
        onOpenChange={(o) => (o ? undefined : close())}
        tone="primary"
        title={`${p.goal} を${p.solo ? "この配分で確定" : "配り"}ますか`}
        description={
          p.solo
            ? "確定すると、あなたと自分の AI社員の目標値になります。あとから配り直せます。"
            : "配ると、相手の「自分の目標」に目標値が出ます。合意を取る相手は、受けるまで合意待ちで残ります。あとから配り直せます。"
        }
        confirmLabel={p.primary}
        onConfirm={() => {
          setSent(true);
          close();
        }}
      />
    </PageBody>
  );
}
