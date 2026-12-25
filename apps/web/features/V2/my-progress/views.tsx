// 自分の目標 /my-progress の見た目だけの部品（K-2001）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
import { Target } from "lucide-react";
import { Table, type Column, Section, PageBody } from "@/components/k";
import { PageHeader, Empty, Callout, Badge, Button } from "@/components/k";
import { Checkbox, Row, TextLink } from "@/components/k";
import { Card, Grid, Item, KV, List, Meter, Note, Stack } from "@/features/V2/parts";

const TITLE_ID = "my-progress-title";

/** 配られた目標の 1 行（グループの分と、その中の自分の分） */
export interface HandedGoalData {
  id: string;
  /** 誰の（例「グループ 営業」「個人 高本」） */
  owner: string;
  /** 見ている本人の分 */
  mine?: boolean;
  goal: string;
  target: string;
  actual: string;
  /** 進み（0〜100 を超えてもよい） */
  pct: number;
  shown: string;
  facts: readonly { k: string; v: string }[];
  links: readonly { label: string; href: string }[];
}
export interface OwnGoalData {
  id: string;
  title: string;
  now: string;
  unit: string;
}
export interface AiStaffShareData {
  id: string;
  name: string;
  goal: string;
  given: string;
  actual: string;
}
export interface MyTaskData {
  id: string;
  title: string;
  due: string;
}
export interface MyProgressViewProps {
  /** 見ている人の立場の説明 */
  lead: string;
  handed: readonly HandedGoalData[];
  own: readonly OwnGoalData[];
  aiStaff: readonly AiStaffShareData[];
  /** 自分の AI社員がいない時の説明 */
  aiStaffEmpty: string;
  tasks: readonly MyTaskData[];
  /** AI が止まっている時の知らせ */
  stopped?: { text: string; link: { label: string; href: string } };
}

/** 自分の目標：配られた分の進み・自主目標・自分の AI社員への配分・自分のタスク */
export function MyProgressView(p: MyProgressViewProps) {
  const handedCols: Column<HandedGoalData>[] = [
    {
      key: "owner",
      header: "誰の",
      cell: (r) => (
        <Row>
          {r.owner}
          {r.mine ? <Badge tone="progress">あなた</Badge> : null}
        </Row>
      ),
    },
    { key: "goal", header: "目標", cell: (r) => r.goal },
    { key: "target", header: "配られた数", cell: (r) => r.target, num: true },
    { key: "actual", header: "積み上がった", cell: (r) => r.actual, num: true },
    { key: "pct", header: "進み", cell: (r) => `${r.pct}%`, num: true },
    { key: "shown", header: "見せる相手", cell: (r) => r.shown },
  ];
  const ownCols: Column<OwnGoalData>[] = [
    { key: "title", header: "目標", cell: (r) => r.title },
    { key: "now", header: "いま", cell: (r) => r.now, num: true },
    { key: "unit", header: "単位", cell: (r) => r.unit },
    {
      key: "edit",
      header: "操作",
      cell: (r) => (
        <Button variant="ghost" size="sm" aria-label={`${r.title} を直す`}>
          直す
        </Button>
      ),
    },
  ];
  const aiCols: Column<AiStaffShareData>[] = [
    { key: "name", header: "AI社員", cell: (r) => r.name },
    { key: "goal", header: "目標", cell: (r) => r.goal },
    { key: "given", header: "配った", cell: (r) => r.given, num: true },
    { key: "actual", header: "実績", cell: (r) => r.actual, num: true },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="自分の目標"
        sub="配られた分の進み・自主目標・自分の AI社員への配分を、本人がここで管理します"
        actions={<Button>自主目標を足す</Button>}
      />
      <Stack gap="lg">
        {p.stopped ? (
          <Callout tone="warn" title="AI は止まっています">
            {p.stopped.text} <TextLink href={p.stopped.link.href}>{p.stopped.link.label}</TextLink>
          </Callout>
        ) : null}
        <Section title="配られた分">
          <Note>{p.lead}</Note>
          <Table caption="上から配られた目標" columns={handedCols} rows={[...p.handed]} rowKey={(r) => r.id} />
          <Grid cols={2}>
            {p.handed.map((g) => (
              <Card key={g.id} title={`${g.owner} · ${g.goal}`}>
                <Meter
                  label={`${g.actual} ／ ${g.target}`}
                  value={Math.min(g.pct, 100)}
                  text={`${g.pct}%`}
                  {...(g.pct >= 100 ? { tone: "success" as const } : {})}
                />
                <KV items={g.facts} />
                <Row>
                  {g.links.map((l) => (
                    <TextLink key={l.label} href={l.href}>
                      {l.label}
                    </TextLink>
                  ))}
                </Row>
              </Card>
            ))}
          </Grid>
        </Section>
        <Section title="自主目標">
          <Note>上と関係なく自分で決めた目標です。本人だけが直せます。</Note>
          <Table caption="自主目標" columns={ownCols} rows={[...p.own]} rowKey={(r) => r.id} />
        </Section>
        <Section title="自分の AI社員">
          {p.aiStaff.length > 0 ? (
            <>
              <Table caption="自分の AI社員に配った分" columns={aiCols} rows={[...p.aiStaff]} rowKey={(r) => r.id} />
              <Row>
                <Button variant="outlined">配り直す</Button>
              </Row>
            </>
          ) : (
            <Card tone="quiet" title="自分の AI社員はまだいません">
              <Note>{p.aiStaffEmpty}</Note>
            </Card>
          )}
        </Section>
        <Section title="自分のタスク">
          <List label="自分のタスク">
            {p.tasks.map((t) => (
              <Item
                key={t.id}
                lead={<Checkbox aria-label={`${t.title} を終わりにする`} defaultChecked={false} />}
                title={<TextLink href="/tasks">{t.title}</TextLink>}
                side={<Badge>{t.due}</Badge>}
              />
            ))}
          </List>
        </Section>
      </Stack>
    </PageBody>
  );
}

export interface SharedDealData {
  id: string;
  deal: string;
  stage: string;
  next: string;
}

/** 閲覧のみの人：共有された案件の進みだけ（目標・タスク・金額は出ない） */
export function MyProgressViewerView({ deals, note }: { deals: readonly SharedDealData[]; note: string }) {
  const cols: Column<SharedDealData>[] = [
    { key: "deal", header: "案件", cell: (r) => r.deal },
    { key: "stage", header: "段階", cell: (r) => r.stage },
    { key: "next", header: "次の予定", cell: (r) => r.next },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="自分の目標" actions={<Badge>閲覧のみ</Badge>} />
      <Section title={`共有された案件の進み（${deals.length}件）`}>
        <Table caption="共有された案件の進み" columns={cols} rows={[...deals]} rowKey={(r) => r.id} />
        <Note>{note}</Note>
      </Section>
    </PageBody>
  );
}

/** まだ配分が無い（本番のデータが入る前） */
export function MyProgressEmptyView({ body }: { body: string }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="自分の目標" />
      <Empty
        title="まだ配分がありません"
        icon={<Target aria-hidden="true" size={24} />}
        action={<Button>自主目標を足す</Button>}
      >
        {body}
      </Empty>
    </PageBody>
  );
}
