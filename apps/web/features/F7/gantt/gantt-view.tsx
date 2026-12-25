"use client";
// ガントの画面（K-482・一覧の差し込み口 GanttSlot の中身）。棒の読み（use-gantt-data）・棒を動かす確かめ（use-move-bars）・
//   開始・期限が無いもの（nodate-panel・set-due-dialog）・保留の出し方（hold-hint・getTicket は行ごとに最初の 1 回だけ）をつなぐ。
//   スマホ（767 以下）は口を読まず、部品の案内だけ（GanttChart を空の行で出し、部品の CSS が案内だけを見せる）。
//   最初に開いたとき棒も期限なしも 0 件で、帯の欄も言葉も無ければ、チャートを出さず空の案内（絞っていればガントを出したまま）。
//   棒の口が落ちたら E-PAGE-007 と「もう一度」。
//   全部の形の上に、一覧と同じ検索条件の帯（FilterBand・K-1446）を置く。帯の欄は URL（useUrlExtra）、言葉はこの見え方の状態（URL に載せない）。
//   帯の欄と言葉は棒の読みと期限なしの読みの両方に付く（K-1448・D-128.195）
//   マイルストーンの旗（K-1496）：マイルストーンのマスタ（帯と同じ鍵）のうち期間の中の物を、棒の前（上）に期日の順で出す。帯の絞りでは消さない・読めなければ旗 0
//   行（K-1678）：最初は 50 行だけを読み、残りは表の下の「もっと見る」（一覧と同じ部品 ListMore）で続ける。順・段・外の親・棒の範囲は口の答え（tree・span）のまま。
//     閉じた親（closed）は続きを読んでも・読み直しても閉じたまま。閉じた親の子ばかりで見える行が増えなければ、増えるまで続けて読む（一覧と同じ決まり）
//   期間（K-1592・K-1678）：口の答えの period（まだ届いていない行も入れた、絞り込みに合う行の一番早い日〜一番遅い日）を gantt-period の periodOf に通す。
//     絞り込みの外の親とマイルストーンは広げない。横に送って見る。続きを読んでも横の期間と位置は動かない。
//     開いたとき・「今日」・帯を替えたときは今日を左から 1 目盛りの所へ（leftStartOf）。目盛りを替えたら左の端に見えていた日を保つ。「前へ」「次へ」は無い。
//   絞り込みの外の親（K-1592）：子の上に薄く出す（親→子→孫の段を保つ・押すと窓で開く・期間は動かせない）。
//   読みの数（K-1592 のレビューの直し）：言葉は打つのをやめて LIVE_QUERY_WAIT_MS たった字で読む（打つたびには読まない）。
//     棒を動かした・日を入れた後は、書いた日付をすぐ写し、手元の行数の分を読み直して 1 回で差し替える（data.again）
//   見えるグループかを確かめている間（waiting・K-1672）：棒・期限なしの口は始めるが、答えも失敗も出さず渡された形だけを描く。
//     本体（GanttChart・GanttInner）はその後に初めて載るので、横送りの位置は見える大きさで測る
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ErrorState, LIVE_QUERY_WAIT_MS, LoadingBody } from "@/components/k";
import { colorOf, type ColorRef } from "@/components/k/color-of";
import { BAND_KEYS } from "@/features/F4/ticket-list/band-params";
import { FilterBand, useUrlExtra } from "@/features/F4/ticket-list/filter-band";
import { ListMore } from "@/features/F4/ticket-list/list-more";
import { countTextOf, visibleOf, type TreeTotals } from "@/features/F4/ticket-list/list-tree";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import { usePhone } from "@/lib/use-phone";
import { call } from "@/lib/api/call";
import { jstToday } from "../due/due-dates";
import { ViewEmpty } from "../overview/view-empty";
import { useStageLegend } from "../saved/use-list-names";
import { useDebounced } from "../search/use-search";
import { useTicketMilestones } from "../../F9/settings/use-milestones";
import { GanttChart, type GanttMove, type GanttRow, type GanttScale } from "./gantt-chart";
import { HoldHint } from "./hold-hint";
import { MoveImpactDialog } from "./move-impact-dialog";
import { NoDatePanel, type NoDateRow } from "./nodate-panel";
import { SetDueDialog } from "./set-due-dialog";
import { leftStartOf, periodOf, type Range, type Row } from "./gantt-period";
import type { GanttItem, NewDates } from "./gantt-read";
import { useGanttData, useParentRow } from "./use-gantt-data";
import { NO_FOLLOW, daysBetween, useMoveBars, type MoveRow } from "./use-move-bars";

