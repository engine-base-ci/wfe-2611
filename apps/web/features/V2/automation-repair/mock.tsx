// 覚え直させる の下絵（K-2007）：状態の並び
import type { V2Screen } from "@/features/V2/types";
import { REPAIR_DONE, REPAIR_NONE, REPAIR_STOPPED } from "./sample";
import { AutomationRepairView } from "./views";

export const SCREEN: V2Screen = {
  id: "automation-repair",
  frame: "work",
  crumbs: [{ label: "担当業務", href: "/duties" }, { label: "覚え直させる" }],
  states: [
    {
      key: "default",
      label: "止まっている：手順 3/6 で止まり、直し方を選ぶ",
      render: () => <AutomationRepairView {...REPAIR_STOPPED} />,
    },
    {
      key: "done",
      label: "覚え直した：版の履歴と「自動実行を再開する」",
      render: () => <AutomationRepairView {...REPAIR_DONE} />,
    },
    { key: "none", label: "止まっているものが無い", render: () => <AutomationRepairView {...REPAIR_NONE} /> },
  ],
};
