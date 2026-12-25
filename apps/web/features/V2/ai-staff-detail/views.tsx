"use client";
// AI社員の1体（/ai-staff/:id）の見た目だけの部品（K-2006）。入力は props だけ。仮の値は sample.ts
import { Check, Plus, ScrollText } from "lucide-react";
import { Badge, Button, Callout, Table, Tabs, type BadgeTone, type Column } from "@/components/k";
import { PageBody, PageHeader, Row, Section, TextLink } from "@/components/k";
import { Card, Item, KV, List, Note, Split, Stack, Text } from "@/features/V2/parts";

interface Mark {
  label: string;
  tone: BadgeTone;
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
  name: string;
  source: string;
  state: Mark;
  facts: readonly { k: string; v: string }[];
  duties: readonly StaffDuty[];
  personalRules: readonly string[];
  guards: readonly string[];
  trail: readonly { time: string; text: string }[];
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

function Body(p: AiStaffDetailViewProps) {
  const dutyCols: Column<StaffDuty>[] = [
    { key: "work", header: "業務", cell: (r) => r.work },
    { key: "when", header: "いつ", cell: (r) => r.when },
    { key: "out", header: "外に出る", cell: (r) => mark(r.out) },
  ];
  return (
    <Split
      main={
        <>
          <Card title="基本">
            <KV items={p.facts} />
          </Card>
          <Card title={`やること（担当業務）　${p.duties.length} 件`}>
            <Table caption="担当業務" columns={dutyCols} rows={[...p.duties]} rowKey={(r) => r.id} />
          </Card>
          <Card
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
          </Card>
        </>
      }
      side={
        <>
          <Card title={`守るルール　${p.guards.length} 件`}>
            <List label="守るルール">
              {p.guards.map((t) => (
                <Item key={t} lead={<Check size={16} aria-hidden="true" />} title={t} />
              ))}
            </List>
          </Card>
          <Card title="記録（直近）" acts={<TextLink href="/audit">すべて見る（{p.trailTotal} 件）</TextLink>}>
            <List label="直近の記録">
              {p.trail.map((t) => (
                <Item key={`${t.time}${t.text}`} lead={t.time} title={t.text} />
              ))}
            </List>
          </Card>
        </>
      }
    />
  );
}

function Means(p: AiStaffDetailViewProps) {
  const cols: Column<StaffMeans>[] = [
    { key: "name", header: "手段", cell: (r) => r.name },
    { key: "use", header: "何に使う", cell: (r) => r.use },
    { key: "status", header: "このAI社員", cell: (r) => mark(r.status) },
    { key: "limit", header: "ワークスペースの制限", cell: (r) => r.limit },
  ];
  return (
    <Stack>
      <Table caption="使える手段" columns={cols} rows={[...p.means]} rowKey={(r) => r.key} />
      <Callout>{p.meansNote}</Callout>
    </Stack>
  );
}

function Types(p: AiStaffDetailViewProps) {
  const cols: Column<StaffWorkType>[] = [
    { key: "name", header: "業務の型", cell: (r) => r.name },
    { key: "kind", header: "種類", cell: (r) => <Badge>{r.kind}</Badge> },
    { key: "version", header: "版", cell: (r) => r.version },
    { key: "route", header: "付けた経路", cell: (r) => r.route },
    { key: "status", header: "状態", cell: (r) => mark(r.status) },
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
      <Table caption="使える業務の型" columns={cols} rows={[...p.types]} rowKey={(r) => r.key} />
      {p.canDetach ? null : <Note>業務の型を外す・戻すのは、ワークスペースの権限のある人だけです。</Note>}
      <Callout>{p.typesNote}</Callout>
      <Row>
        <TextLink href="/policies">ワークスペースの範囲で絞る</TextLink>
      </Row>
    </Stack>
  );
}

export function AiStaffDetailView(p: AiStaffDetailViewProps) {
  return (
    <PageBody labelledBy="ai-staff-detail-title">
      <PageHeader
        id="ai-staff-detail-title"
        title={p.name}
        sub={
          <>
            <Badge>{p.source}</Badge> {mark(p.state)}
          </>
        }
        actions={
          <>
            <Button variant="ghost">このAI社員を消す</Button>
            <Button>担当業務を編集</Button>
          </>
        }
      />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          人が見る・押すものはそのままです。このAI社員が拾う・作る部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stopped.repairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      <Tabs
        key={p.tab}
        label="AI社員の中身"
        defaultValue={p.tab}
        items={[
          { value: "body", label: "中身", panel: <Body {...p} /> },
          { value: "means", label: `使える手段 ${p.means.length}`, panel: <Means {...p} /> },
          { value: "types", label: `使える業務の型 ${p.types.length}`, panel: <Types {...p} /> },
        ]}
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

export function AiStaffDeleteView(p: AiStaffDeleteViewProps) {
  const decided = p.handover.filter((h) => h.decided).length;
  const open = p.handover.length - decided;
  const effectCols: Column<DeleteEffect>[] = [
    { key: "what", header: "何が", cell: (r) => r.what },
    { key: "kind", header: "どうなる", cell: (r) => mark(KIND[r.kind]) },
    { key: "result", header: "中身", cell: (r) => r.result },
  ];
  const handCols: Column<DeleteHandover>[] = [
    { key: "what", header: "何を", cell: (r) => r.what },
    { key: "count", header: "件数", num: true, cell: (r) => r.count },
    { key: "plan", header: "案", cell: (r) => r.plan },
    {
      key: "acts",
      header: "決める",
      cell: (r) =>
        r.decided ? (
          <Badge tone="success">決めた</Badge>
        ) : (
          <Row>
            {r.acts.map((a) => (
              <Button key={a} variant="outlined" size="sm">
                {a}
              </Button>
            ))}
          </Row>
        ),
    },
  ];
  return (
    <PageBody labelledBy="ai-staff-delete-title">
      <PageHeader
        id="ai-staff-delete-title"
        title={`${p.name} を消す`}
        sub={
          <>
            <Badge>{p.source}</Badge>{" "}
            引き継ぎ先を決めるまで消せません。運営が配った定義は運営に残り、このワークスペースの設定だけ消えます。
          </>
        }
      />
      <Section title={`引き継ぎ先を決める　${decided}／${p.handover.length} 決定`}>
        <Stack>
          <Note>{p.cloneName}が案を出しました。</Note>
          <Table caption="引き継ぎ先" columns={handCols} rows={[...p.handover]} rowKey={(r) => r.key} />
          {open > 0 ? (
            <Callout tone="warn">決めていないものが {open} 件あります。決めるまで「消す」は押せません。</Callout>
          ) : null}
          <Row>
            <Button variant="danger" disabled={open > 0}>
              消す
            </Button>
            <Button variant="outlined">{p.cloneName}の案を全部採る</Button>
            <Button variant="ghost">やめる</Button>
          </Row>
          <Card tone="ai" title={p.cloneName} acts={<Button variant="outlined">止める</Button>}>
            <Text>{p.cloneNote}</Text>
          </Card>
        </Stack>
      </Section>
      <Section title={`消すときに起きること　全 ${p.total} 種類`}>
        <Stack>
          <Table caption="消すときに起きること" columns={effectCols} rows={[...p.effects]} rowKey={(r) => r.what} />
          <Note>
            ここに無い {p.total - p.effects.length} 種類（チケット・目標の中身・メンバーの設定
            など）は、そのまま残ります。
          </Note>
        </Stack>
      </Section>
    </PageBody>
  );
}
