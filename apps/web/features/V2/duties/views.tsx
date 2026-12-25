// 担当業務 /duties の見た目（K-2007）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
import { Bot, Check, Pause, Play, Plus, Route, Users } from "lucide-react";
import { Badge, Button, Callout, ColorTag, Empty, PageBody, PageHeader, Section } from "@/components/k";
import { Select, Table, Tabs, TextArea, TextField, TextLink } from "@/components/k";
import type { BadgeTone, ColorKey, Column, SelectOption } from "@/components/k";
import { Bar, Board, Card, Grid, Item, List, Note, Stack, Text } from "@/features/V2/parts";

export interface Duty {
  id: string;
  name: string;
  /** いつ動くか（短い形・行の右に出す） */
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
  /** 見出しの下の数（例「3 体 ・ 7 業務」） */
  summary: string;
  groups: readonly DutyGroup[];
  /** 最初に開く見方：全部／グループごと／効く範囲 */
  view: "all" | "groups" | "scopes";
  /** グループが無い会社（1 人で使う）は、見方を出さず表 1 つ */
  solo?: boolean;
  detail?: DutyDetail;
  test?: DutyTest;
  /** AI が止まっているときの直し先 */
  stoppedHref?: string;
}

const OUT_OPTIONS: SelectOption[] = [
  { value: "out", label: "出る（承認が要る）" },
  { value: "in", label: "出ない（承認は要らない）" },
];

function DutyBadges({ d }: { d: Duty }) {
  return (
    <>
      <Badge tone="ai">{d.staff}</Badge>
      <Badge>{d.scope}</Badge>
      {d.outbound ? <Badge tone="warning">外に出る ・ 承認が要る</Badge> : <Badge tone="success">外に出ない</Badge>}
      {d.learned > 0 ? <Badge>{`覚えた操作 ${d.learned}`}</Badge> : null}
    </>
  );
}

function GroupHead({ g }: { g: DutyGroup }) {
  return (
    <Bar
      left={
        <>
          <ColorTag color={g.color}>{g.name}</ColorTag>
          <Note>{`${g.duties.length} 業務`}</Note>
        </>
      }
      right={
        <Button variant="ghost" size="sm" icon={<Plus size={14} />}>
          足す
        </Button>
      }
    />
  );
}

function DetailCard({ x }: { x: DutyDetail }) {
  const d = x.duty;
  return (
    <Card title={d.name} acts={<Note>{`${x.groupName} ・ ${d.staff}`}</Note>}>
      <Stack>
        <TextArea label="やること" name="duty-body" rows={3} defaultValue={x.body} />
        <TextField label="いつ" name="duty-when" defaultValue={d.whenFull} />
        <Select label="効く範囲" name="duty-scope" options={[...x.scopeOptions]} defaultValue={d.scope} />
        <Select label="外に出るか" name="duty-out" options={OUT_OPTIONS} defaultValue={d.outbound ? "out" : "in"} />
        {x.learnedNote && x.learnedHref ? (
          <List label="覚えた操作">
            <Item
              lead={<Route size={16} />}
              title={`覚えた操作 ${d.learned} 件`}
              note={x.learnedNote}
              side={<TextLink href={x.learnedHref}>見る</TextLink>}
            />
          </List>
        ) : null}
        <Card tone="ai" title={`${x.aiName} から`}>
          <Text>{x.aiText}</Text>
        </Card>
        <Bar
          left={
            <>
              <Button>保存する</Button>
              <Button variant="outlined" icon={<Play size={14} />}>
                テストで動かす
              </Button>
              <Button variant="outlined" icon={<Users size={14} />}>
                引き継ぎ先を変える
              </Button>
            </>
          }
          right={
            <Button variant="ghost" icon={<Pause size={14} />}>
              止める
            </Button>
          }
        />
      </Stack>
    </Card>
  );
}

/** 全部：左にグループごとの並び・右に選んだ 1 件の中身 */
function AllPanel({ groups, detail }: { groups: readonly DutyGroup[]; detail: DutyDetail | undefined }) {
  const list = (
    <Stack>
      {groups.map((g) => (
        <Stack key={g.key} gap="sm">
          <GroupHead g={g} />
          <List label={`${g.name} の担当業務`}>
            {g.duties.map((d) => (
              <Item
                key={d.id}
                lead={<Bot size={16} />}
                title={d.name}
                note={<DutyBadges d={d} />}
                side={<Note>{d.when}</Note>}
              />
            ))}
          </List>
        </Stack>
      ))}
    </Stack>
  );
  if (!detail) return list;
  return (
    <Grid cols={2}>
      {list}
      <DetailCard x={detail} />
    </Grid>
  );
}

/** グループごと：列＝グループ。札を別の列へ動かすと、そのグループの AI社員に引き継ぐ */
function GroupsPanel({ groups }: { groups: readonly DutyGroup[] }) {
  return (
    <Stack gap="sm">
      <Board
        label="グループごとの担当業務"
        columns={groups.map((g) => ({
          key: g.key,
          title: <ColorTag color={g.color}>{g.name}</ColorTag>,
          count: g.duties.length,
          children: g.duties.map((d) => (
            <Card key={d.id} title={d.name}>
              <Note>{`${d.staff} ・ ${d.when}`}</Note>
              {d.outbound ? (
                <div>
                  <Badge tone="warning">承認が要る</Badge>
                </div>
              ) : null}
            </Card>
          )),
        }))}
      />
      <Note>
        列はこの会社のグループです。札を別の列へ動かすと、そのグループの
        AI社員に引き継がれ、効く範囲もそのグループに変わります。
      </Note>
    </Stack>
  );
}

