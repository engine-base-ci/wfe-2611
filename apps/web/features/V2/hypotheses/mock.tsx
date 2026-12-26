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
      label: "つながりで見る：目標 → 課題 → 仮説 → 施策 → タスクの木で、候補を選んで採るか決める",
      render: () => <HypothesesView {...HYPOTHESES} />,
    },
    {
      key: "running",
      label: "つながりで見る：試している仮説を選んだ（施策を直す・やめる）",
      render: () => <HypothesesView {...HYPOTHESES} selectedId="hyp-proposal" />,
    },
    {
      key: "worked",
      label: "つながりで見る：効いた仮説を選んだ（タイムラインで見る・目標に反映する）",
      render: () => <HypothesesView {...HYPOTHESES} selectedId="hyp-repeat" />,
    },
    {
      key: "table",
      label: "検証の表：数の箱・検索条件の帯・表・選んだ行の右の面・高本AIの候補",
      render: () => <HypothesesView {...HYPOTHESES} tab="table" />,
    },
    {
      key: "filtered",
      label: "検証の表：「試している」で絞り、検索に字が入った",
      render: () => (
        <HypothesesView
          {...HYPOTHESES}
          tab="table"
          selectedId="hyp-proposal"
          filter={{ status: "running", query: "提案" }}
        />
      ),
    },
    {
      key: "timeline",
      label: "タイムライン：目標 → 仮説 → 施策・タスク・検証の期間（今のチケットのガントと同じ部品）",
      render: () => <HypothesesView {...HYPOTHESES} tab="timeline" />,
    },
    {
      key: "adopted",
      label: "採ったあと：仮説の下に施策とタスクが足され（「新しい」の札）、合わない目標の改訂が提案される",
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
