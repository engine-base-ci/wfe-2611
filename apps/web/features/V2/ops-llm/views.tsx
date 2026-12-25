// 運営：AI の経路と使用量 /ops/llm（K-2012・D-083.5・D-083.6）。見た目だけ（値は props・口は呼ばない）。キーの中身は出さない
import { Ban, Check } from "lucide-react";
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, Section, Table, TextLink } from "@/components/k";
import { type Column } from "@/components/k";
import { Note, Stack } from "@/features/V2/parts";

/** 運営のキーの許可：allowed＝許可した／requested＝会社から申請が来ている／unneeded＝運営のキーを使わない経路 */
export type PermitStatus = "allowed" | "requested" | "unneeded";

export interface PermitRow {
  id: string;
  company: string;
  plan: string;
  /** いつもの経路 */
  route: string;
  /** PC が閉じているときの経路 */
  routeClosed: string;
  status: PermitStatus;
  /** 許可した日（allowed のとき） */
  since?: string;
  /** 今月の使用量（例「62 / 100 万」）。運営のキーを使っていなければ null */
  usage: string | null;
}
export interface ProviderUsageRow {
  provider: string;
  companies: number;
  /** トークン相当（万） */
  tokens: string;
  cost: string;
}
export interface CostRow {
  id: string;
  company: string;
  limit: string;
  used: string;
  over: string;
  /** 超過の従量の請求（例「従量 9,300 円・1/1 の請求書へ」）。上限内なら null */
  metered: string | null;
}
export interface MeteredNotice {
  companyId: string;
  company: string;
  /** 会社側で先に伝えた自分のAIの名前（例「高本AI」） */
  toldBy: string;
}
export interface OpsLlmViewProps {
  permits: readonly PermitRow[];
  usage: readonly ProviderUsageRow[];
  costs: readonly CostRow[];
  /** 今月、上限に届いて従量に切り替わった会社（無ければ空） */
  metered: readonly MeteredNotice[];
}

function PermitBadge({ row }: { row: PermitRow }) {
  if (row.status === "allowed") return <Badge tone="success">{row.since ? `許可・${row.since}` : "許可"}</Badge>;
  if (row.status === "requested") return <Badge tone="warning">申請あり</Badge>;
  return <Badge>不要</Badge>;
}

const PERMIT_COLUMNS: Column<PermitRow>[] = [
  {
    key: "company",
    header: "会社",
    cell: (r) => <TextLink href={`/ops/tenants/${r.id}`}>{r.company}</TextLink>,
  },
  { key: "plan", header: "プラン", cell: (r) => r.plan },
  { key: "route", header: "いつもの経路", cell: (r) => r.route },
  { key: "routeClosed", header: "PC が閉じているとき", cell: (r) => r.routeClosed },
  { key: "status", header: "許可", cell: (r) => <PermitBadge row={r} /> },
  { key: "usage", header: "今月の使用量", num: true, cell: (r) => r.usage ?? "—" },
  {
    key: "act",
    header: "操作",
    cell: (r) => {
      if (r.status === "requested")
        return (
          <Button size="sm" icon={<Check size={14} />} aria-label={`${r.company} に運営のキーを許可する`}>
            許可する
          </Button>
        );
      if (r.status === "allowed")
        return (
          <Button variant="ghost" size="sm" icon={<Ban size={14} />} aria-label={`${r.company} の許可を止める`}>
            止める
          </Button>
        );
      return "—";
    },
  },
];

const USAGE_COLUMNS: Column<ProviderUsageRow>[] = [
  { key: "provider", header: "提供者", cell: (r) => r.provider },
  { key: "companies", header: "会社数", num: true, cell: (r) => r.companies },
  { key: "tokens", header: "トークン相当（万）", num: true, cell: (r) => r.tokens },
  { key: "cost", header: "費用（概算）", num: true, cell: (r) => r.cost },
];

const COST_COLUMNS: Column<CostRow>[] = [
  {
    key: "company",
    header: "会社",
    cell: (r) => <TextLink href={`/ops/tenants/${r.id}`}>{r.company}</TextLink>,
  },
  { key: "limit", header: "上限", num: true, cell: (r) => r.limit },
  { key: "used", header: "使用", num: true, cell: (r) => r.used },
  { key: "over", header: "超過", num: true, cell: (r) => r.over },
  {
    key: "bill",
    header: "請求",
    cell: (r) => (r.metered ? <Badge tone="warning">{r.metered}</Badge> : <Badge tone="success">上限内</Badge>),
  },
];

export function OpsLlmView(p: OpsLlmViewProps) {
  const requested = p.permits.filter((r) => r.status === "requested").length;
  return (
    <PageBody labelledBy="ops-llm-title">
      <PageHeader
        id="ops-llm-title"
        title="AI の経路と使用量"
        sub="運営のキーで動かしてよい会社を許可し、提供者 3 社の使用量と費用を見ます。キーの中身と会社の会話の中身は見ません。"
      />
      {p.metered.map((m) => (
        <Callout key={m.companyId} tone="warn" title="従量に切り替わった会社があります">
          {m.company}が今月の上限に届きました。従量で続ける設定です。会社側では{m.toldBy}が先に伝えています。{" "}
          <TextLink href={`/ops/tenants/${m.companyId}`}>会社の詳細を開く</TextLink>
        </Callout>
      ))}
      <Section title={requested > 0 ? `運営のキーの許可（申請 ${requested}）` : "運営のキーの許可"}>
        {p.permits.length === 0 ? (
          <Empty title="まだ会社がありません">
            会社が「AI の経路」で運営のキーを選ぶと、ここに申請が出ます。許可した会社だけが運営のキーで動けます。
          </Empty>
        ) : (
          <Stack>
            <Table
              caption="会社ごとの運営のキーの許可"
              columns={PERMIT_COLUMNS}
              rows={[...p.permits]}
              rowKey={(r) => r.id}
            />
            <Note>
              許可した会社だけが運営のキーで動けます。止めると、次の仕事からその会社は運営のキーを使えません（本人の PC
              と自分のキーの経路はそのまま動きます）。
            </Note>
          </Stack>
        )}
      </Section>
      <Section title="使用量（提供者 3 社・今月）">
        {p.usage.length === 0 ? (
          <Note>今月はまだ運営のキーの使用がありません。</Note>
        ) : (
          <Table
            caption="提供者ごとの今月の使用量"
            columns={USAGE_COLUMNS}
            rows={[...p.usage]}
            rowKey={(r) => r.provider}
          />
        )}
      </Section>
      <Section title="費用">
        {p.costs.length === 0 ? (
          <Note>運営のキーを許可した会社がまだありません。</Note>
        ) : (
          <Stack>
            <Table caption="会社ごとの上限と超過" columns={COST_COLUMNS} rows={[...p.costs]} rowKey={(r) => r.id} />
            <Note>プランの上限に含む分と、超過の従量です。超過は次の請求書に同じ 1 枚で載ります。</Note>
          </Stack>
        )}
      </Section>
    </PageBody>
  );
}
