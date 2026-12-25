import type { V2Screen } from "@/features/V2/types";
import { AI_STAFF, AI_STAFF_CREATE } from "./sample";
import { AiStaffView } from "./views";

export const SCREEN: V2Screen = {
  id: "ai-staff",
  frame: "work",
  crumbs: [{ label: "AI社員" }],
  states: [
    { key: "default", label: "一覧：3 体（上限 5 体）", render: () => <AiStaffView {...AI_STAFF} /> },
    {
      key: "create",
      label: "「AI社員を作る」の小窓を開いた形",
      render: () => <AiStaffView {...AI_STAFF} create={AI_STAFF_CREATE} />,
    },
    {
      key: "empty",
      label: "AI社員が 0 体",
      render: () => <AiStaffView {...AI_STAFF} staff={[]} used={0} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <AiStaffView {...AI_STAFF} stopped={{ repairHref: "/automations/sales-import/repair" }} />,
    },
  ],
};