const FOLLOW_LABEL = "あとに続くものも動かす";
const HOLD_FAILED = "読み込めませんでした";
const WHERE = "ガント";

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const nameOf = (v: unknown): string => (v && typeof v === "object" ? str((v as Row)["name"]) : "");
const keyOf = (v: unknown): string => (v && typeof v === "object" ? str((v as Row)["key"]) : "");
/** 状態の色の鍵（口の color_key だけで決まる・K-1624） */
const colorIn = (v: unknown) => colorOf(v && typeof v === "object" ? (v as ColorRef) : null);
const ownerOf = (r: Row): string => {
  const a = r["assignee"];
  return a && typeof a === "object" ? str((a as Row)["display_name"]) : "";
};
const ownerIdOf = (r: Row): string => {
  const a = r["assignee"];
  return a && typeof a === "object" ? str((a as Row)["id"]) : "";
};
const localDate = (ymd: string): Date =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));

/** 期間の外へはみ出た棒を端で切る（全部が外なら、近い方の端の 1 日） */
function clipTo(from: string, to: string, range: Range) {
  const clipStart = from < range.from;
  const clipEnd = to > range.to;
  let start = clipStart ? range.from : from;
  let end = clipEnd ? range.to : to;
  if (start > end) {
    const edge = to < range.from ? range.from : range.to;
    start = edge;
    end = edge;
  }
  return { start, end, clipStart, clipEnd };
}

/** 口の答えの行 → 棒の値。並べ直さず、棒の範囲も作り直さない（段は parentId で svar が作る）。件名の字は親も子も「番号 題名」（K-1678）。
 *  子を持つ行（まだ届いていない子も含む）は親の帯。絞り込みの外の親（context）は薄く出し、期間の外へはみ出た分は端で切る */
export function rowsOf(items: readonly GanttItem[], range?: Range): GanttRow[] {
  return items.map((r) => {
    const { parent_id: parentId, child_count: kids, context: ctx } = r.tree;
    const cut =
      ctx && range ? clipTo(r.span.start, r.span.end, range) : { ...r.span, clipStart: false, clipEnd: false };
    const { start, end, clipStart, clipEnd } = cut;
    return {
      id: r.id,
      number: str(r["number"]),
      title: `${str(r["number"])} ${str(r["title"])}`,
      owner: ownerOf(r),
      ownerId: ownerIdOf(r),
      stage: nameOf(r["stage"]),
      color: colorIn(r["stage"]),
      done: keyOf(r["stage"]) === "done",
      kind: kids > 0 ? "parent" : "task",
      ...(parentId ? { parentId } : {}),
      start: localDate(start),
      end: localDate(end),
      late: r["overdue"] === true,
      ...(ctx ? { ctx: true } : {}),
      ...(clipStart || clipEnd ? { clip: clipStart && clipEnd ? "both" : clipStart ? "start" : "end" } : {}),
    } satisfies GanttRow;
  });
}

/** 旗にするマイルストーン（読む口 listTicketMilestones の答えの 1 行のうち使う鍵） */
export interface FlagSource {
  id: string;
  name: string;
  due_on: string;
  position: number;
}

