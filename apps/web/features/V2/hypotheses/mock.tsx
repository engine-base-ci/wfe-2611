// 仮説と施策 /hypotheses の下絵（K-2002）。見た目の部品 views.tsx に仮の値 sample.ts を渡すだけ。
import type { V2Screen } from "@/features/V2/types";
import { AI_NAME, HYPOTHESES, HYPOTHESES_ADOPTED, REPAIR_HREF } from "./sample";
import { HypothesesEmptyView, HypothesesNoAccessView, HypothesesView } from "./views";

export const SCREEN: V2Screen = {
  id: "hypotheses",
  frame: "work",
  crumbs: [{ label: "仮説と施策" }],
  states: [
    {
      key: "default",
      label: "検証の表：候補を選んで採るか決める",
      render: () => <HypothesesView {...HYPOTHESES} />,
    },
    {
      key: "running",
      label: "検証の表：試している仮説を選んだ（施策を直す・やめる）",
      render: () => <HypothesesView {...HYPOTHESES} selectedKey="proposal" />,
    },
    {
      key: "worked",
      label: "検証の表：効いた仮説を選んだ（タイムラインで見る・目標に反映する）",
      render: () => <HypothesesView {...HYPOTHESES} selectedKey="repeat" />,
    },
    {
      key: "timeline",
      label: "タイムライン：施策の期間・予算・検証の時期",
      render: () => <HypothesesView {...HYPOTHESES} tab="timeline" />,
    },
    {
      key: "adopted",
      label: "採ったあと：施策とタスクに落ち、合わない目標の改訂が提案される",
      render: () => <HypothesesView {...HYPOTHESES_ADOPTED} />,
    },
    { key: "empty", label: "仮説が 0 件", render: () => <HypothesesEmptyView aiName={AI_NAME} /> },
    {
      key: "stopped",
      label: "自分のAIが止まっている",
      render: () => <HypothesesView {...HYPOTHESES} stoppedRepairHref={REPAIR_HREF} />,
    },
    { key: "noaccess", label: "見る役でない人（担当者）が開いた", render: () => <HypothesesNoAccessView /> },
  ],
};
