"use client";
// svar-gantt（@svar-ui/react-gantt v2・MIT・D-079）の実体。ブラウザ専用なので SSR に載せない（gantt-chart.tsx が next/dynamic で読む。
//   本線の components/views/gantt-inner.tsx と同じ作り）。左の表は 件名・担当者（丸いアイコン＋名前・K-1677）・状態（色のタグ・小）、棒は状態の濃い色（K-1624）、土日と今日は列の色で示す。
//   見た目は gantt.css が svar の変数（--wx-*）を正本のトークンに置き換える。棒の中身とマイルストーンの旗は taskTemplate で描く。
//   棒を動かす（K-482）：つかんで離したときの update-task を api.intercept で取り、onMove（動かした端と日数）を呼んで false を返す（店の値は替えない）。
//   つかんでいる間の drag-task は見た目（$x・$w）だけを替えるので、最初の位置を覚えておき、取り消したら drag-task で元の位置に戻す。
//   期限を動かす以外（つながり・並べ替え・編集の小窓・進み具合）は intercept で false を返して効かせない
//   絞り込みの外の親（行の ctx・K-1592）は drag-task も update-task も false（つかんでも棒は動かず、確かめの小窓も出さない）。左の表の件名の横に「絞り込みの外」の札。
//   横に送る（K-1592）：scrollTo の日を左の端に置く（svar の scroll-chart に、棒の位置と同じ式＝目盛りの差 × セルの幅の数を渡す）。
//   最初に置くまでは本体を見せない（置く前の左の端の絵を一瞬も出さない）。leftRef に左の端に今見えている日を読む関数を置く
//   目盛りがまだで置けないときは次の絵で試し直す（PLACE_FRAMES 回まで・外すときに取り消す）。それでも置けなければ見せないまま、
//   本体が描いた知らせ（render-data・resize-chart）で置き直す（左の端の絵を黙って見せない）
//   週は月曜はじまり（下絵 gantt-range-parents）。svar の週の頭は言葉の設定（既定は日曜）で決まるが、棒の位置は月曜はじまりの週の差で数えるので、
//   日曜はじまりのままだと週の目盛りで棒と置く位置が 1 週右へずれる。週の単位を月曜はじまりで登録し直す（registerScaleUnit）
import {
  Gantt,
  Willow,
  registerScaleUnit,
  type IApi,
  type IColumnConfig,
  type IScaleConfig,
  type ITask,
} from "@svar-ui/react-gantt";
import "@svar-ui/react-gantt/all.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ColorTag, colorOf } from "@/components/k";
import { GanttBar } from "./gantt-bar";
import { LabelKitProvider } from "./label-kit";
import { OwnerCell } from "./owner-cell";
import { CELL_WIDTH_TOKEN, readLen } from "./read-len";
import "./gantt.css";

export type GanttScale = "day" | "week" | "month";

const year = (d: Date): string => `${d.getFullYear()}年`;
const monthYear = (d: Date): string => `${d.getFullYear()}年${d.getMonth() + 1}月`;
const SCALES: Record<GanttScale, IScaleConfig[]> = {
  day: [
    { unit: "month", step: 1, format: monthYear },
    { unit: "day", step: 1, format: (d: Date) => String(d.getDate()) },
  ],
  week: [
    { unit: "month", step: 1, format: monthYear },
    { unit: "week", step: 1, format: (d: Date) => `${d.getMonth() + 1}/${d.getDate()}` },
  ],
  month: [
    { unit: "year", step: 1, format: year },
    { unit: "month", step: 1, format: (d: Date) => `${d.getMonth() + 1}月` },
  ],
};
/** その日の週の月曜の 0 時 */
const mondayOf = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
registerScaleUnit("week", {
  start: (d) => mondayOf(new Date(d)),
  end: (d) => {
    const m = mondayOf(new Date(d));
    return new Date(m.getFullYear(), m.getMonth(), m.getDate() + 6, 23, 59, 59, 999);
  },
  isSame: (a, b) => mondayOf(new Date(a)).getTime() === mondayOf(new Date(b)).getTime(),
  add: (d, n) => {
    const x = new Date(d);
    return new Date(
      x.getFullYear(),
      x.getMonth(),
      x.getDate() + n * 7,
      x.getHours(),
      x.getMinutes(),
      x.getSeconds(),
      x.getMilliseconds(),
    );
  },
});

