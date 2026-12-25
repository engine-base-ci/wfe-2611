"use client";
// ガントの画面（K-482・一覧の差し込み口 GanttSlot の中身）。棒の読み（use-gantt-data）・棒を動かす確かめ（use-move-bars）・
//   開始・期限が無いもの（nodate-panel・set-due-dialog）・保留の出し方（hold-hint・getTicket は行ごとに最初の 1 回だけ）をつなぐ。
//   スマホ（767 以下）は口を読まず、部品の案内だけ（GanttChart を空の行で出し、部品の CSS が案内だけを見せる）。
//   最初に開いたとき棒も期限なしも 0 件で、帯の欄も言葉も無ければ、チャートを出さず空の案内（絞っていればガントを出したまま）。
//   棒の口が落ちたら E-PAGE-007 と「もう一度」。
//   全部の形の上に、一覧と同じ検索条件の帯（FilterBand・K-1446）を置く。帯の欄は URL（useUrlExtra）、言葉はこの見え方の状態（URL に載せない）。
//   帯の欄と言葉は棒の読みと期限なしの読みの両方に付く（K-1448・D-128.195）
//   マイルストーンの旗（K-1496）：マイルストーンのマスタ（帯と同じ鍵）のうち期間の中の物を、棒の前（上）に期日の順で出す。帯の絞りでは消さない・読めなければ旗 0
//   期間（K-1592）：読んだ組の一番早い開始日〜一番遅い期限（gantt-period の periodOf・絞り込みの外の親とマイルストーンは広げない）。横に送って見る。
//     開いたとき・「今日」・帯を替えたときは今日を左から 1 目盛りの所へ（leftStartOf）。目盛りを替えたら左の端に見えていた日を保つ。「前へ」「次へ」は無い。
//   絞り込みの外の親（K-1592）：答えに無い親を ids で読み、子の上に薄く出す（親→子→孫の段を保つ・押すと窓で開く・期間は動かせない）。
//   2,000 件で止めたら（capped）、帯で絞るように一言（GANTT_CAP_NOTE）
//   読みの数（K-1592 のレビューの直し）：言葉は打つのをやめて LIVE_QUERY_WAIT_MS たった字で読む（打つたびには読まない）。
//     棒を動かした・日を入れた後は、その 1 行だけを読み直す（data.patch）。期間と木は手元の行から作り直す
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Callout, ErrorState, LIVE_QUERY_WAIT_MS, LoadingBody, colorOf, type ColorRef } from "@/components/k";
import { BAND_KEYS } from "@/features/F4/ticket-list/band-params";
import { FilterBand, useUrlExtra } from "@/features/F4/ticket-list/filter-band";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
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
import { GANTT_CAP, leftStartOf, periodOf, treeOf, type Range, type Row } from "./gantt-period";
import { useGanttData } from "./use-gantt-data";
import { NO_FOLLOW, daysBetween, useMoveBars, type MoveRow } from "./use-move-bars";

const PHONE = "(max-width: 767px)";
const FOLLOW_LABEL = "あとに続くものも動かす";
const HOLD_FAILED = "読み込めませんでした";
const WHERE = "ガント";
/** 上限で止めたときの一言（下絵 gantt-range-parents の 4-2） */
export const GANTT_CAP_NOTE = `多いため最初の ${GANTT_CAP.toLocaleString("ja-JP")} 件だけ出しています。帯で絞ってください`;

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const nameOf = (v: unknown): string => (v && typeof v === "object" ? str((v as Row)["name"]) : "");
const keyOf = (v: unknown): string => (v && typeof v === "object" ? str((v as Row)["key"]) : "");
/** 状態の色の鍵（口の color_key だけで決まる・K-1624） */
const colorIn = (v: unknown) => colorOf(v && typeof v === "object" ? (v as ColorRef) : null);
const ownerOf = (r: Row): string => {
  const a = r["assignee"];
  return a && typeof a === "object" ? str((a as Row)["display_name"]) : "";
};
const localDate = (ymd: string): Date =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));

