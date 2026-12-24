"use client";
// ガントの画面（K-482・一覧の差し込み口 GanttSlot の中身）。棒の読み（use-gantt-data）・棒を動かす確かめ（use-move-bars）・
//   開始・期限が無いもの（nodate-panel・set-due-dialog）・保留の出し方（hold-hint・getTicket は行ごとに最初の 1 回だけ）をつなぐ。
//   スマホ（767 以下）は口を読まず、部品の案内だけ（GanttChart を空の行で出し、部品の CSS が案内だけを見せる）。
//   最初に開いたとき棒も期限なしも 0 件で、帯の欄も言葉も無ければ、チャートを出さず空の案内（絞っていればガントを出したまま）。
//   棒の口が落ちたら E-PAGE-007 と「もう一度」。
//   全部の形の上に、一覧と同じ検索条件の帯（FilterBand・K-1446）を置く。帯の欄は URL（useUrlExtra）、言葉はこの見え方の状態（URL に載せない）。
//   帯の欄と言葉は棒の読みと期限なしの読みの両方に付く（K-1448・D-128.195）
//   マイルストーンの旗（K-1496）：マイルストーンのマスタ（帯と同じ鍵）のうち見えている期間の中の物を、棒の前（上）に期日の順で出す。帯の絞りでは消さない・読めなければ旗 0
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ErrorState, LoadingBody } from "@/components/k";
import { BAND_KEYS } from "@/features/F4/ticket-list/band-params";
import { FilterBand, useUrlExtra } from "@/features/F4/ticket-list/filter-band";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import { call } from "@/lib/api/call";
import { jstToday } from "../due/due-dates";
import { ViewEmpty } from "../overview/view-empty";
import { useTicketMilestones } from "../../F9/settings/use-milestones";
import { GanttChart, type GanttMove, type GanttRow, type GanttScale } from "./gantt-chart";
import { HoldHint } from "./hold-hint";
import { MoveImpactDialog } from "./move-impact-dialog";
import { NoDatePanel, type NoDateRow } from "./nodate-panel";
import { SetDueDialog } from "./set-due-dialog";
import { rangeOf, useGanttData, type Range, type Row } from "./use-gantt-data";
import { NO_FOLLOW, daysBetween, useMoveBars, type MoveRow } from "./use-move-bars";

const PHONE = "(max-width: 767px)";
const FOLLOW_LABEL = "あとに続くものも動かす";
const HOLD_FAILED = "読み込めませんでした";
const WHERE = "ガント";

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const nameOf = (v: unknown): string => (v && typeof v === "object" ? str((v as Row)["name"]) : "");
const keyOf = (v: unknown): string => (v && typeof v === "object" ? str((v as Row)["key"]) : "");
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

/** 範囲に掛かる行（期限が最初の日以後で、開始（無ければ期限）が最後の日以前） */
export function inRange(items: readonly Row[], range: Range): Row[] {
  return items.filter((r) => {
    const due = str(r["due_on"]);
    if (!due) return false;
    const start = str(r["start_on"]) || due;
    return due >= range.from && start <= range.to;
  });
}

