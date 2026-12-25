// 自分の目標 /my-progress の下絵（K-2001）。見た目だけの部品 views.tsx に仮の値 sample.ts を渡すだけ
import type { V2Screen } from "@/features/V2/types";
import { MY_PROGRESS, MY_PROGRESS_EMPTY_BODY } from "./sample";
import { MY_PROGRESS_MEMBER, MY_PROGRESS_STOPPED } from "./sample";
import { SHARED_DEALS, SHARED_NOTE } from "./sample";
import { MyProgressEmptyView, MyProgressView, MyProgressViewerView } from "./views";

export const SCREEN: V2Screen = {
  id: "my-progress",
  frame: "work",
  crumbs: [{ label: "自分の目標" }],
  states: [
    {
      key: "default",
      label: "いつもの形（配られた分・自主目標・AI社員・タスク）",
      render: () => <MyProgressView {...MY_PROGRESS} />,
    },
    {
      key: "member",
      label: "担当者の見え方（自分の分だけ・AI社員がいない）",
      render: () => <MyProgressView {...MY_PROGRESS_MEMBER} />,
    },
    {
      key: "viewer",
      label: "閲覧のみの人の見え方（共有された案件だけ）",
      render: () => <MyProgressViewerView deals={SHARED_DEALS} note={SHARED_NOTE} />,
    },
    {
      key: "empty",
      label: "まだ配分が無い（本番のデータが入る前）",
      render: () => <MyProgressEmptyView body={MY_PROGRESS_EMPTY_BODY} />,
    },
    { key: "stopped", label: "AI が止まっている", render: () => <MyProgressView {...MY_PROGRESS_STOPPED} /> },
  ],
};
