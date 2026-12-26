"use client";
// 取り込み /import の見た目だけの部品（K-2005）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   元の下絵 06_mockup/v1/v1-import.html：取り込む（落とす所）→ 読んだ結果（自分のAIの案・人が押すまで本番に入らない）→ 取り込み済み
//   表（読んだ結果・取り込み済み）はチケットの一覧と同じ表（features/V2/list-table.tsx・探す欄と状態の札つき）
import { Upload } from "lucide-react";
import { Button, Callout, Empty, NoAccess } from "@/components/k";
import { PageBody, PageHeader, Row, Section } from "@/components/k";
import type { BadgeTone } from "@/components/k";
import { ToneBadge } from "@/features/V2/parts";
import { Card, KV, Note, Stack, Text } from "@/features/V2/parts";
import { ListTable, type ListColumn, type ListGroup } from "@/features/V2/list-table";
import "./import.css";

export type ImportStatus = "waiting" | "queued";

/** 読んだ結果の 1 行（入れたもの・読んで分かったこと・自分のAIの案） */
export interface ImportFinding {
  id: string;
  file: string;
  found: string;
  proposal: string;
  status: ImportStatus;
  /** 行の操作の字（読むのを待っている行には無い） */
  action?: string;
}

/** 取り込み済みの 1 行 */
export interface ImportDone {
  id: string;
  when: string;
  what: string;
  count: number;
  into: string;
}

export interface ImportViewProps {
  /** 自分のAIの名前（「高本AI」） */
  aiName: string;
  /** 何を入れると何の案になるか */
  kinds: readonly { from: string; to: string }[];
  findings: readonly ImportFinding[];
  /** 読んだ結果に添える、自分のAIのひとこと */
  aiNote?: string;
  done: readonly ImportDone[];
  /** AI が止まっているときの知らせ */
  stopped?: string;
  /** 見る権限が無い役 */
  denied?: boolean;
}

const IMPORT_TITLE = "v2-import-title";
const STATUS: Record<ImportStatus, { label: string; tone: BadgeTone }> = {
  waiting: { label: "確認待ち", tone: "warning" },
  queued: { label: "読むのを待っています", tone: "neutral" },
};

const FINDING_COLS: readonly ListColumn<ImportFinding>[] = [
  { key: "file", header: "入れたもの", cell: (r) => r.file },
  { key: "found", header: "読んで分かったこと", wrap: true, cell: (r) => r.found },
  { key: "proposal", header: "案", wrap: true, cell: (r) => r.proposal },
  { key: "status", header: "状態", cell: (r) => <ToneBadge of={STATUS[r.status]} /> },
  {
    key: "act",
    header: "操作",
    cell: (r) =>
      r.action ? (
        <Button variant="outlined" size="sm">
          {r.action}
        </Button>
      ) : null,
  },
];
const FINDING_GROUPS: readonly ListGroup<ImportFinding>[] = [
  {
    key: "status",
    label: "状態",
    options: [
      { value: "waiting", label: STATUS.waiting.label, match: (r) => r.status === "waiting" },
      { value: "queued", label: STATUS.queued.label, match: (r) => r.status === "queued" },
    ],
  },
];

const DONE_COLS: readonly ListColumn<ImportDone>[] = [
  { key: "when", header: "いつ", dim: true, cell: (r) => r.when },
  { key: "what", header: "何を", cell: (r) => r.what },
  { key: "count", header: "件数", num: true, cell: (r) => r.count },
  { key: "into", header: "入った先", cell: (r) => r.into },
];

function DropZone({ aiName, kinds }: Pick<ImportViewProps, "aiName" | "kinds">) {
  return (
    <Stack>
      <div className="k-v2imp-drop">
        <Upload size={24} aria-hidden="true" />
        <p className="k-v2imp-drop-title">ここにファイルを落とす、または選ぶ</p>
        <Note>{`形式は問いません（PDF・Excel・CSV・画像・メール・音声）。${aiName}が読んで案を出します`}</Note>
        <Row>
          <Button icon={<Upload size={16} />}>ファイルを選ぶ</Button>
          <Button variant="outlined">Google ドライブから選ぶ</Button>
        </Row>
      </div>
      <Card title="入れたものが何になるか">
        <KV items={kinds.map((k) => ({ k: k.from, v: k.to }))} />
      </Card>
      <Note>取り込んだものは「読んだ結果」に出ます。人が押すまで、本番の台帳には入りません。</Note>
    </Stack>
  );
}

function Findings({ aiName, findings, aiNote }: Pick<ImportViewProps, "aiName" | "findings" | "aiNote">) {
  if (findings.length === 0)
    return (
      <Empty title="まだ読んだものがありません" icon={<Upload size={24} />}>
        ファイルを入れると、{aiName}が読んだ結果と案がここに並びます。
      </Empty>
    );
  return (
    <Section title="読んだ結果">
      <Stack>
        <Note>{`${aiName}の案です。押すと本番に入ります`}</Note>
        <ListTable
          label="読んだ結果"
          search={{
            label: "入れたもの・案で探す",
            text: (r) => `${r.file} ${r.found} ${r.proposal}`,
          }}
          columns={FINDING_COLS}
          rows={findings}
          rowKey={(r) => r.id}
          groups={FINDING_GROUPS}
        />
        {aiNote ? (
          <Card title={aiName} tone="ai">
            <Text>{aiNote}</Text>
          </Card>
        ) : null}
      </Stack>
    </Section>
  );
}

export function ImportView(p: ImportViewProps) {
  if (p.denied)
    return (
      <PageBody labelledBy={IMPORT_TITLE}>
        <PageHeader id={IMPORT_TITLE} title="取り込み" />
        <NoAccess />
      </PageBody>
    );
  return (
    <PageBody labelledBy={IMPORT_TITLE}>
      <PageHeader
        id={IMPORT_TITLE}
        title="取り込み"
        sub={`いまある顧客リスト・請求書・メール・画像を入れて、${p.aiName}が読んだ案を確かめてから本番に入れる所です`}
      />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          {p.stopped}
        </Callout>
      ) : null}
      {/* 頁の最初の区画：見出しの上の余白を取らない（見出しの帯のすぐ下から始める・import.css） */}
      <div className="k-v2imp-first">
        <Section title="取り込む">
          <DropZone aiName={p.aiName} kinds={p.kinds} />
        </Section>
      </div>
      <Findings aiName={p.aiName} findings={p.findings} {...(p.aiNote ? { aiNote: p.aiNote } : {})} />
      {p.done.length > 0 ? (
        <Section title="取り込み済み">
          <ListTable
            label="取り込み済み"
            search={{ label: "何を・入った先で探す", text: (r) => `${r.when} ${r.what} ${r.into}` }}
            columns={DONE_COLS}
            rows={p.done}
            rowKey={(r) => r.id}
          />
        </Section>
      ) : null}
    </PageBody>
  );
}
