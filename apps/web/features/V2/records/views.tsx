"use client";
// 台帳 /records（K-2004・下絵）。見た目だけ（口を呼ばない）。台帳ごとに画面を作らない（D-039）：
//   列（columns）と段階（stages）は台帳の形から渡され、同じ部品が 案件・請求・問い合わせ を描く。
//   カンバン：タスクと同じ部品（features/V2/kanban.tsx の Kanban）。列は台帳の形の段階の並びから描く。
//   リスト：チケットの一覧と同じ表（./list.tsx）。段階は色のタグ。表の上に検索条件の帯（探す欄・絞り込みの札・段階の札）。
//   その場の切り替え（探す言葉・札・カンバン／リスト）だけ持つ。
import { useState } from "react";
import { Bot, ChevronDown, Plus } from "lucide-react";
import { Badge, Button, Callout, ColorTag, Empty, PageBody } from "@/components/k";
import { PageHeader, PersonName, Row, Tabs, TextLink } from "@/components/k";
import { type ColorKey } from "@/components/k";
import { Kanban, type KanbanCardData } from "@/features/V2/kanban";
import { Card, Note, Text } from "@/features/V2/parts";
import { LIST_ALL, ListBand, ListTable, useListFilter } from "./list";
import { type ListCol, type ListGroup } from "./list";
import "./records.css";

export interface RecordsPerson {
  id: string;
  name: string;
}
/** 台帳の形の段階 1 つ（名前・色の鍵・終わりの段か）。カンバンの列と、表の色のタグになる */
export interface RecordsStage {
  name: string;
  color: ColorKey;
  done?: boolean;
}
/** 台帳の形から来る列（題と段階の列は部品が出す） */
export interface RecordsColumn {
  /** owner は担当の人（row.owner）を出す。ほかは row.cells[key] の字 */
  key: string;
  label: string;
  num?: boolean;
}
export interface RecordsRow {
  id: string;
  title: string;
  /** 題の下の小さい字（顧客の名前など） */
  sub?: string;
  stage: string;
  owner?: RecordsPerson;
  /** カンバンのカードに出す金額の字 */
  amount?: string;
  /** 段階が動いていない日数（7 日以上だけ渡す） */
  stuckDays?: number;
  /** 見ている人の担当か */
  mine?: boolean;
  cells: Readonly<Record<string, string>>;
}
export type RecordsFilter = "all" | "stuck" | "mine";
export type RecordsLayout = "board" | "list";

export interface RecordsViewProps {
  /** 台帳の名前（案件・請求・問い合わせ） */
  ledgerName: string;
  /** 帯の下の要約（件数・合計） */
  summary: string;
  stages: readonly RecordsStage[];
  columns: readonly RecordsColumn[];
  rows: readonly RecordsRow[];
  /** 出せる並べ方。1 つなら切り替えを出さない */
  layouts: readonly RecordsLayout[];
  layout?: RecordsLayout;
  /** 出す絞り込み。空なら絞り込みの札を出さない（段階の札は出す） */
  filters: readonly RecordsFilter[];
  filter?: RecordsFilter;
  /** 「止まって」の列を出す */
  showStuck: boolean;
  /** 足す・台帳の形を変える を出す（R1・R2） */
  canEdit: boolean;
  /** 台帳が 2 つ以上あり、切り替えられる */
  canSwitch: boolean;
  /** 閲覧のみ（渡された範囲だけを見る人）。下に出す説明 */
  readOnly?: { note: string };
  /** 「止まっている」に出す、自分のAI の案 */
  stuckAdvice?: { ai: string; text: string };
  /** AI が止まっている時の帯 */
  aiStopped?: { repairHref: string };
  /** 表の下の補足 */
  footNote?: string;
  /** 0 件の時の字 */
  empty?: { title: string; text: string };
}

