"use client";
// チケットの一覧の画面（K-251・画面 tickets・道 /tickets）。キャンバス OnHome（はじめて・0 件）と Main（自分に関わるもの）。
//   外枠（TicketShell・K-138）の中に、見出しの帯（h1「チケット」と補足「すべてのグループ」・見え方のタブ）と本文の行。
//   帯とタブは一覧を読む前に描く。読み込み中の文は 3 秒より長いときだけ（D-144.8）。読めなかったら正本のエラーの 1 件（D-142.2）。
//   0 件で読めたら、あいさつと空の箱・右の列にはじめにやること。チケットが在れば、自分に関わるものの部品（数の札・絞り）と表・右の列。
//   帯に作るボタンは置かない（作る入口は外枠と空の箱・主は 1 つ）。
// K-252（キャンバス List）：一覧（?view=all）とグループの一覧（?scope=<id>）に検索条件の箱と表の上の道具・行の頭の選ぶ印。
//   グループの一覧は帯の h1 がグループの名前と「（頭字）」・口に scope_id と view=all。見えない・無い・uuid でないグループは h1「チケット」と「見つかりませんでした」。
// K-1411（D-128.185・D-128.186）：行を押すと、どの幅でも移らずに一覧の上に 3 段の窓（① 右 → ② 中央 → ③ 詳細の頁）が重なる。
//   窓の状態は URL（?open=<番号>・&peek=center）が持ち（usePeek）、窓の置き場（TicketPeekHost）は外枠の中に 1 つ。
//   列の数・左のメニュー・自分に関わるものの右の列は、窓を開いても替えない（前の横の詳細と幅の段は外した）
// K-600（段 8 の差し込み口）：概要・カレンダー・ガントの本体・数の札・絞りの行を F7 の差し込み口で包む（入れた時点では今のまま）。
//   URL の絞りの組（K-472・K-473 の欄の名前と sort）を extra として一覧の口にそのまま足し、答えの meta.counts を札に渡す。
//   概要・カレンダー・ガントのときは一覧の口を読まない。グループを選んでも、その見え方（区画が本物のとき）を残す
// K-1415：窓（K-1411 の TicketPeekHost）に今の見え方の読み直しを渡す（窓から消した後・元に戻した後に呼ぶ・D-128.187・answer=7089daddfb52）。
//   一覧の見え方は一覧の読み直し、カレンダー・ガントはその区画の問い合わせ（鍵の頭 f7-calendar・f7-gantt）を読み直す。区画の部品は触らない
// K-1594：一覧・グループの一覧は親子の木（表示設定の「まとめる＝親子」・既定）。全部の行（2,000 件まで）と絞り込みの外の親を読んでから
//   親 → 子 → 孫の段で出し、題名の列のつまみで開け閉めする。「まとめる＝なし」は前の平らな一覧（50 件ずつ・「もっと見る」）。
//   自分に関わるものは今のまま（期限の区切り・平ら）。スマホの幅（767 以下）の木は題名の列を選ぶ印のすぐ後に出す
// K-1596：会社の追加項目。帯と「詳しく」の絞り込み（URL の cf）は FILTER_KEYS の欄として一覧の口にそのまま送る。
//   追加項目の絞り込み（URL の cf・K-1596）は、マスタと照らしてから口に送る（use-cf-ready.ts・古い cf で一瞬 0 件を出さない）。
//   追加項目の列（表示設定の組・cf_fields・列の覚え）は第 1 段では出さない・送らない・読まない。第 2 段（K-1594 の表の作り直しの後）で
//     useCustomColumns を ListBody の columns.custom に渡し、cf_fields を口に足し、表に custom-field-cell.tsx で描く
// K-1672：グループの一覧・概要・カレンダー・ガントは、?scope= が正しい uuid なら外枠の答え（見えるグループか）を待たずに口を始める。
//   見えないグループ・無いグループ・外枠の口の失敗の見え方は外枠の答えだけで決める（待つ間は、口の答えも失敗も出さずに読み込み中のまま）。
//   概要・カレンダー・ガントは待つ間も同じ位置に同じ部品を置き、待つ間の形を waiting で渡す。はじめにやることの口はグループの一覧では読まない（箱を出さない）
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isUuid } from "@kaname/contracts";
import { Info } from "lucide-react";
import { ErrorState, Loading, SkelBar } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import * as F7 from "@/features/F7/list-slots";
import { FILTER_KEYS } from "@/features/F7/saved/filter-params";
import { getToken } from "@/lib/api/client";
import { me } from "@/lib/auth/ext";
import { SCOPES_KEY, readScopes, scopeTone, type ScopeRow } from "../create-ticket/ticket-shell";
import { ShellFrame } from "../create-ticket/shell-host";
import { useUrlExtra } from "./filter-band";
import { ListEmpty } from "./list-empty";
import type { PeekReload } from "../ticket-peek/peek-actions";
import { TicketPeekHost } from "../ticket-peek/peek-host";
import { usePeek, type Peek } from "../ticket-peek/use-peek";
import { titleFirst, useColumns } from "./list-columns";
import { useCfReady } from "./use-cf-ready";
import { ListSearch, ListTools } from "./list-filter";
import { LIST_CAP_NOTE, countTextOf } from "./list-tree";
import { MineCards, MineFilter } from "./list-mine-parts";
import { FirstSide, MainSide } from "./list-side";
import { ListTable, type OpenRow } from "./list-table";
import { ListViews } from "./list-views";
import { useListGroup, usePhoneWidth, type ListGroup } from "./use-list-group";
import { ListError, ReloadNote } from "./list-wait";
import { useListTree } from "./use-list-tree";
import {
  useApprovals,
  useSetupTasks,
  useTicketList,
  type Counts,
  type ListExtra,
  type ListItem,
  type ListState,
  type ListView,
  type TicketList,
} from "./use-ticket-list";
import "./ticket-list.css";

