import type { V2Screen } from "@/features/V2/types";
import { THREAD, THREAD_ASK, THREAD_EMPTY, THREAD_LIST, THREAD_MEMBER, THREAD_OPEN } from "./sample";
import { CloneThreadView } from "./views";

const REPAIR = { repairHref: "/automations/sales-import/repair" };

export const SCREEN: V2Screen = {
  id: "clone-thread",
  frame: "work",
  crumbs: [{ label: "自分のAIとAI社員のやりとり" }],
  states: [
    {
      key: "default",
      label: "一覧と 1 件のやりとり（管理者・マネージャー）：2 回差し戻して承認待ちへ",
      render: () => <CloneThreadView {...THREAD} />,
    },
    {
      key: "member",
      label: "1 件のやりとり（メンバー）：自分のAI とのやりとりだけ",
      render: () => <CloneThreadView {...THREAD_MEMBER} />,
    },
    { key: "list", label: "一覧だけ（まだ行を選んでいない）", render: () => <CloneThreadView {...THREAD_LIST} /> },
    { key: "ask", label: "自分のAI が判断できず、人に聞いている", render: () => <CloneThreadView {...THREAD_ASK} /> },
    { key: "empty", label: "差し戻し中が 0 件", render: () => <CloneThreadView {...THREAD_EMPTY} /> },
    { key: "stopped", label: "AI が止まっている", render: () => <CloneThreadView {...THREAD} stopped={REPAIR} /> },
    { key: "open", label: "スマホ幅：行を押して中身を開いた所", render: () => <CloneThreadView {...THREAD_OPEN} /> },
  ],
};
