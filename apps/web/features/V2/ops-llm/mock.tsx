import type { V2Screen } from "@/features/V2/types";
import { OPS_LLM, OPS_LLM_EMPTY, OPS_LLM_METERED } from "./sample";
import { OpsLlmView } from "./views";

export const SCREEN: V2Screen = {
  id: "ops-llm",
  frame: "ops",
  crumbs: [{ label: "AI の経路と使用量" }],
  states: [
    {
      key: "default",
      label: "許可 2 社・申請 1 社・提供者 3 社の使用量・費用は全社が上限内",
      render: () => <OpsLlmView {...OPS_LLM} />,
    },
    {
      key: "metered",
      label: "上限に届いて従量に切り替わった会社が在る",
      render: () => <OpsLlmView {...OPS_LLM_METERED} />,
    },
    {
      key: "empty",
      label: "会社も使用も無い",
      render: () => <OpsLlmView {...OPS_LLM_EMPTY} />,
    },
  ],
};
