// 持ち出す /export の見た目だけの部品（K-2005）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   元の下絵 06_mockup/v1/v1-export.html：持ち出す（何を・形式・書き出す）と、書き出しの履歴
import { Download } from "lucide-react";
import { Button, Callout, Checkbox, NoAccess, Select, Table } from "@/components/k";
import { PageBody, PageHeader, Row, Section, type Column, type SelectOption } from "@/components/k";
import { Card, Note, Split, Stack } from "@/features/V2/parts";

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

const HISTORY_COLUMNS: Column<ExportRecord>[] = [
  { key: "when", header: "日付", cell: (r) => r.when },
  { key: "what", header: "何を", cell: (r) => r.what },
  { key: "format", header: "形式", cell: (r) => r.format },
  { key: "who", header: "誰が", cell: (r) => r.who },
];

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
      <Select label="形式" name="format" options={[...formats]} defaultValue={format} />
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
        sub="会社モデルもデータも、全部書き出せます。会社モデルは、そのまま別の Kaname に読み込めます"
      />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          {p.stopped}
        </Callout>
      ) : null}
      <Section label="持ち出す">
        <Split
          main={<ExportForm targets={p.targets} formats={p.formats} format={p.format} />}
          side={
            <Card title="書き出しの履歴">
              {p.history.length > 0 ? (
                <Table caption="書き出しの履歴" columns={HISTORY_COLUMNS} rows={[...p.history]} rowKey={(r) => r.id} />
              ) : (
                <Note>まだ書き出していません。</Note>
              )}
            </Card>
          }
        />
      </Section>
    </PageBody>
  );
}
