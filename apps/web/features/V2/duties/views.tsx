"use client";
// 担当業務 /duties の見た目（K-2007）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   全部：三画面（features/V2/detail.tsx の Panes）。左に担当業務の表（絞り込みと検索つき）・右に選んだ 1 件（Detail・押す物は下の端）。
//   見方のタブは動かず、タブの中身だけが流れる（タスクの画面と同じ箱：PageBody fixed＋tasks.css の k-v2task-views。写しを作らない）。
//   グループごと：カンバン（features/V2/kanban.tsx・列はこの会社のグループ）。効く範囲・1 人で使う会社：同じ表。
//   テストで動かす：1 件の中身（Detail）と、手順の表。表はチケットの一覧と同じ表（features/V2/list-table.tsx）
import { Bot, Check, Pause, Play, Plus, Route, Users } from "lucide-react";
import { Badge, Button, Callout, ColorTag, Empty, PageBody, PageHeader, Row } from "@/components/k";
import { Select, Tabs, TextArea, TextField, TextLink } from "@/components/k";
import type { BadgeTone, ColorKey, SelectOption } from "@/components/k";
import { ListTable, RowLead, RowTitle, optionsOf } from "@/features/V2/list-table";
import { type ListColumn, type ListGroup, type ListSearch } from "@/features/V2/list-table";
import { Detail, DetailSection, Facts, Panes } from "@/features/V2/detail";
import { Kanban, type KanbanCardData, type KanbanLaneData } from "@/features/V2/kanban";
import { Card, Item, List, Note, Stack, Text } from "@/features/V2/parts";
import "@/features/V2/tasks/tasks.css";
import "./duties.css";

export interface Duty {
  id: string;
  name: string;
  /** いつ動くか（短い形・行に出す） */
  when: string;
  /** いつ動くか（条件つきの長い形・中身の欄に出す） */
  whenFull: string;
  /** 受け持つ AI社員 */
  staff: string;
  /** 効く範囲（運営配布／会社／グループ・営業／個人） */
  scope: string;
  /** 外に出る（メール・請求書など）＝承認が要る */
  outbound: boolean;
  /** 覚えた操作の数 */
  learned: number;
  /** 引き継がれる人（効く範囲の表に出す） */
  handover?: string;
}
export interface DutyGroup {
  key: string;
  name: string;
  color: ColorKey;
  duties: readonly Duty[];
}
/** 選んだ担当業務の中身（右の欄） */
export interface DutyDetail {
  duty: Duty;
  groupName: string;
  body: string;
  scopeOptions: readonly SelectOption[];
  /** 覚えた操作（あれば 1 行） */
  learnedNote?: string;
  learnedHref?: string;
  aiName: string;
  aiText: string;
}
export interface DutyTestStep {
  step: string;
  result: string;
  tone: BadgeTone;
}
/** テストで動かす（定義を変えたあと、外に出さずに 1 回動かす） */
export interface DutyTest {
  what: string;
  change: string;
  promises: readonly string[];
  ranAt: string;
  steps: readonly DutyTestStep[];
  aiName: string;
  aiText: string;
}
export interface DutiesViewProps {
  /** 見出しの下の 1 行（何をする所か と 数。例「AI社員がやる仕事を決めます ・ 3 体 ・ 7 業務」） */
  summary: string;
  groups: readonly DutyGroup[];
  /** 最初に開く見方：全部／グループごと／効く範囲 */
  view: "all" | "groups" | "scopes";
  /** グループが無い会社（1 人で使う）は、見方を出さず表 1 つ */
  solo?: boolean;
  detail?: DutyDetail;
  /** 1023 以下でどちらを出すか（一覧 → 行を押すと中身）。無ければ一覧 */
  mview?: "list" | "detail";
  /** 選んだ行を押して中身を開く先・中身から一覧へ戻る先（1023 以下） */
  openHref?: string;
  backHref?: string;
  test?: DutyTest;
  /** AI が止まっているときの直し先 */
  stoppedHref?: string;
}

const OUT_OPTIONS: SelectOption[] = [
  { value: "out", label: "出る（承認が要る）" },
  { value: "in", label: "出ない（承認は要らない）" },
];

type DutyRow = Duty & { group: string; color: ColorKey };
const rowsOf = (groups: readonly DutyGroup[]): DutyRow[] =>
  groups.flatMap((g) => g.duties.map((d) => ({ ...d, group: g.name, color: g.color })));

