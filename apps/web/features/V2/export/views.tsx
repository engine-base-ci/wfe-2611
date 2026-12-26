"use client";
// 持ち出す /export の見た目だけの部品（K-2005）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   元の下絵 06_mockup/v1/v1-export.html：持ち出す（何を・形式・書き出す）と、書き出しの履歴
//   書き出しの履歴はチケットの一覧と同じ表（features/V2/list-table.tsx・探す欄と形式の札つき）。表は幅いっぱいに置く（横の細い欄に入れない）
import { Download } from "lucide-react";
import { Button, Callout, Checkbox, NoAccess, PersonName, Select } from "@/components/k";
import { PageBody, PageHeader, Row, Section, type SelectOption } from "@/components/k";
import { Card, Note, Stack } from "@/features/V2/parts";
import { ListTable, type ListColumn, type ListGroup } from "@/features/V2/list-table";

/** 持ち出す物の 1 つ（チェックで選ぶ） */
export interface ExportTarget {
  key: string;
  label: string;
  /** 中身の数など（「案件 6・請求 5・問い合わせ 10」） */
  detail?: string;
  checked: boolean;
}

/** 書き出しの履歴の 1 行 */
export interface ExportRecord {
  id: string;
  when: string;
  what: string;
  format: string;
  who: string;
}

export interface ExportViewProps {
  targets: readonly ExportTarget[];
  formats: readonly SelectOption[];
  /** 選んである形式（formats の value） */
  format: string;
  history: readonly ExportRecord[];
  /** AI が止まっているときの知らせ */
  stopped?: string;
  /** 見る権限が無い役 */
  denied?: boolean;
}

const EXPORT_TITLE = "v2-export-title";

const HISTORY_COLS: readonly ListColumn<ExportRecord>[] = [
  { key: "when", header: "日付", dim: true, cell: (r) => r.when },
  { key: "what", header: "何を", cell: (r) => r.what },
  { key: "format", header: "形式", cell: (r) => r.format },
  { key: "who", header: "誰が", cell: (r) => <PersonName id={r.who} name={r.who} /> },
];

/** 形式の札：履歴に出てくる形式の分だけ */
function formatGroups(history: readonly ExportRecord[]): ListGroup<ExportRecord>[] {
  const formats = [...new Set(history.map((h) => h.format))];
  return [
    {
      key: "format",
      label: "形式",
      options: formats.map((f) => ({ value: f, label: f, match: (r: ExportRecord) => r.format === f })),
    },
  ];
}

function ExportForm({ targets, formats, format }: Pick<ExportViewProps, "targets" | "formats" | "format">) {
  return (
    <Card title="何を持ち出すか">
      <Stack gap="sm">
        {targets.map((t) => (
          <Checkbox
            key={t.key}
            name={`target-${t.key}`}
            defaultChecked={t.checked}
            {...(t.detail ? { description: t.detail } : {})}
          >
            {t.label}
          </Checkbox>
        ))}
      </Stack>
      <Select
        label="形式"
        name="format"
        options={[...formats]}
        defaultValue={format}
        description="JSON の会社モデルは、そのまま別の Kaname に読み込めます"
      />
      <Row>
        <Button icon={<Download size={16} />}>本人確認して書き出す</Button>
      </Row>
      <Note>いつでも、全部持ち出せます。囲い込みません。書き出したファイルは Kaname のサーバーに残りません。</Note>
    </Card>
  );
}

export function ExportView(p: ExportViewProps) {
  if (p.denied)
    return (
      <PageBody labelledBy={EXPORT_TITLE}>
        <PageHeader id={EXPORT_TITLE} title="持ち出す" />
        <NoAccess />
      </PageBody>
    );
  return (
    <PageBody labelledBy={EXPORT_TITLE}>
      <PageHeader
        id={EXPORT_TITLE}
        title="持ち出す"
        sub="会社モデルもデータも、選んで全部書き出す所です。会社モデルは、そのまま別の Kaname に読み込めます"
      />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          {p.stopped}
        </Callout>
      ) : null}
      <Section label="持ち出す">
        <ExportForm targets={p.targets} formats={p.formats} format={p.format} />
      </Section>
      <Section title="書き出しの履歴">
        {p.history.length > 0 ? (
          <ListTable
            label="書き出しの履歴"
            search={{ label: "履歴を探す（何を・誰が）", text: (r) => `${r.when} ${r.what} ${r.format} ${r.who}` }}
            columns={HISTORY_COLS}
            rows={p.history}
            rowKey={(r) => r.id}
            groups={formatGroups(p.history)}
          />
        ) : (
          <Note>まだ書き出していません。書き出すと、いつ・誰が・何を持ち出したかがここに並びます。</Note>
        )}
      </Section>
    </PageBody>
  );
}