const SUB = "案件・請求・問い合わせを工程で追い、止まっているものを見つけて次の一手を配る所です";
const SHOW = "show";
const STAGE = "stage";
const FILTER_LABEL: Record<Exclude<RecordsFilter, "all">, string> = { stuck: "止まっている", mine: "自分の担当" };
const LAYOUT_LABEL: Record<RecordsLayout, string> = { board: "カンバン", list: "リスト" };

const isStuck = (r: RecordsRow): boolean => r.stuckDays !== undefined;
const isMine = (r: RecordsRow): boolean => r.mine === true;

/** 探す言葉が当たる字：題・顧客・担当・台帳の形の列の値 */
function textOf(r: RecordsRow): string[] {
  return [r.title, r.sub ?? "", r.owner?.name ?? "", ...Object.values(r.cells)];
}

/** 絞り込みの札の組：絞り込み（止まっている・自分の担当）と、段階（台帳の形の並び） */
function groupsOf(p: RecordsViewProps): ListGroup<RecordsRow>[] {
  const show = p.filters.filter((f): f is Exclude<RecordsFilter, "all"> => f !== "all");
  return [
    ...(show.length > 0
      ? [
          {
            key: SHOW,
            label: "絞り込み",
            options: show.map((f) => ({ value: f, label: FILTER_LABEL[f], match: f === "stuck" ? isStuck : isMine })),
          },
        ]
      : []),
    {
      key: STAGE,
      label: "段階",
      options: p.stages.map((s) => ({ value: s.name, label: s.name, match: (r: RecordsRow) => r.stage === s.name })),
    },
  ];
}

/** カンバンのカード（共通のカードの口に合わせる）：上の小さい字＝顧客・札＝金額と「止まっている」・右下＝担当 */
function cardOf(r: RecordsRow): KanbanCardData {
  return {
    id: r.id,
    laneId: r.stage,
    title: r.title,
    href: `/records/${r.id}`,
    ...(r.sub ? { number: r.sub } : {}),
    ...(r.owner ? { owner: r.owner } : {}),
    tags: [
      ...(r.amount ? [{ label: `${r.amount} 円`, tone: "neutral" as const }] : []),
      ...(r.stuckDays !== undefined ? [{ label: `${r.stuckDays}日 止まっている`, tone: "danger" as const }] : []),
    ],
  };
}

/** 表の列：題（下に顧客）・段階（色のタグ）・台帳の形の列・止まっている日数 */
function colsOf(p: RecordsViewProps): ListCol<RecordsRow>[] {
  const colorOfStage = (name: string): ColorKey => p.stages.find((s) => s.name === name)?.color ?? "gray";
  return [
    {
      key: "title",
      label: p.ledgerName,
      cell: (r) => (
        <span className="k-v2rec-title">
          <a className="k-list-link" href={`/records/${r.id}`}>
            {r.title}
          </a>
          {r.sub ? <span className="k-v2rec-sub">{r.sub}</span> : null}
        </span>
      ),
    },
    { key: "stage", label: "段階", cell: (r) => <ColorTag color={colorOfStage(r.stage)}>{r.stage}</ColorTag> },
    ...p.columns.map((c): ListCol<RecordsRow> => ({
      key: c.key,
      label: c.label,
      cell: (r) =>
        c.key === "owner" && r.owner ? <PersonName id={r.owner.id} name={r.owner.name} /> : (r.cells[c.key] ?? "—"),
      ...(c.num ? { num: true } : {}),
    })),
    ...(p.showStuck
      ? [
          {
            key: "stuck",
            label: "止まって",
            num: true,
            cell: (r: RecordsRow) =>
              r.stuckDays === undefined ? "—" : <Badge tone="danger">{`${r.stuckDays}日`}</Badge>,
          },
        ]
      : []),
  ];
}

