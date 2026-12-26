"use client";
// AI社員（/ai-staff）の見た目だけの部品（K-2006）。入力は props だけ。仮の値は sample.ts
//   一覧はチケットの一覧と同じ表（company-model/list-table.tsx・絞り込みと検索つき）。体数の枠は進みの棒（parts の Meter）
import { Bot, Plus } from "lucide-react";
import { Badge, Button, Callout, Dialog, Empty, type BadgeTone } from "@/components/k";
import { PageBody, PageHeader, Section, TextLink } from "@/components/k";
import { Radio, RadioGroup, Select, TextField, type SelectOption } from "@/components/k";
import { Card, Item, List, Meter, Note, Stack, Text } from "@/features/V2/parts";
import { ListTable, type ListColumn } from "@/features/V2/company-model/list-table";
import { type ListFilter, type ListSearch } from "@/features/V2/company-model/list-table";
import { RowLead, RowTitle, optionsOf } from "./rows";

export interface AiStaffCard {
  id: string;
  name: string;
  /** 出どころ（運営が配布・ワークスペースで作成・個人で作成） */
  source: string;
  duties: readonly string[];
  /** 効く範囲（ワークスペース全体・グループの名前） */
  scope: string;
  entrustedTo: string;
  state: { label: string; tone: BadgeTone };
}
export interface AiStaffCatalogItem {
  key: string;
  name: string;
  does: string;
  /** 選べない訳（プランに無い など）。無ければ選べる */
  locked?: string;
}
export interface AiStaffCreate {
  sources: readonly { value: string; label: string; note: string }[];
  source: string;
  shareOptions: SelectOption[];
  share: string;
  catalog: readonly AiStaffCatalogItem[];
  catalogNote: string;
}
export interface AiStaffViewProps {
  /** 自分のAI の名前（「高本AI」） */
  cloneName: string;
  cloneNote: string;
  staff: readonly AiStaffCard[];
  /** ほかの人から託されたAI社員 */
  entrusted: readonly AiStaffCard[];
  used: number;
  limit: number;
  /** AI が止まっているとき：直す画面の道 */
  stopped?: { repairHref: string };
  /** 「AI社員を作る」の小窓を開いた形 */
  create?: AiStaffCreate;
}

/** 表の中の AI社員の名前（顔の印つき・押すとその 1 体が開く）。1 体の画面の左の一覧も同じ物を使う */
export function StaffName({ id, name }: { id: string; name: string }) {
  return (
    <RowTitle href={`/ai-staff/${id}`}>
      <RowLead icon={<Bot size={16} aria-hidden="true" />}>{name}</RowLead>
    </RowTitle>
  );
}

const STAFF_COLS: readonly ListColumn<AiStaffCard>[] = [
  { key: "name", header: "AI社員", cell: (s) => <StaffName id={s.id} name={s.name} /> },
  { key: "state", header: "状態", cell: (s) => <Badge tone={s.state.tone}>{s.state.label}</Badge> },
  { key: "duties", header: "担当業務", wrap: true, cell: (s) => s.duties.join(" ／ ") },
  { key: "scope", header: "効く範囲", cell: (s) => s.scope },
  { key: "to", header: "託されている人", cell: (s) => s.entrustedTo },
  { key: "source", header: "出どころ", cell: (s) => <Badge>{s.source}</Badge> },
];
const STAFF_SEARCH: ListSearch<AiStaffCard> = {
  label: "名前・担当業務で探す",
  text: (s) => `${s.name} ${s.duties.join(" ")} ${s.scope} ${s.entrustedTo}`,
};
const STAFF_FILTER: ListFilter<AiStaffCard> = {
  label: "出どころ",
  options: optionsOf(["運営が配布", "ワークスペースで作成", "個人で作成"]),
  of: (s) => s.source,
};

