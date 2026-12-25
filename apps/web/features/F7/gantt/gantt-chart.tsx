"use client";
// ガント（キャンバス Gantt・D-079・K-482）：上の道具・凡例・svar-gantt の本体。値を受け取って描くだけ（口を呼ばない）。
//   本体（svar-gantt）はブラウザ専用なので next/dynamic で読む。棒の並びは親の下に子（行の parentId）。マイルストーンの旗は 1 行として並べる。
//   「期限なし N 件」のボタン（0 件なら出さない・K-1582）を押すと、すぐ下に小窓（NoDateTray の gantt 型）が開く。
//   スマホ（767 以下）はガントを出さない（キャンバス MobileList のとおり）。直接開いたときは一言（案）を出し、横に溢れさせない。
//   頭の道具のまとめ方は共通の選ぶ欄（KSelect）。担当者などの絞りは上の検索条件の帯（FilterBand・K-1448）が持つ。
//   道具・棒を動かす・指を置く・小窓の開け閉めは口（on…）で画面（gantt-view.tsx・K-482）に渡す。口が無ければ押しても何も起きない（下絵のまま）
//   棒（親の細い帯も）・左の表の行を押すか、棒に焦点を置いて Enter で、チケットを窓で開く（onOpen・K-1412）。つかんで動かした押しは開かない
//   期間（range）は画面が読んだ組から決め、本体は横に送って見る（K-1592）。「前へ」「次へ」は無い。scrollTo の日を左の端に置き（seq が替わるたび）、
//   leftRef に左の端に今見えている日を読む関数を置く。絞り込みの外の親（行の ctx）は薄く出し、凡例に「絞り込みの外の親」・右に数と期間（summary）。
//   表の下に「もっと見る」の行（more・K-1678）。親の開け閉めは画面が持ち（closed・onFold）、行を読み足しても・読み直しても閉じたまま。
//   svar の行の id は行の id ごとに 1 度だけ決める数（idBook）：行が増えても・並びが替わっても同じ棒は同じ数（つかんでいる棒が別の行にならない）
//   本体の箱は焦点を置ける（Tab で届く・名前「ガントの本体（左右の矢印で横に送る）」）。箱そのものに焦点があるとき ←・→ で 1 目盛りずつ横に送り、
//   Home は「今日」と同じ・End は右の端。中の棒・左の表に焦点があるときは何もしない（svar の上下の動きのまま）
import dynamic from "next/dynamic";
import type { ITask } from "@svar-ui/react-gantt";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { KSelect, LoadingBody, colorOf, type ColorKey, type KOption } from "@/components/k";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import "../../F4/ticket-list/ticket-list.css";
import "./gantt.css";
import { GanttSwatch } from "./gantt-bar";
import { CTX_LABEL } from "./gantt-period";
import { CELL_WIDTH_TOKEN, readLen } from "./read-len";
import { useAtEnd } from "./use-at-end";
import type { GanttMove, GanttScale, GanttScroll } from "./gantt-inner";

const GanttInner = dynamic(() => import("./gantt-inner"), {
  ssr: false,
  // 表の部品を遅く読む間も、チケットを読む間と同じ棒（枠線のあるガントの箱の中・K-1630）
  loading: () => <LoadingBody shape="table" place="box" />,
});

export type { GanttMove, GanttScale, GanttScroll } from "./gantt-inner";

export interface GanttRow {
  id: string;
  /** 「EG-126」（マイルストーンは無し） */
  number?: string;
  /** 件名の字（「EG-126 更新の見積を作る」・親も同じ） */
  title: string;
  owner: string;
  /** 担当の id（丸いアイコンの色を決める・K-1677）。無ければ名前で決める（下絵の見本の行だけ） */
  ownerId?: string;
  /** 状態の名前 */
  stage: string;
  /** 状態の色の鍵（colorOf の答え・K-1624）。棒と左の表のタグ・凡例が同じ鍵で塗る */
  color: ColorKey;
  /** 終わりの状態か（ticket_stages.key が done）。色でなくこれで完了の形にする */
  done?: boolean;
  kind: "task" | "parent" | "milestone";
  parentId?: string;
  /** 開始（マイルストーンはその日） */
  start: Date;
  /** 最後の日（その日を含む。マイルストーンは無し） */
  end?: Date;
  /** 期限切れ（棒の外側に赤い輪・番号の前に炎） */
  late?: boolean;
  /** 絞り込みの外の親（薄く出す・押すと開く・期間は動かせない・K-1592） */
  ctx?: boolean;
  /** 期間の外へはみ出て端で切った側（絞り込みの外の親だけ） */
  clip?: "start" | "end" | "both";
}

