"use client";
// チケットの詳細（K-60 では読むだけ・道 /tickets/[id]）。K-226 でキャンバス TicketDetail の形にした：
//   K-1454 で Notion の頁の作法に組み直した（answer=995d11b3a16a）：左の列 section.k-nsplit-main ＞ article.k-nticket に
//   上の行（DetailTop：番号・コピー・作成・操作）→ 題名（h1.k-ntitle）→ 属性の並び（detail-props.tsx）→ 帯 → 本文 → 確認項目 → 結果の場所 →
//   ゲストに見せる → 実行の記録 → 子チケット・つながりのカード（LinksEntry）。番号の行と題名は、中身を送っても上に残る（detail-pin.tsx・K-1880）。本文と結果の場所は detail-body.tsx。操作の入口は detail-entry-slots.tsx。
//   右にやり取りと AI のパネル（幅 380・detail-panel.tsx）。1023 以下はパネルを本文の下に回す。
//   「確認項目を足す」の合図（kaname:f4:open-spec-add・K-573 が出す）は詳細の一番上で聞き、足す小窓を開くだけ（タブは替えない）。
//   帯（承認と実行 K-162・AI に任せる K-62・渡し・保留）は属性の並びの下・本文の上。帯の中身は K-227（承認待ち）・K-228。
//   本文は文字として出す（HTML やスクリプトを動かさない）。戻る道は外枠の上の帯のいまの場所（チケット › 番号・K-138）
//   layout="side"（K-252・窓 K-1411）：一覧から開く窓の中の詳細。1 列で、上の行の操作・右のパネル・パネルを開く／閉じるを描かず、題名は h2。
//     やり取りは本文の下の区画（F6.TalkSection）で、詳細と同時に先読みする（F6.usePrefetchTalk）。
//     ログインの確かめと入り直しは一覧の画面が持つ（ここでは移らない）。エラーの見出しも h2（頁の h1 は一覧の 1 つ）
//     窓（K-1411・K-1415）の中では、窓の頭の置き場（moreAt）へ詳細の頁と同じ「…」（F7.MoreMenuSlot）を createPortal で差し込む。
//     読み中・失敗・見つからない間は押せない「…」。中身の側に 2 つ目の「…」は出さない
//   差し込み口（K-380）：段 7（features/F6/detail-slots.tsx）と段 9（features/F8/handover/detail-slots.tsx）が後から中身を足す所。
//     今はどれも中身をそのまま返すか何も出さない。題名の下の帯の順は detail-slots.ts の BAND_ORDER 1 か所（承認・実行 → 渡し → 保留）
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PanelRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { rowsChanged } from "@/lib/api/master-keys";
import { usePeekActions } from "../ticket-peek/peek-actions";
import { isUuid } from "@kaname/contracts";
import { ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { getToken } from "@/lib/api/client";
import { fetchLatest } from "@/lib/api/fetch-latest";
import { me } from "@/lib/auth/ext";
import { ApproveBand, canCompleteNow, readTicket, ticketKey } from "@/features/F5/approve-complete/band";
import { DelegateBand } from "@/features/F5/delegate/delegate-band";
import { ACTIVE, useRuns } from "@/features/F5/delegate/use-run";
import "@/features/F5/delegate/delegate.css";
import * as F6 from "@/features/F6/detail-slots";
import * as F8 from "@/features/F8/handover/detail-slots";
import * as F7 from "@/features/F7/detail-slots";
import { SpecsItem } from "@/features/F4/specs/specs-item";
import { useOpenAddSignal } from "@/features/F4/specs/use-open-add-signal";
import { RunLatest } from "@/features/F5/delegate/run-log";
import { GuestShareSection } from "@/features/F11/share/share-section";
import { BodyBlock, ResultBlocks } from "./detail-body";
import { watchRun, type RunSeen } from "./run-watch";
import { CompleteActSlot, DelegateActSlot, LinksEntry, type ActsProps } from "./detail-entry-slots";
import type { Detail } from "./detail-types";
import { DetailTop, InertButton, StagePill, TopActs } from "./detail-head";
import { DetailPanel } from "./detail-panel";
import { DetailPin } from "./detail-pin";
import { DetailProps } from "./detail-props";
import { DetailSkeleton } from "./detail-skeleton";
import { bandYieldTo, useBandOrder, type SlotDetail, type SlotTicket } from "./detail-slots";
import { SCOPES_KEY, readScopes, type ScopeRow } from "./ticket-shell";
import { TitleEdit } from "./title-edit";
import { ShellFrame } from "./shell-host";
import { usePanelTab } from "@/features/F6/scope";
import { useTicketPriorities } from "@/features/F9/settings/use-priorities";
import type { PriorityChoice } from "@/features/F4/items/field-values";
import {
  OPEN_AI_TAB_EVENT,
  TicketBandCopyProvider,
  wantComposerFocus,
  takeComposerFocus,
  type OpenAiTabDetail,
} from "@/features/F5/more/fills/talk";
import { TicketMobileBar } from "@/features/F5/room/ticket-talk";
import "./ticket-detail.css";

/** 外枠と同じ問い合わせ（同じ鍵・1 画面で 1 回・読み直さない）。外枠が読んでいれば口を 2 回呼ばない（G-16） */
const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

/** キャンバスどおりの新しい外枠に載せる（D-143.1）。上の帯のいまの場所は チケット › 番号（番号は読めてから） */
export function TicketDetail({ id }: { id: string }) {
  const [number, setNumber] = useState<string | null>(null);
  return (
    <ShellFrame
      screen="tickets"
      crumbs={[{ label: "チケット", href: "/tickets" }, ...(number ? [{ label: number }] : [])]}
    >
      <DetailBody id={id} onNumber={setNumber} />
    </ShellFrame>
  );
}

export type DetailLayout = "page" | "side";

/** 窓の中の詳細（K-252・K-1411）。外枠は一覧の画面のもの。moreAt は窓の頭の「…」の置き場（K-1415・無ければ差し込まない） */
export function TicketDetailSide({ id, moreAt = null }: { id: string; moreAt?: HTMLElement | null }) {
  return <DetailBody id={id} layout="side" moreAt={moreAt} />;
}

/** 窓の頭の「…」（K-1415）。ticket が無い間（読み中・失敗・見つからない）は押せない形、読めたら詳細の頁と同じ差し込み口 */
function PeekMore({ at, ticket }: { at: HTMLElement | null; ticket?: SlotTicket }) {
  if (!at) return null;
  return createPortal(
    <F7.MoreMenuSlot {...(ticket ? { ticket } : {})}>
      <InertButton label="ほかの操作" className="k-detail-more">
        …
      </InertButton>
    </F7.MoreMenuSlot>,
    at,
  );
}

function DetailBody({
  id,
  onNumber,
  layout = "page",
  moreAt = null,
}: {
  id: string;
  onNumber?: (n: string) => void;
  layout?: DetailLayout;
  moreAt?: HTMLElement | null;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const here = `/tickets/${id}`;
  const signedIn = typeof window !== "undefined" && Boolean(getToken());
  // 見ている人の名前（AI と話す・AI のタブ）とグループ（パネルの分類）。外枠と同じ鍵で分け合う
  const who = useQuery({ queryKey: ["me"], queryFn: me, enabled: signedIn, ...ONCE });
  const scopes = useQuery({ queryKey: SCOPES_KEY, queryFn: () => readScopes("tickets"), enabled: signedIn, ...ONCE });
  // 優先度のマスタ（属性の並びの優先度の顔・K-1427）も詳細と同時に読み始める（答えの後に口を作らない・K235-UI-003）
  const priorities = useTicketPriorities("tickets");
  // 実行の一覧は道の id で引けるので、詳細の答えを待たずに詳細と同時に読む（段を 1 にする・K-235）
  const runs = useRuns(id, signedIn && isUuid(id));
  // 段 7 の口を詳細と同時に先読みする差し込み口（この葉では何もしない・K-392）。一覧の右の詳細はパネルを描かないので読まない
  F6.usePrefetchDetail(id, signedIn && isUuid(id) && layout === "page");
  // 窓は本文の下にやり取りを出すので、やり取りだけを詳細と同時に先読みする（K-1454・直列にしない）
  F6.usePrefetchTalk(id, signedIn && isUuid(id) && layout === "side");
  const qc = useQueryClient();
  // 詳細は帯の読み直しと同じ問い合わせの器（同じ口を 2 回呼ばない・同時に 2 回読んでも口は 1 回・K-235）
  //   答えは「前に出していた中身から変わったか」（最初の読み・同じ中身・失敗は false）。下の見え方へ伝えるかどうかに使う
  const shown = useRef<{ id: string; text: string } | null>(null);
  const differs = useCallback(
    (detail: Detail): boolean => {
      const was = shown.current;
      const text = JSON.stringify(detail);
      shown.current = { id, text };
      return was !== null && was.id === id && was.text !== text;
    },
    [id],
  );
  const load = useCallback(
    (): Promise<boolean> =>
      fetchLatest(qc, { queryKey: ticketKey(id), queryFn: () => readTicket<Detail>(id), retry: false }).then(
        (detail) => {
          setD(detail);
          onNumber?.(detail.ticket.number);
          return differs(detail);
        },
        (e: unknown) => {
          const r = (e as { result?: Parameters<typeof errorCodeOf>[0] }).result;
          setCode(r ? errorCodeOf(r) : PAGE_ERROR.loadFailed);
          return false;
        },
      ),
    [qc, id, onNumber, differs],
  );
  // 書いて中身が変わった時（欄を直した・操作した）は、この詳細だけでなく、行を覚えている見え方にも伝える（K-1903）：
  //   窓の中なら下の見え方（一覧・カレンダー・ガント）をその場で読み直し、ほかの見え方の覚えには古い印だけを付ける（次に開いた時に 1 回読む）。
  //   伝えるのは、読み直した中身が前に出していた中身と違う時だけ（開いただけ・同じ中身の読み直しでは、下の見え方の口を呼ばない・K1411-UI-017）
  const peek = usePeekActions();
  const viewReload = peek?.reload;
  const tellViews = useCallback(() => {
    void rowsChanged(qc);
    viewReload?.({ id });
  }, [viewReload, qc, id]);
  const reload = useCallback(async () => {
    if (await load()) tellViews();
  }, [load, tellViews]);
  const refresh = useCallback(async () => {
    await load();
  }, [load]);
  const onTicket = useCallback(
    (next: Detail) => {
      setD(next);
      if (differs(next)) tellViews();
    },
    [tellViews, differs],
  );
  useEffect(() => {
    if (!getToken()) {
      if (layout === "page") window.location.replace(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    // 入口と同じ正式な uuid の確かめ（版と variant の桁まで・D-129.42・K-144）。違えば口を呼ばずに「見つからない」。
    //   横の詳細（K-252）でも同じに確かめる（id の出どころに関わらず・K252-UI-019）
    if (!isUuid(id)) {
      setCode(PAGE_ERROR.notFound);
      return;
    }
    void load();
  }, [here, id, load, layout]);
  if (code)
    return (
      <>
        <PeekMore at={moreAt} />
        <ErrorState
          code={code}
          heading={layout === "side" ? 2 : 1}
          acts={
            layout === "side"
              ? []
              : code === PAGE_ERROR.sessionExpired
                ? [`/login?next=${encodeURIComponent(here)}`]
                : ["/tickets"]
          }
        />
      </>
    );
  if (!d)
    return (
      <>
        <PeekMore at={moreAt} />
        {layout === "side" ? <Loading place="detail" /> : <DetailSkeleton />}
      </>
    );
  // 名前は読めてから AI と話す・AI のタブを出す（読み中・失敗の間も本文は出す・K138-SH-021）
  const name = who.isSuccess ? (who.data.display_name ?? "") : "";
  return (
    <DetailView
      id={id}
      d={d}
      runs={runs}
      layout={layout}
      me={name}
      scopes={scopes.isSuccess ? scopes.data.rows : null}
      priorities={priorities.isSuccess ? (priorities.data ?? null) : null}
      scopesPending={scopes.isPending}
      reload={reload}
      refresh={refresh}
      onTicket={onTicket}
      moreAt={moreAt}
    />
  );
}

function DetailView({
  id,
  d,
  runs,
  layout,
  me: myName,
  scopes,
  scopesPending,
  priorities,
  reload,
  refresh,
  onTicket,
  moreAt,
}: {
  id: string;
  d: Detail;
  runs: ReturnType<typeof useRuns>;
  layout: DetailLayout;
  me: string;
  /** グループ（外枠と同じ問い合わせ）。読めるまでと読めないときは null */
  scopes: ScopeRow[] | null;
  /** グループの答え（失敗も含む）がまだ届いていない。届くまでグループの行の場所を空で取っておく（届いて本文が動かない） */
  scopesPending: boolean;
  /** 会社の優先度の段（属性の並びの優先度の顔・読めていなければ null・K-1427） */
  priorities: readonly PriorityChoice[] | null;
  /** 書いた後の読み直し（下の見え方にも伝える） */
  reload: () => Promise<void>;
  /** 書いていない時の読み直し（この詳細だけ。下の見え方は読み直さない・K1411-UI-017） */
  refresh: () => Promise<void>;
  onTicket: (d: Detail) => void;
  /** 窓の頭の「…」の置き場（窓の中の横の形だけ） */
  moreAt: HTMLElement | null;
}) {
  const [panelOpen, setPanelOpen] = useState(true);
  const openPanel = useCallback(() => setPanelOpen(true), []);
  // パネルを閉じたら「パネルを開く」へ、開いたら「パネルを閉じる」へキーボードの場所を移す（押したボタンが消えて場所を失わない）
  const reopenRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (panelOpen ? closeRef : reopenRef).current?.focus();
  }, [panelOpen]);
  const togglePanel = (open: boolean) => {
    moveFocus.current = true;
    setPanelOpen(open);
  };
  // 動いていた実行が終わった・止まった、または前に見た実行と違う実行が終わった形で初めて見えたら、チケットの詳細
  //   （段・can.delegate・成果物の区画）も読み直す（K62-UI-029・030・G-12・K-1377）。決めは run-watch.ts の watchRun。
  //   見るのは実行の様子が分かった時か今の実行が見えている時だけ（一覧に出る前の実行を待っている間を「実行が無い」と数えない）。
  //   runId は実行の id（引数の id はチケットの id で、依存に入れると id だけが替わる形で見張りが走らない）
  const runId = runs.current?.id ?? null;
  const status = runs.current?.status ?? null;
  const watched = runs.known || runs.current !== null;
  const prevRun = useRef<RunSeen | null>(null);
  useEffect(() => {
    if (!watched) return;
    const r = watchRun(prevRun.current, { id: runId, status }, (s) => ACTIVE.has(s));
    prevRun.current = r.next;
    if (r.reload) void refresh();
  }, [watched, runId, status, refresh]);
  const t = d.ticket;
  // 確認項目を足す小窓（合図で開く・閉じたら降ろす・K571-UI-028）
  const [addOpen, setAddOpen] = useState(false);
  const openAdd = useCallback(() => setAddOpen(true), []);
  const changed = async () => {
    await Promise.all([reload(), runs.reload()]);
  };
  const side = layout === "side";
  const titleId = side ? "ticket-side-title" : "ticket-title";
  const bands = useBandOrder();
  const st: SlotTicket = {
    id,
    layout,
    me: myName,
    detail: d as unknown as SlotDetail,
    bands: bands.shown,
    reload,
  };
  const actsProps: ActsProps = {
    ticketId: id,
    ticket: d,
    run: runs.current,
    runKnown: runs.known,
    onTicket,
    onChanged: changed,
    onRun: runs.follow,
  };
  const bandProps = { id, d, runs, st, bands, onTicket, onChanged: changed };
  // 題名はその場で直す（K-1458・書けるのは can.actual が真の人）。頁は h1・窓は h2
  const canWrite = (d.can as { actual?: boolean } | null | undefined)?.actual === true;
  const title = (
    <TitleEdit
      ticketId={id}
      title={t.title}
      canEdit={canWrite}
      reload={reload}
      level={side ? 2 : 1}
      id={titleId}
      {...(side ? { className: "k-list-detail-title" } : {})}
    />
  );
  return (
    <F6.DetailScope ticket={st}>
      <F8.DetailScope ticket={st}>
        <SpecAddSignal id={id} onOpen={openAdd} />
        <TicketBandCopyProvider value={side ? null : <DetailBandSet {...bandProps} live={false} />}>
          <AiTabFrame side={side} ticketId={id} number={t.number} title={t.title} openPanel={openPanel}>
            <section className={side ? "k-root" : "k-root k-nsplit-main k-fixed-scroll"} aria-labelledby={titleId}>
              <article className="k-nticket">
                <DetailPin facts={{ stage: d.stage, assignee: d.assignee?.display_name ?? null, due: t.due_on }}>
                  <DetailTop
                    number={t.number}
                    createdAt={t.created_at}
                    {...(side
                      ? {}
                      : {
                          acts: (
                            <TopActs
                              slot={st}
                              acts={
                                <>
                                  <DelegateActSlot {...actsProps} />
                                  <CompleteActSlot {...actsProps} />
                                </>
                              }
                            />
                          ),
                        })}
                  />
                  {title}
                </DetailPin>
                <F6.TitleSlot ticket={st} />
                <DetailProps
                  ticketId={id}
                  ticket={t}
                  stageSlot={
                    <F6.StageSlot ticket={st}>
                      <StagePill stage={d.stage} />
                    </F6.StageSlot>
                  }
                  assignee={d.assignee?.display_name ?? null}
                  priorities={priorities}
                  approver={d.approval?.approver_name ?? null}
                  scopes={scopes}
                  scopesPending={scopesPending}
                  fields={d.fields ?? []}
                  onReload={() => void reload()}
                  slot={st}
                />
                <div className="k-detail-bands" ref={bands.ref} data-shown={[...bands.shown].join(" ") || undefined}>
                  <DetailBandSet {...bandProps} live />
                </div>
                <BodyBlock detail={d} st={st} />
                <section className="k-detail-specs" aria-labelledby={`${titleId}-specs`}>
                  <h2 id={`${titleId}-specs`}>確認項目</h2>
                  <SpecsItem
                    mode="detail"
                    ticketId={id}
                    count={d.spec_count ?? 0}
                    addOpen={addOpen}
                    onAddOpenChange={setAddOpen}
                  />
                </section>
                <ResultBlocks results={d.results} st={st} />
                {side ? (
                  <F6.TalkSection ticket={st} />
                ) : (
                  <>
                    {/* 「ゲストに見せる」の区画（F11・K-905）と実行の記録（最新・K-62）：頁だけ（窓は今と同じく出さない） */}
                    <GuestShareSection ticket={st} />
                    <RunLatest runs={runs.runs} />
                  </>
                )}
                <LinksEntry ticket={st} />
              </article>
            </section>
            {side || panelOpen ? null : (
              <button
                type="button"
                className="k-detail-reopen"
                aria-label="パネルを開く"
                title="パネルを開く"
                ref={reopenRef}
                onClick={() => togglePanel(true)}
              >
                <PanelRight size={16} aria-hidden="true" />
              </button>
            )}
            {side ? null : (
              <DetailPanel
                me={myName}
                hidden={!panelOpen}
                closeRef={closeRef}
                onClose={() => togglePanel(false)}
                slot={st}
              />
            )}
            {side ? <PeekMore at={moreAt} ticket={st} /> : null}
          </AiTabFrame>
        </TicketBandCopyProvider>
      </F8.DetailScope>
    </F6.DetailScope>
  );
}

/** 「確認項目を足す」の合図を詳細の一番上で聞く（K-573 が出す・K571-UI-028）。足す小窓を開くだけ（タブは替えない・K-1454）。口は呼ばない */
function SpecAddSignal({ id, onOpen }: { id: string; onOpen: () => void }) {
  useOpenAddSignal(id, onOpen);
  return null;
}

// 題名の下の帯（順は BAND_ORDER・ApproveBand → DelegateBand → 渡し → 保留）。live=false はスマホの AI の画面の写し（.k-room-mband・K-764）：
//   同じ答え・同じ鍵の問い合わせを使い新しい口は呼ばない。出す・出さないの数え（onWant）は本文の側の帯だけが持つ
function DetailBandSet({
  id,
  d,
  runs,
  st,
  bands,
  onTicket,
  onChanged: changed,
  live,
}: {
  id: string;
  d: Detail;
  runs: ReturnType<typeof useRuns>;
  st: SlotTicket;
  bands: ReturnType<typeof useBandOrder>;
  onTicket: (d: Detail) => void;
  onChanged: () => Promise<void>;
  live: boolean;
}) {
  return (
    <>
      <ApproveBand
        ticketId={id}
        ticket={d}
        run={runs.current}
        runKnown={runs.known}
        onTicket={onTicket}
        onChanged={changed}
      />
      <DelegateBand
        ticket={{
          id,
          stageKey: d.stage?.key ?? null,
          canDelegate: d.can?.delegate === true,
          canDecide: d.approval?.can_decide === true,
          approvalId: d.approval?.id ?? null,
          hasAssignee: d.assignee !== null,
          // 主ボタンは 1 つ：承認と実行の帯が「完了にする」を出している間だけ「AI に任せる」を outlined に（同じ判定を使う・D31）
          completeShown: canCompleteNow(d, runs.current, runs.known),
        }}
        run={runs.current}
        onRun={runs.follow}
        onChanged={changed}
        slot={st}
      />
      <F8.HandoverBandSlot
        ticket={st}
        yieldTo={bandYieldTo("handover", bands.shown)}
        onWant={live ? bands.want("handover") : noWant}
      />
      <F6.HoldBandSlot
        ticket={st}
        yieldTo={bandYieldTo("hold", bands.shown)}
        onWant={live ? bands.want("hold") : noWant}
      />
    </>
  );
}

const noWant = (): void => undefined;

// ---------------------------------------------------------------- 右のパネルの「〈名〉のAI」（K-764）
//   ① 道の ?ai=1 で開いたら一度だけ AI のタブに（道は書き換えない）② 帯の合図 OPEN_AI_TAB_EVENT でパネルを開き AI のタブにして書く欄へ焦点
//   ③ AI のタブの間は .k-detail に data-mtab="ai"（767 以下は本文を出さず全画面の別画面・room.css）。頭の帯は .k-detail の直下の先頭。
//   横の詳細（side）には右のパネルが無いので合図を受けない（帯のボタンが ?ai=1 で詳細を開く）
const COMPOSER = '[role="region"][aria-label="AI と話す"] textarea';

function AiTabFrame({
  side,
  ticketId,
  number,
  title,
  openPanel,
  children,
}: {
  side: boolean;
  ticketId: string;
  number: string;
  title: string;
  openPanel: () => void;
  children: ReactNode;
}) {
  const scope = usePanelTab();
  const setTab = scope?.setTab;
  const fromUrl = useRef(false);
  useEffect(() => {
    if (side || fromUrl.current || !setTab) return;
    fromUrl.current = true;
    if (new URLSearchParams(window.location.search).get("ai") === "1") setTab("ai");
  }, [side, setTab]);
  useEffect(() => {
    if (side || !setTab) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<OpenAiTabDetail>).detail;
      if (d?.ticketId !== ticketId) return;
      e.preventDefault();
      openPanel();
      setTab("ai");
      wantComposerFocus();
      // すでに AI のタブが描かれていれば、その書く欄へ（まだなら中身が描かれたときに置く）
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLTextAreaElement>(COMPOSER);
        if (el && takeComposerFocus()) el.focus();
      });
    };
    window.addEventListener(OPEN_AI_TAB_EVENT, on);
    return () => window.removeEventListener(OPEN_AI_TAB_EVENT, on);
  }, [side, setTab, ticketId, openPanel]);
  const ai = !side && scope?.tab === "ai";
  return (
    <div
      className={side ? "k-detail k-detail-side" : "k-detail k-fixed k-fixed-scroll"}
      {...(ai ? { "data-mtab": "ai" } : {})}
    >
      {ai ? <TicketMobileBar ticket={number} title={title} onBack={() => setTab?.("talk")} /> : null}
      {children}
    </div>
  );
}