type Row = Duty & { group: string };
const rowsOf = (groups: readonly DutyGroup[]): Row[] =>
  groups.flatMap((g) => g.duties.map((d) => ({ ...d, group: g.name })));

const STAFF_CELL = (r: Row) => <Badge tone="ai">{r.staff}</Badge>;
const SCOPE_CELL = (r: Row) => <Badge>{r.scope}</Badge>;

const SCOPE_COLUMNS: Column<Row>[] = [
  { key: "name", header: "担当業務", cell: (r) => r.name },
  { key: "staff", header: "AI社員", cell: STAFF_CELL },
  { key: "scope", header: "効く範囲", cell: SCOPE_CELL },
  { key: "handover", header: "引き継ぎ先", cell: (r) => r.handover ?? "—" },
];

const SOLO_COLUMNS: Column<Row>[] = [
  { key: "name", header: "担当業務", cell: (r) => r.name },
  { key: "staff", header: "誰が", cell: STAFF_CELL },
  { key: "when", header: "いつ", cell: (r) => r.when },
  { key: "scope", header: "効く範囲", cell: SCOPE_CELL },
  { key: "out", header: "外に出る", cell: (r) => (r.outbound ? <Badge tone="warning">承認が要る</Badge> : "—") },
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

/** 効く範囲：会社 → グループ → 個人 の順に、誰に効くか */
function ScopesPanel({ groups }: { groups: readonly DutyGroup[] }) {
  return (
    <Stack gap="sm">
      <Table caption="担当業務と効く範囲" columns={SCOPE_COLUMNS} rows={rowsOf(groups)} rowKey={(r) => r.id} />
      <Note>
        効く範囲（運営／会社／グループ／個人）は、担当業務・ルール・テンプレ・覚えた操作・記憶のどれでも同じ形で使います。
      </Note>
    </Stack>
  );
}

const TEST_COLUMNS: Column<DutyTestStep>[] = [
  { key: "step", header: "手順", cell: (r) => r.step },
  { key: "result", header: "結果", cell: (r) => <Badge tone={r.tone}>{r.result}</Badge> },
];

function TestBody({ t }: { t: DutyTest }) {
  return (
    <Grid cols={2}>
      <Section title="テストで動かす">
        <Stack>
          <div>
            <Badge tone="success">外に出ない</Badge>
          </div>
          <TextField label="何を" name="test-what" defaultValue={t.what} readOnly />
          <TextField label="どう変えたか" name="test-change" defaultValue={t.change} readOnly />
          <List label="テストで動かすときの約束">
            {t.promises.map((x) => (
              <Item key={x} lead={<Check size={16} />} title={x} />
            ))}
          </List>
          <Bar
            left={
              <>
                <Button icon={<Play size={14} />}>テストで 1 回動かす</Button>
                <Button variant="ghost">やめる</Button>
              </>
            }
          />
        </Stack>
      </Section>
      <Section title={`結果（前回 ${t.ranAt}）`}>
        <Stack>
          <Table caption="テストの結果" columns={TEST_COLUMNS} rows={[...t.steps]} rowKey={(r) => r.step} />
          <Card
            tone="ai"
            title={`${t.aiName} から`}
            acts={
              <>
                <Button variant="outlined">本番で動かす</Button>
                <Button variant="ghost">条件を直す</Button>
              </>
            }
          >
            <Text>{t.aiText}</Text>
          </Card>
        </Stack>
      </Section>
    </Grid>
  );
}

function Body(p: DutiesViewProps) {
  if (p.test) return <TestBody t={p.test} />;
  if (p.groups.length === 0)
    return (
      <Empty title="まだ担当業務がありません" icon={<Bot size={24} />} action={<Button>担当業務を足す</Button>}>
        AI社員がやる仕事をここで決めます。最初の 1 件を足すと、ここに並びます。
      </Empty>
    );
  if (p.solo)
    return (
      <Stack gap="sm">
        <Table caption="担当業務" columns={SOLO_COLUMNS} rows={rowsOf(p.groups)} rowKey={(r) => r.id} />
        <Note>人を招いてグループを作ると、効く範囲に「グループ」が増えます。</Note>
      </Stack>
    );
  return (
    <Tabs
      label="担当業務の見方"
      defaultValue={p.view}
      items={[
        { value: "all", label: "全部", panel: <AllPanel groups={p.groups} detail={p.detail} /> },
        { value: "groups", label: "グループごと", panel: <GroupsPanel groups={p.groups} /> },
        { value: "scopes", label: "効く範囲", panel: <ScopesPanel groups={p.groups} /> },
      ]}
    />
  );
}

export function DutiesView(p: DutiesViewProps) {
  const add =
    p.solo && p.groups.length > 0 ? (
      <Button icon={<Plus size={14} />}>足す</Button>
    ) : !p.test && p.groups.length > 0 ? (
      <Button variant="outlined" icon={<Plus size={14} />}>
        足す
      </Button>
    ) : undefined;
  return (
    <PageBody labelledBy="duties-title">
      {add ? (
        <PageHeader id="duties-title" title="担当業務" sub={p.summary} actions={add} />
      ) : (
        <PageHeader id="duties-title" title="担当業務" sub={p.summary} />
      )}
      <Stack>
        {p.stoppedHref ? (
          <Callout tone="warn" title="AI は止まっています">
            人が見る・押すものはそのままです。AI が拾う・配る・確かめる所だけ止まっています。止まった理由と直し方は{" "}
            <TextLink href={p.stoppedHref}>覚え直させる</TextLink> にあります。
          </Callout>
        ) : null}
        <Body {...p} />
      </Stack>
    </PageBody>
  );
}
