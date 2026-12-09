// 進みの行（K-1512・下絵 parts-v105.tsx の VerifySteps を移した）。1 往復の確かめと置き換えの進みに使う。
//   段の形（StepState・CheckStep）と 1 往復の 3 段（roundTrip）は決まりの関数 usable.ts に置き、ここから出し直す（usable.ts は React を読まない）
import type { CheckStep, StepState } from "./usable";

export { roundTrip, type CheckStep, type StepState } from "./usable";

const STEP_WORD: Record<StepState, string> = {
  done: "済み",
  now: "いま確かめています",
  todo: "まだ",
  fail: "通りませんでした",
};

export interface VerifyStepsProps {
  steps: readonly CheckStep[];
  /** 読み上げの名前（「1 往復の確かめ」「置き換えの進み」） */
  label: string;
}

export function VerifySteps({ steps, label }: VerifyStepsProps) {
  return (
    <ol className="k-v105-steps" aria-label={label}>
      {steps.map((s) => (
        <li key={s.text} data-state={s.state}>
          <span className="k-v105-mark" aria-hidden="true">
            {s.state === "done" ? "✓" : s.state === "fail" ? "!" : s.state === "now" ? <span className="k-spin" /> : ""}
          </span>
          <span>
            <span className="sr-only">{STEP_WORD[s.state]}：</span>
            {s.text}
            {s.meta ? <span className="k-v105-step-meta">{s.meta}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
