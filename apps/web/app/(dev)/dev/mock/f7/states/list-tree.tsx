"use client";
// K-1594 の下絵の状態 f7-list-tree（下絵 tickets-list-tree・案 A：題名の列で下げる）：帯で担当者を佐藤・状態を完了以外に絞ったグループの一覧。
//   親の下に子と孫を段で出し、題名の列のつまみで開け閉めする（押すとその場で替わる）。絞り込みの外の親（新料金プランの公開・請求書の様式を変える）は
//   字を薄く・札は線だけ・点線の札「絞り込みの外」で残し、選ぶ印を出さない。件数は条件に合う行だけ（ほかに絞り込みの外の親 2 件）。
//   スマホの幅（767 以下）は題名の列を選ぶ印のすぐ後に出す。
//   中身は本番と同じ部品（features/F4/ticket-list の ListTable・ListTools・useListTree・木の行の組）。値は下絵の顔ぶれ
import { titleFirst } from "@/features/F4/ticket-list/list-columns";
import { ListSearch, ListTools } from "@/features/F4/ticket-list/list-filter";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import { countTextOf } from "@/features/F4/ticket-list/list-tree";
import { usePhoneWidth } from "@/features/F4/ticket-list/use-list-group";
import { useListTree } from "@/features/F4/ticket-list/use-list-tree";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { SAMPLE_KINDS, SAMPLE_STAGES, sampleStage } from "@/features/F4/ticket-list/sample-masters";
import "@/features/F4/ticket-list/ticket-list.css";
import type { MockEntry } from "../types";
import { COLUMNS, Frame, GroupHead, groupCrumbs } from "./overview";

const NOOP = () => undefined;
const TASK = SAMPLE_KINDS[0];

function row(o: {
  number: string;
  title: string;
  stage: string;
  key: string;
  who: string;
  due: string | null;
  updated: string;
  parent?: string;
  overdue?: boolean;
  /** 木の上の段・すぐ下の子の数・絞り込みの外の親か（口の tree の欄） */
  depth: number;
  kids: number;
  context?: boolean;
}): ListItem {
  const parent = o.parent ? o.parent.toLowerCase() : null;
  return {
    id: o.number.toLowerCase(),
    number: o.number,
    title: o.title,
    kind: TASK,
    stage: { id: `stage-${o.key}`, name: o.stage, key: o.key, ...sampleStage(o.stage) },
    assignee: { id: `m-${o.who}`, display_name: o.who },
    delegated_to_clone: false,
    due_on: o.due,
    overdue: o.overdue === true,
    updated_at: `2026-12-${o.updated}T10:00:00+09:00`,
    parent_ticket_id: parent,
    tree: { depth: o.depth, parent_id: parent, child_count: o.kids, context: o.context === true },
  };
}

// 口が返す木の並び（兄弟は更新が新しい順・親は子孫の中で一番先に来る所。絞り込みの外の親 2 行を含む）
const ROWS: ListItem[] = [
  row({
    number: "EG-100",
    title: "新料金プランの公開",
    stage: "作業中",
    key: "doing",
    who: "高橋",
    due: "2027-03-31",
    updated: "02",
    depth: 0,
    kids: 2,
    context: true,
  }),
  row({
    number: "EG-104",
    title: "料金ページの改修",
    stage: "作業中",
    key: "doing",
    who: "佐藤",
    due: "2027-01-29",
    updated: "20",
    parent: "EG-100",
    depth: 1,
    kids: 3,
  }),
  row({
    number: "EG-113",
    title: "比較表のデザインを作る",
    stage: "作業中",
    key: "doing",
    who: "佐藤",
    due: "2026-12-25",
    updated: "24",
    parent: "EG-104",
    depth: 2,
    kids: 0,
  }),
  row({
    number: "EG-115",
    title: "料金ページを公開前に確認する",
    stage: "承認待ち",
    key: "awaiting_approval",
    who: "佐藤",
    due: "2027-01-29",
    updated: "22",
    parent: "EG-104",
    depth: 2,
    kids: 0,
  }),
  row({
    number: "EG-112",
    title: "料金表の文言を確定する",
    stage: "確認中",
    key: "checking",
    who: "佐藤",
    due: "2026-12-04",
    updated: "01",
    parent: "EG-104",
    overdue: true,
    depth: 2,
    kids: 0,
  }),
  row({
    number: "EG-106",
    title: "請求書の様式を変える",
    stage: "未着手",
    key: "todo",
    who: "中村",
    due: "2027-02-26",
    updated: "18",
    parent: "EG-100",
    depth: 1,
    kids: 1,
    context: true,
  }),
  row({
    number: "EG-121",
    title: "請求書の新しい書式を決める",
    stage: "未着手",
    key: "todo",
    who: "佐藤",
    due: "2027-01-22",
    updated: "19",
    parent: "EG-106",
    depth: 2,
    kids: 0,
  }),
  row({
    number: "EG-140",
    title: "社内勉強会の資料を作る",
    stage: "実行中",
    key: "running",
    who: "佐藤",
    due: "2027-01-08",
    updated: "23",
    depth: 0,
    kids: 0,
  }),
  row({
    number: "EG-130",
    title: "年度末の顧客アンケート",
    stage: "未着手",
    key: "todo",
    who: "佐藤",
    due: "2027-03-26",
    updated: "15",
    depth: 0,
    kids: 1,
  }),
  row({
    number: "EG-131",
    title: "質問を作る",
    stage: "未着手",
    key: "todo",
    who: "佐藤",
    due: "2027-02-12",
    updated: "17",
    parent: "EG-130",
    depth: 1,
    kids: 0,
  }),
];
/** 答えの meta.tree（全部の数・絞り込みの外の親の数） */
const TOTALS = { total: 8, contextTotal: 2 };

function ListTreeBody() {
  const view = useListTree(ROWS, "mock", null);
  const phone = usePhoneWidth();
  return (
    <div className="k-root k-list-page">
      <GroupHead view="list" />
      <div className="k-list-body">
        <section className="k-list-main" aria-label="営業の一覧">
          <ListSearch onQuery={NOOP} sampleStages={SAMPLE_STAGES} />
          <div className="k-list-panel">
            <ListTools
              columns={COLUMNS}
              tree={{
                count: countTextOf(view.tree.hits, TOTALS, false),
                hasParents: view.tree.parents.length > 0,
                anyOpen: view.anyOpen,
                onAll: view.setAll,
              }}
            />
            <ListTable
              rows={ROWS}
              columns={phone ? titleFirst(COLUMNS.visible) : COLUMNS.visible}
              tree={view}
              sections={false}
              selectable
              hasMore={false}
              loadingMore={false}
              moreError={null}
              onMore={NOOP}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

export const LIST_TREE_MOCKS: readonly MockEntry[] = [
  {
    id: "f7-list-tree",
    screen: "tickets",
    label:
      "一覧の親子の木（親の下に子と孫を段で・題名の列のつまみで開け閉め・子の数・絞り込みの外の親は薄く点線の札で残す・件数は条件に合う行だけ）",
    ticket: "K-1594",
    leaf: "K-1594",
    widths: [375, 1440],
    render: (theme) => (
      <Frame theme={theme} crumbs={groupCrumbs("一覧")}>
        <ListTreeBody />
      </Frame>
    ),
  },
];