const staffCell = (r: DutyRow) => <RowLead icon={<Bot size={16} aria-hidden="true" />}>{r.staff}</RowLead>;
const outCell = (r: DutyRow) =>
  r.outbound ? <Badge tone="warning">承認が要る</Badge> : <Badge tone="success">出ない</Badge>;
/** 効く範囲の種類（札で絞る時の名前） */
const scopeKind = (scope: string): string => {
  if (scope.startsWith("グループ")) return "グループ";
  return scope.startsWith("個人") ? "個人" : scope;
};
const DUTY_SEARCH: ListSearch<DutyRow> = {
  label: "担当業務・AI社員で探す",
  text: (r) => `${r.name} ${r.staff} ${r.group} ${r.scope} ${r.when} ${r.handover ?? ""}`,
};

/** 選んだ 1 件：何の業務か → 何をする所か → この業務について → 中身を直す → 覚えた操作。押す物は下の端に残る */
function DutyDetailView({ x }: { x: DutyDetail }) {
  const d = x.duty;
  return (
    <Detail
      tags={[
        { label: x.groupName, tone: "neutral" },
        { label: d.staff, tone: "ai" },
        d.outbound ? { label: "外に出る ・ 承認が要る", tone: "warning" } : { label: "外に出ない", tone: "success" },
      ]}
      title={d.name}
      ask={`やること・いつ・効く範囲を直して保存します。保存すると、${d.staff}の次の実行から効きます`}
      acts={
        <Row>
          <Button>保存する</Button>
          <Button variant="outlined" icon={<Play size={14} />}>
            テストで動かす
          </Button>
          <Button variant="ghost" icon={<Pause size={14} />}>
            止める
          </Button>
        </Row>
      }
    >
      <DetailSection
        title="この業務について"
        acts={
          <Button variant="ghost" size="sm" icon={<Users size={14} />}>
            引き継ぎ先を変える
          </Button>
        }
      >
        <Facts
          items={[
            { k: "グループ", v: x.groupName },
            { k: "受け持つ AI社員", v: d.staff },
            { k: "引き継ぎ先", v: d.handover ?? "—" },
            { k: "覚えた操作", v: `${d.learned} 件` },
          ]}
        />
      </DetailSection>
      <DetailSection title="中身を直す">
        <TextArea label="やること" name="duty-body" rows={3} defaultValue={x.body} />
        <TextField label="いつ" name="duty-when" defaultValue={d.whenFull} />
        <Select label="効く範囲" name="duty-scope" options={[...x.scopeOptions]} defaultValue={d.scope} />
        <Select label="外に出るか" name="duty-out" options={OUT_OPTIONS} defaultValue={d.outbound ? "out" : "in"} />
      </DetailSection>
      {x.learnedNote && x.learnedHref ? (
        <DetailSection title="覚えた操作">
          <List label="覚えた操作">
            <Item
              lead={<Route size={16} />}
              title={`覚えた操作 ${d.learned} 件`}
              note={x.learnedNote}
              side={<TextLink href={x.learnedHref}>見る</TextLink>}
            />
          </List>
        </DetailSection>
      ) : null}
      <Card tone="ai" title={`${x.aiName} から`}>
        <Text>{x.aiText}</Text>
      </Card>
    </Detail>
  );
}

/** 全部：左に担当業務の表（グループの札で絞る・検索）・右に選んだ 1 件の中身。
 *  列は 4 つ（担当業務と、その下に「いつ」・グループ・AI社員・外に出る）：左の箱の幅（半分）に収め、右端の札を切らない */
function AllPanel({ p }: { p: DutiesViewProps }) {
  const picked = p.detail?.duty.id;
  const cols: readonly ListColumn<DutyRow>[] = [
    {
      key: "name",
      header: "担当業務",
      wrap: true,
      cell: (r) => (
        <RowTitle sub={`いつ：${r.when}`} {...(r.id === picked && p.openHref ? { href: p.openHref } : {})}>
          {r.name}
        </RowTitle>
      ),
    },
    { key: "group", header: "グループ", cell: (r) => <ColorTag color={r.color}>{r.group}</ColorTag> },
    { key: "staff", header: "AI社員", cell: staffCell },
    { key: "out", header: "外に出る", cell: outCell },
  ];
  const filter: ListGroup<DutyRow> = {
    label: "グループ",
    options: optionsOf(p.groups.map((g) => g.name)),
    of: (r) => r.group,
  };
  return (
    <Panes
      label="担当業務"
      wide="half"
      {...(p.detail ? { mview: p.mview ?? "list" } : {})}
      {...(p.backHref ? { back: p.backHref } : {})}
      list={
        <div className="k-v2d-pane-top">
          <ListTable
            label="担当業務"
            columns={cols}
            rows={rowsOf(p.groups)}
            rowKey={(r) => r.id}
            groups={[filter]}
            search={DUTY_SEARCH}
            {...(picked ? { openKey: picked } : {})}
          />
        </div>
      }
      detail={p.detail ? <DutyDetailView x={p.detail} /> : <Note>行を選ぶと、ここに中身が出ます。</Note>}
    />
  );
}

