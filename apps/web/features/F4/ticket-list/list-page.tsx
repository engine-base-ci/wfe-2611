"use client";
// チケットの一覧の画面（K-251・画面 tickets・道 /tickets）。キャンバス OnHome（はじめて・0 件）と Main（自分に関わるもの）。
//   外枠（TicketShell・K-138）の中に、見出しの帯（h1「チケット」と補足「すべてのグループ」・見え方のタブ）と本文の行。
//   帯とタブは一覧を読む前に描く。読み込み中の文は 3 秒より長いときだけ（D-144.8）。読めなかったら正本のエラーの 1 件（D-142.2）。
//   0 件で読めたら、あいさつと空の箱・右の列にはじめにやること。チケットが在れば、自分に関わるものの部品（数の札・絞り）と表・右の列。
//   帯に作るボタンは置かない（作る入口は外枠と空の箱・主は 1 つ）。
// K-252（キャンバス List）：一覧（?view=all）とグループの一覧（?scope=<id>）に検索条件の箱と表の上の道具・行の頭の選ぶ印。
//   グループの一覧は帯の h1 がグループの名前と「（頭字）」・口に scope_id と view=all。見えない・無い・uuid でないグループは h1「チケット」と「見つかりませんでした」。
//   行を押すと、幅 1024 以上は移らずに右に詳細を開き（URL に open=<番号> を足す・push）、1023 以下は /tickets/<id> へ移る（D-128.165）。
//   1024〜1279 で開いている間は、列を選んだ列のうち 種別・番号・題名・状態・担当者 にし、左のメニューを 56 に畳む（D-128.14）。
//   自分に関わるものの右の列は、詳細を開いている間は出さない
// K-600（段 8 の差し込み口）：概要・カレンダー・ガントの本体・数の札・絞りの行を F7 の差し込み口で包む（入れた時点では今のまま）。
//   URL の絞りの組（K-472・K-473 の欄の名前と sort）を extra として一覧の口にそのまま足し、答えの meta.counts を札に渡す。
//   概要・カレンダー・ガントのときは一覧の口を読まない。グループを選んでも、その見え方（区画が本物のとき）を残す
// K-1415：窓（K-1411 の TicketPeekHost）に今の見え方の読み直しを渡す（窓から消した後・元に戻した後に呼ぶ・D-128.187・answer=7089daddfb52）。
//   一覧の見え方は一覧の読み直し、カレンダー・ガントはその区画の問い合わせ（鍵の頭 f7-calendar・f7-gantt）を読み直す。区画の部品は触らない
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isUuid } from "@kaname/contracts";
import { ErrorState, Loading, SkelBar } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import * as F7 from "@/features/F7/list-slots";
import { getToken } from "@/lib/api/client";
import { me } from "@/lib/auth/ext";
import { SCOPES_KEY, readScopes, scopeTone, type ScopeRow } from "../create-ticket/ticket-shell";
import { ShellFrame } from "../create-ticket/shell-host";
import { TicketPeekHost } from "../ticket-peek/peek-host";
import { usePeek } from "../ticket-peek/use-peek";
import { ListDetailSide } from "./list-detail-side";
import { ListEmpty } from "./list-empty";
import { useColumns, type ColumnKey } from "./list-columns";
import { ListSearch, ListTools } from "./list-filter";
import { MineCards, MineFilter } from "./list-mine-parts";
import { FirstSide, MainSide } from "./list-side";
import { ListTable, type OpenRow } from "./list-table";
import { ListViews } from "./list-views";
import {
  useApprovals,
  useOpenLookup,
  useSetupTasks,
  useTicketList,
  type Counts,
  type ListExtra,
  type ListView,
  type OpenLookup,
  type TicketList,
} from "./use-ticket-list";
import "./ticket-list.css";

const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
/** 横に開いた間に残す列（D-128.14）。並びは 9 列と同じ */
const SIDE_COLUMNS = new Set<ColumnKey>(["kind", "number", "title", "stage", "assignee"]);

/** 一覧の口にそのまま足す URL の欄（K-472・K-473 の欄の表の名前と sort）。画面の鍵（view・scope・open・new）は入れない */
const EXTRA_KEYS = [
  "assignee_id",
  "stage_id",
  "kind_id",
  "client_id",
  "done",
  "due_from",
  "due_to",
  "start_from",
  "start_to",
  "overdue",
  "fire",
  "parent",
  "sort",
  "fields",
  "due",
  "delegated",
  "approving",
] as const;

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

