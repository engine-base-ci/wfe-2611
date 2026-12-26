"use client";
// 運営：サービス台帳 /ops/services（K-2012・D-041・D-076.5）。見た目だけ（値は props・口は呼ばない）
//   表は 3 つとも、今の運営の画面と同じ表（絞り込みの札・探す欄・幅で出し分ける表＝ops-audit/ops-list.tsx の OpsList）
import { Lock, Pencil, Plus, ScrollText } from "lucide-react";
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, Section, type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { OpsList, type OpsFilter } from "@/features/V2/ops-audit/ops-list";
import { Note, Stack } from "@/features/V2/parts";

/** 自動操作の可否（5 つ）。画面には日本語の名前で出す */
export type ServiceVerdict = "api" | "allowed" | "unspecified" | "forbidden" | "bank";

export interface ServiceRow {
  id: string;
  name: string;
  verdict: ServiceVerdict;
  /** 可否の札に添える短い字（例「投稿は正規の連携だけ」）。無ければ可否の名前だけ */
  verdictNote?: string;
  reason: string;
  /** 「第 2 版」。まだ版に入っていない行は「—」 */
  version: string;
  /** 直せない行（銀行は運営のルールで固定） */
  locked?: boolean;
  /** 台帳に無いサービスの扱いを示す行（直す操作は無い） */
  fallback?: boolean;
}
export interface ServiceVersionRow {
  version: string;
  at: string;
  what: string;
  who: string;
}
export interface ServiceRequestRow {
  id: string;
  company: string;
  service: string;
  at: string;
  /** 判定が済んでいれば可否。まだなら null */
  verdict: ServiceVerdict | null;
}
export interface OpsServicesViewProps {
  /** いまの版（例「第 2 版・12/12」）。まだ版が無ければ null */
  current: string | null;
  services: readonly ServiceRow[];
  versions: readonly ServiceVersionRow[];
  requests: readonly ServiceRequestRow[];
}

const VERDICT: Record<ServiceVerdict, { label: string; tone: BadgeTone }> = {
  api: { label: "正規の連携だけ", tone: "success" },
  allowed: { label: "ブラウザで操作してよい", tone: "success" },
  unspecified: { label: "規約未確認", tone: "neutral" },
  forbidden: { label: "禁止", tone: "danger" },
  bank: { label: "銀行・触らない", tone: "danger" },
};

function VerdictBadge({ verdict, note }: { verdict: ServiceVerdict; note?: string | undefined }) {
  const v = VERDICT[verdict];
  return <Badge tone={v.tone}>{note ? `${v.label}（${note}）` : v.label}</Badge>;
}