const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

/** 概要・カレンダー・ガント（F7 の区画が描く見え方） */
type ViewTab = "overview" | "calendar" | "gantt";
const isViewTab = (v: ListView): v is ViewTab => v === "overview" || v === "calendar" || v === "gantt";
const VIEW_LABEL: Record<ListView, string> = {
  mine: "自分に関わるもの",
  all: "一覧",
  overview: "概要",
  calendar: "カレンダー",
  gantt: "ガント",
};

/** カレンダー・ガントの区画の問い合わせの鍵の頭（use-calendar-data.ts・use-gantt-data.ts と同じ） */
const CALENDAR_KEY = ["f7-calendar"] as const;
const GANTT_KEY = ["f7-gantt"] as const;

/** 窓から消した後・元に戻した後に読み直す、今の見え方の読み（概要は持たない）。
 *  一覧は、消した・戻したチケットの id が分かればその行だけを読み直す（木は全部を読み直さない・K-1594。平らな一覧は前のとおり 1 回の口） */
function useViewReload(view: ListView, data: TicketList): PeekReload | undefined {
  const qc = useQueryClient();
  // お知らせの「元に戻す」は消した時の関数を持ち続ける。押した時の絞り（言葉・並べ方・まとめる）で読み直すよう、今の読みを ref から引く
  const now = useRef(data);
  useEffect(() => {
    now.current = data;
  }, [data]);
  return useMemo(() => {
    if (view === "calendar") return () => void qc.invalidateQueries({ queryKey: CALENDAR_KEY });
    if (view === "gantt") return () => void qc.invalidateQueries({ queryKey: GANTT_KEY });
    if (view === "overview") return undefined;
    return (target) => (target ? now.current.refresh([target.id]) : now.current.reload());
  }, [qc, view]);
}

/** 本人の名前と、書けるグループがあるか（外枠と同じ問い合わせを分け合う。口を 2 回呼ばない） */
function useViewer(enabled: boolean): { name: string; canCreate: boolean } {
  const who = useQuery({ queryKey: ["me"], queryFn: me, enabled, ...ONCE, retryOnMount: false }); // /me は 1 画面 1 回：断られた後に付いた部品が読み直さない（K235-UI-006）
  const scopes = useQuery({ queryKey: SCOPES_KEY, queryFn: () => readScopes("tickets"), enabled, ...ONCE });
  return {
    name: who.data?.display_name ? String(who.data.display_name) : "",
    canCreate: (scopes.data?.writable.length ?? 0) > 0,
  };
}