/** 行 → 棒の値。親の下に子（親は読んだ行の中にあるときだけ。子を持つ行は「【親】題名」の細い帯） */
export function rowsOf(items: readonly Row[]): GanttRow[] {
  const ids = new Set(items.map((r) => str(r["id"])));
  const parentOf = (r: Row): string => {
    const p = str(r["parent_ticket_id"]);
    return p && ids.has(p) ? p : "";
  };
  const kids = new Map<string, Row[]>();
  for (const r of items) {
    const p = parentOf(r);
    if (p) kids.set(p, [...(kids.get(p) ?? []), r]);
  }
  const out: GanttRow[] = [];
  const walk = (r: Row) => {
    const id = str(r["id"]);
    const due = str(r["due_on"]);
    const start = str(r["start_on"]) || due;
    const parent = (kids.get(id) ?? []).length > 0;
    const p = parentOf(r);
    out.push({
      id,
      number: str(r["number"]),
      title: parent ? `【親】${str(r["title"])}` : `${str(r["number"])} ${str(r["title"])}`,
      owner: ownerOf(r),
      stage: nameOf(r["stage"]),
      stageKey: keyOf(r["stage"]),
      kind: parent ? "parent" : "task",
      ...(p ? { parentId: p } : {}),
      start: localDate(start),
      end: localDate(due),
      late: r["overdue"] === true,
    });
    for (const k of kids.get(id) ?? []) walk(k);
  };
  for (const r of items) if (!parentOf(r)) walk(r);
  return out;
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
  const [offset, setOffset] = useState(0);
  const [extra, setExtra] = useUrlExtra(BAND_KEYS);
  const [q, setQ] = useState("");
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
  }
  const filtered = q !== "" || Object.values(extra).some((v) => v !== "");
  const asked = useRef(new Set<string>());
  const everHad = useRef(false);
  const range = useMemo(() => rangeOf(scale, today, offset), [scale, today, offset]);
  const data = useGanttData({ scopeId, range, band: extra, q, enabled: phone === false });
  const moves = useMoveBars({ onMoved: data.reload });
  const milestones = useTicketMilestones("tickets");

  const items = useMemo(() => {
    const got = new Set(data.rows.map((r) => str(r["id"])));
    return inRange([...data.rows, ...[...placed.values()].filter((r) => !got.has(str(r["id"])))], range);
  }, [data.rows, placed, range]);
  const byId = useMemo(
    () => new Map(data.rows.concat([...placed.values()]).map((r) => [str(r["id"]), r])),
    [data.rows, placed],
  );
  const flagSrc = milestones.data;
  const rows = useMemo(
    () => [...flagRowsOf((flagSrc ?? []) as readonly FlagSource[], range), ...rowsOf(items)],
    [flagSrc, range, items],
  );
  if (data.rows.length > 0 || data.none.rows.length > 0) everHad.current = true;

  const parentDue = useCallback(
    (r: Row): { number: string; due: string | null } | null => {
      const p = byId.get(str(r["parent_ticket_id"]));
      return p ? { number: str(p["number"]), due: str(p["due_on"]) || null } : null;
    },
    [byId],
  );

  const onMove = useCallback(
    (id: string, move: GanttMove) => {
      const r = byId.get(id);
      if (!r) return;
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
    [byId, parentDue, moves, scale],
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
      data.reload();
    },
    [data],
  );

  if (phone === null) return null;
  const onScale = (s: GanttScale) => {
    setScale(s);
    setOffset(0);
  };
  const onPrev = () => setOffset((n) => n - 1);
  const onNext = () => setOffset((n) => n + 1);
  const onToday = () => setOffset(0);
  /** 全部の形を下絵の入れ子で包み、帯を上に置く */
  const wrap = (body: ReactNode) => (
    <div className="k-list-body">
      <section className="k-list-main" aria-label={WHERE}>
        <FilterBand where={WHERE} extra={extra} onExtra={setExtra} query={q} onQuery={setQ} />
        {body}
      </section>
    </div>
  );
  const chartProps = {
    scale,
    range: { start: localDate(range.from), end: localDate(range.to) },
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
        onPrev={onPrev}
        onNext={onNext}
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
        readonly={false}
        noDateOpen={trayOpen}
        tray={<NoDatePanel rows={data.none.rows.map(noDateOf)} more={data.none.more} onSetDue={setSetDue} />}
        {...(hold && holdRow
          ? {
              hint: (
                <HoldHint
                  number={str(holdRow["number"])}
                  title={str(holdRow["title"])}
                  reason={hold.reason}
                  resume={hold.resume}
                  since={hold.at ? `保留から ${daysBetween(jstToday(new Date(hold.at)), today)} 日` : ""}
                />
              ),
            }
          : {})}
        onMove={onMove}
        onScale={onScale}
        onPrev={onPrev}
        onNext={onNext}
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

const noDateOf = (r: Row): NoDateRow => ({ id: str(r["id"]), number: str(r["number"]), title: str(r["title"]) });