/** スマホか（読む前は null） */
function usePhone(): boolean | null {
  const [phone, setPhone] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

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

/** 行 → 棒の値。親の下に子、子の下に孫（gantt-period の treeOf の並び）。子を持つ行は「【親】題名」の細い帯。
 *  ctxParents は絞り込みの外の親（ids で読んだ行・薄く出し、期間は動かせない）。期間の外へはみ出た絞り込みの外の親の棒は端で切る */
export function rowsOf(items: readonly Row[], ctxParents: readonly Row[] = [], range?: Range): GanttRow[] {
  return treeOf(items, ctxParents).map((n) => {
    const r = n.row;
    const cut =
      n.ctx && range ? clipTo(n.start, n.end, range) : { start: n.start, end: n.end, clipStart: false, clipEnd: false };
    const { start, end, clipStart, clipEnd } = cut;
    return {
      id: n.id,
      number: str(r["number"]),
      title: n.parent ? `【親】${str(r["title"])}` : `${str(r["number"])} ${str(r["title"])}`,
      owner: ownerOf(r),
      stage: nameOf(r["stage"]),
      color: colorIn(r["stage"]),
      done: keyOf(r["stage"]) === "done",
      kind: n.parent ? "parent" : "task",
      ...(n.parentId ? { parentId: n.parentId } : {}),
      start: localDate(start),
      end: localDate(end),
      late: r["overdue"] === true,
      ...(n.ctx ? { ctx: true } : {}),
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
}

export function GanttView({ scopeId, onOpen }: GanttViewProps) {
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
  /** 日を入れた行（棒の口の答えに入るまで、その日の棒として出す）。帯か言葉を替えたら空にする（棒は新しい鍵の答えだけ） */
  const [placed, setPlaced] = useState<ReadonlyMap<string, Row>>(new Map());
  const filterSig = JSON.stringify([Object.entries(extra).sort(([a], [b]) => a.localeCompare(b)), q]);
  const [placedSig, setPlacedSig] = useState(filterSig);
  if (placedSig !== filterSig) {
    setPlacedSig(filterSig);
    setPlaced(new Map());
    // 帯を替えたら今日の位置に戻す
    setAnchor((a) => ({ day: leftStartOf(scale, today), seq: a.seq + 1 }));
  }
  const filtered = q !== "" || typed !== "" || Object.values(extra).some((v) => v !== "");
  const asked = useRef(new Set<string>());
  const everHad = useRef(false);
  const data = useGanttData({ scopeId, band: extra, q, enabled: phone === false });
  const { patch } = data;
  const moves = useMoveBars({ onMoved: useCallback((id: string) => void patch(id), [patch]) });
  const milestones = useTicketMilestones("tickets");
  // 凡例は会社の状態のマスタの順（スマホはガントを出さないので読まない）
  const stageMaster = useStageLegend(phone === false);

  const items = useMemo(() => {
    const got = new Set(data.rows.map((r) => str(r["id"])));
    return [...data.rows, ...[...placed.values()].filter((r) => !got.has(str(r["id"])))];
  }, [data.rows, placed]);
  const range = useMemo(() => periodOf(spansOf(items), today, scale), [items, today, scale]);
  const byId = useMemo(
    () => new Map(data.parents.concat(data.rows, [...placed.values()]).map((r) => [str(r["id"]), r])),
    [data.parents, data.rows, placed],
  );
  const flagSrc = milestones.data;
  const bars = useMemo(() => rowsOf(items, data.parents, range), [items, data.parents, range]);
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

  const onSetDone = useCallback(
    (id: string, day: string | null) => {
      const r = data.none.rows.find((x) => str(x["id"]) === id);
      if (r && day) setPlaced((m) => new Map(m).set(id, { ...r, due_on: day, start_on: null }));
      data.dropNone(id);
      setSetDue(null);
      // 1 行の読みが済んだら、先に置いた行を外す（読めた行は手元の答えに入っている・帯に合わない行は出さない＝帯が完了のとき完了でない棒を残さない）。
      //   読みが落ちた・止めたときは先に置いた行のまま（書くのは成功している）
      void data.patch(id).then((outcome) => {
        if (outcome === "failed" || outcome === "stale") return;
        setPlaced((m) => new Map([...m].filter(([k]) => k !== id)));
      });
    },
    [data],
  );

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
    <div className="k-list-body">
      <section className="k-list-main" aria-label={WHERE}>
        <FilterBand where={WHERE} extra={extra} onExtra={setExtra} query={typed} onQuery={setTyped} />
        {body}
      </section>
    </div>
  );
  const chartProps = {
    scale,
    range: { start: localDate(range.from), end: localDate(range.to) },
    scrollTo: { date: localDate(anchor.day), seq: anchor.seq },
    leftRef,
    today: localDate(today),
    groupBy: "親子" as const,
    noDateCount: data.none.rows.length,
    noDateMore: data.none.more,
    // 棒・左の表の行を押したら窓で開く。題名は読んだ行の題名（棒の字の「番号 題名」「【親】題名」でなく）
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
        content={<LoadingBody shape="table" />}
        onScale={onScale}
        onToday={onToday}
      />,
    );
  if (!everHad.current && !filtered)
    return wrap(
      <div className="k-list-body">
        <ViewEmpty view="gantt" />
      </div>,
    );

  const hold = hoverId ? holds.get(hoverId) : undefined;
  const holdRow = hoverId ? byId.get(hoverId) : undefined;
  const dlg = moves.dialog;
  const dueTarget = setDue
    ? (byId.get(setDue.id) ?? data.none.rows.find((x) => str(x["id"]) === setDue.id))
    : undefined;
  const dueParent = dueTarget ? parentDue(dueTarget) : null;
  return wrap(
    <>
      <GanttChart
        {...chartProps}
        rows={rows}
        stages={stageMaster}
        readonly={false}
        summary={summaryOf(bars)}
        {...(data.capped ? { notice: <Callout tone="warn">{GANTT_CAP_NOTE}</Callout> } : {})}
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
          parent={dueParent && dueParent.due ? { number: dueParent.number, due: dueParent.due } : null}
          onClose={() => setSetDue(null)}
          onDone={onSetDone}
        />
      ) : null}
    </>,
  );
}

/** 期間を決める棒の日付（期限のある行だけ・開始が無ければ期限） */
const spansOf = (items: readonly Row[]) =>
  items
    .filter((r) => str(r["due_on"]))
    .map((r) => ({ start: str(r["start_on"]) || str(r["due_on"]), end: str(r["due_on"]) }));
const ymdOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const jp = (d: Date): string => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
/** 件数の字（3 桁ごとに区切る＝上限の一言の「2,000 件」と同じ書き方） */
const count = (n: number): string => n.toLocaleString("ja-JP");
/** 凡例の右の数と期間（「12 件（ほかに絞り込みの外の親 2 件）・2026/11/2〜2027/3/26」・薄い親は件数に入れない） */
export function summaryOf(rows: readonly GanttRow[]): string {
  const real = rows.filter((r) => r.kind !== "milestone" && !r.ctx);
  if (real.length === 0) return "";
  const ctx = rows.filter((r) => r.ctx).length;
  const from = new Date(Math.min(...real.map((r) => r.start.getTime())));
  const to = new Date(Math.max(...real.map((r) => (r.end ?? r.start).getTime())));
  return `${count(real.length)} 件${ctx ? `（ほかに絞り込みの外の親 ${count(ctx)} 件）` : ""}・${jp(from)}〜${jp(to)}`;
}

const noDateOf = (r: Row): NoDateRow => ({ id: str(r["id"]), number: str(r["number"]), title: str(r["title"]) });
