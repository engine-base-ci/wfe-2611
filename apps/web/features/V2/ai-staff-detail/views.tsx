"use client";
// AI社員の1体（/ai-staff/:id）の見た目だけの部品（K-2006）。入力は props だけ。仮の値は sample.ts
//   三画面（features/V2/detail.tsx の Panes）：左に AI社員の一覧（表・検索つき）・右に選んだ 1 体（Detail：札・名前・何をする所か → 中身 → 押す物は下の端）。
//   表はチケットの一覧と同じ表（company-model/list-table.tsx）。直近の動きはレーンの流れ図（Lanes）。決めた数は進みの棒（Meter）
import { Check, Plus, ScrollText } from "lucide-react";
import { Badge, Button, Callout, Tabs, type BadgeTone } from "@/components/k";
import { PageBody, PageHeader, Row, TextLink } from "@/components/k";
import { Detail, DetailSection, Facts, Lanes, Panes, type StepData } from "@/features/V2/detail";
import { Card, Item, List, Meter, Note, Stack, Text } from "@/features/V2/parts";
import { optionsOf } from "@/features/V2/ai-staff/rows";
import { ListTable, type ListColumn } from "@/features/V2/company-model/list-table";
import { type ListFilter, type ListSearch } from "@/features/V2/company-model/list-table";
import { StaffName } from "@/features/V2/ai-staff/views";

interface Mark {
  label: string;
  tone: BadgeTone;
}
/** 左の一覧の 1 行（AI社員の 1 体） */
export interface StaffPick {
  id: string;
  name: string;
  state: Mark;
}
export interface StaffDuty {
  id: string;
  work: string;
  when: string;
  /** 外に出るか（承認が要る・出ない） */
  out: Mark;
}
export interface StaffMeans {
  key: string;
  name: string;
  use: string;
  status: Mark;
  limit: string;
}
export interface StaffWorkType {
  key: string;
  name: string;
  kind: string;
  version: string;
  /** 付けた経路（プラン・運営・ワークスペース） */
  route: string;
  status: Mark;
  /** 行の操作（外す・戻す・版を上げる）。無ければ操作なし */
  act?: string;
}
export type StaffTab = "body" | "means" | "types";
export interface AiStaffDetailViewProps {
  /** 左の一覧（ワークスペースの AI社員） */
  staff: readonly StaffPick[];
  /** 開いている 1 体 */
  id: string;
  name: string;
  source: string;
  state: Mark;
  /** 何をする所か（名前のすぐ下の 1 行） */
  ask: string;
  facts: readonly { k: string; v: string }[];
  duties: readonly StaffDuty[];
  personalRules: readonly string[];
  guards: readonly string[];
  /** 直近の動き（古い順） */
  trail: readonly StepData[];
  trailTotal: number;
  means: readonly StaffMeans[];
  meansNote: string;
  types: readonly StaffWorkType[];
  typesNote: string;
  /** 開いているタブ */
  tab: StaffTab;
  /** 業務の型を外せるか（ワークスペースの権限者だけ） */
  canDetach: boolean;
  stopped?: { repairHref: string };
}

const mark = (m: Mark) => <Badge tone={m.tone}>{m.label}</Badge>;

const PICK_COLS: readonly ListColumn<StaffPick>[] = [
  { key: "name", header: "AI社員", cell: (s) => <StaffName id={s.id} name={s.name} /> },
  { key: "state", header: "状態", cell: (s) => mark(s.state) },
];
const PICK_SEARCH: ListSearch<StaffPick> = { label: "名前で探す", text: (s) => `${s.name} ${s.state.label}` };

/** 左の一覧：AI社員の表（選んだ 1 体に面） */
function StaffList({ staff, id }: { staff: readonly StaffPick[]; id: string }) {
  return (
    <div className="k-v2d-pane-top">
      <ListTable
        label="AI社員"
        columns={PICK_COLS}
        rows={staff}
        rowKey={(s) => s.id}
        openKey={id}
        search={PICK_SEARCH}
      />
    </div>
  );
}

const DUTY_COLS: readonly ListColumn<StaffDuty>[] = [
  { key: "work", header: "業務", cell: (r) => r.work },
  { key: "when", header: "いつ", cell: (r) => r.when },
  { key: "out", header: "外に出る", cell: (r) => mark(r.out) },
];

function Body({ p }: { p: AiStaffDetailViewProps }) {
  return (
    <Stack gap="lg">
      <DetailSection title="基本">
        <Facts items={p.facts} />
      </DetailSection>
      <DetailSection title={`やること（担当業務）　${p.duties.length} 件`}>
        <ListTable label="担当業務" columns={DUTY_COLS} rows={p.duties} rowKey={(r) => r.id} />
      </DetailSection>
      <DetailSection
        title="個人ルール"
        acts={
          <Button variant="outlined" size="sm" icon={<Plus size={16} />}>
            足す
          </Button>
        }
      >
        <Note>運営が配ったAI社員でも、これだけは足せます。</Note>
        <List label="個人ルール">
          {p.personalRules.map((t) => (
            <Item key={t} lead={<ScrollText size={16} aria-hidden="true" />} title={t} />
          ))}
        </List>
      </DetailSection>
      <DetailSection title={`守るルール　${p.guards.length} 件`}>
        <List label="守るルール">
          {p.guards.map((t) => (
            <Item key={t} lead={<Check size={16} aria-hidden="true" />} title={t} />
          ))}
        </List>
      </DetailSection>
      <DetailSection
        title="直近の動き"
        acts={<TextLink href="/audit">{`記録をすべて見る（${p.trailTotal} 件）`}</TextLink>}
      >
        <Lanes label="直近の動き" log={p.trail} />
      </DetailSection>
    </Stack>
  );
}