/** ?scope= のグループ。none＝絞らない・pending＝グループを読んでいる・bad＝見えない／無い／uuid でない・
 *  error＝グループの口が失敗した（読み込みの失敗。見つからないとは別・K252-UI-022） */
type ScopeState =
  | { state: "none" }
  | { state: "pending" }
  | { state: "bad" }
  | { state: "error"; code: string; retry: () => void }
  | { state: "ok"; row: ScopeRow; tone: string };

/** グループの口の失敗を正本のエラーの 1 件に（readScopes は口の答えを result に付けて投げる） */
const scopeErrorCode = (e: unknown): string => {
  const r = (e as { result?: Parameters<typeof errorCodeOf>[0] } | null)?.result;
  return r ? errorCodeOf(r) : PAGE_ERROR.loadFailed;
};

function useScope(scope: string | null, enabled: boolean): ScopeState {
  const valid = scope !== null && isUuid(scope);
  const scopes = useQuery({
    queryKey: SCOPES_KEY,
    queryFn: () => readScopes("tickets"),
    enabled: enabled && valid,
    ...ONCE,
  });
  if (scope === null) return { state: "none" };
  if (!valid) return { state: "bad" };
  if (scopes.isError) return { state: "error", code: scopeErrorCode(scopes.error), retry: () => void scopes.refetch() };
  if (!scopes.isSuccess) return { state: "pending" };
  const row = scopes.data.rows.find((s) => s.id === scope);
  return row ? { state: "ok", row, tone: scopeTone(scopes.data.rows, row.id) } : { state: "bad" };
}

function ListHead({ view, scope, extra }: { view: ListView; scope: ScopeState; extra: ListExtra }) {
  const group = scope.state === "ok" ? scope.row : null;
  const code = group ? group.ticket_prefix || group.name.slice(0, 1) : "";
  return (
    <header className="k-page-head k-list-head">
      <div className="k-list-head-row">
        {group && scope.state === "ok" ? (
          <span className="k-list-scope-mark" data-tone={scope.tone} aria-hidden="true">
            {code}
          </span>
        ) : null}
        {scope.state === "pending" ? (
          // グループの答えを待つ間は名前の所を棒（「チケット」と出して後で「営業」に替えない・R13・K-1404）
          <h1 id="tickets-title" aria-label="読み込んでいます">
            <SkelBar w="short" />
          </h1>
        ) : (
          <h1 id="tickets-title">{group ? group.name : "チケット"}</h1>
        )}
        {group ? (
          <span className="k-list-dim">（{code}）</span>
        ) : scope.state === "none" ? (
          <span className="k-list-dim">すべてのグループ</span>
        ) : null}
      </div>
      <ListViews view={view} scope={group ? group.id : null} extra={extra} />
    </header>
  );
}

interface SideState {
  /** 窓に開いている番号（閉じていれば null）。行の印（data-open）は一覧の行から番号の合う行の id を引く（直に開いた・再読み込みでも付く） */
  openNumber: string | null;
  onOpen: OpenRow;
}

interface BodyProps {
  view: ListView;
  /** グループで絞った（一覧の形・はじめて にしない） */
  scoped: boolean;
  data: TicketList;
  side: SideState;
  onCreate: () => void;
  onQuery: (q: string) => void;
  /** URL の絞りの組と、替える関数（数の札・絞りの行の差し込み口に渡す） */
  extra: ListExtra;
  onExtra: (next: ListExtra) => void;
  counts: Counts | null;
  /** 表示設定の「まとめる」（親子／なし）と、替える関数 */
  group: ListGroup;
  onGroup: (g: ListGroup) => void;
  /** 絞り（言葉・帯・並べ方・グループ）の印。替わったら木を全部開き直す */
  treeKey: string;
}

const NO_ROWS: readonly ListItem[] = [];

