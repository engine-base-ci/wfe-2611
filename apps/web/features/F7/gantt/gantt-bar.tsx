"use client";
// ガントの棒の中身（svar-gantt の taskTemplate）。子は番号を状態の色で、親は細い帯（色は棒そのもの）、マイルストーンは旗（MilestoneFlag）。
//   期限切れは赤い線で囲み、完了は薄く。色は正本の状態の色（tones.css）だけ。
//   絞り込みの外の親（ctx・K-1592）は点線の帯（つまみ無し）で、指を置くと「絞り込みの外の親」＋番号と題名・2 行目に動かせない旨。期間の外へはみ出た側（clip）は端で切り、点線の帯の外に矢印（下絵 gantt-range-parents・置き場 k-f7-gantt-clip-seat が帯の線の太さの分だけ外へ出す）
import type { ITask } from "@svar-ui/react-gantt";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { stageTone } from "@/components/k/tone";
import { CTX_HINT, CTX_LABEL } from "./gantt-period";
import { MilestoneFlag } from "./milestone-flag";
import "../overview/tones.css";
import "./gantt.css";

export function GanttBar({ data }: { data: ITask }) {
  if (data.type === "milestone") {
    return (
      <div className="k-f7-gantt-flag-label">
        <MilestoneFlag name={typeof data.text === "string" ? data.text : ""} />
      </div>
    );
  }
  if (data["ctx"]) {
    const text = typeof data.text === "string" ? data.text.replace(/^【親】/, "") : "";
    const number = typeof data["number"] === "string" ? data["number"] : "";
    const clip = typeof data["clip"] === "string" && data["clip"] ? data["clip"] : undefined;
    return (
      <div
        className="k-f7-gantt-bar"
        data-kind="parent"
        data-ctx="true"
        data-clip={clip}
        title={`${CTX_LABEL}：${number} ${text}\n${CTX_HINT}`}
      >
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
  if (data.type === "summary") return <div className="k-f7-gantt-bar" data-kind="parent" />;
  const stage = typeof data["stage"] === "string" ? data["stage"] : "";
  const stageKey = typeof data["stageKey"] === "string" ? data["stageKey"] : "";
  // 色も完了の薄い棒も stageTone の決め（鍵 → 名前 → 中立・v1.0.4 K-1439）。名前の字で決めない（名前を替えた既定の段も同じ顔）
  const tone = stageTone(stage, stageKey);
  return (
    <div
      className="k-f7-gantt-bar"
      data-f7-tone={tone}
      data-late={data["late"] ? "true" : undefined}
      data-done={tone === "success" || undefined}
    >
      {typeof data["number"] === "string" ? data["number"] : ""}
    </div>
  );
}
