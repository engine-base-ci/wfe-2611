"use client";
// ガントの棒の中身（svar-gantt の taskTemplate）。子は状態の色、親は帯（色は棒そのもの）、マイルストーンは旗（MilestoneFlag）。
//   期限切れは赤い線で囲み、完了は薄く。色は正本の状態の色（tones.css）だけ。
//   絞り込みの外の親（ctx・K-1592）は点線の帯（つまみ無し）で、指を置くと「絞り込みの外の親」＋番号と題名・2 行目に動かせない旨。期間の外へはみ出た側（clip）は端で切り、点線の帯の外に矢印（下絵 gantt-range-parents・置き場 k-f7-gantt-clip-seat が帯の線の太さの分だけ外へ出す）
//   名前（K-1677）：親・子・孫とも「番号 題名」（label）。全部入る時は棒の中、入らない時は棒の外（右横・期間の右の端で切れる時は左横）に 1 つだけ出す
//     （置き場は gantt-label.ts の placeLabel・$x・$w から決めるので、目盛りを替えた・棒を動かした時も替わる）。外の字は押せない（棒をつかむ・押すの邪魔をしない）。
//     普通の棒の外の字は棒の色の箱の外に置く（完了の薄さ・箱の切り取りに入れない）。title を持つ棒は title が名前を読み上げるので、見える字は読み上げない
import { useContext } from "react";
import type { IApi, ITask } from "@svar-ui/react-gantt";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { stageTone } from "@/components/k/tone";
import { CTX_HINT, CTX_LABEL } from "./gantt-period";
import { cutText, placeLabel, type LabelClip, type LabelPlace } from "./gantt-label";
import { LabelKitContext } from "./label-kit";
import { MilestoneFlag } from "./milestone-flag";
import "../overview/tones.css";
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
  const place = kit
    ? placeLabel({ x: num(data["$x"]), w: num(data["$w"]), clip, chart: chartWidth(api) }, kit.measure(label), kit)
    : null;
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
  if (data.type === "summary")
    return (
      <>
        <div className="k-f7-gantt-bar" data-kind="parent" title={title}>
          {side === "in" ? name : null}
        </div>
        {side === "in" ? null : name}
      </>
    );
  const stage = str(data["stage"]);
  const stageKey = str(data["stageKey"]);
  // 色も完了の薄い棒も stageTone の決め（鍵 → 名前 → 中立・v1.0.4 K-1439）。名前の字で決めない（名前を替えた既定の段も同じ顔）
  const tone = stageTone(stage, stageKey);
  return (
    <>
      <div
        className="k-f7-gantt-bar"
        data-f7-tone={tone}
        data-late={data["late"] ? "true" : undefined}
        data-done={tone === "success" || undefined}
        title={title}
      >
        {side === "in" ? name : null}
      </div>
      {side === "in" ? null : name}
    </>
  );
}
