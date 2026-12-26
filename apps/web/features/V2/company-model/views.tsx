"use client";
// 会社モデル /company-model（K-2003）。見た目だけ（入力は props・口を呼ばない）。
//   区画：全体（真ん中の定義・それを読むもの・中身の 7 つ）・版の履歴・テンプレ（タブ）
//   表はチケットの一覧と同じ表（features/V2/list-table.tsx の ListTable）。版の履歴は検索つき・テンプレは行が少ないので検索なし
import { Bot, Brain, ClipboardList, MonitorSmartphone } from "lucide-react";
import { ShieldCheck, Table2, Target, Users, Zap } from "lucide-react";
import { type LucideIcon } from "lucide-react";
import { Badge, Band, Button, Empty, PageBody } from "@/components/k";
import { PageHeader, TextLink, Tabs } from "@/components/k";
import { type BadgeTone } from "@/components/k";
import { Card, Grid, Item, KV, List, Meter, Note, Split, Stack, Text } from "@/features/V2/parts";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type ModelTab = "all" | "versions" | "templates";
export type ModelIcon = "goal" | "ledger" | "duty" | "staff" | "org" | "rule" | "memory" | "screen" | "auto";

const ICONS: Record<ModelIcon, LucideIcon> = {
  goal: Target,
  ledger: Table2,
  duty: ClipboardList,
  staff: Bot,
  org: Users,
  rule: ShieldCheck,
  memory: Brain,
  screen: MonitorSmartphone,
  auto: Zap,
};

export interface MeterRow {
  label: string;
  value: number;
  max: number;
  text: string;
}
export interface PartRow {
  title: string;
  note?: string;
  badge?: { label: string; tone: BadgeTone };
}
export interface PairRow {
  k: string;
  v: string;
}
/** 中身の 1 つの小さな絵：棒・行・名前と値 のどれか */
export type PartViz =
  | { kind: "meters"; rows: readonly MeterRow[] }
  | { kind: "items"; rows: readonly PartRow[] }
  | { kind: "pairs"; rows: readonly PairRow[] };

/** 会社モデルの中身の 1 つ（目標・台帳の形・担当業務 …） */
export interface ModelPart {
  id: string;
  icon: ModelIcon;
  title: string;
  count: string;
  href: string;
  viz: PartViz;
  /** その版で変わったところ（あれば札で出す） */
  changed?: string;
  foot: string;
}
export interface ModelReader {
  id: string;
  icon: ModelIcon;
  title: string;
  note: string;
}
export interface ModelCore {
  /** 例「会社モデル · 第 4 版 · 12/10」 */
  version: string;
  title: string;
  note: string;
}
export interface VersionRow {
  id: string;
  version: string;
  at: string;
  what: string;
  by: string;
}
export interface TemplateRow {
  id: string;
  name: string;
  source: string;
  body: string;
  /** この会社の元になったテンプレ（操作は出さない）か、いまの定義を保存できる行か */
  act: "base" | "save";
}
export interface SoloNode {
  id: string;
  title: string;
  note: string;
}
export interface CompanyModelViewProps {
  core: ModelCore;
  readers: readonly ModelReader[];
  parts: readonly ModelPart[];
  versions: readonly VersionRow[];
  templates: readonly TemplateRow[];
  templateNote: string;
  /** 自分のAI が示す、直近で変わったところ */
  recent?: { aiName: string; text: string };
  /** 層が無い会社：会社 → あなた → AI社員 の 3 段だけを出す */
  solo?: { top: SoloNode; nodes: readonly SoloNode[]; note: string; editHref: string };
  tab?: ModelTab;
  aiStopped?: boolean;
  empty?: boolean;
  goalsHref: string;
  repairHref: string;
}

const VERSION_COLUMNS: ListColumn<VersionRow>[] = [
  { key: "version", header: "版", cell: (r) => r.version },
  { key: "at", header: "日付", cell: (r) => r.at },
  { key: "what", header: "変わったところ", cell: (r) => r.what, wrap: true },
  { key: "by", header: "誰が", cell: (r) => r.by },
];
const TEMPLATE_COLUMNS: ListColumn<TemplateRow>[] = [
  { key: "name", header: "テンプレ", cell: (r) => r.name },
  { key: "source", header: "出どころ", cell: (r) => <Badge>{r.source}</Badge> },
  { key: "body", header: "中身", cell: (r) => r.body, wrap: true },
  {
    key: "act",
    header: "操作",
    cell: (r) =>
      r.act === "save" ? (
        <Button variant="outlined" size="sm" aria-label={`${r.name} をテンプレとして保存する`}>
          保存する
        </Button>
      ) : (
        "これを元に作った"
      ),
  },
];

