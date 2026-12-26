"use client";
// 開示資料（K-2010・disclosure・/security/disclosure）。見た目だけの部品（入力は props だけ・口を呼ばない）。
//   情シス・コンプラに渡す資料を版つきで見て PDF で出す（D-085）。主な操作は「まとめて PDF で出す」1 つ
//   資料の一覧も版の履歴も、チケットの一覧と同じ表（ListTable）。資料は決まった 6 つ・版は数行なので、絞り込みと検索は付けない
import { Building2, Clock, Download, FileText, ListChecks, ShieldCheck, Trash2 } from "lucide-react";
import { Tabs, TextLink, PageBody, PageHeader } from "@/components/k";
import { Badge, Button, Callout, type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Note, Stack } from "@/features/V2/parts";
import "./disclosure.css";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type DisclosureDocKind = "operations" | "data" | "subprocessors" | "dpa" | "uninstall" | "audit-log";
export interface DisclosureDoc {
  kind: DisclosureDocKind;
  title: string;
  note: string;
  badge: { tone: BadgeTone; label: string };
  /** 同じ中身を画面で見られる所（在る資料だけ） */
  screen?: { href: string; label: string };
}
export interface DisclosureVersion {
  version: string;
  at: string;
  change: string;
  notice: string;
}
export interface DisclosureViewProps {
  /** 見出しの下の 1 行（いまの版・作った日・作り方） */
  lead: string;
  docs: readonly DisclosureDoc[];
  versions: readonly DisclosureVersion[];
  /** 最初に開いているタブ */
  tab?: "docs" | "history";
  /** PDF が作れなかったときの知らせ（中身は最新のまま出す） */
  pdfError?: { title: string; body: string };
  /** AI が止まっているとき（資料は同じ・上に知らせを出す） */
  stopped?: boolean;
  noticesHref: string;
}

const DOC_ICON = {
  operations: ListChecks,
  data: ShieldCheck,
  subprocessors: Building2,
  dpa: FileText,
  uninstall: Trash2,
  "audit-log": Clock,
} as const;

const DOC_COLUMNS: ListColumn<DisclosureDoc>[] = [
  {
    key: "title",
    header: "資料",
    cell: (d) => {
      const Icon = DOC_ICON[d.kind];
      return (
        <span className="k-v2dis-doc">
          <Icon size={16} aria-hidden="true" />
          {d.title}
        </span>
      );
    },
  },
  { key: "note", header: "中身", cell: (d) => d.note, wrap: true },
  { key: "badge", header: "状態", cell: (d) => <Badge tone={d.badge.tone}>{d.badge.label}</Badge> },
  {
    key: "screen",
    header: "つながる画面",
    cell: (d) => (d.screen ? <TextLink href={d.screen.href}>{d.screen.label}</TextLink> : "—"),
  },
  {
    key: "pdf",
    header: "操作",
    cell: (d) => (
      <Button variant="ghost" size="sm" icon={<Download size={16} />} aria-label={`${d.title}を PDF で出す`}>
        PDF
      </Button>
    ),
  },
];

function Docs({ docs }: { docs: readonly DisclosureDoc[] }) {
  return (
    <Stack gap="sm">
      <Note>資料ごとに、中身・いまの版の状態を見て、1 つずつ PDF で出せます。</Note>
      <ListTable label="資料の一覧" columns={DOC_COLUMNS} rows={docs} rowKey={(d) => d.kind} />
    </Stack>
  );
}

function History({ versions, noticesHref }: { versions: readonly DisclosureVersion[]; noticesHref: string }) {
  const columns: ListColumn<DisclosureVersion>[] = [
    { key: "version", header: "版", cell: (v) => v.version },
    { key: "at", header: "いつ", cell: (v) => v.at },
    { key: "change", header: "何が変わった", cell: (v) => v.change, wrap: true },
    { key: "notice", header: "お知らせ", cell: (v) => <Badge tone="success">{v.notice}</Badge> },
  ];
  return (
    <Stack gap="sm">
      <Note>
        中身が変わると新しい版になり、<TextLink href={noticesHref}>お知らせ</TextLink>で届きます。
      </Note>
      <ListTable label="版の履歴" columns={columns} rows={versions} rowKey={(v) => v.version} />
    </Stack>
  );
}

export function DisclosureView(p: DisclosureViewProps) {
  return (
    <PageBody labelledBy="disclosure-title">
      <PageHeader
        id="disclosure-title"
        title="開示資料"
        sub={p.lead}
        actions={<Button icon={<Download size={16} />}>まとめて PDF で出す</Button>}
      />
      <Stack>
        {p.pdfError ? (
          <Callout tone="warn" title={p.pdfError.title}>
            {p.pdfError.body}
          </Callout>
        ) : null}
        {p.stopped ? (
          <Callout tone="warn" title="AI は止まっています">
            止まっている間も、資料の中身は同じです。PDF もそのまま出せます。
          </Callout>
        ) : null}
        <TabsScroll>
          <Tabs
            label="開示資料の中身"
            defaultValue={p.tab ?? "docs"}
            items={[
              { value: "docs", label: `資料（${p.docs.length}）`, panel: <Docs docs={p.docs} /> },
              {
                value: "history",
                label: `版の履歴（${p.versions.length}）`,
                panel: <History versions={p.versions} noticesHref={p.noticesHref} />,
              },
            ]}
          />
        </TabsScroll>
      </Stack>
    </PageBody>
  );
}
