"use client";
// 台帳 /records（K-2004・下絵）。見た目だけ（口を呼ばない）。台帳ごとに画面を作らない（D-039）：
//   列（columns）と段階（stages）は台帳の形から渡され、同じ部品が 案件・請求・問い合わせ を描く。
//   その場の切り替え（絞り込みのタブ・カンバン／リスト）だけ useState で持つ。
import { useState, type ReactNode } from "react";
import { Bot, ChevronDown, LayoutGrid, List as ListIcon, Plus } from "lucide-react";
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, PersonName, Row, Table, Tabs } from "@/components/k";
import { TextLink, type Column } from "@/components/k";
import { Bar, Board, Card, Note, Stack, Text } from "@/features/V2/parts";
import "./records.css";

export interface RecordsPerson {
  id: string;
  name: string;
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
  /** カンバンの札に出す金額の字 */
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
  /** 見出しの下の要約（件数・合計） */
  summary: string;
  stages: readonly string[];
  columns: readonly RecordsColumn[];
  rows: readonly RecordsRow[];
  /** 出せる並べ方。1 つなら切り替えを出さない */
  layouts: readonly RecordsLayout[];
  layout?: RecordsLayout;
  /** 出す絞り込み。空なら絞り込みのタブを出さない */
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

const FILTER_LABEL: Record<RecordsFilter, string> = { all: "すべて", stuck: "止まっている", mine: "自分の担当" };
const LAYOUT_LABEL: Record<RecordsLayout, string> = { board: "カンバン", list: "リスト" };

function pick(rows: readonly RecordsRow[], f: RecordsFilter): RecordsRow[] {
  if (f === "stuck") return rows.filter((r) => r.stuckDays !== undefined);
  if (f === "mine") return rows.filter((r) => r.mine === true);
  return [...rows];
}

function StuckBadge({ days }: { days: number | undefined }) {
  return days === undefined ? <span>—</span> : <Badge tone="danger">{`${days}日`}</Badge>;
}

function RecordCard({ r }: { r: RecordsRow }) {
  return (
    <article className="k-v2rec-card" data-stuck={r.stuckDays !== undefined ? "true" : undefined}>
      <TextLink href={`/records/${r.id}`}>{r.title}</TextLink>
      <div className="k-v2rec-meta">
        {r.owner ? <PersonName id={r.owner.id} name={r.owner.name} /> : <span />}
        {r.amount ? <span className="k-v2rec-num">{r.amount}</span> : null}
      </div>
      {r.stuckDays !== undefined ? <Badge tone="danger">{`${r.stuckDays}日 止まっている`}</Badge> : null}
    </article>
  );
}

function RecordsTable({ p, rows }: { p: RecordsViewProps; rows: RecordsRow[] }) {
  const columns: Column<RecordsRow>[] = [
    {
      key: "title",
      header: p.ledgerName,
      cell: (r) => (
        <div className="k-v2rec-title">
          <TextLink href={`/records/${r.id}`}>{r.title}</TextLink>
          {r.sub ? <span className="k-v2rec-sub">{r.sub}</span> : null}
        </div>
      ),
    },
    { key: "stage", header: "段階", cell: (r) => <Badge>{r.stage}</Badge> },
    ...p.columns.map((c): Column<RecordsRow> => ({
      key: c.key,
      header: c.label,
      cell: (r) =>
        c.key === "owner" && r.owner ? <PersonName id={r.owner.id} name={r.owner.name} /> : (r.cells[c.key] ?? "—"),
      ...(c.num ? { num: true } : {}),
    })),
    ...(p.showStuck
      ? [
          {
            key: "stuck",
            header: "止まって",
            cell: (r: RecordsRow) => <StuckBadge days={r.stuckDays} />,
            num: true,
          },
        ]
      : []),
  ];
  return <Table caption={`${p.ledgerName}の一覧`} columns={columns} rows={rows} rowKey={(r) => r.id} />;
}

export function RecordsView(p: RecordsViewProps) {
  const [filter, setFilter] = useState<RecordsFilter>(p.filter ?? p.filters[0] ?? "all");
  const [layout, setLayout] = useState<RecordsLayout>(p.layout ?? p.layouts[0] ?? "list");
  const isEmpty = p.rows.length === 0;

  const body = (f: RecordsFilter): ReactNode => {
    const rows = pick(p.rows, f);
    return (
      <Stack>
        {f === "stuck" ? <Note>段階が 7 日以上動いていないものです。</Note> : null}
        {p.layouts.length > 1 ? (
          <Bar
            left={p.layouts.map((l) => (
              <Button
                key={l}
                size="sm"
                variant={l === layout ? "secondary" : "ghost"}
                aria-pressed={l === layout}
                icon={l === "board" ? <LayoutGrid size={16} /> : <ListIcon size={16} />}
                onClick={() => setLayout(l)}
              >
                {LAYOUT_LABEL[l]}
              </Button>
            ))}
          />
        ) : null}
        {layout === "board" && p.layouts.includes("board") ? (
          <>
            <Board
              label={`${p.ledgerName}のカンバン`}
              columns={p.stages.map((s) => {
                const inStage = rows.filter((r) => r.stage === s);
                return {
                  key: s,
                  title: s,
                  count: inStage.length,
                  children:
                    inStage.length > 0 ? inStage.map((r) => <RecordCard key={r.id} r={r} />) : <Note>なし</Note>,
                };
              })}
            />
            <Note>
              列は台帳の形にある段階です。列を増やす・減らすのは「台帳の形を変える」から。赤い枠は 7
              日以上止まっているものです。
            </Note>
          </>
        ) : (
          <RecordsTable p={p} rows={rows} />
        )}
        {f === "stuck" && p.stuckAdvice && !p.aiStopped ? (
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
      </Stack>
    );
  };

  return (
    <PageBody labelledBy="records-title">
      <PageHeader
        id="records-title"
        title="台帳"
        sub={`${p.ledgerName}：${p.summary}`}
        actions={
          <>
            {p.readOnly ? <Badge>閲覧のみ</Badge> : null}
            {p.canSwitch ? (
              <Button variant="outlined" icon={<ChevronDown size={16} />}>
                台帳を切り替える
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
      ) : p.filters.length > 1 ? (
        <Tabs
          label="絞り込み"
          value={filter}
          onValueChange={(v) => setFilter(v as RecordsFilter)}
          items={p.filters.map((f) => ({
            value: f,
            label: `${FILTER_LABEL[f]} ${pick(p.rows, f).length}`,
            panel: body(f),
          }))}
        />
      ) : (
        body("all")
      )}
    </PageBody>
  );
}