/** URL の問い合わせから絞りの組を読む（値は文字のまま・画面で確かめて捨てない）。替えるときは URL を replaceState で替える */
function useExtra(): [ListExtra, (next: ListExtra) => void] {
  const params = useSearchParams();
  const sig = EXTRA_KEYS.map((k) => `${k}=${params.get(k) ?? ""}`).join("&");
  const extra = useMemo<ListExtra>(() => {
    const now = new URLSearchParams(sig);
    return Object.fromEntries(EXTRA_KEYS.flatMap((k) => (now.get(k) ? [[k, now.get(k)!]] : [])));
  }, [sig]);
  const setExtra = useCallback((next: ListExtra) => {
    const u = new URL(window.location.href);
    for (const k of EXTRA_KEYS) u.searchParams.delete(k);
    for (const k of EXTRA_KEYS) if (next[k]) u.searchParams.set(k, next[k]);
    window.history.replaceState(null, "", `${u.pathname}${u.search}`);
  }, []);
  return [extra, setExtra];
}

/** カレンダー・ガントの区画の問い合わせの鍵の頭（use-calendar-data.ts・use-gantt-data.ts と同じ） */
const CALENDAR_KEY = ["f7-calendar"] as const;
const GANTT_KEY = ["f7-gantt"] as const;

/** 窓から消した後・元に戻した後に読み直す、今の見え方の読み（概要は持たない） */
function useViewReload(view: ListView, listReload: () => void): (() => void) | undefined {
  const qc = useQueryClient();
  return useMemo(() => {
    if (view === "calendar") return () => void qc.invalidateQueries({ queryKey: CALENDAR_KEY });
    if (view === "gantt") return () => void qc.invalidateQueries({ queryKey: GANTT_KEY });
    if (view === "overview") return undefined;
    return listReload;
  }, [qc, view, listReload]);
}

/** 幅の段：narrow（1023 以下・移る）／mid（1024〜1279・横で列 5・メニュー 56）／wide（1280 以上） */
type Band = "narrow" | "mid" | "wide";
const SIDE_MIN = "(min-width: 1024px)";
const WIDE_MIN = "(min-width: 1280px)";
const bandNow = (): Band =>
  window.matchMedia(WIDE_MIN).matches ? "wide" : window.matchMedia(SIDE_MIN).matches ? "mid" : "narrow";

function useBand(): Band | null {
  const [band, setBand] = useState<Band | null>(null);
  useEffect(() => {
    const on = () => setBand(bandNow());
    on();
    const qs = [window.matchMedia(SIDE_MIN), window.matchMedia(WIDE_MIN)];
    qs.forEach((q) => q.addEventListener("change", on));
    return () => qs.forEach((q) => q.removeEventListener("change", on));
  }, []);
  return band;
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

function ListHead({ view, scope }: { view: ListView; scope: ScopeState }) {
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
      <ListViews view={view} scope={group ? group.id : null} />
    </header>
  );
}

interface SideState {
  /** 右に開いている（幅 1024 以上で open が在る） */
  lookup: OpenLookup | null;
  /** 開いている行の id（分かっていれば） */
  openId: string | null;
  /** 1024〜1279 で開いている（列 5・メニュー 56） */
  squeezed: boolean;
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
}

function ListBody({ view, scoped, data, side, onCreate, onQuery, extra, onExtra, counts }: BodyProps) {
  const { list } = data;
  const mine = view === "mine" && !scoped;
  // 札や絞りの札で絞った 0 件は「条件に合う」の字（並びの sort は絞りに数えない・K478-UI-008）
  const filtered = Object.keys(extra).some((k) => k !== "sort");
  // はじめて（OnHome）は会社にチケットが 1 枚も無いときだけ。自分に関わるものが 0 件でも会社に在れば Main の形で表を空にする
  const first = list.state === "ok" && list.first;
  const viewer = useViewer(true);
  // 右の列の口（はじめにやること・承認待ち）は一覧の答えを待たずに最初に呼ぶ（段を 1 にする・K-235）。
  //   はじめにやることは、はじめて（0 件）のときだけ箱を出す。承認待ちは外枠の数と同じ問い合わせ（口は 1 本）
  const setup = useSetupTasks(true);
  // 右の列（承認待ちの行）は自分に関わるものだけ（一覧はキャンバス List に右の列が無い）
  const approvals = useApprovals(mine);
  const columns = useColumns();
  const shown = useMemo(
    () => (side.squeezed ? columns.visible.filter((k) => SIDE_COLUMNS.has(k)) : columns.visible),
    [columns.visible, side.squeezed],
  );
  const open = side.lookup !== null;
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
        {list.state === "loading" ? <Loading shape="table" /> : <ErrorState code={list.code} acts={[data.reload]} />}
      </div>
    );
  // 一覧・グループの一覧は、読み込み中・失敗の間も言葉の欄を出したまま（打った字を残す・K252-UI-021）
  const content =
    list.state === "loading" ? (
      <Loading shape="table" />
    ) : list.state === "error" ? (
      <ErrorState code={list.code} acts={[data.reload]} />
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
          <ListTools columns={columns} extra={extra} onExtra={onExtra} />
        )}
        <ListTable
          rows={list.rows}
          columns={shown}
          sections={mine}
          selectable={!mine}
          onOpen={side.onOpen}
          openId={side.openId}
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
    <div className="k-list-body" data-split={open || undefined}>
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
      {mine && !open ? <MainSide name={viewer.name} approvals={approvals} /> : null}
      {side.lookup ? <ListDetailSide open={side.lookup} /> : null}
    </div>
  );
}

