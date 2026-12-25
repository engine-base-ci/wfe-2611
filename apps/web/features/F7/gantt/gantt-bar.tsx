"use client";
// ガントの棒の中身（svar-gantt の taskTemplate）。子は状態の濃い色＋暗い字、親は親の状態の濃い色＋下に濃い線、マイルストーンは旗（MilestoneFlag）。
//   色は鍵（colorOf の答え）を data-color に置くだけ。値は gantt.css が選べる色のトークンから読む（K-1624・D-192.13・止める検査 color-gate.json）。
//   完了は淡い地＋線＋チェック、期限切れは外側の赤い輪＋炎（どちらも読み上げの字を持ち、色だけで伝えない）。完了は終わりの状態（key が done）で決め、色で決めない。
//   色のタグのほかに濃い色で塗る物（凡例の四角 GanttSwatch・概要の内訳と進みの棒 ColorRect）もここに置く（data-color を書いてよいファイルを増やさない）
//   絞り込みの外の親（ctx・K-1592）は点線の帯（つまみ無し）で、指を置くと「絞り込みの外の親」＋番号と題名・2 行目に動かせない旨。期間の外へはみ出た側（clip）は端で切り、点線の帯の外に矢印（下絵 gantt-range-parents・置き場 k-f7-gantt-clip-seat が帯の線の太さの分だけ外へ出す）
//   名前（K-1677）：親・子・孫とも「番号 題名」（label）。全部入る時は棒の中（印があればその右）、入らない時は棒の外（右横・期間の右の端で切れる時は左横）に 1 つだけ出す
//     （置き場は gantt-label.ts の placeLabel・$x・$w から決めるので、目盛りを替えた・棒を動かした時も替わる）。外の字は押せない（棒をつかむ・押すの邪魔をしない）。
//     普通の棒の外の字は棒の色の箱の外に置く（箱の切り取りに入れない）。title を持つ棒は title が名前を読み上げるので、見える字は読み上げない
import { useContext, type ReactNode } from "react";
import type { IApi, ITask } from "@svar-ui/react-gantt";
import { Check, ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { colorOf, type ColorKey } from "@/components/k/color-of";
import { CTX_HINT, CTX_LABEL } from "./gantt-period";
import { cutText, placeLabel, type LabelClip, type LabelPlace } from "./gantt-label";
import { LabelKitContext } from "./label-kit";
import { MilestoneFlag } from "./milestone-flag";
import "./gantt.css";

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" ? v : 0);
const clipOf = (v: unknown): LabelClip => (v === "start" || v === "end" || v === "both" ? v : "");
/** 本体の全部の幅（svar の店の目盛りの幅・型に出ていない）。まだ無ければ右の端は無い物とする */
const chartWidth = (api: IApi): number =>
  (api.getState() as unknown as { _scales?: { width?: number } })._scales?.width ?? Number.POSITIVE_INFINITY;

function BarName({ text, side, hidden }: { text: string; side: LabelPlace["side"]; hidden: boolean }) {
  return (
    <span className="k-f7-gantt-name" data-side={side} aria-hidden={hidden || undefined}>
      {text}
    </span>
  );
}

/** 棒の名前の前の印（完了＝チェック・期限切れ＝炎）。読み上げの字を持つ */
function BarMark({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="k-f7-gantt-mark" role="img" aria-label={label}>
      {children}
    </span>
  );
}

export type GanttSwatchForm = "done" | "late" | "ctx";
/** 凡例の四角：状態の濃い色。形を渡すと 完了（淡い地＋線）・期限切れ（赤い輪）・絞り込みの外の親（点線） */
export function GanttSwatch({ color, form }: { color?: ColorKey; form?: GanttSwatchForm }) {
  return (
    <span
      className="k-f7-gantt-swatch"
      data-color={color}
      data-done={form === "done" || undefined}
      data-late={form === "late" || undefined}
      data-ctx={form === "ctx" || undefined}
      aria-hidden="true"
    />
  );
}

/** 選んだ色の濃い色で塗る svg の四角（概要の状態の内訳・マイルストーンの進み。幅はデータで決まるので属性で書く） */
export function ColorRect({ color, x = 0, width }: { color: ColorKey; x?: number; width: number }) {
  return <rect className="k-f7-gantt-fill" data-color={color} x={x} y="0" width={width} height="1" />;
}

export function GanttBar({ data, api }: { data: ITask; api: IApi }) {
  const kit = useContext(LabelKitContext);
  if (data.type === "milestone") {
    return (
      <div className="k-f7-gantt-flag-label">
        <MilestoneFlag name={typeof data.text === "string" ? data.text : ""} />
      </div>
    );
  }
  const label = str(data["label"]);
  const clip = clipOf(data["clip"]);
  const parent = data.type === "summary";
  // 完了・期限切れの印は子の棒だけ（親の帯は色だけ・K-1624）。印の分だけ棒の中の字の場所を引く
  const done = !parent && Boolean(data["done"]);
  const late = !parent && Boolean(data["late"]);
  const marks = (kit?.icon ?? 0) * (Number(done) + Number(late));
  const spot = { x: num(data["$x"]), w: num(data["$w"]), clip, chart: kit ? chartWidth(api) : 0, marks };
  const place = kit ? placeLabel(spot, kit.measure(label), kit) : null;
  const side = place?.side ?? "in";
  const text = kit && place?.cut ? cutText(label, place.room, kit.measure) : label;
  if (data["ctx"]) {
    return (
      <div
        className="k-f7-gantt-bar"
        data-kind="parent"
        data-ctx="true"
        data-clip={clip || undefined}
        title={`${CTX_LABEL}：${label}\n${CTX_HINT}`}
      >
        <BarName text={text} side={side} hidden />
        {clip === "start" || clip === "both" ? (
          <span className="k-f7-gantt-clip-seat" data-side="start">
            <ChevronLeft className="k-f7-gantt-clip" data-side="start" aria-hidden="true" />
          </span>
        ) : null}
        {clip === "end" || clip === "both" ? (
          <span className="k-f7-gantt-clip-seat" data-side="end">
            <ChevronRight className="k-f7-gantt-clip" data-side="end" aria-hidden="true" />
          </span>
        ) : null}
      </div>
    );
  }
  const cut = place?.cut ?? false;
  const title = cut ? label : undefined;
  const name = <BarName text={text} side={side} hidden={cut} />;
  // 鍵は行（gantt-chart の toTasks）が持つ colorOf の答え。svar の型では unknown なので、同じ関数で 16 の鍵にそろえる
  const color = colorOf({ color_key: str(data["colorKey"]) || null });
  return (
    <>
      <div
        className="k-f7-gantt-bar"
        data-kind={parent ? "parent" : undefined}
        data-color={color}
        data-late={late || undefined}
        data-done={done || undefined}
        title={title}
      >
        {done ? (
          <BarMark label="完了">
            <Check aria-hidden="true" />
          </BarMark>
        ) : null}
        {late ? (
          <BarMark label="期限切れ">
            <Flame aria-hidden="true" />
          </BarMark>
        ) : null}
        {side === "in" ? name : null}
      </div>
      {side === "in" ? null : name}
    </>
  );
}