/** 状態の列の幅は月のセルと同じ名前を使う（96。色のタグの丸と余白の分だけ広い・「承認待ち」の 4 字が切れない・K-1624） */
const STAGE_WIDTH_TOKEN = "--k-c-gantt-cell-month-width";
/** 担当の列の幅（K-1677）：名前の分（月のセルと同じ名前・値が同じ 96）＋丸いアイコン＋その間。名前を増やさず、今ある名前を足す */
const OWNER_WIDTH_TOKENS = ["--k-c-gantt-cell-month-width", "--k-c-avatar-sm-width", "--k-c-chip-gap"] as const;
/** 全部読めた時だけ足す（1 つでも読めなければ svar の既定にまかせる） */
function readOwnerWidth(): number | undefined {
  const parts = OWNER_WIDTH_TOKENS.map((name) => readLen(name) ?? Number.NaN);
  const sum = parts.reduce((a, b) => a + b, 0);
  return Number.isNaN(sum) ? undefined : sum;
}

/** 正本から読んだ数（読めない物は入れない＝svar の既定） */
interface GanttLens {
  cellWidth?: number;
  cellHeight?: number;
  scaleHeight?: number;
  stageWidth?: number;
  ownerWidth?: number;
}
function readLens(scale: GanttScale): GanttLens {
  const lens: [keyof GanttLens, number | undefined][] = [
    ["cellWidth", readLen(CELL_WIDTH_TOKEN[scale])],
    ["cellHeight", readLen("--k-c-gantt-row-height")],
    ["scaleHeight", readLen("--k-c-gantt-scale-height")],
    ["stageWidth", readLen(STAGE_WIDTH_TOKEN)],
    ["ownerWidth", readOwnerWidth()],
  ];
  return Object.fromEntries(lens.filter(([, v]) => v !== undefined)) as GanttLens;
}

/** 左の表の状態：色のタグ（小）。絞り込みの外の親は塗らず線だけの札（状態の色を付けない・K-1592） */
function StageCell({ row }: { row: Record<string, unknown> }) {
  const name = typeof row["stage"] === "string" ? row["stage"] : "";
  if (!name) return null;
  if (row["ctx"]) return <span className="k-f7-gantt-ctx-tag">{name}</span>;
  return (
    <ColorTag size="sm" color={colorOf({ color_key: typeof row["colorKey"] === "string" ? row["colorKey"] : null })}>
      {name}
    </ColorTag>
  );
}

/** 件名の中身（開け閉めの印と段の字下げは svar のまま）。絞り込みの外の親は字を薄くし、横に「絞り込みの外」の札 */
function TextCell({ row }: { row: Record<string, unknown> }) {
  const text = typeof row["text"] === "string" ? row["text"] : "";
  if (!row["ctx"]) return <>{text}</>;
  return (
    <span className="k-f7-gantt-ctx-text">
      {text}
      <span className="k-f7-gantt-ctx-chip">絞り込みの外</span>
    </span>
  );
}

const columnsOf = (ownerWidth: number | undefined, stageWidth: number | undefined): IColumnConfig[] => [
  { id: "text", header: "件名", flexgrow: 1, cell: TextCell },
  { id: "owner", header: "担当者", ...(ownerWidth ? { width: ownerWidth } : {}), cell: OwnerCell },
  { id: "stage", header: "状態", ...(stageWidth ? { width: stageWidth } : {}), cell: StageCell },
];

/** 左の端に置く日（seq が替わるたびに置き直す） */
export interface GanttScroll {
  date: Date;
  seq: number;
}

export interface GanttInnerProps {
  tasks: ITask[];
  scale: GanttScale;
  /** 期間（end はその日を含まない次の日の 0 時） */
  start: Date;
  end: Date;
  today: Date;
  readonly: boolean;
  scrollTo?: GanttScroll;
  leftRef?: RefObject<(() => Date | null) | null>;
  /** 期間を start・end のまま動かさない（棒が端に触れても svar が 1 目盛り広げない）。続きの行が届いても横の位置がずれない（K-1678） */
  fixed?: boolean;
  /** 左の表の印で親を開けた・閉じたとき（svar の id） */
  onFold?: (id: number, open: boolean) => void;
  /** 棒を動かした（つかんで離した）とき。edge は動かした端（move＝棒ごと・start＝左の端・end＝右の端）、diff は目盛りの数（日・週・月） */
  onMove?: (id: number, move: GanttMove) => void;
}

export interface GanttMove {
  edge: "move" | "start" | "end";
  diff: number;
}

interface Place {
  left: number;
  width: number;
}
const edgeOf = (task: Partial<ITask>): GanttMove["edge"] =>
  task.start && task.end ? "move" : task.start ? "start" : "end";