/** 今の URL に open=<番号> を足して（替えて）積む。ほかの問い合わせ（view・scope）は残す */
function pushOpen(number: string): void {
  const u = new URL(window.location.href);
  u.searchParams.set("open", number);
  window.history.pushState(null, "", `${u.pathname}${u.search}`);
}

/** 行を押したとき・?open= を直に開いたときの右の詳細 */
function useSide(open: string | null, band: Band | null): SideState {
  const [known, setKnown] = useState<{ number: string; id: string } | null>(null);
  const lookup = useOpenLookup(band === null ? null : open, known);
  // 1023 以下で ?open= を直に開いたら、そのチケットの頁へ移す
  useEffect(() => {
    if (band === "narrow" && lookup?.state === "found")
      window.location.replace(`/tickets/${encodeURIComponent(lookup.id)}`);
  }, [band, lookup]);
  const onOpen = useCallback<OpenRow>((row) => {
    if (!window.matchMedia(SIDE_MIN).matches) return false;
    setKnown({ number: row.number, id: row.id });
    pushOpen(row.number);
    return true;
  }, []);
  const shown = band !== null && band !== "narrow" ? lookup : null;
  return {
    lookup: shown,
    openId: shown?.state === "found" ? shown.id : null,
    squeezed: shown !== null && band === "mid",
    onOpen,
  };
}

export interface TicketListPageProps {
  view: ListView;
  /** グループの一覧（?scope=<id>）。無ければ null */
  scope?: string | null;
  /** 右に開く詳細の番号（?open=<番号>）。無ければ null */
  open?: string | null;
  /** 作る面を開く（外枠の作るボタンと空の箱の主ボタン） */
  onCreate: () => void;
}

export function TicketListPage({ view, scope = null, open = null, onCreate }: TicketListPageProps) {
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
  const [extra, setExtra] = useExtra();
  // 概要・カレンダー・ガントのときは一覧の口を読まない（その区画が自分の口を読む）
  const enabled = ready && !isViewTab(listView) && (group.state === "none" || group.state === "ok");
  const data = useTicketList(listView, enabled, { q, scopeId, extra });
  const band = useBand();
  const side = useSide(open, band);
  const peek = usePeek();
  const viewReload = useViewReload(listView, data.reload);
  // いまの場所：グループは「営業 › <見え方の名前>」（キャンバス List）、ほかは「チケット › <見え方の名前>」
  const crumbs =
    group.state === "ok"
      ? [
          { label: group.row.name, href: `/tickets?scope=${encodeURIComponent(group.row.id)}` },
          { label: VIEW_LABEL[listView] },
        ]
      : [{ label: "チケット", href: "/tickets" }, { label: VIEW_LABEL[listView] }];
  return (
    <ShellFrame screen="tickets" crumbs={crumbs} onCreate={onCreate} railed={side.squeezed}>
      <div className="k-root k-list-page">
        <ListHead view={listView} scope={group} />
        {!ready ? null : group.state === "bad" ? (
          <div className="k-list-body">
            <ErrorState code={PAGE_ERROR.notFound} acts={["/tickets?view=all"]} />
          </div>
        ) : group.state === "error" ? (
          <div className="k-list-body">
            <ErrorState code={group.code} acts={[group.retry]} />
          </div>
        ) : group.state === "pending" ? (
          // 一覧はグループの答えを待つ間も言葉の欄と表の形の棒（R13）。見え方のタブ（概要・カレンダー・ガント）は答えの後に替わるので既定の棒だけ
          isViewTab(listView) ? (
            <div className="k-list-body">
              <Loading />
            </div>
          ) : (
            <div className="k-list-body">
              <section className="k-list-main" aria-labelledby="tickets-title">
                <ListSearch onQuery={onQuery} extra={extra} onExtra={setExtra} />
                <Loading shape="table" />
              </section>
            </div>
          )
        ) : listView === "overview" ? (
          <F7.OverviewSlot scopeId={scopeId} />
        ) : listView === "calendar" ? (
          <F7.CalendarSlot scopeId={scopeId} />
        ) : listView === "gantt" ? (
          <F7.GanttSlot scopeId={scopeId} />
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
          />
        )}
      </div>
      <TicketPeekHost peek={peek} {...(viewReload ? { reload: viewReload } : {})} />
    </ShellFrame>
  );
}
