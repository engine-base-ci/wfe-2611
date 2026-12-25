"use client";
// ガントの棒の中身（svar-gantt の taskTemplate）。子は状態の濃い色＋暗い字の番号、親は親の状態の色の細い帯、マイルストーンは旗（MilestoneFlag）。
//   色は鍵（colorOf の答え）を data-color に置くだけ。値は gantt.css が選べる色のトークンから読む（K-1624・D-192.13・止める検査 color-gate.json）。
//   完了は淡い地＋線＋チェック、期限切れは外側の赤い輪＋炎（どちらも読み上げの字を持ち、色だけで伝えない）。完了は終わりの状態（key が done）で決め、色で決めない。
//   色のタグのほかに濃い色で塗る物（凡例の四角 GanttSwatch・概要の内訳と進みの棒 ColorRect）もここに置く（data-color を書いてよいファイルを増やさない）
//   絞り込みの外の親（ctx・K-1592）は点線の帯（つまみ無し）で、指を置くと「絞り込みの外の親」＋番号と題名・2 行目に動かせない旨。期間の外へはみ出た側（clip）は端で切り、点線の帯の外に矢印（下絵 gantt-range-parents・置き場 k-f7-gantt-clip-seat が帯の線の太さの分だけ外へ出す）
import type { ITask } from "@svar-ui/react-gantt";
import { Check, ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { colorOf, type ColorKey } from "@/components/k";
import type { ReactNode } from "react";
import { CTX_HINT, CTX_LABEL } from "./gantt-period";
import { MilestoneFlag } from "./milestone-flag";
import "./gantt.css";

/** 棒の番号の前の印（完了＝チェック・期限切れ＝炎）。読み上げの字を持つ */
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
  // 鍵は行（gantt-chart の toTasks）が持つ colorOf の答え。svar の型では unknown なので、同じ関数で 16 の鍵にそろえる
  const color = colorOf({ color_key: typeof data["colorKey"] === "string" ? data["colorKey"] : null });
  if (data.type === "summary") return <div className="k-f7-gantt-bar" data-kind="parent" data-color={color} />;
  const late = Boolean(data["late"]);
  const done = Boolean(data["done"]);
  return (
    <div className="k-f7-gantt-bar" data-color={color} data-late={late || undefined} data-done={done || undefined}>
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
      {typeof data["number"] === "string" ? data["number"] : ""}
    </div>
  );
}