/** 期間の最初（目盛りの頭にそろった日）から目盛り units 個ぶん右にある日（0 時）。週は 7 日・月はその月の日数で割る。
 *  svar の店の _scaleDate は日の目盛りでしか正しくない（週・月では期間の最初から数時間の所を指す）ので使わない */
function dateAt(start: Date, units: number, scale: GanttScale): Date {
  const whole = Math.floor(units);
  if (scale === "month") {
    const days = new Date(start.getFullYear(), start.getMonth() + whole + 1, 0).getDate();
    return new Date(start.getFullYear(), start.getMonth() + whole, 1 + Math.floor((units - whole) * days));
  }
  const days = scale === "week" ? Math.floor(units * 7) : whole;
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + days);
}
const isScale = (v: unknown): v is GanttScale => v === "day" || v === "week" || v === "month";

const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** 目盛りを待って置き直す絵の数（これを超えたら、本体が描いた知らせを待つ） */
const PLACE_FRAMES = 30;

/** svar の店の中の、横に送るのに使う値（型に出ていない所だけ） */
interface ChartState {
  _scales?: { start: Date; lengthUnit: string; diff: (a: Date, b: Date, unit: string) => number };
  cellWidth?: number;
  scrollLeft?: number;
}
const stateOf = (api: IApi): ChartState => api.getState() as unknown as ChartState;
/** その日の左の位置（棒の位置と同じ式：目盛りの差 × セルの幅）。店がまだ目盛りを持たなければ null */
function leftOf(api: IApi, date: Date): number | null {
  const s = stateOf(api);
  if (!s._scales || !s.cellWidth) return null;
  return Math.max(0, Math.round(s._scales.diff(date, s._scales.start, s._scales.lengthUnit) * s.cellWidth));
}

