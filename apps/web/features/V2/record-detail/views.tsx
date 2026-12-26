"use client";
// 台帳の 1 件 /records/:id（K-2004・下絵）。見た目だけ（口を呼ばない）。項目の並びは台帳の形から渡される（D-039）。
//   三画面の箱（features/V2/detail.tsx の Panes・D-072）：左に同じ台帳の一覧（探す欄つき・チケットの一覧と同じ表）・右に選んだ 1 件。
//     1023 以下は右の中身だけを出し、「一覧へ」で台帳へ戻る。
//   右の中身は Detail の部品：何の件か（台帳の名前・段階の札・題名）→ 次に何をするか（1 行）→ 段階（手順と進みの棒）→ 中身 → つながっているもの → この件の動き。
//     押す物（次の段階へ・直接編集・自分のAI に頼む）は下の端に残る。
//   「次の段階へ」は小窓（move を渡すと開いた形）：段階が動くと自分のAI が次の仕事を配る・人は外せる。
import { ArrowRight, Bot, FileText, Inbox, ListChecks, Pencil, ScrollText } from "lucide-react";
import { Badge, Button, Callout, Checkbox, DateField } from "@/components/k";
import { Dialog, PageBody, PageHeader, Row } from "@/components/k";
import { TextField, TextLink } from "@/components/k";
import { Detail, DetailSection, Facts, Lanes, Panes } from "@/features/V2/detail";
import { type StepData, type TagData } from "@/features/V2/detail";
import { Card, Item, List, Meter, Note, Stack, Steps } from "@/features/V2/parts";
import { ListBand, ListTable, listNone, useListFilter, type ListColumn } from "@/features/V2/list-table";

export type RecordLinkKind = "task" | "approval" | "file" | "audit";
export interface RecordLink {
  kind: RecordLinkKind;
  title: string;
  note: string;
  /** 行き先（無ければ字だけ） */
  href?: string;
}
export interface RecordField {
  label: string;
  value: string;
}
/** 左の一覧の 1 行（同じ台帳の、見える範囲の 1 件） */
export interface RecordSibling {
  id: string;
  title: string;
  stage: string;
}
/** 「次の段階へ」の小窓の中身 */
export interface RecordMove {
  to: string;
  dateLabel: string;
  date: string;
  amountLabel: string;
  amount: string;
  /** 自分のAI の名前（高本AI） */
  ai: string;
  /** 段階が動いたら配るもの（外せる） */
  dispatch: readonly { id: string; title: string; note: string }[];
}

export interface RecordDetailViewProps {
  /** いま開いている 1 件の id（左の一覧の、開いている行） */
  id: string;
  title: string;
  ledgerName: string;
  stages: readonly string[];
  stage: string;
  /** いまの段階に入った日などの補足（札の中） */
  stageNote?: string;
  /** 7 日以上止まっている */
  stuck?: boolean;
  /** 次に何をするか（題名のすぐ下の 1 行） */
  ask?: string;
  fields: readonly RecordField[];
  links: readonly RecordLink[];
  /** この件の動き（いつ・誰が・何を）。無ければ出さない */
  log?: readonly StepData[];
  /** 左の一覧（同じ台帳の、見える範囲の件） */
  siblings: readonly RecordSibling[];
  /** 次の段階（最後の段階なら渡さない） */
  nextStage?: string;
  /** 段階を動かす・直接編集・自分のAI に頼む を出す */
  canEdit: boolean;
  /** 自分のAI の名前（頼む先のリンクに出す） */
  ai?: string;
  /** 閲覧のみの人に出す説明 */
  readOnly?: { note: string };
  aiStopped?: { repairHref: string };
  /** 渡すと「次の段階へ」の小窓が開いた形 */
  move?: RecordMove;
  /** 今日（日付の欄の基準） */
  today: string;
}

const LINK_ICON: Record<RecordLinkKind, typeof FileText> = {
  task: ListChecks,
  approval: Inbox,
  file: FileText,
  audit: ScrollText,
};

const SIBLING_COLS: readonly ListColumn<RecordSibling>[] = [
  {
    key: "title",
    header: "題",
    cell: (r) => (
      <a className="k-list-link" href={`/records/${r.id}`}>
        {r.title}
      </a>
    ),
  },
  { key: "stage", header: "段階", dim: true, cell: (r) => r.stage },
];

function LinkRow({ l }: { l: RecordLink }) {
  const Icon = LINK_ICON[l.kind];
  return (
    <Item
      lead={<Icon size={16} aria-hidden="true" />}
      title={l.href ? <TextLink href={l.href}>{l.title}</TextLink> : l.title}
      note={l.note}
    />
  );
}