/** 0 件でない時の中身：検索条件の帯 → 見え方（カンバン／リスト）→ 自分のAI の案・補足 */
function RecordsBody({ p }: { p: RecordsViewProps }) {
  const [layout, setLayout] = useState<RecordsLayout>(p.layout ?? p.layouts[0] ?? "list");
  const { shown, picks, band } = useListFilter(
    p.rows,
    textOf,
    groupsOf(p),
    p.filter && p.filter !== "all" ? { picks: { [SHOW]: p.filter } } : undefined,
  );
  const stuckOnly = (picks[SHOW] ?? LIST_ALL) === "stuck";

  const board = (
    <div className="k-v2rec-body">
      <Kanban
        label={`${p.ledgerName}のカンバン`}
        lanes={p.stages.map((s) => ({ id: s.name, name: s.name, color: s.color, ...(s.done ? { done: true } : {}) }))}
        cards={shown.map(cardOf)}
        empty="なし"
      />
      <Note>
        列は台帳の形にある段階です。列を増やす・減らすのは「台帳の形を変える」から。赤い札は 7
        日以上止まっているものです。
      </Note>
    </div>
  );
  const list = <ListTable label={`${p.ledgerName}の一覧`} cols={colsOf(p)} rows={shown} rowKey={(r) => r.id} />;

  return (
    <>
      <ListBand searchLabel={`${p.ledgerName}を探す（題・顧客・担当）`} band={band} />
      <Note>{`${p.ledgerName}：${p.summary}`}</Note>
      {stuckOnly ? <Note>段階が 7 日以上動いていないものです。</Note> : null}
      {p.layouts.length > 1 ? (
        <Tabs
          label="見え方"
          value={layout}
          onValueChange={(v) => setLayout(v === "board" ? "board" : "list")}
          items={p.layouts.map((l) => ({ value: l, label: LAYOUT_LABEL[l], panel: l === "board" ? board : list }))}
        />
      ) : p.layouts[0] === "board" ? (
        board
      ) : (
        list
      )}
      {stuckOnly && p.stuckAdvice && !p.aiStopped ? (
        <Card
          tone="ai"
          title={
            <>
              <Bot size={16} aria-hidden="true" /> {p.stuckAdvice.ai}
            </>
          }
        >
          <Text>{p.stuckAdvice.text}</Text>
          <Row>
            <Button size="sm">配る</Button>
            <Button size="sm" variant="ghost">
              私がやる
            </Button>
          </Row>
        </Card>
      ) : null}
      {p.footNote ? <Note>{p.footNote}</Note> : null}
      {p.readOnly ? <Note>{p.readOnly.note}</Note> : null}
    </>
  );
}

export function RecordsView(p: RecordsViewProps) {
  const isEmpty = p.rows.length === 0;
  return (
    <PageBody labelledBy="records-title">
      <PageHeader
        id="records-title"
        title="台帳"
        sub={SUB}
        actions={
          <>
            {p.readOnly ? <Badge>閲覧のみ</Badge> : null}
            {p.canSwitch ? (
              <Button variant="outlined" icon={<ChevronDown size={16} />}>
                {`台帳を切り替える（いま：${p.ledgerName}）`}
              </Button>
            ) : null}
            {p.canEdit && !isEmpty ? (
              <Button variant="outlined" icon={<Plus size={16} />}>
                足す
              </Button>
            ) : null}
            {p.canEdit ? <TextLink href="/settings/ledgers">台帳の形を変える</TextLink> : null}
          </>
        }
      />
      <div className="k-v2rec-body">
        {p.aiStopped ? (
          <Callout tone="warn" title="AI は止まっています">
            台帳を見る・足す・段階を動かすのはそのままできます。止まっているものを見つけて配る所だけ止まっています。
            <TextLink href={p.aiStopped.repairHref}>止まっているものを直す</TextLink>
          </Callout>
        ) : null}
        {isEmpty ? (
          <Empty
            title={p.empty?.title ?? `まだ${p.ledgerName}がありません`}
            action={
              p.canEdit ? (
                <Row>
                  <Button icon={<Plus size={16} />}>足す</Button>
                  <TextLink href="/import">まとめて取り込む</TextLink>
                </Row>
              ) : null
            }
          >
            {p.empty?.text}
          </Empty>
        ) : (
          <RecordsBody p={p} />
        )}
      </div>
    </PageBody>
  );
}
