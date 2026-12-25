// 台帳の 1 件 /records/:id（K-2004・下絵）。見た目だけ（口を呼ばない）。項目の並びは台帳の形から渡される（D-039）。
//   「次の段階へ」は小窓（move を渡すと開いた形）：段階が動くと自分のAI が次の仕事を配る・人は外せる。
import { ArrowRight, Bot, FileText, Inbox, ListChecks, Pencil, ScrollText } from "lucide-react";
import { Badge, Button, Callout, Checkbox, DateField } from "@/components/k";
import { Dialog, PageBody, PageHeader, Section } from "@/components/k";
import { TextField, TextLink } from "@/components/k";
import { Card, Item, KV, List, Note, Split, Stack, Steps, Text } from "@/features/V2/parts";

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
  title: string;
  ledgerName: string;
  stages: readonly string[];
  stage: string;
  /** いまの段階に入った日などの補足（札の中） */
  stageNote?: string;
  /** 7 日以上止まっている */
  stuck?: boolean;
  fields: readonly RecordField[];
  links: readonly RecordLink[];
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

export function RecordDetailView(p: RecordDetailViewProps) {
  const now = p.stages.indexOf(p.stage);
  return (
    <PageBody labelledBy="record-detail-title">
      <PageHeader
        id="record-detail-title"
        title={p.title}
        sub={p.ledgerName}
        actions={
          <>
            <Badge tone={p.stuck ? "warning" : "neutral"}>{p.stageNote ? `${p.stage}・${p.stageNote}` : p.stage}</Badge>
            {p.readOnly ? <Badge>閲覧のみ</Badge> : null}
            {p.canEdit && p.nextStage ? (
              <Button icon={<ArrowRight size={16} />}>{`次の段階へ（${p.nextStage}）`}</Button>
            ) : null}
            {p.canEdit ? (
              <Button variant="outlined" icon={<Pencil size={16} />}>
                直接編集
              </Button>
            ) : null}
            {p.canEdit && p.ai ? <TextLink href="/ai/talk">{`${p.ai}に頼む`}</TextLink> : null}
          </>
        }
      />
      {p.aiStopped ? (
        <Callout tone="warn" title="AI は止まっています">
          中身を見る・直す・段階を動かすのはそのままできます。段階が動いた後に次の仕事を配る所だけ止まっています。
          <TextLink href={p.aiStopped.repairHref}>止まっているものを直す</TextLink>
        </Callout>
      ) : null}
      <Split
        main={
          <>
            <Section title="段階">
              <Steps items={p.stages} now={now} />
            </Section>
            <Section title="中身">
              <KV items={p.fields.map((f) => ({ k: f.label, v: f.value }))} />
              {p.readOnly ? <Note>{p.readOnly.note}</Note> : null}
            </Section>
          </>
        }
        side={
          <>
            {p.links.length > 0 ? (
              <Section title="つながっているもの">
                <List label="つながっているもの">
                  {p.links.map((l) => (
                    <LinkRow key={`${l.kind}-${l.title}`} l={l} />
                  ))}
                </List>
              </Section>
            ) : null}
            {p.canEdit ? (
              <Card tone="quiet" title="直接編集はすぐ反映">
                <Text>
                  あなたが値を変えたら、その場で保存されます（承認は挟みません）。提案から承認になるのは、AI
                  が変える時だけです。
                </Text>
              </Card>
            ) : null}
          </>
        }
      />
      {p.move ? <MoveDialog p={p} move={p.move} /> : null}
    </PageBody>
  );
}