const SERVICE_COLUMNS: RespColumn<ServiceRow>[] = [
  { key: "name", header: "サービス", card: "title", cell: (r) => r.name },
  { key: "verdict", header: "可否", cell: (r) => <VerdictBadge verdict={r.verdict} note={r.verdictNote} /> },
  { key: "reason", header: "理由", cell: (r) => r.reason },
  { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
  {
    key: "act",
    header: "操作",
    card: "action",
    cell: (r) => {
      if (r.fallback) return "—";
      if (r.locked)
        return (
          <Badge>
            <Lock size={12} aria-hidden="true" /> 固定
          </Badge>
        );
      return (
        <Button variant="ghost" size="sm" icon={<Pencil size={14} />} aria-label={`${r.name} の可否を直す`}>
          直す
        </Button>
      );
    },
  },
];

const VERSION_COLUMNS: RespColumn<ServiceVersionRow>[] = [
  { key: "version", header: "版", card: "title", nowrap: true, cell: (r) => r.version },
  { key: "at", header: "いつ", nowrap: true, cell: (r) => r.at },
  { key: "what", header: "何を", cell: (r) => r.what },
  { key: "who", header: "誰が", nowrap: true, cell: (r) => r.who },
];

const REQUEST_COLUMNS: RespColumn<ServiceRequestRow>[] = [
  { key: "company", header: "会社", cell: (r) => r.company },
  { key: "service", header: "サービス", card: "title", cell: (r) => r.service },
  { key: "at", header: "いつ", nowrap: true, cell: (r) => r.at },
  {
    key: "verdict",
    header: "判定",
    nowrap: true,
    cell: (r) => (r.verdict ? <VerdictBadge verdict={r.verdict} /> : <Badge tone="warning">未判定</Badge>),
  },
  {
    key: "act",
    header: "操作",
    card: "action",
    cell: (r) =>
      r.verdict ? (
        "—"
      ) : (
        <Button size="sm" icon={<ScrollText size={14} />} aria-label={`${r.service} の規約を読んで判定する`}>
          規約を読んで判定
        </Button>
      ),
  },
];

/** 台帳の絞り込み：可否の 5 つのうち、行が在るものだけ */
const verdictFilters = (rows: readonly ServiceRow[]): OpsFilter<ServiceRow>[] =>
  (Object.keys(VERDICT) as ServiceVerdict[])
    .filter((v) => rows.some((r) => r.verdict === v))
    .map((v) => ({ key: v, label: VERDICT[v].label, test: (r: ServiceRow) => r.verdict === v }));

const REQUEST_FILTERS: readonly OpsFilter<ServiceRequestRow>[] = [
  { key: "waiting", label: "未判定", test: (r) => r.verdict === null },
  { key: "done", label: "判定した", test: (r) => r.verdict !== null },
];

export function OpsServicesView(p: OpsServicesViewProps) {
  const waiting = p.requests.filter((r) => r.verdict === null).length;
  return (
    <PageBody labelledBy="ops-services-title">
      <PageHeader
        id="ops-services-title"
        title="サービス台帳"
        sub={
          p.current
            ? `外部サービスごとに、AI社員が自動で操作してよいかを決める所です。全社に効きます。${p.current}`
            : "外部サービスごとに、AI社員が自動で操作してよいかを決める所です。全社に効きます。"
        }
        actions={<Button icon={<Plus size={14} />}>サービスを足す</Button>}
      />
      <Section title="サービス台帳">
        {p.services.length === 0 ? (
          <Empty title="まだサービスがありません">
            サービスを足すと第 1 版になり、その版から全社の AI社員に効きます。台帳に無いサービスは自動で動かし、
            承認カードに「規約未確認」と出します。
          </Empty>
        ) : (
          <Stack>
            <OpsList
              caption="サービスごとの可否"
              name="services"
              columns={SERVICE_COLUMNS}
              rows={p.services}
              rowKey={(r) => r.id}
              filters={verdictFilters(p.services)}
              filtersLabel="可否"
              find="サービスの名前・理由で探す"
              text={(r) => `${r.name} ${r.reason} ${r.version}`}
            />
            <Callout>
              可否を変えると新しい版になり、その版から全社の
              AI社員に効きます。禁止に変えたときは、使っている会社に自動でお知らせが出ます。
            </Callout>
            <Callout tone="warn" title="見抜けない形があります">
              禁止と銀行のサービスは、全部許可にした自分のAIでも各自の PC
              の上で止めます（使わない道具の指定と、道具を使う直前の確認）。
              ただし、宛先を文字の組み合わせで作るコマンド・IP
              を直接書いたもの・別のプログラムの中からの通信は見抜けません。
              確実に止めたいサービスはログイン情報を預けない運用にしてください。
            </Callout>
          </Stack>
        )}
      </Section>
      <Section title="版の履歴">
        {p.versions.length === 0 ? (
          <Note>まだ版がありません。</Note>
        ) : (
          <OpsList
            caption="版の履歴"
            name="versions"
            columns={VERSION_COLUMNS}
            rows={p.versions}
            rowKey={(r) => r.version}
            find="版・何を変えたか・誰がで探す"
            text={(r) => `${r.version} ${r.at} ${r.what} ${r.who}`}
          />
        )}
      </Section>
      <Section title={waiting > 0 ? `会社からの申請（未判定 ${waiting}）` : "会社からの申請"}>
        {p.requests.length === 0 ? (
          <Note>会社からの「このサービスは触れるか」の申請はありません。</Note>
        ) : (
          <OpsList
            caption="会社からの「このサービスは触れるか」の申請"
            name="requests"
            columns={REQUEST_COLUMNS}
            rows={p.requests}
            rowKey={(r) => r.id}
            filters={REQUEST_FILTERS}
            filtersLabel="判定"
            filter={waiting > 0 ? "waiting" : "all"}
            find="会社・サービスで探す"
            text={(r) => `${r.company} ${r.service}`}
          />
        )}
      </Section>
    </PageBody>
  );
}