/** マイルストーン → 旗の行。見えている期間の中（from 以上 to 以下）だけを期日・並び・id の順に。行の id は頭に「ms:」（チケットの id と重ねない） */
export function flagRowsOf(ms: readonly FlagSource[], range: Range): GanttRow[] {
  return [...ms]
    .filter((m) => m.due_on >= range.from && m.due_on <= range.to)
    .sort(
      (a, b) => a.due_on.localeCompare(b.due_on) || a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .map((m) => ({
      id: `ms:${m.id}`,
      title: m.name,
      owner: "",
      stage: "",
      color: colorOf(null),
      kind: "milestone" as const,
      start: localDate(m.due_on),
    }));
}

interface HoldInfo {
  reason: string;
  resume: string;
  at: string | null;
}

export interface GanttViewProps {
  scopeId: string | null;
  /** チケットを窓で開く（一覧と同じ ① 右の窓・K-1412） */
  onOpen?: (t: PeekTarget) => void;
  /** 見えるグループかを確かめている間だけ、本体の代わりに描く物（K-1672） */
  waiting?: ReactNode;
}

export function GanttView({ scopeId, onOpen, waiting }: GanttViewProps) {
  const phone = usePhone();
  const today = jstToday(new Date());
  const [scale, setScale] = useState<GanttScale>("day");
  /** 左の端に置く日（替わるたびに seq を進め、本体が横に送り直す） */
  const [anchor, setAnchor] = useState<{ day: string; seq: number }>(() => ({
    day: leftStartOf("day", today),
    seq: 0,
  }));
  /** 本体の左の端に今見えている日を読む（目盛りを替えるときに保つ） */
  const leftRef = useRef<(() => Date | null) | null>(null);
  const [extra, setExtra] = useUrlExtra(BAND_KEYS);
  /** 欄に打った言葉（typed）と、口に付ける言葉（q＝打つのをやめて少したった字） */
  const [typed, setTyped] = useState("");
  const q = useDebounced(typed, LIVE_QUERY_WAIT_MS);
  const [trayOpen, setTrayOpen] = useState(false);
  const [setDue, setSetDue] = useState<NoDateRow | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [holds, setHolds] = useState<ReadonlyMap<string, HoldInfo>>(new Map());
  /** 閉じている親。続きを読んでも・読み直しても・帯を替えても閉じたまま */
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const filterSig = JSON.stringify([Object.entries(extra).sort(([a], [b]) => a.localeCompare(b)), q]);
  const [anchorSig, setAnchorSig] = useState(filterSig);
  if (anchorSig !== filterSig) {
    setAnchorSig(filterSig);
    // 帯を替えたら今日の位置に戻す
    setAnchor((a) => ({ day: leftStartOf(scale, today), seq: a.seq + 1 }));
  }
  const filtered = q !== "" || typed !== "" || Object.values(extra).some((v) => v !== "");
  const asked = useRef(new Set<string>());
  const everHad = useRef(false);
  const data = useGanttData({ scopeId, band: extra, q, enabled: phone === false });
  const { again, dropNone, loadMore, period } = data;
  const moves = useMoveBars({ onMoved: useCallback((id: string, to?: NewDates) => again(id, to), [again]) });
  const milestones = useTicketMilestones("tickets");
  // 凡例は会社の状態のマスタの順（スマホはガントを出さないので読まない）
  const stageMaster = useStageLegend(phone === false);

  const items = data.rows;
  const range = useMemo(
    () => periodOf(period ? [{ start: period.from, end: period.to }] : [], today, scale),
    [period, today, scale],
  );
  const chartRange = useMemo(() => ({ start: localDate(range.from), end: localDate(range.to) }), [range]);
  const todayDate = useMemo(() => localDate(today), [today]);
  const scrollTo = useMemo(() => ({ date: localDate(anchor.day), seq: anchor.seq }), [anchor]);
  const byId = useMemo(() => new Map<string, Row>(items.map((r) => [r.id, r])), [items]);
  const flagSrc = milestones.data;
  const bars = useMemo(() => rowsOf(items, range), [items, range]);
  const rows = useMemo(
    () => [...flagRowsOf((flagSrc ?? []) as readonly FlagSource[], range), ...bars],
    [flagSrc, range, bars],
  );
  if (data.rows.length > 0 || data.none.rows.length > 0) everHad.current = true;

  const parentDue = useCallback(
    (r: Row): { number: string; due: string | null } | null => {
      const p = byId.get(str(r["parent_ticket_id"]));
      return p ? { number: str(p["number"]), due: str(p["due_on"]) || null } : null;
    },
    [byId],
  );

  /** 絞り込みの外の親（期間を動かせない） */
  const ctxIds = useMemo(() => new Set(bars.filter((r) => r.ctx).map((r) => r.id)), [bars]);
  const onMove = useCallback(
    (id: string, move: GanttMove) => {
      const r = byId.get(id);
      if (!r || ctxIds.has(id)) return;
      const row: MoveRow = {
        id,
        number: str(r["number"]),
        title: str(r["title"]),
        owner: ownerOf(r),
        start: str(r["start_on"]) || null,
        due: str(r["due_on"]),
        parent: parentDue(r),
      };
      moves.openMove(row, move, scale);
    },
    [byId, ctxIds, parentDue, moves, scale],
  );

  const onHoverBar = useCallback(
    (id: string | null) => {
      const r = id ? byId.get(id) : undefined;
      if (!id || !r || keyOf(r["stage"]) !== "hold") {
        setHoverId(null);
        return;
      }
      setHoverId(id);
      if (asked.current.has(id)) return;
      asked.current.add(id);
      const keep = (h: HoldInfo) => setHolds((m) => new Map(m).set(id, h));
      call("getTicket", { params: { id }, screenId: "tickets" })
        .then((res) => {
          const h = res.ok && res.data.hold && typeof res.data.hold === "object" ? (res.data.hold as Row) : null;
          keep(
            h
              ? { reason: str(h["reason"]), resume: str(h["resume"]), at: str(h["at"]) || null }
              : { reason: HOLD_FAILED, resume: "", at: null },
          );
        })
        .catch(() => keep({ reason: HOLD_FAILED, resume: "", at: null }));
    },
    [byId],
  );

  const noneList = data.none.rows;
  const onSetDone = useCallback(
    (id: string, day: string | null) => {
      const row = noneList.find((x) => str(x["id"]) === id);
      dropNone(id);
      setSetDue(null);
      // 決めた日の棒をすぐ出し、手元の行数の分を読み直す（帯に合わない行は、読み直した答えに無いので消える）
      again(id, row && day ? { due: day, row } : undefined);
    },
    [noneList, dropNone, again],
  );
  // 日を入れる行の親（手元に無ければその 1 行だけを読む）
  const dueTarget = setDue ? (byId.get(setDue.id) ?? noneList.find((x) => str(x["id"]) === setDue.id)) : undefined;
  const dueParentId = str(dueTarget?.["parent_ticket_id"]) || null;
  const dueParent = useParentRow(dueParentId, dueParentId ? byId.get(dueParentId) : undefined);

  const onFold = useCallback((id: string, open: boolean) => {
    setClosed((had) => {
      if (had.has(id) !== open) return had;
      return open ? new Set([...had].filter((x) => x !== id)) : new Set([...had, id]);
    });
  }, []);
  /** 続きを読む間に開け閉めしても、今の開け閉めで見える行を数える */
  const closedNow = useRef(closed);
  useEffect(() => {
    closedNow.current = closed;
  }, [closed]);
  const onMore = useCallback(() => loadMore((got) => visibleOf(got.map(linkOf), closedNow.current).length), [loadMore]);

  // 待つ間は答えも失敗も出さない（幅が分かる前も空白にしない。hook を全部呼んだ後に返す＝答えの後も同じ部品のまま）
  if (waiting) return waiting;
  if (phone === null) return null;
  // 目盛りを替えたら、左の端に見えていた日を保つ（替えた途端に別の時期へ飛ばない）
  const onScale = (s: GanttScale) => {
    if (s === scale) return;
    const left = leftRef.current?.() ?? null;
    setScale(s);
    setAnchor((a) => ({ day: left ? ymdOf(left) : leftStartOf(s, today), seq: a.seq + 1 }));
  };
  const onToday = () => setAnchor((a) => ({ day: leftStartOf(scale, today), seq: a.seq + 1 }));
  /** 全部の形を下絵の入れ子で包み、帯を上に置く */
  const wrap = (body: ReactNode) => (
    <div className="k-list-body k-fixed-scroll" data-panes="all">
      <section className="k-list-main" aria-label={WHERE}>
        <FilterBand where={WHERE} extra={extra} onExtra={setExtra} query={typed} onQuery={setTyped} />
        {body}
      </section>
    </div>
  );
  const chartProps = {
    scale,
    range: chartRange,
    fixed: true,
    scrollTo,
    leftRef,
    today: todayDate,
    groupBy: "親子" as const,
    noDateCount: data.none.rows.length,
    noDateMore: data.none.more,
    // 棒・左の表の行を押したら窓で開く。題名は読んだ行の題名（件名の字の「番号 題名」でなく）
    ...(onOpen
      ? { onOpen: (t: PeekTarget) => onOpen({ ...t, title: str(byId.get(t.id)?.["title"]) || t.title }) }
      : {}),
  };
  if (phone) return wrap(<GanttChart {...chartProps} rows={[]} />);
  if (data.state === "error")
    return wrap(
      <div className="k-list-body">
        <ErrorState code={data.code} acts={[data.retry]} />
      </div>,
    );
  // 読み込み中も道具の帯を出したまま（押せない形は GanttChart が content のあいだ作る・K-1406）
  if (data.state === "loading" || data.none.state === "loading")
    return wrap(
      <GanttChart
        {...chartProps}
        rows={[]}
        content={<LoadingBody shape="table" place="box" />}
        onScale={onScale}
        onToday={onToday}
      />,
    );
  if (!everHad.current && !filtered) return wrap(<ViewEmpty view="gantt" />);

  const hold = hoverId ? holds.get(hoverId) : undefined;
  const holdRow = hoverId ? byId.get(hoverId) : undefined;
  const dlg = moves.dialog;
  const dueParentDue = str(dueParent?.["due_on"]);
  return wrap(
    <>
      <GanttChart
        {...chartProps}
        rows={rows}
        stages={stageMaster}
        readonly={false}
        summary={summaryOf(bars, data.totals, data.more.has, period)}
        closed={closed}
        onFold={onFold}
        more={
          <ListMore
            hasMore={data.more.has}
            loading={data.more.loading}
            disabled={data.more.waiting}
            error={data.more.error}
            onMore={onMore}
          />
        }
        morePinned={data.more.loading || Boolean(data.more.error)}
        noDateOpen={trayOpen}
        tray={<NoDatePanel rows={data.none.rows.map(noDateOf)} more={data.none.more} onSetDue={setSetDue} />}
        {...(hold && holdRow
          ? {
              hint: (
                <HoldHint
                  number={str(holdRow["number"])}
                  title={str(holdRow["title"])}
                  stage={{ name: nameOf(holdRow["stage"]), color: colorIn(holdRow["stage"]) }}
                  reason={hold.reason}
                  resume={hold.resume}
                  since={hold.at ? `保留から ${daysBetween(jstToday(new Date(hold.at)), today)} 日` : ""}
                />
              ),
            }
          : {})}
        onMove={onMove}
        onScale={onScale}
        onToday={onToday}
        onNoDateToggle={() => setTrayOpen((o) => !o)}
        onNoDateEscape={() => {
          if (setDue) return false;
          setTrayOpen(false);
          return true;
        }}
        onHoverBar={onHoverBar}
      />
      {dlg ? (
        <MoveImpactDialog
          open
          ticket={dlg.ticket}
          from={dlg.from}
          to={dlg.to}
          shift={dlg.shift}
          {...(dlg.parent ? { parent: dlg.parent } : {})}
          followers={[{ text: NO_FOLLOW }]}
          followLabel={FOLLOW_LABEL}
          followNote=""
          followChecked={false}
          weekend={dlg.weekend}
          owner={dlg.owner}
          reason={dlg.reason}
          reasonError={dlg.reasonError}
          notice={dlg.notice}
          busy={dlg.busy}
          confirmDate={dlg.confirmDate}
          onReason={moves.onReason}
          onWeekend={moves.onWeekend}
          onConfirm={moves.submit}
          onCancel={moves.cancel}
        />
      ) : null}
      {setDue ? (
        <SetDueDialog
          ticket={setDue}
          parent={dueParent && dueParentDue ? { number: str(dueParent["number"]), due: dueParentDue } : null}
          onClose={() => setSetDue(null)}
          onDone={onSetDone}
        />
      ) : null}
    </>,
  );
}

const linkOf = (r: GanttItem) => ({ id: r.id, parentId: r.tree.parent_id });
const ymdOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** 2026-11-02 → 2026/11/2 */
const jp = (ymd: string): string => ymd.split("-").map(Number).join("/");
/** 凡例の右の数と期間。続きがある間「2,000 件中 50 件を表示・2026/11/2〜2027/3/26」、全部出したら「2,000 件・期間」（字は一覧の countTextOf と同じ）。
 *  薄い親は件数に入れず「（ほかに絞り込みの外の親 2 件）」。期間は全部の分（period）。棒が 0 件なら空 */
export function summaryOf(bars: readonly GanttRow[], totals: TreeTotals, more: boolean, period: Range | null): string {
  if (!period) return "";
  const { main, extra } = countTextOf(bars.filter((r) => !r.ctx).length, totals, more);
  return `${main}${extra}・${jp(period.from)}〜${jp(period.to)}`;
}

const noDateOf = (r: Row): NoDateRow => ({ id: str(r["id"]), number: str(r["number"]), title: str(r["title"]) });