/** グループごと：カンバン。列＝この会社のグループ。札を別の列へ動かすと、そのグループの AI社員に引き継ぐ */
function GroupsPanel({ groups }: { groups: readonly DutyGroup[] }) {
  const lanes: KanbanLaneData[] = groups.map((g) => ({ id: g.key, name: g.name, color: g.color }));
  const cards: KanbanCardData[] = groups.flatMap((g) =>
    g.duties.map((d) => ({
      id: d.id,
      laneId: g.key,
      title: d.name,
      owner: { id: d.staff, name: d.staff, ai: true },
      estimate: d.when,
      tags: d.outbound ? [{ label: "承認が要る", tone: "warning" as const }] : [],
    })),
  );
  return (
    <>
      <Note>
        列はこの会社のグループです。札を別の列へ動かすと、そのグループの
        AI社員に引き継がれ、効く範囲もそのグループに変わります。
      </Note>
      <Kanban label="グループごとの担当業務" lanes={lanes} cards={cards} />
    </>
  );
}

const SCOPE_COLS: readonly ListColumn<DutyRow>[] = [
  { key: "name", header: "担当業務", cell: (r) => r.name },
  { key: "scope", header: "効く範囲", cell: (r) => <Badge>{r.scope}</Badge> },
  { key: "staff", header: "AI社員", cell: staffCell },
  { key: "handover", header: "引き継ぎ先", cell: (r) => r.handover ?? "—" },
];
const SCOPE_FILTER: ListGroup<DutyRow> = {
  label: "効く範囲",
  options: optionsOf(["運営配布", "会社", "グループ", "個人"]),
  of: (r) => scopeKind(r.scope),
};

/** 効く範囲：会社 → グループ → 個人 の順に、誰に効くか */
function ScopesPanel({ groups }: { groups: readonly DutyGroup[] }) {
  return (
    <Stack gap="sm">
      <ListTable
        label="担当業務と効く範囲"
        columns={SCOPE_COLS}
        rows={rowsOf(groups)}
        rowKey={(r) => r.id}
        groups={[SCOPE_FILTER]}
        search={DUTY_SEARCH}
      />
      <Note>
        効く範囲（運営／会社／グループ／個人）は、担当業務・ルール・テンプレ・覚えた操作・記憶のどれでも同じ形で使います。
      </Note>
    </Stack>
  );
}

const SOLO_COLS: readonly ListColumn<DutyRow>[] = [
  { key: "name", header: "担当業務", cell: (r) => r.name },
  { key: "staff", header: "誰が", cell: staffCell },
  { key: "when", header: "いつ", cell: (r) => r.when },
  { key: "scope", header: "効く範囲", cell: (r) => <Badge>{r.scope}</Badge> },
  { key: "out", header: "外に出る", cell: outCell },
  {
    key: "open",
    header: "操作",
    cell: () => (
      <Button variant="ghost" size="sm">
        開く
      </Button>
    ),
  },
];
const SOLO_FILTER: ListGroup<DutyRow> = {
  label: "効く範囲",
  options: optionsOf(["会社", "個人"]),
  of: (r) => scopeKind(r.scope),
};

const TEST_COLS: readonly ListColumn<DutyTestStep>[] = [
  { key: "step", header: "手順", cell: (r) => r.step },
  { key: "result", header: "結果", cell: (r) => <Badge tone={r.tone}>{r.result}</Badge> },
];

