"use client";
// タスク /tasks の見た目だけの部品（K-2001）。入力は props だけ（口を呼ばない）。仮の値は sample.ts。
//   タスクの行（TaskGroups）・1 件の中身（TaskDetail）・自分のAIの箱（AiBox）は、今日 /today も同じ物を使う（写しを作らない）
import type { ReactNode } from "react";
import { Bot, ChevronDown, ListTodo } from "lucide-react";
import { Dialog, Tabs, Badge, Button, Checkbox, Callout } from "@/components/k";
import { Empty, NoAccess, PageBody, PageHeader, Prose } from "@/components/k";
import { Radio, RadioGroup, Row, Section, Select, Table } from "@/components/k";
import { TextArea, TextField, TextLink, type BadgeTone } from "@/components/k";
import { type ButtonVariant, type Column } from "@/components/k";
import { Bar, Board, Card, Grid, Item, KV, List, Note, Split, Stack, Stat, Text } from "@/features/V2/parts";
import "./tasks.css";

/** 札（字と色の組） */
export interface TagData {
  label: string;
  tone: BadgeTone;
}
/** 押せる物（字と形）。行き先が在ればリンクで出す */
export interface ActData {
  label: string;
  variant: ButtonVariant;
  href?: string;
}
/** タスクの 1 行 */
export interface TaskRowData {
  id: string;
  title: string;
  /** 親・子・分けていない 1 件 */
  level: "parent" | "child" | "single";
  /** 親の子の進み（例「0/3」） */
  progress?: string;
  done?: boolean;
  /** AI社員の分は担当の名前を出し、終わりの印を出さない */
  owner?: string;
  tag?: TagData;
  due?: string;
  /** 見込みの時間か、実際にかかった時間 */
  time?: string;
  /** 行の下の小さい字（次の一手・行き先がない理由 など） */
  note?: string;
  /** いま右に開いている 1 件 */
  selected?: boolean;
  tone?: "danger" | "warning";
  /** 行の中の操作（目標を選ぶ・引き継ぐ など） */
  acts?: readonly ActData[];
}
export interface TaskGroupData {
  key: string;
  title: string;
  count: number;
  rows: readonly TaskRowData[];
  link?: { label: string; href: string };
}
export interface TaskLogData {
  at: string;
  who: string;
  what: string;
}
/** 選んだ 1 件の中身 */
export interface TaskDetailData {
  /** 種類と状態（例「タスク · 今日」） */
  kicker: string;
  title: string;
  /** 送る中身（承認待ちの文面） */
  body?: string;
  /** 自分のAIのひとこと */
  aiNote?: string;
  sub?: { title: string; rows: readonly TaskRowData[]; acts: readonly ActData[] };
  facts: readonly { k: string; v: string }[];
  acts: readonly ActData[];
  /** いま誰の番か */
  now?: string;
  log: readonly TaskLogData[];
}
export interface AiSayData {
  text: string;
  acts: readonly ActData[];
}

/** 押せる物の並び（行き先が在ればリンク・無ければボタン） */
export function Acts({ acts, size = "md" }: { acts: readonly ActData[]; size?: "md" | "sm" }) {
  return (
    <Row>
      {acts.map((a) =>
        a.href ? (
          <TextLink key={a.label} href={a.href}>
            {a.label}
          </TextLink>
        ) : (
          <Button key={a.label} variant={a.variant} size={size}>
            {a.label}
          </Button>
        ),
      )}
    </Row>
  );
}

/** 自分のAIの箱：自分のAIが言うこと（申し送り・案・止まった理由）と、その場で押す答え */
export function AiBox({
  name,
  kicker,
  children,
  acts,
}: {
  name: string;
  kicker?: string;
  children: ReactNode;
  acts?: readonly ActData[];
}) {
  return (
    <Card
      tone="ai"
      title={
        <span className="k-v2task-ai">
          <Bot aria-hidden="true" size={16} />
          {kicker ? `${name} · ${kicker}` : name}
        </span>
      }
    >
      <Text>{children}</Text>
      {acts && acts.length > 0 ? <Acts acts={acts} size="sm" /> : null}
    </Card>
  );
}

function rowLead(r: TaskRowData) {
  if (r.level === "parent") return <ChevronDown aria-hidden="true" size={16} />;
  if (r.owner) return <Bot aria-hidden="true" size={16} />;
  return <Checkbox aria-label={`${r.title} を終わりにする`} defaultChecked={r.done ?? false} />;
}

