import type { V2Screen } from "@/features/V2/types";
import { THREAD, THREAD_ASK, THREAD_LIST, THREAD_MEMBER } from "./sample";
import { CloneThreadListView, CloneThreadView } from "./views";

const REPAIR = { repairHref: "/automations/sales-import/repair" };

export const SCREEN: V2Screen = {
  id: "clone-thread",
  frame: "work",
  crumbs: [{ label: "自分のAIとAI社員のやりとり" }],
  states: [
    {
      key: "default",
      label: "1 件のやりとり（管理者・マネージャー）：2 回差し戻して承認待ちへ",
      render: () => <CloneThreadView {...THREAD} />,
    },
    {
      key: "member",
      label: "1 件のやりとり（メンバー）：自分のAI とのやりとりだけ",
      render: () => <CloneThreadView {...THREAD_MEMBER} />,
    },
    { key: "list", label: "差し戻し中の一覧", render: () => <CloneThreadListView {...THREAD_LIST} /> },
    { key: "ask", label: "自分のAI が判断できず、人に聞いている", render: () => <CloneThreadView {...THREAD_ASK} /> },
    {
      key: "empty",
      label: "差し戻し中が 0 件",
      render: () => <CloneThreadListView {...THREAD_LIST} open={[]} history={[]} historyTotal={0} />,
    },
    { key: "stopped", label: "AI が止まっている", render: () => <CloneThreadView {...THREAD} stopped={REPAIR} /> },
  ],
};