/** 窓に開いている番号の行の id（一覧の行 → ids で読んだ親の順に引く。無ければ null） */
function openIdOf(number: string | null, rows: readonly ListItem[], parents: readonly ListItem[]): string | null {
  if (number === null) return null;
  const hit = rows.find((r) => r.number === number) ?? parents.find((r) => r.number === number);
  return hit?.id ?? null;
}

/** 一覧が読めなかった 1 件（送りすぎは待つ秒を出し、その間「もう一度」を押せない） */
function ListFail({ list, onRetry }: { list: Extract<ListState, { state: "error" }>; onRetry: () => void }) {
  return (
    <ListError code={list.code} {...(list.waitSec !== undefined ? { waitSec: list.waitSec } : {})} onRetry={onRetry} />
  );
}

function ListBody({
  view,
  scoped,
  data,
  side,
  onCreate,
  onQuery,
  extra,
  onExtra,
  counts,
  group,
  onGroup,
  treeKey,
}: BodyProps) {
  const { list } = data;
  const mine = view === "mine" && !scoped;
  // 札や絞りの札で絞った 0 件は「条件に合う」の字（並びの sort は絞りに数えない・K478-UI-008）
  const filtered = Object.keys(extra).some((k) => k !== "sort");
  // はじめて（OnHome）は会社にチケットが 1 枚も無いときだけ。自分に関わるものが 0 件でも会社に在れば Main の形で表を空にする
  const first = list.state === "ok" && list.first;
  const viewer = useViewer(true);
  // 右の列の口（はじめにやること・承認待ち）は一覧の答えを待たずに最初に呼ぶ（段を 1 にする・K-235）。
  //   はじめにやることは、はじめて（0 件）のときだけ箱を出す。承認待ちは外枠の数と同じ問い合わせ（口は 1 本）
  //   グループの一覧は はじめて にならない（箱を出さない）ので読まない（K-1672）
  const setup = useSetupTasks(!scoped);
  // 右の列（承認待ちの行）は自分に関わるものだけ（一覧はキャンバス List に右の列が無い）
  const approvals = useApprovals(mine);
  const columns = useColumns();
  // 親子の木（一覧・グループの一覧で「まとめる＝親子」の読みが届いたとき）。木でないときは空の木を持つだけ（描かない）
  const treeData = list.state === "ok" ? list.tree : undefined;
  // 窓に開いている行：一覧の行と、ids で読んだ親（絞り込みの外の親）の両方から番号を引く（薄い親を開いても印が付き、祖先が開く）
  const openId = openIdOf(side.openNumber, list.state === "ok" ? list.rows : NO_ROWS, treeData?.parents ?? NO_ROWS);
  const treeView = useListTree(
    treeData && list.state === "ok" ? list.rows : NO_ROWS,
    treeData?.parents ?? NO_ROWS,
    treeKey,
    openId,
    treeData?.plain ?? false,
  );
  const phone = usePhoneWidth();
  // 表に渡す列は同じ組を使い回す（行の memo が効く：1 つ開け閉めしたとき、替わる行だけ描き直す）
  const tableColumns = useMemo(
    () => (treeData && phone ? titleFirst(columns.visible) : columns.visible),
    [treeData, phone, columns.visible],
  );
  if (first)
    return (
      <div className="k-list-body" data-first>
        <ListEmpty name={viewer.name} canCreate={viewer.canCreate} onCreate={onCreate} />
        <FirstSide setup={setup} />
      </div>
    );
  if (mine && list.state !== "ok")
    return (
      <div className="k-list-body">
        {list.state === "loading" ? <Loading shape="table" /> : <ListFail list={list} onRetry={data.reload} />}
      </div>
    );
  // 一覧・グループの一覧は、読み込み中・失敗の間も言葉の欄を出したまま（打った字を残す・K252-UI-021）
  const content =
    list.state === "loading" ? (
      <Loading shape="table" />
    ) : list.state === "error" ? (
      <ListFail list={list} onRetry={data.reload} />
    ) : (
      <div className="k-list-panel">
        {mine ? (
          <F7.MineChipsSlot
            columns={columns}
            name={viewer.name}
            extra={extra}
            onExtra={onExtra}
            counts={counts}
            rows={list.rows}
          >
            <MineFilter columns={columns} name={viewer.name} />
          </F7.MineChipsSlot>
        ) : (
          <>
            {treeData?.capped ? (
              // 上限で止めた一言：表の箱の中の帯（下絵 tickets-list-tree の capnote）
              <p className="k-list-tree-note" role="status">
                <Info aria-hidden="true" />
                {LIST_CAP_NOTE}
              </p>
            ) : null}
            {data.reloadError ? <ReloadNote error={data.reloadError} onRetry={data.reload} /> : null}
            <ListTools
              columns={columns}
              extra={extra}
              onExtra={onExtra}
              group={group}
              onGroup={onGroup}
              {...(treeData
                ? {
                    tree: {
                      count: countTextOf(treeView.tree, treeData.capped),
                      hasParents: treeView.tree.parents.length > 0,
                      anyOpen: treeView.anyOpen,
                      onAll: treeView.setAll,
                    },
                  }
                : {})}
            />
          </>
        )}
        <ListTable
          rows={list.rows}
          columns={tableColumns}
          {...(treeData ? { tree: treeView } : {})}
          sections={mine}
          selectable={!mine}
          onOpen={side.onOpen}
          openId={openId}
          stale={data.reloading}
          hasMore={list.next !== null && !data.reloading}
          loadingMore={data.loadingMore}
          moreError={data.moreError}
          onMore={data.loadMore}
        />
        {list.rows.length === 0 ? (
          <p className="k-list-none">
            {mine && !filtered ? "自分に関わるチケットはありません" : "条件に合うチケットはありません"}
          </p>
        ) : null}
      </div>
    );
  return (
    <div className="k-list-body">
      <section className="k-list-main" aria-labelledby="tickets-title">
        {mine ? (
          <F7.NumberCardsSlot extra={extra} onExtra={onExtra} counts={counts}>
            <MineCards />
          </F7.NumberCardsSlot>
        ) : (
          <ListSearch onQuery={onQuery} extra={extra} onExtra={onExtra} />
        )}
        {content}
      </section>
      {mine ? <MainSide name={viewer.name} approvals={approvals} /> : null}
    </div>
  );
}