/** タスクの行の並び（親の下に子・人と AI社員が同じ並び） */
export function TaskRows({ label, rows }: { label: string; rows: readonly TaskRowData[] }) {
  return (
    <List label={label}>
      {rows.map((r) => (
        <Item
          key={r.id}
          lead={rowLead(r)}
          {...(r.tone ? { tone: r.tone } : {})}
          title={
            <span
              className="k-v2task-title"
              data-level={r.level}
              data-done={r.done ? "true" : undefined}
              aria-current={r.selected ? "true" : undefined}
            >
              {r.title}
              {r.progress ? <Badge>{r.progress}</Badge> : null}
            </span>
          }
          note={r.note}
          side={
            <>
              {r.owner ? <span className="k-v2task-meta">{r.owner}</span> : null}
              {r.tag ? <Badge tone={r.tag.tone}>{r.tag.label}</Badge> : null}
              {r.due ? <span className="k-v2task-meta">{r.due}</span> : null}
              {r.time ? <span className="k-v2task-meta">{r.time}</span> : null}
              {r.acts ? <Acts acts={r.acts} size="sm" /> : null}
            </>
          }
        />
      ))}
    </List>
  );
}

/** まとまりごとの行（今日のタスク・AI社員が進めている・終わった など） */
export function TaskGroups({ groups }: { groups: readonly TaskGroupData[] }) {
  return (
    <Stack gap="lg">
      {groups.map((g) => (
        <Section
          key={g.key}
          title={
            <span className="k-v2task-title">
              {g.title}
              <Badge>{g.count}</Badge>
            </span>
          }
        >
          {g.rows.length > 0 ? <TaskRows label={g.title} rows={g.rows} /> : <Note>いまは 0 件です。</Note>}
          {g.link ? <TextLink href={g.link.href}>{g.link.label}</TextLink> : null}
        </Section>
      ))}
    </Stack>
  );
}

/** 選んだ 1 件：中身・子タスク・目標とのつながり・押す物・この件の動き */
export function TaskDetail({ aiName, d }: { aiName: string; d: TaskDetailData }) {
  return (
    <Card title={d.title}>
      <Note>{d.kicker}</Note>
      {d.body ? <Prose>{d.body}</Prose> : null}
      {d.aiNote ? <AiBox name={aiName}>{d.aiNote}</AiBox> : null}
      {d.sub ? (
        <Stack gap="sm">
          <Bar left={<h4 className="k-v2task-h">{d.sub.title}</h4>} right={<Acts acts={d.sub.acts} size="sm" />} />
          <TaskRows label={d.sub.title} rows={d.sub.rows} />
        </Stack>
      ) : null}
      <KV items={d.facts} />
      <Acts acts={d.acts} />
      <Stack gap="sm">
        <h4 className="k-v2task-h">{d.now ? `この件の動き（いま：${d.now}）` : "この件の動き"}</h4>
        <ol className="k-v2task-log">
          {d.log.map((l) => (
            <li key={`${l.at}-${l.who}-${l.what}`}>
              <time>{l.at}</time>
              <span>{l.who}</span>
              <span>{l.what}</span>
            </li>
          ))}
        </ol>
      </Stack>
    </Card>
  );
}

// ---- タスクの画面 ----

