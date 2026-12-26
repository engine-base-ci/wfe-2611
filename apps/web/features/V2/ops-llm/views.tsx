"use client";
// 運営：AI の経路と使用量 /ops/llm（K-2012・D-083.5・D-083.6）。見た目だけ（値は props・口は呼ばない）。キーの中身は出さない
//   表は 3 つとも、今の運営の画面と同じ表（絞り込みの札・探す欄・幅で出し分ける表＝ops-audit/ops-list.tsx の OpsList）。
//   上限に対する使用量は進みの棒（features/V2/parts.tsx の Meter）
import { Ban, Check } from "lucide-react";
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, Section, TextLink } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { OpsList, type OpsFilter } from "@/features/V2/ops-audit/ops-list";
import { Meter, Note } from "@/features/V2/parts";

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
  /** 今月の使用量（上限に対する進み）。運営のキーを使っていなければ null */
  usage: UsageMeter | null;
}
/** 上限に対する使用量（万トークン相当）。text は棒の右に出す字（例「62 / 100 万」） */
export interface UsageMeter {
  used: number;
  limit: number;
  text: string;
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
  /** 上限に対する使用（棒）。text は「62 万 / 100 万」 */
  usage: UsageMeter;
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

/** 上限に対する使用量の棒。上限を超えたら赤・8 割から黄 */
function UsageBar({ usage }: { usage: UsageMeter }) {
  const tone = usage.used > usage.limit ? "danger" : usage.used >= usage.limit * 0.8 ? "warning" : undefined;
  return (
    <Meter label="上限に対して" value={usage.used} max={usage.limit} text={usage.text} {...(tone ? { tone } : {})} />
  );
}

const PERMIT_COLUMNS: RespColumn<PermitRow>[] = [
  {
    key: "company",
    header: "会社",
    card: "title",
    cell: (r) => <TextLink href={`/ops/tenants/${r.id}`}>{r.company}</TextLink>,
  },
  { key: "plan", header: "プラン", nowrap: true, cell: (r) => r.plan },
  { key: "route", header: "いつもの経路", cell: (r) => r.route },
  { key: "routeClosed", header: "PC が閉じているとき", cell: (r) => r.routeClosed },
  { key: "status", header: "許可", nowrap: true, cell: (r) => <PermitBadge row={r} /> },
  { key: "usage", header: "今月の使用量", cell: (r) => (r.usage ? <UsageBar usage={r.usage} /> : "—") },
  {
    key: "act",
    header: "操作",
    card: "action",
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

const USAGE_COLUMNS: RespColumn<ProviderUsageRow>[] = [
  { key: "provider", header: "提供者", card: "title", cell: (r) => r.provider },
  { key: "companies", header: "会社数", num: true, cell: (r) => r.companies },
  { key: "tokens", header: "トークン相当（万）", num: true, cell: (r) => r.tokens },
  { key: "cost", header: "費用（概算）", num: true, cell: (r) => r.cost },
];

const COST_COLUMNS: RespColumn<CostRow>[] = [
  {
    key: "company",
    header: "会社",
    card: "title",
    cell: (r) => <TextLink href={`/ops/tenants/${r.id}`}>{r.company}</TextLink>,
  },
  { key: "usage", header: "使用 / 上限", cell: (r) => <UsageBar usage={r.usage} /> },
  { key: "over", header: "超過", num: true, cell: (r) => r.over },
  {
    key: "bill",
    header: "請求",
    cell: (r) => (r.metered ? <Badge tone="warning">{r.metered}</Badge> : <Badge tone="success">上限内</Badge>),
  },
];

const PERMIT_FILTERS: readonly OpsFilter<PermitRow>[] = [
  { key: "requested", label: "申請あり", test: (r) => r.status === "requested" },
  { key: "allowed", label: "許可", test: (r) => r.status === "allowed" },
  { key: "unneeded", label: "不要", test: (r) => r.status === "unneeded" },
];

const COST_FILTERS: readonly OpsFilter<CostRow>[] = [
  { key: "metered", label: "従量", test: (r) => r.metered !== null },
  { key: "within", label: "上限内", test: (r) => r.metered === null },
];

export function OpsLlmView(p: OpsLlmViewProps) {
  const requested = p.permits.filter((r) => r.status === "requested").length;
  return (
    <PageBody labelledBy="ops-llm-title">
      <PageHeader
        id="ops-llm-title"
        title="AI の経路と使用量"
        sub="運営のキーで動かしてよい会社を許可し、提供者 3 社の使用量と費用を見る所です。キーの中身と会社の会話の中身は見ません。"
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
          <OpsList
            stack="wide"
            caption="会社ごとの運営のキーの許可"
            name="permits"
            columns={PERMIT_COLUMNS}
            rows={p.permits}
            rowKey={(r) => r.id}
            filters={PERMIT_FILTERS}
            filtersLabel="許可"
            find="会社・プラン・経路で探す"
            text={(r) => `${r.company} ${r.plan} ${r.route} ${r.routeClosed}`}
            foot={
              <Note>
                許可した会社だけが運営のキーで動けます。止めると、次の仕事からその会社は運営のキーを使えません（本人の
                PC と自分のキーの経路はそのまま動きます）。
              </Note>
            }
          />
        )}
      </Section>
      <Section title="使用量（提供者 3 社・今月）">
        {p.usage.length === 0 ? (
          <Note>今月はまだ運営のキーの使用がありません。</Note>
        ) : (
          <OpsList
            caption="提供者ごとの今月の使用量"
            name="usage"
            columns={USAGE_COLUMNS}
            rows={p.usage}
            rowKey={(r) => r.provider}
            find="提供者で探す"
            text={(r) => r.provider}
          />
        )}
      </Section>
      <Section title="費用">
        {p.costs.length === 0 ? (
          <Note>運営のキーを許可した会社がまだありません。</Note>
        ) : (
          <OpsList
            caption="会社ごとの上限と超過"
            name="costs"
            columns={COST_COLUMNS}
            rows={p.costs}
            rowKey={(r) => r.id}
            filters={COST_FILTERS}
            filtersLabel="請求"
            find="会社で探す"
            text={(r) => r.company}
            foot={<Note>プランの上限に含む分と、超過の従量です。超過は次の請求書に同じ 1 枚で載ります。</Note>}
          />
        )}
      </Section>
    </PageBody>
  );
}
