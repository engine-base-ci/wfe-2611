// 自分の目標 /my-progress の下絵（K-2001）。見た目だけの部品 views.tsx に仮の値 sample.ts を渡すだけ
import type { V2Screen } from "@/features/V2/types";
import { MY_PROGRESS, MY_PROGRESS_EMPTY_BODY, MY_PROGRESS_MINE, MY_PROGRESS_TASK } from "./sample";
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
      label: "いつもの形（1 本の木の中の自分の分・右に個人の目標の中身と AI社員への配分）",
      render: () => <MyProgressView {...MY_PROGRESS} />,
    },
    {
      key: "mine",
      label: "自分の分だけ（自分の行と、その親の目標だけ）",
      render: () => <MyProgressView {...MY_PROGRESS_MINE} />,
    },
    {
      key: "task",
      label: "木でタスクの行を選んだ形（右にタスクの中身）",
      render: () => <MyProgressView {...MY_PROGRESS_TASK} />,
    },
    {
      key: "member",
      label: "担当者の見え方（自分の分と見せると決めた上位だけ・AI社員がいない）",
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
