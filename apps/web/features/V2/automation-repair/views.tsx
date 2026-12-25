// 覚え直させる /automations/:id/repair の見た目（K-2007）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
import { Play, Wrench } from "lucide-react";
import { Button, Callout, Empty, PageBody, PageHeader, Radio, RadioGroup } from "@/components/k";
import { Section, Table, TextLink, type BadgeTone, type Column } from "@/components/k";
import { ToneBadge } from "@/features/V2/parts";
import { Card, Grid, Note, Stack, Text } from "@/features/V2/parts";
import "./automation-repair.css";

export type RepairStepStatus = "ok" | "missing" | "pending";
export interface RepairStep {
  no: number;
  text: string;
  status: RepairStepStatus;
}
export interface RepairChoice {
  value: string;
  title: string;
  note: string;
}
export interface RepairVersion {
  ver: string;
  date: string;
  changed: string;
  by: string;
}
/** 止まっている覚えた操作（1 件） */
export interface RepairStopped {
  name: string;
  /** どこで止まったか（例「手順 3/6」） */
  at: string;
  when: string;
  reason: string;
  guess: string;
  steps: readonly RepairStep[];
  /** 自分のAI の見立て */
  aiName: string;
  aiText: string;
  choices: readonly RepairChoice[];
  selected: string;
}
/** 覚え直した後 */
export interface RepairDone {
  name: string;
  summary: string;
  versions: readonly RepairVersion[];
}
export interface AutomationRepairViewProps {
  /** 止まっている物。無ければ「覚え直した」か「何もない」 */
  stopped?: RepairStopped;
  done?: RepairDone;
  /** 担当業務の画面の道 */
  dutiesHref: string;
}

const STEP_BADGE: Record<RepairStepStatus, { tone: BadgeTone; label: string }> = {
  ok: { tone: "success", label: "できた" },
  missing: { tone: "danger", label: "見つからない" },
  pending: { tone: "neutral", label: "まだ" },
};

const STEP_COLUMNS: Column<RepairStep>[] = [
  { key: "no", header: "手順", cell: (r) => r.no, num: true },
  { key: "text", header: "覚えた内容", cell: (r) => r.text },
  {
    key: "status",
    header: "状態",
    cell: (r) => <ToneBadge of={STEP_BADGE[r.status]} />,
  },
];

const VERSION_COLUMNS: Column<RepairVersion>[] = [
  { key: "ver", header: "版", cell: (r) => r.ver },
  { key: "date", header: "日付", cell: (r) => r.date },
  { key: "changed", header: "変わった手順", cell: (r) => r.changed },
  { key: "by", header: "誰が", cell: (r) => r.by },
];

function StoppedBody({ s }: { s: RepairStopped }) {
  return (
    <Stack>
      <Callout tone="warn" title={`${s.name} が ${s.at} で止まりました`}>
        {`${s.when} ・ ${s.reason} ・ ${s.guess}`}
      </Callout>
      <Grid cols={2}>
        <Section title="止まっているもの（1 件）">
          <Stack gap="sm">
            <Table
              caption={`${s.name} の手順`}
              columns={STEP_COLUMNS}
              rows={[...s.steps]}
              rowKey={(r) => String(r.no)}
            />
            <Note>
              ボタンの場所ではなく、何をするかで覚えています。場所が変わっただけなら自動で合わせます。今回は絞り込みの作りそのものが変わったようです。
            </Note>
          </Stack>
        </Section>
        <Section title="直し方を選ぶ">
          <Stack>
            <Card tone="ai" title={`${s.aiName} の見立て`}>
              <Text>{s.aiText}</Text>
            </Card>
            <RadioGroup legend="直し方" hideLegend name="repair-way" defaultValue={s.selected} className="k-v2ar-ways">
              {s.choices.map((c) => (
                <Radio key={c.value} value={c.value} description={c.note}>
                  {c.title}
                </Radio>
              ))}
            </RadioGroup>
            <div>
              <Button icon={<Wrench size={14} />}>覚え直させる</Button>
            </div>
          </Stack>
        </Section>
      </Grid>
    </Stack>
  );
}

function DoneBody({ d }: { d: RepairDone }) {
  return (
    <Stack>
      <Card tone="success" title={`${d.name} を覚え直しました`}>
        <Text>{d.summary}</Text>
      </Card>
      <Section title="版の履歴">
        <Stack>
          <Table caption="覚えた操作の版" columns={VERSION_COLUMNS} rows={[...d.versions]} rowKey={(r) => r.ver} />
          <div>
            <Button icon={<Play size={14} />}>自動実行を再開する</Button>
          </div>
        </Stack>
      </Section>
    </Stack>
  );
}

export function AutomationRepairView({ stopped, done, dutiesHref }: AutomationRepairViewProps) {
  return (
    <PageBody labelledBy="automation-repair-title">
      <PageHeader
        id="automation-repair-title"
        title="覚え直させる"
        sub="外部サービスの画面が変わって止まったとき、AI に手順を覚え直させます"
      />
      {stopped ? (
        <StoppedBody s={stopped} />
      ) : done ? (
        <DoneBody d={done} />
      ) : (
        <Empty
          title="止まっているものはありません"
          icon={<Wrench size={24} />}
          action={<TextLink href={dutiesHref}>担当業務を見る</TextLink>}
        >
          外部サービスの画面が変わって止まったとき、ここに出ます。小さな変更なら自動で合わせます。
        </Empty>
      )}
    </PageBody>
  );
}
