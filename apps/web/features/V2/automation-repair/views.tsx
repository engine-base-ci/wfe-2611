"use client";
// 覚え直させる /automations/:id/repair の見た目（K-2007）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   止まっている 1 件の中身（features/V2/detail.tsx の Detail：札・名前・何をする所か → 止まった訳 → 手順 → 直し方 → 押す物）。
//   この画面は三画面の箱でなく頁全体が流れるので、押す物の帯は貼り付けず中身の最後に置く（貼り付けると、流れる中身の字に重なる・automation-repair.css）。
//   手順と版の表はチケットの一覧と同じ表（features/V2/list-table.tsx）。どこまで進んだかは進みの棒（parts の Meter）
import { Play, Wrench } from "lucide-react";
import { Button, Empty, PageBody, PageHeader, Radio, RadioGroup } from "@/components/k";
import { TextLink, type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Detail, DetailSection, Facts } from "@/features/V2/detail";
import { ToneBadge } from "@/features/V2/parts";
import { Card, Meter, Note, Text } from "@/features/V2/parts";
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

const STEP_COLS: readonly ListColumn<RepairStep>[] = [
  { key: "no", header: "手順", num: true, cell: (r) => r.no },
  { key: "text", header: "覚えた内容", wrap: true, cell: (r) => r.text },
  { key: "status", header: "状態", cell: (r) => <ToneBadge of={STEP_BADGE[r.status]} /> },
];

const VERSION_COLS: readonly ListColumn<RepairVersion>[] = [
  { key: "ver", header: "版", cell: (r) => r.ver },
  { key: "date", header: "日付", cell: (r) => r.date },
  { key: "changed", header: "変わった手順", wrap: true, cell: (r) => r.changed },
  { key: "by", header: "誰が", cell: (r) => r.by },
];

/** 止まっている 1 件：何が止まったか → 何をする所か → 止まった訳 → 覚えた手順 → 直し方を選ぶ → 「覚え直させる」（中身の最後）。
 *  進みの棒は赤（止まっている＝札の「止まっている」と同じ意味の色） */
function StoppedBody({ s }: { s: RepairStopped }) {
  const done = s.steps.filter((x) => x.status === "ok").length;
  return (
    <Detail
      tags={[
        { label: "止まっている", tone: "danger" },
        { label: s.at, tone: "neutral" },
      ]}
      title={s.name}
      ask={`${s.at} で止まりました。直し方を選んで「覚え直させる」を押します`}
      acts={<Button icon={<Wrench size={14} />}>覚え直させる</Button>}
    >
      <DetailSection title="止まった訳">
        <Facts
          items={[
            { k: "いつ", v: s.when },
            { k: "どこで", v: s.at },
            { k: "訳", v: s.reason },
            { k: "見立て", v: s.guess },
          ]}
        />
      </DetailSection>
      <DetailSection title="覚えた手順">
        <Meter
          label="できた手順"
          value={done}
          max={s.steps.length}
          text={`${done} / ${s.steps.length}`}
          tone="danger"
        />
        <ListTable label={`${s.name} の手順`} columns={STEP_COLS} rows={s.steps} rowKey={(r) => String(r.no)} />
        <Note>
          ボタンの場所ではなく、何をするかで覚えています。場所が変わっただけなら自動で合わせます。今回は絞り込みの作りそのものが変わったようです。
        </Note>
      </DetailSection>
      <DetailSection title="直し方を選ぶ">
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
      </DetailSection>
    </Detail>
  );
}

/** 覚え直した後：何を直したか → 版の履歴 → 「自動実行を再開する」（中身の最後） */
function DoneBody({ d }: { d: RepairDone }) {
  return (
    <Detail
      tags={[{ label: "覚え直した", tone: "success" }]}
      title={d.name}
      ask="覚え直しました。版の履歴を確かめて「自動実行を再開する」を押します"
      acts={<Button icon={<Play size={14} />}>自動実行を再開する</Button>}
    >
      <DetailSection title="直したこと">
        <Card tone="success" label="直したこと">
          <Text>{d.summary}</Text>
        </Card>
      </DetailSection>
      <DetailSection title="版の履歴">
        <ListTable label="覚えた操作の版" columns={VERSION_COLS} rows={d.versions} rowKey={(r) => r.ver} />
      </DetailSection>
    </Detail>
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
        <div className="k-v2ar-flow">
          <StoppedBody s={stopped} />
        </div>
      ) : done ? (
        <div className="k-v2ar-flow">
          <DoneBody d={done} />
        </div>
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