export type TasksViewKey = "list" | "board" | "calendar" | "gantt";
export interface KCardData {
  id: string;
  title: string;
  meta: string;
  kind?: "ai" | "meeting" | "free" | "done";
  tag?: TagData;
  link?: { label: string; href: string };
}
export interface KColumnData {
  key: string;
  title: string;
  cards: readonly KCardData[];
}
export interface GanttRowData {
  id: string;
  title: string;
  meta: string;
  level: "parent" | "child" | "single";
  /** 棒の始まりの升（1〜7）と長さ（1〜7） */
  from: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  len: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  bar: string;
  kind?: "ai" | "meeting";
}
/** 上の小さい道しるべ：詰まっている・引き継げる仕事・行き先のないタスク の件数 */
export interface TasksNavData {
  current: "all" | "blocked" | "pool" | "orphan";
  blocked: number;
  pool: number;
  orphan: number;
}
export interface TaskAddData {
  title: string;
  nextMove: string;
  goals: readonly { value: string; label: string; hint?: string }[];
  goal: string;
  owners: readonly { value: string; label: string }[];
  owner: string;
  estimate: string;
  due: string;
  ai: string;
}
export interface TaskHandoverData {
  target: string;
  people: readonly { value: string; label: string; load: string; free: string; how: string }[];
  to: string;
  word: string;
  note: string;
}
export interface TasksViewProps {
  aiName: string;
  nav: TasksNavData;
  view: TasksViewKey;
  groups: readonly TaskGroupData[];
  detail?: TaskDetailData;
  board: { note: string; columns: readonly KColumnData[] };
  calendar: {
    stats: readonly { label: string; value: string }[];
    days: readonly KColumnData[];
    note: string;
  };
  gantt: { days: readonly { label: string; today?: boolean }[]; rows: readonly GanttRowData[]; note: string };
  /** AI が止まっている時の知らせ（人の分はそのまま進められる） */
  stopped?: { text: string; link: { label: string; href: string } };
  /** 終わりにした直後の知らせと、自分のAIが出す次の案 */
  finished?: { text: string; ai: AiSayData };
  add?: TaskAddData;
  handover?: TaskHandoverData;
}

const TITLE_ID = "tasks-title";

function TasksNav({ nav }: { nav: TasksNavData }) {
  const items = [
    { key: "all", label: "一覧", href: "/tasks" },
    { key: "blocked", label: `詰まっている ${nav.blocked}`, href: "/tasks?show=blocked" },
    { key: "pool", label: `引き継げる仕事 ${nav.pool}`, href: "/tasks?show=pool" },
    { key: "orphan", label: `行き先のないタスク ${nav.orphan}`, href: "/tasks?show=orphan" },
  ] as const;
  return (
    <nav aria-label="タスクの見方">
      <Row>
        {items.map((i) => (
          <TextLink key={i.key} href={i.href} aria-current={i.key === nav.current ? "page" : undefined}>
            {i.label}
          </TextLink>
        ))}
      </Row>
    </nav>
  );
}

function KCard({ c }: { c: KCardData }) {
  return (
    <div className="k-v2task-kcard" data-kind={c.kind}>
      <span>{c.title}</span>
      <span className="k-v2task-meta">{c.meta}</span>
      {c.tag ? <Badge tone={c.tag.tone}>{c.tag.label}</Badge> : null}
      {c.link ? <TextLink href={c.link.href}>{c.link.label}</TextLink> : null}
    </div>
  );
}

function boardColumns(cols: readonly KColumnData[], count: boolean) {
  return cols.map((c) => ({
    key: c.key,
    title: c.title,
    ...(count ? { count: c.cards.length } : {}),
    children: c.cards.map((k) => <KCard key={k.id} c={k} />),
  }));
}