const MEANS_COLS: readonly ListColumn<StaffMeans>[] = [
  { key: "name", header: "手段", cell: (r) => r.name },
  { key: "status", header: "このAI社員", cell: (r) => mark(r.status) },
  { key: "use", header: "何に使う", wrap: true, cell: (r) => r.use },
  { key: "limit", header: "ワークスペースの制限", wrap: true, cell: (r) => r.limit },
];
const MEANS_SEARCH: ListSearch<StaffMeans> = {
  label: "手段・使い道で探す",
  text: (r) => `${r.name} ${r.use} ${r.limit}`,
};
const MEANS_FILTER: ListFilter<StaffMeans> = {
  label: "このAI社員",
  options: optionsOf(["使う", "まだ使えません"]),
  of: (r) => r.status.label,
};

function Means({ p }: { p: AiStaffDetailViewProps }) {
  return (
    <Stack>
      <ListTable
        label="使える手段"
        columns={MEANS_COLS}
        rows={p.means}
        rowKey={(r) => r.key}
        filter={MEANS_FILTER}
        search={MEANS_SEARCH}
      />
      <Callout>{p.meansNote}</Callout>
    </Stack>
  );
}

const TYPES_SEARCH: ListSearch<StaffWorkType> = {
  label: "業務の型で探す",
  text: (r) => `${r.name} ${r.kind} ${r.version} ${r.route}`,
};
const TYPES_FILTER: ListFilter<StaffWorkType> = {
  label: "種類",
  options: optionsOf(["目標", "業務", "作り方"]),
  of: (r) => r.kind,
};

function Types({ p }: { p: AiStaffDetailViewProps }) {
  const cols: readonly ListColumn<StaffWorkType>[] = [
    { key: "name", header: "業務の型", cell: (r) => r.name },
    { key: "kind", header: "種類", cell: (r) => <Badge>{r.kind}</Badge> },
    { key: "status", header: "状態", cell: (r) => mark(r.status) },
    { key: "version", header: "版", cell: (r) => r.version },
    { key: "route", header: "付けた経路", cell: (r) => r.route },
    {
      key: "act",
      header: "操作",
      cell: (r) =>
        r.act ? (
          <Button variant="ghost" size="sm" disabled={!p.canDetach}>
            {r.act}
          </Button>
        ) : null,
    },
  ];
  return (
    <Stack>
      <ListTable
        label="使える業務の型"
        columns={cols}
        rows={p.types}
        rowKey={(r) => r.key}
        filter={TYPES_FILTER}
        search={TYPES_SEARCH}
      />
      {p.canDetach ? null : <Note>業務の型を外す・戻すのは、ワークスペースの権限のある人だけです。</Note>}
      <Callout>{p.typesNote}</Callout>
      <Row>
        <TextLink href="/policies">ワークスペースの範囲で絞る</TextLink>
      </Row>
    </Stack>
  );
}

function Stopped({ href }: { href: string }) {
  return (
    <Callout tone="warn" title="AI は止まっています">
      人が見る・押すものはそのままです。このAI社員が拾う・作る部分だけ止まっています。止まった理由と直し方は{" "}
      <TextLink href={href}>止まっているものを直す</TextLink> にあります。
    </Callout>
  );
}

const TITLE_ID = "ai-staff-detail-title";
const HEAD_SUB = "1 体を選んで、中身を見る・担当業務と個人ルールを直す";

export function AiStaffDetailView(p: AiStaffDetailViewProps) {
  return (
    <PageBody labelledBy={TITLE_ID} fixed>
      <PageHeader id={TITLE_ID} title="AI社員" sub={HEAD_SUB} />
      {p.stopped ? <Stopped href={p.stopped.repairHref} /> : null}
      <Panes
        label="AI社員"
        mview="detail"
        back="/ai-staff"
        list={<StaffList staff={p.staff} id={p.id} />}
        detail={
          <Detail
            tags={[{ label: p.source, tone: "neutral" }, p.state]}
            title={p.name}
            ask={p.ask}
            acts={
              <Row>
                <Button>担当業務を編集</Button>
                <Button variant="ghost">このAI社員を消す</Button>
              </Row>
            }
          >
            <Tabs
              key={p.tab}
              label="AI社員の中身"
              defaultValue={p.tab}
              items={[
                { value: "body", label: "中身", panel: <Body p={p} /> },
                { value: "means", label: `使える手段 ${p.means.length}`, panel: <Means p={p} /> },
                { value: "types", label: `使える業務の型 ${p.types.length}`, panel: <Types p={p} /> },
              ]}
            />
          </Detail>
        }
      />
    </PageBody>
  );
}