/** テストで動かす：1 件の中身（何を・どう変えたか → 約束 → 結果）。押す物は下の端に残る */
function TestBody({ t }: { t: DutyTest }) {
  return (
    <Detail
      tags={[
        { label: "テスト", tone: "progress" },
        { label: "外に出ない", tone: "success" },
      ]}
      title={t.what}
      ask="定義を変えたあと、外に出さずに 1 回動かして確かめます。よければ「本番で動かす」に切り替えます"
      acts={
        <Row>
          <Button icon={<Play size={14} />}>テストで 1 回動かす</Button>
          <Button variant="outlined">本番で動かす</Button>
          <Button variant="ghost">条件を直す</Button>
        </Row>
      }
    >
      <DetailSection title="どう変えたか">
        <Facts
          items={[
            { k: "何を", v: t.what },
            { k: "どう変えたか", v: t.change },
          ]}
        />
      </DetailSection>
      <DetailSection title="テストで動かすときの約束">
        <List label="テストで動かすときの約束">
          {t.promises.map((x) => (
            <Item key={x} lead={<Check size={16} />} title={x} />
          ))}
        </List>
      </DetailSection>
      <DetailSection title={`結果（前回 ${t.ranAt}）`}>
        <ListTable label="テストの結果" columns={TEST_COLS} rows={t.steps} rowKey={(r) => r.step} />
      </DetailSection>
      <Card tone="ai" title={`${t.aiName} から`}>
        <Text>{t.aiText}</Text>
      </Card>
    </Detail>
  );
}

/** 見方のタブを出す形か（テスト・0 件・1 人で使う会社は、タブを出さず頁全体が流れる） */
const tabbed = (p: DutiesViewProps): boolean => !p.test && !p.solo && p.groups.length > 0;

function Body({ p }: { p: DutiesViewProps }) {
  if (p.test)
    return (
      <div className="k-v2du-flow">
        <TestBody t={p.test} />
      </div>
    );
  if (p.groups.length === 0)
    return (
      <Empty
        title="まだ担当業務がありません"
        icon={<Bot size={24} />}
        action={<Button icon={<Plus size={16} />}>担当業務を足す</Button>}
      >
        AI社員がやる仕事をここで決めます。最初の 1 件を足すと、ここに並びます。
      </Empty>
    );
  if (p.solo)
    return (
      <Stack gap="sm">
        <ListTable
          label="担当業務"
          columns={SOLO_COLS}
          rows={rowsOf(p.groups)}
          rowKey={(r) => r.id}
          groups={[SOLO_FILTER]}
          search={DUTY_SEARCH}
        />
        <Note>人を招いてグループを作ると、効く範囲に「グループ」が増えます。</Note>
      </Stack>
    );
  return (
    <Tabs
      label="担当業務の見方"
      defaultValue={p.view}
      items={[
        {
          value: "all",
          label: "全部",
          panel: (
            <div className="k-fixed">
              <AllPanel p={p} />
            </div>
          ),
        },
        {
          value: "groups",
          label: "グループごと",
          panel: (
            <div className="k-fixed k-v2task-panel">
              <GroupsPanel groups={p.groups} />
            </div>
          ),
        },
        {
          value: "scopes",
          label: "効く範囲",
          panel: (
            <div className="k-fixed-scroll k-v2task-panel">
              <ScopesPanel groups={p.groups} />
            </div>
          ),
        },
      ]}
    />
  );
}

export function DutiesView(p: DutiesViewProps) {
  const add = !p.test && p.groups.length > 0 ? <Button icon={<Plus size={16} />}>担当業務を足す</Button> : undefined;
  const stopped = p.stoppedHref ? (
    <Callout tone="warn" title="AI は止まっています">
      人が見る・押すものはそのままです。AI が拾う・配る・確かめる所だけ止まっています。止まった理由と直し方は{" "}
      <TextLink href={p.stoppedHref}>覚え直させる</TextLink> にあります。
    </Callout>
  ) : null;
  if (tabbed(p))
    return (
      <PageBody labelledBy="duties-title" fixed>
        <PageHeader id="duties-title" title="担当業務" sub={p.summary} actions={add} />
        {stopped ? <div className="k-v2task-top">{stopped}</div> : null}
        <div className="k-fixed k-v2task-views">
          <Body p={p} />
        </div>
      </PageBody>
    );
  return (
    <PageBody labelledBy="duties-title">
      <PageHeader id="duties-title" title="担当業務" sub={p.summary} actions={add} />
      <Stack>
        {stopped}
        <Body p={p} />
      </Stack>
    </PageBody>
  );
}