function Gantt({ g }: { g: TasksViewProps["gantt"] }) {
  return (
    <div className="k-v2task-gantt" role="group" aria-label="ガント" tabIndex={0}>
      <div className="k-v2task-gantt-in">
        <div className="k-v2task-grow" data-head="true">
          <span>タスク</span>
          {g.days.map((d) => (
            <span key={d.label} className="k-v2task-gday" data-today={d.today ? "true" : undefined}>
              {d.label}
            </span>
          ))}
        </div>
        {g.rows.map((r) => (
          <div key={r.id} className="k-v2task-grow">
            <span className="k-v2task-gname" data-level={r.level}>
              <span>{r.title}</span>
              <span className="k-v2task-meta">{r.meta}</span>
            </span>
            <span className="k-v2task-gbar" data-from={r.from} data-len={r.len} data-kind={r.kind}>
              {r.bar}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function AddDialog({ aiName, a }: { aiName: string; a: TaskAddData }) {
  return (
    <Dialog
      open
      title="タスクを足す"
      subtitle="必ず目標か自主目標に紐づけます"
      actions={
        <>
          <Button variant="outlined">AI社員にやらせる</Button>
          <Button>足す</Button>
        </>
      }
    >
      <Stack>
        <TextField label="やること" name="title" required defaultValue={a.title} />
        <TextField label="次の一手" name="next" defaultValue={a.nextMove} />
        <RadioGroup legend="どの目標に" name="goal" defaultValue={a.goal}>
          {a.goals.map((g) => (
            <Radio key={g.value} value={g.value} {...(g.hint ? { description: g.hint } : {})}>
              {g.label}
            </Radio>
          ))}
        </RadioGroup>
        <Select label="担当" name="owner" options={[...a.owners]} defaultValue={a.owner} />
        <TextField label="見込み時間" name="estimate" defaultValue={a.estimate} />
        <TextField label="期限" name="due" required defaultValue={a.due} />
        <AiBox name={aiName} kicker="候補">
          {a.ai}
        </AiBox>
      </Stack>
    </Dialog>
  );
}

function HandoverDialog({ h }: { h: TaskHandoverData }) {
  return (
    <Dialog
      open
      size="connect"
      title="引き継いでもらう"
      subtitle="誰の目標かは変わりません。実績は元の人の目標に積みます"
      target={h.target}
      actions={
        <>
          <Button variant="outlined">担当だけ変える（指示）</Button>
          <Button>引き継いでもらう</Button>
        </>
      }
    >
      <Stack>
        <RadioGroup legend="誰に（今週の負荷を見てから）" name="to" defaultValue={h.to}>
          {h.people.map((p) => (
            <Radio key={p.value} value={p.value} description={`今週 ${p.load} · 手が空くのは ${p.free} · ${p.how}`}>
              {p.label}
            </Radio>
          ))}
        </RadioGroup>
        <TextArea label="ひとこと" name="word" defaultValue={h.word} />
        <Note>{h.note}</Note>
      </Stack>
    </Dialog>
  );
}

/** タスクの一覧（リスト／カンバン／カレンダー／ガント）。小窓（足す・引き継いでもらう）は開いた形を props で渡す */
export function TasksView(p: TasksViewProps) {
  const list = (
    <Split
      main={<TaskGroups groups={p.groups} />}
      side={p.detail ? <TaskDetail aiName={p.aiName} d={p.detail} /> : <Note>行を選ぶと、ここに中身が出ます。</Note>}
    />
  );
  const board = (
    <Stack>
      <Bar
        left={
          <>
            <Note>列</Note>
            <Button variant="outlined" size="sm" aria-pressed="true">
              状態
            </Button>
            <Button variant="ghost" size="sm" aria-pressed="false">
              担当
            </Button>
          </>
        }
      />
      <Board label="カンバン" columns={boardColumns(p.board.columns, true)} />
      <Note>{p.board.note}</Note>
    </Stack>
  );
  const calendar = (
    <Stack>
      <Grid cols={4}>
        {p.calendar.stats.map((s) => (
          <Card key={s.label} label={s.label}>
            <Stat label={s.label} value={s.value} />
          </Card>
        ))}
      </Grid>
      <Board label="今週の時間割" columns={boardColumns(p.calendar.days, false)} />
      <Note>{p.calendar.note}</Note>
    </Stack>
  );
  const gantt = (
    <Stack>
      <Gantt g={p.gantt} />
      <Note>{p.gantt.note}</Note>
    </Stack>
  );
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="タスク"
        sub="人と AI社員の分を同じ一覧で片づけます。どのタスクも目標に紐づきます"
        actions={<Button variant="outlined">足す</Button>}
      />
      <Stack>
        <TasksNav nav={p.nav} />
        {p.stopped ? (
          <Callout tone="warn" title="AI は止まっています">
            {p.stopped.text} <TextLink href={p.stopped.link.href}>{p.stopped.link.label}</TextLink>
          </Callout>
        ) : null}
        {p.finished ? (
          <>
            <Callout title="終わりにしました">
              {p.finished.text}{" "}
              <Button variant="ghost" size="sm">
                取り消す
              </Button>
            </Callout>
            <AiBox name={p.aiName} acts={p.finished.ai.acts}>
              {p.finished.ai.text}
            </AiBox>
          </>
        ) : null}
        <Tabs
          label="見え方"
          defaultValue={p.view}
          items={[
            { value: "list", label: "リスト", panel: list },
            { value: "board", label: "カンバン", panel: board },
            { value: "calendar", label: "カレンダー", panel: calendar },
            { value: "gantt", label: "ガント", panel: gantt },
          ]}
        />
      </Stack>
      {p.add ? <AddDialog aiName={p.aiName} a={p.add} /> : null}
      {p.handover ? <HandoverDialog h={p.handover} /> : null}
    </PageBody>
  );
}

// ---- 詰まっている ----

export interface BlockedRowData {
  id: string;
  title: string;
  owner: string;
  reason: TagData;
  detail: string;
  since: string;
  acts: readonly ActData[];
}
export interface TasksBlockedViewProps {
  aiName: string;
  nav: TasksNavData;
  rows: readonly BlockedRowData[];
  ai: AiSayData;
}

/** 詰まっている：理由と、理由ごとの一手 */
export function TasksBlockedView(p: TasksBlockedViewProps) {
  const columns: Column<BlockedRowData>[] = [
    {
      key: "title",
      header: "やること",
      cell: (r) => (
        <Stack gap="sm">
          <span>{r.title}</span>
          <span className="k-v2task-meta">{r.owner}</span>
        </Stack>
      ),
    },
    {
      key: "reason",
      header: "理由",
      cell: (r) => (
        <Stack gap="sm">
          <Badge tone={r.reason.tone}>{r.reason.label}</Badge>
          <span className="k-v2task-meta">{r.detail}</span>
        </Stack>
      ),
    },
    { key: "since", header: "いつから", cell: (r) => r.since },
    { key: "acts", header: "一手", cell: (r) => <Acts acts={r.acts} size="sm" /> },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" sub="詰まっている物には必ず理由が付き、理由ごとに次の一手が出ます" />
      <Stack>
        <TasksNav nav={p.nav} />
        <Section title="詰まっている">
          <Table caption="詰まっているタスク" columns={columns} rows={[...p.rows]} rowKey={(r) => r.id} />
        </Section>
        <AiBox name={p.aiName} acts={p.ai.acts}>
          {p.ai.text}
        </AiBox>
      </Stack>
    </PageBody>
  );
}

// ---- 引き継げる仕事・行き先のないタスク（同じ形の並び） ----

export interface TasksQueueViewProps {
  aiName: string;
  nav: TasksNavData;
  title: string;
  sub: string;
  rows: readonly TaskRowData[];
  note: string;
  ai: AiSayData;
}

/** 行の並びと、自分のAIの案（引き継げる仕事・行き先のないタスク） */
export function TasksQueueView(p: TasksQueueViewProps) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" sub={p.sub} />
      <Stack>
        <TasksNav nav={p.nav} />
        <Section title={p.title}>
          <TaskRows label={p.title} rows={p.rows} />
          <Note>{p.note}</Note>
        </Section>
        <AiBox name={p.aiName} acts={p.ai.acts}>
          {p.ai.text}
        </AiBox>
      </Stack>
    </PageBody>
  );
}

// ---- 担当者（配られた分だけ）・まだ 1 件も無い・見られない ----

export interface MemberTaskData {
  id: string;
  title: string;
  nextMove: string;
  due: string;
  estimate: string;
  done?: boolean;
}
export interface TasksMemberViewProps {
  aiName: string;
  who: string;
  rows: readonly MemberTaskData[];
  note: string;
  ai: AiSayData;
}

/** 担当者の見え方：配られた分だけ（会社の数字は出ない） */
export function TasksMemberView(p: TasksMemberViewProps) {
  const columns: Column<MemberTaskData>[] = [
    {
      key: "title",
      header: "タスク",
      cell: (r) => (
        <Checkbox defaultChecked={r.done ?? false} aria-label={`${r.title} を終わりにする`}>
          {r.title}
        </Checkbox>
      ),
    },
    { key: "next", header: "次の一手", cell: (r) => r.nextMove },
    { key: "due", header: "期限", cell: (r) => r.due },
    { key: "estimate", header: "見込み", cell: (r) => r.estimate, num: true },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" sub={p.who} actions={<Badge>配られた分だけ</Badge>} />
      <Stack>
        <Section title="あなたのタスク">
          <Table caption="あなたのタスク" columns={columns} rows={[...p.rows]} rowKey={(r) => r.id} />
          <Note>{p.note}</Note>
        </Section>
        <AiBox name={p.aiName} acts={p.ai.acts}>
          {p.ai.text}
        </AiBox>
      </Stack>
    </PageBody>
  );
}

/** まだ 1 件も無い（本番のデータが入る前） */
export function TasksEmptyView({ body }: { body: string }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" />
      <Empty
        title="まだタスクがありません"
        icon={<ListTodo aria-hidden="true" size={24} />}
        action={<Button>足す</Button>}
      >
        {body}
      </Empty>
    </PageBody>
  );
}

/** 見られない役（閲覧のみ）で開いた時 */
export function TasksNoAccessView() {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="タスク" />
      <NoAccess acts={["/today"]} />
    </PageBody>
  );
}