function MoveDialog({ p, move }: { p: RecordDetailViewProps; move: RecordMove }) {
  return (
    <Dialog
      open
      size="connect"
      title="次の段階へ"
      subtitle={`${p.stage} → ${move.to}`}
      target={p.title}
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button>{`${move.to}にする`}</Button>
        </>
      }
    >
      <Stack>
        <Steps items={p.stages} now={p.stages.indexOf(move.to)} />
        <DateField label={move.dateLabel} name="moved_on" value={move.date} today={p.today} />
        <TextField label={move.amountLabel} name="amount" defaultValue={move.amount} inputMode="numeric" />
        <Card
          tone="ai"
          title={
            <>
              <Bot size={16} aria-hidden="true" /> {`${move.to}にすると、${move.ai}が配るもの`}
            </>
          }
        >
          <Note>止めたいものは外せます。</Note>
          {move.dispatch.map((d) => (
            <Checkbox key={d.id} name={`dispatch-${d.id}`} defaultChecked description={d.note}>
              {d.title}
            </Checkbox>
          ))}
        </Card>
      </Stack>
    </Dialog>
  );
}

/** 選んだ 1 件の中身（Detail の部品）。押す物は下の端に残る */
export function RecordDetail({ p }: { p: RecordDetailViewProps }) {
  const now = p.stages.indexOf(p.stage);
  const tags: readonly TagData[] = [
    { label: p.ledgerName, tone: "neutral" },
    { label: p.stageNote ? `${p.stage}・${p.stageNote}` : p.stage, tone: p.stuck ? "warning" : "progress" },
    ...(p.readOnly ? [{ label: "閲覧のみ", tone: "neutral" as const }] : []),
  ];
  const acts = p.canEdit ? (
    <Row>
      {p.nextStage ? <Button icon={<ArrowRight size={16} />}>{`次の段階へ（${p.nextStage}）`}</Button> : null}
      <Button variant="outlined" icon={<Pencil size={16} />}>
        直接編集
      </Button>
      {p.ai ? <TextLink href="/ai/talk">{`${p.ai}に頼む`}</TextLink> : null}
    </Row>
  ) : null;
  return (
    <Detail tags={tags} title={p.title} {...(p.ask ? { ask: p.ask } : {})} {...(acts ? { acts } : {})}>
      <DetailSection title="段階" acts={<Badge tone="progress">{`いま：${p.stage}`}</Badge>}>
        <Steps items={p.stages} now={now} />
        <Meter
          label="段階の進み"
          value={now + 1}
          max={p.stages.length}
          text={`${now + 1} / ${p.stages.length}`}
          {...(p.stuck ? { tone: "warning" as const } : {})}
        />
      </DetailSection>
      <DetailSection title="中身">
        <Facts items={p.fields.map((f) => ({ k: f.label, v: f.value }))} />
        {p.readOnly ? <Note>{p.readOnly.note}</Note> : null}
        {p.canEdit ? (
          <Note>
            直接編集はすぐ反映されます（承認は挟みません）。提案から承認になるのは、AI が値を変える時だけです。
          </Note>
        ) : null}
      </DetailSection>
      {p.links.length > 0 ? (
        <DetailSection title="つながっているもの">
          <List label="つながっているもの">
            {p.links.map((l) => (
              <LinkRow key={`${l.kind}-${l.title}`} l={l} />
            ))}
          </List>
        </DetailSection>
      ) : null}
      {p.log && p.log.length > 0 ? (
        <DetailSection title="この件の動き">
          <Lanes label="この件の動き" log={p.log} />
        </DetailSection>
      ) : null}
    </Detail>
  );
}

export function RecordDetailView(p: RecordDetailViewProps) {
  const { shown, band } = useListFilter(p.siblings, {
    search: { label: `${p.ledgerName}を探す`, text: (r) => `${r.title} ${r.stage}` },
  });
  return (
    <PageBody labelledBy="record-detail-title" fixed>
      <PageHeader
        id="record-detail-title"
        title="台帳"
        sub={
          p.canEdit
            ? `${p.ledgerName}の 1 件：段階を進め、中身を直し、つながっている仕事を追う所です`
            : `${p.ledgerName}の 1 件：渡された範囲の段階と次の予定を見る所です`
        }
      />
      <Panes
        {...(p.aiStopped
          ? {
              top: (
                <Callout tone="warn" title="AI は止まっています">
                  中身を見る・直す・段階を動かすのはそのままできます。段階が動いた後に次の仕事を配る所だけ止まっています。
                  <TextLink href={p.aiStopped.repairHref}>止まっているものを直す</TextLink>
                </Callout>
              ),
            }
          : {})}
        label={p.ledgerName}
        mview="detail"
        back="/records"
        head={<ListBand searchLabel={`${p.ledgerName}を探す`} band={band} />}
        list={
          <ListTable
            label={`${p.ledgerName}の一覧`}
            columns={SIBLING_COLS}
            rows={shown}
            rowKey={(r) => r.id}
            openKey={p.id}
            none={listNone(band.narrowed)}
          />
        }
        detail={<RecordDetail p={p} />}
      />
      {p.move ? <MoveDialog p={p} move={p.move} /> : null}
    </PageBody>
  );
}
