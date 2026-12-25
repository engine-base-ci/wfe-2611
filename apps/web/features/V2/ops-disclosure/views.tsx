// 運営：開示資料 /ops/disclosure（K-2012・D-085）。見た目だけ（値は props・口は呼ばない）
import { Plus, Send, Undo2, Upload } from "lucide-react";
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, Section, Table, TextLink } from "@/components/k";
import { type BadgeTone, type Column } from "@/components/k";
import { ToneBadge } from "@/features/V2/parts";
import { KV, Note, Stack } from "@/features/V2/parts";

export type DisclosureStatus = "draft" | "live" | "old";

export interface DisclosureVersionRow {
  version: string;
  generatedAt: string;
  changed: string;
  /** お知らせを送った日（例「12/16 送付」）。まだなら null */
  noticedAt: string | null;
  status: DisclosureStatus;
}
export interface DpaView {
  version: string;
  /** 法務が確かめた日と中身 */
  checked: string;
  /** 締結した会社の数 */
  signed: number;
}
export interface SubprocessorRow {
  id: string;
  name: string;
  purpose: string;
  place: string;
  data: string;
  since: string;
  /** 全社へのお知らせ（例「済」「12/16 通知」） */
  noticed: string;
}
export interface OpsDisclosureViewProps {
  versions: readonly DisclosureVersionRow[];
  /** 成果物から作り直した結果、公開中の版との差分が在るか（在るときだけ新しい版を出せる） */
  hasDiff: boolean;
  dpa: DpaView | null;
  subprocessors: readonly SubprocessorRow[];
}

const STATUS: Record<DisclosureStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "下書き", tone: "warning" },
  live: { label: "公開中", tone: "success" },
  old: { label: "前の版", tone: "neutral" },
};

const VERSION_COLUMNS: Column<DisclosureVersionRow>[] = [
  { key: "version", header: "版", cell: (r) => r.version },
  { key: "generatedAt", header: "生成", cell: (r) => r.generatedAt },
  { key: "changed", header: "何が変わった", cell: (r) => r.changed },
  {
    key: "noticed",
    header: "お知らせ",
    cell: (r) => (r.noticedAt ? <Badge tone="success">{r.noticedAt}</Badge> : <Badge>未送付</Badge>),
  },
  { key: "status", header: "状態", cell: (r) => <ToneBadge of={STATUS[r.status]} /> },
  {
    key: "act",
    header: "操作",
    cell: (r) => {
      if (r.status === "draft")
        return (
          <Button size="sm" icon={<Send size={14} />} aria-label={`${r.version} を出す（全社にお知らせ）`}>
            出す（全社にお知らせ）
          </Button>
        );
      if (r.status === "old")
        return (
          <Button variant="ghost" size="sm" icon={<Undo2 size={14} />} aria-label={`${r.version} に戻す`}>
            この版に戻す
          </Button>
        );
      return "—";
    },
  },
];

const SUB_COLUMNS: Column<SubprocessorRow>[] = [
  { key: "name", header: "会社", cell: (r) => r.name },
  { key: "purpose", header: "目的", cell: (r) => r.purpose },
  { key: "place", header: "所在", cell: (r) => r.place },
  { key: "data", header: "扱うデータ", cell: (r) => r.data },
  { key: "since", header: "有効", cell: (r) => r.since },
  { key: "noticed", header: "通知", cell: (r) => <Badge tone="success">{r.noticed}</Badge> },
];

export function OpsDisclosureView(p: OpsDisclosureViewProps) {
  return (
    <PageBody labelledBy="ops-disclosure-title">
      <PageHeader
        id="ops-disclosure-title"
        title="開示資料"
        sub="できる操作・送るもの・サブプロセッサ・アンインストールの検証結果は、設計から機械で作ります。人が書くのは DPA の雛形だけです。"
        actions={
          <Button icon={<Upload size={14} />} disabled={!p.hasDiff}>
            新しい版を出す
          </Button>
        }
      />
      <Section title="開示資料の版">
        {p.versions.length === 0 ? (
          <Empty title="まだ版がありません">
            「新しい版を出す」を押すと、設計から第 1 版を作ります。出すと全社にお知らせが出て、会社の
            <TextLink href="/security/disclosure">開示資料</TextLink>の画面と PDF に載ります。
          </Empty>
        ) : (
          <Stack>
            {p.hasDiff ? null : (
              <Callout>設計から作り直した結果は、公開中の版と同じです。差分があるときだけ新しい版を出せます。</Callout>
            )}
            <Table caption="開示資料の版" columns={VERSION_COLUMNS} rows={[...p.versions]} rowKey={(r) => r.version} />
            <Note>版を出すと全社にお知らせが出ます。前の版に戻したときも、新しい版として全社にお知らせします。</Note>
          </Stack>
        )}
      </Section>
      <Section title="DPA の雛形">
        <Stack>
          {p.dpa ? (
            <KV
              items={[
                { k: p.dpa.version, v: p.dpa.checked },
                { k: "締結済み", v: `${p.dpa.signed} 社（会社の詳細の「証跡とサポートアクセス」に PDF）` },
              ]}
            />
          ) : (
            <Note>まだ雛形がありません。法務の確認が済んだ PDF を置いてください。</Note>
          )}
          <Note>締結は会社ごとに、問い合わせから受けます。</Note>
          <div>
            <Button variant="outlined" icon={<Upload size={14} />}>
              {p.dpa ? "雛形を差し替える" : "雛形を置く"}
            </Button>
          </div>
        </Stack>
      </Section>
      <Section title="サブプロセッサ">
        <Stack>
          {p.subprocessors.length === 0 ? (
            <Note>まだサブプロセッサがありません。</Note>
          ) : (
            <Table
              caption="サブプロセッサの一覧"
              columns={SUB_COLUMNS}
              rows={[...p.subprocessors]}
              rowKey={(r) => r.id}
            />
          )}
          <Note>足す・変えるときは、有効になる 30 日前に全社へお知らせします。</Note>
          <div>
            <Button variant="outlined" icon={<Plus size={14} />}>
              サブプロセッサを足す
            </Button>
          </div>
        </Stack>
      </Section>
    </PageBody>
  );
}