function Viz({ part }: { part: ModelPart }) {
  const v = part.viz;
  if (v.kind === "meters")
    return (
      <Stack gap="sm">
        {v.rows.map((m) => (
          <Meter key={m.label} label={m.label} value={m.value} max={m.max} text={m.text} />
        ))}
      </Stack>
    );
  if (v.kind === "pairs") return <KV items={v.rows.map((r) => ({ k: r.k, v: r.v }))} />;
  return (
    <List label={part.title}>
      {v.rows.map((r) => (
        <Item
          key={r.title}
          title={r.title}
          {...(r.note ? { note: r.note } : {})}
          {...(r.badge ? { side: <Badge tone={r.badge.tone}>{r.badge.label}</Badge> } : {})}
        />
      ))}
    </List>
  );
}

function PartCard({ part }: { part: ModelPart }) {
  const Icon = ICONS[part.icon];
  return (
    <Card
      title={
        <>
          <Icon size={16} aria-hidden="true" /> {part.title}
        </>
      }
      acts={<TextLink href={part.href}>{`${part.count} を見る`}</TextLink>}
    >
      <Viz part={part} />
      <Note>
        {part.changed ? <Badge tone="progress">{part.changed}</Badge> : null} {part.foot}
      </Note>
    </Card>
  );
}

function AllPanel(p: CompanyModelViewProps) {
  if (p.solo)
    return (
      <Stack>
        <Card title={p.solo.top.title} acts={<TextLink href={p.solo.editHref}>改訂する</TextLink>}>
          <Text>{p.solo.top.note}</Text>
        </Card>
        <Grid cols={4}>
          {p.solo.nodes.map((n) => (
            <Card key={n.id} title={n.title}>
              <Note>{n.note}</Note>
            </Card>
          ))}
        </Grid>
        <Note>{p.solo.note}</Note>
      </Stack>
    );
  return (
    <Stack>
      <Split
        main={
          <Card title={p.core.title}>
            <Note>{p.core.version}</Note>
            <Text>{p.core.note}</Text>
            {p.recent && !p.aiStopped ? (
              <Card tone="ai" title={p.recent.aiName}>
                <Text>{p.recent.text}</Text>
              </Card>
            ) : null}
          </Card>
        }
        side={
          <List label="この定義を読むもの">
            {p.readers.map((r) => {
              const Icon = ICONS[r.icon];
              return <Item key={r.id} lead={<Icon size={16} aria-hidden="true" />} title={r.title} note={r.note} />;
            })}
          </List>
        }
      />
      <Grid cols={3}>
        {p.parts.map((part) => (
          <PartCard key={part.id} part={part} />
        ))}
      </Grid>
    </Stack>
  );
}

export function CompanyModelView(p: CompanyModelViewProps) {
  const head = (
    <PageHeader
      id="company-model-title"
      title="会社モデル"
      sub={
        p.empty
          ? "目標・台帳・担当業務・組織・ルール・記憶が、1 つの定義として今どうなっているかを見ます"
          : `会社の定義が今どうなっているかを見て、中身ごとの画面へ進みます · ${p.core.version}`
      }
    />
  );
  if (p.empty)
    return (
      <PageBody labelledBy="company-model-title">
        {head}
        <Empty title="まだ会社モデルがありません" action={<TextLink href={p.goalsHref}>目標を作る</TextLink>}>
          <p>目標や台帳を作ると、ここに 1 つの定義として並びます。</p>
        </Empty>
      </PageBody>
    );
  const items = [
    { value: "all", label: "全体", panel: <AllPanel {...p} /> },
    {
      value: "versions",
      label: `版の履歴 ${p.versions.length}`,
      panel: (
        <Stack gap="sm">
          <Note>会社モデル全体が、いつ・誰の手で・どこが変わったかを版ごとに見ます。</Note>
          <ListTable
            label="版の履歴（会社モデル全体）"
            columns={VERSION_COLUMNS}
            rows={p.versions}
            rowKey={(r) => r.id}
            search={{ label: "変わったところ・人で探す", text: (r) => `${r.version} ${r.what} ${r.by}` }}
          />
        </Stack>
      ),
    },
    {
      value: "templates",
      label: `テンプレ ${p.templates.length}`,
      panel: (
        <Stack>
          <ListTable
            label="テンプレ（定義の写し）"
            columns={TEMPLATE_COLUMNS}
            rows={p.templates}
            rowKey={(r) => r.id}
          />
          <Note>{p.templateNote}</Note>
        </Stack>
      ),
    },
  ];
  return (
    <PageBody labelledBy="company-model-title">
      {head}
      {p.aiStopped ? (
        <Band
          tone="wait"
          title="AI は止まっています"
          sub="定義はそのまま見られます。AI がこの定義を読んで動く部分と、変わったところを示す部分だけ止まっています。"
          acts={<TextLink href={p.repairHref}>止まっているものを直す</TextLink>}
        />
      ) : null}
      <TabsScroll>
        <Tabs label="会社モデルの区画" items={items} defaultValue={p.tab ?? "all"} />
      </TabsScroll>
    </PageBody>
  );
}