/** 行を押したら、どの幅でも移らずに窓を開く（修飾キーつきは list-table.tsx の openClick が移す） */
function useSide(peek: Peek): SideState {
  const { open } = peek;
  const onOpen = useCallback<OpenRow>(
    (row) => {
      open({ id: row.id, number: row.number, title: row.title });
      return true;
    },
    [open],
  );
  return { openNumber: peek.number, onOpen };
}

export interface TicketListPageProps {
  view: ListView;
  /** グループの一覧（?scope=<id>）。無ければ null */
  scope?: string | null;
  /** 窓に開く番号（?open=<番号>）。型は残すが受けない（窓は usePeek が URL を直に読む・K-1411） */
  open?: string | null;
  /** 作る面を開く（外枠の作るボタンと空の箱の主ボタン） */
  onCreate: () => void;
}

export function TicketListPage({ view, scope = null, onCreate }: TicketListPageProps) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const here = `${window.location.pathname}${window.location.search}`;
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(here)}`);
    else setReady(true);
  }, [view, scope]);
  const group = useScope(scope, ready);
  // 概要・カレンダー・ガント（tickets-page.tsx が区画の本物の見え方だけを通す）はグループがあっても残す。それ以外でグループがあれば一覧
  const listView: ListView = isViewTab(view) ? view : scope !== null ? "all" : view;
  // 言葉は今の見え方・グループのときだけ効く（替えたら空から）
  const place = `${listView}|${scope ?? ""}`;
  const [query, setQuery] = useState({ place, q: "" });
  const q = query.place === place ? query.q : "";
  const onQuery = useCallback((next: string) => setQuery({ place, q: next }), [place]);
  const scopeId = group.state === "ok" ? group.row.id : null;
  // 口に渡すグループ：外枠の答えを待つ間は URL の id（形は useScope が確かめた）。答えの行と同じ id なので、答えの後に読み直さない
  const waiting = group.state === "pending";
  const readScopeId = waiting ? scope : scopeId;
  // カレンダー・ガントに渡す、待つ間の形（既定の棒だけ）。待っていなければ渡さない
  const held = waiting
    ? {
        waiting: (
          <div className="k-list-body">
            <Loading />
          </div>
        ),
      }
    : {};
  const [extra, setExtra] = useUrlExtra(FILTER_KEYS);
  // 概要・カレンダー・ガントのときは一覧の口を読まない（その区画が自分の口を読む）
  //   見えないグループ・外枠の口の失敗と分かったら読まない（走っている読みは止める）
  const enabled = ready && !isViewTab(listView) && (group.state === "none" || group.state === "ok" || waiting);
  // 追加項目の絞り込み（cf）はマスタと照らしてから送る（一覧だけ。自分に関わるものは帯が無く、届いた cf のまま送る）
  const cf = useCfReady(extra, enabled && listView === "all");
  // 表示設定の「まとめる」（親子が既定・このブラウザに覚える）。木にするのは一覧・グループの一覧だけ（use-ticket-list が view=all で見る）
  const grouping = useListGroup();
  const data = useTicketList(listView, enabled && cf.ready, {
    q,
    scopeId: readScopeId,
    extra: cf.extra,
    tree: grouping.group === "family",
  });
  const treeKey = `${place}|${q}|${JSON.stringify(Object.entries(extra).sort())}`;
  const peek = usePeek();
  const side = useSide(peek);
  const viewReload = useViewReload(listView, data);
  // いまの場所：グループは「営業 › <見え方の名前>」（キャンバス List）、ほかは「チケット › <見え方の名前>」
  const crumbs =
    group.state === "ok"
      ? [
          { label: group.row.name, href: `/tickets?scope=${encodeURIComponent(group.row.id)}` },
          { label: VIEW_LABEL[listView] },
        ]
      : [{ label: "チケット", href: "/tickets" }, { label: VIEW_LABEL[listView] }];
  return (
    <ShellFrame screen="tickets" crumbs={crumbs} onCreate={onCreate}>
      <div className="k-root k-list-page">
        <ListHead view={listView} scope={group} extra={extra} />
        {!ready ? null : group.state === "bad" ? (
          <div className="k-list-body">
            <ErrorState code={PAGE_ERROR.notFound} acts={["/tickets?view=all"]} />
          </div>
        ) : group.state === "error" ? (
          <div className="k-list-body">
            <ErrorState code={group.code} acts={[group.retry]} />
          </div>
        ) : listView === "overview" ? (
          // 概要は待つ間も同じ部品を置く（口を始める・答えの後に部品を作り直さない）。待つ間の見え方は既定の棒だけ
          <F7.OverviewSlot scopeId={readScopeId} waiting={waiting} />
        ) : listView === "calendar" ? (
          <F7.CalendarSlot scopeId={readScopeId} onOpen={peek.open} {...held} />
        ) : listView === "gantt" ? (
          <F7.GanttSlot scopeId={readScopeId} onOpen={peek.open} {...held} />
        ) : waiting ? (
          // 一覧はグループの答えを待つ間も言葉の欄と表の形の棒（R13）
          <div className="k-list-body">
            <section className="k-list-main" aria-labelledby="tickets-title">
              <ListSearch onQuery={onQuery} extra={extra} onExtra={setExtra} />
              <Loading shape="table" />
            </section>
          </div>
        ) : (
          <ListBody
            view={listView}
            scoped={scope !== null}
            data={data}
            side={side}
            onCreate={onCreate}
            onQuery={onQuery}
            extra={extra}
            onExtra={setExtra}
            counts={data.counts}
            group={grouping.group}
            onGroup={grouping.setGroup}
            treeKey={treeKey}
          />
        )}
      </div>
      <TicketPeekHost peek={peek} {...(viewReload ? { reload: viewReload } : {})} />
    </ShellFrame>
  );
}
