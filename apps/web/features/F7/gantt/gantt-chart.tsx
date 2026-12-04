"use client";
// ガント（キャンバス Gantt・D-079・K-482）：上の道具・凡例・svar-gantt の本体。値を受け取って描くだけ（口を呼ばない）。
//   本体（svar-gantt）はブラウザ専用なので next/dynamic で読む。棒の並びは親の下に子（行の parentId）。節目の旗は 1 行として並べる。
//   「開始・期限が無い N 件」のボタンを押すと、すぐ下に小窓（NoDateTray の gantt 型）が開く。
//   スマホ（767 以下）はガントを出さない（キャンバス MobileList のとおり）。直接開いたときは一言（案）を出し、横に溢れさせない。
//   道具・棒を動かす・指を置く・小窓の開け閉めは口（on…）で画面（gantt-view.tsx・K-482）に渡す。口が無ければ押しても何も起きない（下絵のまま）
//   棒（親の細い帯も）・左の表の行を押すか、棒に焦点を置いて Enter で、チケットを窓で開く（onOpen・K-1412）。つかんで動かした押しは開かない
import dynamic from "next/dynamic";
import type { ITask } from "@svar-ui/react-gantt";
import {
  useEffect,
  useMemo,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import "../../F4/ticket-list/ticket-list.css";
import { STAGE_TONE } from "../overview/head";
import "../overview/tones.css";
import "./gantt.css";
import type { GanttMove, GanttScale } from "./gantt-inner";

const GanttInner = dynamic(() => import("./gantt-inner"), {
  ssr: false,
  loading: () => <div className="k-f7-gantt-loading">読み込んでいます…</div>,
});

export type { GanttMove, GanttScale } from "./gantt-inner";

export interface GanttRow {
  id: string;
  /** 「EG-126」（親・節目は無し） */
  number?: string;
  /** 件名の字（「EG-126 更新の見積を作る」「【親】…」） */
  title: string;
  owner: string;
  /** 状態の名前（STAGE_TONE の鍵） */
  stage: string;
  kind: "task" | "parent" | "milestone";
  parentId?: string;
  /** 開始（節目はその日） */
  start: Date;
  /** 最後の日（その日を含む。節目は無し） */
  end?: Date;
  /** 期限切れ（棒を赤い線で囲む） */
  late?: boolean;
}

const DAY = 86_400_000;
const STAGES = ["未着手", "作業中", "確認中", "承認待ち", "実行中", "完了", "保留"] as const;
const SCALE_LABEL: Readonly<Record<GanttScale, string>> = { day: "日", week: "週", month: "月" };

/** 行 → svar の行（id は数値・最上位の parent は 0・子を持つ行だけ open） */
export function toTasks(rows: readonly GanttRow[]): ITask[] {
  const num = new Map(rows.map((r, i) => [r.id, i + 1] as const));
  return rows.map((r) => {
    const base = {
      id: num.get(r.id) ?? 0,
      text: r.title,
      owner: r.owner,
      stage: r.stage,
      number: r.number ?? "",
      late: Boolean(r.late),
      parent: r.parentId ? (num.get(r.parentId) ?? 0) : 0,
      progress: 0,
    };
    if (r.kind === "milestone") return { ...base, type: "milestone", start: r.start } as ITask;
    const end = new Date((r.end ?? r.start).getTime() + DAY);
    return {
      ...base,
      type: r.kind === "parent" ? "summary" : "task",
      start: r.start,
      end,
      duration: Math.max(1, Math.round((end.getTime() - r.start.getTime()) / DAY)),
      ...(rows.some((c) => c.parentId === r.id) ? { open: true } : {}),
    } as ITask;
  });
}

export interface GanttChartProps {
  rows: readonly GanttRow[];
  scale: GanttScale;
  /** 見える範囲（最初の日と最後の日・どちらも含む） */
  range: { start: Date; end: Date };
  today: Date;
  /** まとめ方（親子・担当者・節目） */
  groupBy: "親子" | "担当者" | "節目";
  assignee: string;
  /** 開始・期限が無い件数 */
  noDateCount: number;
  /** 読んだ行のほかにもまだある（「N 件以上」） */
  noDateMore?: boolean;
  noDateOpen?: boolean;
  /** ボタンの下に開く小窓（NoDateTray の gantt 型） */
  tray?: ReactNode;
  /** 表の下に出す案内（保留を指したときの出し方など） */
  hint?: ReactNode;
  readonly?: boolean;
  /** 担当者の選び（id と名前）。無ければ「すべて」だけ */
  people?: readonly { id: string; name: string }[];
  onMove?: (id: string, move: GanttMove) => void;
  onScale?: (scale: GanttScale) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  /** 担当者を選んだ（空は「すべて」） */
  onAssignee?: (id: string) => void;
  onNoDateToggle?: () => void;
  /** Esc で小窓を閉じる。偽を返したら閉じない（上に別の小窓が開いているとき） */
  onNoDateEscape?: () => boolean;
  /** 棒に指・焦点を置いた（行の id。棒の外へ出たら null） */
  onHoverBar?: (id: string | null) => void;
  /** 棒・左の表の行を押した（番号のある行だけ・窓で開く・K-1412） */
  onOpen?: (t: PeekTarget) => void;
  /** 渡したら道具の帯は出したまま押す物を押せない形（ネイティブの disabled）にし、凡例・表・案内の代わりにこれ（読み込み中・K-1406） */
  content?: ReactNode;
}

/** 指・焦点を置いた棒の svar の id（棒の外なら null） */
function barIdOf(e: SyntheticEvent): number | null {
  const el = (e.target as HTMLElement | null)?.closest?.(".wx-bar[data-task-id]");
  const raw = el?.getAttribute("data-task-id");
  return raw ? Number(raw) : null;
}

/** 押した所の svar の id（棒か左の表の行。どちらでもなければ null。svar の行の中の動きの印（開け閉めの印など data-action）の押しは開かないので null） */
function openIdOf(target: EventTarget | null): number | null {
  const el = target as HTMLElement | null;
  if (el?.closest?.("[data-action]")) return null;
  const raw =
    el?.closest?.(".wx-bar[data-task-id]")?.getAttribute("data-task-id") ??
    el?.closest?.(".wx-grid .wx-row[data-id]")?.getAttribute("data-id");
  return raw ? Number(raw) : null;
}

/** この距離（px）より動いた押しは、つかんで動かした物として開かない */
const DRAG_SLOP = 4;

export function GanttChart(p: GanttChartProps) {
  const tasks = useMemo(() => toTasks(p.rows), [p.rows]);
  const back = useMemo(() => new Map(p.rows.map((r, i) => [i + 1, r.id] as const)), [p.rows]);
  const end = useMemo(() => new Date(p.range.end.getTime() + DAY), [p.range.end]);
  const onMove = p.onMove;
  const moved = useMemo(
    () =>
      onMove
        ? (id: number, m: GanttMove) => {
            const row = back.get(id);
            if (row) onMove(row, m);
          }
        : undefined,
    [onMove, back],
  );
  const noDateBtn = useRef<HTMLButtonElement>(null);
  const { noDateOpen, onNoDateEscape } = p;
  useEffect(() => {
    if (!noDateOpen || !onNoDateEscape) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !onNoDateEscape()) return;
      noDateBtn.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [noDateOpen, onNoDateEscape]);
  const hover = (e: SyntheticEvent) => {
    if (!p.onHoverBar) return;
    const id = barIdOf(e);
    // 棒の外（棒の間・目盛り）に指が移っても今の出し方は残す。棒の下の保留の出し方へ指を動かす間に消えない（詰まりの印まで届く・K482-UI-015）
    if (id === null) return;
    p.onHoverBar(back.get(id) ?? null);
  };
  // 押して開く（svar の select-task は mousedown で走り、動かす押しと分けられないので使わない）
  const byRow = useMemo(() => new Map(p.rows.map((r) => [r.id, r] as const)), [p.rows]);
  // 押した所の svar の id は押し下げの時に覚える。左の表の行は押し下げで svar の表が焦点を取り頁が巻かれることがあり、
  // そのとき click の的は押した行でなく行の外（共通の祖先）になる（段の CI 47369269539 の K1412-UI-009）
  const downAt = useRef<{ x: number; y: number; id: number | null } | null>(null);
  const openRow = (svarId: number | null): boolean => {
    if (svarId === null || !p.onOpen) return false;
    const row = byRow.get(back.get(svarId) ?? "");
    if (!row?.number) return false;
    p.onOpen({ id: row.id, number: row.number, title: row.title });
    return true;
  };
  const opens = p.onOpen
    ? {
        onPointerDownCapture: (e: ReactPointerEvent) => {
          downAt.current = { x: e.clientX, y: e.clientY, id: openIdOf(e.target) };
        },
        onClickCapture: (e: ReactMouseEvent) => {
          const at = downAt.current;
          downAt.current = null;
          if (e.button !== 0) return;
          if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > DRAG_SLOP) return;
          openRow(at ? at.id : openIdOf(e.target));
        },
        onKeyDownCapture: (e: ReactKeyboardEvent) => {
          if (e.key !== "Enter") return;
          const el = (e.target as HTMLElement | null)?.closest?.(".wx-bar[data-task-id]");
          if (el && openRow(Number(el.getAttribute("data-task-id")))) e.preventDefault();
        },
      }
    : {};
  // 読み込み中（content）は押す物を押せない形にし、動きを呼ばない（案 B・answer=d467f54b07d4）
  const off = p.content !== undefined;
  const act = (fn?: () => void) => (off ? { disabled: true } : { onClick: fn });
  return (
    <div className="k-list-body">
      <section className="k-list-main" aria-labelledby="tickets-title">
        <div className="k-f7-gantt-card">
          <div className="k-f7-gantt-tools" role="group" aria-label="ガントの道具">
            <button type="button" className="k-list-tool" {...act(p.onToday)}>
              今日
            </button>
            <span className="k-f7-gantt-nav">
              <button type="button" className="k-list-tool" aria-label="前へ" {...act(p.onPrev)}>
                ‹
              </button>
              <button type="button" className="k-list-tool" aria-label="次へ" {...act(p.onNext)}>
                ›
              </button>
            </span>
            <span className="k-f7-gantt-seg" role="group" aria-label="目盛り">
              {(Object.keys(SCALE_LABEL) as GanttScale[]).map((s) => (
                <button key={s} type="button" aria-pressed={s === p.scale} {...act(() => p.onScale?.(s))}>
                  {SCALE_LABEL[s]}
                </button>
              ))}
            </span>
            <label className="k-f7-gantt-pick">
              まとめ方
              <select className="k-f7-gantt-select" value={p.groupBy} disabled={off} onChange={() => undefined}>
                <option value="親子">親子</option>
                <option value="担当者" disabled title="担当者でまとめる（準備中）">
                  担当者
                </option>
                <option value="節目" disabled title="節目でまとめる（準備中）">
                  節目
                </option>
              </select>
            </label>
            <label className="k-f7-gantt-pick">
              担当者
              <select
                className="k-f7-gantt-select"
                value={p.people ? p.assignee : "すべて"}
                disabled={off}
                onChange={(e) => p.onAssignee?.(e.target.value)}
              >
                {p.people ? <option value="">すべて</option> : <option>すべて</option>}
                {(p.people ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="k-f7-gantt-anchor">
              <button
                ref={noDateBtn}
                type="button"
                className="k-list-tool"
                aria-expanded={p.noDateOpen ?? false}
                aria-haspopup="dialog"
                {...act(p.onNoDateToggle)}
              >
                {off ? "開始・期限が無い" : `開始・期限が無い ${p.noDateCount} 件${p.noDateMore ? "以上" : ""}`}
              </button>
              <button
                type="button"
                className="k-list-tool"
                aria-disabled="true"
                tabIndex={-1}
                title="表示設定（準備中）"
              >
                表示設定
              </button>
              {p.noDateOpen && !off ? p.tray : null}
            </span>
          </div>
          {off ? (
            p.content
          ) : (
            <>
              <ul className="k-f7-gantt-legend" aria-label="状態の色">
                {STAGES.map((s) => (
                  <li key={s}>
                    <span className="k-f7-gantt-swatch" data-f7-tone={STAGE_TONE[s] ?? "neutral"} aria-hidden="true" />
                    {s}
                  </li>
                ))}
                <li>
                  <span className="k-f7-gantt-swatch" data-late="true" aria-hidden="true" />
                  期限切れ
                </li>
              </ul>
              <div className="k-f7-gantt-body" onMouseOver={hover} onFocus={hover} {...opens}>
                <GanttInner
                  tasks={tasks}
                  scale={p.scale}
                  start={p.range.start}
                  end={end}
                  today={p.today}
                  readonly={p.readonly ?? true}
                  {...(moved ? { onMove: moved } : {})}
                />
              </div>
            </>
          )}
          <p className="k-f7-gantt-phone-note">スマホではガントを出しません。カレンダーか一覧で見てください</p>
          {p.hint && !off ? <div className="k-f7-gantt-hint">{p.hint}</div> : null}
        </div>
      </section>
    </div>
  );
}