export default function GanttInner({
  tasks,
  scale,
  start,
  end,
  today,
  readonly,
  scrollTo,
  leftRef,
  fixed: fixedRange = false,
  onFold,
  onMove,
}: GanttInnerProps) {
  const scales = useMemo(() => SCALES[scale], [scale]);
  const [lens, setLens] = useState<GanttLens | null>(null);
  useLayoutEffect(() => setLens(readLens(scale)), [scale]);
  const columns = useMemo(() => columnsOf(lens?.ownerWidth, lens?.stageWidth), [lens]);
  // 絞り込みの外の親（動かせない行の svar の id）。intercept は最初の 1 回だけ置くので、今の行は ref で読む
  const fixedIds = useMemo(() => new Set(tasks.filter((t) => t["ctx"]).map((t) => Number(t.id))), [tasks]);
  const fixed = useRef<ReadonlySet<number>>(fixedIds);
  const apiRef = useRef<IApi | null>(null);
  // 最初の置き場は最初の描きの値（svar の init は子の effect なので、この部品の effect より先に走る）。後は effect で今の値に
  const target = useRef<GanttScroll | undefined>(scrollTo);
  // svar の init は最初の 1 回だけ：口（動かした・開け閉めした）も ref に置き、いつも今の行を見る物を呼ぶ
  const calls = useRef({ onMove, onFold });
  useEffect(() => {
    fixed.current = fixedIds;
    target.current = scrollTo;
    calls.current = { onMove, onFold };
  }, [fixedIds, scrollTo, onMove, onFold]);
  const movable = onMove !== undefined;
  const [placed, setPlaced] = useState(false);
  const frame = useRef<number | null>(null);
  /** 目盛りがまだで置けていない（本体が描いた知らせで置き直す） */
  const waiting = useRef(false);
  /** 左の端に置く日へ送る（置けたら見せる。目盛りがまだなら次の絵で試し直す・PLACE_FRAMES 回まで） */
  const place = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    const attempt = (n: number) => {
      const api = apiRef.current;
      if (!api) return;
      const want = target.current;
      const left = want ? leftOf(api, want.date) : 0;
      if (left !== null) {
        waiting.current = false;
        api.exec("scroll-chart", { left });
        setPlaced(true);
        return;
      }
      waiting.current = true;
      if (n >= PLACE_FRAMES) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        attempt(n + 1);
      });
    };
    attempt(0);
  }, []);
  // 外すときに、待っている絵を取り消す
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  const seq = scrollTo?.seq;
  // 置く日（seq）が替わったら置き直す（目盛りを替えたときは、セルの幅を読み直した後にもう一度）
  useEffect(() => {
    if (apiRef.current) place();
  }, [seq, scale, lens, place]);
  // 期間の最初の日だけが替わった（読み直しで期間が伸び縮みした）ときは、左の端に見えていた日を保つ。
  //   見えていた日は、前の期間の最初と今の横の位置から数える。置く日（seq）・目盛りも一緒に替わったときは上の置き直しに任せる
  const startMs = start.getTime();
  const last = useRef({ startMs, seq, scale });
  useEffect(() => {
    const was = last.current;
    last.current = { startMs, seq, scale };
    if (was.startMs === startMs || was.seq !== seq || was.scale !== scale) return;
    const api = apiRef.current;
    const s = api ? stateOf(api) : null;
    if (!api || !s?.cellWidth) return;
    const left = leftOf(api, dateAt(new Date(was.startMs), (s.scrollLeft ?? 0) / s.cellWidth, scale));
    if (left !== null) api.exec("scroll-chart", { left });
  }, [startMs, seq, scale]);
  useEffect(() => {
    if (!leftRef) return;
    leftRef.current = () => {
      const api = apiRef.current;
      if (!api) return null;
      const s = stateOf(api);
      if (!s._scales || !s.cellWidth) return null;
      // 目盛りは店が今持っている物で読む（押した直後は部品の値より店の方が確か）
      const unit = isScale(s._scales.lengthUnit) ? s._scales.lengthUnit : scale;
      return dateAt(s._scales.start, (s.scrollLeft ?? 0) / s.cellWidth, unit);
    };
    return () => {
      leftRef.current = null;
    };
  }, [leftRef, scale]);
  const highlightTime = useCallback(
    (date: Date, unit: "day" | "hour"): string => {
      if (unit !== "day") return "";
      if (sameDay(date, today)) return "k-f7-gantt-today";
      return date.getDay() === 0 || date.getDay() === 6 ? "wx-weekend" : "";
    },
    [today],
  );
  const init = useCallback(
    (api: IApi) => {
      apiRef.current = api;
      // 棒をつかんで期限を動かす以外は効かせない（口に送らず保存されない物・md は「あとに続くもの」を押せない形・D-145.9・D-151.12）：
      //   つながりを作る・行の並べ替え・svar の編集の小窓。進み具合のつまみ等の diff の無い update-task も下で止める（つまみの見た目は gantt.css で出さない）
      for (const action of ["add-link", "move-task", "show-editor"] as const) api.intercept(action, () => false);
      // 目盛りを待ち切れずに置けていないときは、本体が描いた・大きさが決まった知らせで置き直す
      for (const action of ["render-data", "resize-chart"] as const)
        api.on(action, () => {
          if (waiting.current) place();
        });
      api.on("open-task", (e) => calls.current.onFold?.(Number(e.id), e.mode));
      if (!movable) {
        api.intercept("update-task", () => false);
        place();
        return;
      }
      const first = new Map<number, Place>();
      api.intercept("drag-task", (e) => {
        const id = Number(e.id);
        if (fixed.current.has(id)) return false;
        const t = api.getTask(e.id) as (ITask & { $x?: number; $w?: number }) | undefined;
        if (e.inProgress && !first.has(id) && t && typeof t.$x === "number" && typeof t.$w === "number")
          first.set(id, { left: t.$x, width: t.$w });
        if (!e.inProgress) first.delete(id);
        return true;
      });
      api.intercept("update-task", (e) => {
        if (e.inProgress || typeof e.diff !== "number" || !e.diff || !e.task) return false;
        const id = Number(e.id);
        if (fixed.current.has(id)) return false;
        const back = first.get(id);
        first.delete(id);
        if (back) api.exec("drag-task", { id: e.id, left: back.left, width: back.width, inProgress: false });
        calls.current.onMove?.(id, { edge: edgeOf(e.task), diff: e.diff });
        return false;
      });
      place();
    },
    [movable, place],
  );
  // 正本の数を読むまで描かない（読む前に既定の数で描くと、読んだ後に大きさが変わる）
  if (!lens) return null;
  return (
    <div className="k-f7-gantt-frame" data-placed={placed ? "true" : undefined}>
      <LabelKitProvider>
        <Willow fonts={false}>
          <Gantt
            tasks={tasks}
            links={[]}
            scales={scales}
            columns={columns}
            start={start}
            end={end}
            lengthUnit={scale}
            autoScale={!fixedRange}
            {...(lens.cellWidth ? { cellWidth: lens.cellWidth } : {})}
            {...(lens.cellHeight ? { cellHeight: lens.cellHeight } : {})}
            {...(lens.scaleHeight ? { scaleHeight: lens.scaleHeight } : {})}
            readonly={readonly}
            taskTemplate={GanttBar}
            highlightTime={highlightTime}
            init={init}
          />
        </Willow>
      </LabelKitProvider>
    </div>
  );
}