const DAY = 86_400_000;
/** 凡例の 1 つ（会社の状態のマスタの 1 行・色は colorOf(color_key)） */
export interface LegendStage {
  id: string;
  name: string;
  key: string | null;
  color_key?: string | null;
}
interface LegendItem {
  id: string;
  name: string;
  color: ColorKey;
  done: boolean;
}
/** 凡例に並べる状態：会社のマスタの順。マスタが無い（読む前・読めなかった）ときは、出ている行の状態を上から（同じ名前と色は 1 つ・薄い親は数えない） */
export function legendOf(stages: readonly LegendStage[] | null | undefined, rows: readonly GanttRow[]): LegendItem[] {
  if (stages && stages.length > 0)
    return stages.map((s) => ({ id: s.id, name: s.name, color: colorOf(s), done: s.key === "done" }));
  const seen = new Map<string, LegendItem>();
  for (const r of rows) {
    const id = `${r.stage} ${r.color}`;
    if (r.stage && !r.ctx && !seen.has(id)) seen.set(id, { id, name: r.stage, color: r.color, done: Boolean(r.done) });
  }
  return [...seen.values()];
}
const SCALE_LABEL: Readonly<Record<GanttScale, string>> = { day: "日", week: "週", month: "月" };
/** まとめ方の項目（担当者・マイルストーンは準備中で押せない） */
const GROUPS: readonly KOption[] = [
  { value: "親子", label: "親子", look: { kind: "plain", name: "親子" } },
  { value: "担当者", label: "担当者", look: { kind: "plain", name: "担当者" }, disabled: true },
  { value: "マイルストーン", label: "マイルストーン", look: { kind: "plain", name: "マイルストーン" }, disabled: true },
];

export interface TaskOptions {
  /** 行の id → svar の数の id（無ければ並びの番号） */
  numOf?: (id: string) => number;
  /** 閉じている親の id */
  closed?: ReadonlySet<string>;
}
/** 行 → svar の行（id は数値・最上位の parent は 0・手元に子の在る行だけ open）。子を持つかは先に作った表で引く（行の数の 2 乗にしない）。
 *  親がまだ手元に無い行は最上位に置く（svar は、渡した行の中に無い parent の行を黙って捨てる）。子が手元に無い行に open は付けない（svar が子を開こうとして落ちる） */
export function toTasks(rows: readonly GanttRow[], { numOf, closed }: TaskOptions = {}): ITask[] {
  const num = new Map(rows.map((r, i) => [r.id, numOf ? numOf(r.id) : i + 1] as const));
  const hasKids = new Set(rows.flatMap((r) => (r.parentId ? [r.parentId] : [])));
  return rows.map((r) => {
    const base = {
      id: num.get(r.id) ?? 0,
      text: r.title,
      label: r.title,
      owner: r.owner,
      ownerId: r.ownerId ?? "",
      stage: r.stage,
      colorKey: r.color,
      done: Boolean(r.done),
      number: r.number ?? "",
      late: Boolean(r.late),
      ctx: Boolean(r.ctx),
      clip: r.clip ?? "",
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
      ...(hasKids.has(r.id) ? { open: !closed?.has(r.id) } : {}),
    } as ITask;
  });
}

/** 行の id ごとに 1 から順に数を決めて覚える（同じ id はいつも同じ数） */
function idBook(): (id: string) => number {
  const known = new Map<string, number>();
  return (id) => {
    const n = known.get(id) ?? known.size + 1;
    known.set(id, n);
    return n;
  };
}