export type DeleteKind = "del" | "move" | "stop" | "keep";
export interface DeleteEffect {
  what: string;
  result: string;
  kind: DeleteKind;
}
export interface DeleteHandover {
  key: string;
  what: string;
  count: number;
  plan: string;
  acts: readonly string[];
  decided: boolean;
}
export interface AiStaffDeleteViewProps {
  /** 左の一覧（ワークスペースの AI社員） */
  staff: readonly StaffPick[];
  /** 消そうとしている 1 体 */
  id: string;
  name: string;
  source: string;
  /** 影響を見た種類の数（全部） */
  total: number;
  effects: readonly DeleteEffect[];
  handover: readonly DeleteHandover[];
  cloneName: string;
  cloneNote: string;
}

const KIND: Record<DeleteKind, Mark> = {
  del: { label: "消える", tone: "danger" },
  move: { label: "移る", tone: "warning" },
  stop: { label: "止まる", tone: "progress" },
  keep: { label: "残る", tone: "neutral" },
};

const EFFECT_COLS: readonly ListColumn<DeleteEffect>[] = [
  { key: "what", header: "何が", cell: (r) => r.what },
  { key: "kind", header: "どうなる", cell: (r) => mark(KIND[r.kind]) },
  { key: "result", header: "中身", wrap: true, cell: (r) => r.result },
];
const EFFECT_SEARCH: ListSearch<DeleteEffect> = { label: "何が・中身で探す", text: (r) => `${r.what} ${r.result}` };
const EFFECT_FILTER: ListFilter<DeleteEffect> = {
  label: "どうなる",
  options: optionsOf(["消える", "移る", "止まる", "残る"]),
  of: (r) => KIND[r.kind].label,
};
const HAND_COLS: readonly ListColumn<DeleteHandover>[] = [
  { key: "what", header: "何を", cell: (r) => r.what },
  { key: "count", header: "件数", num: true, cell: (r) => `${r.count} 件` },
  { key: "plan", header: "案", wrap: true, cell: (r) => r.plan },
  {
    key: "acts",
    header: "決める",
    cell: (r) =>
      r.decided ? (
        <Badge tone="success">決めた</Badge>
      ) : (
        <span className="k-v2air-acts">
          {r.acts.map((a) => (
            <Button key={a} variant="outlined" size="sm">
              {a}
            </Button>
          ))}
        </span>
      ),
  },
];

export function AiStaffDeleteView(p: AiStaffDeleteViewProps) {
  const decided = p.handover.filter((h) => h.decided).length;
  const open = p.handover.length - decided;
  return (
    <PageBody labelledBy={TITLE_ID} fixed>
      <PageHeader id={TITLE_ID} title="AI社員" sub={HEAD_SUB} />
      <Panes
        label="AI社員"
        mview="detail"
        back="/ai-staff"
        list={<StaffList staff={p.staff} id={p.id} />}
        detail={
          <Detail
            tags={[
              { label: p.source, tone: "neutral" },
              { label: "消す前の確かめ", tone: "danger" },
            ]}
            title={`${p.name} を消す`}
            ask="引き継ぎ先を全部決めるまで消せません。運営が配った定義は運営に残り、このワークスペースの設定だけ消えます"
            acts={
              <Row>
                <Button variant="danger" disabled={open > 0}>
                  消す
                </Button>
                <Button variant="outlined">{`${p.cloneName}の案を全部採る`}</Button>
                <Button variant="ghost">やめる</Button>
              </Row>
            }
          >
            <DetailSection title="引き継ぎ先を決める">
              <Meter
                label={`${p.cloneName}が案を出しました。1 行ずつ決めます`}
                value={decided}
                max={p.handover.length}
                text={`${decided} / ${p.handover.length} 決定`}
                tone={open > 0 ? "warning" : "success"}
              />
              <ListTable label="引き継ぎ先" columns={HAND_COLS} rows={p.handover} rowKey={(r) => r.key} />
              {open > 0 ? (
                <Callout tone="warn">{`決めていないものが ${open} 件あります。決めるまで「消す」は押せません。`}</Callout>
              ) : null}
            </DetailSection>
            <Card tone="ai" title={`${p.cloneName} から`} acts={<Button variant="outlined">止める</Button>}>
              <Text>{p.cloneNote}</Text>
            </Card>
            <DetailSection title={`消すときに起きること　全 ${p.total} 種類`}>
              <ListTable
                label="消すときに起きること"
                columns={EFFECT_COLS}
                rows={p.effects}
                rowKey={(r) => r.what}
                filter={EFFECT_FILTER}
                search={EFFECT_SEARCH}
              />
              <Note>
                {`ここに無い ${p.total - p.effects.length} 種類（チケット・目標の中身・メンバーの設定 など）は、そのまま残ります。`}
              </Note>
            </DetailSection>
          </Detail>
        }
      />
    </PageBody>
  );
}
