import type { V2Screen } from "@/features/V2/types";
import { SECURITY_BRIEF } from "./sample";
import { SecurityBriefView } from "./views";

export const SCREEN: V2Screen = {
  id: "security-brief",
  frame: "work",
  crumbs: [{ label: "できること・できないこと" }],
  states: [
    {
      key: "default",
      label: "一覧：できること 5・できないこと 5・データの流れ・送るもの／送らないもの",
      render: () => <SecurityBriefView {...SECURITY_BRIEF} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている（中身は同じ・上に知らせ）",
      render: () => <SecurityBriefView {...SECURITY_BRIEF} stopped />,
    },
  ],
};