function CreateDialog({ c, cloneName }: { c: AiStaffCreate; cloneName: string }) {
  return (
    <Dialog
      title="AI社員を作る"
      size="connect"
      open
      onOpenChange={() => undefined}
      actions={
        <>
          <Button variant="ghost">やめる</Button>
          <Button>{cloneName}と担当業務を決める</Button>
        </>
      }
    >
      <Stack>
        <TextField label="名前" name="staff-name" placeholder="例：見積社員" />
        <RadioGroup legend="どこから" name="staff-source" defaultValue={c.source}>
          {c.sources.map((o) => (
            <Radio key={o.value} value={o.value} description={o.note}>
              {o.label}
            </Radio>
          ))}
        </RadioGroup>
        <Select label="誰に託す" name="staff-share" options={c.shareOptions} defaultValue={c.share} />
        <List label="運営が配っているAI社員">
          {c.catalog.map((it) => (
            <Item
              key={it.key}
              lead={<Bot size={16} aria-hidden="true" />}
              title={it.name}
              note={it.does}
              {...(it.locked ? { tone: "quiet" as const } : {})}
              side={
                it.locked ? (
                  <Badge>{it.locked}</Badge>
                ) : (
                  <Button variant="outlined" size="sm">
                    選ぶ
                  </Button>
                )
              }
            />
          ))}
        </List>
        <Note>{c.catalogNote}</Note>
      </Stack>
    </Dialog>
  );
}

export function AiStaffView(p: AiStaffViewProps) {
  const left = Math.max(p.limit - p.used, 0);
  const none = p.staff.length === 0 && p.entrusted.length === 0;
  return (
    <PageBody labelledBy="ai-staff-title">
      <PageHeader
        id="ai-staff-title"
        title="AI社員"
        sub="いるAI社員を探して開く・増やす・人に託す。行の名前を押すと、その 1 体の中身が開きます"
        actions={
          <Button icon={<Plus size={16} />} disabled={left === 0}>
            AI社員を作る
          </Button>
        }
      />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          人が見る・押すものはそのままです。AI社員が拾う・配る・一次確認する部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stopped.repairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      {none ? (
        <Empty
          title="まだAI社員がいません"
          icon={<Bot size={24} />}
          action={
            <Button variant="outlined" icon={<Plus size={16} />}>
              AI社員を作る
            </Button>
          }
        >
          最初の 1 体を作るとここに並びます。運営が配っているAI社員から選ぶか、{p.cloneName}
          と一緒に担当業務を決めて作れます。
        </Empty>
      ) : (
        <>
          <Card tone="ai" title={p.cloneName}>
            <Text>{p.cloneNote}</Text>
          </Card>
          <Section title={`ワークスペースのAI社員　${p.used} 体`}>
            <Stack gap="sm">
              <Meter
                label="体数の枠（上限はプランで決まります）"
                value={p.used}
                max={p.limit}
                text={
                  left > 0
                    ? `${p.used} / ${p.limit} 体 ・ あと ${left} 体 作れます`
                    : `${p.used} / ${p.limit} 体 ・ 上限です`
                }
                {...(left === 0 ? { tone: "warning" as const } : {})}
              />
              <ListTable
                label="ワークスペースのAI社員"
                columns={STAFF_COLS}
                rows={p.staff}
                rowKey={(s) => s.id}
                filter={STAFF_FILTER}
                search={STAFF_SEARCH}
              />
            </Stack>
          </Section>
          <Section title={`託されたAI社員　${p.entrusted.length} 体`}>
            {p.entrusted.length === 0 ? (
              <Note>ほかの人から託されたAI社員はいません。託されると、ここに並びます。</Note>
            ) : (
              <ListTable
                label="託されたAI社員"
                columns={STAFF_COLS}
                rows={p.entrusted}
                rowKey={(s) => s.id}
                filter={STAFF_FILTER}
                search={STAFF_SEARCH}
              />
            )}
          </Section>
        </>
      )}
      {p.create ? <CreateDialog c={p.create} cloneName={p.cloneName} /> : null}
    </PageBody>
  );
}
