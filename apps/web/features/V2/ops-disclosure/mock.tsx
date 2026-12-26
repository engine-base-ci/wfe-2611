import type { V2Screen } from "@/features/V2/types";
import { OPS_DISCLOSURE, OPS_DISCLOSURE_EMPTY, OPS_DISCLOSURE_NO_DIFF } from "./sample";
import { OpsDisclosureView } from "./views";

export const SCREEN: V2Screen = {
  id: "ops-disclosure",
  frame: "ops",
  crumbs: [{ label: "開示資料" }],
  states: [
    {
      key: "default",
      label: "下書きの第 8 版が在り、出せる（公開中は第 7 版）・DPA の雛形・サブプロセッサ 6 社",
      render: () => <OpsDisclosureView {...OPS_DISCLOSURE} />,
    },
    {
      key: "no-diff",
      label: "差分が無く、新しい版を出せない",
      render: () => <OpsDisclosureView {...OPS_DISCLOSURE_NO_DIFF} />,
    },
    {
      key: "empty",
      label: "まだ版・雛形・サブプロセッサが無い",
      render: () => <OpsDisclosureView {...OPS_DISCLOSURE_EMPTY} />,
    },
  ],
};
