// 台帳の 1 件 /records/:id の下絵（K-2004）。状態は元の下絵 06_mockup/v1/v1-record-detail.html の 2 つ＋閲覧のみの人の形＋AI が止まっている。
//   0 件の状態は無い（1 件の中身は 1 件がある前提で開く）。
import type { V2Screen } from "@/features/V2/types";
import { DETAIL, GUEST, MOVE, REPAIR_HREF } from "./sample";
import { RecordDetailView } from "./views";

export const SCREEN: V2Screen = {
  id: "record-detail",
  frame: "work",
  crumbs: [{ label: "台帳", href: "/records" }, { label: DETAIL.title }],
  states: [
    { key: "default", label: "中身", render: () => <RecordDetailView {...DETAIL} /> },
    {
      key: "move",
      label: "次の段階へ（小窓を開いた形）",
      render: () => <RecordDetailView {...DETAIL} move={MOVE} />,
    },
    { key: "guest", label: "閲覧のみの人が見た形", render: () => <RecordDetailView {...GUEST} /> },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <RecordDetailView {...DETAIL} aiStopped={{ repairHref: REPAIR_HREF }} />,
    },
  ],
};