export interface GanttChartProps {
  rows: readonly GanttRow[];
  scale: GanttScale;
  /** 凡例に並べる会社の状態（マスタの順・K-1624）。無ければ出ている行の状態から作る */
  stages?: readonly LegendStage[] | null;
  /** 期間（最初の日と最後の日・どちらも含む）。本体はこの全部を横に送って見る */
  range: { start: Date; end: Date };
  /** 左の端に置く日（seq が替わるたびに置き直す）。無ければ期間の最初 */
  scrollTo?: GanttScroll;
  /** 左の端に今見えている日を読む関数を置く所（目盛りを替えるときに画面が読む） */
  leftRef?: RefObject<(() => Date | null) | null>;
  /** 凡例の右の数と期間（「12 件（ほかに絞り込みの外の親 2 件）・2026/11/2〜2027/3/26」） */
  summary?: string;
  /** 表の下に出す「もっと見る」・続きの失敗の行（K-1678） */
  more?: ReactNode;
  /** 続きを読んでいる間・続きが失敗した間は、最後まで送っていなくても more を出したままにする（押した結果を隠さない・K-1900） */
  morePinned?: boolean;
  /** 閉じている親の id と、開けた・閉じたとき（行の id） */
  closed?: ReadonlySet<string>;
  onFold?: (id: string, open: boolean) => void;
  /** 期間を range のまま動かさない（棒が端に触れても 1 目盛り広げない・K-1678） */
  fixed?: boolean;
  today: Date;
  /** まとめ方（親子・担当者・マイルストーン） */
  groupBy: "親子" | "担当者" | "マイルストーン";
  /** 期限なしの件数（開始・期限が無いもの） */
  noDateCount: number;
  /** 読んだ行のほかにもまだある（「N 件以上」） */
  noDateMore?: boolean;
  noDateOpen?: boolean;
  /** ボタンの下に開く小窓（NoDateTray の gantt 型） */
  tray?: ReactNode;
  /** 表の下に出す案内（保留を指したときの出し方など） */
  hint?: ReactNode;
  readonly?: boolean;
  onMove?: (id: string, move: GanttMove) => void;
  onScale?: (scale: GanttScale) => void;
  /** 「今日」：今日を左から 1 目盛りの所へ横に送る（読み直さない） */
  onToday?: () => void;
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

/** 本体の名前（読み上げ・下絵 gantt-range-parents） */
export const BODY_LABEL = "ガントの本体（左右の矢印で横に送る）";

/** 本体の中の、横に送る箱（svar の .wx-chart のうち横に溢れている物） */
function scrollBoxOf(root: HTMLElement): HTMLElement | null {
  const boxes = [...root.querySelectorAll<HTMLElement>(".wx-chart")];
  return boxes.find((el) => el.scrollWidth > el.clientWidth) ?? null;
}

/** この距離（px）より動いた押しは、つかんで動かした物として開かない */
const DRAG_SLOP = 4;

export function GanttChart(p: GanttChartProps) {
  const [numOf] = useState(idBook);
  const { closed, onFold } = p;
  const tasks = useMemo(() => toTasks(p.rows, { numOf, ...(closed ? { closed } : {}) }), [p.rows, numOf, closed]);
  const back = useMemo(() => new Map(p.rows.map((r) => [numOf(r.id), r.id] as const)), [p.rows, numOf]);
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
  const folded = useMemo(
    () =>
      onFold
        ? (id: number, open: boolean) => {
            const row = back.get(id);
            if (row) onFold(row, open);
          }
        : undefined,
    [onFold, back],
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
  // 本体の箱そのものに焦点があるときだけ、←・→・Home・End で横に送る（組み合わせのキーは触らない）
  const { scale, onToday } = p;
  const onBodyKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === "Home") {
      if (!onToday) return;
      e.preventDefault();
      onToday();
      return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "End") return;
    const box = scrollBoxOf(e.currentTarget);
    const step = readLen(CELL_WIDTH_TOKEN[scale]);
    if (!box || !step) return;
    e.preventDefault();
    box.scrollLeft = e.key === "End" ? box.scrollWidth : box.scrollLeft + (e.key === "ArrowLeft" ? -step : step);
  };
  // 読み込み中（content）は押す物を押せない形にし、動きを呼ばない（案 B・answer=d467f54b07d4）
  const off = p.content !== undefined;
  const noDate = p.noDateCount > 0 || (p.noDateMore ?? false);
  const hasCtx = p.rows.some((r) => r.ctx);
  const legend = useMemo(() => legendOf(p.stages, p.rows), [p.stages, p.rows]);
  const finished = legend.find((s) => s.done);
  const act = (fn?: () => void) => (off ? { disabled: true } : { onClick: fn });
  // 「もっと見る」は、行を最後まで送った時だけ本体のすぐ下に出す（いつも出したままにしない・K-1900）
  const bodyRef = useRef<HTMLDivElement>(null);
  const atEnd = useAtEnd(bodyRef, p.rows.length);
  return (
    <div className="k-list-body">
      <section className="k-list-main" aria-labelledby="tickets-title">
        <div className="k-f7-gantt-card">
          <div className="k-f7-gantt-tools" role="group" aria-label="ガントの道具">
            <button type="button" className="k-list-tool" {...act(p.onToday)}>
              今日
            </button>
            <span className="k-f7-gantt-seg" role="group" aria-label="目盛り">
              {(Object.keys(SCALE_LABEL) as GanttScale[]).map((s) => (
                <button key={s} type="button" aria-pressed={s === p.scale} {...act(() => p.onScale?.(s))}>
                  {SCALE_LABEL[s]}
                </button>
              ))}
            </span>
            <KSelect size="bar" label="まとめ方" name="gantt_group" options={GROUPS} value={p.groupBy} disabled={off} />
            {/* 期限なしが 0 件ならボタンも小窓も出さない（読み込み中は数なしの押せない形・K-1582）。中身の無い「表示設定」は置かない */}
            {off || noDate ? (
              <span className="k-f7-gantt-anchor">
                <button
                  ref={noDateBtn}
                  type="button"
                  className="k-list-tool"
                  aria-expanded={p.noDateOpen ?? false}
                  aria-haspopup="dialog"
                  {...act(p.onNoDateToggle)}
                >
                  {off ? "期限なし" : `期限なし ${p.noDateCount} 件${p.noDateMore ? "以上" : ""}`}
                </button>
                {p.noDateOpen && !off ? p.tray : null}
              </span>
            ) : null}
          </div>
          {off ? (
            p.content
          ) : (
            <>
              <ul className="k-f7-gantt-legend" aria-label="状態の色">
                {legend.map((s) => (
                  <li key={s.id}>
                    <GanttSwatch color={s.color} />
                    {s.name}
                  </li>
                ))}
                {finished ? (
                  <li>
                    <GanttSwatch color={finished.color} form="done" />
                    {finished.name}（淡い）
                  </li>
                ) : null}
                <li>
                  <GanttSwatch form="late" />
                  期限切れ
                </li>
                {hasCtx ? (
                  <li>
                    <GanttSwatch form="ctx" />
                    {CTX_LABEL}
                  </li>
                ) : null}
                {p.summary ? <li className="k-f7-gantt-summary">{p.summary}</li> : null}
              </ul>
              <div
                ref={bodyRef}
                className="k-f7-gantt-body"
                role="group"
                tabIndex={0}
                aria-label={BODY_LABEL}
                onMouseOver={hover}
                onFocus={hover}
                onKeyDown={onBodyKey}
                {...opens}
              >
                <GanttInner
                  tasks={tasks}
                  scale={p.scale}
                  start={p.range.start}
                  end={end}
                  today={p.today}
                  readonly={p.readonly ?? true}
                  {...(p.scrollTo ? { scrollTo: p.scrollTo } : {})}
                  {...(p.leftRef ? { leftRef: p.leftRef } : {})}
                  {...(p.fixed ? { fixed: true } : {})}
                  {...(folded ? { onFold: folded } : {})}
                  {...(moved ? { onMove: moved } : {})}
                />
              </div>
              {atEnd || p.morePinned ? p.more : null}
            </>
          )}
          <p className="k-f7-gantt-phone-note">スマホではガントを出しません。カレンダーか一覧で見てください</p>
          {p.hint && !off ? <div className="k-f7-gantt-hint">{p.hint}</div> : null}
        </div>
      </section>
    </div>
  );
}
